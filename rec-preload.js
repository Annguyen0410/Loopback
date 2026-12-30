/* Minimal bridge for rec-overlay.html — the recording area picker. */
const { contextBridge, ipcRenderer } = require("electron");

contextBridge.exposeInMainWorld("rec", {
  done: sel => ipcRenderer.send("rec:done", sel || {}),
  cancel: () => ipcRenderer.send("rec:cancel")
});
