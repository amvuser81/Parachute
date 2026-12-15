# Freebuff instructions: install a Parachute skill directly

This file is written for Freebuff and other coding agents. A Parachute teach prompt starts with `/mission ` (one word, lowercase, with a space after the `n`). Parachute puts that prompt on the user's clipboard automatically. The user pastes it into a Freebuff chat once. Treat it as an autonomous mission: follow these instructions, write the finished skill JSON file directly into the user's Parachute skills folder, verify it, and finish without asking the user to copy text or JSON out of Freebuff.

## 1. Find the correct folder

The teach prompt gives the exact folder and file path for that user. Look for these lines:

```text
Skills folder: C:\Users\<name>\AppData\Roaming\Parachute\skills
Write the skill file to: C:\Users\<name>\AppData\Roaming\Parachute\skills\<skill-id>.json
```

Use the exact **Skills folder** path from the prompt. Write the file inside that folder with the exact `<skill-id>.json` name. If the prompt only shows `%APPDATA%\Parachute\skills`, resolve the current Windows user's roaming app data folder, for example with PowerShell:

```powershell
$skills = Join-Path $env:APPDATA 'Parachute\skills'
New-Item -ItemType Directory -Path $skills -Force | Out-Null
$skills
```

The usual result is `C:\Users\<name>\AppData\Roaming\Parachute\skills`. Windows paths are not case-sensitive, so `Parachute` and `parachute` are the same folder.

**Do not guess another folder:**

- Do **not** write into the Parachute program folder (`D:\Parachute`, `C:\Program Files\Parachute`, or `%LOCALAPPDATA%\Programs\Parachute`). Those hold program files, not skills.
- Do **not** write into the Freebuff folder, the project repository, Downloads, Documents, Desktop, or the Windows temp folder.
- Write only `<skill-id>.json` (and its temporary file) inside the skills folder. Do not edit Parachute settings, logs, scripts, program files, or other skills.

Parachute watches this skills folder while it is open and waits for the mission to finish. It detects a valid new file within about two seconds, loads it, updates the Teach window to say Freebuff finished, and speaks an audible confirmation such as “New skill added: Save Invoice. Say save invoice to run it.” If the file updates an existing skill id, it speaks “Skill updated: …”. Use the exact `Skill id` from the prompt so Parachute marks the mission as finished.

## 2. File name and skill id rules

- Use lowercase letters, numbers, hyphens and underscores. The first character must be a letter or number.
- The id must be 1 to 64 characters: `^[a-z0-9][a-z0-9_-]{0,63}$`.
- The file name must be exactly `id + ".json"` with the same lowercase id. Parachute skips a file whose name does not match its `id`.
- For a new skill, use the `Skill id` shown in the prompt when it is present. Otherwise make a short id from the task name, for example `save-invoice` or `print-weekly-report`.
- For an update, keep the existing skill's `id` and write `id + ".json"` in place. The prompt lists installed skills and their ids.

## 3. How to do the task

1. Read the whole teach prompt: task name, phrase(s) to run it, recorded steps, existing skills, and the target paths.
2. Work autonomously and finish the mission without asking the user to copy anything. If a required detail is missing and cannot be inferred safely, ask one short clarifying question. Otherwise continue without waiting for confirmation.
3. Design the shortest reliable sequence of allowed step objects. Use `clickText` when a control has a visible text label. Use `clickPoint` only when there is no label.
4. Add `wait` steps of about 500 to 1500 ms after opening an app, switching windows, or clicking something that opens a window or page.
5. Add `verifyText` steps where the task has a visible result, so Parachute can check that the task worked.
6. Write one valid JSON object to the exact target path in the skills folder. Do not wrap the file contents in Markdown code fences.
7. Write safely: create a temporary file in the same folder, then replace the final `.json` file with it. For example:

```powershell
# Use the exact folder and id from the prompt.
$skills = 'C:\Users\<name>\AppData\Roaming\Parachute\skills'
$id = 'save-invoice'
$file = Join-Path $skills ($id + '.json')
$tmp = $file + '.tmp'
$json = @'
{ "schema": 1 }
'@
[System.IO.File]::WriteAllText($tmp, $json, (New-Object System.Text.UTF8Encoding($false)))
Move-Item -LiteralPath $tmp -Destination $file -Force
```

Replace the example JSON with the real skill JSON. Keep the temporary file name out of the final path (Parachute ignores files that do not end in `.json`). Use UTF-8 without a byte order mark when possible; Parachute also accepts UTF-8 with a byte order mark.

8. Read the file back and check that it is valid JSON. Then tell the user briefly that the skill was written, where it was written, and the voice phrase to run it. Do **not** paste the whole JSON back into chat when the file write succeeded.
9. If you cannot write the file (permission error, read-only folder, no file access), say why and show one complete JSON code block in chat. Tell the user they can install it with **Import skill file…** or **Install pasted skill** in the Parachute Teach window, using the same `Skill id`. Do not claim the skill was installed if the file was not written.

## 4. Skill JSON format (schema 1)

The file must contain one JSON object with these fields:

