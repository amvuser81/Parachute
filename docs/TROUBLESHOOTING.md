# Error tracking and troubleshooting

Parachute writes what it does to a local log so you can trace an error instead of guessing. This page lists log fields, error messages, causes, and checks. Feature steps and the skill format are in [TEACHING.md](TEACHING.md).

## Where the log is

`%APPDATA%\Parachute\logs\parachute.log`

Parachute creates the folder and file on first launch. When the log passes 512 KB, Parachute copies it to `parachute.log.old` and starts a new `parachute.log`. Logging never stops the app if the disk write fails.

Read the current log:

```powershell
Get-Content "$env:APPDATA\Parachute\logs\parachute.log" -Tail 80
```

Or open it in Notepad:

```powershell
notepad "$env:APPDATA\Parachute\logs\parachute.log"
```

There is also a development console output with the same lines, prefixed with `[parachute]`. When started with `--smoke`, renderer console messages stream to the console with `[renderer]`.

## What each log line means

| Log text | Meaning |
| --- | --- |
| `starting Parachute X.Y.Z (packaged=...)` | App started. Shows version and whether it runs from the installer or source. |
| `tray icon created` / `tray icon failed: ...` | Tray icon result at startup. |
| `teach stage: none -> idle` | Renderer connected and sent its first teach state. |
| `screen reader ready in N ms` | Windows OCR started. Time is the warm-up. |
| `screen reader error: ...` / `screen reader exited` | OCR helper failed or stopped. |
| `voice helper error: ...` / `voice helper exited unexpectedly` | Windows speech helper failed or stopped. |
| `[app] plan start source=built-in\|skill:<id> confidence=0.75..1.00 steps=N phrase="..."` | A task started, with the plan source, confidence and step count. |
| `[app] task done: phrase="..." reply="..."` | Task finished and the reply that was shown. |
| `[app] task blocked before start: confidence 0.00 < 0.75 (no command pattern matched)` | Phrase confidence was too low. Parachute showed the failure reply and teach offer. |
| `[app] task stopped mid-run: confidence 0.40 (click "zebra" failed: ... (confidence 0.40 < 0.8))` | A screen target or verify step was below the target threshold. Parachute showed the failure reply and teach offer. |
| `[app] screen click "Save" ok=true ms=558 confidence=1.00 threshold=0.8 reason=exact label match` | OCR read result for one screen step: action, query, read time, confidence, threshold and match reason. |
| `[app] screen verify "saved" ok=true ...` | OCR result for a `verifyText` step. |
| `teach: start source=voice\|tray\|confidence failure trigger=yes\|no` | Teach mode started and where it came from. |
| `freebuff link opened context=teach\|again opened=true\|false` | Default-browser open attempt. A test flag makes `opened=false`. |
| `freebuff link failed: ...` / `freebuff link error: ...` | The browser open call failed. The popup shows the error and offers **Open link again**. |
| `PARACHUTE_EXTERNAL_BLOCKED <url>` | Test-only line. `PA_TEST_EXTERNAL=1` blocked the browser open. |
| `external opened: <url>` | Default browser accepted the link. |
| `[app] wait ping #1 found=false next=1000ms downloading=false errors=0` | First and every tenth wait check. Includes next delay, download state and error count. |
| `freebuff: detected via running\|installed\|downloaded (...) on check N` | Wait ping found Freebuff. Evidence shows which check passed. |
| `freebuff: detected via running (...) on check 3` | In test mode the detail says `Simulated Freebuff window`. |
| `teach: copy stage (auto, evidence=running)` | Wait ping advanced to the copy window by itself. |
| `teach: mission text loaded to clipboard (<reason>, chars=N)` | Parachute wrote the `/mission` prompt to the clipboard for `copy-stage`, `workflow-approved`, `details-saved`, `open-link-again`, or `manual-copy` (the **Copy text for Freebuff** button). Only the character count is logged, not the prompt text. |
| `teach: template copied` | The **Copy text for Freebuff** button completed through the main-process clipboard path. |
| `teach: clipboard load failed (<reason>): ...` | Parachute could not write the clipboard. The teach window shows a message and **Copy text for Freebuff** remains a manual fallback. |
| `teach: freebuff mission waiting id=<draft id>` | Copy stage opened and Parachute is waiting for Freebuff to write a skill file with this id. |
| `teach: freebuff mission finished id=<id> name=<name>` | Parachute saw a valid new or updated skill file with the expected mission id. The teach window and popup change to Freebuff finished. |
| `teach: mission finished via manual import id=<id>` | A manual file, paste, drop, or voice import used the draft mission id. The teach window changes to Manual import finished and stops waiting. |
| `teach: copy stage (manual, evidence=manual-voice\|manual-button)` | You advanced with **I have Freebuff** or by voice. |
| `teach: recording started existingSteps=N` | Recording overlay opened. Existing steps are kept when you record again. |
| `teach: step recorded op=clickText total=1` | One step was added. `op` is one of the allowed skill step types. |
| `teach: undo last step (N left)` | **Undo last** removed a step. |
| `teach: workflow approved id=<id> steps=N` | You tapped **Approve this workflow** and the skill was saved. |
| `skills: saved "<name>" id=<id> steps=N source=local\|imported` | Main process wrote a skill file to `%APPDATA%\Parachute\skills\<id>.json`. |
| `skills: save failed: ...` | Main process could not write the file (disk, permissions, invalid shape). |
| `skills: watcher started dir=<path> files=N` | The live skills-folder watcher started at launch with N existing files. |
| `skills: changed added=<ids> updated=<ids> removed=<ids>` | A file was added, changed, or removed outside the app (for example by Freebuff). |
| `skills: file removed <file>` | A `.json` skill file disappeared from the skills folder. |
| `skills: watcher error: ...` / `skills: watcher unavailable, using polling: ...` | The file-system watcher had a problem. The one-second folder check still runs. |
| `skills: skipped invalid file <file>: ...` | A JSON file in the skills folder was ignored (at startup, on import, or after an invalid external write). The reason follows. |
| `skills: live change added=<ids> updated=<ids> removed=<ids>` | Renderer applied a live folder change. |
| `announce: <text>` | Parachute is about to speak an audible skill confirmation. |
| `say start: <text>` / `say done` | Windows speech synthesis started and finished reading the confirmation. |
| `say failed: ...` / `say failed code=N: ...` | Speech output failed; the skill still loaded. A test flag logs `say [test]: <text>` instead. |
| `[app] skill import parse failed (pasted text): ...` | A pasted or dropped skill failed validation. The reason lists the bad field or op. |
| `skills: import file selected <name> (N bytes)` | File picker returned a skill file. |
| `teach: cancelled` | Stop button, voice stop, Escape, close button, or app shutdown cancelled teach mode. |
| `teach: window closed` | The teach window close handle (or Alt+F4) was pressed. The app cancels and stays running. |
| `teach: closed after save` / `closed before save` | **Done** or the close button ended teach mode. |
| `freebuff link opened context=again opened=true` | **Open Freebuff again** or **Open link again** ran again with the same referral URL. |

