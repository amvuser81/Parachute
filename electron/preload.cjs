const { contextBridge, ipcRenderer } = require('electron');

function subscribe(channel, cb) {
  const listener = (_event, data) => cb(data);
  ipcRenderer.on(channel, listener);
  return () => ipcRenderer.removeListener(channel, listener);
}

contextBridge.exposeInMainWorld('parachute', {
  desktop: true,
  platform: process.platform,
  version: process.env.PA_VERSION || '0.0.6',
  selftest: process.env.PA_SELFTEST === '1',
  readertest: process.env.PA_READER_TEST === '1',
  smoke: process.env.PA_SMOKE === '1',

  // Real input / OS actions
  input: (cmd) => ipcRenderer.invoke('native:input', cmd),
  screenInfo: () => ipcRenderer.invoke('native:screen'),
  openExternal: (url) => ipcRenderer.invoke('shell:open', url),
  quit: () => ipcRenderer.send('app:quit'),
  moveWindow: (x, y) => ipcRenderer.send('window:move', { x, y }),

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

  // Voice (Windows speech recognition, always listening)
  speechStart: () => ipcRenderer.invoke('speech:start'),
  speechStop: () => ipcRenderer.invoke('speech:stop'),
  speechStatus: () => ipcRenderer.invoke('speech:status'),
  onSpeech: (cb) => subscribe('speech:event', cb),

  appInfo: () => ipcRenderer.invoke('app:info'),

  // Fast screen reader (Windows OCR, runs locally)
  readerStatus: () => ipcRenderer.invoke('reader:status'),
  readerLoad: () => ipcRenderer.invoke('reader:load'),
  readerRead: (options) => ipcRenderer.invoke('reader:read', options),
  onReader: (cb) => subscribe('reader:event', cb),
});
