export interface OverlayItem {
  id: string;
  shape: 'circle' | 'box' | 'arrow' | 'label' | 'card';
  x: number;
  y: number;
  w?: number;
  h?: number;
  fromX?: number;
  fromY?: number;
  text?: string;
  tone?: 'accent' | 'warn' | 'ok';
  bg?: string;
  fg?: string;
}

export interface NativeResult {
  ok: boolean;
  error?: string;
  x?: number;
  y?: number;
  path?: string;
  target?: string;
  cancelled?: boolean;
}

export interface ScreenInfo {
  width: number;
  height: number;
  scaleFactor: number;
  dipWidth: number;
  dipHeight: number;
}

export interface SpeechEvent {
  type: 'ready' | 'result' | 'error' | 'stopped';
  text?: string;
  message?: string;
  confidence?: number;
}

/* ---------------- Fast screen reader (Windows OCR) ---------------- */

export interface ReaderWord {
  text: string;
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface ReaderLine {
  text: string;
  x: number;
  y: number;
  w: number;
  h: number;
  words?: ReaderWord[];
}

export interface ReaderWindow {
  title: string;
  app?: string;
  x: number;
  y: number;
  w: number;
  h: number;
  front?: boolean;
}

export type ReaderState = 'idle' | 'starting' | 'ready' | 'error';

export interface ReaderStatus {
  state: ReaderState;
  error?: string | null;
  warmMs?: number;
}

export interface ReaderResult {
  ok: boolean;
  error?: string;
  ms?: number;
  captureMs?: number;
  ocrMs?: number;
  width?: number;
  height?: number;
  lines?: ReaderLine[];
  windows?: ReaderWindow[];
}

export interface FeedRegion {
  screen: { x: number; y: number; width: number; height: number };
  window: { x: number; y: number; width: number; height: number };
  scaleFactor: number;
}

export interface ParachuteBridge {
  desktop: true;
  platform: string;
  version: string;
  selftest?: boolean;
  livetest?: boolean;
  readertest?: boolean;
  input: (cmd: Record<string, unknown>) => Promise<NativeResult>;
  screenInfo: () => Promise<ScreenInfo>;
  openExternal: (url: string) => Promise<{ ok: boolean }>;
  overlayShow: () => Promise<{ ok: boolean }>;
  overlayHide: () => Promise<{ ok: boolean }>;
  overlayDraw: (items: OverlayItem[]) => void;
  overlayClear: () => void;
  overlayPick: () => Promise<NativeResult>;
  onOverlay: (cb: (items: OverlayItem[]) => void) => void;
  onPickMode: (cb: (on: boolean) => void) => void;
  sendPicked: (payload: { x?: number; y?: number; cancel?: boolean }) => void;
  speechStart: () => Promise<{ ok: boolean }>;
  speechStop: () => Promise<{ ok: boolean }>;
  onSpeech: (cb: (ev: SpeechEvent) => void) => void;
  appInfo: () => Promise<{ version: string; platform: string; electron: string; packaged: boolean }>;
  setFeedActive: (on: boolean) => Promise<{ ok: boolean }>;
  feedRegion: () => Promise<FeedRegion | null>;
  readerStatus: () => Promise<ReaderStatus>;
  readerLoad: () => Promise<ReaderStatus>;
  readerRead: (options?: { words?: boolean }) => Promise<ReaderResult>;
  onReader: (cb: (status: ReaderStatus) => void) => () => void;
}

declare global {
  interface Window {
    parachute?: ParachuteBridge;
  }
}

export const bridge: ParachuteBridge | null =
  typeof window !== 'undefined' && window.parachute ? window.parachute : null;

export const isDesktopApp = !!bridge;
