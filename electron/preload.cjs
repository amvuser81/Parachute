const { contextBridge, ipcRenderer } = require('electron');

function subscribe(channel, cb) {
  const listener = (_event, data) => cb(data);
  ipcRenderer.on(channel, listener);
  return () => ipcRenderer.removeListener(channel, listener);
}

contextBridge.exposeInMainWorld('parachute', {
  desktop: true,
  platform: process.platform,
  version: process.env.PA_VERSION || '0.0.13',
  selftest: process.env.PA_SELFTEST === '1',
  readertest: process.env.PA_READER_TEST === '1',
  smoke: process.env.PA_SMOKE === '1',

  // Real input / OS actions
  input: (cmd) => ipcRenderer.invoke('native:input', cmd),
  screenInfo: () => ipcRenderer.invoke('native:screen'),
  openExternal: (url) => ipcRenderer.invoke('shell:open', url),
  quit: () => ipcRenderer.send('app:quit'),
  moveWindow: (x, y) => ipcRenderer.send('window:move', { x, y }),
  log: (msg) => ipcRenderer.send('app:log', String(msg)),

  // Overlay window
  overlayShow: () => ipcRenderer.invoke('overlay:show'),
  overlayHide: () => ipcRenderer.invoke('overlay:hide'),
  overlayDraw: (items) => ipcRenderer.send('overlay:draw', items),
  overlayClear: () => ipcRenderer.send('overlay:clear'),
  overlayPick: () => ipcRenderer.invoke('overlay:pick'),
  overlayCancelPick: () => ipcRenderer.invoke('overlay:cancelpick'),
  onOverlay: (cb) => subscribe('overlay:render', cb),
  onPickMode: (cb) => subscribe('overlay:pickmode', cb),
  sendPicked: (payload) => ipcRenderer.send('overlay:picked', payload),

  // Voice (local Parakeet, always listening)
  speechStart: () => ipcRenderer.invoke('speech:start'),
  speechStop: () => ipcRenderer.invoke('speech:stop'),
  speechStatus: () => ipcRenderer.invoke('speech:status'),
  speechTranscribe: (wav) => ipcRenderer.invoke('speech:transcribe', wav),
  speak: (text) => ipcRenderer.invoke('speech:say', text),
  onSpeech: (cb) => subscribe('speech:event', cb),
  micGet: () => ipcRenderer.invoke('mic:get'),
  micSet: (pref) => ipcRenderer.invoke('mic:set', pref),

  appInfo: () => ipcRenderer.invoke('app:info'),
  clipboardWrite: (text) => ipcRenderer.invoke('clipboard:write', text),

  // Fast screen reader (Windows OCR, runs locally)
  readerStatus: () => ipcRenderer.invoke('reader:status'),
  readerLoad: () => ipcRenderer.invoke('reader:load'),
  readerRead: (options) => ipcRenderer.invoke('reader:read', options),
  readerVerify: (rect) => ipcRenderer.invoke('reader:verify', rect),
  readerUia: () => ipcRenderer.invoke('reader:uia'),
  onReader: (cb) => subscribe('reader:event', cb),

  // Teach Parachute new tasks with Freebuff
  freebuffOpen: () => ipcRenderer.invoke('freebuff:open'),
  freebuffProbe: () => ipcRenderer.invoke('freebuff:probe'),
  skillsList: () => ipcRenderer.invoke('skills:list'),
  onSkillsChanged: (cb) => subscribe('skills:changed', cb),
  saveSkill: (skill) => ipcRenderer.invoke('skills:save', skill),
  importSkillDialog: () => ipcRenderer.invoke('skills:import-dialog'),
  openSkillsFolder: () => ipcRenderer.invoke('skills:open-folder'),

  teachShow: (options) => ipcRenderer.invoke('teach:show', options),
  teachHide: () => ipcRenderer.invoke('teach:hide'),
  teachClose: () => ipcRenderer.invoke('teach:close'),
  teachSetState: (state) => ipcRenderer.send('teach:set-state', state),
  teachGetState: () => ipcRenderer.invoke('teach:get-state'),
  onTeachState: (cb) => subscribe('teach:state', cb),
  teachAction: (action) => ipcRenderer.send('teach:action', action),
  onTeachEvent: (cb) => subscribe('teach:event', cb),

  // Teach overlay capture mode
  overlayTeachSet: (state) => ipcRenderer.send('overlay:teachstate', state),
  onOverlayTeach: (cb) => subscribe('overlay:teachstate', cb),
  sendTeachClick: (payload) => ipcRenderer.send('overlay:teachclick', payload),
  sendTeachAction: (payload) => ipcRenderer.send('overlay:teachaction', payload),
  onOverlayTeachAction: (cb) => subscribe('overlay:teach-event', cb),

  // Tray menu events
  onTray: (cb) => subscribe('tray:event', cb),
  traySetPaused: (paused) => ipcRenderer.send('tray:paused', !!paused),
});
