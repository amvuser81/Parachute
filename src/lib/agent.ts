/* Parachute command planner: turns a spoken or heard phrase into a list of steps. */

import { normText, tokenConfidence } from './reader';
import { findSite, siteSearchUrl, type SiteSpec } from './sites';
import { isSafeLaunchTarget, matchSkill, skillToSteps, SKILL_CONFIDENCE, type Skill } from './skills';

export type ScreenAction = 'describe' | 'text' | 'mark' | 'locate' | 'click' | 'doubleclick' | 'rightclick' | 'windows' | 'verify' | 'circle';

export type Step =
  | { kind: 'say'; text: string }
  | { kind: 'screen'; action: ScreenAction; query?: string; note?: string; quick?: boolean; timeoutMs?: number; holdMs?: number }
  | { kind: 'smartClick'; query: string; button?: 'left' | 'right'; double?: boolean; fallbackLaunch?: string; fallbackLabel?: string }
  | { kind: 'native'; cmd: Record<string, unknown>; note?: string; done?: string }
  | { kind: 'pick' }
  | { kind: 'clickLast'; button: 'left' | 'right'; double: boolean }
  | { kind: 'wait'; ms: number };

export interface Plan {
  title: string;
  steps: Step[];
  confidence: number;
  skillId?: string;
  skillName?: string;
}

export interface PlanContext {
  hasPick?: boolean;
  lastHit?: { text: string; x: number; y: number } | null;
  skills?: Skill[];
}

export const COMMAND_CONFIDENCE = 0.75;

export const HELP_TEXT = [
  'Try saying:',
  '• "what\'s on my screen" or "read the text on my screen"',
  '• "show what you see" or "what windows are open"',
  '• "click Save", "click on Wiki", "double click Save", "right click Save"',
  '• say a label on screen, such as "projects", to click it',
  '• "find Save", then "click it" or "click there"',
  '• "verify text Saved" checks that text is on screen',
  '• "type Hello" or "press ctrl s"',
  '• "scroll down 3", "click at 600 400", "pick a point"',
  '• "open notepad", "go to github", "go to wiki", "open downloads"',
  '• "search for weather", "play jazz on youtube"',
  '• "go to youtube and search for zebras" searches and circles a result',
  '• "switch to Chrome", "close this window", "snap left"',
  '• "volume up", "mute", "next track", "lock the computer"',
  '• "screenshot", "copy", "paste", "show the desktop"',
  '• "pause listening" / "start listening"',
  '• "teach parachute a new task" teaches a task with Freebuff',
  '• "what skills do i have" or "import skill"',
  '• "stop" cancels the current task. "quit parachute" closes the app.',
].join('\n');

/* ---------------- Text helpers ---------------- */

const APOS = /[\u2018\u2019\u02bc\u0060\u00b4]/g;

function tidy(raw: string): string {
  return raw
    .replace(APOS, "'")
    .replace(/[\u201c\u201d]/g, '"')
    .replace(/\s+/g, ' ')
    .trim();
}

