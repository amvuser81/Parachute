import type { ReaderLine, ReaderResult, ReaderWord } from './native';

export type ReaderHit = { text: string; x: number; y: number; w: number; h: number };

export const TARGET_CONFIDENCE = 0.8;

export const normText = (s: string) =>
  s
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim();

export const secsOf = (ms?: number) => ((ms ?? 0) / 1000).toFixed(2);

export const clip = (s: string, n: number) => (s.length > n ? `${s.slice(0, n)}…` : s);

export const uniqueLines = (lines: { text?: string }[]): string[] => {
  const out: string[] = [];
  for (const l of lines || []) {
    const t = (l.text || '').trim();
    if (t.length >= 2 && !out.includes(t)) out.push(t);
  }
  return out;
};

export interface ReaderMatch {
  hit: ReaderHit | null;
  confidence: number;
  threshold: number;
  reason: string;
  lineText?: string;
  candidates: number;
}

function editDistance(a: string, b: string): number {
  if (a === b) return 0;
  if (!a.length) return b.length;
  if (!b.length) return a.length;
  let prev = new Array<number>(b.length + 1);
  let cur = new Array<number>(b.length + 1);
  for (let j = 0; j <= b.length; j++) prev[j] = j;
  for (let i = 1; i <= a.length; i++) {
    cur[0] = i;
    for (let j = 1; j <= b.length; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + cost);
    }
    const t = prev;
    prev = cur;
    cur = t;
  }
  return prev[b.length];
}

export function tokenConfidence(q: string, w: string): number {
  if (!q || !w) return 0;
  if (q === w) return 1;
  if (q.length >= 3 && w.length >= 3 && (w.includes(q) || q.includes(w))) {
    // A whole word inside a longer word (or the reverse), for example "save" vs "savechanges".
    return 0.82 + 0.12 * (Math.min(q.length, w.length) / Math.max(q.length, w.length));
  }
  const d = editDistance(q, w);
  return Math.max(0, 1 - d / Math.max(q.length, w.length));
}

function boxOf(group: ReaderWord[]): ReaderHit {
  const x = Math.min(...group.map((g) => g.x));
  const y = Math.min(...group.map((g) => g.y));
  const x2 = Math.max(...group.map((g) => g.x + g.w));
  const y2 = Math.max(...group.map((g) => g.y + g.h));
  return { text: group.map((g) => g.text).join(' '), x, y, w: x2 - x, h: y2 - y };
}

type LooseLine = { text?: string; words?: ReaderWord[]; x?: number; y?: number; w?: number; h?: number };

function lineWords(line: LooseLine): ReaderWord[] {
  if (line.words && line.words.length) return line.words;
  const t = (line.text || '').trim();
  if (!t) return [];
  if (typeof line.x !== 'number' || typeof line.y !== 'number' || typeof line.w !== 'number' || typeof line.h !== 'number') return [];
  return [{ text: t, x: line.x, y: line.y, w: line.w, h: line.h }];
}

/*
 * Find a word or run of words on one OCR line and return its box plus an internal
 * confidence score (0 to 1). Exact matches score 1.0. A standalone label beats the
 * same word inside a longer sentence, so a "Save" button wins over "then save your
 * work" on the same screen.
 */
