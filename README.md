# Parachute

**Talk to your computer. Watch it happen.**

Parachute is a Windows desktop app that turns your words into actions. Speak or type, and Parachute moves the pointer, clicks, types, opens apps, and draws notes on top of your screen. You stay in control: move your mouse to take over, press Escape twice to end a session, and Parachute always asks for review before risky actions like sending a message or deleting files.

Parachute is an independent desktop app. All of its code, its interface and the built-in demo desktop are original to this project.

---

## Features

| Area | What Parachute does |
| --- | --- |
| Voice and text | Talk with the mic button (Windows speech recognition) or type. Mix both in one session. A new command interrupts the current task and changes direction. |
| Live screen feed | In **Live on Windows** mode, Parachute shows a live video feed of your desktop. The feed and audio are never stored. |
| Fast screen reading | In Live mode, ask "what's on my screen?", "read the text on my screen" or "show what you see". Windows OCR finds windows and text in about half a second once the reader is ready. "Find Save" or "click Save" acts on the text you name. |
| Real actions | Live mode moves your real mouse, clicks, scrolls, types text, sends key presses, opens apps, takes screenshots and shows your desktop. |
| On-screen overlay | A transparent layer over your whole screen shows circles, boxes, arrows, labels and cards. You can change the overlay text and background colors by voice. |
| Live captions | Short captions tell you what Parachute is doing while it works. |
| Takeover | Click the desktop (Studio) to take control. Parachute pauses at once. |
| Escape twice | Ends the session and clears the overlay. |
| Review before risk | Sending an email or message, deleting a file, emptying the trash and paying at checkout pause for review. A 4-second countdown continues unless you cancel. |
| Teach mode | Ask "teach me layer masks" or "teach me how to use Settings". Parachute circles the control and waits for your click. |
| Speed tiers | **Default** (up to 17x) and **Fastest** (up to 26x). Fastest runs actions faster and uses more of your allowance. |
| Mouse speed | A slider in Settings, or say "move the mouse faster" / "slow down". |
| Studio demo desktop | A full simulated Windows desktop with 7 apps: Files, Notes, Mail, Photos, Browser (with a playable 2048 game and a gear shop), Messages and Settings. Everything the agent does here is real: it clicks real buttons and types into real fields. |
| Screen awareness | Ask "what's on my screen?" in Studio and Parachute describes the open windows, notes, mail, photos, browser and cart. In Live mode it reads your real screen. |
| Voice commands for games | Play 2048 by saying "up", "down", "left", "right". |
| Point picker | In Live mode, press **Pick point**, click anywhere on your screen, then say "click there". |

---

## Install

