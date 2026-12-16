/* Combine Windows OCR with the UI Automation accessibility tree to choose the right target. */

import type { ReaderLine, UiaElement } from './native';
import {
  matchReaderWordsDetailed,
  normText,
  TARGET_CONFIDENCE,
  tokenConfidence,
  type ReaderHit,
  type ReaderMatch,
} from './reader';

export type TargetActionKind = 'click' | 'doubleclick' | 'rightclick' | 'locate' | 'verify' | 'circle';

export interface TargetHit extends ReaderHit {
  role?: string;
  source: 'ocr' | 'uia' | 'both';
}

export interface TargetChoice {
  hit: TargetHit | null;
  confidence: number;
  threshold: number;
  source: 'none' | 'ocr' | 'uia' | 'both';
  role?: string;
  reason: string;
  candidates: number;
  ocr: ReaderMatch;
  ocrHit: ReaderHit | null;
  uiaElement?: UiaElement;
  uiaText?: string;
}

const ACTIONABLE_ROLES = new Set([
  'link', 'button', 'tab', 'menu', 'tree', 'checkbox', 'radio', 'combo', 'splitbutton', 'edit', 'listitem', 'menuitem', 'tabitem',
]);

const ROLE_BONUS: Record<string, number> = {
  button: 0.035,
  link: 0.03,
  tab: 0.03,
  menu: 0.028,
  checkbox: 0.02,
  radio: 0.02,
  combo: 0.015,
  edit: 0.012,
  splitbutton: 0.02,
};

export function normalizeRole(role?: string): string {
  const r = String(role || '').toLowerCase().replace(/^controltype\./, '');
  if (r === 'hyperlink') return 'link';
  if (r === 'tabitem') return 'tab';
  if (r === 'menuitem') return 'menu';
  if (r === 'treeitem') return 'tree';
  if (r === 'radiobutton') return 'radio';
  if (r === 'combobox') return 'combo';
  return r;
}

export function isActionableRole(role?: string): boolean {
  return ACTIONABLE_ROLES.has(normalizeRole(role));
}

/* Compare a spoken target with a full accessible name or OCR label.
   Exact labels win; a query that appears as words inside a longer name is accepted with a small penalty. */
export function labelSimilarity(query: string, label: string): number {
  const q = normText(query);
  const l = normText(label);
  if (!q || !l) return 0;
  if (q === l) return 1;
  const qw = q.split(' ').filter(Boolean);
  const lw = l.split(' ').filter(Boolean);
  let best = 0;
  if (lw.length >= qw.length) {
    for (let i = 0; i + qw.length <= lw.length; i++) {
      const sims = qw.map((t, k) => tokenConfidence(t, lw[i + k]));
      const avg = sims.reduce((a, b) => a + b, 0) / sims.length;
      const extra = lw.length - qw.length;
      const coveragePenalty = extra > 0 ? Math.min(0.08, extra * 0.012) : 0;
      best = Math.max(best, avg - coveragePenalty);
    }
  }
  if (qw.length > 1 && lw.length > qw.length) {
    // Words can be separated by punctuation or extra words inside an accessible name.
    const used = new Set<number>();
    const sims: number[] = [];
    for (const qword of qw) {
      let bestJ = -1;
      let bestS = -1;
      for (let j = 0; j < lw.length; j++) {
        if (used.has(j)) continue;
        const s = tokenConfidence(qword, lw[j]);
        if (s > bestS) {
          bestS = s;
          bestJ = j;
        }
      }
      if (bestJ >= 0) {
        used.add(bestJ);
        sims.push(bestS);
      }
    }
    if (sims.length === qw.length) {
      const avg = sims.reduce((a, b) => a + b, 0) / sims.length;
      best = Math.max(best, avg * 0.95);
    }
  }
  best = Math.max(best, tokenConfidence(q, l));
  return Math.max(0, Math.min(1, best));
}

function rectOf(el: UiaElement): ReaderHit {
  return { text: (el.name || '').trim(), x: el.x, y: el.y, w: el.w, h: el.h };
}

