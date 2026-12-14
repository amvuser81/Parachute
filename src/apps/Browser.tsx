import { useCallback, useEffect, useState, type CSSProperties } from 'react';
import { move, newGame, type Dir } from '../lib/game2048';
import { useDesktop } from '../lib/store';
import type { BrowserState, CartItem } from '../lib/types';

interface Product {
  id: string;
  name: string;
  price: number;
  hue: number;
  blurb: string;
}

const PRODUCTS: Product[] = [
  { id: 'p1', name: 'Alpine canopy rig', price: 249, hue: 208, blurb: 'Light container, 9-cell canopy.' },
  { id: 'p2', name: 'Digital altimeter', price: 119, hue: 262, blurb: 'Clear readout, loud climb alarm.' },
  { id: 'p3', name: 'Wind meter', price: 64, hue: 148, blurb: 'Pocket anemometer for the field.' },
  { id: 'p4', name: 'Jump logbook', price: 29, hue: 28, blurb: '120 pages, weather-proof cover.' },
  { id: 'p5', name: 'Open-face helmet', price: 189, hue: 340, blurb: 'Vented shell with audio pockets.' },
  { id: 'p6', name: 'Gear bag', price: 79, hue: 14, blurb: 'Roll-top pack, 70 liters.' },
];

interface SearchResult {
  title: string;
  host: string;
  body: string;
}

const money = (n: number): string => `$${n.toFixed(2)}`;

function resultsFor(raw: string): SearchResult[] {
  const q = raw.trim() || 'parachute';
  const cap = q.charAt(0).toUpperCase() + q.slice(1);
  const slug = q.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'topic';
  return [
    {
      title: `${cap}: a field guide`,
      host: `guide.parachute.app/${slug}`,
      body: `${cap} is easier to understand when you break it into small steps.\n\nStart with the basics. Write down what you already know. Then list the questions you still have.\n\nPractice one step at a time. Review what changed before you move on.`,
    },
    {
      title: `How ${cap} works, in plain words`,
      host: `explain.parachute.app/${slug}`,
      body: `Here is a simple way to think about ${cap}.\n\nEvery part has a job. When one part changes, the parts around it change too.\n\nWatch for the moment the pattern becomes clear. That is the point to build on.`,
    },
    {
      title: `10 things to know about ${cap}`,
      host: `list.parachute.app/${slug}`,
      body: `1. Start small.\n2. Keep notes.\n3. Check your work.\n4. Ask for a second look.\n5. Measure before you change.\n\nLists like this one are a quick way to scan ${cap} before a deeper read.`,
    },
    {
      title: `${cap} news and updates`,
      host: `news.parachute.app/${slug}`,
      body: `Fresh notes on ${cap} arrive here each week.\n\nThis page collects short updates, links and community tips. Use the browser back button to return to your results.`,
    },
    {
      title: `Community thread: ${cap}`,
      host: `forum.parachute.app/t/${slug}`,
      body: `People share their own experience with ${cap} in this thread.\n\nMost agree on one thing: the fastest way to learn is to watch someone do it, then try it yourself.`,
    },
  ];
}

const tileColors: Record<number, { bg: string; ink: string }> = {
  0: { bg: 'rgba(120, 130, 150, 0.14)', ink: 'transparent' },
  2: { bg: '#eee4da', ink: '#6f665c' },
  4: { bg: '#ede0c8', ink: '#6f665c' },
  8: { bg: '#f2b179', ink: '#ffffff' },
  16: { bg: '#f59563', ink: '#ffffff' },
  32: { bg: '#f67c5f', ink: '#ffffff' },
  64: { bg: '#f65e3b', ink: '#ffffff' },
  128: { bg: '#edcf72', ink: '#ffffff' },
  256: { bg: '#edcc61', ink: '#ffffff' },
  512: { bg: '#edc850', ink: '#ffffff' },
  1024: { bg: '#edc53f', ink: '#ffffff' },
  2048: { bg: '#edc22e', ink: '#ffffff' },
};

