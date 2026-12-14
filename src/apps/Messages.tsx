import { useEffect, useRef, useState } from 'react';
import { uid, useDesktop } from '../lib/store';

function IconSend() {
  return (
    <svg width="14" height="14" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round">
      <path d="M14 2 7.2 8.8" />
      <path d="M14 2 9.6 14 7.2 8.8 2 6.4 14 2Z" />
    </svg>
  );
}

function Avatar({ name, hue, size = 24 }: { name: string; hue: number; size?: number }) {
  return (
    <div
      style={{
        width: size,
        height: size,
        borderRadius: 99,
        flex: 'none',
        display: 'grid',
        placeItems: 'center',
        fontSize: size * 0.4,
        fontWeight: 700,
        color: '#fff',
        background: `linear-gradient(140deg, hsl(${hue} 80% 62%), hsl(${(hue + 28) % 360} 72% 48%))`,
      }}
    >
      {name.slice(0, 1).toUpperCase()}
    </div>
  );
}

export default function Messages() {
  const { state, set } = useDesktop();
  const store = state.messages;
  const [status, setStatus] = useState('Ready');
  const logRef = useRef<HTMLDivElement>(null);

  const active = store.threads.find((t) => t.id === store.active) ?? store.threads[0];
  const msgCount = active ? active.msgs.length : 0;

  useEffect(() => {
    const el = logRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [msgCount, active?.id]);

  const send = () => {
    const text = store.draft.trim();
    if (!text || !active) return;
    const threadId = active.id;
    const threadName = active.name;
    set((s) => ({
      ...s,
      messages: {
        ...s.messages,
        draft: '',
        threads: s.messages.threads.map((t) =>
          t.id === threadId
            ? { ...t, msgs: [...t.msgs, { id: uid('c'), from: 'me', text }] }
            : t,
        ),
      },
    }));
    setStatus(`Sent to ${threadName}`);
  };

  return (
    <div style={{ display: 'flex', flex: 1, minHeight: 0, fontSize: 12.5, color: 'var(--pa-ink)' }}>
      {/* Thread rail */}
      <div
        data-pa="msg.threadlist"
        style={{
          width: 142,
          flex: 'none',
          display: 'flex',
          flexDirection: 'column',
          gap: 3,
          padding: '12px 8px',
          borderRight: '1px solid var(--pa-line)',
          background: 'var(--pa-soft)',
        }}
      >
        <div style={{ padding: '2px 6px 8px', fontWeight: 700, fontSize: 13 }}>Messages</div>
        {store.threads.map((t) => {
          const isActive = t.id === active?.id;
          const last = t.msgs[t.msgs.length - 1];
          return (
            <button
              key={t.id}
              data-pa={`msg.thread.${t.id}`}
              onClick={() =>
                set((s) => ({ ...s, messages: { ...s.messages, active: t.id, draft: '' } }))
              }
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: 8,
                width: '100%',
                padding: '7px 7px',
                border: '1px solid transparent',
                borderRadius: 9,
                textAlign: 'left',
                background: isActive
                  ? 'color-mix(in srgb, var(--pa-accent) 11%, transparent)'
                  : 'transparent',
                borderColor: isActive ? 'color-mix(in srgb, var(--pa-accent) 24%, transparent)' : 'transparent',
              }}
            >
              <Avatar name={t.name} hue={t.hue} size={26} />
              <span style={{ minWidth: 0, flex: 1 }}>
                <span
                  style={{
                    display: 'block',
                    fontSize: 12,
                    fontWeight: 600,
                    overflow: 'hidden',
                    textOverflow: 'ellipsis',
                    whiteSpace: 'nowrap',
                  }}
                >
                  {t.name}
                </span>
                <span
                  style={{
                    display: 'block',
                    fontSize: 10.5,
                    color: 'var(--pa-muted)',
                    overflow: 'hidden',
                    textOverflow: 'ellipsis',
                    whiteSpace: 'nowrap',
                  }}
                >
                  {last ? last.text : 'No messages yet'}
                </span>
              </span>
            </button>
          );
        })}
        <div style={{ flex: 1 }} />
        <div style={{ padding: '0 6px', fontSize: 10.5, color: 'var(--pa-muted)' }}>{store.threads.length} conversations</div>
      </div>

      {/* Conversation */}
      <div style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column' }}>
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: 9,
            padding: '10px 14px',
            borderBottom: '1px solid var(--pa-line)',
          }}
        >
          {active && <Avatar name={active.name} hue={active.hue} size={28} />}
          <div style={{ minWidth: 0 }}>
            <div style={{ fontSize: 13, fontWeight: 700, lineHeight: 1.2 }}>{active ? active.name : 'No thread'}</div>
            <div data-pa="msg.status" style={{ fontSize: 11, color: 'var(--pa-muted)', marginTop: 2 }}>
              {status}
            </div>
          </div>
        </div>

        <div
          ref={logRef}
          data-pa="msg.log"
          className="pa-scroll"
          style={{ flex: 1, minHeight: 0, padding: '14px 14px 8px', display: 'flex', flexDirection: 'column', gap: 8 }}
        >
          {active?.msgs.map((m) => (
            <div
              key={m.id}
              style={{
                display: 'flex',
                justifyContent: m.from === 'me' ? 'flex-end' : 'flex-start',
              }}
            >
              <div
                style={{
                  maxWidth: '80%',
                  padding: '8px 11px',
                  borderRadius: 14,
                  fontSize: 12.5,
                  lineHeight: 1.45,
                  whiteSpace: 'pre-wrap',
                  wordBreak: 'break-word',
                  background: m.from === 'me' ? 'var(--pa-accent)' : 'var(--pa-soft)',
                  color: m.from === 'me' ? '#fff' : 'var(--pa-ink)',
                  border: m.from === 'me' ? '1px solid transparent' : '1px solid var(--pa-line)',
                  borderBottomRightRadius: m.from === 'me' ? 4 : 14,
                  borderBottomLeftRadius: m.from === 'me' ? 14 : 4,
                }}
              >
                {m.text}
              </div>
            </div>
          ))}
        </div>

        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: 7,
            padding: '10px 12px',
            borderTop: '1px solid var(--pa-line)',
          }}
        >
          <input
            data-pa="msg.input"
            className="pa-input"
            placeholder={active ? `Message ${active.name}` : 'Pick a conversation'}
            value={store.draft}
            disabled={!active}
            onChange={(e) =>
              set((s) => ({ ...s, messages: { ...s.messages, draft: e.target.value } }))
            }
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.shiftKey) {
                e.preventDefault();
                send();
              }
            }}
            style={{ flex: 1, borderRadius: 99, height: 32, padding: '0 12px' }}
          />
          <button
            data-pa="msg.send"
            className="pa-btn"
            onClick={send}
            disabled={!store.draft.trim() || !active}
            style={{ width: 32, height: 32, padding: 0, borderRadius: 99, flex: 'none' }}
            title="Send"
          >
            <IconSend />
          </button>
        </div>
      </div>
    </div>
  );
}
