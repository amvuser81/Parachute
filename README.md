# Parachute

**Control your whole PC with your voice.**

Parachute is a small, always-listening Windows popup that turns spoken commands into real actions on your computer. It reads your screen with Windows OCR, clicks any text it can see, types, presses keys, scrolls, moves your mouse, opens apps, folders and websites, switches and closes windows, controls media and volume, and more. There is no chat window, no text box and no screen feed: just a small popup that shows when Parachute is listening.

Parachute is an independent project. All of its code and its interface are its own.

---

## Features

| Area | What Parachute does |
| --- | --- |
| Small voice-only popup | A 400×216 always-on-top popup in the bottom-right corner shows **Listening…**, **Working…**, **Paused**, the last heard phrase and the reply. It appears without taking focus from your open window, so typing, keys and window commands go to your app. Drag it by its top bar. It has Pause/Resume, Retry (when the voice engine needs it) and Close. There is no text input, no chat and no settings window. |
| Live listening | Windows speech recognition runs continuously from launch. Speak a command at any time; you do not press a button first. |
| Stop and redirect at once | Say **stop** (or cancel, abort, never mind) to cancel the current task at once. A new command interrupts the current task too, so you can ask for something else straight away. |
| Ready at launch | The screen reader (Windows OCR), input helper and voice engine all start as the app opens, before the popup appears. "whats on my screen" is read in about half a second. |
| Natural phrasing | Apostrophes are optional: "whats on my screen", "what's on my screen?" and "what is on the screen" all work. Wake words ("Hey Parachute"), polite lead-ins ("Can you ...") and final punctuation are ignored. |
| Click any text on screen | **click**, **double click** and **right click** find text with OCR and click it with your real mouse. **find** circles the text, then **click it**, **double click it** or **right click it** works on the same target. |
| No screen streaming | Parachute never captures or streams screen video into the app. Windows OCR reads text on your computer, one read in memory at a time. |
| Full PC control | Type text, press keys and shortcuts, scroll, move the mouse, click at exact pixels, pick a point, open apps, folders and websites, search the web or YouTube, switch, close, minimize, maximize, restore and snap windows, show the desktop, lock the PC, control volume and media, read the clipboard, take screenshots and more. |
| On-screen overlay | A transparent layer draws circles, boxes and labels over your screen for **find**, **click**, **show what you see**, **mark** and **pick a point**. It hides again after each action. |
| Chained commands | Join two commands with "then": "open notepad then type hello", "find Save then click it", "pick a point then click there". |
| Pause and resume | Say "pause listening" or "stop listening" to make Parachute ignore commands, and "start listening" or "resume listening" to continue. Or press the Pause/Resume button. The microphone stays open while paused so Parachute can hear "start listening". |
| Quit by voice | Say "quit parachute", "exit" or "goodbye" to close the app. |

---

## Install

