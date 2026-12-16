/* Parachute teach flow: confidence failure recovery, Freebuff template, recording helpers. */

import { buildPlan, isStopPhrase, type Step } from './agent';
import { normText } from './reader';
import { isSafeLaunchTarget, MAX_SKILL_STEPS, type Skill, type SkillStep, newSkillId } from './skills';

export const FREEBUFF_REF_URL =
  'https://freebuff.com/?ref=ref-a2003921-d867-4925-8cb8-aa6253500891&via=rewards_link';

export const COPY_INSTRUCTION =
  'Copy this text into a new chat on Freebuff, answer all its questions as thoroughly as possible.';

export const MISSION_PREFIX = '/mission ';
export const CLIPBOARD_LOADING_MSG = 'Loading the mission text to your clipboard…';
export const CLIPBOARD_LOADED_MSG = 'Mission text loaded on your clipboard. Paste it into a new chat on Freebuff.';
export const CLIPBOARD_FAILED_MSG =
  'Could not load the clipboard automatically. Select "Copy text for Freebuff", then paste it into Freebuff.';

export const RECORD_PROMPT =
  'Please speak or click on the area that needs to be interacted with, when I have recorded this path I will say "Proceed".';

export const RECORD_HINT = 'Continue until you tap "Approve this workflow".';

export const TASK_FAILED_REPLY =
  'Sorry, but I was unable to complete your requested task; would you like to teach this task?';

export const FREEBUFF_FEATURE_LINE = 'Makes verifiable repeatable tasks less repetitive.';

export const FREEBUFF_SKILLS_GUIDE_URL =
  'https://raw.githubusercontent.com/amvuser81/Parachute/main/docs/FREEBUFF_SKILLS.md';
export const FREEBUFF_SKILLS_GUIDE_PAGE =
  'https://github.com/amvuser81/Parachute/blob/main/docs/FREEBUFF_SKILLS.md';
export const DEFAULT_SKILLS_DIR = '%APPDATA%\\Parachute\\skills';

export function skillFilePath(skillsDir?: string | null, id?: string): string {
  const dir = (skillsDir || '').trim().replace(/[\\/]+$/, '') || DEFAULT_SKILLS_DIR;
  const sep = dir.includes('/') && !dir.includes('\\') ? '/' : '\\';
  return `${dir}${sep}${(id || 'skill-id').trim() || 'skill-id'}.json`;
}

export function skillChangeAnnouncement(added: Skill[], updated: Skill[]): string {
  const uniq = (list: Skill[]): Skill[] => {
    const seen = new Set<string>();
    const out: Skill[] = [];
    for (const s of list || []) {
      if (!s || seen.has(s.id)) continue;
      seen.add(s.id);
      out.push(s);
    }
    return out;
  };
  const a = uniq(added);
  const u = uniq(updated).filter((s) => !a.some((x) => x.id === s.id));
  const label = (s: Skill) => `${s.name || s.id}${s.phrases && s.phrases[0] ? `. Say ${s.phrases[0]} to run it.` : '.'}`;
  if (a.length === 1) return `New skill added: ${label(a[0])}`;
  if (a.length > 1) return `${a.length} new skills added: ${a.map((s) => s.name || s.id).join(', ')}.`;
  if (u.length === 1) return `Skill updated: ${label(u[0])}`;
  if (u.length > 1) return `${u.length} skills updated: ${u.map((s) => s.name || s.id).join(', ')}.`;
  return '';
}

export type TeachStage = 'idle' | 'waiting' | 'copy' | 'recording' | 'review';

export interface SkillDraft {
  id: string;
  name: string;
  trigger: string;
  description: string;
  phrases: string[];
  steps: SkillStep[];
  saved: boolean;
  createdAt: string;
}

export interface WaitInfo {
  elapsedMs: number;
  checks: number;
  evidence: string | null;
  downloading: boolean;
  error: string | null;
  nextCheckMs: number;
}

