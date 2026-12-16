import type { ReaderLine, ReaderResult, ReaderWord } from './native';

export type ReaderHit = { text: string; x: number; y: number; w: number; h: number };

export const TARGET_CONFIDENCE = 0.8;
export const OCR_AGREEMENT_THRESHOLD = 0.8;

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

// Keep the first line box for each distinct text so screen answers can check and
// show the same lines with their original screen positions.
export function uniqueLineItems<T extends { text?: string; x?: number; y?: number; w?: number; h?: number }>(lines: T[] | undefined, limit = 9999): T[] {
  const out: T[] = [];
  const seen = new Set<string>();
  for (const l of lines || []) {
    const t = (l.text || '').trim();
    if (t.length < 2 || seen.has(t)) continue;
    seen.add(t);
    out.push(l);
    if (out.length >= limit) break;
  }
  return out;
}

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
  if (q.length >= 3 && w.length >= 3 && (w.startsWith(q) || q.startsWith(w))) {
    // A prefix inside a longer word (or the reverse), for example "save" vs "savechanges".
    // Suffix-only overlaps such as "right" inside "alrighty" are not a match.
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

type QueryGroup = { group: ReaderWord[]; confidence: number };

// Find every run of words in one short OCR line that can match a query.
// Position-aware callers can pick the best run inside the expected target box.
function queryMatchGroups(words: ReaderWord[], qWords: string[]): QueryGroup[] {
  if (!words.length || !qWords.length) return [];
  const norm = words.map((w) => normText(w.text));
  const out: QueryGroup[] = [];
  if (words.length >= qWords.length) {
    for (let i = 0; i + qWords.length <= words.length; i++) {
      const sims = qWords.map((qw, k) => tokenConfidence(qw, norm[i + k]));
      out.push({
        group: words.slice(i, i + qWords.length),
        confidence: sims.reduce((a, b) => a + b, 0) / sims.length,
      });
    }
  }
  if (qWords.length > 1 && words.length > qWords.length) {
    // OCR can split a label into pieces in the crop; accept a non-adjacent match with a small penalty.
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
      const raw = sims.reduce((a, b) => a + b, 0) / sims.length;
      if (raw >= TARGET_CONFIDENCE) {
        picked.sort((a, b) => a - b);
        out.push({ group: picked.map((i) => words[i]), confidence: raw * 0.93 });
      }
    }
  }
  return out;
}

function bestQueryGroup(words: ReaderWord[], qWords: string[]): QueryGroup | null {
  let best: QueryGroup | null = null;
  for (const group of queryMatchGroups(words, qWords)) {
    if (!best || group.confidence > best.confidence) best = group;
  }
  return best;
}

// How much of the first reading the second reading covers, ignoring extra crop text.
function textCoverage(primary: string, secondary: string): number {
  const a = normText(primary);
  const b = normText(secondary);
  if (!a || !b) return 0;
  return Math.max(0, Math.min(1, b.length / a.length));
}

// Score how well a query appears in a short block of text from the second OCR pass.
export function queryTextConfidence(query: string, text: string): number {
  const qWords = normText(query).split(' ').filter(Boolean);
  const words = normText(text)
    .split(' ')
    .filter(Boolean)
    .map((t, i) => ({ text: t, x: i, y: 0, w: 0, h: 0 }));
  return Math.max(0, Math.min(1, bestQueryGroup(words, qWords)?.confidence ?? 0));
}

