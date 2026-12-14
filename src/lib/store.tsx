import {
  createContext,
  useCallback,
  useContext,
  useMemo,
  useState,
  type ReactNode,
} from 'react';
import { newGame } from './game2048';
import type { AppId, DesktopState, WindowState } from './types';

export function uid(prefix = 'id'): string {
  return `${prefix}-${Math.random().toString(36).slice(2, 8)}`;
}

const t0 = Date.now();

export const seedState: DesktopState = {
  windows: [
    { id: 'w-files', app: 'files', x: 56, y: 64, w: 632, h: 448, z: 2, min: false, max: false },
    { id: 'w-notes', app: 'notes', x: 700, y: 96, w: 372, h: 420, z: 3, min: false, max: false },
  ],
  topZ: 3,
  notes: {
    active: 'n1',
    items: [
      {
        id: 'n1',
        title: 'Welcome to Parachute',
        body:
          'Say or type what you want.\n\nParachute opens apps, clicks, types, and draws on your screen.\n\nMove your mouse any time to take over. Press Escape twice to end the session.',
        updated: t0 - 1000 * 60 * 40,
      },
      {
        id: 'n2',
        title: 'Demo ideas',
        body: 'Play 2048\nSend an email to Ada\nTeach me layer masks\nTurn on dark mode\nShow a recipe card',
        updated: t0 - 1000 * 60 * 90,
      },
    ],
  },
  files: {
    selected: null,
    sort: 'name',
    items: [
      { id: 'f1', name: 'Quarterly plan', kind: 'doc', size: 48213, deleted: false, parent: null },
      { id: 'f2', name: 'Trail photos', kind: 'folder', size: 0, deleted: false, parent: null },
      { id: 'f3', name: 'Demo notes', kind: 'doc', size: 12044, deleted: false, parent: null },
      { id: 'f4', name: 'descent.png', kind: 'image', size: 942311, deleted: false, parent: null },
      { id: 'f5', name: 'old screenshots', kind: 'folder', size: 0, deleted: false, parent: null },
      { id: 'f6', name: 'invoice-may', kind: 'doc', size: 23110, deleted: false, parent: null },
      { id: 'f7', name: 'canopy.png', kind: 'image', size: 512044, deleted: false, parent: null },
      { id: 'f8', name: 'draft copy', kind: 'doc', size: 3021, deleted: false, parent: null },
    ],
  },
  mail: {
    view: 'inbox',
    draft: { to: '', subject: '', body: '' },
    messages: [
      {
        id: 'm1',
        from: 'Ada Lovelace',
        to: 'you@parachute.app',
        subject: 'Notes from the descent',
        body: 'The canopy opened on time. Sending the numbers this evening.',
        when: '09:12',
        box: 'inbox',
        read: false,
      },
      {
        id: 'm2',
        from: 'Sam Rivera',
        to: 'you@parachute.app',
        subject: 'Lunch on Thursday?',
        body: 'There is a new place near the field. Say yes.',
        when: 'Yesterday',
        box: 'inbox',
        read: true,
      },
      {
        id: 'm3',
        from: 'Field Office',
        to: 'you@parachute.app',
        subject: 'Weather window',
        body: 'Winds are light until 14:00. Briefing at 08:30.',
        when: 'Mon',
        box: 'inbox',
        read: true,
      },
    ],
  },
  photos: {
    selected: 'p1',
    maskOpen: false,
    items: [
      { id: 'p1', title: 'Canopy at sunrise', hue: 208, tag: 'sky', filter: 'none', starred: false },
      { id: 'p2', title: 'Landing field', hue: 108, tag: 'field', filter: 'none', starred: false },
      { id: 'p3', title: 'Rig close-up', hue: 28, tag: 'gear', filter: 'none', starred: false },
      { id: 'p4', title: 'Cloud line', hue: 262, tag: 'sky', filter: 'none', starred: false },
      { id: 'p5', title: 'Crew portrait', hue: 340, tag: 'people', filter: 'none', starred: false },
      { id: 'p6', title: 'Dusk descent', hue: 14, tag: 'dusk', filter: 'none', starred: false },
    ],
  },
  browser: {
    page: 'home',
    query: '',
    cart: [],
    game: newGame(),
    article: null,
  },
  messages: {
    active: 't1',
    draft: '',
    threads: [
      {
        id: 't1',
        name: 'Ada Lovelace',
        hue: 208,
        msgs: [
          { id: 'c1', from: 'them', text: 'Are we still on for the jump?' },
          { id: 'c2', from: 'me', text: 'Yes. Meet at the hangar at seven.' },
        ],
      },
      {
        id: 't2',
        name: 'Sam Rivera',
        hue: 148,
        msgs: [{ id: 'c3', from: 'them', text: 'Bring the blue rig.' }],
      },
    ],
  },
  settings: {
    wallpaper: 'aurora',
    dark: false,
    accent: '#2f6bff',
    cursorSpeed: 1,
    tier: 'default',
    voice: true,
  },
};

