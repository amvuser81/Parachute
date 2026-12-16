/* Speech transcript self-repair.
   The local speech model can mishear command words or a label that is right on screen.
   This layer fixes clear command homophones, well-known site names in site positions,
   and targets that closely match words from the current screen or accessibility tree.
   A phrase that already parses as a definite command is never rewritten by fuzzy rules. */

import { planCommand } from './agent';
import { normText, tokenConfidence } from './reader';
import { siteAliasWords, siteRepairWords } from './sites';

export interface TranscriptContext {
  accessibleNames?: string[];
  ocrLines?: string[];
  ocrWords?: string[];
  skillPhrases?: string[];
}

export interface TranscriptFixResult {
  raw: string;
  text: string;
  changed: boolean;
  fixes: string[];
}

const APOS = /[\u2018\u2019\u02bc\u0060\u00b4]/g;

function tidyText(raw: string): string {
  return String(raw == null ? '' : raw)
    .replace(APOS, "'")
    .replace(/[\u201c\u201d]/g, '"')
    .replace(/\s+/g, ' ')
    .trim();
}

/* A compact Soundex code. Homophones such as "clique" and "click" share a code. */
export function phoneticKey(word: string): string {
  const w = normText(word).replace(/[^a-z]/g, '');
  if (!w) return '';
  const map: Record<string, string> = {
    b: '1', f: '1', p: '1', v: '1',
    c: '2', g: '2', j: '2', k: '2', q: '2', s: '2', x: '2', z: '2',
    d: '3', t: '3',
    l: '4',
    m: '5', n: '5',
    r: '6',
  };
  let code = w[0].toUpperCase();
  let prev = map[w[0]] || '';
  for (let i = 1; i < w.length; i++) {
    const ch = w[i];
    const digit = map[ch] || '';
    if (digit && digit !== prev) code += digit;
    if (ch !== 'h' && ch !== 'w') prev = digit;
  }
  return (code + '000').slice(0, 4);
}

/* Pure spelling similarity. Sound-alike checks are applied separately and only
   where a caller allows them, so short real words ("safe"/"save") stay distinct. */
export function spellSimilarity(a: string, b: string): number {
  const x = normText(a);
  const y = normText(b);
  if (!x || !y) return 0;
  if (x === y) return 1;
  if (x.includes(' ') || y.includes(' ')) {
    const xs = x.split(' ').filter(Boolean);
    const ys = y.split(' ').filter(Boolean);
    // Simple token overlap for short phrases.
    let overlap = 0;
    const pool = [...ys];
    for (const t of xs) {
      const i = pool.indexOf(t);
      if (i >= 0) {
        overlap++;
        pool.splice(i, 1);
      }
    }
    return Math.max(1 - levenshtein(x, y) / Math.max(x.length, y.length), (2 * overlap) / (xs.length + ys.length));
  }
  return tokenConfidence(x, y);
}

function levenshtein(a: string, b: string): number {
  if (a === b) return 0;
  let prev = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const cur = [i];
    for (let j = 1; j <= b.length; j++) {
      cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    }
    prev = cur;
  }
  return prev[b.length];
}

const COMMAND_HEADS = [
  'click', 'double', 'right', 'left', 'open', 'go', 'search', 'find', 'press', 'type',
  'scroll', 'play', 'switch', 'close', 'show', 'read', 'verify', 'check', 'circle', 'launch',
  'select', 'tap', 'describe', 'locate', 'move', 'maximize', 'minimize', 'mute', 'copy',
  'paste', 'save', 'print', 'help', 'pause', 'resume', 'quit', 'stop', 'what', "what's", 'whats',
  'teach', 'wait', 'turn', 'lock', 'take', 'pick', 'snap', 'restore', 'next', 'previous',
];

const KNOWN_COMMAND_WORDS = new Set(COMMAND_HEADS.map((w) => normText(w)));

const SITE_ALIASES = siteAliasWords();
const SITE_REPAIR_WORDS = siteRepairWords();

function isSiteAliasToken(word: string): boolean {
  const n = normText(word);
  return SITE_ALIASES.includes(n) || n === 'youtube' || n === 'github' || n === 'wikipedia' || n === 'wiki';
}

