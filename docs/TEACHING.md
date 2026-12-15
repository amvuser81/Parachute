# Teach Parachute new tasks with Freebuff

**Makes verifiable repeatable tasks less repetitive.**

Teach mode turns a task you show or speak into a local Parachute skill. Parachute opens Freebuff in your default browser and gives Freebuff a detailed prompt that tells it to write the skill file directly into the Parachute skills folder. Parachute detects the new file, says an audible confirmation, and can run the skill without a restart.

## How to start teach mode

Use any of these:

- Say `teach parachute a new task`, `teach me`, or `teach parachute to <task>`.
- Open the Parachute tray icon menu and choose **Teach Parachute new tasks with Freebuff**.
- After Parachute says the failure reply (see [Confidence scores](#confidence-scores)), say **yes**, **yeah**, **sure**, **ok**, **okay**, **I guess**, or another agreement phrase.

If you do not agree after the failure reply, Parachute clears the offer and waits for a new command. A clear new command runs as usual. Any other answer gets `Okay. Say a command when you are ready.` and no repeated failure.

## 1. Freebuff link and wait ping

When teach mode starts, Parachute opens this referral link in your default web browser:

`https://freebuff.com/?ref=ref-a2003921-d867-4925-8cb8-aa6253500891&via=rewards_link`

The popup shows three buttons while it waits:

- **Open link again** opens the same link again.
- **I have Freebuff** continues to the copy window without waiting for the probe.
- **Stop** cancels teach mode. You can also say `stop`, `stop teaching`, `cancel`, or `abort`.

Parachute also runs an internal wait ping about once per second. The ping only looks at local files and processes:

- A running Freebuff process (`tasklist.exe`, process name contains `Freebuff`, not `Uninstall`).
- A Freebuff install under `%LOCALAPPDATA%\Programs`, `%LOCALAPPDATA%\Freebuff`, `%APPDATA%\Freebuff`, `%ProgramFiles%\Freebuff`, or `%ProgramFiles(x86)%\Freebuff`.
- A Freebuff installer in your Downloads folder (`.exe` or `.msi`). A `.crdownload`, `.part`, or `.tmp` file with `Freebuff` in the name counts as downloading and is noted in the popup.

If the ping fails, Parachute says `Waiting for Freebuff… retrying check N.` and backs off from 0.9 seconds up to 5 seconds instead of stopping. When the ping finds Freebuff, the copy window opens by itself.

**Self-recovery:** Stop, voice `stop`, the popup Close button, the teach window close button, or closing the teach window all cancel cleanly. The overlay, teach window, timers and buttons are reset. Start teach mode again at any time and it starts from the beginning with a fresh ping count.

## 2. Copy window and Freebuff template

The teach window opens with this exact heading:

> Copy this text into a new chat on Freebuff, answer all its questions as thoroughly as possible.

**Copy text for Freebuff** copies a template that tells Freebuff to install the skill directly. It includes:

- A link to the detailed GitHub guide for Freebuff: `https://raw.githubusercontent.com/amvuser81/Parachute/main/docs/FREEBUFF_SKILLS.md`.
- The exact absolute `Skills folder` path for this user and the exact `Write the skill file to: ...\<id>.json` target path.
- Rules to write the skill JSON file directly into that folder with a temporary file and rename, and not to paste JSON back to you when the write succeeds.
- The task name, voice phrases, original request, and recorded steps.
- Any skills already installed, so Freebuff can update one by `id`.
- The full Parachute schema 1 format and every allowed step type.
- Rules to add waits and `verifyText` steps, use safe steps only, and ask clarifying questions when needed.

The teach window shows `Freebuff writes to: <skills folder>`. The template updates again after each recorded step or edit. **Open Freebuff again** reopens the referral link.

The public agent guide is [FREEBUFF_SKILLS.md](FREEBUFF_SKILLS.md). It explains the correct `%APPDATA%\Parachute\skills` folder, the difference from the Parachute program folder, safe atomic writes, every schema rule, and how to recover if a write fails.

## 3. Freebuff writes the skill directly

Freebuff should write the finished file to `<skills folder>\<id>.json`. For a typical user this is:

`C:\Users\<name>\AppData\Roaming\Parachute\skills\<skill-id>.json`

Parachute watches this folder while it runs (a file-system watcher plus a one-second check). When a new valid `.json` file appears:

1. Parachute validates it with the strict direct-file rules in [FREEBUFF_SKILLS.md](FREEBUFF_SKILLS.md): the file name must be exactly `<id>.json`, `schema` must be the number `1`, all required fields and exact op names must be present, and optional fields must follow their rules. A valid skill is added to the installed skills list in the Teach window.
2. Parachute speaks an audible confirmation through Windows speech synthesis: `New skill added: <name>. Say <first phrase> to run it.`
3. When idle, the popup also shows that message. The log records `skills: changed added=<id>`, `announce: ...`, and `say start` / `say done`.
4. You can say the new skill phrase right away. No restart is needed.

When Freebuff writes a changed file with the same `id`, Parachute reloads it and says `Skill updated: <name>. Say <first phrase> to run it.` Writing identical content again is silent. Existing skills loaded at startup are not announced.

Invalid files are skipped, logged as `skills: skipped invalid file <file>: <reason>`, and not announced. Temporary files that do not end in `.json` are ignored, so Freebuff can write safely with a `.json.tmp` file and rename it. Files written with a UTF-8 byte order mark are accepted. Removing a skill file removes it from the installed list without a spoken message.

**If Freebuff cannot write the file**, it should show one JSON block in chat. Use section 6 below to import it by hand.

## 4. Record the workflow

Select **Record task steps** (or say `record workflow` in the teach window). The teach window hides and a full-screen recording overlay appears. The overlay bar sits at the bottom center so it does not cover top toolbars; drag it by its title to move it.

Parachute says:

> Please speak or click on the area that needs to be interacted with, when I have recorded this path I will say "Proceed".

Continue until you tap **Approve this workflow**.

What the overlay records:

| You do | Step saved |
| --- | --- |
| Click a visible text label on screen | `clickText` with the OCR label from the point you clicked, or `clickPoint` when there is no text label |
| Say `click Save` / `double click Save` / `right click Save` | `clickText` |
| Say `type hello` | `type` |
| Say `press ctrl s` / `press enter` / `press f5` | `keys` |
| Say `scroll down 3` | `scroll` |
| Say `wait 2 seconds` | `wait` |
| Say `verify text Saved` | `verifyText` |
| Say `open notepad` / `open example.com` | `launch` / `openUrl` |
| Say `switch to notepad` | `focus` |
| Say `say Done` (or another spoken phrase) | `say` |

Overlay controls and voice phrases:

- **Proceed** or say `proceed`: keeps recording and moves to the next step.
- **Undo last** or say `undo last step` / `undo`: removes the last recorded step.
- **Approve this workflow** or say `approve this workflow`: saves the skill. At least one step is required.
- **Stop** or say `stop` / `cancel` / `stop teaching`: cancels and closes teach mode.

Recording a click does not click the real window underneath. Parachute reads the screen with OCR to label the clicked area, then records the step. If a spoken phrase is not a supported step, the overlay explains what it can record and does not add a step.

## 5. Approve, review and edit

When you tap **Approve this workflow**, Parachute saves the skill as a local JSON file in:

`%APPDATA%\Parachute\skills\<skill-id>.json`

The teach window opens again with the approved state, the recorded steps, the updated template, and the installed skills list. You can change the task name and voice phrases and select **Save details**; the saved skill file updates immediately.

To run a saved skill, say one of its phrases while the popup is listening. A skill plan passes the same confidence checks as a built-in command.

## 6. Import skills from Freebuff or other users (manual backup)

Direct writes from Freebuff are the normal path. Use this section if Freebuff cannot write to the skills folder, or to install a skill shared by another person. Ask for one skill JSON code block and install it in any of these ways:

1. **Import skill file…** in the teach window or say `import a skill`. Pick a `.json` file.
2. **Paste** the JSON, or the whole Freebuff reply, into the paste box and select **Install pasted skill**. Parachute extracts the JSON from a fenced code block and ignores text around it.
3. **Drag and drop** a `.json` file onto the teach window.

**Open skills folder** (or say `open skill folder`) opens `%APPDATA%\Parachute\skills` so you can copy a skill file to share it.

Validation and safety:

- Importing a skill with the same `id` replaces the existing skill. To update a skill, keep its `id`.
- Unknown fields are tolerated. A non-empty `name` and 1 to 80 valid `steps` are required. Unknown `op` values, bad step fields, non-web `openUrl` values, disallowed `launch` targets, skills over 80 steps, and skills over 300 KB are rejected with a clear message.
- `id` is optional on import. Unsafe characters are removed, and the id is lowercased and limited to 64 characters, so a skill file cannot escape the skills folder. Use lowercase letters, digits, `-` and `_` to update a skill by id.
- `phrases` is optional on import and defaults to the task name when missing (1 to 12 phrases, each 120 characters max).
- `launch` targets in skill files are limited to built-in app names, folders, built-in site names, allowed Windows protocol links, and `http(s)` URLs. Local paths and arbitrary programs are not allowed.
- Only declarative step types are allowed. Skills cannot run scripts, installers or arbitrary code.
- Direct files written by Freebuff are stricter than the manual import box: the file name must exactly match `id + ".json"`, `schema` must be the number `1` (not `true` or text), and the file must include `id`, `name`, `phrases` and `steps` with exact op names such as `clickText` (the `click` alias and automatic id/phrase defaults apply only to manual import). Optional metadata is checked when present: `description` text (300 characters max), ISO 8601 `createdAt` / `updatedAt`, and `source` set to `local`, `imported`, or `freebuff`.

## Skill file format (schema 1)

```json
{
  "schema": 1,
  "id": "save-invoice",
  "name": "Save invoice",
  "description": "Fill the invoice and save it",
  "phrases": ["save my invoice", "finish the invoice"],
  "steps": [
    { "op": "focus", "target": "Invoice" },
    { "op": "clickText", "text": "Save" },
    { "op": "wait", "ms": 800 },
    { "op": "verifyText", "text": "Saved" }
  ]
}
```

Saved skill files always include `schema: 1`, `id`, `name`, `phrases`, `steps`, timestamps and `source`. On import, `name` and `steps` are required; `id` is made from the name if missing; `phrases` defaults to the name if missing; a missing `schema` counts as 1, and any other schema value is rejected. `name` is 80 characters max and `steps` is 1 to 80. `description`, `createdAt`, `updatedAt`, and `source` are optional. Parachute adds timestamps and marks approved workflows as `local`; pasted or imported files are marked `imported`.

Allowed step objects:

| `op` | Fields | Meaning |
| --- | --- | --- |
| `launch` | `target` | Open a built-in app, folder, built-in site, allowed protocol link, or `http(s)` URL. Local paths and other programs are rejected. |
| `focus` | `target` | Bring an open window to the front. |
| `openUrl` | `url` (`http://` or `https://`) | Open a web page in the default browser. |
| `clickText` | `text`, optional `button` (`left`/`right`), optional `double` | Find text with OCR and click it. |
| `clickPoint` | `x`, `y`, optional `button`, optional `double` | Click an exact screen pixel. Use only when there is no text label. |
| `type` | `text` | Paste text into the focused window through the clipboard. |
| `keys` | `keys` | Send keys with SendKeys syntax, for example `^s`, `{ENTER}`, `%{F4}`. |
| `scroll` | `delta`, `amount`, optional `horizontal` | Turn the mouse wheel. |
| `wait` | `ms` | Wait 0 to 60000 ms. |
| `verifyText` | `text` | Check OCR for the text after the step. If confidence is too low, the task stops and offers teach mode. |
| `say` | `text` | Show a reply in the popup. |

`{"op": "click", "text": "Save"}` is accepted as an alias for `clickText` at import.

## Confidence scores

Parachute uses internal confidence scores so it does not guess.

- **Command confidence:** Before a task starts, the planner gives the phrase a score. Built-in commands score `1.00`. An exact taught phrase (name or phrase) wins first; built-in chains and single commands run next, so a partial or fuzzy skill phrase never takes over a built-in command such as `save` or `print`. A fuzzy skill match needs at least `0.80` phrase similarity. The threshold to start or continue is `0.75` (`COMMAND_CONFIDENCE`). The score and reason are written to the log.
- **Screen target confidence:** When clicking, finding, or verifying text, Parachute needs at least `0.80` (`TARGET_CONFIDENCE`). Exact whole-word matches score highest. A standalone label such as a **Save** button beats the word "save" inside a longer sentence. Close labels get a partial score; unrelated words stay below the threshold.
- **Mid-run verification:** After every action, each screen step is checked again. A `verifyText` step that does not see its text stops the task.
- **Wait and focus:** `launch` waits for a new window to appear and stay in the foreground before the next step runs (up to 5 seconds). If no new window comes to the front, the launch step stops the chain with an error; Parachute never falls back to an old window. This stops `open notepad then type hello` from typing into an old window.

When the command score is below `0.75` before start, or a screen check is below `0.80` during a task, Parachute says exactly:

> Sorry, but I was unable to complete your requested task; would you like to teach this task?

The popup also shows **Yes, teach this task** and **Not now**. If you agree by voice or select the button, teach mode starts with the original failed phrase already filled in as the task name and trigger. If you decline, Parachute waits for a new command.

## Logging for error tracking

Parachute writes a local log on every run:

`%APPDATA%\Parachute\logs\parachute.log`

The file rotates to `parachute.log.old` when it passes 512 KB. The log includes:

- App version, tray creation, voice/OCR errors and helper exits.
- Every plan start (built-in or skill id, confidence, steps), task done, confidence block before start, and mid-run stop with confidence and reason.
- Every screen OCR action with timing, confidence, threshold, and match reason.
- Freebuff link attempts, wait ping counts, download state, detection evidence, stage changes, copy stage mode, recording steps, undo, approval, skill saves, and cancellations.
- Skill folder watcher start, external additions, updates, removals, skipped invalid files, and file read errors.
- Audible confirmation announcements and speech output start, done, or failure lines.
- Skill import parse/save errors with the reason.

Open the log from Explorer or PowerShell:

```powershell
notepad "$env:APPDATA\Parachute\logs\parachute.log"
```

### Test flags

These environment variables are for local tests only:

| Flag | Effect |
| --- | --- |
| `PA_TEST_EXTERNAL=1` | Blocks `shell.openExternal`, logs `PARACHUTE_EXTERNAL_BLOCKED <url>`, and returns `opened: false`. The URL is still saved in `lastExternalUrl` and `appInfo()`. |
| `PA_TEST_FREEBUFF=missing` | Wait ping always reports Freebuff missing. |
| `PA_TEST_FREEBUFF=found` | Wait ping reports Freebuff running immediately. |
| `PA_TEST_FREEBUFF=delay2` | Wait ping reports missing for the first two checks, then running on check 3. |
| `PA_TEST_SAY=1` | Speech output is simulated: no audio plays, and the log shows `say [test]: <text>`. |
| `PA_READER_TEST=1` | Exposes `window.__paTest` in the popup for automated tests. |
| `PA_SELFTEST=1` + `--smoke` | Runs the renderer self-test (`SELFTEST_PASS` or `SELFTEST_FAIL`) and exits. |

Self-test command from the project folder:

```bash
PA_SELFTEST=1 ./node_modules/electron/dist/electron.exe . --smoke
```

## Limits

- Screen recording records where you click and what you say. It does not record keystrokes typed into other apps. Add typing or key steps with your voice or let Freebuff add them to the JSON.
- `launch` stops the chain if a newly launched app does not show a new window in front within 5 seconds. Use `focus` and an explicit `wait` in the skill when an app reuses an existing window.
- `clickPoint` steps use exact pixels. They can miss if the window moves or the screen resolution changes. Prefer `clickText` when a label is visible.
- OCR can misread small, low-contrast, or stylised text. Parachute stops and offers teach mode instead of clicking when confidence is below `0.80`.
- Voice recognition and links need a working microphone and default browser. The wait ping only checks local processes and files; it does not verify a Freebuff account.
- The skills watcher only runs while Parachute is open. A skill file written while Parachute is closed loads at the next launch without an audible confirmation.
- Audible confirmations use the default Windows speech synthesis voice. If no voice is installed, the log shows `say failed`; the new skill still loads and shows in the Teach window.
- Parachute does not click or type inside Freebuff. You copy the prompt into a new Freebuff chat yourself; this avoids sending text to the wrong window or chat.
- The popup never takes focus, so it has no taskbar button. Use the tray icon to show it.
