import { appMeta } from './store';
import type { AppId, DesktopState } from './types';
import type { Mode } from './ui';

/* ------------------------------------------------------------------ */
/* Step types                                                          */
/* ------------------------------------------------------------------ */

export type Step =
  | { kind: 'say'; text: string }
  | { kind: 'click'; target: string; note?: string }
  | { kind: 'type'; target: string; text: string; clear?: boolean; note?: string }
  | { kind: 'open'; app: AppId; note?: string }
  | {
      kind: 'annotate';
      shape: 'circle' | 'box' | 'arrow' | 'label';
      target: string;
      text?: string;
      ms?: number;
      tone?: 'accent' | 'warn' | 'ok';
    }
  | { kind: 'overlay'; text: string; ms?: number; card?: boolean }
  | { kind: 'teach'; target: string; text: string; after?: string }
  | { kind: 'review'; title: string; detail: string; confirmLabel: string; then: Step[] }
  | { kind: 'patch'; label: string; fn: (s: DesktopState) => DesktopState }
  | { kind: 'skin'; target: 'bg' | 'fg'; color: string }
  | { kind: 'wait'; ms: number }
  | { kind: 'native'; cmd: Record<string, unknown>; note?: string }
  | { kind: 'pick' }
  | { kind: 'clickPicked' }
  | { kind: 'liveAnno'; draw: import('./native').OverlayItem[]; ms: number }
  | { kind: 'liveClear' }
  | { kind: 'screen'; action: 'describe' | 'text' | 'mark' | 'click' | 'locate'; query?: string; note?: string };

export interface Plan {
  title: string;
  steps: Step[];
}

export interface PlanCtx {
  mode: Mode;
  hasPick: boolean;
}

export function stepLabel(step: Step): string {
  switch (step.kind) {
    case 'say':
      return 'Reply';
    case 'click':
      return step.note ?? `Click ${step.target}`;
    case 'type':
      return step.note ?? `Type into ${step.target.split('.').slice(-1)[0]}`;
    case 'open':
      return step.note ?? `Open ${step.app}`;
    case 'annotate':
      return step.text ? `Draw: ${step.text}` : 'Draw on screen';
    case 'overlay':
      return step.card ? 'Show card' : 'Write on screen';
    case 'teach':
      return 'Wait for your click';
    case 'review':
      return `Ask: ${step.title}`;
    case 'patch':
      return step.label;
    case 'skin':
      return step.target === 'bg' ? 'Set overlay background color' : 'Set overlay text color';
    case 'wait':
      return 'Wait';
    case 'native':
      return step.note ?? String(step.cmd.op ?? 'Action');
    case 'pick':
      return 'Pick a point on screen';
    case 'clickPicked':
      return 'Click the picked point';
    case 'liveAnno':
      return 'Draw on your desktop';
    case 'liveClear':
      return 'Clear overlay';
    case 'screen':
      return (
        step.note ??
        (step.action === 'click' || step.action === 'locate'
          ? `Find "${step.query ?? ''}" on screen`
          : step.action === 'text'
            ? 'Read text on screen'
            : step.action === 'mark'
              ? 'Mark what I see'
              : 'Read your screen')
      );
  }
}

/* ------------------------------------------------------------------ */
/* Small helpers                                                       */
/* ------------------------------------------------------------------ */