function normalizeSiteNames(s: string): { text: string; changed: boolean } {
  let text = s;
  text = text.replace(/\byou\s*tube\b/gi, 'youtube');
  text = text.replace(/\butube\b/gi, 'youtube');
  text = text.replace(/\bgit\s*hub\b/gi, 'github');
  text = text.replace(/\bget\s+hub\b/gi, 'github');
  text = text.replace(/\bgitub\b/gi, 'github');
  text = text.replace(/\bwiki\s*pedia\b/gi, 'wikipedia');
  text = text.replace(/\bwicki\s*pedia\b/gi, 'wikipedia');
  text = text.replace(/\bwikipeda\b/gi, 'wikipedia');
  text = text.replace(/\bwicky\b/gi, 'wiki');
  return { text, changed: text !== s };
}

/* A phrase with a real command plan (not only a guessed 1-4 word screen label). */
function hasDefinitePlan(text: string): boolean {
  try {
    const r = planCommand(text);
    if (!r.plan) return false;
    const onlySmartClick = r.plan.steps.length > 0 && r.plan.steps.every((st) => st.kind === 'smartClick');
    return !(onlySmartClick && r.confidence <= 0.8);
  } catch (_err) {
    return false;
  }
}

function isCommandLike(text: string): boolean {
  if (hasDefinitePlan(text)) return true;
  // These are handled outside the planner by the app.
  return /^(?:quit|stop|pause|resume|teach)\b/i.test(text);
}

const POLITE_WORDS = new Set(['please', 'kindly', 'now', 'thanks', 'thank', 'you', 'ok', 'okay']);

