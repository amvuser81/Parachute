import { useEffect, useState } from 'react';
import { bridge, type ReaderStatus } from '../lib/native';
import { useDesktop } from '../lib/store';
import type { SettingsState, Wallpaper } from '../lib/types';

const wallpapers: { id: Wallpaper; label: string; css: string }[] = [
  { id: 'aurora', label: 'Aurora', css: 'linear-gradient(155deg, #dfe6f5, #c7d3e9 45%, #d6dfef)' },
  { id: 'sunset', label: 'Sunset', css: 'linear-gradient(155deg, #ffd9c1, #ffb48f 42%, #f78d8d)' },
  { id: 'ocean', label: 'Ocean', css: 'linear-gradient(155deg, #c6f0ef, #93d5e8 45%, #7fb6ea)' },
  { id: 'graphite', label: 'Graphite', css: 'linear-gradient(155deg, #4a5262, #2c3342 50%, #1b2029)' },
];

const accents: { id: string; label: string; hex: string }[] = [
  { id: 'blue', label: 'Blue', hex: '#2f6bff' },
  { id: 'violet', label: 'Violet', hex: '#7a4bff' },
  { id: 'green', label: 'Green', hex: '#14a37f' },
  { id: 'rose', label: 'Rose', hex: '#ff4d7d' },
];

const sectionStyle = {
  padding: '14px 16px',
  borderBottom: '1px solid var(--pa-line)',
};

const labelStyle = {
  fontSize: 11,
  fontWeight: 700,
  letterSpacing: '.06em',
  textTransform: 'uppercase' as const,
  color: 'var(--pa-muted)',
  marginBottom: 10,
};

const headingStyle = {
  fontSize: 12.5,
  fontWeight: 650,
  marginBottom: 2,
};

const hintStyle = {
  fontSize: 11.5,
  color: 'var(--pa-muted)',
  lineHeight: 1.45,
};