1. Download the installer: [Parachute-Setup-0.0.5.exe](https://github.com/amvuser81/Parachute/releases/download/v0.0.5/Parachute-Setup-0.0.5.exe) (88 MB).
2. Run the file and follow the wizard. Parachute adds Desktop and Start Menu shortcuts.
3. Open **Parachute** from the Desktop or Start Menu.

The installer is per-user, so it does not need administrator rights. The build is signed with a self-signed certificate for amvuser81, so Windows may still show a SmartScreen warning: choose **More info** then **Run anyway**.

- Repository: https://github.com/amvuser81/Parachute
- Release page: https://github.com/amvuser81/Parachute/releases/tag/v0.0.5
- Direct download: https://github.com/amvuser81/Parachute/releases/download/v0.0.5/Parachute-Setup-0.0.5.exe
- SHA-256: `20765c759909ca89d98869f94c0cd04df89b2a55139ffe342a99ed8a31327f39` (size 88,119,608 bytes)

Build the installer from source with `npm install` then `npm run dist`.

## Two modes

**Studio demo** works everywhere and needs nothing extra. It shows Parachute operating a simulated desktop: watching a plan run step by step, annotations, teach mode, review pauses and speed tiers.

**Live on Windows** works in the installed app. Parachute streams your real screen into the window and acts on your real desktop.

> Put the Parachute window to one side before you use Live mode. Parachute acts where your real pointer goes. A "point" command is the safest way to aim.

### Live commands

| Say or type | Result |
| --- | --- |
| `what's on my screen?` | Reads the visible windows and text in about half a second |
| `read the text on my screen` | Lists the text Windows OCR finds on screen |
| `show what you see` | Draws boxes around the open windows and text lines |
| `find Save` | Circles that text and saves its point; then say `click there` |
| `click Save` | Finds that text on screen and clicks it |
| `open notepad` | Opens an app (notepad, calculator, paint, explorer, edge, settings, terminal, task manager, store and more) |
| `open example.com` | Opens a website in your default browser |
| `type Hello from Parachute` | Types the text into the focused window |
| `press ctrl s` / `press enter` | Sends key presses (`ctrl`, `alt`, `shift`, arrows, F1–F12, Esc, Tab ...) |
| `pick a point` then `click there` | Picks a point on your screen and clicks it |
| `click at 600 400` | Clicks at exact screen pixels |
| `scroll down 4` | Scrolls the wheel |
| `screenshot` | Saves a PNG to `Pictures\Parachute` |
| `show the desktop` | Minimises all windows |
| `show a recipe` | Writes a recipe card on your screen |

### Studio commands (examples)

| Say or type | Result |
| --- | --- |
| `play 2048` | Opens the game. Then say `up`, `down`, `left`, `right`. |
| `send an email to Ada about lunch on Friday` | Composes the mail, then asks you to review the send |
| `message Sam saying I am on my way` | Types the message, then asks you to review the send |
| `write a note about today` | Creates a titled note |
| `delete old screenshots` | Selects the file, then asks you to review the move to Trash |
| `empty the trash` | Asks you to review the permanent delete |
| `restore invoice-may` | Brings a file back from Trash |
| `search for skydiving weather and open the first result` | Searches the demo browser and opens a result |
| `add a helmet to cart` / `checkout` | Fills the cart, then asks you to review payment |
| `turn on dark mode`, `change the wallpaper to ocean` | Changes appearance |
| `change the background color to purple` | Changes the overlay color |
| `teach me layer masks` | Opens Photos, circles the Layer mask button and waits for your click |
| `show a recipe card` | Draws a recipe card on the desktop |
| `what's on my screen?` | Describes the current desktop |
| `help` | Lists commands |

## Voice

Voice uses the Windows speech recognition engine that comes with Windows. No audio leaves your computer.

If Windows has no speech language installed, Parachute shows a message and you can keep typing. To add one, open **Settings > Time & language > Speech** and install your language.

## Privacy

- Screen video, frames and microphone audio are never written to disk and never sent anywhere.
- Screen reading uses Windows OCR on your computer. Each read is kept in memory for the moment it takes and is never stored or sent anywhere.
- Sessions are not saved. Closing the app clears the desktop state.
- Parachute has no analytics, no accounts and no network calls.
- Screenshots you ask for are saved locally in `Pictures\Parachute`.
- The only network access at runtime is none.

## Build from source

Needs Node.js 18+ on Windows.

```bash
npm install
npm run dev        # web preview of the Studio demo at http://127.0.0.1:5173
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

- **Electron 33** shell with a React 18 + TypeScript renderer (Vite).
- `electron/main.cjs` owns the window, a transparent always-on-top overlay window, a live screen feed (`getDisplayMedia`), the voice helper, the screen-reader helper and the input helper.
- `electron/scripts/screen.ps1` is one long-lived PowerShell process. It uses Windows OCR (`Windows.Media.Ocr`) and Win32 window calls to read the screen in about half a second. It masks the Parachute window, so Parachute never reads its own text. When Parachute is docked to one side, it reads the strip beside it plus any small bands such as the taskbar.
- `electron/scripts/input.ps1` is one long-lived PowerShell process. It loads Win32 calls once and handles mouse moves, clicks, the wheel, text via clipboard paste, key presses via `SendKeys`, app launch and screenshots.
- `electron/scripts/speech.ps1` runs Windows `System.Speech` dictation and streams recognized phrases to the app.
- `src/lib/agent.ts` turns a sentence into a plan of steps: click a UI control, type into a field, circle something, wait for a click, ask for review, or send a real Windows action.
- `src/App.tsx` runs the plan: it moves the agent cursor, drives the real virtual-app controls, draws annotations and handles interruption, takeover and the review countdown.
- `src/apps/*` are the seven virtual desktop apps used in Studio mode.

## Limits

- Live mode reads what is visible on the primary screen. It cannot read hidden text, and OCR can misread small or stylised text.
- Screen reading needs a Windows OCR language pack. English comes with Windows. To add another language, open **Settings > Time & language > Language & region**.
- Right after launch the screen reader takes a few seconds to start. The top bar shows **OCR loading…** until it is ready.
- A few apps block simulated input (elevated windows, some games). Parachute sends the same input a person would.
- Windows speech recognition quality depends on your microphone and installed language.
- The Studio desktop is a demo desktop. It does not change your real files.

## Disclaimer

Parachute is an independent project. It is not affiliated with, endorsed by, or connected to any other product or company.
