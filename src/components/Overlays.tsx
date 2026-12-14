import { useEffect, useRef, useState } from 'react';
import type { AgentCursor, Anno, OverlayText, ReviewReq } from '../lib/ui';

const TONES: Record<string, string> = { accent: '#2f6bff', warn: '#ff9f1a', ok: '#1fbf75' };

export interface Ripple {
  x: number;
  y: number;
  key: number;
}

export function AnnotationLayer({ annos, ripple }: { annos: Anno[]; ripple: Ripple | null }) {
  const shapes = annos.filter((a) => a.shape !== 'label');
  const labels = annos.filter((a) => a.shape === 'label');

  return (
    <div className="pa-anno-layer">
      <svg style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', overflow: 'visible' }}>
        {shapes.map((a) => {
          const color = TONES[a.tone ?? 'accent'] ?? TONES.accent;
          if (a.shape === 'circle') {
            return (
              <ellipse
                key={a.id}
                cx={a.x + (a.w ?? 0) / 2}
                cy={a.y + (a.h ?? 0) / 2}
                rx={(a.w ?? 0) / 2 + 12}
                ry={(a.h ?? 0) / 2 + 10}
                fill="none"
                stroke={color}
                strokeWidth={4}
                className="pa-anno-draw"
                style={{ filter: `drop-shadow(0 0 10px ${color}88)` }}
              />
            );
          }
          if (a.shape === 'box') {
            return (
              <rect
                key={a.id}
                x={a.x - 6}
                y={a.y - 6}
                width={(a.w ?? 0) + 12}
                height={(a.h ?? 0) + 12}
                rx={12}
                fill="none"
                stroke={color}
                strokeWidth={4}
                className="pa-anno-draw"
                style={{ filter: `drop-shadow(0 0 10px ${color}88)` }}
              />
            );
          }
          if (a.shape === 'arrow') {
            const fx = a.fromX ?? a.x - 40;
            const fy = a.fromY ?? a.y - 40;
            return (
              <g key={a.id}>
                <line x1={fx} y1={fy} x2={a.x} y2={a.y} stroke={color} strokeWidth={4} strokeLinecap="round" />
                <circle cx={a.x} cy={a.y} r={6} fill={color} />
              </g>
            );
          }
          return null;
        })}
        {ripple ? (
          <>
            <circle key={`r1-${ripple.key}`} cx={ripple.x} cy={ripple.y} r={12} fill="none" stroke="#2f6bff" strokeWidth={3} className="pa-ripple" />
            <circle key={`r2-${ripple.key}`} cx={ripple.x} cy={ripple.y} r={5} fill="#2f6bff" className="pa-ripple-dot" />
          </>
        ) : null}
      </svg>
      {labels.map((a) => (
        <div
          key={a.id}
          className="pa-anno-label"
          style={{
            left: a.x,
            top: a.y - 12,
            background: a.tone === 'ok' ? '#06301f' : a.tone === 'warn' ? '#3a2404' : '#10192e',
          }}
        >
          {a.text}
        </div>
      ))}
    </div>
  );
}

export function AgentCursorView({ cursor }: { cursor: AgentCursor }) {
  if (!cursor.visible) return null;
  return (
    <svg
      className="pa-agent-cursor"
      viewBox="0 0 24 24"
      width="22"
      height="22"
      style={{
        left: 0,
        top: 0,
        transform: `translate(${cursor.x - 3}px, ${cursor.y - 2}px)`,
        transitionDuration: `${cursor.dur}ms`,
      }}
    >
      <path d="M4 2.5 20 11l-7.2 1.6L9.6 19.5 4 2.5Z" fill="#10192e" stroke="#ffffff" strokeWidth="1.6" strokeLinejoin="round" />
    </svg>
  );
}

export function OverlayTextView({ ot, skin }: { ot: OverlayText; skin: { bg: string; fg: string } }) {
  if (ot.card) {
    return (
      <div className="pa-ot-card" style={{ background: skin.bg, color: skin.fg }}>
        {ot.text}
      </div>
    );
  }
  return (
    <div className="pa-ot-text" style={{ background: skin.bg, color: skin.fg }}>
      {ot.text}
    </div>
  );
}

export function ReviewModal({ req }: { req: ReviewReq }) {
  const [left, setLeft] = useState(req.remaining);
  const decided = useRef(false);

  useEffect(() => {
    setLeft(req.remaining);
    decided.current = false;
  }, [req]);

  useEffect(() => {
    if (left <= 0) {
      if (!decided.current) {
        decided.current = true;
        req.onDecision('confirm');
      }
      return;
    }
    const t = window.setTimeout(() => setLeft((n) => n - 1), 1000);
    return () => window.clearTimeout(t);
  }, [left, req]);

  const decide = (r: 'confirm' | 'cancel') => {
    if (decided.current) return;
    decided.current = true;
    req.onDecision(r);
  };

  const pct = Math.max(0, Math.min(100, (left / Math.max(1, req.remaining)) * 100));

  return (
    <div className="pa-modal-scrim" onPointerDown={(e) => e.stopPropagation()}>
      <div className="pa-modal" role="dialog" aria-modal="true" aria-label={req.title}>
        <div className="pa-row" style={{ marginBottom: 10 }}>
          <div
            style={{
              width: 32,
              height: 32,
              borderRadius: 9,
              display: 'grid',
              placeItems: 'center',
              background: 'color-mix(in srgb, #ff9f1a 16%, var(--pa-panel))',
              color: '#c97a00',
              flex: 'none',
            }}
          >
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
              <path d="M12 8v5" />
              <circle cx="12" cy="16.5" r="0.6" fill="currentColor" />
              <path d="M10.3 3.8 2.6 17a2 2 0 0 0 1.7 3h15.4a2 2 0 0 0 1.7-3L13.7 3.8a2 2 0 0 0-3.4 0Z" />
            </svg>
          </div>
          <div>
            <div style={{ fontWeight: 700, fontSize: 15 }}>{req.title}</div>
            <div className="pa-hint">Review this action. Parachute continues in {Math.max(0, left)} second{left === 1 ? '' : 's'}.</div>
          </div>
        </div>
        <div
          style={{
            background: 'var(--pa-soft)',
            border: '1px solid var(--pa-line)',
            borderRadius: 10,
            padding: '10px 12px',
            fontSize: 12.5,
            lineHeight: 1.55,
            whiteSpace: 'pre-wrap',
            maxHeight: 190,
            overflowY: 'auto',
            marginBottom: 12,
          }}
          className="pa-scroll"
        >
          {req.detail}
        </div>
        <div style={{ height: 4, borderRadius: 99, background: 'var(--pa-soft)', overflow: 'hidden', marginBottom: 16 }}>
          <div style={{ height: '100%', width: `${pct}%`, background: '#ff9f1a', transition: 'width 1s linear', borderRadius: 99 }} />
        </div>
        <div className="pa-row" style={{ justifyContent: 'flex-end' }}>
          <button className="pa-btn" data-variant="ghost" data-pa="review.cancel" onClick={() => decide('cancel')}>
            Cancel
          </button>
          <button className="pa-btn" data-pa="review.confirm" onClick={() => decide('confirm')}>
            {req.confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
}