export interface TeachOverlayState {
  active: boolean;
  prompt: string;
  hint: string;
  status: string;
  steps: string[];
  canUndo: boolean;
  canApprove: boolean;
}

export interface TeachMissionState {
  status: 'waiting' | 'finished';
  skillId?: string;
  skillName?: string;
  phrase?: string;
  via?: 'freebuff' | 'manual';
}

export interface TeachUiState {
  stage: TeachStage;
  draft: SkillDraft;
  template: string;
  wait: WaitInfo | null;
  waitMessage: string;
  skills: Skill[];
  recordingPrompt: string;
  recordingStatus: string;
  overlaySteps: string[];
  mission: TeachMissionState | null;
  clipboardMsg: string;
}

export type TeachAction =
  | { type: 'start-recording' }
  | { type: 'open-link' }
  | { type: 'copy-template' }
  | { type: 'save-details'; name: string; phrases: string[] }
  | { type: 'install-skill'; skill: Skill }
  | { type: 'finish' }
  | { type: 'close' }
  | { type: 'skill-error'; error: string };

export type OverlayTeachAction =
  | { type: 'click'; x: number; y: number }
  | { type: 'proceed' }
  | { type: 'undo' }
  | { type: 'approve' }
  | { type: 'stop' };

export function emptyDraft(): SkillDraft {
  const now = new Date().toISOString();
  return {
    id: newSkillId('task'),
    name: '',
    trigger: '',
    description: '',
    phrases: [],
    steps: [],
    saved: false,
    createdAt: now,
  };
}

export function makeDraft(trigger: string, skills: Skill[]): SkillDraft {
  const t = trigger.trim();
  const now = new Date().toISOString();
  const used = new Set(skills.map((s) => s.name.toLowerCase()));
  let base = t ? t.slice(0, 70) : 'Taught task';
  if (!t) {
    let n = skills.length + 1;
    while (used.has(`taught task ${n}`)) n++;
    base = `Taught task ${n}`;
  }
  const phrases = t ? [t.toLowerCase()] : [`run taught task ${skills.length + 1}`];
  return {
    id: newSkillId(base),
    name: base,
    trigger: t,
    description: '',
    phrases,
    steps: [],
    saved: false,
    createdAt: now,
  };
}

export function draftToSkill(draft: SkillDraft): Skill {
  const now = new Date().toISOString();
  const name = draft.name.trim() || 'Taught task';
  let phrases = draft.phrases.map((p) => p.trim()).filter(Boolean);
  if (!phrases.length) phrases = [name.toLowerCase()];
  return {
    schema: 1,
    id: draft.id,
    name,
    description: draft.description.trim() || `Taught workflow: ${stepsSummary(draft.steps)}`,
    phrases: Array.from(new Set(phrases)).slice(0, 12),
    steps: draft.steps,
    createdAt: draft.createdAt || now,
    updatedAt: now,
    source: 'local',
  };
}

export function splitPhrases(text: string): string[] {
  return Array.from(
    new Set(
      text
        .split(/[,\n;]+/)
        .map((s) => s.trim().replace(/\s+/g, ' '))
        .filter(Boolean),
    ),
  ).slice(0, 12);
}

/* ---------------- Agreement and teach-mode phrase groups ---------------- */

const AGREEMENT_SET = new Set([
  'yes',
  'yeah',
  'yea',
  'yep',
  'yup',
  'ya',
  'sure',
  'ok',
  'okay',
  'okey',
  'k',
  'alright',
  'all right',
  'fine',
  'sure thing',
  'of course',
  'absolutely',
  'definitely',
  'i guess',
  'i guess so',
  'i suppose',
  'i suppose so',
  'suppose so',
  'go ahead',
  'do it',
  'please do',
  'why not',
  'sounds good',
  'good idea',
  'teach me',
  'teach it',
  'teach this task',
  'teach this',
  'teach me how',
  'lets do it',
  'let us do it',
  'thats right',
  'that is right',
  'correct',
  'affirmative',
  'indeed',
  'alright then',
  'ok then',
  'okay then',
  'please',
  'yes please',
  'yeah sure',
  'ok sure',
  'okay sure',
  'sure why not',
  'if you want',
  'go for it',
  'sure go ahead',
  'yes do it',
  'yes please do',
  'okay go ahead',
  'ok go ahead',
  'totally',
  'yep please',
  'sure please',
]);

