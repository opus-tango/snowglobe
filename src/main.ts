import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  app,
  BrowserWindow,
  ipcMain,
  Menu,
  nativeImage,
  screen,
  Tray,
  type Display,
  type MenuItemConstructorOptions,
  type NativeImage,
} from "electron";
import { computeCelestialData } from "./astronomy.js";
import {
  DEFAULT_OVERLAY_SCREEN_PREFERENCE,
  buildOverlayScreensState,
  parseStoredOverlayScreenPreference,
  sanitizeOverlayScreenPreference,
  toggleDisplayInPreference,
} from "./overlay-screens.js";
import { createSnowglobeTrayIconPng } from "./tray-icon.js";
import { fetchWeatherByZip } from "./weather.js";
import type {
  CelestialData,
  OverlayScreenPreference,
  OverlayScreensState,
  OverlayWeatherMessage,
  WeatherResult,
} from "./types.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const OVERLAY_SCREENS_FILENAME = "overlay-screens.json";

let mainWindow: BrowserWindow | null = null;
const overlayWindows = new Map<number, BrowserWindow>();
let tray: Tray | null = null;
let trayContextMenu: Menu | null = null;
let isQuitting = false;
let isReconcilingOverlays = false;
let overlayEnabled = false;
let screenPreference: OverlayScreenPreference = {
  ...DEFAULT_OVERLAY_SCREEN_PREFERENCE,
  displayIds: [],
};
let latestOverlayWeather: OverlayWeatherMessage | null = null;

function getScreenPreferencePath(): string {
  return path.join(app.getPath("userData"), OVERLAY_SCREENS_FILENAME);
}

function loadScreenPreference(): OverlayScreenPreference {
  try {
    const raw = fs.readFileSync(getScreenPreferencePath(), "utf8");
    return parseStoredOverlayScreenPreference(raw);
  } catch {
    return { ...DEFAULT_OVERLAY_SCREEN_PREFERENCE, displayIds: [] };
  }
}

function saveScreenPreference(preference: OverlayScreenPreference): void {
  try {
    const filePath = getScreenPreferencePath();
    fs.mkdirSync(path.dirname(filePath), { recursive: true });
    fs.writeFileSync(filePath, JSON.stringify(preference, null, 2), "utf8");
  } catch {
    // Ignore filesystem persistence errors
  }
}

/** Builds a multi-resolution (1x/2x) tray icon so HiDPI taskbars stay sharp. */
function createTrayNativeImage(): NativeImage {
  const image = nativeImage.createEmpty();
  image.addRepresentation({
    scaleFactor: 1,
    buffer: createSnowglobeTrayIconPng(16),
  });
  image.addRepresentation({
    scaleFactor: 2,
    buffer: createSnowglobeTrayIconPng(32),
  });
  return image;
}

function createWindowNativeImage(): NativeImage {
  return nativeImage.createFromBuffer(createSnowglobeTrayIconPng(64));
}

function isOverlayOpen(): boolean {
  for (const win of overlayWindows.values()) {
    if (!win.isDestroyed()) {
      return true;
    }
  }
  return false;
}

function getOverlayScreensState(): OverlayScreensState {
  if (!app.isReady()) {
    return {
      open: false,
      enabled: overlayEnabled,
      selectionMode: screenPreference.mode,
      screens: [],
      selectedDisplayIds: [],
      activeDisplayIds: [],
    };
  }
  return buildOverlayScreensState(
    screen.getAllDisplays(),
    screen.getPrimaryDisplay().id,
    screenPreference,
    overlayEnabled,
  );
}

