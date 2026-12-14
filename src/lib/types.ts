export type AppId =
  | 'files'
  | 'notes'
  | 'mail'
  | 'photos'
  | 'browser'
  | 'messages'
  | 'settings';

export type Wallpaper = 'aurora' | 'sunset' | 'ocean' | 'graphite';
export type Tier = 'default' | 'fastest';
export type PhotoFilter = 'none' | 'mono' | 'warm' | 'cool';

export interface WindowState {
  id: string;
  app: AppId;
  x: number;
  y: number;
  w: number;
  h: number;
  z: number;
  min: boolean;
  max: boolean;
}

export interface Note {
  id: string;
  title: string;
  body: string;
  updated: number;
}

export interface FileItem {
  id: string;
  name: string;
  kind: 'folder' | 'doc' | 'image';
  size: number;
  deleted: boolean;
  parent: string | null;
}

export interface MailMessage {
  id: string;
  from: string;
  to: string;
  subject: string;
  body: string;
  when: string;
  box: 'inbox' | 'sent';
  read: boolean;
}

export interface PhotoItem {
  id: string;
  title: string;
  hue: number;
  tag: string;
  filter: PhotoFilter;
  starred: boolean;
}

export interface CartItem {
  id: string;
  name: string;
  price: number;
  qty: number;
}

export interface ChatMsg {
  id: string;
  from: 'me' | 'them';
  text: string;
}

export interface Thread {
  id: string;
  name: string;
  hue: number;
  msgs: ChatMsg[];
}

export interface Game {
  grid: number[];
  score: number;
  over: boolean;
  won: boolean;
}

export interface BrowserState {
  page: 'home' | 'search' | 'shop' | 'game' | 'read';
  query: string;
  cart: CartItem[];
  game: Game;
  article: { title: string; body: string } | null;
}

export interface NotesState {
  items: Note[];
  active: string;
}

export interface FilesState {
  items: FileItem[];
  selected: string | null;
  sort: 'name' | 'size';
}

export interface MailState {
  messages: MailMessage[];
  view: 'inbox' | 'sent' | 'compose';
  draft: { to: string; subject: string; body: string };
}

export interface PhotosState {
  items: PhotoItem[];
  selected: string | null;
  maskOpen: boolean;
}

export interface MessagesState {
  threads: Thread[];
  active: string;
  draft: string;
}

export interface SettingsState {
  wallpaper: Wallpaper;
  dark: boolean;
  accent: string;
  cursorSpeed: number;
  tier: Tier;
  voice: boolean;
}

export interface DesktopState {
  windows: WindowState[];
  topZ: number;
  notes: NotesState;
  files: FilesState;
  mail: MailState;
  photos: PhotosState;
  browser: BrowserState;
  messages: MessagesState;
  settings: SettingsState;
}
