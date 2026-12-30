const { contextBridge, ipcRenderer, webUtils } = require("electron");

contextBridge.exposeInMainWorld("api", {
  /* Store */
  load: () => ipcRenderer.invoke("store:load"),
  save: d => ipcRenderer.invoke("store:save", d),
  loadSettings: () => ipcRenderer.invoke("settings:load"),
  saveSettings: d => ipcRenderer.invoke("settings:save", d),

  /* Files */
  pickFiles: filters => ipcRenderer.invoke("file:pick", filters),
  saveCanvas: d => ipcRenderer.invoke("file:saveCanvas", d),
  savePasted: d => ipcRenderer.invoke("file:savePasted", d),
  openFile: n => ipcRenderer.invoke("file:open", n),
  revealFile: n => ipcRenderer.invoke("file:reveal", n),
  deleteFiles: names => ipcRenderer.invoke("file:delete", names),
  exportData: () => ipcRenderer.invoke("store:export"),
  openDataFolder: () => ipcRenderer.invoke("app:openDataFolder"),
  openMessenger: () => ipcRenderer.invoke("app:openMessenger"),
  resizeImage: d => ipcRenderer.invoke("image:resize", d),
  // Drag & drop: electron no longer exposes File.path; use webUtils
  storeDroppedFiles: files => {
    const paths = files
      .map(f => { try { return webUtils.getPathForFile(f); } catch { return null; } })
      .filter(Boolean);
    return ipcRenderer.invoke("file:storePaths", paths);
  },
  fileUrl: n => `local-file:///${encodeURIComponent(n)}`,

  /* Voice */
  saveVoice: d => ipcRenderer.invoke("voice:save", d),

  /* Misc */
  notify: o => ipcRenderer.invoke("notify:show", o),
  /* Local reminders — the timer lives in main so they fire with every window closed. */
  reminders: {
    add: o => ipcRenderer.invoke("reminders:add", o),
    list: () => ipcRenderer.invoke("reminders:list"),
    cancel: id => ipcRenderer.invoke("reminders:cancel", id)
  },
  setTheme: m => ipcRenderer.invoke("theme:set", m),
  openMonitor: () => ipcRenderer.send("monitor:open"),

  /* Automation workspace — a separate window with its own preload and IPC namespace. The chat window may
     only open it and read its status; everything else is refused by src/main/ipc-policy.js. */
  automation: {
    open: route => ipcRenderer.invoke("automation:open", route),
    status: () => ipcRenderer.invoke("automation:status")
  },

  /* Quick note popup (also on the global Ctrl+Alt+N hotkey) */
  openQuickNote: () => ipcRenderer.send("quick:open"),

  /* Floating PiP chat bubble */
  openPip: () => ipcRenderer.send("pip:open"),
  togglePip: () => ipcRenderer.send("pip:toggle"),
  /* Open the floating BAR (collapsed, docked) right away. */
  openPipBar: side => ipcRenderer.send("pip:openbar", side),
  /* Put the whole app away: hide the chat window, keep the floating bar. */
  tuckIntoBar: () => ipcRenderer.send("app:tuckIntoBar"),
  /* "Start with Windows" — resolves to the state the OS reports. */
  setStartAtLogin: on => ipcRenderer.invoke("app:startAtLogin", !!on),
  /* Automatic updates (main process checks, verifies and installs). */
  updater: {
    status: () => ipcRenderer.invoke("app:updateStatus"),
    check: opts => ipcRenderer.invoke("app:checkUpdate", opts || {}),
    install: () => ipcRenderer.invoke("app:installUpdate"),
    postpone: () => ipcRenderer.invoke("app:postponeUpdate"),
    onStatus: cb => ipcRenderer.on("app:update", (e, s) => cb(s))
  },
  pip: {
    expand: () => ipcRenderer.send("pip:expand"),
    collapse: () => ipcRenderer.send("pip:collapse"),
    close: () => ipcRenderer.send("pip:close"),
    flip: () => ipcRenderer.send("pip:flip"),
    resize: () => ipcRenderer.send("pip:resize"),
    maximize: () => ipcRenderer.send("pip:maximize"),
    dock: side => ipcRenderer.send("pip:dock", side),
    dragStart: () => ipcRenderer.invoke("pip:getpos"),
    dragTo: pos => ipcRenderer.send("pip:dragto", pos),
    resizeTo: size => ipcRenderer.send("pip:resizeto", size),
    getOrient: () => ipcRenderer.invoke("pip:getorient"),
    /* Authoritative current state — pulled once on init, because the
       pip:state push can arrive before the listener exists. */
    getState: () => ipcRenderer.invoke("pip:getstate"),
    onOrient: cb => ipcRenderer.on("pip:orient", (e, m) => cb(m)),
    onState: cb => ipcRenderer.on("pip:state", (e, s) => cb(s)),
    onMaximized: cb => ipcRenderer.on("pip:maximized", (e, on) => cb(!!on)),
    /* A one-line tip from main — e.g. the way back after the app was tucked
       away into the bar. */
    onHint: cb => ipcRenderer.on("pip:hint", (e, d) => cb(d || {}))
  },

  /* Floating camera bubble window (while recording from the collapsed bubble) */
  cam: {
    open: opts => ipcRenderer.invoke("cam:open", opts || {}),
    close: () => ipcRenderer.send("cam:close"),
    frame: dataUrl => ipcRenderer.send("cam:frame", dataUrl),
    state: s => ipcRenderer.send("cam:state", s),
    onMoved: cb => ipcRenderer.on("cam:moved", (e, d) => cb(d)),
    onResized: cb => ipcRenderer.on("cam:resized", (e, d) => cb(d)),
    onClosed: cb => ipcRenderer.on("cam:closed", () => cb())
  },

  /* Text selection mode — the floating bar's 7th button. Main watches the mouse
     for double-click / drag while it is on and force-copies text from anywhere. */
  textsel: {
    toggle: () => ipcRenderer.invoke("textsel:toggle"),
    getState: () => ipcRenderer.invoke("textsel:get"),
    onState: cb => ipcRenderer.on("textsel:state", (e, s) => cb(s)),
    onEvent: cb => ipcRenderer.on("textsel:event", (e, d) => cb(d))
  },

  /* Realtime cross-window sync */
  broadcastState: d => ipcRenderer.send("state:broadcast", d),
  onStateChanged: cb => ipcRenderer.on("state:changed", (e, d) => cb(d)),
  onSettingsChanged: cb => ipcRenderer.on("settings:changed", (e, d) => cb(d)),

  /* Screenshots + screen recordings + media library */
  capture: {
    startShot: () => ipcRenderer.invoke("capture:startShot"),
    // Ask WHERE/with what to record: drag a region or pick full screen, plus
    // the camera/microphone states chosen before recording starts.
    pickRegion: opts => ipcRenderer.invoke("capture:pickRegion", opts || {}),
    list: () => ipcRenderer.invoke("capture:list"),
    save: (name, data) => ipcRenderer.invoke("capture:save", { name, dataUrl: typeof data === "string" ? data : undefined, buffer: data instanceof ArrayBuffer ? data : undefined }),
    remove: names => ipcRenderer.invoke("capture:delete", names),
    download: name => ipcRenderer.invoke("capture:download", name),
    reveal: name => ipcRenderer.invoke("capture:reveal", name),
    openFolder: () => ipcRenderer.invoke("capture:openFolder"),
    setContentProtection: on => ipcRenderer.invoke("capture:setContentProtection", !!on),
    // While a recording runs, keep this window's timers unthrottled and the
    // display awake so the frame pump cannot stall.
    recordingActive: on => ipcRenderer.invoke("capture:recordingActive", !!on),
    broadcast: info => ipcRenderer.send("capture:broadcast", info),
    onSaved: cb => ipcRenderer.on("capture:saved", (e, info) => cb(info)),
    // The review window deleted a capture it had just taken — an open media
    // library must drop that card instead of showing a file that is gone.
    onRemoved: cb => ipcRenderer.on("capture:removed", (e, info) => cb(info)),
    // The review card printed a note into the capture it just took: the card on
    // screen is now the old picture and has to be re-read.
    onUpdated: cb => ipcRenderer.on("capture:updated", (e, info) => cb(info)),
    // A region screenshot that produced nothing (clicked instead of dragging,
    // crop failed…) — the overlay would otherwise vanish silently.
    onFailed: cb => ipcRenderer.on("shot:failed", (e, info) => cb(info))
  }
});

/* No monitorApi here on purpose. The chat window has no use for the monitor's bridge (system metrics, the
   proxy, feed fetches); those channels are restricted to monitor.html by src/main/ipc-policy.js and the
   preload should not offer what main will refuse. */