function buildTrayContextMenu(state: OverlayScreensState): Menu {
  const selectedSet = new Set(state.selectedDisplayIds);
  const screenSubmenu: MenuItemConstructorOptions[] = [
    {
      label: "All Screens",
      type: "checkbox",
      checked: state.selectionMode === "all",
      click: () => {
        applyOverlayScreenSelection({ mode: "all", displayIds: [] });
      },
    },
    {
      label: "Primary Screen Only",
      type: "checkbox",
      checked: state.selectionMode === "primary",
      click: () => {
        applyOverlayScreenSelection({ mode: "primary", displayIds: [] });
      },
    },
  ];

  if (state.screens.length > 0) {
    screenSubmenu.push({ type: "separator" });
    for (const info of state.screens) {
      const details = [
        info.isPrimary ? "Primary" : null,
        `${info.pixelWidth}×${info.pixelHeight}`,
      ]
        .filter(Boolean)
        .join(" · ");
      screenSubmenu.push({
        label: `${info.index}. ${info.label} (${details})`,
        type: "checkbox",
        checked: selectedSet.has(info.id),
        click: () => {
          toggleOverlayScreenById(info.id);
        },
      });
    }
  }

  return Menu.buildFromTemplate([
    {
      label: "Open Snowglobe",
      click: () => {
        showMainWindow();
      },
    },
    { type: "separator" },
    {
      label: "Overlay Active",
      type: "checkbox",
      checked: state.open,
      click: () => {
        toggleOverlayMaster();
      },
    },
    {
      label: "Overlay Screens",
      submenu: screenSubmenu,
    },
    { type: "separator" },
    {
      label: "Quit Snowglobe",
      click: () => {
        quitApp();
      },
    },
  ]);
}

function updateTrayMenu(state: OverlayScreensState): void {
  if (!tray || tray.isDestroyed()) {
    return;
  }
  const menu = buildTrayContextMenu(state);
  trayContextMenu = menu;
  if (process.platform !== "darwin") {
    tray.setContextMenu(menu);
  }
}

function broadcastOverlayState(): void {
  const state = getOverlayScreensState();
  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.webContents.send("overlay:stateChanged", state.open);
    mainWindow.webContents.send("overlay:screensChanged", state);
  }
  updateTrayMenu(state);
}

/**
 * Creates (or returns) a full-screen transparent desktop overlay for `display`.
 * Configures click-through input forwarding, screen-saver z-order, and all-workspace
 * visibility so the overlay remains ambient without intercepting mouse or keyboard focus.
 * Replays `latestOverlayWeather` once loaded so newly opened overlays sync immediately.
 */
const createOverlayWindowForDisplay = (display: Display): BrowserWindow => {
  const existing = overlayWindows.get(display.id);
  if (existing && !existing.isDestroyed()) {
    return existing;
  }

  const { x, y, width, height } = display.bounds;
  const win = new BrowserWindow({
    x,
    y,
    width,
    height,
    transparent: true,
    backgroundColor: "#00000000",
    frame: false,
    hasShadow: false,
    resizable: false,
    movable: false,
    minimizable: false,
    maximizable: false,
    focusable: false,
    skipTaskbar: true,
    alwaysOnTop: true,
    webPreferences: {
      preload: path.join(__dirname, "preload.cjs"),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });

  win.setIgnoreMouseEvents(true, { forward: true });
  win.setAlwaysOnTop(true, "screen-saver");
  win.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true });
  // Explicitly reapply bounds after creation to avoid mixed-DPI scaling offsets on secondary displays.
  win.setBounds({ x, y, width, height });

  win.webContents.on("did-finish-load", () => {
    if (latestOverlayWeather && !win.isDestroyed()) {
      win.webContents.send("overlay:weatherUpdated", latestOverlayWeather);
    }
  });

  win.on("closed", () => {
    if (overlayWindows.get(display.id) === win) {
      overlayWindows.delete(display.id);
      if (overlayWindows.size === 0 && !isReconcilingOverlays && !isQuitting) {
        overlayEnabled = false;
      }
      broadcastOverlayState();
    }
  });

  overlayWindows.set(display.id, win);
  void win.loadFile(path.join(__dirname, "..", "overlay.html"));
  return win;
};

/**
 * Synchronizes open overlay windows with `overlayEnabled`, `screenPreference`, and
 * currently connected displays (opening, closing, and re-bounding windows as needed).
 */
