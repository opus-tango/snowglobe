import path from "node:path";
import { fileURLToPath } from "node:url";
import { app, BrowserWindow, ipcMain } from "electron";
import { fetchWeatherByZip } from "./weather.js";
import type { WeatherResult } from "./types.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));

const createWindow = (): void => {
  const win = new BrowserWindow({
    width: 720,
    height: 680,
    minWidth: 460,
    minHeight: 540,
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