export function overlapRatio(a: ReaderHit, b: ReaderHit): number {
  const ix = Math.max(0, Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x));
  const iy = Math.max(0, Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y));
  const smaller = Math.min(a.w * a.h, b.w * b.h);
  return smaller > 0 ? (ix * iy) / smaller : 0;
}

function centersClose(a: ReaderHit, b: ReaderHit): boolean {
  const ax = a.x + a.w / 2;
  const ay = a.y + a.h / 2;
  const bx = b.x + b.w / 2;
  const by = b.y + b.h / 2;
  const tol = Math.max(18, Math.min(a.h, b.h));
  return Math.abs(ax - bx) <= tol && Math.abs(ay - by) <= tol;
}

interface ScoredUia {
  el: UiaElement;
  score: number;
  base: number;
  exact: boolean;
  role: string;
  actionable: boolean;
  index: number;
}

function unusable(el: UiaElement): boolean {
  if (!el || typeof el.name !== 'string' || !el.name.trim()) return true;
  if (el.offscreen === true) return true;
  if (el.enabled === false) return true;
  const x = Number(el.x);
  const y = Number(el.y);
  const w = Number(el.w);
  const h = Number(el.h);
  if (![x, y, w, h].every(Number.isFinite)) return true;
  if (w < 4 || h < 4 || w > 6000 || h > 6000) return true;
  return false;
}

/* Pick the best click or display target from OCR lines and accessible controls.
   - When both sources point at the same area, the match is fused and earns a confidence boost.
   - A strong accessible control can stand alone if OCR did not read its label (for example an icon button).
   - If OCR found the words, an exact OCR reading is still required before acting, so the OCR
     double-check keeps its veto. */