const reconcileOverlayWindows = (): OverlayScreensState => {
  if (!app.isReady()) {
    return getOverlayScreensState();
  }

  const displays = screen.getAllDisplays();
  const primaryDisplay = screen.getPrimaryDisplay();
  const displayMap = new Map<number, Display>(
    displays.map((display) => [display.id, display]),
  );
  const state = buildOverlayScreensState(
    displays,
    primaryDisplay.id,
    screenPreference,
    overlayEnabled,
  );
  const targetIds = new Set(state.activeDisplayIds);

  isReconcilingOverlays = true;
  try {
    for (const [displayId, win] of [...overlayWindows.entries()]) {
      if (!targetIds.has(displayId) || win.isDestroyed()) {
        overlayWindows.delete(displayId);
        if (!win.isDestroyed()) {
          win.close();
        }
      }
    }

    for (const displayId of state.activeDisplayIds) {
      const display = displayMap.get(displayId);
      if (!display) {
        continue;
      }
      const existing = overlayWindows.get(displayId);
      if (existing && !existing.isDestroyed()) {
        const currentBounds = existing.getBounds();
        const { x, y, width, height } = display.bounds;
        if (
          currentBounds.x !== x ||
          currentBounds.y !== y ||
          currentBounds.width !== width ||
          currentBounds.height !== height
        ) {
          existing.setBounds({ x, y, width, height });
        }
      } else {
        createOverlayWindowForDisplay(display);
      }
    }
  } finally {
    isReconcilingOverlays = false;
  }

  broadcastOverlayState();
  return state;
};

const closeAllOverlayWindows = (): void => {
  const windows = [...overlayWindows.values()];
  overlayWindows.clear();
  for (const win of windows) {
    if (!win.isDestroyed()) {
      win.close();
    }
  }
  broadcastOverlayState();
};

const toggleOverlayMaster = (): boolean => {
  if (isOverlayOpen()) {
    overlayEnabled = false;
    reconcileOverlayWindows();
    return false;
  }

  overlayEnabled = true;
  const preview = getOverlayScreensState();
  if (preview.selectedDisplayIds.length === 0) {
    screenPreference = {
      ...DEFAULT_OVERLAY_SCREEN_PREFERENCE,
      displayIds: [],
    };
    saveScreenPreference(screenPreference);
  }
  const state = reconcileOverlayWindows();
  return state.open;
};

const toggleOverlayScreenById = (displayId: number): OverlayScreensState => {
  const currentState = getOverlayScreensState();
  const { preference, added } = toggleDisplayInPreference(
    currentState.screens,
    screenPreference,
    displayId,
  );
  screenPreference = preference;
  saveScreenPreference(screenPreference);

  if (added) {
    overlayEnabled = true;
  } else if (
    screenPreference.mode === "custom" &&
    screenPreference.displayIds.length === 0
  ) {
    overlayEnabled = false;
  }

  return reconcileOverlayWindows();
};

const applyOverlayScreenSelection = (
  rawSelection: unknown,
): OverlayScreensState => {
  screenPreference = sanitizeOverlayScreenPreference(rawSelection);
  saveScreenPreference(screenPreference);

  const preview = buildOverlayScreensState(
    screen.getAllDisplays(),
    screen.getPrimaryDisplay().id,
    screenPreference,
    true,
  );
  overlayEnabled = preview.selectedDisplayIds.length > 0;

  return reconcileOverlayWindows();
};

/**
 * Creates the main weather dashboard window.
 * Intercepts user close events to hide into the system tray while `isQuitting` is false;
 * when actually destroyed on quit, tears down all overlay windows as well.
 */