## Common problems

### Voice is not ready

Popup shows **Voice is not ready** with **Retry**. The log has `voice helper error` or `voice helper exited unexpectedly`.

- Check the microphone is connected and not used only by another app.
- Open **Settings > Time & language > Speech** and install the speech language for Windows.
- Select **Retry** or restart Parachute.
- If the log says `The voice helper script is missing.`, reinstall Parachute; the helper scripts are copied to `%APPDATA%\Parachute\scripts` at launch.

### OCR or "find / click" fails

The popup OCR dot shows the reader state, and the log has `screen ... ok=false` or a confidence line lower than the threshold.

- Wait for the OCR dot to turn green at startup (`screen reader ready in N ms`).
- Use the exact visible label. A button named **Save** matches better than a long sentence that contains the word "save".
- A standalone label scores higher than the same word inside a sentence, so `find Save then click it` picks the **Save** button.
- Bright, high-contrast text reads best. Small or stylised text may fall below `0.80`.
- If a step fails, Parachute says the failure reply and offers teach mode. Check the `reason=` field in the log for the score and rule.

### Chained commands run too early or type into the wrong window

- `open <app> then ...` waits for a new window to appear and stay in the foreground before it runs the next step (up to 5 seconds). The gap after launch is 450 ms.
- If the new window does not come to the front within 5 seconds, the launch step stops the chain with an error (log: `native failed op=launch ...`) and no keys or text are sent. Parachute never falls back to an old window.
- If a new window takes a long time to open, keep the app chain simple and add a wait after it is open, or open the app first and run the next command separately.
- `find X then click it` uses a quick locate step (200 ms highlight plus a 140 ms gap) instead of the normal 2.2 second circle delay. Solo `find X` still shows the circle for 2.2 seconds so you can see it.
- If typing hits the wrong window, bring the target window forward with `switch to <window>` first, then type.

### No taskbar button on the popup

The popup never takes focus, so Windows does not show a taskbar button for it. This is expected. Use the Parachute tray icon in the notification area:

