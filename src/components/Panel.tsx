import { useEffect, useRef } from 'react';
import type { Mode, Msg, Status, StepView } from '../lib/ui';

export function Mark({ size = 22 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 32 32" aria-hidden="true">
      <defs>
        <linearGradient id="pa-mark-g" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#6f9dff" />
          <stop offset="0.55" stopColor="#2f6bff" />
          <stop offset="1" stopColor="#7a4bff" />
        </linearGradient>
      </defs>
      <path
        d="M3.5 15.5C3.5 8.6 9.1 3 16 3s12.5 5.6 12.5 12.5c-2.1-1.6-4.2-1.6-6.3 0-2.1-1.6-4.2-1.6-6.2 0-2.1-1.6-4.2-1.6-6.3 0-2-1.6-4.1-1.6-6.2 0Z"
        fill="url(#pa-mark-g)"
      />
      <path d="M11 15.5 16 27m5-11.5L16 27m0 0v2.5" stroke="#2f6bff" strokeWidth="1.8" strokeLinecap="round" fill="none" />
      <circle cx="16" cy="27" r="2.2" fill="#2f6bff" />
    </svg>
  );
}

const STUDIO_CHIPS = [
  'Play 2048',
  'Send an email to Ada about lunch on Friday',
  'Write a note about today',
  'Teach me layer masks',
  'Add a helmet to cart',
  'Turn on dark mode',
  'Show a recipe card',
];

const LIVE_CHIPS = [
  'Open notepad',
  'Type Hello from Parachute',
  'Press ctrl s',
  'Pick a point',
  "What's on my screen?",
  'Show what you see',
  'Read the text on my screen',
  'Scroll down 3',
  'Screenshot',
  'Show the desktop',
];

interface Props {
  mode: Mode;
  messages: Msg[];
  steps: StepView[];
  status: Status;
  input: string;
  setInput: (v: string) => void;
  onSubmit: (text?: string) => void;
  onHalt: () => void;
  listening: boolean;
  onToggleMic: () => void;
  elapsed: number;
  actions: number;
  tier: string;
  hasBridge: boolean;
  lastPick: { x: number; y: number } | null;
  onPick: () => void;
  statusNote: string | null;
}

function fmtTime(sec: number): string {
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return `${m}:${s.toString().padStart(2, '0')}`;
}