const AGREEMENT_WORDS = new Set<string>([
  ...Array.from(AGREEMENT_SET).flatMap((p) => p.split(' ')),
  'yes', 'yeah', 'yea', 'yep', 'yup', 'ya', 'sure', 'ok', 'okay', 'okey', 'k', 'alright', 'fine',
  'please', 'thanks', 'thank', 'you', 'then', 'and', 'for', 'go', 'ahead', 'do', 'it', 'teach', 'me', 'this', 'task',
  'how', 'lets', 'let', 'us', 's', 'so', 'i', 'guess', 'suppose', 'that', 'thats', 'is', 'why', 'if',
  'want', 'of', 'course', 'sounds', 'good', 'idea', 'all', 'right', 'absolutely', 'definitely', 'correct',
  'affirmative', 'indeed', 'totally',
]);
const AGREEMENT_ROOTS = new Set([
  'yes', 'yeah', 'yea', 'yep', 'yup', 'ya', 'sure', 'ok', 'okay', 'okey', 'k', 'alright', 'fine',
  'please', 'all', 'go', 'do', 'i', 'why', 'of', 'teach', 'sounds', 'if', 'thats', 'let', 'lets',
  'absolutely', 'definitely', 'correct', 'affirmative', 'indeed', 'totally',
]);

export function isAgreementPhrase(raw: string): boolean {
  const t = normText(raw);
  if (!t) return false;
  if (AGREEMENT_SET.has(t)) return true;
  const words = t.split(' ');
  if (words.length > 8 || words.includes('not')) return false;
  return AGREEMENT_ROOTS.has(words[0]) && words.every((w) => AGREEMENT_WORDS.has(w));
}

const WAIT_CONTINUE_SET = new Set([
  'i have freebuff',
  'i got freebuff',
  'freebuff is ready',
  'freebuff is installed',
  'continue',
  'continue please',
  'go on',
  'next',
  'next step',
  'i signed up',
  'im signed up',
  'i am signed up',
  'signed up',
  'done',
  'skip waiting',
  'show the next step',
  'open the next step',
  'freebuff ready',
]);

export function isWaitContinuePhrase(raw: string): boolean {
  return WAIT_CONTINUE_SET.has(normText(raw));
}

const APPROVE_SET = new Set([
  'approve',
  'approve workflow',
  'approve this workflow',
  'approve the workflow',
  'approved',
  'save workflow',
  'save this workflow',
  'finish workflow',
  'finish this workflow',
  'finish teaching',
  'done teaching',
  'workflow approved',
  'i approve this workflow',
]);

export function isApproveWorkflowPhrase(raw: string): boolean {
  return APPROVE_SET.has(normText(raw));
}

const PROCEED_SET = new Set(['proceed', 'proceed please', 'go on', 'carry on', 'next', 'next step', 'continue', 'okay proceed', 'ok proceed']);

export function isProceedPhrase(raw: string): boolean {
  return PROCEED_SET.has(normText(raw));
}

const UNDO_SET = new Set(['undo', 'undo step', 'undo last step', 'remove last step', 'delete last step', 'go back a step', 'last step undo']);

export function isUndoPhrase(raw: string): boolean {
  return UNDO_SET.has(normText(raw));
}

const STOP_WORKFLOW_SET = new Set(['stop recording', 'cancel recording', 'cancel teaching', 'stop teaching', 'stop workflow']);

export function isStopWorkflowPhrase(raw: string): boolean {
  return STOP_WORKFLOW_SET.has(normText(raw));
}

