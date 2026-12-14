import { useMemo, useState, type CSSProperties } from 'react';
import { uid, useDesktop } from '../lib/store';
import type { FileItem, FilesState } from '../lib/types';

function formatSize(bytes: number): string {
  if (bytes <= 0) return '—';
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function kindLabel(kind: FileItem['kind']): string {
  if (kind === 'folder') return 'Folder';
  if (kind === 'image') return 'Image';
  return 'Document';
}

function KindIcon({ kind }: { kind: FileItem['kind'] }) {
  const common = {
    width: 15,
    height: 15,
    viewBox: '0 0 16 16',
    fill: 'none',
    stroke: 'currentColor',
    strokeWidth: 1.3,
    strokeLinecap: 'round' as const,
    strokeLinejoin: 'round' as const,
  };
  if (kind === 'folder') {
    return (
      <svg {...common} style={{ color: '#e3a008' }}>
        <path d="M2 4.2c0-.7.5-1.2 1.2-1.2h3l1.4 1.6h5.2c.7 0 1.2.5 1.2 1.2v5.8c0 .7-.5 1.2-1.2 1.2H3.2c-.7 0-1.2-.5-1.2-1.2z" />
      </svg>
    );
  }
  if (kind === 'image') {
    return (
      <svg {...common} style={{ color: '#e0568c' }}>
        <rect x="2" y="2.8" width="12" height="10.4" rx="1.6" />
        <circle cx="5.7" cy="6.1" r="1" />
        <path d="M2.6 11.6l3.3-3.1 2.4 2.2 2-1.8 3.1 2.8" />
      </svg>
    );
  }
  return (
    <svg {...common} style={{ color: '#5b7cfa' }}>
      <path d="M4 2h5.2L12.5 5.2V13c0 .6-.4 1-1 1H4c-.6 0-1-.4-1-1V3c0-.6.4-1 1-1z" />
      <path d="M9 2v3.4h3.4M5.4 8.2h5M5.4 10.6h3.6" />
    </svg>
  );
}

export default function Files() {
  const { state, set } = useDesktop();
  const { items, selected, sort } = state.files;
  const [view, setView] = useState<'all' | 'trash'>('all');
  const [query, setQuery] = useState('');

  const patch = (fn: (f: FilesState) => FilesState) =>
    set((s) => ({ ...s, files: fn(s.files) }));

  const trashedCount = items.filter((i) => i.deleted).length;
  const keptCount = items.filter((i) => !i.deleted).length;

  const visible = useMemo(() => {
    const q = query.trim().toLowerCase();
    return items
      .filter((i) => (view === 'trash' ? i.deleted : !i.deleted))
      .filter((i) => (q ? i.name.toLowerCase().includes(q) : true))
      .slice()
      .sort((a, b) => {
        if (a.kind === 'folder' && b.kind !== 'folder') return -1;
        if (b.kind === 'folder' && a.kind !== 'folder') return 1;
        if (sort === 'size') return b.size - a.size || a.name.localeCompare(b.name);
        return a.name.localeCompare(b.name);
      });
  }, [items, view, query, sort]);

  const selectedItem = items.find((i) => i.id === selected && i.deleted === (view === 'trash')) ?? null;

  const newFolder = () => {
    const item: FileItem = {
      id: uid('f'),
      name: 'New folder',
      kind: 'folder',
      size: 0,
      deleted: false,
      parent: null,
    };
    patch((f) => ({ ...f, items: [...f.items, item], selected: item.id }));
    setView('all');
  };

  const toggleSort = () => patch((f) => ({ ...f, sort: f.sort === 'name' ? 'size' : 'name' }));

  const moveToTrash = (id: string) => {
    patch((f) => ({
      ...f,
      items: f.items.map((i) => (i.id === id ? { ...i, deleted: true } : i)),
      selected: null,
    }));
  };

  const restore = (id: string) => {
    patch((f) => ({
      ...f,
      items: f.items.map((i) => (i.id === id ? { ...i, deleted: false } : i)),
      selected: null,
    }));
  };

  const emptyTrash = () => {
    patch((f) => ({ ...f, items: f.items.filter((i) => !i.deleted), selected: null }));
  };

  const railItem = (active: boolean): CSSProperties => ({
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'space-between',
    width: '100%',
    height: 28,
    padding: '0 8px',
    border: 'none',
    borderRadius: 7,
    background: active ? 'color-mix(in srgb, var(--pa-accent) 12%, transparent)' : 'transparent',
    color: active ? 'var(--pa-accent)' : 'var(--pa-ink)',
    fontSize: 12.5,
    fontWeight: active ? 600 : 500,
    textAlign: 'left',
  });

  return (
    <div style={{ display: 'flex', width: '100%', height: '100%', minHeight: 0, fontSize: 12.5 }}>
      {/* Rail */}
      <div
        style={{
          width: 148,
          flex: 'none',
          padding: '10px 8px',
          borderRight: '1px solid var(--pa-line)',
          background: 'var(--pa-soft)',
          display: 'flex',
          flexDirection: 'column',
          gap: 2,
        }}
      >
        <div
          style={{
            fontSize: 10.5,
            fontWeight: 700,
            letterSpacing: '0.06em',
            textTransform: 'uppercase',
            color: 'var(--pa-muted)',
            padding: '2px 8px 6px',
          }}
        >
          Library
        </div>
        <button data-pa="files.all" style={railItem(view === 'all')} onClick={() => setView('all')}>
          <span>All files</span>
          <span style={{ fontSize: 11, opacity: 0.65 }}>{keptCount}</span>
        </button>
        <button data-pa="files.trash" style={railItem(view === 'trash')} onClick={() => setView('trash')}>
          <span>Trash</span>
          <span style={{ fontSize: 11, opacity: 0.65 }}>{trashedCount}</span>
        </button>
        <div style={{ flex: 1 }} />
        <div
          style={{
            padding: '8px',
            borderRadius: 8,
            border: '1px solid var(--pa-line)',
            background: 'var(--pa-panel)',
            color: 'var(--pa-muted)',
            fontSize: 11,
            lineHeight: 1.45,
          }}
        >
          {view === 'trash'
            ? 'Items in Trash stay here until you empty it.'
            : 'Click a file to preview it.'}
        </div>
      </div>

      {/* Main */}
      <div style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column' }}>
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: 8,
            padding: '9px 12px',
            borderBottom: '1px solid var(--pa-line)',
          }}
        >
          <div style={{ position: 'relative', flex: 1, minWidth: 0 }}>
            <input
              data-pa="files.search"
              className="pa-input"
              placeholder="Search files"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              style={{ paddingLeft: 28 }}
            />
            <svg
              width="13"
              height="13"
              viewBox="0 0 16 16"
              fill="none"
              stroke="var(--pa-muted)"
              strokeWidth="1.5"
              strokeLinecap="round"
              style={{ position: 'absolute', left: 9, top: 8.5, pointerEvents: 'none' }}
            >
              <circle cx="7" cy="7" r="4.4" />
              <path d="M10.4 10.4L14 14" />
            </svg>
          </div>
          <button data-pa="files.sort" className="pa-btn" data-variant="ghost" onClick={toggleSort}>
            Sort: {sort === 'name' ? 'Name' : 'Size'}
          </button>
          <button data-pa="files.newfolder" className="pa-btn" onClick={newFolder}>
            New folder
          </button>
        </div>

        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            padding: '7px 12px 5px',
            fontSize: 11,
            color: 'var(--pa-muted)',
            fontWeight: 600,
            letterSpacing: '0.03em',
          }}
        >
          <span data-pa="files.count">
            {visible.length} {visible.length === 1 ? 'item' : 'items'}
            {query.trim() ? ` matching “${query.trim()}”` : ''}
          </span>
          <span style={{ textTransform: 'uppercase', fontSize: 10, letterSpacing: '0.07em' }}>
            {view === 'trash' ? 'Trash' : 'On this PC'}
          </span>
        </div>

        <div data-pa="files.list" className="pa-scroll" style={{ flex: 1, minHeight: 0, padding: '0 8px 10px' }}>
          {visible.length === 0 ? (
            <div
              style={{
                display: 'grid',
                placeItems: 'center',
                height: '100%',
                minHeight: 120,
                color: 'var(--pa-muted)',
                fontSize: 12,
                textAlign: 'center',
                lineHeight: 1.6,
              }}
            >
              {view === 'trash' ? 'Trash is empty.' : query.trim() ? 'No files match your search.' : 'This folder is empty.'}
            </div>
          ) : (
            visible.map((item) => {
              const active = selectedItem?.id === item.id;
              return (
                <button
                  key={item.id}
                  data-pa={`files.item.${item.id}`}
                  onClick={() => patch((f) => ({ ...f, selected: item.id }))}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: 9,
                    width: '100%',
                    height: 32,
                    padding: '0 8px',
                    border: 'none',
                    borderRadius: 7,
                    background: active ? 'color-mix(in srgb, var(--pa-accent) 13%, transparent)' : 'transparent',
                    color: 'var(--pa-ink)',
                    textAlign: 'left',
                    fontSize: 12.5,
                  }}
                >
                  <KindIcon kind={item.kind} />
                  <span
                    style={{
                      flex: 1,
                      minWidth: 0,
                      overflow: 'hidden',
                      textOverflow: 'ellipsis',
                      whiteSpace: 'nowrap',
                      fontWeight: active ? 600 : 450,
                    }}
                  >
                    {item.name}
                  </span>
                  <span style={{ width: 62, textAlign: 'right', fontSize: 11.5, color: 'var(--pa-muted)' }}>
                    {item.kind === 'folder' ? 'Folder' : formatSize(item.size)}
                  </span>
                </button>
              );
            })
          )}
        </div>

        {view === 'trash' && trashedCount > 0 && (
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: 8,
              padding: '8px 12px',
              borderTop: '1px solid var(--pa-line)',
              background: 'var(--pa-soft)',
            }}
          >
            <span style={{ fontSize: 11.5, color: 'var(--pa-muted)' }}>
              {trashedCount} {trashedCount === 1 ? 'item' : 'items'} in Trash
            </span>
            <button data-pa="files.emptytrash" className="pa-btn" data-variant="danger" onClick={emptyTrash}>
              Empty Trash
            </button>
          </div>
        )}
      </div>

      {/* Preview */}
      <div
        data-pa="files.preview"
        style={{
          width: 176,
          flex: 'none',
          borderLeft: '1px solid var(--pa-line)',
          padding: '14px 12px',
          display: 'flex',
          flexDirection: 'column',
          gap: 10,
          background: 'var(--pa-panel)',
        }}
      >
        {selectedItem ? (
          <>
            <div
              style={{
                height: 92,
                borderRadius: 10,
                display: 'grid',
                placeItems: 'center',
                background: 'var(--pa-soft)',
                border: '1px solid var(--pa-line)',
                color: 'var(--pa-muted)',
              }}
            >
              <div style={{ transform: 'scale(2.4)' }}>
                <KindIcon kind={selectedItem.kind} />
              </div>
            </div>
            <div style={{ fontWeight: 650, fontSize: 13, wordBreak: 'break-word' }}>{selectedItem.name}</div>
            <div style={{ display: 'grid', gap: 4, fontSize: 11.5, color: 'var(--pa-muted)' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                <span>Kind</span>
                <span style={{ color: 'var(--pa-ink)' }}>{kindLabel(selectedItem.kind)}</span>
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                <span>Size</span>
                <span style={{ color: 'var(--pa-ink)' }}>
                  {selectedItem.kind === 'folder' ? '—' : formatSize(selectedItem.size)}
                </span>
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                <span>Location</span>
                <span style={{ color: 'var(--pa-ink)' }}>{view === 'trash' ? 'Trash' : 'Parachute PC'}</span>
              </div>
            </div>
            <div style={{ flex: 1 }} />
            {view === 'trash' ? (
              <button
                data-pa="files.restore"
                className="pa-btn"
                data-variant="ghost"
                onClick={() => restore(selectedItem.id)}
              >
                Put back
              </button>
            ) : (
              <button
                data-pa="files.moveToTrash"
                className="pa-btn"
                data-variant="ghost"
                onClick={() => moveToTrash(selectedItem.id)}
              >
                Move to Trash
              </button>
            )}
          </>
        ) : (
          <div
            style={{
              flex: 1,
              display: 'grid',
              placeItems: 'center',
              textAlign: 'center',
              color: 'var(--pa-muted)',
              fontSize: 11.5,
              lineHeight: 1.55,
            }}
          >
            Select a file to see its details.
          </div>
        )}
      </div>
    </div>
  );
}
