import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  app,
  BrowserWindow,
  ipcMain,
  nativeImage,
  screen,
  Tray,
  type NativeImage,
} from "electron";
import { computeCelestialData } from "./astronomy.js";
import { createSnowglobeTrayIconPng } from "./tray-icon.js";
import { fetchWeatherByZip } from "./weather.js";
import type {
  CelestialData,
  OverlayWeatherMessage,
  WeatherResult,
} from "./types.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));

let mainWindow: BrowserWindow | null = null;
let overlayWindow: BrowserWindow | null = null;
let tray: Tray | null = null;
let isQuitting = false;
let latestOverlayWeather: OverlayWeatherMessage | null = null;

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
  return overlayWindow !== null && !overlayWindow.isDestroyed();
}

function broadcastOverlayState(): void {
  const open = isOverlayOpen();
  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.webContents.send("overlay:stateChanged", open);
  }
}

function syncOverlayBounds(): void {
  if (!overlayWindow || overlayWindow.isDestroyed()) {
    return;
  }
  const { x, y, width, height } = screen.getPrimaryDisplay().bounds;
  overlayWindow.setBounds({ x, y, width, height });
}

/**
 * Creates (or returns) the full-screen transparent desktop overlay on the primary display.
 * Configures click-through input forwarding, screen-saver z-order, and all-workspace
 * visibility so the overlay remains ambient without intercepting mouse or keyboard focus.
 * Replays `latestOverlayWeather` once loaded so toggled overlays sync immediately.
 */
const createOverlayWindow = (): BrowserWindow => {
  if (overlayWindow && !overlayWindow.isDestroyed()) {
    return overlayWindow;
  }

  const { x, y, width, height } = screen.getPrimaryDisplay().bounds;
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

  win.webContents.on("did-finish-load", () => {
    if (latestOverlayWeather && !win.isDestroyed()) {
      win.webContents.send("overlay:weatherUpdated", latestOverlayWeather);
    }
  });

  win.on("closed", () => {
    if (overlayWindow === win) {
      overlayWindow = null;
    }
    broadcastOverlayState();
  });

  overlayWindow = win;
  void win.loadFile("overlay.html");
  broadcastOverlayState();
  return win;
};

const closeOverlayWindow = (): void => {
  if (overlayWindow && !overlayWindow.isDestroyed()) {
    overlayWindow.close();
  }
  overlayWindow = null;
  broadcastOverlayState();
};

/**
 * Creates the main weather dashboard window.
 * Intercepts user close events to hide into the system tray while `isQuitting` is false;
 * when actually destroyed on quit, tears down the overlay window as well.
 */
const createMainWindow = (): BrowserWindow => {
  const win = new BrowserWindow({
    width: 1920,
    height: 1080,
    minWidth: 1280,
    minHeight: 720,
    backgroundColor: "#020617",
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
    closeOverlayWindow();
  });

  mainWindow = win;
  void win.loadFile("index.html");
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

  tray = nextTray;
  return nextTray;
};

const destroyTray = (): void => {
  if (tray && !tray.isDestroyed()) {
    tray.destroy();
  }
  tray = null;
};

const quitApp = (): void => {
  isQuitting = true;
  closeOverlayWindow();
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

ipcMain.handle("overlay:toggle", (): boolean => {
  if (isOverlayOpen()) {
    closeOverlayWindow();
    return false;
  }
  createOverlayWindow();
  return true;
});

ipcMain.handle("overlay:getState", (): boolean => isOverlayOpen());

ipcMain.on(
  "overlay:pushWeather",
  (_event, payload: OverlayWeatherMessage): void => {
    latestOverlayWeather = payload;
    if (overlayWindow && !overlayWindow.isDestroyed()) {
      overlayWindow.webContents.send("overlay:weatherUpdated", payload);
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
    createTray();

    const overlayOnly = process.argv.includes("--overlay");
    if (overlayOnly) {
      createOverlayWindow();
    } else {
      createMainWindow();
      createOverlayWindow();
    }

    screen.on("display-metrics-changed", syncOverlayBounds);
    screen.on("display-added", syncOverlayBounds);
    screen.on("display-removed", syncOverlayBounds);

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