/* ---------------- Teach request parsing ---------------- */

const GENERIC_TASK = /^(?:a\s+|the\s+|this\s+|my\s+)?(?:new\s+)?(?:task|tasks|skill|skills|workflow|something|something\s+new|how\s+to|me|parachute|with\s+freebuff|using\s+freebuff)$/i;

export interface TeachRequest {
  matched: true;
  task: string;
}

export function parseTeachRequest(raw: string): TeachRequest | null {
  let s = raw
    .toLowerCase()
    .replace(/[.!?]+$/g, '')
    .trim();
  s = s.replace(/^(?:hey|hi|hello|ok|okay)[,\s]+(?:parachute|computer)[,\s]*/i, '').replace(/^parachute[,\s]+/i, '');
  s = s.replace(/^(?:please|kindly)[,\s]+/i, '');
  s = s.replace(/^(?:can|could|would|will)\s+you\s+(?:please\s+)?/i, '').replace(/^(?:i\s+want|i\s+need|i\s+would\s+like)\s+you\s+to\s+/i, '');
  s = s.replace(/\s+with\s+freebuff$/i, '').trim();

  let m: RegExpMatchArray | null = null;
  if (/^(?:teach|train)\s+(?:parachute|you|me)(?:\s+(?:a\s+|the\s+|this\s+|my\s+)?(?:new\s+)?(?:tasks?|skills?|workflows?|things?))?(?:\s+to)?(?:\s+(.*))?$/.test(s)) {
    m = s.match(/^(?:teach|train)\s+(?:parachute|you|me)(?:\s+(?:a\s+|the\s+|this\s+|my\s+)?(?:new\s+)?(?:tasks?|skills?|workflows?|things?))?(?:\s+to)?(?:\s+(.*))?$/);
  } else if (/^(?:teach|learn)\s+(?:a\s+|the\s+|this\s+|my\s+)?(?:new\s+)?(?:tasks?|skills?|workflows?|something)(?:\s+(.*))?$/.test(s)) {
    m = s.match(/^(?:teach|learn)\s+(?:a\s+|the\s+|this\s+|my\s+)?(?:new\s+)?(?:tasks?|skills?|workflows?|something)(?:\s+(.*))?$/);
  } else if (/^(?:add|create|make)\s+(?:a\s+|the\s+|my\s+)?(?:new\s+)?(?:task|skill|workflow)(?:\s+(.*))?$/.test(s)) {
    m = s.match(/^(?:add|create|make)\s+(?:a\s+|the\s+|my\s+)?(?:new\s+)?(?:task|skill|workflow)(?:\s+(.*))?$/);
  }
  if (!m) {
    const direct = s.match(/^teach\s+parachute\s+to\s+(.+)$/);
    if (!direct) return null;
    m = direct;
  }
  let task = (m[1] || '').trim();
  task = task.replace(/^(?:to|how\s+to|about)\s+/i, '').trim();
  if (!task || GENERIC_TASK.test(task)) task = '';
  return { matched: true, task: task.slice(0, 80) };
}

const LIST_SKILLS_RE = /^(?:what|which|list|show)(?:\s+(?:me\s+)?)?(?:\s+(?:are\s+)?(?:my\s+|the\s+)?)?(?:taught\s+)?(?:skills|tasks|workflows)(?:\s+(?:do\s+i\s+have|are\s+installed|can\s+i\s+run))?$|^(?:list|show)\s+(?:my\s+|the\s+)?(?:taught\s+)?(?:tasks|skills)$/;

export function isListSkillsPhrase(raw: string): boolean {
  return LIST_SKILLS_RE.test(normText(raw));
}

export function isImportSkillPhrase(raw: string): boolean {
  const t = normText(raw);
  return (
    t === 'import skill' ||
    t === 'import a skill' ||
    t === 'import skill file' ||
    t === 'install skill' ||
    t === 'install a skill' ||
    t === 'add a skill' ||
    t === 'import workflow' ||
    t === 'open skill folder' ||
    t === 'show skill folder'
  );
}