export default function Settings() {
  const { state, set } = useDesktop();
  const s = state.settings;
  const [note, setNote] = useState('');
  const [version, setVersion] = useState<string>(typeof __APP_VERSION__ === 'string' ? __APP_VERSION__ : '');
  const [reader, setReader] = useState<ReaderStatus | null>(null);

  useEffect(() => {
    let alive = true;
    bridge?.appInfo().then(
      (info) => {
        if (alive && info.version) setVersion(info.version);
      },
      () => {},
    );
    let offReader: (() => void) | undefined;
    if (bridge) {
      bridge.readerStatus().then(
        (s) => {
          if (alive) setReader(s);
        },
        () => {},
      );
      offReader = bridge.onReader((s) => {
        if (alive) setReader(s);
      });
    }
    return () => {
      alive = false;
      if (typeof offReader === 'function') offReader();
    };
  }, []);

  const readerLabel = !bridge
    ? 'Windows OCR'
    : reader?.state === 'ready'
      ? 'Windows OCR · Ready'
      : reader?.state === 'starting'
        ? 'Windows OCR · Loading…'
        : reader?.state === 'error'
          ? 'Windows OCR · Off'
          : 'Windows OCR';

  const patch = (p: Partial<SettingsState>) => {
    set((prev) => ({ ...prev, settings: { ...prev.settings, ...p } }));
  };

  const activeWallpaper = wallpapers.find((w) => w.id === s.wallpaper);
  const activeAccent = accents.find((a) => a.hex === s.accent);

  return (
    <div className="pa-scroll" style={{ flex: 1, minWidth: 0, background: 'var(--pa-panel)' }}>
      {/* Appearance */}
      <section style={sectionStyle}>
        <div style={labelStyle}>Appearance</div>

        <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginBottom: 12 }}>
          <div style={{ width: 74, height: 46, borderRadius: 8, background: activeWallpaper?.css, border: '1px solid var(--pa-line)', flex: 'none', overflow: 'hidden', position: 'relative' }}>
            <div style={{ position: 'absolute', left: 8, top: 10, width: 22, height: 14, borderRadius: 3, background: 'rgba(255,255,255,.75)' }} />
            <div style={{ position: 'absolute', left: 14, top: 14, width: 22, height: 14, borderRadius: 3, background: 'rgba(255,255,255,.9)' }} />
          </div>
          <div style={{ minWidth: 0 }}>
            <div style={headingStyle}>Desktop wallpaper</div>
            <div style={hintStyle}>{activeWallpaper?.label ?? 'Aurora'} is in use.</div>
          </div>
        </div>

        <div style={{ display: 'flex', gap: 8, marginBottom: 14, flexWrap: 'wrap' }}>
          {wallpapers.map((w) => {
            const active = s.wallpaper === w.id;
            return (
              <button
                key={w.id}
                data-pa={`settings.wallpaper.${w.id}`}
                onClick={() => patch({ wallpaper: w.id })}
                style={{
                  display: 'flex',
                  flexDirection: 'column',
                  alignItems: 'center',
                  gap: 5,
                  padding: 0,
                  border: 'none',
                  background: 'transparent',
                  fontSize: 11.5,
                  fontWeight: active ? 650 : 500,
                  color: active ? 'var(--pa-ink)' : 'var(--pa-muted)',
                }}
                aria-pressed={active}
              >
                <span
                  style={{
                    width: 64,
                    height: 40,
                    borderRadius: 8,
                    background: w.css,
                    boxShadow: active
                      ? '0 0 0 2px var(--pa-panel), 0 0 0 4px var(--pa-accent)'
                      : 'inset 0 0 0 1px var(--pa-line)',
                    display: 'block',
                  }}
                />
                {w.label}
              </button>
            );
          })}
        </div>

        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '8px 0', marginBottom: 6 }}>
          <div>
            <div style={headingStyle}>Dark mode</div>
            <div style={hintStyle}>{s.dark ? 'On. Easy on the eyes at night.' : 'Off. The desktop uses light colors.'}</div>
          </div>
          <button
            data-pa="settings.dark"
            aria-pressed={s.dark}
            onClick={() => patch({ dark: !s.dark })}
            style={{
              width: 42,
              height: 24,
              borderRadius: 999,
              border: 'none',
              padding: 2,
              background: s.dark ? 'var(--pa-accent)' : 'var(--pa-line)',
              display: 'flex',
              justifyContent: s.dark ? 'flex-end' : 'flex-start',
              transition: 'background .18s ease',
              flex: 'none',
            }}
          >
            <span style={{ width: 20, height: 20, borderRadius: '50%', background: '#fff', boxShadow: '0 1px 3px rgba(0,0,0,.25)', display: 'block' }} />
          </button>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '8px 0' }}>
          <div>
            <div style={headingStyle}>Accent color</div>
            <div style={hintStyle}>{activeAccent?.label ?? 'Custom'} is used for buttons and highlights.</div>
          </div>
          <div style={{ display: 'flex', gap: 7 }}>
            {accents.map((a) => {
              const active = s.accent === a.hex;
              return (
                <button
                  key={a.id}
                  data-pa={`settings.accent.${a.id}`}
                  title={a.label}
                  aria-label={`${a.label} accent`}
                  aria-pressed={active}
                  onClick={() => patch({ accent: a.hex })}
                  style={{
                    width: 24,
                    height: 24,
                    borderRadius: '50%',
                    border: 'none',
                    background: a.hex,
                    boxShadow: active
                      ? '0 0 0 2px var(--pa-panel), 0 0 0 4px var(--pa-ink)'
                      : 'inset 0 0 0 1px rgba(0,0,0,.12)',
                  }}
                />
              );
            })}
          </div>
        </div>
      </section>

      {/* Parachute */}
      <section style={{ ...sectionStyle }}>
        <div style={labelStyle}>Parachute</div>

        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, padding: '8px 0 12px' }}>
          <div>
            <div style={headingStyle}>Version</div>
            <div style={hintStyle}>The Parachute build installed on this computer.</div>
          </div>
          <span data-pa="settings.version" style={{ fontSize: 12.5, fontWeight: 650, flex: 'none' }}>
            Version {version || 'unknown'}
          </span>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, padding: '8px 0 12px' }}>
          <div>
            <div style={headingStyle}>Screen reader</div>
            <div style={hintStyle}>
              {reader?.state === 'error'
                ? `The screen reader could not start: ${reader.error ?? 'unknown error'}.`
                : !bridge
                  ? 'Windows OCR reads your screen in about half a second once it is ready inside the installed Windows app.'
                  : 'Reads your screen in about half a second once it is ready in Live mode. It runs on this computer and needs no network.'}
            </div>
          </div>
          <span data-pa="settings.reader" style={{ fontSize: 12.5, fontWeight: 650, flex: 'none' }}>
            {readerLabel}
          </span>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, padding: '8px 0 12px' }}>
          <div>
            <div style={headingStyle}>Mouse speed</div>
            <div style={hintStyle}>Slow it down to follow the agent cursor, or speed it up to move fast.</div>
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, flex: 'none' }}>
            <input
              data-pa="settings.speed"
              type="range"
              min={0.5}
              max={3}
              step={0.25}
              value={s.cursorSpeed}
              onChange={(e) => patch({ cursorSpeed: Number(e.target.value) })}
              style={{ width: 110, accentColor: 'var(--pa-accent)' }}
            />
            <span style={{ fontSize: 12, fontWeight: 650, width: 34, textAlign: 'right' }}>{s.cursorSpeed.toFixed(2)}x</span>
          </div>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, padding: '8px 0 12px' }}>
          <div>
            <div style={headingStyle}>Model speed</div>
            <div style={hintStyle}>{s.tier === 'fastest' ? 'Fastest acts sooner and uses more of your weekly allowance.' : 'Default is up to 17x faster than step-by-step computer use.'}</div>
          </div>
          <div style={{ display: 'flex', background: 'var(--pa-soft)', padding: 3, borderRadius: 9, gap: 2, flex: 'none' }}>
            {(['default', 'fastest'] as const).map((tier) => {
              const active = s.tier === tier;
              return (
                <button
                  key={tier}
                  data-pa={`settings.tier.${tier}`}
                  aria-pressed={active}
                  onClick={() => patch({ tier })}
                  style={{
                    height: 26,
                    padding: '0 11px',
                    borderRadius: 7,
                    border: 'none',
                    background: active ? 'var(--pa-panel)' : 'transparent',
                    color: active ? 'var(--pa-ink)' : 'var(--pa-muted)',
                    fontSize: 11.5,
                    fontWeight: 650,
                    boxShadow: active ? '0 1px 4px rgba(16,24,40,.14)' : 'none',
                  }}
                >
                  {tier === 'default' ? 'Default' : 'Fastest'}
                </button>
              );
            })}
          </div>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '8px 0' }}>
          <div>
            <div style={headingStyle}>Voice input</div>
            <div style={hintStyle}>{s.voice ? 'Parachute listens when you hold the microphone button.' : 'Voice is off. Type your requests instead.'}</div>
          </div>
          <button
            data-pa="settings.voice"
            aria-pressed={s.voice}
            onClick={() => patch({ voice: !s.voice })}
            style={{
              width: 42,
              height: 24,
              borderRadius: 999,
              border: 'none',
              padding: 2,
              background: s.voice ? 'var(--pa-accent)' : 'var(--pa-line)',
              display: 'flex',
              justifyContent: s.voice ? 'flex-end' : 'flex-start',
              transition: 'background .18s ease',
              flex: 'none',
            }}
          >
            <span style={{ width: 20, height: 20, borderRadius: '50%', background: '#fff', boxShadow: '0 1px 3px rgba(0,0,0,.25)', display: 'block' }} />
          </button>
        </div>
      </section>

      <div style={{ padding: '14px 16px 18px' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 8 }}>
          <button
            data-pa="settings.done"
            className="pa-btn"
            data-variant="ghost"
            style={{ height: 27, fontSize: 11.5 }}
            onClick={() => setNote('Settings are saved as you change them.')}
          >
            Check status
          </button>
        </div>
        <div data-pa="settings.status" style={hintStyle}>
          {note || `Parachute ${s.tier === 'fastest' ? 'Fastest' : 'Default'} tier, cursor ${s.cursorSpeed.toFixed(2)}x, voice ${s.voice ? 'on' : 'off'}.`}
        </div>
      </div>
    </div>
  );
}
