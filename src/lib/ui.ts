export type Mode = 'studio' | 'live';

export type Status = 'idle' | 'thinking' | 'acting' | 'paused';

export interface Msg {
  id: string;
  who: 'me' | 'agent' | 'system';
  text: string;
}

export interface StepView {
  id: string;
  label: string;
  state: 'todo' | 'doing' | 'done' | 'skipped';
}

export interface Anno {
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
}

export interface ReviewReq {
  title: string;
  detail: string;
  confirmLabel: string;
  remaining: number;
  onDecision: (r: 'confirm' | 'cancel') => void;
}

export interface OverlayText {
  text: string;
  card?: boolean;
  bg?: string;
  fg?: string;
}

export interface AgentCursor {
  x: number;
  y: number;
  dur: number;
  visible: boolean;
}