const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
const clean = (s: string) => s.trim().replace(/^["'\u201c\u201d](.*)["'\u201c\u201d]$/, '$1').trim();
const oneLine = (s: string) => s.replace(/\s+/g, ' ').trim();

function titleFrom(s: string): string {
  const words = oneLine(s).split(' ').slice(0, 5).join(' ').replace(/[.!?,;:]+$/, '');
  return cap(words) || 'Note';
}

const APP_WORDS: [RegExp, AppId][] = [
  [/\bnotes?\b/, 'notes'],
  [/\bfiles?\b|\bfinder\b|\bfile manager\b|\bexplorer\b/, 'files'],
  [/\bmail\b|\bemail\b|\binbox\b/, 'mail'],
  [/\bphotos?\b|\bimages?\b|\bpictures?\b/, 'photos'],
  [/\bbrowser\b|\bchrome\b|\bedge\b|\bweb\b|\binternet\b/, 'browser'],
  [/\bmessages?\b|\btexts?\b|\bchats?\b/, 'messages'],
  [/\bsettings?\b|\bpreferences?\b/, 'settings'],
];

function appOf(s: string): AppId | null {
  const low = s.toLowerCase();
  for (const [re, app] of APP_WORDS) if (re.test(low)) return app;
  return null;
}

const openIt = (app: AppId): Step[] => [
  { kind: 'click', target: `dock.${app}`, note: `Open ${appMeta[app].name}` },
  { kind: 'annotate', shape: 'box', target: `win.${app}`, ms: 1100 },
];

const DOCK_APPS: AppId[] = ['files', 'notes', 'mail', 'photos', 'browser', 'messages', 'settings'];

/* ------------------------------------------------------------------ */
/* Catalog data (mirrors the virtual Browser app)                      */
/* ------------------------------------------------------------------ */

const PRODUCTS = [
  { id: 'p1', name: 'Alpine canopy rig', price: 249 },
  { id: 'p2', name: 'Digital altimeter', price: 119 },
  { id: 'p3', name: 'Wind meter', price: 64 },
  { id: 'p4', name: 'Jump logbook', price: 29 },
  { id: 'p5', name: 'Open-face helmet', price: 189 },
  { id: 'p6', name: 'Gear bag', price: 79 },
];

const RECIPES: Record<string, { name: string; lines: string[] }> = {
  pancakes: {
    name: 'Fluffy pancakes',
    lines: ['1. Whisk 1 cup flour, 2 tbsp sugar, 2 tsp baking powder, 1 pinch of salt.', '2. Add 1 cup milk, 1 egg and 2 tbsp melted butter. Mix until just combined.', '3. Cook 2–3 minutes per side on medium heat. Serve warm.'],
  },
  pasta: {
    name: 'Lemon pasta',
    lines: ['1. Boil 200 g pasta in salted water. Keep 1 cup of the water.', '2. Warm 2 tbsp olive oil with 2 cloves of garlic and the zest of 1 lemon.', '3. Toss the pasta with the oil, 1/2 cup parmesan and a splash of pasta water.'],
  },
  omelette: {
    name: 'Cheese omelette',
    lines: ['1. Beat 3 eggs with a pinch of salt and pepper.', '2. Melt 1 tbsp butter in a non-stick pan over medium heat.', '3. Add the eggs, pull the edges inward, add cheese, fold in half and serve.'],
  },
};

const COLORS: Record<string, string> = {
  blue: '#2f6bff', navy: '#10192e', black: '#111111', white: '#f8fafc', red: '#e5484d',
  green: '#15955f', amber: '#ffb020', yellow: '#ffd43b', purple: '#7a4bff', violet: '#7a4bff',
  pink: '#ff6fa5', orange: '#ff8a3d', gray: '#5b6475', grey: '#5b6475', dark: '#10192e', teal: '#0e9aa7',
};

const ACCENTS: Record<string, string> = { blue: 'blue', violet: 'violet', purple: 'violet', green: 'green', rose: 'rose', pink: 'rose' };

/* ------------------------------------------------------------------ */
/* Screen description                                                  */
/* ------------------------------------------------------------------ */

function describeScreen(s: DesktopState): string {
  const open = s.windows.filter((w) => !w.min).map((w) => appMeta[w.app].name);
  const lines: string[] = [];
  lines.push(open.length ? `Open windows: ${open.join(', ')}.` : 'No windows are open on the desktop.');
  const activeNote = s.notes.items.find((n) => n.id === s.notes.active);
  lines.push(`Notes: ${s.notes.items.length} total${activeNote ? `, open note "${activeNote.title}"` : ''}.`);
  const unread = s.mail.messages.filter((m) => m.box === 'inbox' && !m.read).length;
  lines.push(`Mail: ${unread} unread message${unread === 1 ? '' : 's'} in the inbox.`);
  const photo = s.photos.items.find((p) => p.id === s.photos.selected);
  if (photo) lines.push(`Photos: "${photo.title}" is selected (${photo.filter === 'none' ? 'no filter' : photo.filter + ' filter'}).`);
  const page =
    s.browser.page === 'home' ? 'home page' : s.browser.page === 'game' ? '2048 game' : s.browser.page === 'shop' ? 'gear shop' : s.browser.page === 'search' ? `search results for "${s.browser.query}"` : 'an article';
  lines.push(`Browser: ${page}.`);
  if (s.browser.cart.length) {
    const total = s.browser.cart.reduce((n, c) => n + c.price * c.qty, 0);
    lines.push(`Cart: ${s.browser.cart.reduce((n, c) => n + c.qty, 0)} item(s), total $${total}.`);
  }
  lines.push(`Wallpaper: ${s.settings.wallpaper}. Dark mode: ${s.settings.dark ? 'on' : 'off'}. Speed tier: ${s.settings.tier}.`);
  return lines.join('\n');
}

const STUDIO_HELP =
  'I can run this desktop for you. Try:\n' +
  '• "play 2048" — then say up, down, left or right\n' +
  '• "send an email to Ada about lunch on Friday"\n' +
  '• "write a note about today"\n' +
  '• "message Sam saying I am on my way"\n' +
  '• "teach me layer masks"\n' +
  '• "delete old screenshots" or "empty the trash"\n' +
  '• "search for skydiving weather and open the first result"\n' +
  '• "add a helmet to cart" or "checkout"\n' +
  '• "turn on dark mode", "change the wallpaper to ocean"\n' +
  '• "show a recipe card"\n' +
  'Move your mouse on the desktop to take over. Press Escape twice to end a session.';

const LIVE_HELP =
  'In Live mode I act on your real Windows desktop:\n' +
  '• "what\'s on my screen?" — reads your screen in about half a second\n' +
  '• "read the text on my screen" or "show what you see"\n' +
  '• "click <text>" or "find <text>" (for example "click Save")\n' +
  '• "open notepad" or "open calculator"\n' +
  '• "type Hello from Parachute"\n' +
  '• "press ctrl s" or "press enter"\n' +
  '• "pick a point" then "click there"\n' +
  '• "click at 600 400"\n' +
  '• "scroll down 4"\n' +
  '• "screenshot" (saves to Pictures\\Parachute)\n' +
  '• "show the desktop"\n' +
  'Screen reading uses Windows OCR on this computer. Switch to Studio to try the full demo.';

/* ------------------------------------------------------------------ */
/* Teach mode                                                          */
/* ------------------------------------------------------------------ */

function teachPlan(raw: string, s: DesktopState): Plan | null {
  const m = raw.match(/^(?:teach me|show me how to|show me to|how do i|how can i|where do i|where can i|help me)\s*(?:to\s+)?(.+)$/i);
  if (!m) return null;
  const topic = oneLine(m[1].toLowerCase()).replace(/[?.!]+$/, '');
  const T = 'teach';

  if (/mask|layer|photos?|photo edit|filter/.test(topic)) {
    return {
      title: T,
      steps: [
        ...openIt('photos'),
        { kind: 'annotate', shape: 'circle', target: 'photos.item.p1', text: 'Step 1: pick a photo', ms: 2200 },
        { kind: 'click', target: 'photos.item.p1', note: 'Select a photo' },
        { kind: 'annotate', shape: 'circle', target: 'photos.tool.mask', text: 'Click here: Layer mask', ms: 0 },
        { kind: 'teach', target: 'photos.tool.mask', text: 'Your turn: click the circled Layer mask button.', after: 'That is the mask panel. Pick the brush size, paint the area to hide, then press Done. Non-destructive edits keep the original safe.' },
      ],
    };
  }
  if (/dark|theme|wallpaper|appearance/.test(topic)) {
    return {
      title: T,
      steps: [
        ...openIt('settings'),
        { kind: 'annotate', shape: 'circle', target: 'settings.dark', text: 'Click here: dark appearance', ms: 0 },
        { kind: 'teach', target: 'settings.dark', text: 'Your turn: click the circled dark mode switch.', after: 'Good. The same section holds wallpaper and accent colors. Press Escape twice to end the session when you are done.' },
      ],
    };
  }
  if (/2048|game|play/.test(topic)) {
    return {
      title: T,
      steps: [
        ...openIt('browser'),
        { kind: 'click', target: 'browser.back' },
        { kind: 'click', target: 'browser.tile.game', note: 'Open 2048' },
        { kind: 'annotate', shape: 'box', target: 'browser.game.board', text: 'Merge equal tiles to reach 2048', ms: 2600 },
        { kind: 'annotate', shape: 'circle', target: 'browser.game.left', text: 'Arrow keys move every tile', ms: 0 },
        { kind: 'teach', target: 'browser.game.left', text: 'Your turn: press the circled Left arrow.', after: 'Now try the other arrows. Equal tiles merge into one. You can also just say up, down, left or right.' },
      ],
    };
  }
  const app = appOf(topic);
  if (app) {
    const map: Record<AppId, { target: string; label: string; after: string }> = {
      files: { target: 'files.newfolder', label: 'New folder', after: 'Use the left rail to switch to Trash. The Search box filters by name.' },
      notes: { target: 'notes.new', label: 'New note', after: 'Notes save as you type. Pick a note on the left to switch.' },
      mail: { target: 'mail.compose', label: 'Compose', after: 'Fill in To, Subject and the message, then press Send.' },
      photos: { target: 'photos.filter.mono', label: 'Mono filter', after: 'Filters are non-destructive. Star keeps your favorites.' },
      browser: { target: 'browser.address', label: 'Address bar', after: 'Type a topic or a site name and press Go.' },
      messages: { target: 'msg.input', label: 'Message box', after: 'Type a message and press Enter to send.' },
      settings: { target: 'settings.dark', label: 'Dark mode', after: 'Wallpaper, accent color, mouse speed and speed tier live here.' },
    };
    const info = map[app];
    return {
      title: T,
      steps: [
        ...openIt(app),
        { kind: 'annotate', shape: 'circle', target: info.target, text: `Click here: ${info.label}`, ms: 0 },
        { kind: 'teach', target: info.target, text: `Your turn: click the circled ${info.label}.`, after: info.after },
      ],
    };
  }
  return {
    title: T,
    steps: [{ kind: 'say', text: 'I can teach you things like layer masks in Photos, dark mode in Settings, 2048 in the Browser, or any app on this desktop. Try "teach me layer masks".' }],
  };
}

/* ------------------------------------------------------------------ */
/* Live mode (real Windows desktop)                                    */
/* ------------------------------------------------------------------ */

function toSendKeys(input: string): string {
  const toks = input.toLowerCase().replace(/\+/g, ' ').split(/\s+/).filter(Boolean);
  const mods: string[] = [];
  let key = '';
  const named: Record<string, string> = {
    enter: '{ENTER}', return: '{ENTER}', tab: '{TAB}', esc: '{ESC}', escape: '{ESC}', space: ' ',
    backspace: '{BACKSPACE}', del: '{DELETE}', delete: '{DELETE}', up: '{UP}', down: '{DOWN}',
    left: '{LEFT}', right: '{RIGHT}', home: '{HOME}', end: '{END}', pgup: '{PGUP}', pgdn: '{PGDN}',
    insert: '{INSERT}', printscreen: '{PRTSC}', f1: '{F1}', f2: '{F2}', f3: '{F3}', f4: '{F4}',
    f5: '{F5}', f6: '{F6}', f7: '{F7}', f8: '{F8}', f9: '{F9}', f10: '{F10}', f11: '{F11}', f12: '{F12}',
  };
  for (const tok of toks) {
    if (tok === 'ctrl' || tok === 'control') mods.push('^');
    else if (tok === 'alt') mods.push('%');
    else if (tok === 'shift') mods.push('+');
    else if (named[tok]) key = named[tok];
    else if (tok.length === 1) key = tok;
    else key = `{${tok.toUpperCase()}}`;
  }
  if (!key) return '';
  return mods.join('') + key;
}

function screenQuery(raw: string): string {
  let q = raw.trim().replace(/^["'\u201c\u201d]+|["'\u201c\u201d]+$/g, '').trim();
  for (let i = 0; i < 4; i++) {
    q = q.replace(/^(?:at|on|the|text|word|button|label|item|option)\s+/i, '').trim();
    q = q.replace(/\s+(?:button|link|tab|icon|item|option|label|field|box)$/i, '').trim();
  }
  return q;
}

function livePlan(raw: string, ctx: PlanCtx): Plan | null {
  const low = raw.toLowerCase().trim();

  if (/^(help|what can you do|commands|how does this work)/.test(low)) {
    return { title: 'Help', steps: [{ kind: 'say', text: LIVE_HELP }] };
  }

  if (/^(?:pick|choose|select|point)(?:\s+(?:at\s+)?(?:a|the))?\s+(?:point|spot|place|location)(?:\s+on\s+(?:the\s+)?screen)?$/.test(low)) {
    return { title: 'Pick point', steps: [{ kind: 'pick' }] };
  }

  const clickAt = low.match(/^click(?:\s+at)?\s+(\d{1,5})[\s,]+(\d{1,5})$/);
  if (clickAt) {
    const x = Number(clickAt[1]);
    const y = Number(clickAt[2]);
    return { title: 'Click', steps: [{ kind: 'say', text: `Clicking at ${x}, ${y}.` }, { kind: 'native', cmd: { op: 'click', x, y }, note: `Click at ${x}, ${y}` }] };
  }

  if (/^click\s+(there|here|that point|the point|it|the picked point)$/.test(low)) {
    if (!ctx.hasPick) return { title: 'Click', steps: [{ kind: 'say', text: 'No point picked yet. Say "pick a point" first. I will show a crosshair over your screen.' }] };
    return { title: 'Click', steps: [{ kind: 'clickPicked' }, { kind: 'say', text: 'Clicked the picked point.' }] };
  }

  const scroll = low.match(/^scroll\s+(up|down)(?:\s+(\d+))?$/);
  if (scroll) {
    const amount = scroll[2] ? Math.max(1, Math.min(20, Number(scroll[2]))) : 3;
    const delta = scroll[1] === 'up' ? 120 : -120;
    return { title: 'Scroll', steps: [{ kind: 'native', cmd: { op: 'scroll', delta, amount }, note: `Scroll ${scroll[1]} ${amount}` }] };
  }

  if (/^(?:take\s+)?(?:a\s+)?screen\s*shot$|^capture\s+(?:the\s+)?screen$|^screenshot$/.test(low)) {
    return { title: 'Screenshot', steps: [{ kind: 'native', cmd: { op: 'screenshot' }, note: 'Save a screenshot' }] };
  }

  if (/^(?:show|go to|open)\s+(?:the\s+)?desktop$|^minimi[sz]e\s+(?:everything|all windows)$/.test(low)) {
    return { title: 'Show desktop', steps: [{ kind: 'native', cmd: { op: 'showdesktop' }, note: 'Show the desktop' }] };
  }

  const typeM = raw.match(/^(?:type|write|enter)\s+([\s\S]+)$/i);
  if (typeM) {
    const text = clean(typeM[1]);
    return { title: 'Type', steps: [{ kind: 'say', text: text.length > 70 ? 'Typing that text now.' : `Typing "${text}".` }, { kind: 'native', cmd: { op: 'type', text }, note: 'Type text' }] };
  }

  const pressM = raw.match(/^(?:press|hit|key)\s+(.+)$/i);
  if (pressM) {
    const seq = toSendKeys(pressM[1]);
    if (!seq) return { title: 'Keys', steps: [{ kind: 'say', text: 'Which keys? For example "press ctrl s" or "press enter".' }] };
    return { title: 'Keys', steps: [{ kind: 'native', cmd: { op: 'keys', keys: seq }, note: `Press ${pressM[1].trim()}` }, { kind: 'say', text: `Pressed ${pressM[1].trim()}.` }] };
  }

  /* screen reading: Windows OCR + open window list, fast */
  if (/^(?:what(?:'s| is) on (?:my|the) screen|what do you see(?: on (?:my|the) screen)?|describe (?:my |the )?screen|what am i looking at|look at (?:my |the )?screen|read (?:my |the )?screen)\s*\??$/.test(low)) {
    return { title: 'Read screen', steps: [{ kind: 'screen', action: 'describe', note: 'Read your screen' }] };
  }
  if (
    /^(?:read|show)(?: me)?(?: the)?(?: text| words| writing)(?: on (?:my |the )?screen)?$/.test(low) ||
    /^what(?:'s| is)(?: the)? (?:text|words|writing)(?: on (?:my |the )?screen)?\??$/.test(low) ||
    /^ocr(?: the screen)?$/.test(low)
  ) {
    return { title: 'Read text', steps: [{ kind: 'screen', action: 'text', note: 'Read text on screen' }] };
  }
  if (
    /^(?:show|mark|highlight|outline)(?: me)? what you see$/.test(low) ||
    /^(?:show|mark|highlight|outline)(?: me)?(?: the)? (?:objects|things|text)(?: on (?:my |the )?screen)?$/.test(low) ||
    /^what objects (?:are|do you see)/.test(low)
  ) {
    return { title: 'Mark what I see', steps: [{ kind: 'screen', action: 'mark', note: 'Mark text and windows' }] };
  }
  const locateM = raw.match(
    /^(?:find|locate|where(?:'s| is))\s+(?:the\s+)?(?:text\s+|word\s+)?["\u201c']?(.+?)["\u201d']?(?:\s+(?:button|link|tab|icon|item|option|label))?(?:\s+on\s+(?:my\s+|the\s+)?screen)?\s*\??$/i,
  );
  if (locateM) {
    const q = screenQuery(locateM[1]);
    if (q) return { title: 'Find on screen', steps: [{ kind: 'screen', action: 'locate', query: q, note: `Find "${q}" on screen` }] };
  }
  const clickTextM = raw.match(
    /^(?:click|tap)(?:\s+on)?\s+(?:the\s+)?(?:text\s+|word\s+)?["\u201c']?(.+?)["\u201d']?(?:\s+(?:button|link|tab|icon|item|option|label))?\s*$/i,
  );
  if (clickTextM) {
    const q = screenQuery(clickTextM[1]);
    if (q && !/^(?:there|here|it|that|that point|the point|the picked point)$/i.test(q)) {
      return { title: 'Click text', steps: [{ kind: 'screen', action: 'click', query: q, note: `Click "${q}" on screen` }] };
    }
  }

  const recipe = raw.match(/^(?:show|give|display|pull up)\s+(?:me\s+)?(?:a\s+)?recipe(?:\s+(?:for|card for|with)\s+(.+))?$/i);
  if (recipe) {
    const key = (recipe[1] || '').toLowerCase();
    const match = Object.keys(RECIPES).find((k) => key.includes(k)) || 'pasta';
    const r = RECIPES[match];
    const text = `${r.name}\n\n${r.lines.join('\n')}`;
    return {
      title: 'Recipe card',
      steps: [
        { kind: 'liveAnno', draw: [{ id: 'card', shape: 'card', x: 70, y: 90, text, bg: '#10192e', fg: '#ffffff' }], ms: 9000 },
        { kind: 'say', text: `I put a ${r.name} recipe card on your screen for 9 seconds.` },
      ],
    };
  }

  const url = raw.match(/^(?:go to|open|visit|navigate to)\s+(https?:\/\/\S+|[\w-]+\.(?:com|org|net|io|dev|app|co|ai|gg|edu|gov)(?:\/\S*)?)$/i);
  if (url) {
    const target = url[1];
    return { title: 'Open site', steps: [{ kind: 'native', cmd: { op: 'launch', target }, note: `Open ${target}` }, { kind: 'say', text: `Opened ${target} in your default browser.` }] };
  }

  const openM = raw.match(/^(?:open|launch|start|run)\s+(?:the\s+)?(.+?)(?:\s+app)?$/i);
  if (openM) {
    const target = clean(openM[1]);
    return {
      title: 'Open app',
      steps: [
        { kind: 'native', cmd: { op: 'launch', target }, note: `Open ${target}` },
        { kind: 'liveAnno', draw: [{ id: 'open', shape: 'label', x: 200, y: 120, text: `Opened ${target}`, tone: 'ok' }], ms: 2200 },
      ],
    };
  }

  const show = raw.match(/^(?:show|display|write)\s+(?:a\s+)?(?:caption|note|message|text)\s+(?:saying\s+)?(.+)$/i);
  if (show) {
    return {
      title: 'Caption',
      steps: [
        { kind: 'liveAnno', draw: [{ id: 'cap', shape: 'label', x: 200, y: 120, text: clean(show[1]) }], ms: 4000 },
        { kind: 'say', text: 'I wrote that on your screen for a few seconds.' },
      ],
    };
  }

  return null;
}

/* ------------------------------------------------------------------ */
/* Studio mode                                                         */
/* ------------------------------------------------------------------ */

function studioPlan(raw: string, s: DesktopState, ctx: PlanCtx): Plan | null {
  const low = raw.toLowerCase().trim();

  /* help */
  if (/^(help|what can you do|commands|how does this work|what should i try)/.test(low)) {
    return { title: 'Help', steps: [{ kind: 'say', text: STUDIO_HELP }] };
  }

  /* screen awareness */
  if (/what(?:'s| is) on (?:my|the) screen|what do you see|describe (?:my |the )?screen|what am i looking at|read (?:my |the )?screen/.test(low)) {
    return { title: 'Screen check', steps: [{ kind: 'say', text: describeScreen(s) }] };
  }

  /* speed tier + mouse speed */
  if (/\b(mouse|pointer|cursor)\b/.test(low) && /\b(faster|slower|speed|slow|fast)\b/.test(low)) {
    const faster = /\b(faster|speed up|quicker|fast)\b/.test(low) && !/\bslow/.test(low);
    const next = Math.min(3, Math.max(0.5, s.settings.cursorSpeed + (faster ? 0.5 : -0.5)));
    return {
      title: 'Mouse speed',
      steps: [
        { kind: 'patch', label: `Set mouse speed to ${next}x`, fn: (st) => ({ ...st, settings: { ...st.settings, cursorSpeed: next } }) },
        { kind: 'say', text: `Mouse speed is now ${next}x. You can also change it in Settings.` },
      ],
    };
  }
  if (/\b(fastest|faster mode|speed up|max speed|go faster)\b/.test(low) || /^fast$/.test(low) || /^set (?:the )?speed to (?:fastest|fast)$/.test(low)) {
    const steps: Step[] = [...openIt('settings')];
    if (s.settings.tier !== 'fastest') steps.push({ kind: 'click', target: 'settings.tier.fastest', note: 'Switch to Fastest tier' });
    steps.push({ kind: 'annotate', shape: 'circle', target: 'settings.tier.fastest', text: 'Fastest tier', ms: 1600 });
    steps.push({ kind: 'say', text: 'Fastest tier is on. It reacts up to 26x faster and uses more of your allowance.' });
    return { title: 'Fastest tier', steps };
  }
  if (/\b(default speed|normal speed|slower|slow down|set (?:the )?speed to (?:default|normal|slow))\b/.test(low)) {
    const steps: Step[] = [...openIt('settings')];
    if (s.settings.tier !== 'default') steps.push({ kind: 'click', target: 'settings.tier.default', note: 'Switch to Default tier' });
    steps.push({ kind: 'say', text: 'Default tier is on. It reacts up to 17x faster.' });
    return { title: 'Default tier', steps };
  }

  /* overlay colors */
  const skinM = raw.match(/(?:change|make|set|turn)\s+(?:the\s+)?(text|background|bg)\s+(?:colou?r\s+)?(?:to\s+|into\s+)?([a-z]+)/i);
  if (skinM && COLORS[skinM[2].toLowerCase()]) {
    const which = /text/i.test(skinM[1]) ? 'fg' : 'bg';
    const colorName = skinM[2].toLowerCase();
    return {
      title: 'Colors',
      steps: [
        { kind: 'skin', target: which, color: COLORS[colorName] },
        { kind: 'overlay', text: `Text color: ${colorName}`, ms: 1800 },
        { kind: 'say', text: `Done. My on-screen ${which === 'bg' ? 'background' : 'text'} is now ${colorName}.` },
      ],
    };
  }

  /* 2048 directions while playing */
  const dirM = low.match(/^(?:move |go |press |slide )?(up|down|left|right)$/);
  if (dirM && s.browser.page === 'game' && s.windows.some((w) => w.app === 'browser')) {
    const dir = dirM[1];
    return { title: `Move ${dir}`, steps: [{ kind: 'click', target: `browser.game.${dir}`, note: `Move ${dir}` }] };
  }

  /* teach mode */
  const teach = teachPlan(raw, s);
  if (teach) return teach;

  /* recipe card */
  const recipeM = raw.match(/^(?:show|give|display|pull up)\s+(?:me\s+)?(?:a\s+)?recipe(?:\s+(?:card\s+)?(?:for|with)\s+(.+))?$/i);
  if (recipeM) {
    const key = (recipeM[1] || '').toLowerCase();
    const match = Object.keys(RECIPES).find((k) => key.includes(k)) || 'pasta';
    const r = RECIPES[match];
    const card = `${r.name}\n\n${r.lines.join('\n')}`;
    return {
      title: 'Recipe card',
      steps: [
        { kind: 'overlay', text: card, card: true, ms: 9000 },
        { kind: 'say', text: `Here is a quick recipe for ${r.name.toLowerCase()}. I put the card on your screen.` },
      ],
    };
  }

  /* summarize notes */
  if (/^(?:summari[sz]e|summary of|give me a summary of)\s+(?:my\s+|the\s+)?notes?$/.test(low)) {
    const lines = s.notes.items.map((n) => `- ${n.title}: ${oneLine(n.body).slice(0, 70)}${n.body.length > 70 ? '...' : ''}`);
    return {
      title: 'Summarize notes',
      steps: [
        { kind: 'click', target: 'dock.notes', note: 'Open Notes' },
        { kind: 'say', text: `Here is a summary of your ${s.notes.items.length} notes:\n${lines.join('\n')}` },
      ],
    };
  }

  /* email */
  const emailM = raw.match(/^(?:send|write|compose|draft)\s+(?:an?\s+)?(?:e-?mail|mail)\b([\s\S]*)$/i);
  if (emailM) {
    let rest = emailM[1].trim().replace(/^(?:to|for)\s+/i, '');
    let body = '';
    const sep = rest.match(/\s+(?:about|saying|that says|regarding|with (?:the )?(?:subject|message|body|text))\s+([\s\S]+)$/i);
    if (sep && sep.index !== undefined) {
      body = clean(sep[1]);
      rest = rest.slice(0, sep.index).trim();
    }
    let rcpt = rest.replace(/[,.;]+$/, '').trim();
    if (!rcpt) {
      return { title: 'Email', steps: [{ kind: 'say', text: 'Who should I send it to, and what should it say? For example: "send an email to Ada about lunch on Friday".' }] };
    }
    if (!body) {
      return { title: 'Email', steps: [{ kind: 'say', text: `What should the email to ${rcpt} say? Try "send an email to ${rcpt} about ...".` }] };
    }
    const subject = titleFrom(body);
    const intro = /^hi\b|^hello\b|^dear\b/i.test(body) ? body : `Hi ${cap(rcpt.split(/\s+/)[0].split('@')[0])},\n\n${cap(body)}\n\nThanks`;
    return {
      title: 'Send email',
      steps: [
        ...openIt('mail'),
        { kind: 'click', target: 'mail.compose', note: 'Compose a new email' },
        { kind: 'type', target: 'mail.to', text: rcpt, clear: true, note: `Address it to ${rcpt}` },
        { kind: 'type', target: 'mail.subject', text: subject, clear: true, note: 'Write the subject' },
        { kind: 'type', target: 'mail.body', text: intro, clear: true, note: 'Write the message' },
        { kind: 'annotate', shape: 'circle', target: 'mail.send', text: 'Ready to send', ms: 1400 },
        {
          kind: 'review',
          title: `Send this email to ${rcpt}?`,
          detail: `To: ${rcpt}\nSubject: ${subject}\n\n${intro}`,
          confirmLabel: 'Send email',
          then: [
            { kind: 'click', target: 'mail.send', note: 'Send the email' },
            { kind: 'wait', ms: 350 },
            { kind: 'annotate', shape: 'box', target: 'mail.status', text: 'Sent', tone: 'ok', ms: 1800 },
          ],
        },
        { kind: 'say', text: `Sent the email to ${rcpt}.` },
      ],
    };
  }

  /* chat message */
  const msgM = raw.match(/^(?:send\s+(?:a\s+)?(?:message|text|dm)|message|text|tell)\s+(?:to\s+)?([\p{L}][\p{L} .'-]*?)(?:\s+(?:saying|that|about|:)\s+([\s\S]+))?$/iu);
  if (msgM) {
    const name = msgM[1].trim();
    const body = msgM[2] ? clean(msgM[2]) : '';
    if (!body) {
      return { title: 'Message', steps: [{ kind: 'say', text: `What should I say to ${name}? Try "message ${name} saying I am on my way".` }] };
    }
    const first = name.toLowerCase().split(/\s+/)[0];
    const thread = s.messages.threads.find((t) => t.name.toLowerCase().split(/\s+/)[0] === first || t.name.toLowerCase().includes(name.toLowerCase()));
    if (!thread) {
      const names = s.messages.threads.map((t) => t.name).join(' and ');
      return { title: 'Message', steps: [{ kind: 'say', text: `I could not find a chat with ${name}. Your chats are with ${names}.` }] };
    }
    return {
      title: 'Send message',
      steps: [
        ...openIt('messages'),
        { kind: 'click', target: `msg.thread.${thread.id}`, note: `Open the chat with ${thread.name}` },
        { kind: 'click', target: 'msg.input', note: 'Focus the message box' },
        { kind: 'type', target: 'msg.input', text: body, clear: true, note: 'Type the message' },
        { kind: 'annotate', shape: 'circle', target: 'msg.send', text: 'Ready to send', ms: 1300 },
        {
          kind: 'review',
          title: `Send this message to ${thread.name}?`,
          detail: `To: ${thread.name}\n\n${body}`,
          confirmLabel: 'Send message',
          then: [
            { kind: 'click', target: 'msg.send', note: 'Send the message' },
            { kind: 'wait', ms: 300 },
            { kind: 'annotate', shape: 'box', target: 'msg.log', text: 'Delivered', tone: 'ok', ms: 1600 },
          ],
        },
        { kind: 'say', text: `Message sent to ${thread.name}.` },
      ],
    };
  }

  /* write a note */
  const noteM = raw.match(/^(?:write|add|create|make|take)\s+(?:me\s+)?(?:a\s+)?(?:new\s+)?note(?:\s+(?:about|on|saying|that says|titled|with (?:the )?(?:text|body))\s+([\s\S]+))?$/i);
  if (noteM || /^new note$/.test(low)) {
    const body = noteM && noteM[1] ? clean(noteM[1]) : '';
    if (!body) {
      return {
        title: 'New note',
        steps: [
          ...openIt('notes'),
          { kind: 'click', target: 'notes.new', note: 'Create a new note' },
          { kind: 'annotate', shape: 'circle', target: 'notes.body', text: 'Type here', ms: 1800 },
          { kind: 'say', text: 'A new note is ready. Tell me what to write, for example "write a note about today".' },
        ],
      };
    }
    const title = titleFrom(body);
    return {
      title: 'Write note',
      steps: [
        ...openIt('notes'),
        { kind: 'click', target: 'notes.new', note: 'Create a new note' },
        { kind: 'click', target: 'notes.title', note: 'Focus the title' },
        { kind: 'type', target: 'notes.title', text: title, clear: true, note: 'Type the title' },
        { kind: 'click', target: 'notes.body', note: 'Focus the body' },
        { kind: 'type', target: 'notes.body', text: cap(body), clear: true, note: 'Write the note' },
        { kind: 'annotate', shape: 'box', target: 'notes.body', text: 'Saved', tone: 'ok', ms: 1400 },
        { kind: 'say', text: `Wrote "${title}" in Notes.` },
      ],
    };
  }

  /* type into the current note */
  const typeNoteM = raw.match(/^(?:type|write|add)\s+([\s\S]+?)\s+(?:in|into|to)\s+(?:my\s+|the\s+)?(?:current\s+|open\s+)?notes?$/i);
  if (typeNoteM) {
    const body = clean(typeNoteM[1]);
    return {
      title: 'Edit note',
      steps: [
        ...openIt('notes'),
        { kind: 'click', target: 'notes.body', note: 'Focus the note body' },
        { kind: 'type', target: 'notes.body', text: `\n${cap(body)}`, note: 'Add the text' },
        { kind: 'say', text: 'Added that to your open note.' },
      ],
    };
  }

  /* files: empty trash */
  if (/^(?:empty|clear|wipe)\s+(?:the\s+)?trash$|^(?:permanently\s+)?delete\s+(?:all\s+)?(?:the\s+)?(?:items\s+in\s+)?trash$/.test(low)) {
    const trashed = s.files.items.filter((f) => f.deleted);
    if (!trashed.length) {
      return { title: 'Empty trash', steps: [{ kind: 'say', text: 'The Trash is already empty. Nothing will be deleted.' }] };
    }
    return {
      title: 'Empty trash',
      steps: [
        ...openIt('files'),
        { kind: 'click', target: 'files.trash', note: 'Open Trash' },
        { kind: 'annotate', shape: 'circle', target: 'files.emptytrash', text: 'Empty Trash', ms: 1500 },
        {
          kind: 'review',
          title: `Permanently delete ${trashed.length} item${trashed.length === 1 ? '' : 's'}?`,
          detail: `This cannot be undone.\n\n${trashed.map((f) => `- ${f.name}`).join('\n')}`,
          confirmLabel: 'Empty Trash',
          then: [
            { kind: 'click', target: 'files.emptytrash', note: 'Empty the Trash' },
            { kind: 'wait', ms: 300 },
          ],
        },
        { kind: 'say', text: 'Trash is empty. The items are gone for good.' },
      ],
    };
  }

  /* files: delete */
  const delM = raw.match(/^(?:delete|trash|remove|throw away|move to trash)\s+(?:the\s+)?(?:file\s+)?["']?(.+?)["']?$/i);
  if (delM && !/\b(all|everything|trash)\b/i.test(delM[1])) {
    const k = delM[1].toLowerCase().trim();
    const alive = s.files.items.filter((f) => !f.deleted);
    const hit = alive.find((f) => f.name.toLowerCase() === k) || alive.find((f) => f.name.toLowerCase().includes(k) || k.includes(f.name.toLowerCase()));
    if (!hit) {
      return { title: 'Delete file', steps: [{ kind: 'say', text: `I could not find a file called "${delM[1]}". Open Files to see what is there, or ask me "what's on my screen?".` }] };
    }
    return {
      title: 'Delete file',
      steps: [
        ...openIt('files'),
        { kind: 'click', target: 'files.all', note: 'Show all files' },
        { kind: 'click', target: `files.item.${hit.id}`, note: `Select ${hit.name}` },
        { kind: 'annotate', shape: 'circle', target: 'files.moveToTrash', text: 'Move to Trash', ms: 1500 },
        {
          kind: 'review',
          title: `Move "${hit.name}" to Trash?`,
          detail: 'You can restore it from Trash later.',
          confirmLabel: 'Move to Trash',
          then: [
            { kind: 'click', target: 'files.moveToTrash', note: 'Move to Trash' },
            { kind: 'wait', ms: 300 },
            { kind: 'click', target: 'files.trash', note: 'Show Trash' },
          ],
        },
        { kind: 'say', text: `Moved "${hit.name}" to Trash. Say "restore ${hit.name}" to bring it back.` },
      ],
    };
  }

  /* files: restore */
  const restoreM = raw.match(/^(?:restore|put back|recover|undelete)\s+(?:the\s+)?(?:file\s+)?["']?(.+?)["']?$/i);
  if (restoreM) {
    const k = restoreM[1].toLowerCase().trim();
    const trashed = s.files.items.filter((f) => f.deleted);
    const hit = trashed.find((f) => f.name.toLowerCase() === k) || trashed.find((f) => f.name.toLowerCase().includes(k) || k.includes(f.name.toLowerCase()));
    if (!hit) {
      return { title: 'Restore file', steps: [{ kind: 'say', text: `I could not find "${restoreM[1]}" in the Trash.` }] };
    }
    return {
      title: 'Restore file',
      steps: [
        ...openIt('files'),
        { kind: 'click', target: 'files.trash', note: 'Open Trash' },
        { kind: 'click', target: `files.item.${hit.id}`, note: `Select ${hit.name}` },
        { kind: 'click', target: 'files.restore', note: 'Put back' },
        { kind: 'say', text: `Restored "${hit.name}" to Files.` },
      ],
    };
  }

  /* files: new folder */
  if (/^(?:new|create|make|add)\s+(?:a\s+)?folder$/.test(low)) {
    return {
      title: 'New folder',
      steps: [
        ...openIt('files'),
        { kind: 'click', target: 'files.newfolder', note: 'Create a new folder' },
        { kind: 'say', text: 'Created a new folder in Files.' },
      ],
    };
  }

  /* files: sort */
  const sortM = raw.match(/^sort\s+(?:my\s+|the\s+)?files(?:\s+by\s+(name|size))?$/);
  if (sortM) {
    const want = (sortM[1] as 'name' | 'size') || 'name';
    const steps: Step[] = [...openIt('files'), { kind: 'click', target: 'files.all', note: 'Show all files' }];
    if (s.files.sort !== want) steps.push({ kind: 'click', target: 'files.sort', note: `Sort by ${want}` });
    steps.push({ kind: 'say', text: `Files are sorted by ${want}.` });
    return { title: 'Sort files', steps };
  }

  /* files: search */
  const fileSearchM = raw.match(/^(?:search|find|look for)\s+(?:my\s+)?files\s+for\s+(.+)$/i) || raw.match(/^(?:find|look for)\s+(?:the\s+)?file\s+(?:called\s+|named\s+)?(.+)$/i);
  if (fileSearchM) {
    const q = clean(fileSearchM[1]);
    return {
      title: 'Search files',
      steps: [
        ...openIt('files'),
        { kind: 'click', target: 'files.all', note: 'Show all files' },
        { kind: 'click', target: 'files.search', note: 'Focus the search box' },
        { kind: 'type', target: 'files.search', text: q, clear: true, note: `Search for ${q}` },
        { kind: 'say', text: `Showing files that match "${q}".` },
      ],
    };
  }

  /* photos: filters */
  const filterWord = /\b(black and white|b&w|grayscale|greyscale|monochrome|mono)\b/i.test(raw)
    ? 'mono'
    : /\b(warm|golden|sepia)\b/i.test(raw)
      ? 'warm'
      : /\b(cool|blue tone)\b/i.test(raw)
        ? 'cool'
        : /\b(remove|clear|reset)\s+(?:the\s+)?filter\b/i.test(raw)
          ? 'none'
          : null;
  const photoContext = /\b(photo|photos|picture|image|pic|filter|make it)\b/i.test(raw);
  if (filterWord && photoContext) {
    const hit = s.photos.items.find((p) => low.includes(p.tag.toLowerCase()) || low.includes(p.title.toLowerCase())) || s.photos.items.find((p) => p.id === s.photos.selected) || s.photos.items[0];
    const label = filterWord === 'none' ? 'original' : filterWord;
    const steps: Step[] = [...openIt('photos')];
    if (hit.id !== s.photos.selected) steps.push({ kind: 'click', target: `photos.item.${hit.id}`, note: `Select ${hit.title}` });
    steps.push({ kind: 'click', target: `photos.filter.${filterWord}`, note: `Apply ${label} filter` });
    steps.push({ kind: 'annotate', shape: 'box', target: 'photos.usedfilter', text: `${label} filter`, ms: 1800 });
    steps.push({ kind: 'say', text: `Applied the ${label} filter to "${hit.title}".` });
    return { title: 'Photo filter', steps };
  }

  /* photos: star */
  const starM = raw.match(/^(?:star|favorite|favourite|bookmark)\s+(?:the\s+)?(?:photo\s+)?(.+)$/i);
  if (starM) {
    const k = starM[1].toLowerCase();
    const hit = k === 'it' || k === 'this' || k === 'that'
      ? s.photos.items.find((p) => p.id === s.photos.selected) || s.photos.items[0]
      : s.photos.items.find((p) => k.includes(p.title.toLowerCase()) || k.includes(p.tag.toLowerCase())) || s.photos.items.find((p) => p.id === s.photos.selected) || s.photos.items[0];
    return {
      title: 'Star photo',
      steps: [
        ...openIt('photos'),
        { kind: 'click', target: `photos.item.${hit.id}`, note: `Select ${hit.title}` },
        { kind: 'click', target: 'photos.star', note: 'Toggle star' },
        { kind: 'say', text: `Updated the star on "${hit.title}".` },
      ],
    };
  }

  /* settings: dark mode */
  if (/\bdark\s*(?:mode|theme|appearance)\b|\blight\s*(?:mode|theme|appearance)\b/.test(low)) {
    const wantDark = !/\b(light|turn off|disable|off)\b/.test(low);
    const steps: Step[] = [...openIt('settings')];
    if (s.settings.dark !== wantDark) steps.push({ kind: 'click', target: 'settings.dark', note: wantDark ? 'Turn on dark appearance' : 'Turn off dark appearance' });
    steps.push({ kind: 'say', text: `Dark mode is ${wantDark ? 'on' : 'off'}.` });
    return { title: 'Appearance', steps };
  }

  /* settings: wallpaper */
  const wallM = raw.match(/(?:wallpaper|background)\s*(?:to|as|:)?\s*(aurora|sunset|ocean|graphite)/i);
  if (wallM) {
    const w = wallM[1].toLowerCase();
    return {
      title: 'Wallpaper',
      steps: [
        ...openIt('settings'),
        { kind: 'click', target: `settings.wallpaper.${w}`, note: `Set ${w} wallpaper` },
        { kind: 'say', text: `Wallpaper set to ${w}.` },
      ],
    };
  }

  /* settings: accent */
  const accentM = raw.match(/(?:accent|highlight)(?:\s+colou?r)?\s+(?:to|as)?\s*(blue|violet|purple|green|rose|pink)/i);
  if (accentM) {
    const a = ACCENTS[accentM[1].toLowerCase()];
    return {
      title: 'Accent color',
      steps: [
        ...openIt('settings'),
        { kind: 'click', target: `settings.accent.${a}`, note: `Set ${a} accent` },
        { kind: 'say', text: `Accent color set to ${accentM[1].toLowerCase()}.` },
      ],
    };
  }

  /* browser: 2048 */
  if (/\b2048\b/.test(low)) {
    return {
      title: 'Play 2048',
      steps: [
        ...openIt('browser'),
        { kind: 'click', target: 'browser.back', note: 'Go to the home page' },
        { kind: 'click', target: 'browser.tile.game', note: 'Open 2048' },
        { kind: 'wait', ms: 250 },
        { kind: 'annotate', shape: 'box', target: 'browser.game.board', text: 'Arrow keys or buttons', ms: 2400 },
        { kind: 'say', text: '2048 is open. Say up, down, left or right to play. You can also press the arrow keys.' },
      ],
    };
  }

  /* browser: shop */
  if (/^(?:open|go to|show|visit)\s+(?:the\s+)?(?:shop|store)$/.test(low)) {
    return {
      title: 'Gear shop',
      steps: [
        ...openIt('browser'),
        { kind: 'click', target: 'browser.back', note: 'Go to the home page' },
        { kind: 'click', target: 'browser.tile.shop', note: 'Open the gear shop' },
        { kind: 'say', text: 'The gear shop is open. Tell me what to add to your cart.' },
      ],
    };
  }

  /* browser: add to cart */
  const addM = raw.match(/^(?:add|put)\s+(?:the\s+|a\s+|an\s+)?(.+?)\s+(?:to|in|into)\s+(?:my\s+|the\s+)?(?:cart|bag|basket)$/i) || raw.match(/^buy\s+(?:the\s+|a\s+|an\s+)?(.+)$/i);
  if (addM) {
    const k = addM[1].toLowerCase();
    const hit = PRODUCTS.find((p) => p.name.toLowerCase().includes(k) || p.name.toLowerCase().split(/[\s-]+/).some((w) => w.length >= 3 && k.includes(w)) || k.split(/\s+/).some((w) => w.length >= 3 && p.name.toLowerCase().includes(w)));
    if (!hit) {
      return { title: 'Add to cart', steps: [{ kind: 'say', text: `I could not find "${addM[1]}" in the shop. It has: ${PRODUCTS.map((p) => p.name.toLowerCase()).join(', ')}.` }] };
    }
    return {
      title: 'Add to cart',
      steps: [
        ...openIt('browser'),
        { kind: 'click', target: 'browser.back', note: 'Go to the home page' },
        { kind: 'click', target: 'browser.tile.shop', note: 'Open the gear shop' },
        { kind: 'click', target: `browser.add.${hit.id}`, note: `Add ${hit.name}` },
        { kind: 'annotate', shape: 'circle', target: 'browser.cart', text: 'In your cart', ms: 1600 },
        { kind: 'say', text: `Added ${hit.name} ($${hit.price}) to your cart.` },
      ],
    };
  }

  /* browser: cart contents */
  if (/^what(?:'s| is) in (?:my |the )?cart$|^show (?:me )?(?:my |the )?cart$/.test(low)) {
    if (!s.browser.cart.length) return { title: 'Cart', steps: [{ kind: 'say', text: 'Your cart is empty.' }] };
    const total = s.browser.cart.reduce((n, c) => n + c.price * c.qty, 0);
    const lines = s.browser.cart.map((c) => `- ${c.name} x${c.qty}  $${c.price * c.qty}`);
    return { title: 'Cart', steps: [{ kind: 'say', text: `Your cart:\n${lines.join('\n')}\nTotal: $${total}` }] };
  }

  /* browser: checkout */
  if (/^(?:check\s*out|checkout|place (?:the |my )?order|pay(?: for (?:it|my order|the order))?)$/.test(low)) {
    if (!s.browser.cart.length) {
      return { title: 'Checkout', steps: [{ kind: 'say', text: 'Your cart is empty, so there is nothing to pay for. Try "add a helmet to cart" first.' }] };
    }
    const total = s.browser.cart.reduce((n, c) => n + c.price * c.qty, 0);
    const lines = s.browser.cart.map((c) => `- ${c.name} x${c.qty}  $${c.price * c.qty}`);
    return {
      title: 'Checkout',
      steps: [
        ...openIt('browser'),
        { kind: 'click', target: 'browser.back', note: 'Go to the home page' },
        { kind: 'click', target: 'browser.tile.shop', note: 'Open the gear shop' },
        { kind: 'annotate', shape: 'circle', target: 'browser.checkout', text: `Total $${total}`, ms: 1400 },
        {
          kind: 'review',
          title: 'Place your order?',
          detail: `${lines.join('\n')}\n\nTotal: $${total}`,
          confirmLabel: `Pay $${total}`,
          then: [
            { kind: 'click', target: 'browser.checkout', note: 'Place the order' },
            { kind: 'wait', ms: 350 },
          ],
        },
        { kind: 'say', text: `Order placed. Total $${total}.` },
      ],
    };
  }

  /* browser: open result N */
  const resM = raw.match(/^(?:open|click|show)(?:\s+me)?\s+(?:the\s+)?(first|second|third|fourth|fifth|1st|2nd|3rd|4th|5th|[1-5])(?:\s+search)?\s+(?:result|link|one)$/);
  if (resM) {
    const nums: Record<string, number> = { first: 0, second: 1, third: 2, fourth: 3, fifth: 4, '1st': 0, '2nd': 1, '3rd': 2, '4th': 3, '5th': 4, '1': 0, '2': 1, '3': 2, '4': 3, '5': 4 };
    const idx = nums[resM[1]];
    return {
      title: 'Open result',
      steps: [
        { kind: 'click', target: `browser.result.${idx}`, note: `Open result ${idx + 1}` },
        { kind: 'annotate', shape: 'box', target: 'browser.article', ms: 1400 },
        { kind: 'say', text: `Opened result ${idx + 1}.` },
      ],
    };
  }

  if (/^(?:go back|back)$/.test(low)) {
    return { title: 'Back', steps: [{ kind: 'click', target: 'browser.back', note: 'Go back' }] };
  }
  if (/^(?:go home|home page|browser home)$/.test(low)) {
    return { title: 'Home', steps: [{ kind: 'click', target: 'browser.back', note: 'Go to the home page' }] };
  }

  /* browser: search the web */
  const searchM = raw.match(/^(?:search(?: the web| the internet| online)?(?: for)?|google|look up|look for|find out about)\s+([\s\S]+)$/i);
  if (searchM) {
    let q = clean(searchM[1]);
    let openFirst = false;
    const tail = q.match(/^(.*?)[,\s]+and\s+open\s+(?:the\s+)?(?:first|top)\s+(?:result|link)$/i);
    if (tail) {
      q = tail[1].trim();
      openFirst = true;
    }
    const steps: Step[] = [
      ...openIt('browser'),
      { kind: 'click', target: 'browser.back', note: 'Go to the home page' },
      { kind: 'click', target: 'browser.address', note: 'Focus the address bar' },
      { kind: 'type', target: 'browser.address', text: q, clear: true, note: `Search for ${q}` },
      { kind: 'click', target: 'browser.go', note: 'Run the search' },
      { kind: 'wait', ms: 300 },
      { kind: 'annotate', shape: 'box', target: 'browser.results', ms: 1500 },
    ];
    if (openFirst) {
      steps.push({ kind: 'click', target: 'browser.result.0', note: 'Open the first result' });
      steps.push({ kind: 'say', text: `I searched for "${q}" and opened the first result.` });
    } else {
      steps.push({ kind: 'say', text: `Here are results for "${q}". Say "open the first result" to read one.` });
    }
    return { title: 'Search', steps };
  }

  /* browser: go to a site */
  const urlM = raw.match(/^(?:go to|visit|navigate to)\s+((?:https?:\/\/)?[a-z0-9-]+(?:\.[a-z]{2,})+(?:\/\S*)?)$/i);
  if (urlM) {
    const url = urlM[1];
    return {
      title: 'Open site',
      steps: [
        ...openIt('browser'),
        { kind: 'click', target: 'browser.address', note: 'Focus the address bar' },
        { kind: 'type', target: 'browser.address', text: url, clear: true, note: `Type ${url}` },
        { kind: 'click', target: 'browser.go', note: 'Go' },
        { kind: 'say', text: `Loaded ${url} in the demo browser.` },
      ],
    };
  }

  /* open an app */
  const openM = raw.match(/^(?:open|launch|show|start|switch to|bring up|go to)\s+(?:the\s+|my\s+)?(.+?)(?:\s+app|\s+window)?$/i);
  if (openM) {
    const app = appOf(openM[1]);
    if (app) {
      return {
        title: 'Open app',
        steps: [...openIt(app), { kind: 'say', text: `Opened ${appMeta[app].name}.` }],
      };
    }
  }

  /* close an app */
  const closeM = raw.match(/^(?:close|quit|hide)\s+(?:the\s+|my\s+)?(.+?)(?:\s+app|\s+window)?$/i);
  if (closeM) {
    const app = appOf(closeM[1]);
    if (app) {
      return {
        title: 'Close app',
        steps: [
          { kind: 'click', target: `win.close.${app}`, note: `Close ${appMeta[app].name}` },
          { kind: 'say', text: `Closed ${appMeta[app].name}.` },
        ],
      };
    }
  }

  /* counts and simple questions */
  if (/^(?:how many|count (?:the |my )?)(?:files|file)/.test(low)) {
    const alive = s.files.items.filter((f) => !f.deleted).length;
    const dead = s.files.items.filter((f) => f.deleted).length;
    return { title: 'Count files', steps: [{ kind: 'say', text: `There are ${alive} files and ${dead} item${dead === 1 ? '' : 's'} in the Trash.` }] };
  }
  if (/^(?:how many|count (?:the |my )?)(?:notes|note)/.test(low)) {
    return { title: 'Count notes', steps: [{ kind: 'say', text: `There are ${s.notes.items.length} notes.` }] };
  }
  if (/^(?:how many|count (?:the |my )?)(?:photos|photo|pictures)/.test(low)) {
    return { title: 'Count photos', steps: [{ kind: 'say', text: `There are ${s.photos.items.length} photos.` }] };
  }
  if (/^(?:what time is it|what(?:'s| is) the time|what(?:'s| is) today(?:'s)? date)/.test(low)) {
    return { title: 'Clock', steps: [{ kind: 'say', text: `It is ${new Date().toLocaleString()}.` }] };
  }

  /* browse app list */
  if (/^(?:what apps|which apps|list (?:the )?apps)/.test(low)) {
    return { title: 'Apps', steps: [{ kind: 'say', text: `This desktop has ${DOCK_APPS.map((a) => appMeta[a].name).join(', ')}.` }] };
  }

  return null;
}

/* ------------------------------------------------------------------ */
/* Entry point                                                         */
/* ------------------------------------------------------------------ */

export function buildPlan(raw: string, s: DesktopState, ctx: PlanCtx): Plan | null {
  if (ctx.mode === 'live') {
    const live = livePlan(raw, ctx);
    if (live) return live;
    return {
      title: 'Not sure',
      steps: [{ kind: 'say', text: `I could not run that in Live mode. I follow clear commands like:\n• "what's on my screen?"\n• "read the text on my screen" or "show what you see"\n• "click <text>" or "find <text>"\n• "open notepad"\n• "type Hello"\n• "press ctrl s"\n• "pick a point" then "click there"\n• "scroll down 3"\n• "screenshot"\nSwitch to Studio for the full guided demo.` }],
    };
  }
  const studio = studioPlan(raw, s, ctx);
  if (studio) return studio;
  return {
    title: 'Not sure',
    steps: [{ kind: 'say', text: `I could not map that to an action yet. Try:\n• "play 2048"\n• "send an email to Ada about lunch on Friday"\n• "write a note about today"\n• "teach me layer masks"\n• "turn on dark mode"\n• "show a recipe card"\nSay "help" for more.` }],
  };
}
