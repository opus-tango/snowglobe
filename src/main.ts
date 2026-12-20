import { app, BrowserWindow } from "electron";

const createWindow = (): void => {
  const win = new BrowserWindow({
    width: 800,
    height: 600,
  });

  void win.loadFile("index.html");
};

app.whenReady().then(() => {
  createWindow();
});
