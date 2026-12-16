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
| `voice helper error: ...` / `voice helper exited unexpectedly code=N` | The local Parakeet server failed or stopped. Check `parakeet/parakeet-server.exe` and `parakeet/tdt-0.6b-v3-q8_0.gguf` in the project (or `resources\parakeet` in the installed app), or reinstall Parachute. |
| `voice ready (parakeet local, model=parakeet-tdt-0.6b-v3-q8_0, threads=N)` | The bundled Parakeet server is ready on its local loopback port. The model loads on the first transcription request. |
| `[app] voice mic: <name>` | The popup opened this microphone. Use **Mic** in the popup to pick another input. Automatic skips virtual inputs such as Steam Streaming Microphone when a physical microphone exists. |
| `[app] voice mic pick: <name>` / `[app] voice mic pick: automatic` | You chose a microphone from the popup picker, or switched back to Automatic. The choice is saved for the next launch. |
| `[app] voice mic pick updated: <name>` | The saved microphone got a new Windows ID, so Parachute found it by name, opened it and saved the new ID. |
| `[app] voice mic pick fallback: saved microphone unavailable, using automatic for this session` | The saved microphone could not open (unplugged or busy), so the popup used Automatic for this session and logged the microphone it opened. The saved choice stays in `%APPDATA%\Parachute\mic.json` and is tried again at the next launch. Choosing Automatic in the picker clears the saved choice. |
| `[app] voice heard "<text>" (N ms)` | Parakeet transcribed a spoken command. N is the local transcription time in milliseconds. The text then goes through self-repair before the planner sees it. |
| `[app] voice fixed "<heard>" -> "<fixed>" (<fixes>)` | Speech self-repair changed the transcript. Fixes can be command homophones (`clique` to `click`, `quick on` to `click on`, `go too` to `go to`, `write click` to `right click`, `wicky` to `wiki`, `scrol down` to `scroll down`), site names (`you tube` to `youtube`, `git hub` to `github`, `youtub` after `go to` to `youtube`), or a close target/query word matched to an OCR/accessibility label or skill phrase (for example `projecks` to `Projects` in a click or a site search). Normal phrases such as `pull requests`, `readme`, `safe` or `search for amazing` are not rewritten. |
| `[app] teach: offer dismissed when user started talking (self-heal)` | The user began speaking while the teach offer was visible, so the offer hid at once. The next transcript still counts as the answer: agreement starts teach mode; a clear command runs instead. |
| `[app] smart click "<label>" was not on screen; opened <site>` | A short screen label was not found by OCR or accessibility, so the fallback launch ran (for example `click on wiki` opened Wikipedia). |
| `[app] voice transcribe failed: ...` / `[app] voice capture error: ...` | Microphone capture or local transcription failed. The popup shows **Voice is not ready** and **Retry**. |
| `[app] plan start source=built-in\|skill:<id> confidence=0.75..1.00 steps=N phrase="..."` | A task started, with the plan source, confidence and step count. |
| `[app] task done: phrase="..." reply="..."` | Task finished and the reply that was shown. |
| `[app] task blocked before start: confidence 0.00 < 0.75 (no command pattern matched)` | Phrase confidence was too low. Parachute showed the failure reply and teach offer. |
| `[app] task stopped mid-run: confidence 0.40 (click "zebra" failed: ... (confidence 0.40 < 0.8))` | A screen target or verify step was below the target threshold. Parachute showed the failure reply and teach offer. |
| `[app] screen click "Save" ok=true ms=558 confidence=1.00 threshold=0.8 verifyMs=42 check=confirmed agreement=1.00 reason=exact label match` | OCR result for one screen step: action, query, total OCR time, confidence, threshold, second-pass time, check result and match reason. When accessibility helped, the line also has `uia=1 role=<role> source=both|uia`. |
| `[app] screen click "projects" ok=true ms=283 confidence=1.00 threshold=0.8 verifyMs=848 check=accessibility agreement=1.00 uia=1 role=link source=uia reason=accessibility link match (exact label)` | The target came from Windows UI Automation (here a GitHub link) without an overlapping OCR hit. `check=accessibility` confirms the accessible control; OCR was not used as the veto for a different box. |
| `[app] screen click "taxonomy" ... check=confirmed agreement=0.96 uia=1 role=link source=both ...` | OCR and accessibility pointed at the same control. The accessible control box is used, and OCR still verifies the label on a second pass. |
| `[app] screen circle "zebras" ok=true ... uia=1 role=link source=uia reason=accessibility link match box=963,215,685,26` | A search-results circle chose an accessible result link over the search box word. The overlay stays for about 5 seconds. `box=x,y,w,h` gives the circled screen box. |
| `[app] screen circle "zebras" ok=true ... check=confirmed agreement=1.00 reason=OCR result title match box=964,517,413,14` | Accessibility was unavailable or had no link-role result, so the circle used an OCR result title line. Only an accessible `link` counts as a result link; buttons, menus, text fields, tabs and bare OCR search-box words are skipped. The second OCR pass confirmed the title. Bare search-box words, text fields, tabs, long description lines and sentence-like lines are skipped; if no title is visible yet, the screen runner keeps polling for one. |
| `[app] screen verify "saved" ok=true ... check=confirmed ...` | OCR result for a `verifyText` step. |
| `[app] screen describe ok=true ... check=partial agreement=0.99 confirmed=6 unconfirmed=2 reason=...` | Screen-reading answer check for `what's on my screen` (also `screen text` for `read the text on my screen` and `screen mark` for `show what you see`/`mark`). `confirmed` lines were shown or marked; `unconfirmed` lines were left out. Each line is compared with the same second OCR pass; logs add `verifyMs`, `check`, `agreement`, `confirmed`, `unconfirmed` and the combined reason. |
| `check=confirmed` / `check=partial` for screen reading | `confirmed` means every shown line passed the second pass; `partial` means some lines passed and the unconfirmed lines were omitted and counted. `check=mismatch` or `check=none` with `confirmed=0` means the answer said the text could not be confirmed. |
| `check=confirmed agreement=0.96` | The second OCR pass read the target, matched the same words at the same place, and agreed with the first reading. Screen-reading lines also require at least 80% of the first line's text and matching row words inside the first line box. |
| `check=accessibility agreement=0.96` | The target came from an accessible control (for example an exact link or a search-result video link) and no OCR crop was needed for it. The confidence is the label match against the control's accessible name. |
| `check=mismatch ... ocrCheck=second OCR pass read "..." (match 0.33 < 0.8)` | The second OCR pass did not match the query, disagreed with the first reading, returned no word positions, or matched words outside the first target area. Parachute did not act; it offered teach mode. Screen-reading lines that fail the check are omitted and counted. |
| `check=unavailable ... ocrCheck=second OCR pass unavailable: ...` | The check could not run. Parachute did not act; it offered teach mode. Check the OCR helper state and log. |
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