// Remove wake words and polite lead-ins, but keep the words' case for payloads.
function stripLead(raw: string): string {
  let s = tidy(raw);
  for (let i = 0; i < 5; i++) {
    const before = s;
    s = s.replace(/^(?:hey|hi|hello|ok|okay)[,\s]+(?:parachute|computer)[,!\s]*/i, '');
    s = s.replace(/^parachute[,!\s]+/i, '');
    s = s.replace(/^(?:please|kindly)[,\s]+/i, '');
    s = s.replace(/^(?:can|could|would|will)\s+you\s+(?:please\s+)?/i, '');
    s = s.replace(/^(?:i\s+(?:want|need|would\s+like)\s+you\s+to|i'd\s+like\s+you\s+to|go\s+ahead\s+and|just)\s+/i, '');
    if (s === before) break;
  }
  return s.replace(/^[,!\s]+/, '').trim();
}

// Lowercase, apostrophe-free form used to match command patterns.
function cmdText(pre: string): string {
  return pre
    .toLowerCase()
    .replace(/'/g, '')
    // A spoken pause comma ("click, projects") must not stop command matching.
    // Commands that keep payload text (type, search) read the original phrase instead.
    .replace(/,/g, ' ')
    .replace(/[,.!?;:]+\s*$/g, '')
    .replace(/\s+please$/i, '')
    .replace(/[,.!?;:]+\s*$/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

// Short filler words and acknowledgements are conversation, not screen labels.
const CHATTER_WORDS = new Set([
  'alright', 'alrighty', 'all', 'right', 'righty', 'thats', 'ok', 'okay', 'okey', 'yes', 'yeah', 'yea', 'yep', 'yup', 'ya',
  'sure', 'fine', 'good', 'great', 'nice', 'cool', 'mhm', 'mmhmm', 'mhmm', 'mmhm', 'uhhuh', 'uhhu', 'mm', 'hmm', 'hm', 'uh', 'um', 'erm', 'er', 'ah',
  'oh', 'huh', 'wow', 'no', 'nope', 'nah', 'thanks', 'thank', 'you', 'now', 'then', 'well', 'so', 'please', 'just',
  'thing', 'course', 'of', 'absolutely', 'definitely', 'indeed', 'correct', 'affirmative', 'totally', 'sounds',
  'idea', 'go', 'ahead', 'do', 'it', 'why', 'and', 'i', 'guess', 'suppose', 'lets', 'let', 'us',
]);

export function isChatterPhrase(raw: string): boolean {
  const words = cmdText(stripLead(raw))
    .replace(/-/g, ' ')
    .split(' ')
    .filter(Boolean);
  return words.length > 0 && words.length <= 5 && words.every((w) => CHATTER_WORDS.has(w));
}

function flatOf(raw: string): string {
  return cmdText(stripLead(raw));
}

function cleanPhrase(s: string): string {
  return s
    .trim()
    .replace(/^["']+|["']+$/g, '')
    .replace(/[.!?]+$/g, '')
    .replace(/[\s,]+please$/i, '')
    .replace(/[,.!?;:]+\s*$/g, '')
    .trim();
}

// Turn "the Save button on my screen" into "save".
function targetFrom(q: string): string {
  const base = q
    .trim()
    .replace(/[.!?]+$/g, '')
    .replace(/^["']+|["']+$/g, '')
    .trim();
  let s = base.replace(/^(?:on\s+)?(?:the|a|an|my|your|this|that)\s+/i, '');
  // Only strip clear UI role words; words like "item" or "box" can be part of a real label.
  s = s.replace(/\s+(?:button|link|tab|icon)$/i, '').trim();
  if (s) return s;
  const fallback = base.replace(/^(?:the|a|an|my|your|this|that)\s+/i, '').trim();
  return fallback || base;
}

const PRONOUN_TARGETS = /^(?:it|that|this|there|here|right\s+there|that\s+one|this\s+one|that\s+spot|the\s+spot|the\s+point)$/;

/* ---------------- Key parsing (SendKeys syntax) ---------------- */

const KEY_NAMES: Record<string, string> = {
  enter: '{ENTER}',
  return: '{ENTER}',
  tab: '{TAB}',
  space: ' ',
  spacebar: ' ',
  backspace: '{BACKSPACE}',
  bksp: '{BACKSPACE}',
  delete: '{DELETE}',
  del: '{DELETE}',
  escape: '{ESC}',
  esc: '{ESC}',
  up: '{UP}',
  down: '{DOWN}',
  left: '{LEFT}',
  right: '{RIGHT}',
  home: '{HOME}',
  end: '{END}',
  pgup: '{PGUP}',
  pgdn: '{PGDN}',
  insert: '{INSERT}',
  ins: '{INSERT}',
  prtsc: '{PRTSC}',
  pause: '{PAUSE}',
  capslock: '{CAPSLOCK}',
  minus: '-',
  equals: '=',
  comma: ',',
  period: '.',
  slash: '/',
  backslash: '\\',
  semicolon: ';',
  apostrophe: "'",
  grave: '`',
  bracketleft: '[',
  bracketright: ']',
};

function parseKeys(input: string): string | null {
  let s = input.toLowerCase().replace(/\s+/g, ' ').trim();
  if (!s) return null;
  s = s
    .replace(/\bpage\s+up\b/g, 'pgup')
    .replace(/\bpage\s+down\b/g, 'pgdn')
    .replace(/\bprint\s+screen\b/g, 'prtsc')
    .replace(/\bcaps\s+lock\b/g, 'capslock')
    .replace(/\bspace\s?bar\b/g, 'space')
    .replace(/\b(up|down|left|right)\s+arrow\b/g, '$1');
  const tokens = s.split(/[\s+]+/).filter(Boolean);
  let mods = '';
  const keys: string[] = [];
  for (const tok of tokens) {
    if (tok === 'arrow' || tok === 'key' || tok === 'the') continue;
    if (tok === 'ctrl' || tok === 'control') {
      mods += '^';
      continue;
    }
    if (tok === 'alt') {
      mods += '%';
      continue;
    }
    if (tok === 'shift') {
      mods += '+';
      continue;
    }
    if (/^f([1-9]|1[0-9]|2[0-4])$/.test(tok)) {
      keys.push(`{${tok.toUpperCase()}}`);
      continue;
    }
    const named = KEY_NAMES[tok];
    if (named !== undefined) {
      keys.push(named);
      continue;
    }
    if (/^[a-z0-9]$/.test(tok)) {
      keys.push(tok);
      continue;
    }
    return null;
  }
  if (!keys.length) return null;
  return mods + keys.join('');
}

function countOf(tok?: string): number | null {
  if (!tok) return null;
  const words: Record<string, number> = { one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10 };
  if (words[tok] !== undefined) return words[tok];
  const n = parseInt(tok, 10);
  return Number.isFinite(n) && n > 0 ? Math.min(n, 50) : null;
}

/* ---------------- Phrase groups handled outside the planner ---------------- */

const STOP_PHRASES = new Set([
  'stop',
  'stop it',
  'stop that',
  'stop now',
  'cancel',
  'cancel that',
  'cancel it',
  'abort',
  'abort that',
  'halt',
  'hold on',
  'hold it',
  'never mind',
  'nevermind',
  'quit it',
  'quit that',
  'enough',
  'thats enough',
  'that is enough',
  'stop what youre doing',
  'stop doing that',
  'stop the task',
  'stop the action',
]);

export function isStopPhrase(raw: string): boolean {
  const c = flatOf(raw);
  if (!c) return false;
  return STOP_PHRASES.has(c) || STOP_PHRASES.has(c.replace(/\s+now$/, ''));
}

const QUIT_PHRASES = new Set([
  'quit',
  'quit parachute',
  'exit',
  'exit parachute',
  'close parachute',
  'close the parachute app',
  'shut down parachute',
  'shutdown parachute',
  'goodbye parachute',
  'goodbye',
  'bye parachute',
  'turn off parachute',
  'stop parachute',
  'kill parachute',
]);

export function isQuitPhrase(raw: string): boolean {
  return QUIT_PHRASES.has(flatOf(raw));
}

const PAUSE_LISTEN = new Set([
  'pause listening',
  'stop listening',
  'pause the mic',
  'pause mic',
  'pause microphone',
  'mute the mic',
  'mute mic',
  'mute microphone',
  'mute listening',
  'stop the mic',
  'turn off the mic',
  'turn off listening',
  'stop microphone',
  'mic off',
  'be quiet',
  'hush',
]);

export function isPauseListenPhrase(raw: string): boolean {
  return PAUSE_LISTEN.has(flatOf(raw));
}

const RESUME_LISTEN = new Set([
  'start listening',
  'resume listening',
  'resume',
  'start listening again',
  'keep listening',
  'listen',
  'listen again',
  'listen up',
  'start the mic',
  'start mic',
  'start microphone',
  'turn on the mic',
  'turn on listening',
  'unmute listening',
  'wake up',
]);

export function isResumeListenPhrase(raw: string): boolean {
  return RESUME_LISTEN.has(flatOf(raw));
}

/* ---------------- Single command planner ---------------- */

function planSingle(input: string): Plan | null {
  const pre = stripLead(input);
  if (!pre) return null;
  const c = cmdText(pre);
  if (!c) return null;

  const make = (steps: Step[]): Plan => ({ title: steps[0] ? steps[0].kind : 'plan', steps, confidence: 1 });
  const screen = (action: ScreenAction, query?: string): Plan => make([{ kind: 'screen', action, query }]);
  const key = (keys: string, done: string): Plan =>
    make([{ kind: 'native', cmd: { op: 'keys', keys }, note: 'Pressing keys', done }]);
  const win = (k: string, note: string, done: string): Plan =>
    make([{ kind: 'native', cmd: { op: 'win', key: k }, note, done }]);
  const winstate = (action: 'min' | 'max' | 'rest', note: string, done: string): Plan =>
    make([{ kind: 'native', cmd: { op: 'winstate', action }, note, done }]);
  const media = (action: string, note: string, done: string): Plan =>
    make([{ kind: 'native', cmd: { op: 'media', action }, note, done }]);

  /* ---------- Commands that keep the spoken words (case matters) ---------- */

  // Type text
  {
    const m = pre.match(/^(?:type|write|enter|input)\s+(?:in\s+|into\s+|out\s+)?([\s\S]+)$/i);
    if (m) {
      let text = m[1].trim().replace(/[.!?]+$/, '');
      const quoted = text.match(/^["']([\s\S]*)["']$/);
      if (quoted) text = quoted[1].trim();
      if (text && !/^(?:in|into|out)$/i.test(text)) {
        return make([
          {
            kind: 'native',
            cmd: { op: 'type', text },
            note: 'Typing',
            done: `Typed ${text.length} character${text.length === 1 ? '' : 's'}.`,
          },
        ]);
      }
    }
  }

  // Site searches: "go to youtube and search for zebras", "search for cats on reddit", etc.
  {
    const siteSearchPlan = (site: SiteSpec, queryRaw: string): Plan | null => {
      const q = cleanPhrase(queryRaw);
      const url = q ? siteSearchUrl(site, q) : null;
      if (!q || !url) return null;
      const steps: Step[] = [
        {
          kind: 'native',
          cmd: { op: 'launch', target: url },
          note: `Searching ${site.name}`,
          done: `Searching ${site.name} for "${q}".`,
        },
      ];
      if (site.circleResults) {
        steps.push({ kind: 'screen', action: 'circle', query: q, timeoutMs: 9000, holdMs: 5000 });
      }
      return { title: steps[0].kind, steps, confidence: 1 };
    };

    // "go to youtube and search for zebras", "open github and search for react"
    let m = pre.match(
      /^(?:go\s+to|open|launch)\s+(.+?)\s+and\s+(?:search(?:\s+for)?|look\s+(?:up|for)|find|play)\s+(.+)$/i,
    );
    if (m) {
      const site = findSite(m[1]);
      if (site) {
        const p = siteSearchPlan(site, m[2]);
        if (p) return p;
      }
    }
    // "search youtube for zebras", "look up cats for reddit" (only when the target is a known site)
    m = pre.match(/^(?:search|look\s+(?:up|for)|find)\s+(.+?)\s+for\s+(.+)$/i);
    if (m) {
      const site = findSite(m[1]);
      if (site) {
        const p = siteSearchPlan(site, m[2]);
        if (p) return p;
      }
    }
    // "youtube search for zebras", "github search react"
    m = pre.match(/^(.+?)\s+search(?:\s+for)?\s+(.+)$/i);
    if (m) {
      const site = findSite(m[1]);
      if (site) {
        const p = siteSearchPlan(site, m[2]);
        if (p) return p;
      }
    }
    // "play jazz on youtube", "search for zebras on youtube", "find cats in reddit"
    m = pre.match(/^(?:search(?:\s+for)?|look\s+(?:up|for)|find|play)\s+(.+?)\s+(?:on|in)\s+(.+)$/i);
    if (m) {
      const site = findSite(m[2]);
      if (site) {
        const p = siteSearchPlan(site, m[1]);
        if (p) return p;
      }
    }
  }

  // Web search
  {
    const m = pre.match(
      /^(?:search(?:\s+(?:the\s+)?web)?(?:\s+online)?(?:\s+for)?|google|look\s+up|web\s+search(?:\s+for)?)\s+(.+)$/i,
    );
    if (m) {
      const q = cleanPhrase(m[1]);
      if (q && !/^on\s+youtube\b/i.test(q)) {
        return make([
          {
            kind: 'native',
            cmd: { op: 'launch', target: 'https://www.google.com/search?q=' + encodeURIComponent(q) },
            note: 'Searching the web',
            done: `Searching the web for "${q}".`,
          },
        ]);
      }
    }
  }

  // Wait for a number of seconds (useful in chains and taught skills).
  {
    const m = c.match(/^wait(?:\s+(?:for\s+)?(\d+|one|two|three|four|five|six|seven|eight|nine|ten)(?:\s*(?:seconds?|secs?|s))?)?$/);
    if (m) {
      const n = countOf(m[1]) ?? 1;
      return make([{ kind: 'wait', ms: Math.min(n, 60) * 1000 }]);
    }
  }

  /* ---------- Shortcuts on the normalized phrase ---------- */

  if (
    /^(?:help|what\s+can\s+i\s+say|what\s+can\s+you\s+do|what\s+commands|what\s+are\s+(?:the|your)\s+commands|(?:show|list|give)\s+(?:me\s+)?(?:the\s+|your\s+)?(?:commands|help)|commands|how\s+do\s+i\s+use\s+(?:this|you|parachute)|what\s+should\s+i\s+say)$/.test(
      c,
    )
  ) {
    return make([{ kind: 'say', text: HELP_TEXT }]);
  }

  if (/^(?:what(?:s|\s+is)\s+the\s+time|what\s+time\s+is\s+it|tell\s+me\s+(?:the\s+)?time|time)$/.test(c)) {
    const t = new Date().toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
    return make([{ kind: 'say', text: `It is ${t}.` }]);
  }
  if (
    /^(?:what(?:s|\s+is)\s+(?:the\s+|todays?\s+)?date|what\s+day\s+is\s+it|tell\s+me\s+(?:the\s+)?date|what(?:s|\s+is)\s+today)$/.test(
      c,
    )
  ) {
    const d = new Date().toLocaleDateString([], { weekday: 'long', year: 'numeric', month: 'long', day: 'numeric' });
    return make([{ kind: 'say', text: `Today is ${d}.` }]);
  }

  // Screen: read the text
  if (
    /^(?:read(?:\s+(?:out|aloud))?\s+(?:the\s+|all\s+(?:the\s+)?)?text(?:\s+(?:on|from)\s+(?:my\s+|the\s+)?(?:screen|display))?|read\s+(?:my\s+|the\s+)?screen\s+text|what\s+text\s+is\s+(?:on|showing\s+on)\s+(?:my\s+|the\s+)?(?:screen|display)|(?:list|show\s+me)\s+(?:the\s+)?text\s+on\s+(?:my\s+|the\s+)?(?:screen|display))$/.test(
      c,
    )
  ) {
    return screen('text');
  }

  // Screen: describe ("what's on my screen" with or without the apostrophe)
  if (
    /^(?:what(?:s|\s+is|\s+are)?\s+(?:on|showing(?:\s+on)?|displayed(?:\s+on)?|visible\s+on)\s+(?:my\s+|the\s+)?(?:screen|display|monitor)|what\s+do\s+you\s+see(?:\s+on\s+(?:my\s+|the\s+)?(?:screen|display))?|what\s+can\s+you\s+see(?:\s+on\s+(?:my\s+|the\s+)?(?:screen|display))?|what\s+am\s+i\s+looking\s+at|describe\s+(?:my\s+|the\s+)?(?:screen|display)|look\s+at\s+(?:my\s+|the\s+)?(?:screen|display)|tell\s+me\s+what(?:s|\s+is)\s+on\s+(?:my\s+|the\s+)?(?:screen|display)|read\s+(?:my\s+|the\s+)?screen)$/.test(
      c,
    )
  ) {
    return screen('describe');
  }

  // Screen: mark what is visible
  if (
    /^(?:show\s+(?:me\s+)?what\s+you\s+see|show\s+me\s+(?:everything|all\s+the\s+text|the\s+text\s+on\s+(?:my\s+|the\s+)?screen)|(?:mark|highlight|outline|box)\s+(?:everything|it\s+all|all(?:\s+(?:the\s+)?(?:text|windows))?|what\s+you\s+see|(?:the\s+)?(?:text|windows)(?:\s+and\s+windows)?|text\s+on\s+(?:my\s+|the\s+)?(?:screen|display)|(?:the\s+)?screen))$/.test(
      c,
    )
  ) {
    return screen('mark');
  }

  // Screen: list open windows
  if (
    /^(?:what\s+(?:windows|apps|applications|programs)\s+are\s+(?:open|running)|list\s+(?:the\s+)?(?:open\s+)?(?:windows|apps|applications)|which\s+(?:windows|apps)\s+are\s+open|what(?:s|\s+is)\s+open(?:\s+right\s+now)?|show\s+(?:me\s+)?(?:the\s+)?open\s+windows)$/.test(
      c,
    )
  ) {
    return screen('windows');
  }

  // Pick a point
  if (
    /^(?:pick|choose|select|place|set)\s+(?:a\s+|the\s+)?(?:point|spot|target|location)(?:\s+on\s+(?:my\s+|the\s+)?(?:screen|display))?$/.test(
      c,
    )
  ) {
    return make([{ kind: 'pick' }]);
  }

  // Verify that some text is visible on screen (uses the same OCR confidence gate as clicks).
  {
    const m = c.match(
      /^(?:verify|check)\s+(?:for\s+)?(?:the\s+)?(?:text\s+)?(.+?)(?:\s+(?:on|in)\s+(?:my\s+|the\s+)?(?:screen|display))?$/,
    );
    if (m) {
      const q = targetFrom(m[1]);
      if (q) return screen('verify', q);
    }
  }

  /* ---------- Editing shortcuts ---------- */

  if (/^(?:copy|copy\s+(?:that|this|it|the\s+text|selected\s+text))$/.test(c)) return key('^c', 'Copied.');
  if (/^(?:paste|paste\s+(?:that|this|it))$/.test(c)) return key('^v', 'Pasted.');
  if (/^(?:cut|cut\s+(?:that|this|it))$/.test(c)) return key('^x', 'Cut.');
  if (/^select\s+all$/.test(c)) return key('^a', 'Selected all.');
  if (/^(?:undo|undo\s+that)$/.test(c)) return key('^z', 'Undone.');
  if (/^(?:redo|redo\s+that)$/.test(c)) return key('^y', 'Redone.');
  if (/^save(?:\s+(?:it|this|the\s+file|the\s+document))?$/.test(c)) return key('^s', 'Saved.');
  if (/^save\s+as(?:\s+(?:it|this))?$/.test(c)) return key('^+s', 'Opened Save As.');
  if (/^(?:print|print\s+(?:this|it|the\s+page))$/.test(c)) return key('^p', 'Opened print.');
  if (/^(?:refresh|reload)(?:\s+(?:the\s+)?page)?$/.test(c)) return key('{F5}', 'Refreshed.');
  if (/^go\s+back$/.test(c)) return key('%{LEFT}', 'Went back.');
  if (/^go\s+forward$/.test(c)) return key('%{RIGHT}', 'Went forward.');
  if (/^new\s+tab$/.test(c)) return key('^t', 'Opened a new tab.');
  if (/^close\s+tab$/.test(c)) return key('^w', 'Closed the tab.');
  if (/^next\s+tab$/.test(c)) return key('^{TAB}', 'Switched to the next tab.');
  if (/^(?:previous|last)\s+tab$/.test(c)) return key('^+{TAB}', 'Switched to the previous tab.');
  if (/^(?:switch\s+(?:to\s+the\s+)?next\s+window|next\s+window|switch\s+windows|alt[-\s]?tab|switch\s+back|previous\s+window)$/.test(c)) {
    return key('%{TAB}', 'Switched windows.');
  }

  /* ---------- Window and system controls ---------- */

  if (/^(?:maximize|maximise|full\s?screen|maximize\s+(?:this|it|the)?\s*(?:window|app)?|make\s+(?:this|it|the\s+window)\s+(?:full\s?screen|maximize|bigger))$/.test(c)) {
    return winstate('max', 'Maximizing', 'Maximized the window.');
  }
  if (/^(?:minimize|minimise|minimize\s+(?:this|it|the)?\s*(?:window|app)?|make\s+(?:this|it|the\s+window)\s+smaller)$/.test(c)) {
    return winstate('min', 'Minimizing', 'Minimized the window.');
  }
  if (/^(?:restore|unmaximize|restore\s+(?:this|it|the)?\s*window)$/.test(c)) {
    return winstate('rest', 'Restoring', 'Restored the window.');
  }
  if (/^(?:snap|move|push|tile)\s+(?:(?:this|the|it)\s+)?(?:window\s+)?(?:to\s+the\s+)?left$/.test(c)) {
    return win('left', 'Snapping left', 'Snapped the window to the left.');
  }
  if (/^(?:snap|move|push|tile)\s+(?:(?:this|the|it)\s+)?(?:window\s+)?(?:to\s+the\s+)?right$/.test(c)) {
    return win('right', 'Snapping right', 'Snapped the window to the right.');
  }
  if (/^(?:show\s+(?:me\s+)?(?:the\s+|my\s+)?desktop|minimi[sz]e\s+all(?:\s+windows)?|minimi[sz]e\s+everything|hide\s+all\s+windows)$/.test(c)) {
    return win('d', 'Showing the desktop', 'Showing the desktop.');
  }
  if (/^(?:lock|lock\s+(?:the\s+|my\s+)?(?:computer|pc|screen|windows|workstation))$/.test(c)) {
    return make([{ kind: 'native', cmd: { op: 'lock' }, note: 'Locking the computer', done: 'Locked the computer.' }]);
  }

  /* ---------- Volume and media ---------- */

  {
    const m = c.match(
      /^(?:turn\s+(?:the\s+)?volume\s+(up|down)|volume\s+(up|down)|(?:increase|decrease|raise|lower|turn\s+up|turn\s+down)\s+(?:the\s+)?volume)$/,
    );
    if (m) {
      const dir = m[1] || m[2] || (/increase|raise|turn\s+up/.test(c) ? 'up' : 'down');
      return make([
        {
          kind: 'native',
          cmd: { op: 'volume', direction: dir },
          note: dir === 'up' ? 'Turning the volume up' : 'Turning the volume down',
          done: dir === 'up' ? 'Volume up.' : 'Volume down.',
        },
      ]);
    }
  }
  if (
    /^(?:mute|unmute|toggle\s+mute|mute\s+(?:the\s+)?(?:sound|audio|volume)|turn\s+(?:the\s+)?(?:sound|audio)\s+off)$/.test(c)
  ) {
    return make([
      { kind: 'native', cmd: { op: 'volume', direction: 'mute' }, note: 'Toggling mute', done: 'Toggled mute.' },
    ]);
  }
  if (
    /^(?:play|pause|resume|play\s+or\s+pause|pause\s+or\s+play)(?:\s+(?:some\s+|the\s+|my\s+)?(?:music|song|video|media|audio|playback|track))?$/.test(
      c,
    )
  ) {
    return media('playpause', 'Play or pause', 'Play or pause.');
  }
  if (/^(?:next\s+(?:track|song)|skip(?:\s+(?:this\s+)?(?:track|song))?)$/.test(c)) {
    return media('next', 'Next track', 'Next track.');
  }
  if (/^(?:(?:previous|last|prev)\s+(?:track|song)|go\s+back\s+a\s+(?:track|song))$/.test(c)) {
    return media('prev', 'Previous track', 'Previous track.');
  }

  /* ---------- Open apps, folders, sites ---------- */

  {
    const launchPlan = (target: string, label: string): Plan =>
      make([{ kind: 'native', cmd: { op: 'launch', target }, note: `Opening ${label}`, done: `Opening ${label}.` }]);
    const sitePlan = (site: SiteSpec): Plan => launchPlan(site.id, site.name);

    const m = c.match(/^(?:open|launch|start|run)\s+(?:up\s+)?(.+)$/);
    if (m) {
      let t = m[1].trim();
      t = t.replace(/^(?:the|a|an|my)\s+/i, '');
      t = t.replace(/^(?:website|site|page|url)\s+/i, '');
      t = t.replace(/\s+(?:app|application|program|window|folder)$/i, '');
      if (!t || /^(?:it|that|this|them)$/.test(t)) return null;
      const site = findSite(t);
      if (site) return sitePlan(site);
      if (/^https?:\/\//.test(t) || /^[a-z0-9-]+(\.[a-z0-9-]+)+(?:\/\S*)?$/.test(t) || /^www\./.test(t)) {
        if (!/^https?:\/\//.test(t)) t = 'https://' + t;
        const label = t.replace(/^https?:\/\//, '');
        return launchPlan(t, label);
      }
      if (isSafeLaunchTarget(t)) return launchPlan(t, t);
      // Never turn a local path, executable, or shell command into a screen/launch fallback.
      if (isPathLikeTarget(t)) return null;
      // A name that is not a built-in app or site may be a label on the current page,
      // for example "open projects" on GitHub. Try the screen first, then launch.
      return make([{ kind: 'smartClick', query: t, fallbackLaunch: t, fallbackLabel: t }]);
    }

    // Go to a website, on-screen label, or open app.
    const go = c.match(/^go\s+to\s+(.+)$/);
    if (go) {
      if (/^(?:the\s+)?next\s+window$/.test(go[1])) return key('%{TAB}', 'Switched windows.');
      const t = go[1]
        .trim()
        .replace(/^(?:the|a|an|my)\s+/i, '')
        .replace(/\s+(?:app|application|program|window|page|link|tab|button)$/i, '')
        .trim();
      if (!t || /^(?:it|that|this|there)$/.test(t)) return null;
      const site = findSite(t);
      if (site) return sitePlan(site);
      if (/^[a-z0-9-]+(\.[a-z0-9-]+)+(?:\/\S*)?$/.test(t)) return launchPlan('https://' + t, t);
      if (t === 'file explorer' || t === 'files') {
        return make([{ kind: 'native', cmd: { op: 'focus', target: 'explorer' }, note: 'Switching to explorer', done: 'Switched to explorer.' }]);
      }
      if (isSafeLaunchTarget(t)) {
        return make([{ kind: 'native', cmd: { op: 'focus', target: t }, note: `Switching to ${t}`, done: `Switched to ${t}.` }]);
      }
      if (isPathLikeTarget(t)) return null;
      // On-screen labels such as "go to Projects" on GitHub.
      return make([{ kind: 'smartClick', query: t }]);
    }
  }

  // Switch to / focus an open window (or visit a website)
  {
    const m = c.match(/^(?:switch(?:\s+over)?\s+to|focus(?:\s+on)?|bring\s+up|activate|jump\s+to)\s+(.+)$/);
    if (m) {
      if (/^(?:the\s+)?next\s+window$/.test(m[1])) return key('%{TAB}', 'Switched windows.');
      let t = m[1]
        .trim()
        .replace(/^(?:the|a|an|my)\s+/i, '')
        .replace(/\s+(?:app|application|program|window)$/i, '');
      if (!t || /^(?:it|that|this|there)$/.test(t)) return null;
      if (t === 'file explorer' || t === 'files') t = 'explorer';
      if (/^[a-z0-9-]+(\.[a-z0-9-]+)+(?:\/\S*)?$/.test(t)) {
        return make([
          { kind: 'native', cmd: { op: 'launch', target: 'https://' + t }, note: `Opening ${t}`, done: `Opening ${t}.` },
        ]);
      }
      return make([
        { kind: 'native', cmd: { op: 'focus', target: t }, note: `Switching to ${t}`, done: `Switched to ${t}.` },
      ]);
    }
  }

  /* ---------- Close windows ---------- */

  if (
    /^(?:close|shut)\s+(?:this\s+|the\s+|my\s+)?(?:window|app|application|program)$/.test(c) ||
    /^(?:close|shut)\s+(?:it|that|this)$/.test(c)
  ) {
    return key('%{F4}', 'Closed the window.');
  }
  {
    const m = c.match(/^(?:close|shut|exit|quit)\s+(?:the\s+|my\s+)?(.+?)(?:\s+(?:app|application|program|window))?$/);
    if (m) {
      const t = m[1].trim();
      if (t && !/^(?:parachute|tab|all|everything|windows)$/.test(t)) {
        return make([
          { kind: 'native', cmd: { op: 'closeapp', target: t }, note: `Closing ${t}`, done: `Closed ${t}.` },
        ]);
      }
    }
  }

  /* ---------- Screenshot, clipboard, mouse ---------- */

  if (
    /^(?:take\s+)?(?:a\s+)?screen\s?shot(?:\s+of\s+(?:my\s+|the\s+)?screen)?$|^(?:take\s+a\s+)?capture\s+(?:the\s+)?screen$|^take\s+a\s+capture$/.test(
      c,
    )
  ) {
    return make([{ kind: 'native', cmd: { op: 'screenshot' }, note: 'Taking a screenshot', done: 'Screenshot saved.' }]);
  }
  if (
    /^(?:what(?:s|\s+is)\s+(?:on|in)\s+my\s+clipboard|read\s+(?:my\s+|the\s+)?clipboard|what\s+did\s+i\s+copy|clipboard)$/.test(c)
  ) {
    return make([{ kind: 'native', cmd: { op: 'clipread' }, note: 'Reading the clipboard', done: '' }]);
  }
  {
    const m = c.match(
      /^(?:move|put|bring)\s+(?:(?:the\s+)?(?:mouse|mouse\s+cursor|cursor|pointer)\s+)?(?:to\s+)?(?:at\s+)?(-?\d+)[,\s]+(-?\d+)$/,
    );
    if (m) {
      const x = Number(m[1]);
      const y = Number(m[2]);
      return make([
        {
          kind: 'native',
          cmd: { op: 'move', x, y },
          note: `Moving the mouse to ${x}, ${y}`,
          done: `Moved the mouse to ${x}, ${y}.`,
        },
      ]);
    }
  }
  if (/^(?:click|tap)$/.test(c)) {
    return make([{ kind: 'native', cmd: { op: 'click' }, note: 'Clicking', done: 'Clicked.' }]);
  }
  if (/^(?:double[-\s]?click|click\s+twice)$/.test(c)) {
    return make([{ kind: 'native', cmd: { op: 'click', double: true }, note: 'Double-clicking', done: 'Double-clicked.' }]);
  }
  if (/^(?:right[-\s]?click|secondary\s+click)$/.test(c)) {
    return make([
      { kind: 'native', cmd: { op: 'click', button: 'right' }, note: 'Right-clicking', done: 'Right-clicked.' },
    ]);
  }

  /* ---------- Scrolling ---------- */

  if (/^scroll\s+(?:up|down)\s+(?:a\s+|one\s+|1\s+)?(?:page|screen(?:ful)?)$/.test(c)) {
    return c.includes('down') ? key('{PGDN}', 'Page down.') : key('{PGUP}', 'Page up.');
  }
  if (/^(?:page\s+up|pgup)$/.test(c)) return key('{PGUP}', 'Page up.');
  if (/^(?:page\s+down|pgdn)$/.test(c)) return key('{PGDN}', 'Page down.');
  if (/^scroll\s+to\s+(?:the\s+)?top(?:\s+of\s+(?:the\s+)?page)?$/.test(c)) return key('^{HOME}', 'Scrolled to the top.');
  if (/^scroll\s+to\s+(?:the\s+)?bottom(?:\s+of\s+(?:the\s+)?page)?$/.test(c)) {
    return key('^{END}', 'Scrolled to the bottom.');
  }
  {
    const m = c.match(
      /^scroll\s+(up|down|left|right)(?:\s+(\d+|one|two|three|four|five|six|seven|eight|nine|ten))?(?:\s+(?:times|notches|clicks|lines|steps))?$/,
    );
    if (m) {
      const dir = m[1];
      const n = countOf(m[2]) ?? 3;
      if (dir === 'left' || dir === 'right') {
        return make([
          {
            kind: 'native',
            cmd: { op: 'scroll', delta: dir === 'right' ? 120 : -120, amount: n, horizontal: true },
            note: `Scrolling ${dir}`,
            done: `Scrolled ${dir} ${n}.`,
          },
        ]);
      }
      return make([
        {
          kind: 'native',
          cmd: { op: 'scroll', delta: dir === 'up' ? 120 : -120, amount: n },
          note: `Scrolling ${dir}`,
          done: `Scrolled ${dir} ${n}.`,
        },
      ]);
    }
  }

  /* ---------- Find text on screen ---------- */

  {
    const m = c.match(/^(?:find|locate|point\s+(?:me\s+)?(?:to|at)|show\s+me\s+where(?:\s+is)?|where\s+is|where\s+are)\s+(.+)$/);
    if (m) {
      const raw = m[1]
        .trim()
        .replace(/\s+(?:on|in)\s+(?:my\s+|the\s+)?(?:screen|display)$/, '')
        .replace(/\s+(?:is|are)$/, '')
        .trim();
      if (!raw) return null;
      const target = targetFrom(raw);
      if (!target) return null;
      return screen('locate', target);
    }
  }

  /* ---------- Click text (or the last target / picked point) ---------- */

  const clickLast = (button: 'left' | 'right', double: boolean): Plan => make([{ kind: 'clickLast', button, double }]);
  const resolveClick = (target: string, button: 'left' | 'right', double: boolean): Plan | null => {
    const tRaw = target.trim();
    if (PRONOUN_TARGETS.test(tRaw)) return clickLast(button, double);
    const t = targetFrom(tRaw);
    if (!t) return null;
    const site = findSite(t);
    if (site) {
      // "click on wiki" clicks a Wiki link on screen; if none is visible, it opens Wikipedia.
      return make([{ kind: 'smartClick', query: t, button, double, fallbackLaunch: site.id, fallbackLabel: site.name }]);
    }
    return screen(double ? 'doubleclick' : button === 'right' ? 'rightclick' : 'click', t);
  };

  {
    const m = c.match(/^(?:double[-\s]?click|click\s+twice(?:\s+on)?)\s+(?:on\s+)?(.+)$/);
    if (m) return resolveClick(m[1], 'left', true);
  }
  {
    const m = c.match(/^(?:right[-\s]?click|secondary\s+click)\s+(?:on\s+)?(.+)$/);
    if (m) return resolveClick(m[1], 'right', false);
  }
  {
    const m = c.match(/^left[-\s]?click\s+(?:on\s+)?(.+)$/);
    if (m) return resolveClick(m[1], 'left', false);
  }
  {
    const m = c.match(/^(?:click|tap)\s+(?:at\s+)?(-?\d+)[,\s]+(-?\d+)$/);
    if (m) {
      const x = Number(m[1]);
      const y = Number(m[2]);
      return make([
        {
          kind: 'native',
          cmd: { op: 'click', x, y },
          note: `Clicking at ${x}, ${y}`,
          done: `Clicked at ${x}, ${y}.`,
        },
      ]);
    }
  }
  {
    const m = c.match(/^(?:click|tap)\s+(?:on\s+)?(.+)$/);
    if (m) return resolveClick(m[1], 'left', false);
  }

  /* ---------- Press keys or press a button by its text ---------- */

  {
    const m = c.match(/^(?:press|hit|push)\s+(?:the\s+)?(.+)$/);
    if (m) {
      const target = m[1].trim();
      if (/\b(?:button|link|tab|icon|menu|option|item|checkbox|field|textbox|text\s+box|label)\b/.test(target)) {
        const q = targetFrom(target);
        return q ? screen('click', q) : null;
      }
      const stripped = target.replace(/\s+(?:keys?|button)$/i, '').trim();
      const keys = parseKeys(stripped);
      if (keys) {
        return make([
          { kind: 'native', cmd: { op: 'keys', keys }, note: `Pressing ${stripped}`, done: `Pressed ${stripped}.` },
        ]);
      }
      const q = targetFrom(target);
      return q ? resolveClick(q, 'left', false) : null;
    }
  }

  return null;
}

/* ---------------- Chained commands ---------------- */

function splitChain(pre: string): string[] {
  return pre
    .split(/\s+(?:and\s+)?then\s+/i)
    .map((s) => s.trim())
    .filter(Boolean);
}

export interface PlanResult {
  plan: Plan | null;
  confidence: number;
  reason: string;
}

const BARE_LABEL_STOP = new Set([
  'a', 'an', 'the', 'me', 'my', 'your', 'i', 'you', 'we', 'they', 'he', 'she', 'it', 'this',
  'that', 'these', 'those', 'is', 'are', 'was', 'were', 'be', 'am', 'can', 'could', 'should',
  'would', 'will', 'do', 'does', 'did', 'please', 'thanks', 'thank', 'make', 'give', 'tell',
  'let', 'what', 'how', 'why', 'when', 'where', 'who', 'which', 'to', 'for', 'on', 'in', 'of',
  'at', 'from', 'with', 'and', 'or', 'but', 'not', 'yes', 'no', 'ok', 'okay', 'search', 'click',
  'open', 'go', 'type', 'write', 'press', 'play', 'scroll', 'find', 'close', 'show', 'read',
  'pause', 'resume', 'quit', 'stop', 'teach', 'help', 'wait', 'take', 'turn', 'switch', 'start',
]);

const ALLOWED_BARE_LABELS = new Set(['sign in', 'log in', 'sign up', 'log out', 'sign out', 'my account']);

// A short spoken label such as "projects" or "pull requests" can name a control on the current page.
function bareScreenLabel(raw: string): string | null {
  const original = tidy(raw);
  if (!original || /\?$/.test(original)) return null;
  if (isChatterPhrase(original)) return null;
  const c = cmdText(original);
  if (!c) return null;
  const words = c.split(' ').filter(Boolean);
  if (!words.length || words.length > 4) return null;
  if (ALLOWED_BARE_LABELS.has(c)) return targetFrom(original);
  if (words.some((w) => BARE_LABEL_STOP.has(w))) return null;
  if (words.some((w) => w.length < 2)) return null;
  return targetFrom(original);
}

function sharesSkillWords(raw: string, phrase: string): boolean {
  const a = normCmdWords(raw);
  const b = normCmdWords(phrase);
  for (const t of a) {
    if (t.length < 3) continue;
    if (b.some((u) => u === t || tokenWordsSimilar(t, u) >= 0.85)) return true;
  }
  return false;
}

function normCmdWords(s: string): string[] {
  return cmdText(s)
    .split(' ')
    .map((w) => w.trim())
    .filter((w) => w && !BARE_LABEL_STOP.has(w));
}

function tokenWordsSimilar(a: string, b: string): number {
  return tokenConfidence(normText(a), normText(b));
}

/* Planner entry point with an internal confidence score used before a task starts. */
export function planCommand(raw: string, ctx?: PlanContext): PlanResult {
  const pre = stripLead(raw);
  if (!pre) return { plan: null, confidence: 0, reason: 'empty command' };

  const sm = matchSkill(pre, ctx?.skills);
  const fromSkill = (m: NonNullable<typeof sm>): PlanResult => {
    const steps = skillToSteps(m.skill);
    const plan: Plan = {
      title: 'skill',
      steps,
      confidence: m.confidence,
      skillId: m.skill.id,
      skillName: m.skill.name,
    };
    return { plan, confidence: m.confidence, reason: `skill "${m.skill.name}" matched "${m.phrase}"` };
  };

  // An exact taught phrase wins. Partial or fuzzy skill matches never take over a
  // built-in command: "save" stays Ctrl+S even if a skill is called "save my invoice".
  if (sm && sm.confidence >= SKILL_CONFIDENCE && sm.confidence >= 0.999) return fromSkill(sm);

  const parts = splitChain(pre);
  if (parts.length > 1) {
    const steps: Step[] = [];
    let ok = true;
    for (const part of parts) {
      const p = planSingle(part);
      if (!p) {
        ok = false;
        break;
      }
      if (steps.length) {
        const prev = steps[steps.length - 1];
        // A quick screen locate already holds its highlight; keep only a short gap before the click.
        const gap =
          prev.kind === 'native' && prev.cmd.op === 'launch'
            ? 450
            : prev.kind === 'screen' && prev.action === 'locate'
              ? 140
              : 260;
        steps.push({ kind: 'wait', ms: gap });
      }
      steps.push(...p.steps);
    }
    if (ok && steps.length) {
      while (steps.length && steps[steps.length - 1].kind === 'wait') steps.pop();
      // "find Save then click it": do not hold the circle on screen for two seconds mid-chain.
      for (let i = 0; i < steps.length - 2; i++) {
        const a = steps[i];
        const b = steps[i + 1];
        const c = steps[i + 2];
        if (a.kind === 'screen' && a.action === 'locate' && b.kind === 'wait' && c.kind === 'clickLast') {
          steps[i] = { ...a, quick: true };
        }
      }
      return { plan: { title: steps[0].kind, steps, confidence: 1 }, confidence: 1, reason: 'built-in chained command' };
    }
  }

  const single = planSingle(pre);
  if (single) return { plan: single, confidence: 1, reason: 'built-in command' };

  if (sm && sm.confidence >= SKILL_CONFIDENCE) return fromSkill(sm);

  // If this is clearly an attempt at an existing skill phrase (for example "report"
  // for "print weekly report"), keep the skill confidence failure so teach mode can help.
  const skillLike = !!sm && sharesSkillWords(pre, sm.phrase);
  if (!skillLike) {
    const label = bareScreenLabel(pre);
    if (label) {
      const plan: Plan = {
        title: 'smartClick',
        steps: [{ kind: 'smartClick', query: label }],
        confidence: 0.8,
      };
      return { plan, confidence: 0.8, reason: `screen label "${label}"` };
    }
  }

  const nearest = sm ? Math.min(sm.confidence, SKILL_CONFIDENCE - 0.01) : 0;
  return {
    plan: null,
    confidence: nearest,
    reason: sm ? `closest skill match "${sm.skill.name}" was below confidence threshold` : 'no command pattern matched',
  };
}

export function buildPlan(raw: string, ctx?: PlanContext): Plan | null {
  return planCommand(raw, ctx).plan;
}

/* ---------------- Step labels for the popup ---------------- */

function isPathLikeTarget(t: string): boolean {
  return /[\\/%]/.test(t) || /^[a-z]:/i.test(t) || /\.(?:exe|bat|cmd|com|ps1|msi|scr|vbs|js|jar|lnk)$/i.test(t);
}

export function stepLabel(step: Step): string {
  switch (step.kind) {
    case 'say':
      return 'Replying';
    case 'wait':
      return 'Waiting';
    case 'pick':
      return 'Pick a point on your screen';
    case 'smartClick':
      return step.double
        ? `Double-clicking "${step.query}"`
        : step.button === 'right'
          ? `Right-clicking "${step.query}"`
          : `Clicking "${step.query}"`;
    case 'clickLast':
      return step.double
        ? 'Double-clicking the last target'
        : step.button === 'right'
          ? 'Right-clicking the last target'
          : 'Clicking the last target';
    case 'native':
      return step.note ?? 'Windows action';
    case 'screen': {
      const q = step.query ? `"${step.query}"` : '';
      switch (step.action) {
        case 'describe':
          return 'Reading your screen';
        case 'text':
          return 'Reading the text on screen';
        case 'mark':
          return 'Marking text and windows';
        case 'windows':
          return 'Checking open windows';
        case 'locate':
          return `Finding ${q}`;
        case 'verify':
          return `Verifying ${q}`;
        case 'click':
          return `Clicking ${q}`;
        case 'doubleclick':
          return `Double-clicking ${q}`;
        case 'rightclick':
          return `Right-clicking ${q}`;
        case 'circle':
          return `Looking for ${q} in the results`;
        default:
          return 'Reading your screen';
      }
    }
    default:
      return 'Working';
  }
}