function repairFixedPhrases(s: string): { text: string; changed: boolean; notes: string[] } {
  let text = s;
  const notes: string[] = [];
  const apply = (re: RegExp, to: string, note: string) => {
    const next = text.replace(re, to);
    if (next !== text) {
      text = next;
      if (!notes.includes(note)) notes.push(note);
    }
  };
  const site = normalizeSiteNames(text);
  if (site.changed) {
    text = site.text;
    notes.push('site name');
  }
  // Click homophones first, then compound buttons.
  apply(/\bclique\b|\bclik\b|\bklick\b/gi, 'click', 'click');
  // "quick on wiki" is a common mishearing of "click on wiki".
  apply(
    /^(\s*(?:(?:hey|hi|hello|ok|okay)[,\s]+(?:parachute|computer)[,\s]*|parachute[,\s]+|(?:please|kindly)[,\s]+|(?:can|could|would|will)\s+you\s+(?:please\s+)?)*)(?:quick|quik)\s+on\b/i,
    '$1click on',
    'click on',
  );
  apply(/\bwrite\s+click\b|\brite\s+click\b/gi, 'right click', 'right click');
  apply(/\brite\b/gi, 'right', 'right');
  apply(/\bgo\s+too\b|\bgo\s+2\b/gi, 'go to', 'go to');
  apply(/^(got\s+to)\b/i, 'go to', 'go to');
  apply(/\bgoto\b/gi, 'go to', 'go to');
  apply(/^opened\s+/i, 'open ', 'open');
  apply(/\bscreem\b|\bscrean\b/gi, 'screen', 'screen');
  apply(/\bwhats\b/gi, "what's", 'whats');
  // Known confused verbs in command position.
  apply(/^(?:clack|clock)\s+on\b/i, 'click on', 'click on');
  apply(/^(?:serch|surch)\b/i, 'search', 'search');
  apply(/^(?:dubble)\s+click\b/i, 'double click', 'double click');

  // Spoken hesitation fillers after an action verb: "click, hold on projects."
  // becomes "click projects.". A pause comma is required so a real label such
  // as "Hold On button" is not rewritten. Payload commands (type/search/play)
  // and standalone stop phrases such as "hold on" are never touched.
  {
    const fillerRe =
      /^((?:(?:hey|hi|hello|ok|okay)[,\s]+(?:parachute|computer)[,\s]*|parachute[,\s]+|(?:please|kindly)[,\s]+|(?:can|could|would|will)\s+you\s+(?:please\s+)?)*(?:double[- ]?click|right[- ]?click|left[- ]?click|click|tap|press|select|hit|find|locate)\b)(?:\s*,\s*)(?:(?:um+|uh+|erm?|ah+|hmm+|hold on|hang on|wait a (?:second|minute|moment)|one moment)\b\s*,?\s*)+(\S[\s\S]*)$/i;
    const cleanSegment = (seg: string): string => {
      const m = seg.match(fillerRe);
      if (!m) return seg;
      const rest = m[2].trim();
      // Never reduce a label to a bare UI role word such as "button".
      if (/^(?:button|link|tab|icon|menu|item|option)$/i.test(rest.replace(/[.!?]+$/, ''))) return seg;
      return `${m[1]} ${rest}`;
    };
    const parts = text.split(/(\s+(?:and\s+)?then\s+)/i);
    let fillerChanged = false;
    for (let i = 0; i < parts.length; i += 2) {
      const cleaned = cleanSegment(parts[i]);
      if (cleaned !== parts[i]) {
        parts[i] = cleaned;
        fillerChanged = true;
      }
    }
    if (fillerChanged) {
      text = parts.join('');
      notes.push('filler');
    }
  }

  // First word fuzzy repair: only a phrase that is not already a definite command,
  // only with a real argument tail, and only when the repaired phrase is a real command.
  const m = text.match(/^([A-Za-z']+)(\b[\s\S]*)$/);
  if (m) {
    const word = m[1];
    const low = normText(word);
    const rest = m[2];
    const tailWords = normText(rest).split(' ').filter(Boolean);
    const realTail = tailWords.some((w) => !POLITE_WORDS.has(w));
    if (low && realTail && low.length >= 4 && !KNOWN_COMMAND_WORDS.has(low) && !isSiteAliasToken(low) && !hasDefinitePlan(text)) {
      let best: { head: string; score: number } | null = null;
      for (const head of COMMAND_HEADS) {
        if (head.length < 3) continue;
        const lenDiff = Math.abs(low.length - head.length);
        if (lenDiff > 2) continue;
        const dist = levenshtein(low, head);
        const sim = 1 - dist / Math.max(low.length, head.length);
        const sameSound =
          low.length >= 5 && head.length >= 4 && low[0] === head[0] && phoneticKey(low) === phoneticKey(head);
        const transposed =
          low.length >= 4 &&
          low.length === head.length &&
          low[0] === head[0] &&
          low.split('').sort().join('') === head.split('').sort().join('');
        const nearSpelling = dist <= 1 && sim >= 0.8;
        const nearSound = (sameSound || transposed) && dist <= 2;
        if (!nearSpelling && !nearSound) continue;
        if (!best || sim > best.score) best = { head, score: sim };
      }
      if (best) {
        const candidate = best.head + rest;
        if (isCommandLike(candidate)) {
          text = candidate;
          notes.push(`first word "${word}" -> "${best.head}"`);
        }
      }
    }
  }

  // Site-name fuzzy repair only where a site name belongs: the first word, after
  // "go to", "open", "launch", "start", "search", "find", "play", "on" or "in".
  // Search arguments and object labels are never touched.
  const tokens = text.split(' ');
  const lowered = tokens.map((t) => normText(t.replace(/[^A-Za-z0-9']/g, '')));
  const sitePositions = new Set<number>();
  if (tokens.length) sitePositions.add(0);
  for (let i = 0; i + 1 < tokens.length; i++) {
    const w = lowered[i];
    if (w === 'on' || w === 'in' || w === 'open' || w === 'launch' || w === 'start' || w === 'search' || w === 'find' || w === 'play') {
      sitePositions.add(i + 1);
    }
    if (w === 'to' && i > 0 && lowered[i - 1] === 'go') sitePositions.add(i + 1);
  }
  let siteChanged = false;
  for (let i = 0; i < tokens.length; i++) {
    if (!sitePositions.has(i)) continue;
    const rawTok = tokens[i];
    const bare = rawTok.replace(/[^A-Za-z0-9']/g, '');
    const low = normText(bare);
    if (low.length < 4 || KNOWN_COMMAND_WORDS.has(low) || isSiteAliasToken(low)) continue;
    let best: { alias: string; score: number } | null = null;
    for (const alias of SITE_REPAIR_WORDS) {
      if (alias.length < 4 || Math.abs(low.length - alias.length) > 2) continue;
      const score = spellSimilarity(low, alias);
      if (score < 0.8) continue;
      const sameSound = low[0] === alias[0] && phoneticKey(low) === phoneticKey(alias);
      if (score < 0.86 && !(sameSound && score >= 0.8)) continue;
      if (!best || score > best.score) best = { alias, score };
    }
    if (best) {
      tokens[i] = rawTok.replace(bare, best.alias);
      siteChanged = true;
    }
  }
  if (siteChanged) {
    text = tokens.join(' ');
    notes.push('site name');
  }
  return { text, changed: text !== s, notes };
}

/* ---------------- Context-based repair against visible screen words ---------------- */

const SKIP_VOCAB = new Set([
  'the', 'and', 'for', 'with', 'from', 'this', 'that', 'these', 'those', 'you', 'your', 'are', 'was',
  'were', 'have', 'has', 'had', 'not', 'but', 'can', 'will', 'all', 'any', 'its', 'our', 'out',
  'button', 'link', 'tab', 'icon', 'page', 'screen', 'click', 'double', 'right', 'left', 'open',
  'go', 'find', 'press', 'type', 'scroll', 'show', 'read', 'verify', 'check', 'select', 'tap',
  'please', 'okay',
]);

function tokenize(text: string): string[] {
  return String(text || '').match(/[A-Za-z0-9][A-Za-z0-9'-]*/g) || [];
}

function buildVocab(ctx: TranscriptContext): Map<string, string> {
  const vocab = new Map<string, string>();
  const add = (phrase: string) => {
    for (const tok of tokenize(phrase)) {
      const clean = tok.replace(/^[-']+|[-']+$/g, '');
      const n = normText(clean);
      if (n.length < 3 || SKIP_VOCAB.has(n) || isSiteAliasToken(n)) continue;
      if (!vocab.has(n)) vocab.set(n, clean);
    }
  };
  for (const name of ctx.accessibleNames || []) add(name);
  for (const phrase of ctx.ocrWords || []) add(phrase);
  for (const line of ctx.ocrLines || []) add(line);
  for (const phrase of ctx.skillPhrases || []) add(phrase);
  return vocab;
}

function extractTargetSpan(text: string): { prefix: string; target: string; suffix: string; search?: boolean } | null {
  const lead =
    /^((?:(?:hey|hi|hello|ok|okay)[,\s]+(?:parachute|computer)[,\s]*|parachute[,\s]+|(?:please|kindly)[,\s]+|(?:can|could|would|will)\s+you\s+(?:please\s+)?)*)(.*)$/i;
  const lm = text.match(lead);
  const leadLen = lm ? text.length - lm[2].length : 0;
  const rest = (lm ? lm[2] : text).trim();
  const restStart = leadLen + (lm ? lm[2].length - lm[2].trimStart().length : text.length - text.trimStart().length);
  const textBeforeRest = text.slice(0, restStart);

  // Search queries: repair only the query words and keep the command and site.
  const searchPatterns: RegExp[] = [
    /^((?:go\s+to|open|launch)\s+.+?\s+and\s+(?:search(?:\s+for)?|look\s+(?:up|for)|find|play)\s+)(.+)$/i,
    /^(.+?\s+search(?:ing)?(?:\s+for)?\s+)(.+)$/i,
    /^((?:search|look\s+(?:up|for)|find)\s+.+?\s+for\s+)(.+)$/i,
  ];
  for (const re of searchPatterns) {
    const m = rest.match(re);
    if (m && m[2] && m[2].trim()) {
      return { prefix: textBeforeRest + m[1], target: m[2].trim(), suffix: '', search: true };
    }
  }
  // "play jazz on youtube", "search for zebras on youtube", "find cats in reddit":
  // the query is the target and the trailing "on/in <site>" stays as the suffix.
  const siteSearch = rest.match(
    /^((?:search(?:ing)?(?:\s+for)?|look\s+(?:up|for)|find|play)\s+)(.+?)(\s+(?:on|in)\s+.+)$/i,
  );
  if (siteSearch && siteSearch[2] && siteSearch[2].trim()) {
    return {
      prefix: textBeforeRest + siteSearch[1],
      target: siteSearch[2].trim(),
      suffix: siteSearch[3] || '',
      search: true,
    };
  }
  const webSearch = rest.match(
    /^((?:search(?:\s+(?:the\s+)?web)?(?:\s+online)?(?:\s+for)?|google|look\s+up|web\s+search(?:\s+for)?)\s+)(.+)$/i,
  );
  if (webSearch && webSearch[2] && webSearch[2].trim()) {
    return { prefix: textBeforeRest + webSearch[1], target: webSearch[2].trim(), suffix: '', search: true };
  }

  const patterns: RegExp[] = [
    /^(?:(?:double[- ]?click|right[- ]?click|left[- ]?click)\s+(?:on\s+)?|(?:click|tap|press|select|hit)\s+(?:on\s+)?)(.+)$/i,
    /^(?:find|locate|point\s+(?:me\s+)?(?:to|at)|show\s+me\s+where(?:\s+is)?|where\s+(?:is|are))\s+(.+)$/i,
    /^(?:go\s+to|open|launch|start|run)\s+(.+)$/i,
    /^(?:switch(?:\s+over)?\s+to|focus(?:\s+on)?|bring\s+up|activate|jump\s+to)\s+(.+)$/i,
  ];
  for (const re of patterns) {
    const m = rest.match(re);
    if (m && m[1].trim()) {
      const rawTarget = m[1].trim();
      const roleMatch = rawTarget.match(/^(.*?)(\s+(?:button|link|tab|icon|option|menu|item))$/i);
      const target = roleMatch ? roleMatch[1].trim() : rawTarget;
      const suffix = roleMatch ? roleMatch[2] : '';
      // Keep everything that came before the target, including the command verb.
      const beforeTarget = m[0].slice(0, m[0].length - m[1].length);
      if (target) return { prefix: textBeforeRest + beforeTarget, target, suffix };
    }
  }
  // Bare short labels, such as "projects".
  const words = rest.split(/\s+/).filter(Boolean);
  if (words.length >= 1 && words.length <= 4 && !/\b(?:search|type|write|play|scroll|wait|press|help|stop|quit|pause|resume|teach|what|how|why)\b/i.test(rest)) {
    return { prefix: textBeforeRest, target: rest, suffix: '' };
  }
  return null;
}

/* Clear speech-model splits in search queries: "z-bros" and "z bros" are heard
   instead of "zebras". Only a search query is repaired, never a click label. */
function repairFixedSearchWords(input: string): { text: string; changed: boolean; notes: string[] } {
  const span = extractTargetSpan(input);
  if (!span || !span.search) return { text: input, changed: false, notes: [] };
  const before = span.target;
  const target = before
    .replace(/\bz(?:ee)?[\s-]?bros\b|\bzebros\b/gi, 'zebras')
    .replace(/\bzebers?\b|\bzebres\b|\bzebrus\b/gi, 'zebras');
  if (target === before) return { text: input, changed: false, notes: [] };
  return {
    text: `${span.prefix}${target}${span.suffix}`,
    changed: true,
    notes: [`"${before}" -> "${target}"`],
  };
}

function repairTargetWithVocab(target: string, vocab: Map<string, string>): { target: string; notes: string[] } {
  const notes: string[] = [];
  const tokens = target.split(/(\s+)/);
  let changed = false;
  for (let i = 0; i < tokens.length; i += 2) {
    const rawTok = tokens[i];
    const bare = rawTok.replace(/[^A-Za-z0-9']/g, '');
    const low = normText(bare);
    if (low.length < 3 || SKIP_VOCAB.has(low) || KNOWN_COMMAND_WORDS.has(low) || isSiteAliasToken(low)) continue;
    if (vocab.has(low)) continue;
    let best: { token: string; score: number } | null = null;
    for (const [normTok, original] of vocab) {
      const score = spellSimilarity(low, normTok);
      if (score < 0.82) continue;
      // Require a strong match: same first letter or a one-letter spelling change.
      if (low[0] !== normTok[0] && levenshtein(low, normTok) > 1) continue;
      if (!best || score > best.score) best = { token: original, score };
    }
    if (best && best.score >= 0.82) {
      tokens[i] = rawTok.replace(bare, best.token);
      notes.push(`"${bare}" -> "${best.token}"`);
      changed = true;
    }
  }
  return { target: changed ? tokens.join('') : target, notes };
}

export function repairTranscriptWithContext(text: string, ctx: TranscriptContext): TranscriptFixResult {
  const raw = text;
  const vocab = buildVocab(ctx);
  const fixes: string[] = [];
  let next = text;
  if (vocab.size) {
    const span = extractTargetSpan(text);
    if (span) {
      const repaired = repairTargetWithVocab(span.target, vocab);
      if (repaired.notes.length) {
        next = `${span.prefix}${repaired.target}${span.suffix}`;
        fixes.push(...repaired.notes);
      }
    }
  }
  return { raw, text: next, changed: next !== raw, fixes };
}

/* Main entry: tidy, fix clear homophones and site names, then optionally use screen context. */
export function correctTranscript(raw: string, ctx?: TranscriptContext): TranscriptFixResult {
  const tidy = tidyText(raw);
  const fixed = repairFixedPhrases(tidy);
  let text = fixed.text.trim();
  const fixes = [...fixed.notes];
  if (ctx) {
    const withContext = repairTranscriptWithContext(text, ctx);
    if (withContext.changed) {
      text = withContext.text;
      fixes.push(...withContext.fixes);
    }
  }
  const searchFix = repairFixedSearchWords(text);
  if (searchFix.changed) {
    text = searchFix.text;
    fixes.push(...searchFix.notes);
  }
  return { raw, text, changed: text !== tidy, fixes };
}