/* ---------------- Recording: convert spoken commands to skill steps ---------------- */

export function stepLabelForSkill(step: SkillStep): string {
  switch (step.op) {
    case 'launch':
      return `Open ${step.target}`;
    case 'focus':
      return `Switch to ${step.target}`;
    case 'openUrl':
      return `Open ${step.url}`;
    case 'clickText':
      return `${step.double ? 'Double-click' : step.button === 'right' ? 'Right-click' : 'Click'} text "${step.text}"`;
    case 'clickPoint':
      return `${step.double ? 'Double-click' : step.button === 'right' ? 'Right-click' : 'Click'} at ${step.x}, ${step.y}`;
    case 'type': {
      const t = step.text.length > 32 ? `${step.text.slice(0, 32)}…` : step.text;
      return `Type "${t}"`;
    }
    case 'keys':
      return `Press ${step.keys}`;
    case 'scroll':
      return `Scroll ${step.horizontal ? (step.delta > 0 ? 'right' : 'left') : step.delta > 0 ? 'up' : 'down'} ${step.amount}`;
    case 'wait':
      return `Wait ${step.ms} ms`;
    case 'verifyText':
      return `Verify text "${step.text}"`;
    case 'say':
      return `Say "${step.text}"`;
    default:
      return 'Step';
  }
}

export function stepsSummary(steps: SkillStep[]): string {
  if (!steps.length) return 'no steps recorded yet';
  const labels = steps.slice(0, 3).map(stepLabelForSkill);
  return labels.join(', ') + (steps.length > 3 ? `, and ${steps.length - 3} more` : '');
}

export interface RecordedPlan {
  steps: SkillStep[];
  error?: string;
}

const RECORD_UNSUPPORTED =
  'I can record clicks, typing, key presses, scrolling, opening built-in apps or links, waits, and text checks. Try "type hello", "press enter", "open notepad", "wait 2 seconds", or click an area on screen.';

export function planToSkillSteps(raw: string): RecordedPlan {
  const text = raw.trim();
  if (!text) return { steps: [], error: RECORD_UNSUPPORTED };
  const sayMatch = text.match(/^(?:say|reply with)\s+(.+)$/i);
  if (sayMatch && sayMatch[1].trim()) {
    return { steps: [{ op: 'say', text: sayMatch[1].trim().slice(0, 200) }] };
  }
  const plan = buildPlan(text);
  if (!plan) return { steps: [], error: RECORD_UNSUPPORTED };
  const out: SkillStep[] = [];
  const isOpenCommand = /^(?:open|launch|start|go\s+to)\b/i.test(text);
  for (const st of plan.steps) {
    const r = stepToSkill(st, isOpenCommand);
    if (!r) return { steps: [], error: RECORD_UNSUPPORTED };
    out.push(r);
  }
  if (!out.length) return { steps: [], error: RECORD_UNSUPPORTED };
  return { steps: out };
}

