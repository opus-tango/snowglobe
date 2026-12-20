/**
 * Preload script compiled as CommonJS (`preload.cjs`) because Electron sandboxed
 * preloads require CJS. Exposes the typed `window.snowglobe` IPC bridge without
 * leaking raw `ipcRenderer` access to renderer pages.
 */
import electron = require("electron");
import type {
  CelestialData,
  OverlayScreenPreference,
  OverlayScreensState,
  OverlayWeatherMessage,
  SnowglobeApi,
  WeatherResult,
} from "./types.js";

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
  toggleOverlay: (): Promise<boolean> =>
    electron.ipcRenderer.invoke("overlay:toggle") as Promise<boolean>,
  getOverlayState: (): Promise<boolean> =>
    electron.ipcRenderer.invoke("overlay:getState") as Promise<boolean>,
  getOverlayScreensState: (): Promise<OverlayScreensState> =>
    electron.ipcRenderer.invoke(
      "overlay:getScreensState",
    ) as Promise<OverlayScreensState>,
  toggleOverlayScreen: (displayId: number): Promise<OverlayScreensState> =>
    electron.ipcRenderer.invoke(
      "overlay:toggleScreen",
      displayId,
    ) as Promise<OverlayScreensState>,
  setOverlayScreenSelection: (
    selection: OverlayScreenPreference,
  ): Promise<OverlayScreensState> =>
    electron.ipcRenderer.invoke(
      "overlay:setScreenSelection",
      selection,
    ) as Promise<OverlayScreensState>,
  onOverlayScreensChanged: (
    callback: (state: OverlayScreensState) => void,
  ): (() => void) => {
    const listener = (
      _event: electron.IpcRendererEvent,
      state: OverlayScreensState,
    ) => {
      callback(state);
    };
    electron.ipcRenderer.on("overlay:screensChanged", listener);
    return () => {
      electron.ipcRenderer.removeListener("overlay:screensChanged", listener);
    };
  },
  pushOverlayWeather: (payload: OverlayWeatherMessage): void => {
    electron.ipcRenderer.send("overlay:pushWeather", payload);
  },
  onOverlayWeather: (
    callback: (payload: OverlayWeatherMessage) => void,
  ): (() => void) => {
    const listener = (
      _event: electron.IpcRendererEvent,
      payload: OverlayWeatherMessage,
    ) => {
      callback(payload);
    };
    electron.ipcRenderer.on("overlay:weatherUpdated", listener);
    return () => {
      electron.ipcRenderer.removeListener("overlay:weatherUpdated", listener);
    };
  },
  onOverlayStateChanged: (callback: (open: boolean) => void): (() => void) => {
    const listener = (_event: electron.IpcRendererEvent, open: boolean) => {
      callback(open);
    };
    electron.ipcRenderer.on("overlay:stateChanged", listener);
    return () => {
      electron.ipcRenderer.removeListener("overlay:stateChanged", listener);
    };
  },
  quitApp: (): void => {
    electron.ipcRenderer.send("app:quit");
  },
};

electron.contextBridge.exposeInMainWorld("snowglobe", api);
