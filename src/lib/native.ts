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
  title?: string;
  text?: string;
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

export type SpeechState = 'idle' | 'starting' | 'ready' | 'error';

export interface SpeechStatus {
  state: SpeechState;
  error?: string | null;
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

export interface ParachuteBridge {
  desktop: true;
  platform: string;
  version: string;
  selftest?: boolean;
  readertest?: boolean;
  smoke?: boolean;
  input: (cmd: Record<string, unknown>) => Promise<NativeResult>;
  screenInfo: () => Promise<ScreenInfo>;
  openExternal: (url: string) => Promise<{ ok: boolean }>;
  quit: () => void;
  moveWindow: (x: number, y: number) => void;
  overlayShow: () => Promise<{ ok: boolean }>;
  overlayHide: () => Promise<{ ok: boolean }>;
  overlayDraw: (items: OverlayItem[]) => void;
  overlayClear: () => void;
  overlayPick: () => Promise<NativeResult>;
  overlayCancelPick: () => Promise<{ ok: boolean }>;
  onOverlay: (cb: (items: OverlayItem[]) => void) => void;
  onPickMode: (cb: (on: boolean) => void) => void;
  sendPicked: (payload: { x?: number; y?: number; cancel?: boolean }) => void;
  speechStart: () => Promise<{ ok: boolean; error?: string }>;
  speechStop: () => Promise<{ ok: boolean }>;
  speechStatus: () => Promise<SpeechStatus>;
  onSpeech: (cb: (ev: SpeechEvent) => void) => () => void;
  appInfo: () => Promise<{ version: string; platform: string; electron: string; packaged: boolean }>;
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
