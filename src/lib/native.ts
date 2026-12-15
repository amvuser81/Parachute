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

export interface ParachuteBridge {
  desktop: true;
  platform: string;
  version: string;
  selftest?: boolean;
  livetest?: boolean;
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
  feedRegion: () => Promise<{
    screen: { x: number; y: number; width: number; height: number };
    window: { x: number; y: number; width: number; height: number };
  } | null>;
}

declare global {
  interface Window {
    parachute?: ParachuteBridge;
  }
}

export const bridge: ParachuteBridge | null =
  typeof window !== 'undefined' && window.parachute ? window.parachute : null;

export const isDesktopApp = !!bridge;
