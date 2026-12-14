import { useState } from 'react';
import { useDesktop } from '../lib/store';
import type { PhotoFilter, PhotoItem } from '../lib/types';

const filterCss: Record<PhotoFilter, string> = {
  none: 'none',
  mono: 'grayscale(1) contrast(1.05)',
  warm: 'sepia(.45) saturate(1.25)',
  cool: 'hue-rotate(18deg) saturate(1.1)',
};

const filterLabel: Record<PhotoFilter, string> = {
  none: 'Original',
  mono: 'Mono',
  warm: 'Warm',
  cool: 'Cool',
};

function PhotoArt({ hue, seed, filter }: { hue: number; seed: number; filter: PhotoFilter }) {
  return (
    <div
      style={{
        position: 'absolute',
        inset: 0,
        background: `linear-gradient(170deg, hsl(${hue} 72% 76%), hsl(${(hue + 26) % 360} 64% 56%) 54%, hsl(${(hue + 310) % 360} 42% 34%))`,
        filter: filterCss[filter],
        transition: 'filter .35s ease',
      }}
    >
      <div
        style={{
          position: 'absolute',
          left: `${14 + (seed % 5) * 9}%`,
          top: `${14 + (seed % 3) * 6}%`,
          width: '32%',
          height: '34%',
          borderRadius: '50%',
          background: 'rgba(255,255,255,.6)',
          filter: 'blur(16px)',
        }}
      />
      <div
        style={{
          position: 'absolute',
          left: 0,
          right: 0,
          bottom: 0,
          height: '46%',
          background: `linear-gradient(180deg, hsl(${(hue + 120) % 360} 36% 28% / .35), hsl(${(hue + 140) % 360} 42% 16% / .88))`,
          clipPath:
            'polygon(0 48%, 16% 24%, 32% 44%, 52% 12%, 72% 40%, 100% 18%, 100% 100%, 0 100%)',
        }}
      />
    </div>
  );
}