- Click or double-click the icon to show the popup again. If the popup was moved off-screen, it moves back to the bottom-right corner.
- Right-click for **Show Parachute**, **Teach Parachute new tasks with Freebuff**, **Pause listening / Resume listening**, and **Quit Parachute**.
- Windows 11 may hide new tray icons in the overflow menu (the `^` arrow). Drag the Parachute icon onto the taskbar to keep it visible.
- The log line `tray icon created` confirms the icon exists. `appInfo()` returns `tray: true` and `trayTooltip: Parachute — voice control`.

### Freebuff link does not open

- The log shows `freebuff link failed: ...`; the popup caption says `Could not open the browser. Choose "Open link again".`
- Check Windows has a default browser set.
- Select **Open link again**, or say `open freebuff` from the copy window.
- The link is logged exactly as sent. It must be `https://freebuff.com/?ref=ref-a2003921-d867-4925-8cb8-aa6253500891&via=rewards_link`.
- If you use `PA_TEST_EXTERNAL=1`, the browser open is blocked by design and the log shows `PARACHUTE_EXTERNAL_BLOCKED <url>`.

### Teach mode waits for Freebuff too long

- The wait ping checks only local processes and files: a `Freebuff` process, an install folder under `%LOCALAPPDATA%\Programs` (or the other listed Freebuff folders), or a Freebuff installer in Downloads.
- If the popup says `Downloading Freebuff…`, the ping sees a `.crdownload`, `.part`, or `.tmp` file with Freebuff in its name. It continues checking until the installer finishes.
- If the ping errors, the caption says `retrying check N`, and the delay backs off up to 5 seconds. The checks keep running.
- If Freebuff is already installed under a different folder or installed by another Windows user, choose **I have Freebuff** to continue by hand.
- Choose **Stop** or say `stop` to cancel. Start teach mode again later; the wait ping starts fresh.
- Log lines `wait ping #1` and `freebuff: detected via ... on check N` show how far the ping got.

### The teach window is blank or will not open

- The log shows `teach stage: idle -> waiting` and `teach stage: waiting -> copy` when it should open. If the stage changes but no window appears, check the log for `teach window` errors or close the teach window and start again.
- The teach window is a separate window named **Teach Parachute with Freebuff**. It appears in the taskbar while open.
- If it was closed with Alt+F4, the log shows `window closed` and Parachute returns to **Listening…**. Start teach mode again.

### Recording clicks hit the wrong spot or do nothing

- While recording, clicks are captured by the full-screen overlay and do **not** click the app underneath. This is expected. The overlay uses a light dim layer so OCR can still label words beneath it.
- The overlay bar starts at the bottom center. Drag it by the header if it covers a control you need to click.
- Click directly on the visible text label when possible. That records `clickText` with the OCR word at that point. Clicking an area with no readable text records `clickPoint` with exact pixels.
- **Proceed** keeps recording. **Undo last** removes the last step. **Stop** cancels. **Approve this workflow** saves the skill; it needs at least one step.
- Spoken steps work during recording: `click Save`, `type hello`, `press ctrl s`, `wait 2 seconds`, `verify text Saved`, `open notepad`, `switch to notepad`, `say Done`. Other phrases get a hint and do not add a step.
- Typing done physically inside another app is not recorded. Add a `type` or `keys` step by voice, or let Freebuff add it in the JSON.

### Freebuff wrote a skill but Parachute did not load or speak it

- Check the log for `skills: watcher started dir=...`. The folder in that line must match the `Skills folder:` line in the copied template.
- Check the log for `skills: changed added=<id>` and `say start:` / `say done`. If those lines are missing, Parachute did not see a file change.
- Check `teach: freebuff mission waiting id=<draft id>` and `teach: freebuff mission finished id=<id>`. The finished line needs the skill file `id` to match the draft id shown in the prompt. A valid file with a different id still loads and is announced, but the mission banner stays on waiting.
- The file must be directly inside the skills folder, end in `.json`, and its name must exactly match `<id>.json` for the `id` inside the file. Temporary files such as `.json.tmp` are ignored.
- The JSON must be valid schema 1: `schema` must be the number `1` (not `true` or text), with `id`, `name`, `phrases`, and `steps` containing only the allowed ops. Optional `description` must be text up to 300 characters, `createdAt` / `updatedAt` must be ISO 8601 timestamps, and `source` must be `local`, `imported`, or `freebuff`. Look for `skills: skipped invalid file <file>: ...` for the exact reason. Manual import accepts aliases such as `click`; direct files require `clickText`.
- Existing files present at startup load silently without an announcement. Only files added or changed while Parachute is open are announced.
- If the log shows `say failed`, check that Windows has a speech voice installed (Settings > Time & language > Speech). The skill is still installed even when audio fails.
- In tests, `PA_TEST_SAY=1` logs `say [test]: <text>` and plays no audio.
- If Parachute was closed when Freebuff wrote the file, the skill loads at the next launch. The Teach window shows it in **Installed skills**.