Popup shows **Voice is not ready** with **Retry**. The log has `voice capture error`, `voice transcribe failed`, `voice helper error` or `voice helper exited unexpectedly`.

- Look at the log line near the error. A microphone permission error means Windows blocked microphone access for desktop apps: open **Settings > Privacy & security > Microphone**, turn on microphone access and **Let desktop apps access your microphone**, then select **Retry**.
- Check the microphone is connected and not used only by another app. If the log says `Microphone is busy or not working`, close other apps that use the microphone.
- The log line `voice mic: <name>` shows which microphone Parachute opened. Use **Mic** in the popup to choose your real microphone from the list. **Automatic** skips known virtual inputs such as Steam Streaming Microphone. You can also choose your real microphone as the default input under **Settings > System > Sound > Input**.
- Parakeet needs no Windows speech language pack. If the log says `The Parakeet voice files are missing.` or `Parakeet did not start in time`, reinstall Parachute; the installer includes the Parakeet engine and v3 model.
- If transcription is slow, your CPU is busy or the command was long. The popup shows **Transcribing…** until it finishes; wait for the reply before the next command.
- Select **Retry** or restart Parachute.

### OCR or "find / click" fails

The popup OCR `2×` badge shows the reader state. The log has `screen ... ok=false`, a confidence lower than the threshold, `check=mismatch` when the second OCR pass disagrees, or `check=unavailable` when the check cannot run.