const geometry: Record<AppId, { w: number; h: number; x: number; y: number }> = {
  files: { w: 632, h: 448, x: 56, y: 64 },
  notes: { w: 372, h: 420, x: 700, y: 96 },
  mail: { w: 700, h: 476, x: 120, y: 80 },
  photos: { w: 660, h: 464, x: 150, y: 72 },
  browser: { w: 720, h: 500, x: 96, y: 60 },
  messages: { w: 380, h: 470, x: 540, y: 110 },
  settings: { w: 520, h: 460, x: 220, y: 90 },
};

export const appMeta: Record<AppId, { name: string; short: string; tone: string }> = {
  files: { name: 'Files', short: 'FI', tone: '#3f8cff' },
  notes: { name: 'Notes', short: 'NO', tone: '#f2b52c' },
  mail: { name: 'Mail', short: 'MA', tone: '#2f6bff' },
  photos: { name: 'Photos', short: 'PH', tone: '#ff5f8f' },
  browser: { name: 'Browser', short: 'BR', tone: '#22b8a6' },
  messages: { name: 'Messages', short: 'MS', tone: '#3ecf6b' },
  settings: { name: 'Settings', short: 'SE', tone: '#8b93a7' },
};

interface Store {
  state: DesktopState;
  set: (fn: (s: DesktopState) => DesktopState) => void;
  openApp: (app: AppId) => void;
  closeWin: (id: string) => void;
  focusWin: (id: string) => void;
  minimizeWin: (id: string) => void;
  toggleMax: (id: string) => void;
  moveWin: (id: string, x: number, y: number) => void;
  focusTarget: (target: string) => void;
}

const StoreCtx = createContext<Store | null>(null);

export function DesktopProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<DesktopState>(seedState);

  const set = useCallback((fn: (s: DesktopState) => DesktopState) => setState(fn), []);

  const openApp = useCallback((app: AppId) => {
    setState((s) => {
      const existing = s.windows.find((w) => w.app === app);
      if (existing) {
        return {
          ...s,
          topZ: s.topZ + 1,
          windows: s.windows.map((w) =>
            w.id === existing.id ? { ...w, min: false, z: s.topZ + 1 } : w,
          ),
        };
      }
      const g = geometry[app];
      const offset = (s.windows.length % 4) * 18;
      const win: WindowState = {
        id: `w-${app}`,
        app,
        ...g,
        x: g.x + offset,
        y: g.y + offset,
        z: s.topZ + 1,
        min: false,
        max: false,
      };
      return { ...s, topZ: s.topZ + 1, windows: [...s.windows, win] };
    });
  }, []);

  const closeWin = useCallback((id: string) => {
    setState((s) => ({ ...s, windows: s.windows.filter((w) => w.id !== id) }));
  }, []);

  const focusWin = useCallback((id: string) => {
    setState((s) => {
      if (s.windows.find((w) => w.id === id)?.z === s.topZ) return s;
      return {
        ...s,
        topZ: s.topZ + 1,
        windows: s.windows.map((w) => (w.id === id ? { ...w, z: s.topZ + 1 } : w)),
      };
    });
  }, []);

  const minimizeWin = useCallback((id: string) => {
    setState((s) => ({
      ...s,
      windows: s.windows.map((w) => (w.id === id ? { ...w, min: true } : w)),
    }));
  }, []);

  const toggleMax = useCallback((id: string) => {
    setState((s) => ({
      ...s,
      windows: s.windows.map((w) => (w.id === id ? { ...w, max: !w.max } : w)),
    }));
  }, []);

  const moveWin = useCallback((id: string, x: number, y: number) => {
    setState((s) => ({
      ...s,
      windows: s.windows.map((w) =>
        w.id === id ? { ...w, x: Math.max(0, x), y: Math.max(28, y) } : w,
      ),
    }));
  }, []);

  const focusTarget = useCallback((target: string) => {
    const el = document.querySelector<HTMLElement>(`[data-pa="${target}"]`);
    el?.focus();
  }, []);

  const value = useMemo<Store>(
    () => ({ state, set, openApp, closeWin, focusWin, minimizeWin, toggleMax, moveWin, focusTarget }),
    [state, set, openApp, closeWin, focusWin, minimizeWin, toggleMax, moveWin, focusTarget],
  );

  return <StoreCtx.Provider value={value}>{children}</StoreCtx.Provider>;
}

export function useDesktop(): Store {
  const ctx = useContext(StoreCtx);
  if (!ctx) throw new Error('useDesktop must be used inside DesktopProvider');
  return ctx;
}
