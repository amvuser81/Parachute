# Parachute

**Control your whole PC with your voice.**

Parachute is a small, always-listening Windows popup that turns spoken commands into real actions on your computer. It reads your screen with Windows OCR and Windows UI Automation (accessibility), clicks any text or control it can find, types, presses keys, scrolls, moves your mouse, opens apps, folders and websites, switches and closes windows, controls media and volume, and more. There is no chat window, no text box and no screen feed: just a small popup that shows when Parachute is listening.

Parachute is an independent project. All of its code and its interface are its own.

---

## Features

| Area | What Parachute does |
| --- | --- |
| Small voice-only popup | A 400×216 always-on-top popup in the bottom-right corner shows **Listening…**, **Working…**, **Paused**, the last heard phrase, the reply and action buttons when needed. It appears without taking focus from your open window, so typing, keys and window commands go to your app. Because it never takes focus, Windows shows no taskbar button for it; use the tray icon to show it again. Drag it by its top bar. It has Pause/Resume, Retry (when the voice engine needs it), Close and a **Mic** button that opens a microphone picker. There is no text input, no chat and no settings window. |
| Tray icon | A Parachute icon in the Windows notification area shows the popup (and moves it back on-screen if it was dragged away), opens **Teach Parachute new tasks with Freebuff**, pauses or resumes listening, and quits the app. Click or double-click the icon to show the popup. On Windows 11 it may sit in the tray overflow menu; drag it onto the taskbar to keep it visible. |
| Live listening | Local Parakeet speech recognition runs continuously from launch. Speak a command at any time; you do not press a button first. The popup shows the microphone in use and a live input meter, then shows **Hearing you…** and **Transcribing…** while it works. Use **Mic** to pick another input from the connected microphones. Parachute remembers the choice; if that microphone is gone or busy, it uses Automatic for that session and tries the saved microphone again at the next launch. Automatic skips virtual inputs such as Steam Streaming Microphone. |
| Speech self-repair | Before a command runs, Parachute fixes clear mishearings (for example `clique on wiki` → `click on wiki`, `quick on wiki` → `click on wiki`, `go too git hub` → `go to github`, `open you tube` → `open youtube`, `write click Save` → `right click Save`, `wicky` → `wiki`, `go to youtub` → `go to youtube`, `scrol down` → `scroll down`). Fuzzy repair is conservative: a phrase that already parses as a real command, or a normal label such as `pull requests`, `readme`, `safe`, `watch later` or `search for amazing`, is left unchanged. If a click, short label, site search or screen task still needs a screen label, Parachute compares its target words with visible OCR text, accessible control names and skill phrases, and fixes a close match such as `click on projecks` → `click on Projects` or the query in `go to youtube and search for zebres` when Zebras is visible. Each repair is logged as `voice fixed`. |
| Stop and redirect at once | Say **stop** (or cancel, abort, never mind) to cancel the current task at once. A new command interrupts the current task too, so you can ask for something else straight away. |
| Ready at launch | The screen reader (Windows OCR), input helper and voice engine all start as the app opens, before the popup appears. "whats on my screen" is read in about half a second. |
| Natural phrasing | Apostrophes are optional: "whats on my screen", "what's on my screen?" and "what is on the screen" all work. Wake words ("Hey Parachute"), polite lead-ins ("Can you ...") and final punctuation are ignored. |
| Click any text or control on screen | **click**, **double click** and **right click** find a target with Windows OCR and Windows UI Automation (buttons, links, tabs, menus, fields) and click it with your real mouse. When both point at the same place, the accessible control box is used for the click and OCR double-checks the label. An exact accessible control, or an accessible result link during a search-results circle, can be used when OCR misses it. **find** circles the text, then **click it**, **double click it** or **right click it** works on the same target. |
| Smart screen labels and site workflows | Short on-screen labels work on their own: on GitHub, `projects` or `go to projects` clicks the Projects tab, and `click on wiki` clicks the Wiki tab when visible. If a site label is not on screen, `click on wiki` opens Wikipedia instead. `go to youtube and search for zebras` opens YouTube results and circles a zebra video link (falling back to OCR if accessibility does not see the link). `go to github and search for react` opens GitHub search results. |
| OCR second-pass check | Every OCR read that reaches you or starts an action gets a second OCR pass from a fresh crop. Before Parachute finds, clicks or verifies text, the crop is sized to the target, upscaled up to 3×, made high-contrast grayscale, and flipped to dark text on light for dark themes. Parachute needs both readings to match the target and each other at `0.80` or higher, and the second pass must locate the matched words at the same place as the first target. If the readings disagree, the words move, or the check cannot run, the task stops and offers teach mode instead of acting on a misread. Recorded click labels use the same check and become `clickPoint` when the label is not confirmed. Screen-reading answers also verify the lines they show or mark (both readings must agree, cover at least 80% of the first line, and sit in the same place), report a confidence, and leave out lines the second pass cannot confirm. Missing word positions fail closed. If a line's check is unavailable, confirmed lines can still show with the unconfirmed count. |
| No screen streaming | Parachute never captures or streams screen video into the app. Windows OCR reads text on your computer, one read in memory at a time. |
| Full PC control | Type text, press keys and shortcuts, scroll, move the mouse, click at exact pixels, pick a point, open apps, folders and websites, search the web or YouTube, switch, close, minimize, maximize, restore and snap windows, show the desktop, lock the PC, control volume and media, read the clipboard, take screenshots and more. |
| On-screen overlay | A transparent layer draws circles, boxes and labels over your screen for **find**, **click**, **show what you see**, **mark** and **pick a point**. It hides again after each action. |
| Chained commands | Join two commands with "then": "open notepad then type hello", "find Save then click it", "pick a point then click there". After opening an app, Parachute waits until the new window is in front before it types. "find X then click it" uses a quick locate step (about 0.3 s before the click instead of 2.2 s) and picks a standalone button label over the same word inside a sentence. |
| Teach Parachute new tasks with Freebuff | **Makes verifiable repeatable tasks less repetitive.** Opens the Freebuff referral link in your default browser and waits with an internal ping until Freebuff is ready. Parachute then loads a `/mission` prompt onto your clipboard automatically, so you only paste it into a new Freebuff chat. Freebuff works on its own, follows the detailed GitHub guide and writes the skill file directly into your Parachute skills folder. Parachute waits for Freebuff to finish, validates the file, updates the teach window and speaks an audible confirmation. It also records your clicks and spoken steps on a full-screen overlay. Skills are saved as local JSON files when you tap **Approve this workflow**. Stop button, voice **stop**, and window close cancel cleanly, and teach mode can start again at any time. |
| Confidence scores and teach offer | Unknown phrases and screen targets need an internal confidence score before a task starts or continues (0.75 for commands, 0.80 for screen targets). If a score is too low, Parachute replies exactly `Sorry, but I was unable to complete your requested task; would you like to teach this task?` and waits for an answer. If you start talking, the offer hides at once (self-heal) and your next words still count as the answer: yes, yeah, sure, ok, okay, I guess and others start teach mode; a clear command runs instead; no, not now, skip and similar dismiss it. |
| Install skills easily | Skills are simple JSON files stored in `%APPDATA%\Parachute\skills`. Freebuff can write the file directly into that folder from the `/mission` prompt; Parachute detects it without a restart and says an audible confirmation with the phrase to run it. Updates with the same `id` are detected too. You can also import from a `.json` file, paste the JSON, or drag a file onto the teach window as a backup. Only safe declarative steps are allowed: no scripts, installers or arbitrary code, and `launch` steps are limited to built-in apps, folders, sites and web/protocol links. |
| Pause and resume | Say "pause listening" or "stop listening" to make Parachute ignore commands, and "start listening" or "resume listening" to continue. Or press the Pause/Resume button. The microphone stays open while paused so Parachute can hear "start listening". |
| Quit by voice | Say "quit parachute", "exit" or "goodbye" to close the app. |

