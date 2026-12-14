import { uid, useDesktop } from '../lib/store';
import type { Note, NotesState } from '../lib/types';

function formatWhen(ts: number): string {
  const d = new Date(ts);
  const now = new Date();
  const sameDay = d.toDateString() === now.toDateString();
  if (sameDay) {
    return d.toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' });
  }
  return d.toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
}

function fullWhen(ts: number): string {
  return new Date(ts).toLocaleString(undefined, {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function previewOf(body: string): string {
  const line = body.replace(/\s+/g, ' ').trim();
  return line.length ? line : 'No additional text';
}

export default function Notes() {
  const { state, set } = useDesktop();
  const { items, active } = state.notes;

  const patch = (fn: (n: NotesState) => NotesState) =>
    set((s) => ({ ...s, notes: fn(s.notes) }));

  const note: Note | undefined = items.find((n) => n.id === active) ?? items[0];

  const update = (id: string, change: Partial<Note>) => {
    patch((n) => ({
      ...n,
      items: n.items.map((item) =>
        item.id === id ? { ...item, ...change, updated: Date.now() } : item,
      ),
    }));
  };

  const addNote = () => {
    const fresh: Note = { id: uid('n'), title: 'Untitled note', body: '', updated: Date.now() };
    patch((n) => ({ ...n, items: [fresh, ...n.items], active: fresh.id }));
  };

  const removeNote = (id: string) => {
    patch((n) => {
      const remaining = n.items.filter((item) => item.id !== id);
      return {
        ...n,
        items: remaining,
        active: remaining.some((item) => item.id === n.active)
          ? n.active
          : remaining[0]?.id ?? '',
      };
    });
  };

  const count = items.length;

  return (
    <div style={{ display: 'flex', width: '100%', height: '100%', minHeight: 0, fontSize: 12.5 }}>
      {/* Note list */}
      <div
        style={{
          width: 132,
          flex: 'none',
          display: 'flex',
          flexDirection: 'column',
          borderRight: '1px solid var(--pa-line)',
          background: 'var(--pa-soft)',
          minHeight: 0,
        }}
      >
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            padding: '10px 9px 6px 10px',
          }}
        >
          <span
            data-pa="notes.count"
            style={{
              fontSize: 10.5,
              fontWeight: 700,
              letterSpacing: '0.06em',
              textTransform: 'uppercase',
              color: 'var(--pa-muted)',
            }}
          >
            {count} {count === 1 ? 'note' : 'notes'}
          </span>
          <button
            data-pa="notes.new"
            onClick={addNote}
            title="New note"
            style={{
              height: 22,
              padding: '0 8px',
              borderRadius: 6,
              border: '1px solid var(--pa-line)',
              background: 'var(--pa-panel)',
              color: 'var(--pa-accent)',
              fontSize: 11,
              fontWeight: 700,
            }}
          >
            + New
          </button>
        </div>

        <div data-pa="notes.list" className="pa-scroll" style={{ flex: 1, minHeight: 0, padding: '0 6px 8px' }}>
          {items.map((item) => {
            const isActive = note?.id === item.id;
            return (
              <button
                key={item.id}
                data-pa={`notes.item.${item.id}`}
                onClick={() => patch((n) => ({ ...n, active: item.id }))}
                style={{
                  display: 'block',
                  width: '100%',
                  textAlign: 'left',
                  padding: '7px 8px',
                  marginBottom: 3,
                  border: isActive ? '1px solid color-mix(in srgb, var(--pa-accent) 35%, transparent)' : '1px solid transparent',
                  borderRadius: 8,
                  background: isActive ? 'var(--pa-panel)' : 'transparent',
                  color: 'var(--pa-ink)',
                }}
              >
                <div
                  style={{
                    fontSize: 12,
                    fontWeight: 650,
                    overflow: 'hidden',
                    textOverflow: 'ellipsis',
                    whiteSpace: 'nowrap',
                  }}
                >
                  {item.title.trim() || 'Untitled note'}
                </div>
                <div
                  style={{
                    display: 'flex',
                    justifyContent: 'space-between',
                    gap: 4,
                    marginTop: 3,
                    fontSize: 10.5,
                    color: 'var(--pa-muted)',
                  }}
                >
                  <span
                    style={{
                      minWidth: 0,
                      overflow: 'hidden',
                      textOverflow: 'ellipsis',
                      whiteSpace: 'nowrap',
                    }}
                  >
                    {formatWhen(item.updated)}
                  </span>
                  <span
                    style={{
                      minWidth: 0,
                      overflow: 'hidden',
                      textOverflow: 'ellipsis',
                      whiteSpace: 'nowrap',
                      opacity: 0.8,
                    }}
                  >
                    {previewOf(item.body)}
                  </span>
                </div>
              </button>
            );
          })}
        </div>
      </div>

      {/* Editor */}
      <div style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', background: 'var(--pa-panel)' }}>
        {note ? (
          <>
            <div style={{ padding: '12px 14px 0' }}>
              <input
                data-pa="notes.title"
                value={note.title}
                onChange={(e) => update(note.id, { title: e.target.value })}
                placeholder="Title"
                aria-label="Note title"
                style={{
                  width: '100%',
                  border: 'none',
                  outline: 'none',
                  background: 'transparent',
                  color: 'var(--pa-ink)',
                  fontSize: 16,
                  fontWeight: 700,
                  letterSpacing: '-0.01em',
                  padding: 0,
                }}
              />
              <div
                data-pa="notes.updated"
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: 8,
                  marginTop: 6,
                  paddingBottom: 9,
                  borderBottom: '1px solid var(--pa-line)',
                  fontSize: 11,
                  color: 'var(--pa-muted)',
                }}
              >
                <span>Edited {fullWhen(note.updated)}</span>
                <button
                  data-pa="notes.delete"
                  onClick={() => removeNote(note.id)}
                  style={{
                    border: 'none',
                    background: 'transparent',
                    color: 'var(--pa-danger)',
                    fontSize: 11.5,
                    fontWeight: 600,
                    padding: '2px 4px',
                    borderRadius: 5,
                  }}
                >
                  Delete
                </button>
              </div>
            </div>
            <textarea
              data-pa="notes.body"
              className="pa-scroll"
              value={note.body}
              onChange={(e) => update(note.id, { body: e.target.value })}
              placeholder="Start writing…"
              aria-label="Note body"
              style={{
                flex: 1,
                minHeight: 0,
                width: '100%',
                border: 'none',
                outline: 'none',
                resize: 'none',
                background: 'transparent',
                color: 'var(--pa-ink)',
                fontSize: 12.5,
                lineHeight: 1.65,
                padding: '12px 14px',
              }}
            />
            <div
              style={{
                display: 'flex',
                justifyContent: 'space-between',
                padding: '7px 14px',
                borderTop: '1px solid var(--pa-line)',
                fontSize: 10.5,
                color: 'var(--pa-muted)',
                background: 'var(--pa-soft)',
              }}
            >
              <span>
                {note.body.trim() ? note.body.trim().split(/\s+/).length : 0} words
              </span>
              <span>{note.body.length} characters</span>
            </div>
          </>
        ) : (
          <div
            style={{
              flex: 1,
              display: 'grid',
              placeItems: 'center',
              textAlign: 'center',
              color: 'var(--pa-muted)',
              padding: 20,
              fontSize: 12,
              lineHeight: 1.6,
            }}
          >
            <div>
              <div style={{ marginBottom: 10 }}>No notes yet.</div>
              <button className="pa-btn" onClick={addNote}>
                New note
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
