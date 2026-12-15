import type { ReaderLine, ReaderResult, ReaderWord } from './native';

export type ReaderHit = { text: string; x: number; y: number; w: number; h: number };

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

// Find a word or a run of words on one OCR line and return its bounding box.
export function matchReaderWords(lines: Pick<ReaderLine, 'text' | 'words'>[], query: string): ReaderHit | null {
  const qWords = normText(query).split(' ').filter(Boolean);
  const q = qWords.join(' ');
  if (!q) return null;
  let exact: ReaderHit | null = null;
  let loose: ReaderHit | null = null;
  const box = (group: ReaderWord[]): ReaderHit => {
    const x = Math.min(...group.map((g) => g.x));
    const y = Math.min(...group.map((g) => g.y));
    const x2 = Math.max(...group.map((g) => g.x + g.w));
    const y2 = Math.max(...group.map((g) => g.y + g.h));
    return { text: group.map((g) => g.text).join(' '), x, y, w: x2 - x, h: y2 - y };
  };
  for (const line of lines) {
    const words = line.words || [];
    if (!words.length) continue;
    const norm = words.map((w) => normText(w.text));
    // Exact match first: the whole phrase on one line, or one whole word.
    if (!exact && qWords.length > 1) {
      for (let i = 0; i + qWords.length <= words.length; i++) {
        if (qWords.every((qw, k) => norm[i + k] === qw)) {
          exact = box(words.slice(i, i + qWords.length));
          break;
        }
      }
    }
    if (!exact && qWords.length === 1) {
      const i = norm.indexOf(q);
      if (i >= 0) exact = words[i];
    }
    if (exact) break;
    // Fall back to a close match: part of a word, or most words of the phrase.
    if (loose) continue;
    if (qWords.length === 1) {
      if (q.length >= 3) {
        const i = norm.findIndex((n) => n && (n.includes(q) || (n.length >= 3 && q.includes(n))));
        if (i >= 0) loose = words[i];
      }
    } else {
      const pick = words.filter((_, k) => qWords.some((qw) => norm[k] === qw || (qw.length >= 4 && norm[k].includes(qw))));
      if (pick.length && qWords.every((qw) => norm.some((n) => n === qw || (qw.length >= 4 && n.includes(qw))))) {
        loose = box(pick);
      }
    }
  }
  return exact || loose;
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
