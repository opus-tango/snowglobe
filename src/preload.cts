import electron = require("electron");
import type { CelestialData, SnowglobeApi, WeatherResult } from "./types.js";

const api: SnowglobeApi = {
  getWeatherByZip: (zip: string): Promise<WeatherResult> =>
    electron.ipcRenderer.invoke("weather:getByZip", zip) as Promise<WeatherResult>,
  getCelestialPosition: (
    latitude: number,
    longitude: number,
    timezone?: string,
  ): Promise<CelestialData> =>
    electron.ipcRenderer.invoke(
      "celestial:getPosition",
      latitude,
      longitude,
      timezone,
    ) as Promise<CelestialData>,
};

electron.contextBridge.exposeInMainWorld("snowglobe", api);