// Compare the first and second OCR readings of the same area. A crop can contain
// a neighbouring character or word, so containment counts almost as high as an exact match.
export function textAgreement(primary: string, secondary: string): number {
  const a = normText(primary);
  const b = normText(secondary);
  if (!a || !b) return 0;
  if (a === b) return 1;
  let best = 0;
  if (b.includes(a) || a.includes(b)) {
    const shorter = Math.min(a.length, b.length);
    const longer = Math.max(a.length, b.length);
    best = 0.82 + 0.18 * (shorter / longer);
  }
  const d = editDistance(a, b);
  const editSim = 1 - d / Math.max(a.length, b.length);
  const aTokens = a.split(' ');
  const bTokens = b.split(' ');
  const used = new Set<number>();
  let overlap = 0;
  for (const t of aTokens) {
    const j = bTokens.findIndex((bt, idx) => !used.has(idx) && (bt === t || tokenConfidence(t, bt) >= TARGET_CONFIDENCE));
    if (j >= 0) {
      used.add(j);
      overlap++;
    }
  }
  const dice = (2 * overlap) / (aTokens.length + bTokens.length);
  // One reading can be a subset of the other with extra words between its tokens
  // (for example a query that matched non-adjacent words on a line).
  const orderedCoverage = (from: string[], to: string[]): number => {
    let j = 0;
    for (const t of from) {
      let found = false;
      while (j < to.length) {
        const cand = to[j++];
        if (cand === t || tokenConfidence(t, cand) >= TARGET_CONFIDENCE) {
          found = true;
          break;
        }
      }
      if (!found) return 0;
    }
    return 0.82 + 0.18 * (from.length / to.length);
  };
  const coverage = Math.max(orderedCoverage(aTokens, bTokens), orderedCoverage(bTokens, aTokens));
  return Math.max(0, Math.min(1, Math.max(best, editSim, dice, coverage)));
}

export interface OcrCheck {
  status: 'confirmed' | 'mismatch' | 'unavailable';
  agreement: number;
  secondaryConfidence: number;
  confidence: number;
  secondaryText: string;
  reason: string;
}

export interface OcrRect {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface OcrVerifyInput {
  primaryText: string;
  secondaryText: string;
  primaryConfidence?: number;
  /** Target query. Omit for a whole-line check. */
  query?: string;
  /** First-pass box. Position checks need it, and whole-line checks require it. */
  primaryHit?: OcrRect;
  /** Second-pass lines with word boxes. */
  secondaryLines?: Pick<ReaderLine, 'text' | 'words'>[];
}

function rectOverlapRatio(a: OcrRect, b: OcrRect): number {
  const ix = Math.max(0, Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x));
  const iy = Math.max(0, Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y));
  const smaller = Math.min(a.w * a.h, b.w * b.h);
  return smaller > 0 ? (ix * iy) / smaller : 0;
}

function centerInside(inner: OcrRect, outer: OcrRect, margin: number): boolean {
  const cx = inner.x + inner.w / 2;
  const cy = inner.y + inner.h / 2;
  return cx >= outer.x - margin && cx <= outer.x + outer.w + margin && cy >= outer.y - margin && cy <= outer.y + outer.h + margin;
}

// Collect the second-pass words on the same visual row as the first target box.
// OCR can split a wide row into two lines, so merge every overlapping row and sort by x.
function rowWordsNearHit(lines: Pick<ReaderLine, 'text' | 'words'>[], hit: OcrRect): ReaderWord[] {
  const rowWords: ReaderWord[] = [];
  for (const line of lines || []) {
    const words = line.words || [];
    if (!words.length) continue;
    const lb = boxOf(words);
    const overlapY = Math.min(lb.y + lb.h, hit.y + hit.h) - Math.max(lb.y, hit.y);
    const minH = Math.min(lb.h, hit.h);
    if (overlapY >= Math.max(2, minH * 0.35)) rowWords.push(...words);
  }
  rowWords.sort((a, b) => a.x - b.x || a.y - b.y);
  return rowWords;
}

function positionOf(box: OcrRect, target: OcrRect | undefined): { ok: boolean; overlap: number } {
  if (!target) return { ok: false, overlap: 0 };
  const margin = Math.max(5, Math.round(Math.min(target.w, target.h) * 0.5));
  const overlap = rectOverlapRatio(box, target);
  return { ok: overlap >= 0.15 || centerInside(box, target, margin), overlap };
}