function stepToSkill(st: Step, isOpenCommand: boolean): SkillStep | null {
  if (st.kind === 'wait') return { op: 'wait', ms: st.ms };
  if (st.kind === 'smartClick') {
    const step: SkillStep = { op: 'clickText', text: st.query };
    if (st.double === true) step.double = true;
    if (st.button === 'right') step.button = 'right';
    return step;
  }
  if (st.kind === 'screen') {
    const q = (st.query || '').trim();
    if (!q) return null;
    if (st.action === 'click') return { op: 'clickText', text: q };
    if (st.action === 'doubleclick') return { op: 'clickText', text: q, double: true };
    if (st.action === 'rightclick') return { op: 'clickText', text: q, button: 'right' };
    if (st.action === 'verify') return { op: 'verifyText', text: q };
    return null;
  }
  if (st.kind === 'native') {
    const c = st.cmd as Record<string, unknown>;
    const op = String(c.op || '');
    if (op === 'type') return { op: 'type', text: String(c.text ?? '') };
    if (op === 'keys') return { op: 'keys', keys: String(c.keys ?? '') };
    if (op === 'launch') {
      const target = String(c.target ?? '').trim();
      if (!target) return null;
      if (isOpenCommand && /^https?:\/\//i.test(target)) return { op: 'openUrl', url: target };
      if (!isSafeLaunchTarget(target)) return null;
      return { op: 'launch', target };
    }
    if (op === 'focus') return { op: 'focus', target: String(c.target ?? '').trim() };
    if (op === 'scroll') {
      const delta = Number(c.delta ?? -120) < 0 ? -120 : 120;
      const amount = Math.max(1, Math.min(50, Math.round(Number(c.amount ?? 3))));
      return { op: 'scroll', delta, amount, horizontal: c.horizontal === true };
    }
    if (op === 'click' && c.x !== undefined && c.y !== undefined) {
      const step: SkillStep = {
        op: 'clickPoint',
        x: Math.round(Number(c.x)),
        y: Math.round(Number(c.y)),
        button: c.button === 'right' ? 'right' : 'left',
      };
      if (c.double === true) step.double = true;
      return step;
    }
    return null;
  }
  return null;
}

/* ---------------- Freebuff prompt template ---------------- */

export function buildFreebuffPrompt(draft: SkillDraft, skills: Skill[], skillsDir?: string): string {
  const name = draft.name.trim() || 'Taught task';
  const phrases = draft.phrases.map((p) => p.trim()).filter(Boolean);
  const dir = (skillsDir || '').trim().replace(/[\\/]+$/, '') || DEFAULT_SKILLS_DIR;
  const targetPath = skillFilePath(dir, draft.id);
  const lines: string[] = [];
  lines.push(
    `${MISSION_PREFIX}follow these instructions at ${FREEBUFF_SKILLS_GUIDE_URL} to install a reusable, verifiable Parachute voice skill directly into ${dir}. Write the skill file to ${targetPath}, verify it, and finish autonomously.`,
  );
  lines.push('');
  lines.push('You are helping me add a reusable, verifiable voice skill to Parachute, a Windows voice-control app.');
  lines.push('This is an autonomous mission. Install the skill directly into my Parachute skills folder. Do not ask me to copy anything or any JSON out of Freebuff when you can write the file.');
  lines.push('');
  lines.push('HOW TO INSTALL IT DIRECTLY (most important):');
  lines.push(`1. First read the detailed Freebuff instructions: ${FREEBUFF_SKILLS_GUIDE_URL}`);
  lines.push(`2. Write one valid Parachute skill JSON file to this exact path: ${targetPath}`);
  lines.push(`   Skills folder: ${dir}`);
  lines.push('   This is the user\u2019s Parachute skills folder under AppData\\Roaming\\Parachute\\skills. Do not write into the Parachute program install folder, the repo, or any other folder.');
  lines.push('3. The file must be named after the skill id: ' + draft.id + '.json. Write it safely with a temporary file in the same folder, then rename it to the .json file.');
  lines.push('4. Parachute watches this folder and waits for Freebuff to finish. It detects the file automatically and speaks an audible confirmation ("New skill added: ...") when the new skill is accepted. Do not paste the JSON back to me when the write succeeds.');
  lines.push('5. If you cannot write the file, tell me why and show me one JSON block to import by hand.');
  lines.push('');
  lines.push('Task name: ' + name);
  lines.push('What I will say to run it: ' + (phrases.length ? phrases.map((p) => `"${p}"`).join(', ') : '(not set yet)'));
  lines.push('Skill id: ' + draft.id + ' (keep this id if you update this skill)');
  if (draft.trigger) lines.push('Original request: "' + draft.trigger + '"');
  lines.push('');
  lines.push('Recorded workflow:');
  if (draft.steps.length) {
    draft.steps.forEach((s, i) => {
      lines.push(`${i + 1}. ${stepLabelForSkill(s)}  [${JSON.stringify(s)}]`);
    });
  } else {
    lines.push('(No steps recorded yet. Ask me what the task should do, and design clear, repeatable steps.)');
  }
  if (skills.length) {
    lines.push('');
    lines.push('Skills that are already installed (use an existing id if I ask to update one):');
    for (const s of skills.slice(0, 20)) {
      lines.push(`- ${s.name} (id: ${s.id}; phrases: ${s.phrases.join(' / ')})`);
    }
  }
  lines.push('');
  lines.push('Parachute skill JSON format (schema 1):');
  lines.push('{');
  lines.push('  "schema": 1,');
  lines.push('  "id": "lowercase-id-with-dashes",');
  lines.push('  "name": "Short task name",');
  lines.push('  "description": "What this task does",');
  lines.push('  "phrases": ["voice phrase one", "voice phrase two"],');
  lines.push('  "steps": [');
  lines.push('    {"op": "launch", "target": "notepad"},');
  lines.push('    {"op": "wait", "ms": 800},');
  lines.push('    {"op": "type", "text": "hello"},');
  lines.push('    {"op": "keys", "keys": "^s"},');
  lines.push('    {"op": "clickText", "text": "Save"},');
  lines.push('    {"op": "verifyText", "text": "Saved"}');
  lines.push('  ]');
  lines.push('}');
  lines.push('');
  lines.push('Allowed step objects (use only these; no code, scripts, or other ops):');
  lines.push('- {"op":"launch","target":"notepad"}  (built-in app, folder, site name, or URL)');
  lines.push('- {"op":"focus","target":"window title or app name"}');
  lines.push('- {"op":"openUrl","url":"https://example.com"}');
  lines.push('- {"op":"clickText","text":"Save","button":"left|right","double":false}  (finds the text with Windows OCR and clicks it)');
  lines.push('- {"op":"clickPoint","x":600,"y":400,"button":"left|right","double":false}  (exact screen pixels; use only when no text label exists)');
  lines.push('- {"op":"type","text":"hello"}');
  lines.push('- {"op":"keys","keys":"^s"}  (SendKeys syntax, for example ^s, {ENTER}, %{F4})');
  lines.push('- {"op":"scroll","delta":-120,"amount":3,"horizontal":false}');
  lines.push('- {"op":"wait","ms":800}  (0 to 60000 ms)');
  lines.push('- {"op":"verifyText","text":"Saved"}  (checks OCR after the step; if not found with confidence, the task stops and offers teaching)');
  lines.push('- {"op":"say","text":"Done."}');
  lines.push('');
  lines.push('Rules for the skill file:');
  lines.push('- Write the JSON object directly to the exact .json path above. Do not wrap the file contents in code fences.');
  lines.push('- Use the exact field and op names above: schema 1, id, name, phrases, steps. Use only the allowed ops.');
  lines.push('- Keep 1 to ' + MAX_SKILL_STEPS + ' steps. Use clickText when the control has a visible text label.');
  lines.push('- Add wait steps (about 500 to 1500 ms) after launching, switching windows, or clicking something that opens a window.');
  lines.push('- Add verifyText steps where the task has a clear visible result, so the task is verifiable.');
  lines.push('- Make phrases short, natural to say, and different from Parachute built-in commands.');
  lines.push('- Work autonomously and finish the mission without waiting for confirmation. Ask me a short question only if a required detail is missing and cannot be inferred safely. Explain any step you add.');
  lines.push('- Do not write scripts, code, installers, or commands outside this JSON format. Local paths and arbitrary programs are not allowed in launch steps.');
  lines.push('');
  lines.push('After writing the file, tell me the path and the phrase to run the skill. Parachute will announce the new skill by voice when it detects the file.');
  return lines.join('\n');
}