export default function Photos() {
  const { state, set } = useDesktop();
  const { items, selected, maskOpen } = state.photos;
  const current: PhotoItem | undefined = items.find((p) => p.id === selected) ?? items[0];
  const [note, setNote] = useState('');
  const [exported, setExported] = useState('');
  const [brush, setBrush] = useState(24);

  const patchPhoto = (id: string, patch: Partial<PhotoItem>) => {
    set((s) => ({
      ...s,
      photos: {
        ...s.photos,
        items: s.photos.items.map((p) => (p.id === id ? { ...p, ...patch } : p)),
      },
    }));
  };

  const setMask = (open: boolean) => {
    set((s) => ({ ...s, photos: { ...s.photos, maskOpen: open } }));
  };

  if (!current) {
    return (
      <div style={{ flex: 1, display: 'grid', placeItems: 'center', color: 'var(--pa-muted)', fontSize: 12.5 }}>
        No photos in the library.
      </div>
    );
  }

  const filters: PhotoFilter[] = ['none', 'mono', 'warm', 'cool'];

  return (
    <div style={{ flex: 1, display: 'flex', flexDirection: 'column', minWidth: 0, background: 'var(--pa-panel)' }}>
      {/* Toolbar */}
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          gap: 6,
          padding: '8px 10px',
          borderBottom: '1px solid var(--pa-line)',
          background: 'var(--pa-soft)',
        }}
      >
        <span data-pa="photos.title" style={{ fontSize: 12.5, fontWeight: 650, marginRight: 'auto', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
          {current.title}
        </span>
        <button
          data-pa="photos.tool.crop"
          className="pa-btn"
          data-variant="ghost"
          style={{ height: 26, padding: '0 9px', fontSize: 11.5 }}
          onClick={() => { setNote('Crop is not available in this demo.'); setExported(''); }}
        >
          Crop
        </button>
        <button
          data-pa="photos.tool.adjust"
          className="pa-btn"
          data-variant="ghost"
          style={{ height: 26, padding: '0 9px', fontSize: 11.5 }}
          onClick={() => { setNote('Adjust is not available in this demo.'); setExported(''); }}
        >
          Adjust
        </button>
        <button
          data-pa="photos.tool.mask"
          className="pa-btn"
          style={{ height: 26, padding: '0 9px', fontSize: 11.5 }}
          onClick={() => setMask(!maskOpen)}
        >
          Layer mask
        </button>
        <button
          data-pa="photos.export"
          className="pa-btn"
          data-variant="ghost"
          style={{ height: 26, padding: '0 9px', fontSize: 11.5 }}
          onClick={() => {
            setExported(`Exported "${current.title}.png" to Pictures`);
            setNote('');
          }}
        >
          Export
        </button>
      </div>

      {/* Main photo */}
      <div style={{ position: 'relative', flex: 1, minHeight: 180, margin: '10px 12px 8px', borderRadius: 12, overflow: 'hidden', boxShadow: 'inset 0 0 0 1px rgba(0,0,0,.08)' }}>
        <PhotoArt hue={current.hue} seed={parseInt(current.id.replace(/\D/g, ''), 10) || 1} filter={current.filter} />
        <div style={{ position: 'absolute', left: 10, bottom: 10, display: 'flex', gap: 6, alignItems: 'center' }}>
          <span style={{ fontSize: 11, fontWeight: 600, color: '#fff', background: 'rgba(10,14,22,.5)', padding: '3px 8px', borderRadius: 999, backdropFilter: 'blur(8px)' }}>
            {current.tag}
          </span>
          <span data-pa="photos.usedfilter" style={{ fontSize: 11, fontWeight: 600, color: '#fff', background: 'rgba(10,14,22,.5)', padding: '3px 8px', borderRadius: 999, backdropFilter: 'blur(8px)' }}>
            {filterLabel[current.filter]}
          </span>
        </div>

        {maskOpen && (
          <div
            data-pa="photos.mask"
            style={{
              position: 'absolute',
              right: 10,
              top: 10,
              width: 168,
              padding: 10,
              borderRadius: 10,
              background: 'color-mix(in srgb, var(--pa-panel) 92%, transparent)',
              border: '1px solid var(--pa-line)',
              boxShadow: '0 10px 28px rgba(10,16,28,.25)',
              display: 'flex',
              flexDirection: 'column',
              gap: 8,
            }}
          >
            <div style={{ fontSize: 12, fontWeight: 650 }}>Layer mask</div>
            <div style={{ position: 'relative', height: 52, borderRadius: 8, border: '1px solid var(--pa-line)', background: 'var(--pa-soft)', overflow: 'hidden' }}>
              <div style={{ position: 'absolute', inset: 0, display: 'grid', placeItems: 'center', fontSize: 10.5, color: 'var(--pa-muted)' }}>
                Paint to reveal
              </div>
              <div style={{ position: 'absolute', left: 12, top: 14, width: brush, height: brush, borderRadius: '50%', background: 'radial-gradient(circle, rgba(47,107,255,.75), rgba(47,107,255,0))' }} />
            </div>
            <label style={{ fontSize: 11, color: 'var(--pa-muted)', display: 'flex', flexDirection: 'column', gap: 4 }}>
              Brush size <span style={{ color: 'var(--pa-ink)', fontWeight: 600 }}>{brush}px</span>
              <input
                data-pa="photos.mask.brush"
                type="range"
                min={8}
                max={48}
                step={2}
                value={brush}
                onChange={(e) => setBrush(Number(e.target.value))}
                style={{ accentColor: 'var(--pa-accent)' }}
              />
            </label>
            <button
              data-pa="photos.mask.done"
              className="pa-btn"
              style={{ height: 26, fontSize: 11.5 }}
              onClick={() => setMask(false)}
            >
              Done
            </button>
          </div>
        )}
      </div>

      {/* Status line */}
      <div style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '0 12px 6px', minHeight: 20 }}>
        {note && (
          <span data-pa="photos.note" style={{ fontSize: 11.5, color: 'var(--pa-muted)' }}>
            {note}
          </span>
        )}
        {exported && (
          <span data-pa="photos.exported" style={{ fontSize: 11.5, color: 'var(--pa-ok)', fontWeight: 600 }}>
            {exported}
          </span>
        )}
      </div>

      {/* Filter + star row */}
      <div style={{ display: 'flex', alignItems: 'center', gap: 6, padding: '0 12px 10px', flexWrap: 'wrap' }}>
        {filters.map((f) => {
          const active = current.filter === f;
          return (
            <button
              key={f}
              data-pa={`photos.filter.${f}`}
              className="pa-chip"
              style={{
                background: active ? 'var(--pa-accent)' : 'var(--pa-panel)',
                color: active ? '#fff' : 'var(--pa-ink)',
                borderColor: active ? 'transparent' : 'var(--pa-line)',
                height: 24,
                fontSize: 11.5,
              }}
              onClick={() => patchPhoto(current.id, { filter: f })}
            >
              {filterLabel[f]}
            </button>
          );
        })}
        <button
          data-pa="photos.star"
          className="pa-chip"
          style={{ marginLeft: 'auto', height: 24, fontSize: 11.5, color: current.starred ? '#e6a100' : 'var(--pa-ink)' }}
          onClick={() => patchPhoto(current.id, { starred: !current.starred })}
          aria-pressed={current.starred}
        >
          <svg width="12" height="12" viewBox="0 0 24 24" aria-hidden="true">
            <path
              d="M12 2.6l2.9 6 6.6.9-4.8 4.6 1.2 6.5L12 17.5 6.1 20.6l1.2-6.5L2.5 9.5l6.6-.9z"
              fill={current.starred ? 'currentColor' : 'none'}
              stroke="currentColor"
              strokeWidth="1.7"
              strokeLinejoin="round"
            />
          </svg>
          {current.starred ? 'Starred' : 'Star'}
        </button>
      </div>

      {/* Filmstrip */}
      <div
        data-pa="photos.grid"
        className="pa-scroll"
        style={{
          display: 'flex',
          gap: 8,
          padding: '10px 12px 12px',
          borderTop: '1px solid var(--pa-line)',
          background: 'var(--pa-soft)',
          overflowX: 'auto',
          overflowY: 'hidden',
        }}
      >
        {items.map((p) => {
          const isSel = p.id === current.id;
          return (
            <button
              key={p.id}
              data-pa={`photos.item.${p.id}`}
              title={p.title}
              onClick={() => {
                set((s) => ({ ...s, photos: { ...s.photos, selected: p.id } }));
                setNote('');
                setExported('');
              }}
              style={{
                position: 'relative',
                flex: 'none',
                width: 64,
                height: 48,
                borderRadius: 8,
                overflow: 'hidden',
                border: isSel ? '2px solid var(--pa-accent)' : '1px solid var(--pa-line)',
                padding: 0,
                background: 'transparent',
                boxShadow: isSel ? '0 0 0 3px color-mix(in srgb, var(--pa-accent) 20%, transparent)' : 'none',
              }}
            >
              <PhotoArt hue={p.hue} seed={parseInt(p.id.replace(/\D/g, ''), 10) || 1} filter={p.filter} />
              {p.starred && (
                <span style={{ position: 'absolute', right: 3, top: 2, width: 7, height: 7, borderRadius: '50%', background: '#ffc83d', boxShadow: '0 0 0 1.5px rgba(0,0,0,.25)' }} />
              )}
            </button>
          );
        })}
      </div>
    </div>
  );
}