### The clipboard does not hold the mission text

- The teach window shows `Mission text loaded on your clipboard. Paste it into a new chat on Freebuff.` when the load worked. Check the log for `teach: mission text loaded to clipboard (copy-stage, chars=...)`.
- If the log shows `teach: clipboard load failed (manual-copy): ...`, another app may be holding the clipboard open. Wait a second and select **Copy text for Freebuff** again, or select the text in the template box and press Ctrl+C.
- Parachute replaces the clipboard again after **Approve this workflow**, after **Save details**, and when you select **Open Freebuff again**. If another app copied something after that, select **Copy text for Freebuff** to load the latest mission text again.
- The pasted prompt must start with `/mission `, one word, lowercase, with one space after the `n`. Do not add a newline before `/mission`.

### The teach mission stays on waiting after pasting in Freebuff

- Check the popup and teach window banners. `Waiting for Freebuff to finish and write the skill file…` is normal while Freebuff works.
- Make sure Freebuff received the whole pasted prompt. The first line starts with `/mission follow these instructions at https://raw.githubusercontent.com/amvuser81/Parachute/main/docs/FREEBUFF_SKILLS.md ...`.
- Check the log for `skills: changed added=<id>` or `updated=<id>`. The skill `id` must equal the draft id from `teach: freebuff mission waiting id=<draft id>`.
- Check for `skills: skipped invalid file <file>: ...` or `skills: could not read ...`. Freebuff must fix the JSON and write the file again; Parachute keeps waiting for a valid file.
- If Freebuff cannot write the file, import the skill by paste, file, drag and drop, or voice with the same draft id. The log records `teach: mission finished via manual import id=<id>` and the teach banner changes to `Manual import finished.`.
- Freebuff may still be working. Wait, or say `stop` / select **Stop** to cancel teach mode.

### Skill import fails

The message in the teach window and the log line `skill import parse failed` give the exact reason. Direct-file errors appear in the log as `skills: skipped invalid file <file>: <reason>`; messages such as `Unsupported skill schema` and `Step N ...` use the same rules below but are stricter about exact op names and required fields.

| Message | Fix |
| --- | --- |
| `Unsupported skill schema "..."` / `Unsupported skill schema. Parachute reads schema 1.` | Use the number `"schema": 1` (or omit it on manual import). Do not use `true` or text. |
| `The file name must match the skill id (...)` | Rename the file to exactly `<id>.json` using the lowercase `id` inside the JSON. |
| `The skill description must be text (300 characters max).` | Shorten `description` or make it a string. |
| `The skill createdAt must be an ISO 8601 timestamp.` / `... updatedAt ...` | Use an ISO timestamp such as `2026-12-15T08:00:00.000Z`, or remove the field. |
| `The skill source must be local, imported, or freebuff.` | Use `"local"`, `"imported"`, or `"freebuff"`, or remove `source`. |
| `Step N has an unsupported "op": "..."` | Use only: `launch`, `focus`, `clickText`, `clickPoint`, `type`, `keys`, `scroll`, `wait`, `openUrl`, `verifyText`, `say`. |
| `The skill needs a non-empty "name".` | Add a name (80 characters max). |
| `The skill needs a non-empty "steps" list.` / `The skill has too many steps (80 max).` | Add 1 to 80 steps. |
| `Each voice phrase must be 120 characters or fewer.` | Shorten phrases. Use 1 to 12 phrases; if omitted, the name is used. |
| `Step N (openUrl) needs an http:// or https:// URL.` | Use a web URL. Local files and scripts are not allowed. |
| `Step N (launch) target "..." is not allowed.` | Use a built-in app name, folder, site name, allowed protocol link, or `http(s)` URL. Local paths and other programs are not allowed. |
| `Step N (keys) ...` / `Step N (wait) ...` / `Step N (clickPoint) ...` | Fix the named field. Examples: `keys` uses printable SendKeys syntax like `^s`; `wait` uses whole milliseconds from 0 to 60000; `clickPoint` uses whole screen pixels. |
| `The skill file is too large (300 KB max).` | Keep the skill file under 300 KB (and 80 steps). |
| `No JSON object was found. Paste the skill JSON, or a code block that contains it.` | Paste the `json` code block from Freebuff, not the explanation text alone. |
| `The skill id is missing or invalid.` | This comes from a file already in the skills folder. Use lowercase letters, numbers, `-` or `_` (64 characters max). Imported ids with other characters are cleaned automatically. |
| `Could not save the skill: ...` | Check the skills folder is writable: `%APPDATA%\Parachute\skills`. |