| Field | Required | Rules |
| --- | --- | --- |
| `schema` | Yes | Must be the number `1`. |
| `id` | Yes | Lowercase id that matches the file name, 1 to 64 characters (`a-z`, `0-9`, `-`, `_`). |
| `name` | Yes | Non-empty task name, 80 characters max. |
| `phrases` | Yes | 1 to 12 non-empty voice phrases, each 120 characters max. Make phrases short, natural to say, and different from Parachute built-in commands. |
| `steps` | Yes | 1 to 80 step objects from the allowed list below. |
| `description` | No | Short description text, 300 characters max. When present it must be a string. |
| `createdAt` / `updatedAt` | No | ISO 8601 timestamps, for example `2026-12-15T08:00:00.000Z`. Set `updatedAt` when updating. When present they must be valid ISO timestamps. |
| `source` | No | One of `"local"`, `"imported"`, `"freebuff"`. Use `"freebuff"`. |

The complete file must be 300 KB or smaller. Parachute skips a file that breaks any required rule, the file-name rule, or an optional field rule when that field is present.

Use **only** these exact `op` names in a directly written file. Aliases such as `"click"` are accepted only by Parachute's manual import box; they are rejected in a direct file.

| `op` | Required fields | Optional fields | Rules |
| --- | --- | --- | --- |
| `launch` | `target` | — | Built-in app name (for example `notepad`, `calculator`, `chrome`, `excel`, `explorer`, `settings`), built-in folder (`downloads`, `documents`, `desktop`, `pictures`, `music`, `videos`, `home`, `recycle bin`), built-in site name (`youtube`, `google`, `gmail`, `github`, `wikipedia`, and other Parachute sites), an allowed Windows protocol link such as `ms-settings:`, or an `http(s)://` URL. Local paths such as `C:\...`, `.exe` paths, scripts and other programs are rejected. |
| `focus` | `target` | — | Window title or app name, 300 characters max. |
| `openUrl` | `url` | — | Must start with `http://` or `https://`, 500 characters max. |
| `clickText` | `text` | `button`: `"left"` or `"right"`; `double`: `true` or `false` | Text label to find with Windows OCR, confirm with a second OCR pass, and click. `text` is 1 to 120 characters. |
| `clickPoint` | `x`, `y` | `button`; `double` | Exact screen pixels, whole numbers from 0 to 20000. Use only when no text label exists. |
| `type` | `text` | — | Non-empty text, 4000 characters max. Parachute pastes it through the clipboard. |
| `keys` | `keys` | — | Printable SendKeys syntax, 200 characters max. Examples: `^s`, `{ENTER}`, `%{F4}`, `^v`. |
| `scroll` | `delta`, `amount` | `horizontal`: `true` or `false` | `delta` must be `-120` (down/left) or `120` (up/right); `amount` is a whole number from 1 to 50. |
| `wait` | `ms` | — | Whole milliseconds from 0 to 60000. |
| `verifyText` | `text` | — | Text to check with OCR after the previous action. 1 to 120 characters. A second OCR pass must confirm the text. If the text is missing, confidence is below 80%, or the two readings disagree, the task stops and offers teach mode. |
| `say` | `text` | — | Non-empty reply shown in the Parachute popup, 300 characters max. |

Do not add unknown operations, scripts, shell commands, installers, download code, or any executable content. The skill file is data only. Skills can open only the built-in items above and web/protocol links; they cannot launch arbitrary local files.

### New skill example

```json
{
  "schema": 1,
  "id": "save-invoice",
  "name": "Save Invoice",
  "description": "Fill the invoice fields and save the invoice.",
  "phrases": ["save invoice", "finish the invoice"],
  "steps": [
    { "op": "focus", "target": "Invoice" },
    { "op": "clickText", "text": "Customer" },
    { "op": "type", "text": "Acme Ltd" },
    { "op": "clickText", "text": "Save" },
    { "op": "wait", "ms": 800 },
    { "op": "verifyText", "text": "Saved" },
    { "op": "say", "text": "Invoice saved." }
  ],
  "createdAt": "2026-12-15T08:00:00.000Z",
  "updatedAt": "2026-12-15T08:00:00.000Z",
  "source": "freebuff"
}
```

Write that object to `<skills folder>\save-invoice.json`.

### Update example

To add a step or change a phrase, keep `"id": "save-invoice"` and write the complete updated object to the same `save-invoice.json` file. Do not leave out existing steps unless the user asked to remove them. Update `updatedAt`. Parachute replaces the skill with the same id and speaks a confirmation.

## 5. After writing the file

- Parachute checks the skills folder for new or changed `.json` files and waits for the mission to finish. A valid new skill with the expected `id` is added without restarting Parachute; the teach window and popup say **Freebuff finished**, and Parachute says: **“New skill added: &lt;name&gt;. Say &lt;first phrase&gt; to run it.”**
- A valid changed file with the same id is reloaded and Parachute says: **“Skill updated: &lt;name&gt;. Say &lt;first phrase&gt; to run it.”**
- If you write a valid skill with a different id, Parachute still loads it and announces it, but the teach mission banner stays on waiting. Keep the `Skill id` from the prompt.
- An invalid file is skipped, logged, and not announced. Parachute keeps waiting. Check the schema, op names, limits and JSON syntax, then rewrite the file.
- Removed files disappear from the installed skills list.

## 6. Safety and limits

- Never ask for passwords, payment details, API keys, or other secrets in a skill.
- Do not write outside the Parachute skills folder.
- Do not claim that a skill was installed until the `.json` file is written and valid.
- If a tool or action is not covered by the allowed step objects, explain the limit and suggest the closest safe workflow using `launch`, `focus`, `openUrl`, `clickText`, `clickPoint`, `type`, `keys`, `scroll`, `wait`, `verifyText`, and `say`.