---

## Install

1. Download the installer: [Parachute-Setup-0.0.12.exe](https://github.com/amvuser81/Parachute/releases/download/v0.0.12/Parachute-Setup-0.0.12.exe) (119 MB).
2. Run the file and follow the wizard. Parachute adds Desktop and Start Menu shortcuts.
3. Open **Parachute** from the Desktop or Start Menu. The popup appears in the bottom-right corner with a tray icon and starts listening.

The installer is per-user, so it does not need administrator rights. The build is signed with a self-signed certificate for amvuser81, so Windows may still show a SmartScreen warning: choose **More info** then **Run anyway**.

- Repository: https://github.com/amvuser81/Parachute
- Release page: https://github.com/amvuser81/Parachute/releases/tag/v0.0.12
- Direct download: https://github.com/amvuser81/Parachute/releases/download/v0.0.12/Parachute-Setup-0.0.12.exe
- SHA-256: `ff110f4c5e78de77423f68e76e4ecedc06088b9ff933f698fd114b56f47c7ba2` (size 118893760 bytes)
- Teach with Freebuff, skill format and confidence scores: [docs/TEACHING.md](docs/TEACHING.md)
- Freebuff skill-writing instructions: [docs/FREEBUFF_SKILLS.md](docs/FREEBUFF_SKILLS.md)
- Log fields, test flags and troubleshooting: [docs/TROUBLESHOOTING.md](docs/TROUBLESHOOTING.md)

Build the installer from source with `npm install` then `npm run dist`.

## Voice commands

Say any of these at any time while the popup shows **Listening…**.

### Read and find on screen

| Say | Result |
| --- | --- |
| `what's on my screen` / `whats on my screen` / `what do you see` | Reads the front window, open windows and visible text. Shown text lines are verified by the second OCR pass with a confidence score; unconfirmed lines are counted, not shown. |
| `read the text on my screen` | Lists the screen text confirmed by both OCR passes, with a confidence score and a count of any unconfirmed lines |
| `show what you see` | Draws boxes around the open windows and text lines for a few seconds. Text lines are verified by the second OCR pass; unconfirmed lines are counted and not marked. |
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
| `play jazz on youtube` / `search youtube for jazz` | Searches YouTube and circles the first matching result |
| `go to youtube and search for zebras` / `search for zebras on youtube` | Opens YouTube results for zebras and circles a zebra video |
| `go to github and search for react` | Opens GitHub search results |
| `go to wiki` / `open wiki` / `click on wiki` | `go to` and `open` open Wikipedia. `click on wiki` clicks a visible Wiki link or tab first; if none is on screen, it opens Wikipedia |
| `projects` / `go to projects` / `open projects` | Clicks a visible button, tab or link with that label (for example the Projects tab on GitHub). Any short 1–4 word label without a command verb is tried on screen |

**Apps:** notepad, calculator, paint, file explorer, edge, chrome, firefox, settings, terminal, powershell, cmd (command prompt), task manager, snipping tool, store, camera, photos, clock, calendar, mail, spotify, whatsapp, word, excel, powerpoint, outlook, onenote, discord, steam, teams, xbox, control panel, device manager, visual studio code, registry editor.

**Sites:** youtube, google, gmail, github, reddit, netflix, amazon, wikipedia, twitter (x), facebook, instagram, maps, linkedin, twitch, weather.

**Folders:** downloads, documents, desktop, pictures, music, videos, home, recycle bin.

You can also use `launch` or `start` instead of `open`. Misheard command words and site names are repaired before the command runs, for example `clique on wiki`, `quick on wiki`, `go too git hub`, `open you tube` or `click on projecks` when Projects is visible on screen.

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
| `stop` / `stop it` / `cancel` / `abort` / `never mind` | Cancels the current task or teach mode at once |
| `pause listening` / `stop listening` | Ignores commands until you resume (the microphone stays open for "start listening") |
| `start listening` / `resume listening` | Resumes listening (replies "Still listening." if already listening) |
| `quit parachute` / `exit` / `goodbye` | Closes Parachute |
| `open notepad then type hello` | Opens a new window, waits for it to be in front, then types |
| `find Save then click it` | Finds the text, then clicks it (quick locate; prefers a standalone button label) |
| `pick a point then click there` | Picks a point, then clicks it |

If Parachute does not know a phrase, it shows the failure reply and offers teach mode. Say **yes**, **yeah**, **sure**, **ok**, **okay**, **I guess** or another agreement to teach the task. Otherwise Parachute clears the offer and waits for a new command. Say **help** for examples.

## Teach Parachute new tasks with Freebuff

**Makes verifiable repeatable tasks less repetitive.**

Teach mode turns a task you show or speak into a local, reusable skill. Parachute loads a `/mission` prompt onto your clipboard, so you paste it into Freebuff once and Freebuff finishes the skill on its own. Parachute waits for Freebuff to write the skill file, then speaks a confirmation.

1. **Start teach mode.** Say `teach parachute a new task` or `teach me how to <task>`, choose **Teach Parachute new tasks with Freebuff** from the tray icon menu, or agree after a confidence failure. Parachute opens this referral link in your default browser:

   `https://freebuff.com/?ref=ref-a2003921-d867-4925-8cb8-aa6253500891&via=rewards_link`

2. **Wait for Freebuff.** The popup shows **Open link again**, **I have Freebuff** and **Stop**. Parachute checks about once per second for a running Freebuff process, a Freebuff install, or a Freebuff installer in Downloads. A `.crdownload`, `.part` or `.tmp` file shows `Downloading Freebuff…`. Failed checks back off instead of stopping. Say `stop` or choose **Stop** to cancel; teach mode resets and can start again at any time.
3. **Paste the mission prompt.** When Freebuff is found (or you choose **I have Freebuff**), the teach window opens without taking focus from the browser. Parachute loads the prompt onto your clipboard and says exactly:

   **Copy this text into a new chat on Freebuff, answer all its questions as thoroughly as possible.**

   Press Ctrl+V in a new Freebuff chat to paste it. The prompt starts with `/mission follow these instructions at https://raw.githubusercontent.com/amvuser81/Parachute/main/docs/FREEBUFF_SKILLS.md ...`, which tells Freebuff to work autonomously. It also gives Freebuff the exact absolute `Skills folder:` path and `Write the skill file to: ...\<id>.json` target for this PC, the skill format and every allowed step, any recorded steps and installed skills. The teach window shows `Mission text loaded on your clipboard. Paste it into a new chat on Freebuff.` Use **Copy text for Freebuff** only to load the clipboard again by hand.
4. **Parachute waits for Freebuff to finish.** The popup shows `Waiting for Freebuff to finish. Paste the mission in Freebuff.` and the teach window shows `Waiting for Freebuff to finish and write the skill file…`. Freebuff writes the finished `.json` file into the Parachute skills folder. Parachute watches the folder, validates the file, updates **Installed skills** and speaks an audible confirmation: **New skill added: <name>. Say <first phrase> to run it.** The popup then shows `Freebuff finished. New skill added: …`, and the teach window shows `Freebuff finished. "<name>" is installed.` A changed file with the same `id` speaks **Skill updated: …**. Invalid files are skipped and logged, and Parachute keeps waiting.
5. **Record the workflow.** Select **Record task steps** (or say `record workflow`). The teach window hides and the recording overlay says:

   **Please speak or click on the area that needs to be interacted with, when I have recorded this path I will say "Proceed".**

   Click or speak each step. Clicks are labelled with OCR (`clickText`) or saved as exact pixels (`clickPoint`). Spoken steps include `type hello`, `press ctrl s`, `wait 2 seconds`, `verify text Saved`, `open notepad`, `switch to notepad`, `scroll down 3`, and `say Done`. Use **Proceed**, **Undo last** (`undo last step`), **Stop**, or **Approve this workflow** (or say `approve this workflow`). Continue until you tap **Approve this workflow**.
6. **Review and run.** Approval saves the skill to `%APPDATA%\Parachute\skills\<id>.json`, reloads the updated mission text onto your clipboard and reopens the teach window. Paste the updated mission into Freebuff again if you want Freebuff to write the updated skill file. Edit the task name and voice phrases and select **Save details**; this also reloads the mission text onto your clipboard. Say one of the skill phrases to run it. Skills added by Freebuff are ready to run as soon as the audible confirmation plays.
7. **Manual import (backup and shared skills).** If Freebuff cannot write the file, select **Import skill file…** (or say `import a skill`), paste the JSON and select **Install pasted skill**, or drag a `.json` file onto the teach window. If the imported skill has the draft skill `id` while the mission is waiting, the teach mission banner changes to `Manual import finished.` and the mission stops waiting. Importing a skill with the same `id` updates it. Only safe declarative steps are accepted: no scripts, installers or arbitrary code, and `launch` steps are limited to built-in apps, folders, sites and web/protocol links.

Supported teach-mode and skill phrases:

| Say | Result |
| --- | --- |
| `teach parachute a new task` / `teach me` / `teach me how to print a report` | Starts Teach with Freebuff |
| `I have Freebuff` (while waiting) | Opens the copy window without waiting for the ping |
| `open freebuff` (in the copy window) | Opens the same referral link again |
| `record workflow` / `start recording` / `record task steps` (in the copy window) | Opens the recording overlay |
| `proceed` | Keeps recording and moves to the next step |
| `undo` / `undo last step` | Removes the last recorded step |
| `approve this workflow` | Saves the skill and returns to the teach window |
| `click Save` / `type hello` / `press ctrl s` / `wait 2 seconds` / `verify text Saved` / `open notepad` / `switch to notepad` / `say Done` | Records that step during recording |
| `what skills do I have` / `list skills` | Lists installed skills, phrases and step counts |
| `import a skill` / `import skill file` | Opens the skill file picker |
| `open skill folder` / `show skill folder` | Opens `%APPDATA%\Parachute\skills` |

Full details, the skill JSON format and every allowed step are in [docs/TEACHING.md](docs/TEACHING.md). Error messages, log fields and test flags are in [docs/TROUBLESHOOTING.md](docs/TROUBLESHOOTING.md).

## Voice

Voice uses NVIDIA Parakeet TDT 0.6B v3 running inside Parachute on this computer through the community parakeet.cpp runtime and a Q8_0 GGUF conversion of NVIDIA's model. No audio leaves your computer, nothing is recorded or saved, and you do not need a Windows speech language pack. The bundled model understands English and 24 other European languages.

Parachute starts listening as the app opens. It chooses a physical microphone and skips virtual inputs such as Steam Streaming Microphone when Windows has one selected. The popup shows the microphone name and a small input meter while listening. When you finish speaking it shows **Transcribing…**; on a slower computer, give it a few seconds to turn your speech into text.

If the microphone is blocked, missing or busy, or the Parakeet files are missing, the popup shows **Voice is not ready** with the reason and a **Retry** button. For a blocked microphone, open **Settings > Privacy & security > Microphone**, allow microphone access, then select **Retry**.

Because the microphone stays open, background speech can be taken as a command. Say **pause listening** (or press Pause) to make Parachute ignore commands until you say **start listening** or **resume listening**.

## Privacy

- Parachute does not stream or record your screen. There is no screen video feed.
- Screen reading uses Windows OCR on your computer. A second OCR pass re-reads the crop for a find, click, verify step, recorded click label, or screen-reading line. Each read is kept in memory for the moment it takes and is never stored or sent anywhere.
- Microphone audio is captured in memory in the popup and processed locally by the bundled Parakeet engine on your computer. It is sent only to a local Parakeet helper on `127.0.0.1`, is never written to disk and never leaves your computer.
- Parachute has no analytics, no accounts and makes no network requests of its own. The only link it opens is the Freebuff referral link in your default web browser when you use Teach Parachute new tasks with Freebuff. Freebuff reads the public skill-writing guide from GitHub and writes the skill file on your computer.
- The Freebuff wait ping only checks local processes, install folders and known local files. It does not contact Freebuff or verify an account.
- Taught skills, imported skills and Freebuff-written skills are stored only on this computer in `%APPDATA%\Parachute\skills`. Parachute watches that folder locally for `.json` file changes.
- Audible skill confirmations use Windows speech synthesis on your computer with an installed Windows voice. They are not sent to a network service.
- The local log in `%APPDATA%\Parachute\logs\parachute.log` stores the microphone name, command phrases, transcription times, replies, confidence scores, teach stages, skill names and ids, and error messages. It does not store microphone audio or screen images. Clipboard text can appear in a reply when you ask what is on the clipboard. See [docs/TROUBLESHOOTING.md](docs/TROUBLESHOOTING.md).
- Screenshots you ask for are saved locally in `Pictures\Parachute`.
- The clipboard is used when you type text, when you ask what is on the clipboard, and during teach mode. In teach mode Parachute automatically replaces the clipboard with the current `/mission` prompt when the copy stage opens, after an approved workflow, after saved details, and when you refresh or copy the template. The mission prompt text is not written to the log; the log stores only its character count.

## Build from source

Needs Node.js 18+ on Windows for the app and `npm test`. The guarded live-site suite (`npm run test:sites`) also uses the global `WebSocket` API, so it needs Node.js 22 or newer.

```bash
npm install
npm run dev        # Vite dev server (popup page at http://127.0.0.1:5173)
npm run dev:app    # Electron app against the dev server (start npm run dev first)
npm run build      # typecheck and build the popup, teach window and overlay
npm start          # run Electron on the built files
npm test           # test build, then the self-test, Parakeet check and real OCR end-to-end tests
npm run test:ocr   # test build, then run only the real OCR end-to-end tests
npm run test:sites # test build, then guarded real-site tests in an isolated Chrome window
npm run dist       # build the NSIS installer into release/ (includes the Parakeet engine and model)
```

Run the built-in self-test (command parsing, flexible commands, site workflows, speech repairs, OCR+accessibility matching, confidence, skill import, `/mission` template prefix, direct-write path, skill-change announcements, teach phrases and popup layout):

```bash
PA_SELFTEST=1 ./node_modules/electron/dist/electron.exe . --smoke
```

Look for `SELFTEST_PASS`. The pure self-test does not run Windows OCR or the speech server alone; `npm test` also runs `tests/parakeet-e2e.mjs` (starts the bundled Parakeet server and transcribes a test WAV) and `tests/ocr-e2e.mjs` (starts Electron with a rendered test window and checks the real crop, `reader:verify` and OCR path for dark and light targets, confirmed matches, a near-miss mismatch that blocks and offers teach mode, an unavailable check, a recorded click falling back to `clickPoint`, a long label, a real short-prefix line-coverage rejection, the teach-offer self-heal when talking starts, where the next words run as a command, decline the offer, or say yes to start teach mode, and a 150% DPI crop). The test covers the primary display with a rendered fixture window during the run and uses a temporary user-data folder so your real skills and logs are untouched. Run one scenario with `node tests/ocr-e2e.mjs --only=real` (or `unavailable`, `dpi`) after a test build (`npm test` or `npm run test:ocr`).

`npm run test:sites` (or `node tests/real-sites-e2e.mjs` after `npm run build:test`) runs guarded checks on real websites: GitHub Projects and Wiki tabs (`projects`, `go to projects`, `clique on projecks`, `Quick on wiki`), a Wikipedia article link (`click on Taxonomy`), the `click on wiki` fallback, `go to wiki`, and `go to youtube and search for zebras` (opens results, circles a zebra video title, saves a screenshot). It then forces two OCR-only runs on the real YouTube results page: accessibility turned off, and accessibility turned on with link controls removed. In both runs the circle must land on a real result title link (checked after the circle by comparing the logged hit box with real accessibility link boxes, and with the search-box OCR line; screenshots are saved for visual review), not the search box word or a description. In the accessibility-off run, Parachute then clicks the circled title with accessibility still off. The test checks that the guarded click point is inside the circled OCR box and that the YouTube video page opens with a matching title. The test launcher map comes from `src/lib/sites.data.mjs`, the same plain-JavaScript site list the app imports through `src/lib/sites.ts`. It starts a separate Chrome window with a temporary profile and remote debugging, sends every Parachute launch to that window, and lets a real mouse click through only from a helper that verifies the foreground window as that Chrome process tree (covering most of the screen, with the click point inside it) and sends the click in the same process right after the check passes. It never clicks Freebuff or your own Chrome window. The test needs internet access, takes about two to three minutes because it runs three YouTube flows, and moves the pointer, so keep other windows clear while it runs. Local error tracking is written to `%APPDATA%\Parachute\logs\parachute.log`; see [docs/TROUBLESHOOTING.md](docs/TROUBLESHOOTING.md) for log fields, test flags and common errors.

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

- **Electron 33** shell with a React 18 + TypeScript renderer (Vite). The renderer has three pages: the small popup, the Teach with Freebuff window (`teach.html`), and the transparent overlay (`overlay.html`).
- `electron/main.cjs` owns the popup window, the teach window, the overlay window, the tray icon, two long-lived PowerShell helpers, the local Parakeet voice server and a one-shot speech-output helper. It copies the helper scripts, then starts the screen reader, the input helper and Parakeet at once, before the popup loads, so OCR, input and voice are warm when the app opens. Parakeet runs on `127.0.0.1` with a random free port and accepts in-memory WAV recordings from the popup through `speech:transcribe`; it is stopped on quit. It also stores local skills in `%APPDATA%\Parachute\skills`, watches that folder for direct Freebuff writes, speaks audible skill confirmations with Windows speech synthesis (`electron/scripts/say.ps1`), writes the mission prompt to the clipboard for teach mode, opens the teach window without focus when the copy stage starts, handles skill import dialogs, opens the Freebuff referral link through `shell.openExternal`, runs the local Freebuff wait probe, and writes the rotating local log. The main process keeps only a small optional seam (`PA_TEST_HOOKS`); the test-only hooks live in `tests/ocr-e2e-hooks.cjs` (OCR fixture and checks) and `tests/real-sites-hooks.cjs` (redirect launches to the test Chrome, guard real clicks). They isolate user data (`PA_USER_DATA`), skip the speech server and microphone capture in test runs, create the OCR fixture window (`PA_OCR_FIXTURE=1`), swap fixture labels after the first read, run the OCR end-to-end driver (`PA_OCR_E2E`) and simulate unavailable or mismatched checks (`PA_TEST_OCR`). `reader:uia` reads accessible controls from the front window, and `speech:transcribe` sends the WAV to the local Parakeet server.
- `electron/preload.cjs` exposes the typed bridge for speech, screen reading, input, skills, teach mode, the overlay, tray state and logging.
- `electron/scripts/screen.ps1` uses Windows OCR (`Windows.Media.Ocr`), Windows UI Automation and Win32 window calls to read the primary screen in about half a second. It masks the popup so Parachute never reads its own text, and returns word boxes for click labelling and target matching. The `uia` op finds the front window (skipping Parachute's own popup, overlay and teach windows by process id, plus the desktop), waits briefly for Chrome/Edge to switch on its web-content tree on the first read, and returns visible buttons, links, tabs, menus, trees, check boxes, radio buttons, combo boxes, fields and split buttons with their boxes and enabled state. It also runs the second OCR pass for the `verify` op: a fresh crop sized to the target (kept inside the screen, with no fixed pixel cap), upscaled up to 3× within the Windows OCR `MaxImageDimension` limit, flattened to true high-contrast grayscale (so blue links and dark themes stay readable), flipped to dark text on light for dark themes, OCRed again, and returned with word boxes mapped back to screen pixels.
- `parakeet/` bundles the community parakeet.cpp 0.6.1 Windows x64 CPU server and the `tdt-0.6b-v3-q8_0.gguf` model (about 898 MB), a community Q8_0 GGUF conversion of NVIDIA Parakeet TDT 0.6B v3. `parakeet/README.md` lists the pinned source URLs and SHA-256 hashes. The model is included in the installer, so voice works offline with no extra download.
- `src/lib/voice.ts` chooses a physical microphone (skipping virtual inputs such as Steam Streaming Microphone), opens a microphone picked by the user, lists inputs for the picker, measures the input level, detects one spoken command with a noise-floor gate, keeps 300 ms of pre-roll, ends after 650 ms of silence, and encodes a 16 kHz mono PCM WAV for the local Parakeet server. `src/App.tsx` owns the popup microphone session, shows the microphone name and input meter, opens the **Mic** picker, saves the chosen input, falls back to Automatic when a saved mic is missing, restarts capture with **Retry**, and sends clean transcripts to the command planner.
- `electron/scripts/input.ps1` loads Win32 calls once and handles mouse moves, clicks, the wheel, text via clipboard paste (with clipboard retries), key presses via `SendKeys`, app, folder and site launch (waits for a new window to appear and stay in front), window focus (with title and process matching), safe window close, window snapping, media and volume keys, locking, clipboard reading and screenshots.
- `src/lib/agent.ts` is the command planner. It normalizes the spoken phrase (apostrophes, punctuation, wake words), matches an exact taught phrase first, then built-in command chains and single commands, then fuzzy skill phrases, and assigns a confidence score. A partial skill phrase never takes over a built-in command. It supports more than 60 command patterns, chaining with "then", quick locate in chains, a 450 ms post-launch gap, `wait` and `verify text`. Flexible site commands (`go to wiki`, `click on wiki`, `go to youtube and search for zebras`), `smartClick` steps (click a visible label or fall back to launching a site) and bare short screen labels (`projects`) are planned here using `src/lib/sites.ts`.
- `src/lib/sites.ts` holds site lookup, search URLs and typo-repair helpers; the site table itself is `src/lib/sites.data.mjs`, plain JavaScript shared with the live-site launcher test. The table holds popular site aliases, search URLs and which sites circle results. `src/lib/transcriptFix.ts` holds fixed command-homophone repairs, site typo repair only in site positions, and context repair against OCR words/lines, accessible names and skill phrases (commands, screen targets, site searches and search queries). A phrase with a real command plan is never rewritten by fuzzy rules. `src/lib/targeting.ts` combines OCR lines with UI Automation controls: it maps roles, fuses overlapping hits, uses the accessible control box, lets an exact accessible control or search-result link win when appropriate, prefers an OCR result title line over a bare query word, text field, tab, button or description for circles when accessibility has no result link, and ignores disabled, offscreen and tiny controls. Only an accessible control with the `link` role counts as a circle result link. In the OCR-only circle choice, title-shaped lines (capitalized words, separators, taller text, higher on the page) beat long sentence-like lines; query words match tolerantly (so `zebra` matches `Zebras`), and when no result title is found the circle waits for one instead of circling the search box.
- `src/lib/reader.ts` matches OCR words and lines with confidence scores. Standalone labels beat the same word inside a longer sentence, close labels get a partial score, and `wordAtPoint` labels recorded overlay clicks. It also compares the two OCR readings with one shared check, `verifyReaderReading`: for targets, the second pass must match the query, agree with the first reading, and find the matched words inside the first target box before an action can run; for screen-reading lines, the second reading and the row words inside the first line box must agree at `0.80` or higher and cover at least 80% of the line. `src/lib/ocrCheck.ts` owns the shared check rectangle, retry, line-list verification and result status (`none`, `confirmed`, `partial`, `mismatch`, `unavailable`).
- `src/lib/skills.ts` defines the safe schema 1 skill format, validates and normalizes skill JSON, matches skill phrases and converts a skill into plan steps.
- `src/lib/teach.ts` holds the Freebuff referral link, the public GitHub instructions URL, the `/mission` prefix and clipboard messages, exact prompt/reply text, agreement and teach-command parsers, the direct-write Freebuff template builder, skill-change announcement text, mission state types, draft helpers and spoken-step-to-skill conversion.
- `src/App.tsx` runs plans, checks confidence before and during tasks, combines OCR with accessible controls for screen steps, confirms OCR targets with a second OCR pass before find, click and verify steps, checks recorded click labels, verifies screen-reading lines and reports their confidence, repairs spoken transcripts before handling them, runs the `circle` step (polls for results and holds the overlay), handles the teach state machine (waiting ping, copy window with automatic clipboard mission load, recording, review) including hiding the teach offer as soon as the user starts talking, waits for the expected Freebuff skill file, applies live skills-folder changes, speaks audible confirmations, saves and imports skills, shows tray/teach actions, and paints the popup.
- `src/teach.tsx` and `src/teach.css` are the Teach with Freebuff window: instruction, direct-write `/mission` template and clipboard/status banners with the exact skills folder path, recording button, workflow details, backup file/paste/drop import, recorded steps and a live installed skills list. The popup, teach window and overlay share a modern slate and teal color scheme with clear focus rings, border hierarchy and status colors.
- `docs/FREEBUFF_SKILLS.md` is the detailed public guide for Freebuff and other coding agents: how to find the correct Parachute skills folder, safe atomic writes, schema rules, updates, and failure recovery.
- `src/overlay.ts` and `overlay.html` draw circles, boxes and labels on the transparent overlay and provide the recording overlay with click capture, step list, draggable bottom bar, Proceed, Undo last, Approve this workflow and Stop.
- `src/lib/selftest.ts` holds the built-in self-test for commands, flexible commands, site workflows, speech repairs, OCR+accessibility target choice, confidence, OCR comparison and screen-reading line checks, skill import, `/mission` template prefix and path, skill-change announcement text, teach phrases and popup layout.
- `tests/ocr-e2e.mjs`, `tests/ocr-e2e-hooks.cjs`, `tests/ocr-e2e-renderer.ts` and `tests/ocr-e2e-main.cjs` drive the real Electron OCR path against `tests/ocr-fixture.html`, a rendered window with a long label, a dark label, a light label and a near-miss label. The hook implementations and fixture live in `tests/`. The production main and popup files keep only small inactive seams (`PA_TEST_HOOKS` and `__OCR_TEST_HOOKS__`), and the renderer hooks are compiled into the popup only by `npm run build:test` (`npm test` and `npm run test:ocr` run it first). The fixture covers the primary display so other windows cannot change the OCR sample. They check real verify crops, confirmed matches, genuine mismatch blocking with teach mode, unavailable status, position rejection, recorded-click fallback to `clickPoint`, and a 150% DPI crop wider than the old 1200px cap. The fixture can swap a label between the first and second reads so the mismatch is genuine. It also checks every self-heal branch: starting to talk hides a pending teach offer at once, an unrelated command runs its own plan without starting teach mode, `no` dismisses the offer with no action, and `yes` opens the teach panel with the draft, Stop action and wait status (test hook only: the Freebuff link is not opened during tests).
- `tests/real-sites-e2e.mjs`, `tests/real-sites-hooks.cjs`, `tests/real-sites-main.cjs`, `tests/chrome-window.ps1` and `tests/capture-screen.ps1` run the guarded real-site checks in a separate Chrome profile. Every launch is redirected to the test Chrome, and every real click is sent by `chrome-window.ps1` in `click` mode: it proves the foreground window belongs to the test Chrome process tree, fills most of the primary screen, and contains the click point, then re-checks and sends the mouse click in that same process; otherwise the hook blocks the click. The live test hooks also provide accessibility modes (`normal`, `off`, `no-links`) through the local control server so the OCR-only circle path is exercised against the real results page.

## Limits

- Parachute reads the primary screen only. It cannot read hidden text, and OCR can misread small, low-contrast or stylised text. Screen-reading answers verify the OCR lines they show or mark; lines the second pass cannot confirm are left out of the answer and counted, and the answer reports the confidence of the confirmed lines. Window titles in the answer come from Windows window calls, not OCR.
- Long labels are confirmed by sizing the verify crop to the target instead of a fixed pixel cap; the crop scales up to 3× only while it fits the OCR engine limit. Verified at 100% and 150% display scale in the end-to-end test.
- Screen-reading checks cover the lines selected for the answer: up to 8 unique lines for `what's on my screen`, up to 30 for `read the text on my screen`, and the first 20 valid lines for `show what you see` / mark. Other lines are not shown or marked.
- When several places on screen match the words you say, Parachute combines OCR and accessibility: overlapping matches use the accessible control box, an exact accessible control can win over a different OCR hit, and a search-results circle prefers an accessible result link over the search box word. Otherwise it prefers an exact standalone OCR label, then the best confidence score, then the first match OCR finds. Targets below 0.80 confidence, or OCR targets where the second OCR pass disagrees or cannot run, are not clicked; teach mode is offered instead. Accessibility-only targets are confirmed by the accessible control itself and logged with `check=accessibility`.
- Chrome and Edge switch on their web-content accessibility tree after the first accessibility read arrives, so that first read can take a second or two. Later reads are faster. If a window exposes no accessible controls, Parachute still uses OCR.
- Recording captures clicks and spoken steps, not keys typed into another app. Add `type` or `keys` steps by voice, or let Freebuff add them to the JSON.
- Parachute does not click or type inside Freebuff. It loads the `/mission` prompt onto your clipboard, and you paste it once into a new Freebuff chat yourself. This avoids sending text to the wrong Freebuff chat or another window. Freebuff then writes the skill file directly.
- The automated mission wait looks for the skill file with the `Skill id` shown in the prompt. If Freebuff writes a valid skill with a different id, Parachute still loads it and speaks the new-skill confirmation, but the teach mission banner stays on "Waiting for Freebuff".
- Freebuff must support the `/mission` command for autonomous work. The prompt also includes the full skill format, so Freebuff can still finish when it cannot open the GitHub guide.
- Teach mode replaces the clipboard with the mission prompt. Use **Copy text for Freebuff** to load it again if another app changed the clipboard.
- The skills-folder watcher runs only while Parachute is open. A valid skill file written while Parachute is closed loads at the next launch without an audible announcement. Existing skills are not announced at startup; only new or changed files detected while running are announced.
- Audible confirmations use the default Windows speech synthesis voice. If speech output fails, the log shows `say failed`; the new skill still loads and appears in the Teach window.
- A `launch` step stops the chain if a new window does not come to the front within 5 seconds. It never falls back to an old window.
- `clickPoint` steps use exact screen pixels and can miss if a window moves. Prefer `clickText` when a label is visible.
- The Freebuff wait ping checks local processes, install folders and Downloads only. It does not verify that you downloaded, signed up for, or signed in to Freebuff. Choose **I have Freebuff** to continue by hand.
- The popup has no taskbar button because it never takes focus. On Windows 11 the tray icon can sit in the notification area overflow menu; drag it onto the taskbar to keep it visible.
- Screen reading needs a Windows OCR language pack. English comes with Windows. To add another language, open **Settings > Time & language > Language & region**.
- The screen reader takes a moment to load at launch. The popup shows an OCR `2×` badge whose dot turns teal when it is ready; commands that read the screen wait for it.
- Speech recognition quality depends on your microphone and background noise. The bundled Parakeet TDT 0.6B v3 model works offline in English and 24 other European languages; it may take a few seconds to transcribe a command on a slower CPU. Say **pause listening** (or press Pause) to make Parachute ignore commands while you talk to other people; it still listens for **start listening**.
- Parachute uses the Windows default microphone at first. Use **Mic** in the popup to choose another connected input. Virtual inputs are listed after real microphones and marked **Virtual input**. The choice is saved in `%APPDATA%\Parachute\mic.json`; if that microphone gets a new Windows ID, Parachute finds it by name and saves the new ID. If it is missing or busy, Parachute uses Automatic for that session and tries the saved microphone again at the next launch. Choosing **Automatic** in the picker clears the saved choice.
- `close <app>` brings the window to the front first and closes it only when it is confirmed in front. It can close apps that are not saved, just like Alt+F4.
- Elevated apps (Run as administrator) can block simulated input; Parachute sends the same mouse and key input a person would.
- `type` puts the text on the clipboard and pastes it, so it replaces the clipboard contents.
- Volume and mute keys change the Windows system volume.
- The helpers use Windows PowerShell, which comes with Windows.

## Disclaimer

Parachute is an independent project. It is not affiliated with, endorsed by, or connected to any other product or company.