export default function Panel(props: Props) {
  const { mode, messages, steps, status, input, setInput, onSubmit, onHalt, listening, onToggleMic, elapsed, actions, tier, hasBridge, lastPick, onPick, statusNote } = props;
  const chatRef = useRef<HTMLDivElement | null>(null);
  const taRef = useRef<HTMLTextAreaElement | null>(null);

  useEffect(() => {
    const el = chatRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [messages, steps]);

  useEffect(() => {
    const ta = taRef.current;
    if (!ta) return;
    ta.style.height = 'auto';
    ta.style.height = `${Math.min(120, Math.max(24, ta.scrollHeight))}px`;
  }, [input]);

  const busy = status === 'thinking' || status === 'acting';
  const chips = mode === 'live' ? LIVE_CHIPS : STUDIO_CHIPS;

  return (
    <aside className="pa-panel">
      <div className="pa-panel-head">
        <div className="pa-orb" style={{ width: 26, height: 26, flex: 'none' }} />
        <div className="pa-brand" style={{ flexDirection: 'column', alignItems: 'flex-start', gap: 0 }}>
          <span>Parachute</span>
          <small>{mode === 'live' ? 'Live on Windows' : 'Studio desktop'}</small>
        </div>
        <div style={{ marginLeft: 'auto', textAlign: 'right' }}>
          <div style={{ fontSize: 12, fontWeight: 600, color: busy ? 'var(--pa-accent)' : listening ? 'var(--pa-danger)' : 'var(--pa-muted)' }}>
            {status === 'thinking' ? 'Thinking' : status === 'acting' ? 'Acting' : listening ? 'Listening' : status === 'paused' ? 'Paused' : 'Ready'}
          </div>
          <div className="pa-hint" style={{ fontSize: 10.5 }}>
            {mode === 'live' ? 'Real mouse and keys' : 'Try “help” for ideas'}
          </div>
        </div>
      </div>

      <div className="pa-chat pa-scroll" ref={chatRef}>
        {messages.length === 0 ? (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 12, padding: '6px 2px' }}>
            <div className="pa-orb" style={{ width: 52, height: 52, marginTop: 6 }} />
            <div>
              <div style={{ fontSize: 19, fontWeight: 750, letterSpacing: '-0.02em', lineHeight: 1.2 }}>Talk to your computer. Watch it happen.</div>
              <div className="pa-hint" style={{ marginTop: 6 }}>
                {mode === 'live'
                  ? 'Parachute reads your screen in about half a second, moves your real mouse, types real keys and draws on your screen. Ask “what’s on my screen?” or pick a point and say “click there”.'
                  : 'Parachute opens apps, clicks, types and draws on the desktop. Speak or type. Change direction at any time.'}
              </div>
            </div>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
              <span className="pa-chip" style={{ pointerEvents: 'none', background: 'var(--pa-soft)' }}>
                <b>You have control</b>: click the desktop to take over
              </span>
              <span className="pa-chip" style={{ pointerEvents: 'none', background: 'var(--pa-soft)' }}>
                Press <b>Esc</b> twice to end a session
              </span>
            </div>
          </div>
        ) : null}

        {messages.map((m) => (
          <div key={m.id} className="pa-msg" data-who={m.who === 'me' ? 'me' : 'agent'}>
            {m.who !== 'system' ? (
              <div
                className="pa-avatar"
                style={m.who === 'me' ? { background: 'var(--pa-soft)', color: 'var(--pa-ink)' } : undefined}
              >
                {m.who === 'me' ? 'ME' : 'P'}
              </div>
            ) : null}
            <div
              className="pa-bubble"
              style={m.who === 'system' ? { background: 'transparent', borderStyle: 'dashed', color: 'var(--pa-muted)', fontSize: 12, maxWidth: '100%' } : undefined}
            >
              {m.text}
            </div>
          </div>
        ))}

        {steps.length > 0 ? (
          <div className="pa-steps">
            {steps.map((s) => (
              <div key={s.id} className="pa-step" data-state={s.state}>
                <span className="pa-step-dot" />
                <span style={{ flex: 1, minWidth: 0 }}>{s.label}</span>
                {s.state === 'done' ? (
                  <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round">
                    <path d="M5 12.5 10 17.5 19 7" />
                  </svg>
                ) : null}
              </div>
            ))}
          </div>
        ) : null}
      </div>

      <div className="pa-composer">
        <div style={{ display: 'flex', gap: 6, overflowX: 'auto', paddingBottom: 8, scrollbarWidth: 'none' }}>
          {chips.map((c) => (
            <button key={c} className="pa-chip" data-pa={`chip.${c}`} style={{ flex: 'none' }} onClick={() => onSubmit(c)}>
              {c}
            </button>
          ))}
        </div>

        <div className="pa-composer-box">
          <div className="pa-row" style={{ alignItems: 'flex-end' }}>
            <textarea
              ref={taRef}
              rows={1}
              data-pa="composer"
              placeholder={listening ? 'Listening… speak, or type here' : mode === 'live' ? 'Tell Parachute what to do on Windows…' : 'Tell Parachute what to do…'}
              value={input}
              onChange={(e) => setInput(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && !e.shiftKey) {
                  e.preventDefault();
                  onSubmit();
                }
              }}
              style={{ flex: 1, minWidth: 0 }}
            />
          </div>
          <div className="pa-row" style={{ justifyContent: 'space-between', marginTop: 6 }}>
            <div className="pa-row">
              <button
                className="pa-mic"
                data-pa="mic"
                data-live={listening}
                title={listening ? 'Stop listening' : 'Talk to Parachute'}
                aria-label={listening ? 'Stop listening' : 'Talk to Parachute'}
                onClick={onToggleMic}
              >
                {listening ? (
                  <svg width="11" height="11" viewBox="0 0 24 24" fill="currentColor">
                    <rect x="5" y="5" width="14" height="14" rx="3" />
                  </svg>
                ) : (
                  <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round">
                    <rect x="9" y="3" width="6" height="11" rx="3" />
                    <path d="M5.5 11a6.5 6.5 0 0 0 13 0M12 17.5V21M8.5 21h7" />
                  </svg>
                )}
              </button>
              {mode === 'live' && hasBridge ? (
                <button className="pa-btn" data-variant="quiet" data-pa="pickpoint" onClick={onPick} title="Pick a point on your screen">
                  {lastPick ? `Point ${lastPick.x}, ${lastPick.y}` : 'Pick point'}
                </button>
              ) : null}
              {listening ? <span className="pa-hint" style={{ color: 'var(--pa-danger)', fontWeight: 600 }}>Listening…</span> : null}
            </div>
            <div className="pa-row">
              {busy ? (
                <button className="pa-btn" data-variant="ghost" data-pa="stop" onClick={onHalt}>
                  Stop
                </button>
              ) : null}
              <button className="pa-btn" data-pa="send" onClick={() => onSubmit()} disabled={!input.trim()}>
                {busy ? 'Redirect' : 'Send'}
              </button>
            </div>
          </div>
        </div>

        <div className="pa-row" style={{ justifyContent: 'space-between', marginTop: 9 }}>
          <span className="pa-hint">
            {busy ? 'Parachute is working. Type or speak to change direction.' : statusNote ?? 'Voice and text work together.'}
          </span>
          <span className="pa-hint" style={{ whiteSpace: 'nowrap' }}>
            {fmtTime(elapsed)} · {actions} action{actions === 1 ? '' : 's'} · {tier === 'fastest' ? 'Fastest' : 'Default'}
          </span>
        </div>
      </div>
    </aside>
  );
}