function keyDir(key: string): Dir | null {
  if (key === 'ArrowUp' || key === 'w' || key === 'W') return 'up';
  if (key === 'ArrowDown' || key === 's' || key === 'S') return 'down';
  if (key === 'ArrowLeft' || key === 'a' || key === 'A') return 'left';
  if (key === 'ArrowRight' || key === 'd' || key === 'D') return 'right';
  return null;
}

function Chevron({ dir }: { dir: Dir }) {
  const rotate: Record<Dir, number> = { up: 0, right: 90, down: 180, left: 270 };
  return (
    <svg
      width="13"
      height="13"
      viewBox="0 0 16 16"
      fill="none"
      style={{ transform: `rotate(${rotate[dir]}deg)` }}
      aria-hidden="true"
    >
      <path d="M8 3.2 13 9H3l5-5.8Z" fill="currentColor" />
    </svg>
  );
}

function BackIcon() {
  return (
    <svg width="14" height="14" viewBox="0 0 16 16" fill="none" aria-hidden="true">
      <path d="M10 3 5 8l5 5" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

export default function Browser() {
  const { state, set } = useDesktop();
  const { page, query, cart, game, article } = state.browser;
  const [addr, setAddr] = useState('parachute://home');
  const [orderPlaced, setOrderPlaced] = useState(false);

  useEffect(() => {
    if (page === 'home') setAddr('parachute://home');
    else if (page === 'search') setAddr(`search: ${query}`);
    else if (page === 'shop') setAddr('https://shop.parachute.app');
    else if (page === 'game') setAddr('https://play.parachute.app/2048');
    else setAddr('https://read.parachute.app');
  }, [page, query]);

  const patchBrowser = useCallback(
    (patch: Partial<BrowserState>) => {
      set((s) => ({ ...s, browser: { ...s.browser, ...patch } }));
    },
    [set],
  );

  const play = useCallback(
    (dir: Dir) => {
      set((s) => {
        const res = move(s.browser.game, dir);
        if (!res.moved) return s;
        return { ...s, browser: { ...s.browser, game: res.game } };
      });
    },
    [set],
  );

  useEffect(() => {
    if (page !== 'game') return;
    const onKey = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA')) return;
      const dir = keyDir(e.key);
      if (!dir) return;
      e.preventDefault();
      play(dir);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [page, play]);

  const navigate = (raw: string): void => {
    const text = raw.replace(/^https?:\/\//i, '').trim();
    const lower = text.toLowerCase();
    if (!text || lower === 'home' || lower === 'parachute://home') {
      patchBrowser({ page: 'home', article: null });
      return;
    }
    if (lower.includes('2048')) {
      patchBrowser({ page: 'game', article: null });
      return;
    }
    if (lower.includes('shop') || lower.includes('store')) {
      patchBrowser({ page: 'shop', article: null });
      return;
    }
    const q =
      text
        .replace(/^search:\s*/i, '')
        .replace(/^(search|google|find)\s+(for\s+)?/i, '')
        .trim() || text;
    patchBrowser({ page: 'search', query: q, article: null });
  };

  const runHomeSearch = (): void => {
    patchBrowser({ page: 'search', query: query.trim() || 'parachute', article: null });
  };

  const openResult = (r: SearchResult): void => {
    patchBrowser({ page: 'read', article: { title: r.title, body: r.body } });
  };

  const addToCart = (p: Product): void => {
    setOrderPlaced(false);
    set((s) => {
      const existing = s.browser.cart.find((c) => c.id === p.id);
      const nextCart: CartItem[] = existing
        ? s.browser.cart.map((c) => (c.id === p.id ? { ...c, qty: c.qty + 1 } : c))
        : [...s.browser.cart, { id: p.id, name: p.name, price: p.price, qty: 1 }];
      return { ...s, browser: { ...s.browser, cart: nextCart } };
    });
  };

  const checkout = (): void => {
    setOrderPlaced(true);
    set((s) => ({ ...s, browser: { ...s.browser, cart: [] } }));
  };

  const totalQty = cart.reduce((n, c) => n + c.qty, 0);
  const totalPrice = cart.reduce((n, c) => n + c.qty * c.price, 0);
  const results = resultsFor(query);

  const chrome: CSSProperties = {
    display: 'flex',
    alignItems: 'center',
    gap: 8,
    padding: '8px 10px',
    borderBottom: '1px solid var(--pa-line)',
    background: 'var(--pa-soft)',
    flex: 'none',
  };

  return (
    <div
      style={{
        flex: 1,
        minWidth: 0,
        display: 'flex',
        flexDirection: 'column',
        background: 'var(--pa-panel)',
        color: 'var(--pa-ink)',
        fontSize: 12.5,
      }}
    >
      {/* Browser chrome */}
      <div style={chrome}>
        <button
          type="button"
          data-pa="browser.back"
          className="pa-btn"
          data-variant="ghost"
          title="Back"
          onClick={() => patchBrowser({ page: 'home', article: null })}
          style={{ width: 30, padding: 0, flex: 'none' }}
        >
          <BackIcon />
        </button>
        <input
          data-pa="browser.address"
          className="pa-input"
          value={addr}
          onChange={(e) => setAddr(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') navigate(addr);
          }}
          placeholder="Search or type a site"
          style={{ flex: 1, minWidth: 0 }}
        />
        <button
          type="button"
          data-pa="browser.go"
          className="pa-btn"
          onClick={() => navigate(addr)}
          style={{ flex: 'none' }}
        >
          Go
        </button>
      </div>

      {/* Home */}
      {page === 'home' && (
        <div data-pa="browser.home" className="pa-scroll" style={{ flex: 1, padding: '22px 24px' }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 18 }}>
            <div>
              <div style={{ fontSize: 19, fontWeight: 700, letterSpacing: '-0.02em' }}>Parachute Start</div>
              <div style={{ fontSize: 12, color: 'var(--pa-muted)', marginTop: 3 }}>
                One quiet page. Three places to go.
              </div>
            </div>
            <button
              type="button"
              data-pa="browser.tab.home"
              className="pa-chip"
              onClick={() => patchBrowser({ page: 'home', article: null })}
            >
              Home
            </button>
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 12 }}>
            <button
              type="button"
              data-pa="browser.tile.game"
              onClick={() => patchBrowser({ page: 'game', article: null })}
              style={tileStyle('#f2b179', '#f67c5f')}
            >
              <span style={tileKicker}>Play</span>
              <span style={tileTitle}>2048</span>
              <span style={tileSub}>Slide the tiles. Join the numbers.</span>
            </button>
            <button
              type="button"
              data-pa="browser.tile.shop"
              onClick={() => patchBrowser({ page: 'shop', article: null })}
              style={tileStyle('#7fd6c9', '#3d8fe0')}
            >
              <span style={tileKicker}>Shop</span>
              <span style={tileTitle}>Gear shop</span>
              <span style={tileSub}>Six items for the field.</span>
            </button>
            <button
              type="button"
              data-pa="browser.search"
              onClick={runHomeSearch}
              style={tileStyle('#a99bff', '#6b6bff')}
            >
              <span style={tileKicker}>Search</span>
              <span style={tileTitle}>Look it up</span>
              <span style={tileSub}>{query.trim() ? `Search for "${query.trim()}"` : 'Search the web.'}</span>
            </button>
          </div>
          <div
            style={{
              marginTop: 20,
              padding: 14,
              borderRadius: 12,
              border: '1px dashed var(--pa-line)',
              background: 'var(--pa-soft)',
            }}
          >
            <div style={{ fontWeight: 600, marginBottom: 4 }}>Tip</div>
            <div style={{ color: 'var(--pa-muted)', lineHeight: 1.55 }}>
              Type a query in the address bar and press Go. Use the arrow keys on the 2048 page.
            </div>
            <button
              type="button"
              data-pa="browser.tile.search"
              className="pa-chip"
              onClick={runHomeSearch}
              style={{ marginTop: 9 }}
            >
              Search the web
            </button>
          </div>
        </div>
      )}

      {/* Search results */}
      {page === 'search' && (
        <div data-pa="browser.results" className="pa-scroll" style={{ flex: 1, padding: '18px 24px' }}>
          <div style={{ fontSize: 11.5, color: 'var(--pa-muted)', marginBottom: 12 }}>
            Results for <b style={{ color: 'var(--pa-ink)' }}>{query || 'parachute'}</b>
          </div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
            {results.map((r, i) => (
              <button
                key={r.host}
                type="button"
                data-pa={`browser.result.${i}`}
                onClick={() => openResult(r)}
                style={{
                  textAlign: 'left',
                  border: 'none',
                  background: 'transparent',
                  padding: 0,
                  display: 'flex',
                  flexDirection: 'column',
                  gap: 3,
                }}
              >
                <span style={{ fontSize: 11, color: 'var(--pa-muted)' }}>{r.host}</span>
                <span style={{ fontSize: 14.5, fontWeight: 600, color: 'var(--pa-accent)' }}>{r.title}</span>
                <span style={{ fontSize: 12.5, color: 'var(--pa-muted)', lineHeight: 1.5 }}>
                  {r.body.split('\n')[0]}
                </span>
              </button>
            ))}
          </div>
        </div>
      )}

      {/* Article */}
      {page === 'read' && article && (
        <div data-pa="browser.article" className="pa-scroll" style={{ flex: 1, padding: '24px 32px' }}>
          <div style={{ maxWidth: 560 }}>
            <div style={{ fontSize: 11, color: 'var(--pa-muted)', letterSpacing: '0.04em', textTransform: 'uppercase' }}>
              Parachute Read
            </div>
            <h1 style={{ fontSize: 22, lineHeight: 1.25, margin: '8px 0 14px', letterSpacing: '-0.02em' }}>
              {article.title}
            </h1>
            {article.body.split('\n\n').map((para, i) => (
              <p key={i} style={{ fontSize: 13.5, lineHeight: 1.65, color: 'var(--pa-ink)', margin: '0 0 12px' }}>
                {para}
              </p>
            ))}
            <button
              type="button"
              className="pa-btn"
              data-variant="ghost"
              onClick={() => patchBrowser({ page: 'search' })}
              style={{ marginTop: 6 }}
            >
              Back to results
            </button>
          </div>
        </div>
      )}

      {/* Shop */}
      {page === 'shop' && (
        <div style={{ flex: 1, minHeight: 0, display: 'flex' }}>
          <div className="pa-scroll" style={{ flex: 1, padding: '16px 18px' }}>
            <div style={{ display: 'flex', alignItems: 'baseline', gap: 8, marginBottom: 10 }}>
              <span style={{ fontSize: 15, fontWeight: 700 }}>Gear shop</span>
              <span style={{ fontSize: 11.5, color: 'var(--pa-muted)' }}>Free shipping over $150</span>
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: 10 }}>
              {PRODUCTS.map((p) => (
                <div
                  key={p.id}
                  style={{
                    border: '1px solid var(--pa-line)',
                    borderRadius: 10,
                    padding: 10,
                    display: 'flex',
                    flexDirection: 'column',
                    gap: 6,
                    background: 'var(--pa-elev)',
                  }}
                >
                  <div
                    aria-hidden="true"
                    style={{
                      height: 44,
                      borderRadius: 7,
                      background: `linear-gradient(135deg, hsl(${p.hue} 75% 78%), hsl(${p.hue + 24} 68% 58%))`,
                    }}
                  />
                  <div style={{ fontWeight: 600, fontSize: 12.5 }}>{p.name}</div>
                  <div style={{ fontSize: 11, color: 'var(--pa-muted)', lineHeight: 1.4 }}>{p.blurb}</div>
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginTop: 2 }}>
                    <span style={{ fontWeight: 700 }}>{money(p.price)}</span>
                    <button
                      type="button"
                      data-pa={`browser.add.${p.id}`}
                      className="pa-btn"
                      onClick={() => addToCart(p)}
                      style={{ height: 26, padding: '0 10px', fontSize: 11.5 }}
                    >
                      Add
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>
          <aside
            data-pa="browser.cart"
            style={{
              width: 190,
              flex: 'none',
              borderLeft: '1px solid var(--pa-line)',
              background: 'var(--pa-soft)',
              padding: 12,
              display: 'flex',
              flexDirection: 'column',
              gap: 8,
            }}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <span style={{ fontWeight: 700 }}>Cart</span>
              <span
                data-pa="browser.cartcount"
                className="pa-chip"
                style={{ height: 22, padding: '0 8px', fontSize: 11 }}
              >
                {totalQty} {totalQty === 1 ? 'item' : 'items'}
              </span>
            </div>
            {orderPlaced && (
              <div
                style={{
                  padding: '7px 9px',
                  borderRadius: 8,
                  background: 'color-mix(in srgb, var(--pa-ok) 14%, transparent)',
                  color: 'var(--pa-ok)',
                  fontSize: 11.5,
                  fontWeight: 600,
                }}
              >
                Order placed
              </div>
            )}
            {cart.length === 0 ? (
              <div style={{ fontSize: 11.5, color: 'var(--pa-muted)', lineHeight: 1.5 }}>
                Your cart is empty.
              </div>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                {cart.map((c) => (
                  <div key={c.id} style={{ display: 'flex', justifyContent: 'space-between', gap: 6, fontSize: 11.5 }}>
                    <span style={{ minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                      {c.qty}x {c.name}
                    </span>
                    <span style={{ flex: 'none', color: 'var(--pa-muted)' }}>{money(c.price * c.qty)}</span>
                  </div>
                ))}
              </div>
            )}
            <div style={{ borderTop: '1px solid var(--pa-line)', marginTop: 'auto', paddingTop: 8 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12, marginBottom: 8 }}>
                <span style={{ color: 'var(--pa-muted)' }}>Total</span>
                <b>{money(totalPrice)}</b>
              </div>
              <button
                type="button"
                data-pa="browser.checkout"
                className="pa-btn"
                disabled={cart.length === 0}
                onClick={checkout}
                style={{ width: '100%' }}
              >
                Checkout
              </button>
            </div>
          </aside>
        </div>
      )}

      {/* 2048 */}
      {page === 'game' && (
        <div className="pa-scroll" style={{ flex: 1, padding: '16px 20px', display: 'flex', flexDirection: 'column', alignItems: 'center' }}>
          <div style={{ width: 'min(100%, 320px)', display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 10 }}>
            <div>
              <div style={{ fontSize: 17, fontWeight: 700, letterSpacing: '-0.02em' }}>2048</div>
              <div style={{ fontSize: 11.5, color: 'var(--pa-muted)' }}>Join the numbers to reach 2048.</div>
            </div>
            <div style={{ display: 'flex', gap: 6 }}>
              <span
                data-pa="browser.score"
                className="pa-chip"
                style={{ fontWeight: 700, fontVariantNumeric: 'tabular-nums' }}
              >
                Score {game.score}
              </span>
              <button
                type="button"
                data-pa="browser.game.new"
                className="pa-btn"
                data-variant="ghost"
                onClick={() => patchBrowser({ game: newGame() })}
                style={{ height: 26, padding: '0 9px', fontSize: 11.5 }}
              >
                New
              </button>
            </div>
          </div>

          <div
            data-pa="browser.game.board"
            style={{
              width: 'min(100%, 320px)',
              display: 'grid',
              gridTemplateColumns: 'repeat(4, 1fr)',
              gap: 7,
              padding: 7,
              borderRadius: 12,
              background: 'var(--pa-soft)',
              border: '1px solid var(--pa-line)',
              position: 'relative',
            }}
          >
            {game.grid.map((v, i) => {
              const c = tileColors[v] ?? { bg: '#3c3a32', ink: '#ffffff' };
              const digits = String(v).length;
              return (
                <div
                  key={i}
                  style={{
                    aspectRatio: '1 / 1',
                    borderRadius: 8,
                    display: 'grid',
                    placeItems: 'center',
                    background: c.bg,
                    color: c.ink,
                    fontWeight: 700,
                    fontSize: digits >= 4 ? 17 : digits === 3 ? 21 : 24,
                    fontVariantNumeric: 'tabular-nums',
                    transition: 'background .12s ease',
                  }}
                >
                  {v > 0 ? v : ''}
                </div>
              );
            })}
            {(game.over || game.won) && (
              <div
                style={{
                  position: 'absolute',
                  inset: 0,
                  borderRadius: 12,
                  background: 'rgba(244, 246, 250, 0.88)',
                  display: 'grid',
                  placeItems: 'center',
                  textAlign: 'center',
                }}
              >
                <div>
                  <div style={{ fontSize: 16, fontWeight: 700, marginBottom: 4 }}>
                    {game.won ? 'You reached 2048' : 'No moves left'}
                  </div>
                  <div style={{ fontSize: 11.5, color: 'var(--pa-muted)', marginBottom: 10 }}>
                    Score {game.score}
                  </div>
                  <button
                    type="button"
                    className="pa-btn"
                    onClick={() => patchBrowser({ game: newGame() })}
                  >
                    Try again
                  </button>
                </div>
              </div>
            )}
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 34px)', gap: 6, marginTop: 12, justifyContent: 'center' }}>
            <span />
            <button type="button" data-pa="browser.game.up" className="pa-btn" data-variant="ghost" onClick={() => play('up')} style={{ padding: 0, height: 30 }} title="Up">
              <Chevron dir="up" />
            </button>
            <span />
            <button type="button" data-pa="browser.game.left" className="pa-btn" data-variant="ghost" onClick={() => play('left')} style={{ padding: 0, height: 30 }} title="Left">
              <Chevron dir="left" />
            </button>
            <button type="button" data-pa="browser.game.down" className="pa-btn" data-variant="ghost" onClick={() => play('down')} style={{ padding: 0, height: 30 }} title="Down">
              <Chevron dir="down" />
            </button>
            <button type="button" data-pa="browser.game.right" className="pa-btn" data-variant="ghost" onClick={() => play('right')} style={{ padding: 0, height: 30 }} title="Right">
              <Chevron dir="right" />
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

function tileStyle(from: string, to: string): CSSProperties {
  return {
    textAlign: 'left',
    border: 'none',
    borderRadius: 14,
    padding: '16px 14px',
    minHeight: 118,
    display: 'flex',
    flexDirection: 'column',
    gap: 4,
    color: '#ffffff',
    background: `linear-gradient(145deg, ${from}, ${to})`,
    boxShadow: '0 10px 24px rgba(20, 28, 46, 0.14)',
  };
}

const tileKicker: CSSProperties = {
  fontSize: 10.5,
  fontWeight: 700,
  letterSpacing: '0.08em',
  textTransform: 'uppercase',
  opacity: 0.82,
};

const tileTitle: CSSProperties = {
  fontSize: 17,
  fontWeight: 700,
  letterSpacing: '-0.01em',
};

const tileSub: CSSProperties = {
  fontSize: 11.5,
  lineHeight: 1.4,
  opacity: 0.9,
  marginTop: 'auto',
};