Importing a skill with the same `id` replaces it in place. `skills: saved ... source=imported` confirms the write.

### A taught skill is not found by voice

- The log line `[app] task blocked before start: confidence ...` shows the score and reason. Skill phrases need at least 0.80 similarity.
- Say the phrase exactly as listed in **Installed skills** or say `what skills do I have` to hear the phrases.
- Edit the phrases in the teach window and select **Save details** (or edit the JSON file in the skills folder and restart Parachute).

## Test and verification helpers

### Environment flags

| Flag | Use |
| --- | --- |
| `PA_TEST_EXTERNAL=1` | Blocks the real browser open and logs `PARACHUTE_EXTERNAL_BLOCKED <url>`. Use this to test the teach flow without opening a browser tab. |
| `PA_TEST_FREEBUFF=missing` | Wait ping always reports missing. Test waiting, Stop, and self-recovery. |
| `PA_TEST_FREEBUFF=found` | Wait ping immediately reports running. |
| `PA_TEST_FREEBUFF=delay2` | Wait ping reports missing on checks 1 and 2, then running on check 3. Test auto-advance. |
| `PA_TEST_SAY=1` | Simulates speech output. No audio plays; the log shows `say [test]: <text>`. |
| `PA_TEST_CLIPBOARD=fail` | Clipboard writes return `{ ok: false, error: 'Simulated clipboard failure' }`. Tests the manual copy fallback. |
| `PA_READER_TEST=1` | Adds `window.__paTest` to the popup. Tests call `__paTest.speech(text)` and `__paTest.state()` to simulate recognized phrases. Real microphone audio is not used. |
| `PA_SELFTEST=1` with `--smoke` | Runs the built-in renderer self-test and exits. |

Self-test from the project folder:

```bash
PA_SELFTEST=1 ./node_modules/electron/dist/electron.exe . --smoke
```

Look for `SELFTEST_PASS` and the check count. A failure prints `[selftest] FAIL <name>`.

### Checking the running app

With `PA_READER_TEST=1` and `--remote-debugging-port=9224`:

- `window.parachute.appInfo()` returns version, whether packaged, `tray`, `skillsWatcher`, `skillsDir`, `userData`, `logPath`, `lastExternalUrl`, and `trayTooltip`.
- `window.parachute.clipboardWrite(text)` writes text to the Windows clipboard through the main process and returns `{ ok, error? }`.
- `__paTest.state()` returns the popup state: `busy`, `reply`, `heard`, `teachStage`, `pendingTeach`, `actions`, `lastSpoken`, and `teach` (`skillsDir`, `stage`, `draft`, `steps`, `template`, `skills`, `wait`, `waitCaption`, `recordingStatus`, `mission`, `clipboardMsg`, `lastOpenedUrl`, `overlayActive`, `overlayState`).
- To test direct skill writes and the mission wait, start teach mode, confirm the clipboard holds the `/mission` template, then write a valid schema 1 skill JSON file with the draft `id` into `skillsDir` from another process. Watch `__paTest.state()` for `teach.mission.status === 'finished'`, the reply starting with `Freebuff finished.`, `lastSpoken`, and the log lines `teach: freebuff mission finished`, `skills: changed`, and `say [test]` (with `PA_TEST_SAY=1`).
- Teach and overlay windows have their own DevTools targets (`teach.html`, `overlay.html`) when open.

### Checking a release build

- Installer signature: `Get-AuthenticodeSignature release\Parachute-Setup-X.Y.Z.exe` shows `Valid` and signer `CN=amvuser81`.
- Installer hash: `Get-FileHash release\Parachute-Setup-X.Y.Z.exe -Algorithm SHA256`.
- Installer size: compare with the README entry.
- Release download: open the public asset URL without logging in and compare hash and size.

## Privacy of the log

The log stays on this computer at `%APPDATA%\Parachute\logs`. It stores recognized command phrases, replies, confidence scores, skill names and ids, audible confirmation text, and error messages. It does not record microphone audio or screen images. Clipboard text can appear in a reply when you ask what is on the clipboard. Delete `parachute.log` and `parachute.log.old` at any time; Parachute creates a new log at the next action.