- Wait for the OCR dot to turn teal at startup (`screen reader ready in N ms`).
- Use the exact visible label. A button named **Save** matches better than a long sentence that contains the word "save".
- A standalone label scores higher than the same word inside a sentence, so `find Save then click it` picks the **Save** button.
- Bright, high-contrast text reads best. Small or stylised text may fall below `0.80`.
- Every find, click and verify target gets a second OCR pass on a fresh high-contrast crop sized to the target (no fixed 1200×320 pixel cap), upscaled up to 3× within the OCR engine's `MaxImageDimension` limit. Look for `verifyMs=` and `check=confirmed`; `agreement` shows how closely the two readings match. Both readings must reach `0.80` on the target, and the second pass must find the matched words inside the first target area. A duplicate label elsewhere in the crop is ignored when the matching words sit inside the first target box.
- Screen-reading answers check the lines they show or mark (`screen describe`, `screen text`, `screen mark`). Unconfirmed lines are counted and left out; when none pass, the reply says the text could not be confirmed by the second OCR pass.
- If the log says `second OCR pass disagreed with the first`, `second OCR pass read "..."`, `matched the words outside the first target area`, or `returned no word positions`, the target may be covered, changing, too small, or too low-contrast. Make the label clear and try again.
- If the second pass finds no matching text or cannot locate the matched words, Parachute treats it as a mismatch and blocks the action.
- Screen-reading line checks reject a line if the second pass reads too little of it (under 80% coverage), reads different text, or returns no row words inside the first line box. One unavailable line marks the whole answer's check as `unavailable`; confirmed lines can still be shown with the unconfirmed count.
- If the log says `check=unavailable` and `second OCR pass unavailable: ...`, the check failed. Check `reader:verify` and the OCR helper; Parachute blocks the action instead of guessing.
- If the log has `uia=1 role=... source=both`, accessibility matched the OCR target and the accessible control box was used. `source=uia` with `check=accessibility` means accessibility found the control on its own (OCR missed it or pointed at a different word). Chrome and Edge can take a second or two on the very first accessibility read while their web-content tree switches on; later reads are faster.
- For `click on wiki` or bare labels like `projects`, a target not found on screen is logged with confidence below `0.8` and `check=not run`, then `smart click ... was not on screen` if a site fallback opens. For short 1–4 word bare labels there is no fallback: a miss offers teach mode.
- If a step fails, Parachute says the failure reply and offers teach mode. Check the `reason=` and `ocrCheck=` fields in the log for the score and rule.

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
| `PA_TEST_HOOKS=<path>` | Loads a main-process test hook module. `tests/ocr-e2e.mjs` points it to `tests/ocr-e2e-hooks.cjs`; normal runs load nothing. |
| `PA_TEST_OCR=mismatch` | Read by `tests/ocr-e2e-hooks.cjs`: the second OCR pass returns the text `Simulated mismatch`. Tests the OCR check failure path and teach offer. |
| `PA_TEST_OCR=error` | Read by `tests/ocr-e2e-hooks.cjs`: the second OCR pass returns `Simulated OCR check failure`. Tests the unavailable-check path. |
| `PA_READER_TEST=1` | In a test build (`npm run build:test`), loads `tests/ocr-e2e-renderer.ts`, which adds `window.__paTest` to the popup. Tests call `__paTest.speech(text)` and `__paTest.state()` to simulate recognized phrases. With the test hook module loaded, the speech server and real microphone capture are skipped so microphone audio cannot interrupt a test. |
| `PA_OCR_FIXTURE=1` | With the test hook module loaded, opens the rendered OCR test fixture window (`tests/ocr-fixture.html`) and enables its after-read label swap hook. Used by `tests/ocr-e2e.mjs` only. |
| `PA_OCR_E2E=real\|unavailable\|dpi` | With the test hook module loaded, runs the main-process OCR end-to-end driver (`tests/ocr-e2e-main.cjs`) and exits. Used by `tests/ocr-e2e.mjs` only. |
| `PA_USER_DATA=<folder>` | Read by `tests/ocr-e2e-hooks.cjs`: uses a separate user-data folder for the run. Used by the self-test and OCR end-to-end tests so real skills and logs are not changed. |
| `PA_SELFTEST=1` with `--smoke` | Runs the built-in renderer self-test and exits. With the test hook module loaded, the speech server and real microphone capture are skipped so microphone audio cannot interrupt the run. |

