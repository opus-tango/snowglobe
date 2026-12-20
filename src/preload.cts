import electron = require("electron");
import type { SnowglobeApi, WeatherResult } from "./types.js";

const api: SnowglobeApi = {
  getWeatherByZip: (zip: string): Promise<WeatherResult> =>
    electron.ipcRenderer.invoke("weather:getByZip", zip) as Promise<WeatherResult>,
};

electron.contextBridge.exposeInMainWorld("snowglobe", api);
