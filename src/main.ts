import path from "node:path";
import { fileURLToPath } from "node:url";
import { app, BrowserWindow, ipcMain } from "electron";
import { computeCelestialData } from "./astronomy.js";
import { fetchWeatherByZip } from "./weather.js";
import type { CelestialData, WeatherResult } from "./types.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));

const createWindow = (): void => {
  const win = new BrowserWindow({
    width: 1920,
    height: 1080,
    minWidth: 1280,
    minHeight: 720,
    backgroundColor: "#020617",
    webPreferences: {
      preload: path.join(__dirname, "preload.cjs"),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });

  void win.loadFile("index.html");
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

app.whenReady().then(() => {
  createWindow();

  app.on("activate", () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      createWindow();
    }
  });
});

app.on("window-all-closed", () => {
  if (process.platform !== "darwin") {
    app.quit();
  }
});
