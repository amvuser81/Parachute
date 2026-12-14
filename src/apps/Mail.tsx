import { useState, type CSSProperties } from 'react';
import { uid, useDesktop } from '../lib/store';
import type { MailMessage } from '../lib/types';

const SELF = 'you@parachute.app';

function IconInbox() {
  return (
    <svg width="14" height="14" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round">
      <path d="M2 9.5 3.6 3h8.8L14 9.5V13H2V9.5Z" />
      <path d="M2 9.5h3.2l1 1.6h3.6l1-1.6H14" />
    </svg>
  );
}

function IconSend() {
  return (
    <svg width="14" height="14" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round">
      <path d="M14 2 7.2 8.8" />
      <path d="M14 2 9.6 14 7.2 8.8 2 6.4 14 2Z" />
    </svg>
  );
}

function IconPen() {
  return (
    <svg width="14" height="14" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round">
      <path d="M11.3 2.4 13.6 4.7 5.8 12.5 3 13l.5-2.8 7.8-7.8Z" />
    </svg>
  );
}

export default function Mail() {
  const { state, set } = useDesktop();
  const mail = state.mail;
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [status, setStatus] = useState('Ready');

  const unread = mail.messages.filter((m) => m.box === 'inbox' && !m.read).length;
  const list = mail.messages.filter((m) => m.box === mail.view);
  const selected =
    mail.view === 'compose'
      ? null
      : (list.find((m) => m.id === selectedId) ?? list[0] ?? null);

  const setView = (view: MailMessage['box'] | 'compose') => {
    setSelectedId(null);
    set((s) => ({ ...s, mail: { ...s.mail, view } }));
  };

  const setDraft = (patch: Partial<{ to: string; subject: string; body: string }>) => {
    set((s) => ({ ...s, mail: { ...s.mail, draft: { ...s.mail.draft, ...patch } } }));
  };

  const openMessage = (id: string) => {
    setSelectedId(id);
    set((s) => ({
      ...s,
      mail: {
        ...s.mail,
        messages: s.mail.messages.map((m) => (m.id === id ? { ...m, read: true } : m)),
      },
    }));
  };

  const send = () => {
    const to = mail.draft.to.trim();
    if (!to) return;
    const subject = mail.draft.subject.trim() || '(no subject)';
    const body = mail.draft.body.trim();
    const msg: MailMessage = {
      id: uid('m'),
      from: SELF,
      to,
      subject,
      body,
      when: 'now',
      box: 'sent',
      read: true,
    };
    set((s) => ({
      ...s,
      mail: {
        ...s.mail,
        messages: [msg, ...s.mail.messages],
        draft: { to: '', subject: '', body: '' },
        view: 'sent',
      },
    }));
    setStatus(`Sent to ${to}`);
    setSelectedId(msg.id);
  };

  const navBtn = (active: boolean): CSSProperties => ({
    display: 'flex',
    alignItems: 'center',
    gap: 8,
    width: '100%',
    height: 30,
    padding: '0 9px',
    border: 'none',
    borderRadius: 8,
    background: active ? 'color-mix(in srgb, var(--pa-accent) 12%, transparent)' : 'transparent',
    color: active ? 'var(--pa-ink)' : 'var(--pa-muted)',
    fontSize: 12.5,
    fontWeight: active ? 600 : 500,
    textAlign: 'left',
  });

  const fieldLabel: CSSProperties = {
    fontSize: 11,
    fontWeight: 600,
    color: 'var(--pa-muted)',
    letterSpacing: '0.03em',
    textTransform: 'uppercase',
  };

  const badge: CSSProperties = {
    marginLeft: 'auto',
    minWidth: 18,
    height: 18,
    padding: '0 5px',
    borderRadius: 99,
    background: 'var(--pa-accent)',
    color: '#fff',
    fontSize: 10.5,
    fontWeight: 700,
    display: 'grid',
    placeItems: 'center',
  };

  return (
    <div style={{ display: 'flex', flex: 1, minHeight: 0, fontSize: 12.5, color: 'var(--pa-ink)' }}>
      {/* Rail */}
      <div
        style={{
          width: 138,
          flex: 'none',
          display: 'flex',
          flexDirection: 'column',
          gap: 4,
          padding: '12px 8px',
          borderRight: '1px solid var(--pa-line)',
          background: 'var(--pa-soft)',
        }}
      >
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: 7,
            padding: '2px 6px 8px',
            fontWeight: 700,
            fontSize: 13,
          }}
        >
          Mail
          <span
            data-pa="mail.inboxcount"
            style={{ marginLeft: 'auto', fontSize: 10.5, fontWeight: 600, color: 'var(--pa-muted)' }}
          >
            {unread} unread
          </span>
        </div>
        <button
          data-pa="mail.compose"
          className="pa-btn"
          onClick={() => {
            setStatus('New message');
            setView('compose');
          }}
          style={{ width: '100%', marginBottom: 6 }}
        >
          <IconPen /> Compose
        </button>
        <button data-pa="mail.tab.inbox" style={navBtn(mail.view === 'inbox')} onClick={() => setView('inbox')}>
          <IconInbox /> Inbox
          {unread > 0 && <span style={badge}>{unread}</span>}
        </button>
        <button data-pa="mail.tab.sent" style={navBtn(mail.view === 'sent')} onClick={() => setView('sent')}>
          <IconSend /> Sent
        </button>
        <div style={{ flex: 1 }} />
        <div style={{ padding: '0 6px', fontSize: 10.5, color: 'var(--pa-muted)', lineHeight: 1.5 }}>
          {SELF}
        </div>
      </div>

      {/* List */}
      {mail.view !== 'compose' && (
        <div
          style={{
            width: 212,
            flex: 'none',
            display: 'flex',
            flexDirection: 'column',
            borderRight: '1px solid var(--pa-line)',
            minHeight: 0,
          }}
        >
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              padding: '9px 12px 6px',
              fontSize: 11,
              fontWeight: 700,
              letterSpacing: '0.04em',
              color: 'var(--pa-muted)',
              textTransform: 'uppercase',
            }}
          >
            <span>
              {mail.view === 'inbox' ? 'Inbox' : 'Sent'} · {list.length}
            </span>
            <button
              data-pa="mail.tab.compose"
              title="Compose"
              onClick={() => {
                setStatus('New message');
                setView('compose');
              }}
              style={{
                border: 'none',
                background: 'transparent',
                color: 'var(--pa-muted)',
                padding: 2,
                display: 'grid',
                placeItems: 'center',
              }}
            >
              <IconPen />
            </button>
          </div>
          <div className="pa-scroll" style={{ flex: 1, minHeight: 0, padding: '0 6px 8px' }}>
            {list.length === 0 && (
              <div style={{ padding: '18px 8px', fontSize: 11.5, color: 'var(--pa-muted)', lineHeight: 1.5 }}>
                No messages here yet.
              </div>
            )}
            {list.map((m) => {
              const active = selected?.id === m.id;
              const who = m.box === 'inbox' ? m.from : m.to;
              return (
                <button
                  key={m.id}
                  data-pa={`mail.item.${m.id}`}
                  onClick={() => openMessage(m.id)}
                  style={{
                    display: 'block',
                    width: '100%',
                    textAlign: 'left',
                    border: '1px solid transparent',
                    borderRadius: 8,
                    padding: '7px 8px',
                    marginBottom: 3,
                    background: active
                      ? 'color-mix(in srgb, var(--pa-accent) 10%, transparent)'
                      : 'transparent',
                    borderColor: active ? 'color-mix(in srgb, var(--pa-accent) 22%, transparent)' : 'transparent',
                  }}
                >
                  <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                    {!m.read && m.box === 'inbox' && (
                      <span
                        style={{
                          width: 6,
                          height: 6,
                          borderRadius: 99,
                          background: 'var(--pa-accent)',
                          flex: 'none',
                        }}
                      />
                    )}
                    <span
                      style={{
                        fontWeight: m.read ? 500 : 700,
                        fontSize: 12,
                        overflow: 'hidden',
                        textOverflow: 'ellipsis',
                        whiteSpace: 'nowrap',
                      }}
                    >
                      {who}
                    </span>
                    <span style={{ marginLeft: 'auto', fontSize: 10.5, color: 'var(--pa-muted)' }}>{m.when}</span>
                  </div>
                  <div
                    style={{
                      fontSize: 11.5,
                      fontWeight: m.read ? 500 : 600,
                      overflow: 'hidden',
                      textOverflow: 'ellipsis',
                      whiteSpace: 'nowrap',
                    }}
                  >
                    {m.subject}
                  </div>
                  <div
                    style={{
                      fontSize: 11,
                      color: 'var(--pa-muted)',
                      overflow: 'hidden',
                      textOverflow: 'ellipsis',
                      whiteSpace: 'nowrap',
                    }}
                  >
                    {m.body}
                  </div>
                </button>
              );
            })}
          </div>
        </div>
      )}

      {/* Reading / Compose */}
      <div
        className="pa-scroll"
        style={{ flex: 1, minWidth: 0, minHeight: 0, display: 'flex', flexDirection: 'column', padding: '14px 16px' }}
      >
        {mail.view === 'compose' ? (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 10, flex: 1 }}>
            <div style={{ fontSize: 14, fontWeight: 700 }}>New message</div>
            <label style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
              <span style={fieldLabel}>To</span>
              <input
                data-pa="mail.to"
                className="pa-input"
                placeholder="name@example.com"
                value={mail.draft.to}
                onChange={(e) => setDraft({ to: e.target.value })}
              />
            </label>
            <label style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
              <span style={fieldLabel}>Subject</span>
              <input
                data-pa="mail.subject"
                className="pa-input"
                placeholder="Subject"
                value={mail.draft.subject}
                onChange={(e) => setDraft({ subject: e.target.value })}
              />
            </label>
            <label style={{ display: 'flex', flexDirection: 'column', gap: 4, flex: 1, minHeight: 90 }}>
              <span style={fieldLabel}>Message</span>
              <textarea
                data-pa="mail.body"
                className="pa-input pa-scroll"
                placeholder="Write your message..."
                value={mail.draft.body}
                onChange={(e) => setDraft({ body: e.target.value })}
                style={{ flex: 1, minHeight: 80 }}
              />
            </label>
            <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
              <button
                data-pa="mail.send"
                className="pa-btn"
                onClick={send}
                disabled={!mail.draft.to.trim()}
              >
                <IconSend /> Send
              </button>
              <span data-pa="mail.status" style={{ fontSize: 11.5, color: 'var(--pa-muted)' }}>
                {status}
              </span>
            </div>
          </div>
        ) : selected ? (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 10, flex: 1 }}>
            <div style={{ display: 'flex', alignItems: 'flex-start', gap: 10 }}>
              <div
                style={{
                  width: 32,
                  height: 32,
                  borderRadius: 99,
                  flex: 'none',
                  display: 'grid',
                  placeItems: 'center',
                  background: 'color-mix(in srgb, var(--pa-accent) 16%, transparent)',
                  color: 'var(--pa-accent)',
                  fontWeight: 700,
                  fontSize: 12,
                }}
              >
                {(selected.box === 'inbox' ? selected.from : selected.to).slice(0, 1).toUpperCase()}
              </div>
              <div style={{ minWidth: 0, flex: 1 }}>
                <div style={{ fontSize: 14, fontWeight: 700, lineHeight: 1.3 }}>{selected.subject}</div>
                <div style={{ fontSize: 11.5, color: 'var(--pa-muted)', marginTop: 3 }}>
                  {selected.box === 'inbox' ? `From ${selected.from}` : `To ${selected.to}`} · {selected.when}
                </div>
              </div>
            </div>
            <div style={{ height: 1, background: 'var(--pa-line)' }} />
            <div style={{ fontSize: 12.5, lineHeight: 1.65, whiteSpace: 'pre-wrap' }}>{selected.body}</div>
            <div style={{ flex: 1 }} />
            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <button
                className="pa-btn"
                data-variant="ghost"
                onClick={() => {
                  setStatus('New message');
                  set((s) => ({
                    ...s,
                    mail: {
                      ...s.mail,
                      draft: {
                        to: selected.box === 'inbox' ? '' : selected.to,
                        subject: selected.subject.startsWith('Re:') ? selected.subject : `Re: ${selected.subject}`,
                        body: '',
                      },
                      view: 'compose',
                    },
                  }));
                }}
              >
                Reply
              </button>
              <span data-pa="mail.status" style={{ fontSize: 11.5, color: 'var(--pa-muted)' }}>
                {status}
              </span>
            </div>
          </div>
        ) : (
          <div
            style={{
              flex: 1,
              display: 'grid',
              placeItems: 'center',
              textAlign: 'center',
              color: 'var(--pa-muted)',
              fontSize: 12,
              lineHeight: 1.6,
            }}
          >
            <div>
              Nothing selected.
              <br />
              <button
                className="pa-btn"
                data-variant="ghost"
                style={{ marginTop: 10 }}
                onClick={() => {
                  setStatus('New message');
                  setView('compose');
                }}
              >
                Write a message
              </button>
              <div data-pa="mail.status" style={{ marginTop: 10, fontSize: 11.5 }}>
                {status}
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