export function chooseTarget(
  query: string,
  lines: ReaderLine[] | undefined,
  elements: UiaElement[] | undefined,
  action: TargetActionKind = 'click',
): TargetChoice {
  const ocr = matchReaderWordsDetailed(lines || [], query);
  const ocrThreshold = TARGET_CONFIDENCE;
  let ocrHit = ocr.hit && ocr.confidence >= ocrThreshold ? ocr.hit : null;
  let circleLineConfidence = 0;
  let circleLineHit: ReaderHit | null = null;
  // OCR-only choice for a search-results circle: pick a result title line that contains
  // the query. Skip bare text-field words, short headers, long description blocks and
  // sentence-like lines. Title-shaped lines (capitalized words, separators, taller text,
  // higher on the page) win over plain sentences.
  if (action === 'circle') {
    const qWords = normText(query).split(' ').filter(Boolean);
    if (qWords.length) {
      let bestLine: { hit: ReaderHit; score: number } | null = null;
      for (const line of lines || []) {
        if (!line || !Number.isFinite(line.x) || !Number.isFinite(line.y) || !Number.isFinite(line.w) || !Number.isFinite(line.h)) continue;
        if (line.w < 120 || line.h < 8) continue;
        const rawText = String(line.text || '').trim();
        if (!rawText) continue;
        const lw = normText(rawText).split(' ').filter(Boolean);
        if (lw.length < qWords.length + 2 || lw.length > 18) continue;
        let found = false;
        for (let i = 0; i + qWords.length <= lw.length; i++) {
          const sims = qWords.map((q, k) => tokenConfidence(q, lw[i + k]));
          const avg = sims.reduce((a, b) => a + b, 0) / sims.length;
          // Tolerant word match: "zebra" matches "Zebras", and a small OCR variation still counts.
          if (sims.every((s) => s >= TARGET_CONFIDENCE) && avg >= 0.86) {
            found = true;
            break;
          }
        }
        if (!found) continue;
        let score = 0.82 + Math.min(0.08, (qWords.length / lw.length) * 0.3);
        const longWords = rawText
          .split(/\s+/)
          .map((w) => w.replace(/^[^A-Za-z0-9]+|[^A-Za-z0-9]+$/g, ''))
          .filter((w) => w.length >= 4);
        const caps = longWords.filter((w) => /^[A-Z0-9]/.test(w)).length;
        if (longWords.length >= 2 && caps / longWords.length >= 0.5) score += 0.035;
        if (/\s[-\u2013\u2014|:]\s/.test(rawText)) score += 0.015;
        if (/[.!?\u2026]$/.test(rawText)) score -= 0.06;
        if (line.h >= 12) score += Math.min(0.012, (line.h - 12) * 0.0012);
        score -= Math.min(0.02, (Math.max(0, line.y) / 1080) * 0.02);
        score = Math.min(0.95, Math.max(0, score));
        if (score < 0.82) continue;
        if (!bestLine || score > bestLine.score) {
          bestLine = { hit: { text: rawText, x: line.x, y: line.y, w: line.w, h: line.h }, score };
        }
      }
      if (bestLine) {
        circleLineHit = bestLine.hit;
        circleLineConfidence = bestLine.score;
      }
    }
  }

  let best: ScoredUia | null = null;
  const ranked: ScoredUia[] = [];
  const list = elements || [];
  for (let index = 0; index < list.length; index++) {
    const el = list[index];
    if (unusable(el)) continue;
    const role = normalizeRole(el.role);
    const actionable = isActionableRole(role);
    const name = el.name.trim();
    const exact = normText(name) === normText(query);
    const base = labelSimilarity(query, name);
    if (base < TARGET_CONFIDENCE) continue;
    // Clicking should prefer real controls; verify/locate/circle can also use other named controls.
    if (action !== 'verify' && action !== 'locate' && action !== 'circle' && !actionable) continue;
    let score = exact ? 1 : base;
    if (!exact && base >= 0.999) score = 0.955;
    score += ROLE_BONUS[role] || 0;
    if (actionable) score += 0.01;
    // Small labels inside a busy page are usually menu controls; huge panes are poor targets.
    if (el.w * el.h > 0.75 * 1920 * 1080) score -= 0.06;
    // Keep exact labels strictly on top so a partial match never ties with the real control.
    score = exact ? 1 : Math.max(0, Math.min(0.985, score));
    if (score < TARGET_CONFIDENCE) continue;
    const entry: ScoredUia = { el, score, base, exact, role, actionable, index };
    ranked.push(entry);
    if (!best || entry.score > best.score || (Math.abs(entry.score - best.score) < 0.0001 && entry.index < best.index)) {
      best = entry;
    }
  }
  ranked.sort((a, b) => b.score - a.score || a.index - b.index);
  const candidates = ranked.length + (ocr.candidates || 0);
  // For a search-results circle, pick the best accessible result link instead of a browser
  // tab, text field, button or a bare OCR match such as the search box word.
  const resultRoles = new Set(['link']);
  const resultLink =
    action === 'circle'
      ? ranked.find(
          (e) =>
            e.actionable &&
            resultRoles.has(e.role) &&
            e.base >= TARGET_CONFIDENCE &&
            normText(e.el.name).split(' ').filter(Boolean).length >= 2,
        )
      : undefined;
  // A circle needs a real result link or an OCR result title. Never circle a bare
  // search-box word, a text field, a browser tab or a long description on its own;
  // with no match the screen runner keeps polling until a result title appears.
  if (action === 'circle' && !resultLink) {
    if (circleLineHit) {
      return {
        hit: { ...circleLineHit, text: circleLineHit.text || query, source: 'ocr' },
        confidence: circleLineConfidence,
        threshold: ocrThreshold,
        source: 'ocr',
        reason: 'OCR result title match',
        candidates,
        ocr,
        ocrHit: circleLineHit,
      };
    }
    return {
      hit: null,
      confidence: Math.max(ocr.confidence || 0, ranked.length ? ranked[0].score : 0),
      threshold: ocrThreshold,
      source: 'none',
      reason: ranked.length ? 'no accessible result link and no OCR result title' : 'no OCR result title found',
      candidates,
      ocr,
      ocrHit: null,
    };
  }
  const primary = resultLink || best;
  const uiaHit = primary ? rectOf(primary.el) : null;

  if (primary && ocrHit) {
    const overlap = overlapRatio(ocrHit, uiaHit!);
    const close = centersClose(ocrHit, uiaHit!);
    if (overlap >= 0.25 || close) {
      // Use the accessible control's box for clicking (it is the control, not just its words).
      const box = primary.el;
      const fused = Math.min(1, Math.max(primary.score, ocr.confidence) + 0.03);
      const hit: TargetHit = {
        text: (primary.el.name || ocrHit.text).trim(),
        x: box.x,
        y: box.y,
        w: box.w,
        h: box.h,
        role: primary.role,
        source: 'both',
      };
      return {
        hit,
        confidence: fused,
        threshold: ocrThreshold,
        source: 'both',
        role: primary.role,
        reason: `accessibility ${primary.role} and OCR agree`,
        candidates,
        ocr,
        ocrHit,
        uiaElement: primary.el,
        uiaText: primary.el.name,
      };
    }
  }

  // If OCR read a label, allow UIA to win when it is clearly stronger (exact actionable control)
  // or when a circle found a real result link.
  const preferUia =
    !!primary &&
    (!ocrHit || (primary.exact && primary.actionable && primary.score >= ocr.confidence - 0.02) || !!resultLink);
  if (primary && preferUia) {
    const hit: TargetHit = {
      text: (primary.el.name || '').trim(),
      x: primary.el.x,
      y: primary.el.y,
      w: primary.el.w,
      h: primary.el.h,
      role: primary.role,
      source: 'uia',
    };
    return {
      hit,
      confidence: primary.score,
      threshold: ocrThreshold,
      source: 'uia',
      role: primary.role,
      reason: `accessibility ${primary.role} match${primary.exact ? ' (exact label)' : ''}`,
      candidates,
      ocr,
      ocrHit,
      uiaElement: primary.el,
      uiaText: primary.el.name,
    };
  }

  if (ocrHit) {
    return {
      hit: { ...ocrHit, text: (ocrHit.text || query).trim(), source: 'ocr' },
      confidence: ocr.confidence,
      threshold: ocrThreshold,
      source: 'ocr',
      reason: ocr.reason,
      candidates,
      ocr,
      ocrHit,
    };
  }

  if (best) {
    const hit: TargetHit = {
      text: (best.el.name || '').trim(),
      x: best.el.x,
      y: best.el.y,
      w: best.el.w,
      h: best.el.h,
      role: best.role,
      source: 'uia',
    };
    return {
      hit,
      confidence: best.score,
      threshold: ocrThreshold,
      source: 'uia',
      role: best.role,
      reason: `accessibility ${best.role} match`,
      candidates,
      ocr,
      ocrHit: null,
      uiaElement: best.el,
      uiaText: best.el.name,
    };
  }

  const bestUiaConf = ranked.length ? ranked[0].score : 0;
  const confidence = Math.max(ocr.confidence || 0, bestUiaConf);
  const reason = ocr.confidence >= bestUiaConf
    ? ocr.reason
    : `accessibility match below threshold (${bestUiaConf.toFixed(2)} < ${ocrThreshold})`;
  return {
    hit: null,
    confidence,
    threshold: ocrThreshold,
    source: 'none',
    reason,
    candidates,
    ocr,
    ocrHit: null,
  };
}

/* Find the smallest accessible control under a point. Used to label clicks in teach mode. */
export function uiaElementAtPoint(elements: UiaElement[] | undefined, x: number, y: number): UiaElement | null {
  let best: UiaElement | null = null;
  let bestArea = Infinity;
  for (const el of elements || []) {
    if (unusable(el)) continue;
    const role = normalizeRole(el.role);
    if (!isActionableRole(role)) continue;
    if (x < el.x || x > el.x + el.w || y < el.y || y > el.y + el.h) continue;
    const area = el.w * el.h;
    if (area < bestArea) {
      bestArea = area;
      best = el;
    }
  }
  return best;
}

export const TARGET_ACTION_KINDS: TargetActionKind[] = ['click', 'doubleclick', 'rightclick', 'locate', 'verify', 'circle'];