// Decide whether a second OCR pass confirms the first reading. When a query is
// given, the matched words must sit at the first target box before an action can
// run. Without a query, the whole line and its row words must agree and cover
// enough of the first reading. Both modes share the same thresholds, position
// check and result shape.
export function verifyReaderReading(input: OcrVerifyInput): OcrCheck {
  const primaryText = input.primaryText || '';
  const query = input.query;
  const wholeLine = query === undefined;
  const primaryConfidence = input.primaryConfidence ?? 1;
  const primaryHit = input.primaryHit;
  const secondaryLines = input.secondaryLines || [];
  const clean = (input.secondaryText || '').trim();
  const queryWords = wholeLine ? [] : normText(query ?? '').split(' ').filter(Boolean);
  const agreement = textAgreement(primaryText, clean);
  const coverage = textCoverage(primaryText, clean);
  const rowWords = primaryHit ? rowWordsNearHit(secondaryLines, primaryHit) : [];
  const rowText = wholeLine ? rowWords.map((w) => w.text).join(' ') : '';
  const rowAgreement = wholeLine && rowWords.length ? textAgreement(primaryText, rowText) : 0;
  const rowCoverage = wholeLine && rowWords.length ? textCoverage(primaryText, rowText) : 0;
  const secondaryConfidence = wholeLine ? rowAgreement : queryTextConfidence(query ?? '', clean);
  let confidence = wholeLine
    ? Math.max(0, Math.min(1, primaryConfidence, agreement, rowAgreement, coverage, rowCoverage))
    : Math.max(0, Math.min(1, primaryConfidence, secondaryConfidence, agreement));
  const mismatch = (reason: string, conf = confidence): OcrCheck => ({
    status: 'mismatch',
    agreement,
    secondaryConfidence,
    confidence: conf,
    secondaryText: clean,
    reason,
  });

  if (!clean) return mismatch('second OCR pass found no matching text', 0);

  if (wholeLine) {
    if (coverage < OCR_AGREEMENT_THRESHOLD) {
      return mismatch(`second OCR pass read too little of the line (coverage ${coverage.toFixed(2)} < ${OCR_AGREEMENT_THRESHOLD})`);
    }
    if (agreement < OCR_AGREEMENT_THRESHOLD) {
      return mismatch(`second OCR pass disagreed with the first (agreement ${agreement.toFixed(2)} < ${OCR_AGREEMENT_THRESHOLD})`);
    }
    if (!rowWords.length) return mismatch('second OCR pass could not locate words in the target line', 0);
    if (rowCoverage < OCR_AGREEMENT_THRESHOLD) {
      return mismatch(`second OCR pass found too little of the target line (coverage ${rowCoverage.toFixed(2)} < ${OCR_AGREEMENT_THRESHOLD})`);
    }
    if (rowAgreement < OCR_AGREEMENT_THRESHOLD) {
      return mismatch(`second OCR pass read different text in the target line (agreement ${rowAgreement.toFixed(2)} < ${OCR_AGREEMENT_THRESHOLD})`);
    }
    const rowPosition = positionOf(boxOf(rowWords), primaryHit);
    if (!rowPosition.ok) {
      return mismatch(`second OCR pass matched the line outside the first line area (overlap ${rowPosition.overlap.toFixed(2)})`, 0);
    }
  } else {
    if (secondaryConfidence < TARGET_CONFIDENCE) {
      return mismatch(`second OCR pass read "${clip(clean, 48)}" (match ${secondaryConfidence.toFixed(2)} < ${TARGET_CONFIDENCE})`);
    }
    if (agreement < OCR_AGREEMENT_THRESHOLD) {
      return mismatch(`second OCR pass disagreed with the first (agreement ${agreement.toFixed(2)} < ${OCR_AGREEMENT_THRESHOLD})`);
    }
    if (primaryHit && !secondaryLines.length) {
      return mismatch('second OCR pass returned no word positions', 0);
    }
    if (secondaryLines.length) {
      const groups: QueryGroup[] = [];
      for (const line of secondaryLines) {
        for (const group of queryMatchGroups(line.words || [], queryWords)) groups.push(group);
      }
      // The second pass can split one visual row into two OCR lines (for example
      // across a gap or columns). Merge the words from secondary lines that overlap
      // the first target's row, sorted left to right, so a correct line still matches.
      if (primaryHit) {
        for (const group of queryMatchGroups(rowWords, queryWords)) groups.push(group);
      }
      let best = groups[0] || null;
      for (const group of groups) {
        if (group.confidence > best.confidence) best = group;
      }
      if (!best || best.confidence < TARGET_CONFIDENCE) {
        return mismatch('second OCR pass could not locate the matched words', 0);
      }
      if (primaryHit) {
        // When the crop has repeated labels, prefer the matching words inside the
        // first target box instead of failing on a duplicate elsewhere in the crop.
        const inside = groups.filter(
          (g) => g.confidence >= TARGET_CONFIDENCE && positionOf(boxOf(g.group), primaryHit).ok,
        );
        if (!inside.length) {
          const overlap = rectOverlapRatio(boxOf(best.group), primaryHit);
          return mismatch(`second OCR pass matched the words outside the first target area (overlap ${overlap.toFixed(2)})`, 0);
        }
        let chosen = inside[0];
        for (const group of inside) {
          if (group.confidence > chosen.confidence) chosen = group;
        }
        confidence = Math.min(confidence, chosen.confidence);
      }
    }
  }

  return {
    status: 'confirmed',
    agreement,
    secondaryConfidence,
    confidence,
    secondaryText: clean,
    reason: wholeLine
      ? `second OCR pass confirmed line (agreement ${agreement.toFixed(2)})`
      : `second OCR pass confirmed (agreement ${agreement.toFixed(2)})`,
  };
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

export interface ScreenReadSummary {
  status: 'none' | 'confirmed' | 'partial' | 'mismatch' | 'unavailable';
  total: number;
  confirmed: number;
  unconfirmed: number;
  confidence: number;
  agreement: number;
  reason: string;
}

export function describeReader(r: ReaderResult, secs: string, check?: ScreenReadSummary): string {
  const wins = r.windows || [];
  const front = wins.find((w) => w.front) || wins[0];
  const out: string[] = [];
  if (front) out.push(`Front window: "${clip(front.title, 64)}"${front.app ? ` (${front.app})` : ''} — ${front.w}×${front.h}`);
  const texts = uniqueLines(r.lines || []);
  const hadText = check ? check.total > 0 : texts.length > 0;
  if (!hadText) {
    out.push('No readable text is visible on the screen.');
  } else if (texts.length) {
    const shown = texts.slice(0, 8).map((t) => `"${clip(t, 50)}"`);
    const checked = check && check.total > 0 ? ', OCR double-checked' : '';
    out.push(`Text on screen (${texts.length} lines${checked}): ${shown.join(', ')}${texts.length > 8 ? ', …' : ''}`);
    if (check && check.unconfirmed > 0) {
      out.push(`${check.unconfirmed} line${check.unconfirmed === 1 ? '' : 's'} could not be confirmed by the second OCR pass and ${check.unconfirmed === 1 ? 'is' : 'are'} not shown.`);
    }
  } else {
    out.push('Screen text could not be confirmed by the second OCR pass.');
    if (check && check.reason) out.push(clip(check.reason, 140));
  }
  const others = wins
    .filter((w) => w !== front)
    .slice(0, 4)
    .map((w) => `"${clip(w.title, 48)}"`);
  if (others.length) out.push(`Other open windows: ${others.join(', ')}`);
  const checkNote =
    check && check.total > 0
      ? check.confirmed > 0
        ? `, OCR double-checked, confidence ${check.confidence.toFixed(2)}`
        : ', OCR check did not confirm the screen text'
      : '';
  return `${out.join('\n')}\n\n(Read in ${secs} s${checkNote}.)`;
}
