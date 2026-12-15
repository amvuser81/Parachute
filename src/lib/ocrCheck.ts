import type { ReaderLine, ReaderRect, ReaderVerifyResult } from './native';
import { clip, verifyReaderReading, type OcrCheck, type OcrRect } from './reader';

// Give the second OCR pass the matched words plus a small margin of the same label.
export function ocrCheckRect(hit: OcrRect): ReaderRect {
  const h = Math.max(1, hit.h);
  const padX = Math.max(8, Math.min(36, Math.round(h * 0.8)));
  const padY = Math.max(5, Math.min(16, Math.round(h * 0.45)));
  return {
    x: Math.max(0, Math.round(hit.x - padX)),
    y: Math.max(0, Math.round(hit.y - padY)),
    w: Math.round(hit.w + padX * 2),
    h: Math.round(hit.h + padY * 2),
  };
}

export interface OcrCheckOutcome {
  check: OcrCheck;
  verify: ReaderVerifyResult | null;
}

export type VerifyFn = (rect: ReaderRect) => Promise<ReaderVerifyResult>;
export type WaitFn = (ms: number) => Promise<void>;

const defaultWait: WaitFn = (ms) => new Promise<void>((resolve) => setTimeout(resolve, ms));

// Run one shared second-pass OCR check with a single retry, then compare both
// readings and their positions. Any failure leaves the action unconfirmed.
async function runOcrCheck(
  verifyFn: VerifyFn,
  hit: OcrRect,
  primaryText: string,
  query: string | undefined,
  primaryConfidence: number,
  wait: WaitFn,
): Promise<OcrCheckOutcome> {
  const rect = ocrCheckRect(hit);
  const run = async (): Promise<{ res: ReaderVerifyResult | null; thrown: string | null }> => {
    try {
      return { res: await verifyFn(rect), thrown: null };
    } catch (err) {
      return { res: null, thrown: err instanceof Error ? err.message : String(err) };
    }
  };
  let { res, thrown } = await run();
  if (!res || !res.ok || !String(res.text || '').trim()) {
    await wait(120);
    ({ res, thrown } = await run());
  }
  if (!res || !res.ok) {
    const errText = thrown || (res && res.error) || 'the second OCR pass failed';
    return {
      verify: res,
      check: {
        status: 'unavailable',
        agreement: 0,
        secondaryConfidence: 0,
        confidence: 0,
        secondaryText: '',
        reason: `second OCR pass unavailable: ${clip(errText, 80)}`,
      },
    };
  }
  const check = verifyReaderReading({
    primaryText,
    primaryHit: hit,
    secondaryText: res.text || '',
    secondaryLines: res.lines,
    primaryConfidence,
    ...(query === undefined ? {} : { query }),
  });
  return { verify: res, check };
}

export function checkOcrTarget(
  verifyFn: VerifyFn,
  hit: OcrRect,
  primaryText: string,
  query: string,
  primaryConfidence: number,
  wait: WaitFn = defaultWait,
): Promise<OcrCheckOutcome> {
  return runOcrCheck(verifyFn, hit, primaryText, query, primaryConfidence, wait);
}

export interface VerifiedReadLine {
  line: ReaderLine;
  check: OcrCheck;
  verifyMs: number;
}

export interface VerifiedLinesResult {
  results: VerifiedReadLine[];
  lines: ReaderLine[];
  status: 'none' | 'confirmed' | 'partial' | 'mismatch' | 'unavailable';
  total: number;
  confirmed: number;
  unconfirmed: number;
  confidence: number;
  agreement: number;
  verifyMs: number;
  reason: string;
}

// Verify each OCR line that will be shown or marked with the same second-pass crop
// check, consensus thresholds and position check used for click targets.
export async function verifyReaderLines(
  verifyFn: VerifyFn,
  lines: ReaderLine[],
  wait: WaitFn = defaultWait,
): Promise<VerifiedLinesResult> {
  const results: VerifiedReadLine[] = [];
  let unavailable: OcrCheck | null = null;
  for (const line of lines) {
    if (unavailable) {
      results.push({ line, check: { ...unavailable }, verifyMs: 0 });
      continue;
    }
    const outcome = await runOcrCheck(verifyFn, line, line.text, undefined, 1, wait);
    results.push({ line, check: outcome.check, verifyMs: outcome.verify?.ms ?? 0 });
    if (outcome.check.status === 'unavailable') unavailable = outcome.check;
  }
  const confirmedResults = results.filter((r) => r.check.status === 'confirmed');
  const unconfirmedResults = results.filter((r) => r.check.status !== 'confirmed');
  const unavailableResult = results.find((r) => r.check.status === 'unavailable');
  const avg = (nums: number[]) => (nums.length ? nums.reduce((a, b) => a + b, 0) / nums.length : 0);
  // An unavailable second pass is reported as unavailable even if an earlier line
  // mismatched or confirmed; it must not be hidden under partial or mismatch.
  const status: VerifiedLinesResult['status'] = !results.length
    ? 'none'
    : unavailableResult
      ? 'unavailable'
      : !unconfirmedResults.length
        ? 'confirmed'
        : confirmedResults.length
          ? 'partial'
          : 'mismatch';
  const reason = !results.length
    ? 'no screen text lines to check'
    : !unconfirmedResults.length
      ? `second OCR pass confirmed ${confirmedResults.length} line${confirmedResults.length === 1 ? '' : 's'}`
      : `${unconfirmedResults.length} of ${results.length} line${results.length === 1 ? '' : 's'} not confirmed: ${(unavailableResult || unconfirmedResults[0]).check.reason}`;
  return {
    results,
    lines: confirmedResults.map((r) => r.line),
    status,
    total: results.length,
    confirmed: confirmedResults.length,
    unconfirmed: unconfirmedResults.length,
    confidence: avg(confirmedResults.map((r) => r.check.confidence)),
    agreement: avg((confirmedResults.length ? confirmedResults : results).map((r) => r.check.agreement)),
    verifyMs: results.reduce((sum, r) => sum + r.verifyMs, 0),
    reason,
  };
}