const createMainWindow = (): BrowserWindow => {
  const win = new BrowserWindow({
    width: 1920,
    height: 1080,
    minWidth: 1280,
    minHeight: 720,
    backgroundColor: "#f3f6f8",
    icon: createWindowNativeImage(),
    webPreferences: {
      preload: path.join(__dirname, "preload.cjs"),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });

  win.on("close", (event) => {
    if (!isQuitting) {
      event.preventDefault();
      win.hide();
    }
  });

  win.on("closed", () => {
    if (mainWindow === win) {
      mainWindow = null;
    }
    overlayEnabled = false;
    closeAllOverlayWindows();
  });

  mainWindow = win;
  void win.loadFile(path.join(__dirname, "..", "index.html"));
  return win;
};

const showMainWindow = (): void => {
  const win =
    mainWindow && !mainWindow.isDestroyed() ? mainWindow : createMainWindow();
  if (win.isMinimized()) {
    win.restore();
  }
  win.show();
  win.focus();
};

const createTray = (): Tray => {
  if (tray && !tray.isDestroyed()) {
    return tray;
  }

  const nextTray = new Tray(createTrayNativeImage());
  nextTray.setToolTip("Snowglobe");
  nextTray.on("click", () => {
    showMainWindow();
  });
  nextTray.on("double-click", () => {
    showMainWindow();
  });
  if (process.platform === "darwin") {
    nextTray.on("right-click", () => {
      if (trayContextMenu) {
        nextTray.popUpContextMenu(trayContextMenu);
      }
    });
  }

  tray = nextTray;
  updateTrayMenu(getOverlayScreensState());
  return nextTray;
};

const destroyTray = (): void => {
  if (tray && !tray.isDestroyed()) {
    tray.destroy();
  }
  tray = null;
  trayContextMenu = null;
};

const quitApp = (): void => {
  isQuitting = true;
  overlayEnabled = false;
  closeAllOverlayWindows();
  destroyTray();
  app.quit();
};

ipcMain.handle(
  "weather:getByZip",
  async (_event, zip: unknown): Promise<WeatherResult> => {
    if (typeof zip !== "string") {
      return {
        ok: false,
        error: "Please enter a valid 5-digit US ZIP code.",
      };
    }

    return fetchWeatherByZip(zip);
  },
);

ipcMain.handle(
  "celestial:getPosition",
  (
    _event,
    latitude: unknown,
    longitude: unknown,
    timezone: unknown,
  ): CelestialData => {
    const lat =
      typeof latitude === "number" && Number.isFinite(latitude)
        ? Math.min(90, Math.max(-90, latitude))
        : 0;
    const lng =
      typeof longitude === "number" && Number.isFinite(longitude)
        ? Math.min(180, Math.max(-180, longitude))
        : 0;
    const tz =
      typeof timezone === "string" && timezone.trim() ? timezone : undefined;

    return computeCelestialData(new Date(), lat, lng, { timezone: tz });
  },
);

ipcMain.handle("overlay:toggle", (): boolean => toggleOverlayMaster());

ipcMain.handle("overlay:getState", (): boolean => isOverlayOpen());

ipcMain.handle(
  "overlay:getScreensState",
  (): OverlayScreensState => getOverlayScreensState(),
);

ipcMain.handle(
  "overlay:toggleScreen",
  (_event, displayId: unknown): OverlayScreensState => {
    if (typeof displayId !== "number" || !Number.isSafeInteger(displayId)) {
      return getOverlayScreensState();
    }
    return toggleOverlayScreenById(displayId);
  },
);

ipcMain.handle(
  "overlay:setScreenSelection",
  (_event, selection: unknown): OverlayScreensState =>
    applyOverlayScreenSelection(selection),
);

ipcMain.on(
  "overlay:pushWeather",
  (_event, payload: OverlayWeatherMessage): void => {
    latestOverlayWeather = payload;
    for (const win of overlayWindows.values()) {
      if (!win.isDestroyed()) {
        win.webContents.send("overlay:weatherUpdated", payload);
      }
    }
  },
);

ipcMain.on("app:quit", (): void => {
  quitApp();
});

const gotSingleInstanceLock = app.requestSingleInstanceLock();

if (!gotSingleInstanceLock) {
  app.quit();
} else {
  app.on("second-instance", () => {
    showMainWindow();
  });

  app.whenReady().then(() => {
    screenPreference = loadScreenPreference();
    overlayEnabled = true;

    createTray();

    const overlayOnly = process.argv.includes("--overlay");
    if (!overlayOnly) {
      createMainWindow();
    }
    reconcileOverlayWindows();

    const handleDisplaysChanged = (): void => {
      reconcileOverlayWindows();
    };
    screen.on("display-metrics-changed", handleDisplaysChanged);
    screen.on("display-added", handleDisplaysChanged);
    screen.on("display-removed", handleDisplaysChanged);

    app.on("activate", () => {
      showMainWindow();
    });
  });

  app.on("before-quit", () => {
    isQuitting = true;
  });

  app.on("will-quit", () => {
    destroyTray();
  });

  app.on("window-all-closed", () => {
    if (process.platform !== "darwin") {
      app.quit();
    }
  });
}
