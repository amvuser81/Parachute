import type { Skill } from './skills';
import type { OverlayTeachAction, TeachAction, TeachOverlayState, TeachUiState } from './teach';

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
  waited?: boolean;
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

export interface SpeechTranscribeResult {
  ok: boolean;
  text?: string;
  error?: string;
  ms?: number;
}

export interface MicPrefResult {
  ok: boolean;
  deviceId: string;
  label: string;
  error?: string;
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

export interface ReaderRect {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface ReaderVerifyResult {
  ok: boolean;
  error?: string;
  text?: string;
  lines?: ReaderLine[];
  x?: number;
  y?: number;
  w?: number;
  h?: number;
  ms?: number;
  verifyMs?: number;
  captureMs?: number;
  ocrMs?: number;
  scale?: number;
  inverted?: boolean;
  width?: number;
  height?: number;
}

/* ---------------- Accessibility tree (Windows UI Automation) ---------------- */

export interface UiaElement {
  name: string;
  role: string;
  x: number;
  y: number;
  w: number;
  h: number;
  enabled?: boolean;
  offscreen?: boolean;
  automationId?: string;
}

export interface UiaWindowInfo {
  title: string;
  app: string;
}

export interface UiaResult {
  ok: boolean;
  error?: string;
  ms?: number;
  elements?: UiaElement[];
  window?: UiaWindowInfo | null;
}

/* ---------------- Freebuff wait, skills and teach flow ---------------- */

export interface FreebuffOpenResult {
  ok: boolean;
  url?: string;
  opened?: boolean;
  error?: string;
}

export interface FreebuffProbeResult {
  ok: boolean;
  found: boolean;
  evidence: string | null;
  detail?: string;
  downloading?: boolean;
  checks: number;
  error?: string | null;
  simulated?: boolean;
}

export interface SkillsListResult {
  ok: boolean;
  skills: Skill[];
  dir?: string;
  error?: string;
}

export interface SkillSaveResult {
  ok: boolean;
  skill?: Skill;
  error?: string;
}

export interface SkillsChangedEvent {
  skills: Skill[];
  added: Skill[];
  updated: Skill[];
  removed: string[];
  dir?: string;
}

export interface SpeakResult {
  ok: boolean;
  simulated?: boolean;
  text?: string;
  error?: string;
}

export interface ImportSkillDialogResult {
  ok: boolean;
  text?: string;
  path?: string;
  cancelled?: boolean;
  error?: string;
}

export interface ClipboardWriteResult {
  ok: boolean;
  error?: string;
}

export interface AppInfo {
  version: string;
  platform: string;
  electron: string;
  packaged: boolean;
  tray?: boolean;
  trayTooltip?: string | null;
  skillsWatcher?: boolean;
  skillsDir?: string;
  userData?: string;
  logPath?: string;
  lastExternalUrl?: string | null;
}

export interface TrayEvent {
  type: 'show' | 'teach' | 'toggle-pause';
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
  openExternal: (url: string) => Promise<{ ok: boolean; opened?: boolean; error?: string }>;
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
  speechTranscribe: (wav: Uint8Array) => Promise<SpeechTranscribeResult>;
  speak: (text: string) => Promise<SpeakResult>;
  onSpeech: (cb: (ev: SpeechEvent) => void) => () => void;
  micGet: () => Promise<MicPrefResult>;
  micSet: (pref: { deviceId: string; label: string }) => Promise<MicPrefResult>;
  appInfo: () => Promise<AppInfo>;
  clipboardWrite: (text: string) => Promise<ClipboardWriteResult>;
  log: (msg: string) => void;
  readerStatus: () => Promise<ReaderStatus>;
  readerLoad: () => Promise<ReaderStatus>;
  readerRead: (options?: { words?: boolean }) => Promise<ReaderResult>;
  readerVerify: (rect: ReaderRect) => Promise<ReaderVerifyResult>;
  readerUia: () => Promise<UiaResult>;
  onReader: (cb: (status: ReaderStatus) => void) => () => void;

  // Teach Parachute new tasks with Freebuff
  freebuffOpen: () => Promise<FreebuffOpenResult>;
  freebuffProbe: () => Promise<FreebuffProbeResult>;
  skillsList: () => Promise<SkillsListResult>;
  onSkillsChanged: (cb: (ev: SkillsChangedEvent) => void) => () => void;
  saveSkill: (skill: Skill) => Promise<SkillSaveResult>;
  importSkillDialog: () => Promise<ImportSkillDialogResult>;
  openSkillsFolder: () => Promise<{ ok: boolean; error?: string }>;

  teachShow: (options?: { focus?: boolean }) => Promise<{ ok: boolean; error?: string }>;
  teachHide: () => Promise<{ ok: boolean }>;
  teachClose: () => Promise<{ ok: boolean }>;
  teachSetState: (state: TeachUiState) => void;
  teachGetState: () => Promise<TeachUiState | null>;
  onTeachState: (cb: (state: TeachUiState) => void) => () => void;
  teachAction: (action: TeachAction) => void;
  onTeachEvent: (cb: (ev: TeachAction | { type: 'window-closed' } | { type: 'tray-teach' }) => void) => () => void;

  // Teach overlay capture mode
  overlayTeachSet: (state: TeachOverlayState) => void;
  onOverlayTeach: (cb: (state: TeachOverlayState) => void) => () => void;
  sendTeachClick: (payload: { x: number; y: number }) => void;
  sendTeachAction: (payload: OverlayTeachAction) => void;
  onOverlayTeachAction: (cb: (action: OverlayTeachAction) => void) => () => void;

  // Tray menu events
  onTray: (cb: (ev: TrayEvent) => void) => () => void;
  traySetPaused: (paused: boolean) => void;
}

declare global {
  interface Window {
    parachute?: ParachuteBridge;
  }
}

export const bridge: ParachuteBridge | null =
  typeof window !== 'undefined' && window.parachute ? window.parachute : null;

export const isDesktopApp = !!bridge;