Self-test from the project folder:

```bash
PA_SELFTEST=1 ./node_modules/electron/dist/electron.exe . --smoke
```

Look for `SELFTEST_PASS` and the check count. A failure prints `[selftest] FAIL <name>`.

Full tests from the project folder (builds first, then runs the self-test, the local Parakeet transcription check and the real OCR end-to-end scenarios):

```bash
npm test
```

Real OCR end-to-end only:

```bash
npm run test:ocr                      # builds the test renderer, then runs all scenarios
node tests/ocr-e2e.mjs --only=real    # also: unavailable, dpi (after a test build)
```

The OCR end-to-end test starts Electron with a rendered fixture window that covers the primary display and checks the real crop, `reader:verify` and OCR path: dark and light targets confirm, a near-miss target blocks and offers teach mode, a moved target is rejected by the position check, an unavailable check is logged as `check=unavailable`, a recorded click falls back to `clickPoint`, a long label confirms, a swapped short prefix is rejected by the line-coverage check, a swapped line is rejected by the line consensus check, and a 150% display-scale crop confirms. It uses a temporary `PA_USER_DATA` folder. The test fails if the position check, consensus threshold or unavailable status is broken.

### Checking the running app

With a test build (`npm run build:test`), `PA_READER_TEST=1` and `--remote-debugging-port=9224`:

- `window.parachute.appInfo()` returns version, whether packaged, `tray`, `skillsWatcher`, `skillsDir`, `userData`, `logPath`, `lastExternalUrl`, and `trayTooltip`.
- `window.parachute.clipboardWrite(text)` writes text to the Windows clipboard through the main process and returns `{ ok, error? }`.
- `window.parachute.micGet()` returns the saved microphone choice `{ ok, deviceId, label }` from `%APPDATA%\Parachute\mic.json`. `window.parachute.micSet({ deviceId, label })` saves it; an empty `deviceId` returns to Automatic.
- `window.parachute.readerRead({ words: true })` reads the screen and returns OCR lines and word boxes. `window.parachute.readerVerify({ x, y, w, h })` runs the second OCR pass on a screen-pixel rectangle and returns `{ ok, text, lines, ms, verifyMs, scale, inverted }`, with word boxes mapped back to screen pixels. `__paTest.verifyProbe(text, dx, dy)` runs the real secondary check on a real crop with an optionally shifted first box; the OCR end-to-end test uses it to prove the position check rejects a moved hit.
- `__paTest.state()` returns the popup state: `busy`, `reply`, `heard`, `teachStage`, `pendingTeach`, `actions`, `lastSpoken`, and `teach` (`skillsDir`, `stage`, `draft`, `steps`, `template`, `skills`, `wait`, `waitCaption`, `recordingStatus`, `mission`, `clipboardMsg`, `lastOpenedUrl`, `overlayActive`, `overlayState`).
- To test direct skill writes and the mission wait, start teach mode, confirm the clipboard holds the `/mission` template, then write a valid schema 1 skill JSON file with the draft `id` into `skillsDir` from another process. Watch `__paTest.state()` for `teach.mission.status === 'finished'`, the reply starting with `Freebuff finished.`, `lastSpoken`, and the log lines `teach: freebuff mission finished`, `skills: changed`, and `say [test]` (with `PA_TEST_SAY=1`).
- Teach and overlay windows have their own DevTools targets (`teach.html`, `overlay.html`) when open.

### Checking a release build

- Installer signature: `Get-AuthenticodeSignature release\Parachute-Setup-X.Y.Z.exe` shows `Valid` and signer `CN=amvuser81`.
- Installer hash: `Get-FileHash release\Parachute-Setup-X.Y.Z.exe -Algorithm SHA256`.
- Installer size: compare with the README entry.
- Release download: open the public asset URL without logging in and compare hash and size.

## Privacy of the log

The log stays on this computer at `%APPDATA%\Parachute\logs`. It stores the chosen microphone name, recognized command phrases, transcription times, replies, confidence scores, skill names and ids, audible confirmation text, and error messages. It does not record microphone audio or screen images. Clipboard text can appear in a reply when you ask what is on the clipboard. Delete `parachute.log` and `parachute.log.old` at any time; Parachute creates a new log at the next action.