export function matchReaderWordsDetailed(lines: Pick<ReaderLine, 'text' | 'words'>[], query: string): ReaderMatch {
  const qWords = normText(query).split(' ').filter(Boolean);
  const q = qWords.join(' ');
  if (!q || !lines || !lines.length) {
    return { hit: null, confidence: 0, threshold: TARGET_CONFIDENCE, reason: 'empty query or screen', candidates: 0 };
  }
  let best: { hit: ReaderHit; confidence: number; rank: number; lineText: string; reason: string } | null = null;
  let bestAny = 0;
  let candidates = 0;
  for (const line of lines) {
    const words = lineWords(line as ReaderLine);
    if (!words.length) continue;
    const norm = words.map((w) => normText(w.text));
    const lineText = (line.text || words.map((w) => w.text).join(' ')).trim();
    const standalone = words.length === qWords.length;
    const sentencePenalty = words.length > qWords.length + 2 ? 0.006 : 0;
    const consider = (group: ReaderWord[], confidence: number, extraPenalty = 0) => {
      const clamped = Math.max(0, Math.min(1, confidence));
      if (clamped > bestAny) bestAny = clamped;
      if (clamped >= TARGET_CONFIDENCE) candidates++;
      const rank = clamped + (standalone ? 0.012 : 0) - sentencePenalty - extraPenalty;
      const hit = boxOf(group);
      const reason = clamped >= 0.999 ? (standalone ? 'exact label match' : 'exact word match') : 'close match';
      if (!best || rank > best.rank || (Math.abs(rank - best.rank) < 0.0001 && clamped > best.confidence)) {
        best = { hit, confidence: clamped, rank, lineText, reason };
      }
    };

    // Contiguous windows of the same number of words as the query.
    if (words.length >= qWords.length) {
      for (let i = 0; i + qWords.length <= words.length; i++) {
        const sims = qWords.map((qw, k) => tokenConfidence(qw, norm[i + k]));
        const confidence = sims.reduce((a, b) => a + b, 0) / sims.length;
        consider(words.slice(i, i + qWords.length), confidence);
      }
    }

    // Non-contiguous match on the same line: OCR sometimes splits a label across a gap.
    if (qWords.length > 1 && words.length > qWords.length) {
      const used = new Set<number>();
      const picked: number[] = [];
      const sims: number[] = [];
      for (const qw of qWords) {
        let bestIdx = -1;
        let bestSim = -1;
        for (let j = 0; j < words.length; j++) {
          if (used.has(j)) continue;
          const s = tokenConfidence(qw, norm[j]);
          if (s > bestSim) {
            bestSim = s;
            bestIdx = j;
          }
        }
        if (bestIdx >= 0) {
          used.add(bestIdx);
          picked.push(bestIdx);
          sims.push(bestSim);
        }
      }
      if (picked.length === qWords.length) {
        const avg = sims.reduce((a, b) => a + b, 0) / sims.length;
        if (avg >= TARGET_CONFIDENCE) {
          picked.sort((a, b) => a - b);
          consider(
            picked.map((i) => words[i]),
            avg * 0.93,
            0.004,
          );
        }
      }
    }
  }
  if (!best) {
    return { hit: null, confidence: bestAny, threshold: TARGET_CONFIDENCE, reason: 'no text candidate on screen', candidates: 0 };
  }
  const chosen: { hit: ReaderHit; confidence: number; rank: number; lineText: string; reason: string } = best;
  if (chosen.confidence < TARGET_CONFIDENCE) {
    return {
      hit: null,
      confidence: chosen.confidence,
      threshold: TARGET_CONFIDENCE,
      reason: `best match below confidence threshold (${chosen.confidence.toFixed(2)} < ${TARGET_CONFIDENCE})`,
      lineText: chosen.lineText,
      candidates,
    };
  }
  return {
    hit: chosen.hit,
    confidence: Math.min(1, chosen.confidence),
    threshold: TARGET_CONFIDENCE,
    reason: chosen.reason,
    lineText: chosen.lineText,
    candidates,
  };
}

// Backwards-compatible wrapper used by callers that only need the hit.
export function matchReaderWords(lines: Pick<ReaderLine, 'text' | 'words'>[], query: string): ReaderHit | null {
  return matchReaderWordsDetailed(lines, query).hit;
}

export interface PointWord {
  text: string;
  lineText: string;
  x: number;
  y: number;
  w: number;
  h: number;
  distance: number;
}

// Find the OCR word nearest to a screen pixel. Used by teach mode to label recorded clicks.
export function wordAtPoint(lines: LooseLine[], px: number, py: number, tolerance = 26): PointWord | null {
  let best: PointWord | null = null;
  for (const line of lines || []) {
    const words = lineWords(line);
    if (!words.length) continue;
    const lineText = (line.text || words.map((w) => w.text).join(' ')).trim();
    for (const w of words) {
      const t = (w.text || '').trim();
      if (!t) continue;
      const dx = px < w.x ? w.x - px : px > w.x + w.w ? px - (w.x + w.w) : 0;
      const dy = py < w.y ? w.y - py : py > w.y + w.h ? py - (w.y + w.h) : 0;
      const distance = Math.sqrt(dx * dx + dy * dy);
      const limit = tolerance + Math.min(w.w, w.h) / 3;
      if (distance <= limit && (!best || distance < best.distance)) {
        best = { text: t, lineText, x: w.x, y: w.y, w: w.w, h: w.h, distance };
      }
    }
  }
  return best;
}

export function describeReader(r: ReaderResult, secs: string): string {
  const wins = r.windows || [];
  const front = wins.find((w) => w.front) || wins[0];
  const out: string[] = [];
  if (front) out.push(`Front window: "${clip(front.title, 64)}"${front.app ? ` (${front.app})` : ''} — ${front.w}×${front.h}`);
  const texts = uniqueLines(r.lines || []);
  if (texts.length) {
    const shown = texts.slice(0, 8).map((t) => `"${clip(t, 50)}"`);
    out.push(`Text on screen (${texts.length} lines): ${shown.join(', ')}${texts.length > 8 ? ', …' : ''}`);
  } else {
    out.push('No readable text is visible on the screen.');
  }
  const others = wins
    .filter((w) => w !== front)
    .slice(0, 4)
    .map((w) => `"${clip(w.title, 48)}"`);
  if (others.length) out.push(`Other open windows: ${others.join(', ')}`);
  return `${out.join('\n')}\n\n(Read in ${secs} s.)`;
}