1. Download the installer: [Parachute-Setup-0.0.6.exe](https://github.com/amvuser81/Parachute/releases/download/v0.0.6/Parachute-Setup-0.0.6.exe) (88 MB).
2. Run the file and follow the wizard. Parachute adds Desktop and Start Menu shortcuts.
3. Open **Parachute** from the Desktop or Start Menu. The popup appears in the bottom-right corner and starts listening.

The installer is per-user, so it does not need administrator rights. The build is signed with a self-signed certificate for amvuser81, so Windows may still show a SmartScreen warning: choose **More info** then **Run anyway**.

- Repository: https://github.com/amvuser81/Parachute
- Release page: https://github.com/amvuser81/Parachute/releases/tag/v0.0.6
- Direct download: https://github.com/amvuser81/Parachute/releases/download/v0.0.6/Parachute-Setup-0.0.6.exe
- SHA-256: `e6402fadf03e150fdb387e02f91bd80e14e77abd49f02b771c8e54c24ec329a0` (size 88,097,072 bytes)

Build the installer from source with `npm install` then `npm run dist`.

## Voice commands

Say any of these at any time while the popup shows **Listening…**.

### Read and find on screen

| Say | Result |
| --- | --- |
| `what's on my screen` / `whats on my screen` / `what do you see` | Reads the front window, visible text and open windows in about half a second |
| `read the text on my screen` | Lists the text Windows OCR finds on screen |
| `show what you see` | Draws boxes around the open windows and text lines for a few seconds |
| `what windows are open` | Lists the open windows, with the front one marked |
| `find Save` / `where is the Save button on my screen` | Circles that text on screen and remembers it |
| `click Save` / `click the Save button` | Finds that text and clicks it with the real mouse |
| `double click Open Item` | Finds that text and double-clicks it |
| `right click Context Area` | Finds that text and right-clicks it |
| `click it` / `double click it` / `right click it` / `click there` | Acts on the text from **find** (or on the saved point from **pick a point**) |

Text that contains words like "item", "box" or "field" works as a full label. For example, "double click Open Item" clicks the "Open Item" button.

### Mouse and scrolling

| Say | Result |
| --- | --- |
| `pick a point` | Shows a crosshair; click anywhere on your screen to save that point |
| `click there` | Clicks the saved point (or the last found text) |
| `pick a point then click there` | Picks and clicks in one command |
| `click at 600 400` | Clicks at exact screen pixels |
| `move the mouse to 600 400` | Glides the pointer to that pixel |
| `click` / `double click` / `right click` | Clicks at the current pointer position |
| `scroll down 4` / `scroll up two` | Turns the mouse wheel (1 to 50 notches; the default is 3) |
| `scroll left 2` / `scroll right` | Horizontal wheel |
| `scroll down a page` / `page up` / `page down` | Page up or page down |
| `scroll to the top` / `scroll to the bottom` | Jumps to the top or bottom of the page |

### Type and keys

| Say | Result |
| --- | --- |
| `type Hello from Parachute` | Types the text into the focused window (puts it on the clipboard and pastes it) |
| `press ctrl s` / `press enter` / `press f5` | Sends keys (`ctrl`, `alt`, `shift`, arrows, Enter, Tab, Esc, F1–F24, Page Up/Down, Home, End, Delete and more) |
| `press ctrl shift escape` | Sends key combinations; e.g. opens Task Manager |
| `press the Save button` / `press Save` | If the words are not a key, finds that text and clicks it |
| `copy` / `paste` / `cut` / `select all` | Standard editing shortcuts |
| `undo` / `redo` / `save` / `save as` / `print` / `refresh` | Standard shortcuts |
| `go back` / `go forward` | Browser back and forward |
| `new tab` / `close tab` / `next tab` / `previous tab` | Tab shortcuts |
| `switch windows` / `next window` / `alt tab` | Switches to the next window |
| `what's on my clipboard` | Reads the text on the clipboard |

### Apps, folders and websites

| Say | Result |
| --- | --- |
| `open notepad` / `open the calculator app` / `open paint` | Opens an app from the built-in list (see below) |
| `open the downloads folder` | Opens your Downloads folder (also documents, desktop, pictures, music, videos, home, recycle bin) |
| `open example.com` | Opens a website in your default browser |
| `open youtube` / `open github` | Opens a popular site from the built-in list (see below) |
| `search for cats` / `google cats` / `look up cats` | Searches the web |
| `play jazz on youtube` / `search youtube for jazz` | Searches YouTube |

**Apps:** notepad, calculator, paint, file explorer, edge, chrome, firefox, settings, terminal, powershell, cmd (command prompt), task manager, snipping tool, store, camera, photos, clock, calendar, mail, spotify, whatsapp, word, excel, powerpoint, outlook, onenote, discord, steam, teams, xbox, control panel, device manager, visual studio code, registry editor.

**Sites:** youtube, google, gmail, github, reddit, netflix, amazon, wikipedia, twitter (x), facebook, instagram, maps, linkedin, twitch, weather.

**Folders:** downloads, documents, desktop, pictures, music, videos, home, recycle bin.

You can also use `launch` or `start` instead of `open`.

### Windows, media and system

| Say | Result |
| --- | --- |
| `switch to Chrome` / `switch to calculator` / `focus Settings` | Brings an open window to the front (matches the window title or the app name) |
| `close this window` / `close it` | Sends Alt+F4 to the front window |
| `close calculator` / `close notepad` | Brings that window to the front, then closes it |
| `minimize` / `maximize` / `restore` | Window state controls |
| `snap left` / `snap right` | Snaps the front window to the left or right half |
| `show the desktop` / `minimize all windows` | Shows the desktop |
| `lock the computer` | Locks Windows |
| `volume up` / `volume down` / `mute` | Volume keys (five steps up or down; mute toggles) |
| `play` / `pause` / `next track` / `previous track` | Media keys |
| `screenshot` / `take a screenshot` | Saves a PNG to `Pictures\Parachute` |
| `what time is it` / `what's the date` | Replies with the time or date |
| `help` | Lists example commands in the popup |

### Control words and chaining

| Say | Result |
| --- | --- |
| `stop` / `stop it` / `cancel` / `abort` / `never mind` | Cancels the current task at once |
| `pause listening` / `stop listening` | Ignores commands until you resume (the microphone stays open for "start listening") |
| `start listening` / `resume listening` | Resumes listening (replies "Still listening." if already listening) |
| `quit parachute` / `exit` / `goodbye` | Closes Parachute |
| `open notepad then type hello` | Runs both commands in order |
| `find Save then click it` | Finds the text, then clicks it |
| `pick a point then click there` | Picks a point, then clicks it |

If Parachute does not know a phrase, it says so in the popup and keeps listening. Say **help** for examples.

## Voice

Voice uses the Windows speech recognition engine that comes with Windows. No audio leaves your computer and nothing is recorded or saved.

Parachute starts listening as the app opens. If Windows has no speech language installed, or the microphone is not available, the popup shows **Voice is not ready** with the reason and a **Retry** button. To add a speech language, open **Settings > Time & language > Speech** and install your language.

Because the microphone stays open, background speech can be taken as a command. Say **pause listening** (or press Pause) to make Parachute ignore commands until you say **start listening** or **resume listening**.

## Privacy

- Parachute does not stream or record your screen. There is no screen video feed.
- Screen reading uses Windows OCR on your computer. Each read is kept in memory for the moment it takes and is never stored or sent anywhere.
- Microphone audio is processed by Windows speech recognition on your computer and is never written to disk or sent anywhere.
- Parachute has no analytics, no accounts and makes no network calls of its own.
- Screenshots you ask for are saved locally in `Pictures\Parachute`.
- The clipboard is used when you type text or ask what is on the clipboard.

## Build from source

Needs Node.js 18+ on Windows.

```bash
npm install
npm run dev        # Vite dev server (popup page at http://127.0.0.1:5173)
npm run dev:app    # Electron app against the dev server (start npm run dev first)
npm run build      # typecheck and build the renderer
npm start          # run Electron on the built files
npm run dist       # build the NSIS installer into release/
```

`npm install` may need to download the Electron binary. If it was skipped:

```bash
node node_modules/electron/install.js
```

### Signing a build

Release builds are signed with the self-signed certificate `CN=amvuser81` in the current user's Windows certificate store. Without the certificate, `npm run dist` still builds, but the installer comes out unsigned.

In PowerShell, from the project folder:

```powershell
$pw = 'choose-a-password'
$pwd = ConvertTo-SecureString $pw -AsPlainText -Force
$cert = Get-ChildItem Cert:\CurrentUser\My -CodeSigningCert | Where-Object { $_.Subject -eq 'CN=amvuser81' } | Select-Object -First 1
Export-PfxCertificate -Cert $cert -FilePath "$env:TEMP\amvuser81.pfx" -Password $pwd
$env:CSC_LINK = "$env:TEMP\amvuser81.pfx"
$env:CSC_KEY_PASSWORD = $pw
npm run dist
```

Check the signed installer (the name shows the version): `Get-AuthenticodeSignature release\Parachute-Setup-*.exe` must show `Valid` and signer `CN=amvuser81`. Delete `amvuser81.pfx` after the build.

## How it is built

- **Electron 33** shell with a React 18 + TypeScript renderer (Vite). The renderer is only the small popup and the transparent overlay.
- `electron/main.cjs` owns the popup window, the overlay window and three long-lived PowerShell helpers. It copies the helper scripts, then starts the screen reader, the input helper and the speech helper at once, before the popup loads, so OCR, input and voice are warm when the app opens.
- `electron/scripts/screen.ps1` uses Windows OCR (`Windows.Media.Ocr`) and Win32 window calls to read the primary screen in about half a second. It masks the popup so Parachute never reads its own text.
- `electron/scripts/speech.ps1` runs Windows `System.Speech` dictation (no apostrophes are needed in commands) as a continuous loop and streams recognized phrases to the app. It stops on its own if the app closes.
- `electron/scripts/input.ps1` loads Win32 calls once and handles mouse moves, clicks, the wheel, text via clipboard paste, key presses via `SendKeys`, app, folder and site launch, window focus (with title and process matching), safe window close, window snapping, media and volume keys, locking, clipboard reading and screenshots.
- `src/lib/agent.ts` is the command planner. It normalizes the spoken phrase (apostrophes, punctuation, wake words), matches it against the command patterns and returns steps. It supports more than 60 command patterns and chaining with "then".
- `src/lib/reader.ts` matches OCR words and lines to find the text you name and words the replies.
- `src/App.tsx` runs the plan: it calls the overlay, the screen reader and the real Windows input helper, handles stop and interruption, and paints the popup.
- `src/overlay.ts` draws circles, boxes and labels on the transparent overlay window.

## Limits

- Parachute reads the primary screen only. It cannot read hidden text, and OCR can misread small, low-contrast or stylised text.
- When several places on screen match the words you say, Parachute uses the first match OCR finds.
- Screen reading needs a Windows OCR language pack. English comes with Windows. To add another language, open **Settings > Time & language > Language & region**.
- The screen reader takes a moment to load at launch. The popup shows an OCR dot that turns green when it is ready; commands that read the screen wait for it.
- Speech recognition quality depends on your microphone, your Windows speech language and background noise. Say **pause listening** (or press Pause) to make Parachute ignore commands while you talk to other people; it still listens for **start listening**.
- `close <app>` brings the window to the front first and closes it only when it is confirmed in front. It can close apps that are not saved, just like Alt+F4.
- Elevated apps (Run as administrator) can block simulated input; Parachute sends the same mouse and key input a person would.
- `type` puts the text on the clipboard and pastes it, so it replaces the clipboard contents.
- Volume and mute keys change the Windows system volume.
- The helpers use Windows PowerShell, which comes with Windows.

## Disclaimer

Parachute is an independent project. It is not affiliated with, endorsed by, or connected to any other product or company.
