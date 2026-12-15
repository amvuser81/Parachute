// Renders build/icon.png (512x512) from inline SVG using Electron.
// Usage: npx electron scripts/make-icon.cjs
const { app, BrowserWindow } = require('electron');
const path = require('path');
const fs = require('fs');

const svg = `
<svg xmlns="http://www.w3.org/2000/svg" width="512" height="512" viewBox="0 0 512 512">
  <defs>
    <linearGradient id="bg" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="#5eead4"/>
      <stop offset="0.55" stop-color="#14b8a6"/>
      <stop offset="1" stop-color="#0f766e"/>
    </linearGradient>
    <linearGradient id="canopy" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="#ffffff"/>
      <stop offset="1" stop-color="#ccfbf1"/>
    </linearGradient>
  </defs>
  <rect x="16" y="16" width="480" height="480" rx="112" fill="url(#bg)"/>
  <path d="M96 238C96 148 168 86 256 86s160 62 160 152c-27-20-54-20-80 0-27-20-53-20-80 0-27-20-53-20-80 0-26-20-53-20-80 0Z" fill="url(#canopy)"/>
  <path d="M196 240 256 400M316 240 256 400" stroke="#ffffff" stroke-width="14" stroke-linecap="round" fill="none" opacity="0.95"/>
  <circle cx="256" cy="400" r="24" fill="#ffffff"/>
</svg>`;

const html = `<!doctype html><html><body style="margin:0;background:transparent">${svg}</body></html>`;

app.disableHardwareAcceleration();
app.whenReady().then(async () => {
  const win = new BrowserWindow({
    width: 512,
    height: 512,
    show: false,
    frame: false,
    transparent: true,
    webPreferences: { offscreen: true },
  });
  await win.loadURL('data:text/html;charset=utf-8,' + encodeURIComponent(html));
  await new Promise((r) => setTimeout(r, 400));
  const image = await win.webContents.capturePage();
  const out = path.join(__dirname, '..', 'build', 'icon.png');
  fs.mkdirSync(path.dirname(out), { recursive: true });
  fs.writeFileSync(out, image.toPNG());
  console.log('ICON_WRITTEN ' + out + ' ' + image.getSize().width + 'x' + image.getSize().height);
  app.quit();
});
