export {};

type Tone = 'accent' | 'warn' | 'ok';

interface OverlayItem {
  id: string;
  shape: 'circle' | 'box' | 'arrow' | 'label' | 'card';
  x: number;
  y: number;
  w?: number;
  h?: number;
  fromX?: number;
  fromY?: number;
  text?: string;
  tone?: Tone;
  bg?: string;
  fg?: string;
  fixed?: boolean;
}

interface TeachOverlayState {
  active: boolean;
  prompt: string;
  hint: string;
  status: string;
  steps: string[];
  canUndo: boolean;
  canApprove: boolean;
}

interface OverlayBridge {
  onOverlay: (cb: (items: OverlayItem[]) => void) => void;
  onPickMode: (cb: (on: boolean) => void) => void;
  sendPicked: (payload: { x?: number; y?: number; cancel?: boolean }) => void;
  onOverlayTeach: (cb: (state: TeachOverlayState) => void) => void;
  sendTeachClick: (payload: { x: number; y: number }) => void;
  sendTeachAction: (payload: { type: 'proceed' | 'undo' | 'approve' | 'stop' }) => void;
}

const pa = (window as unknown as { parachute?: OverlayBridge }).parachute;

const root = document.getElementById('root')!;
const tones: Record<Tone, string> = {
  accent: '#2dd4bf',
  warn: '#fbbf24',
  ok: '#34d399',
};

const labelStyles: Record<Tone, { bg: string; fg: string }> = {
  accent: { bg: '#0f1c25', fg: '#e6fafa' },
  warn: { bg: '#3a2a08', fg: '#fde68a' },
  ok: { bg: '#062f28', fg: '#a7f3d0' },
};

const DEFAULT_BG = '#0f1c25';
const DEFAULT_FG = '#e6fafa';
const EMPTY_TEACH: TeachOverlayState = {
  active: false,
  prompt: '',
  hint: '',
  status: '',
  steps: [],
  canUndo: false,
  canApprove: false,
};

let items: OverlayItem[] = [];
let pickMode = false;
let teachMode = false;
let teachState: TeachOverlayState = EMPTY_TEACH;
let barPos: { left: number; top: number } | null = null;
let barDrag: { dx: number; dy: number; moved: boolean } | null = null;

function render() {
  root.innerHTML = '';

  if (teachMode) {
    renderTeach();
    return;
  }

  if (items.length > 0) {
    const svgNS = 'http://www.w3.org/2000/svg';
    const svg = document.createElementNS(svgNS, 'svg');
    svg.setAttribute('class', 'ov-svg');
    let shapeIndex = 0;

    for (const item of items) {
      const color = tones[(item.tone || 'accent') as Tone] || tones.accent;

      if (item.shape === 'circle' || item.shape === 'box') {
        const w = item.w ?? 80;
        const h = item.h ?? 40;
        const cx = item.x + w / 2;
        const cy = item.y + h / 2;
        let el: SVGElement;
        if (item.shape === 'circle') {
          el = document.createElementNS(svgNS, 'ellipse');
          el.setAttribute('cx', String(cx));
          el.setAttribute('cy', String(cy));
          el.setAttribute('rx', String(w / 2 + 12));
          el.setAttribute('ry', String(h / 2 + 10));
        } else {
          el = document.createElementNS(svgNS, 'rect');
          el.setAttribute('x', String(item.x - 6));
          el.setAttribute('y', String(item.y - 6));
          el.setAttribute('width', String(w + 12));
          el.setAttribute('height', String(h + 12));
          el.setAttribute('rx', '12');
        }
        el.setAttribute('fill', 'none');
        el.setAttribute('stroke', color);
        el.setAttribute('stroke-width', '4');
        el.setAttribute('stroke-linecap', 'round');
        el.setAttribute('stroke-dasharray', '420');
        el.setAttribute('stroke-dashoffset', '420');
        el.style.filter = `drop-shadow(0 0 10px ${color}88)`;
        el.style.animation = 'ov-draw .45s ease-out forwards';

        const style = document.createElement('style');
        style.textContent = '@keyframes ov-draw { to { stroke-dashoffset: 0; } }';
        svg.appendChild(style);
        svg.appendChild(el);
        shapeIndex++;
      }

      if (item.shape === 'arrow') {
        const fx = item.fromX ?? item.x;
        const fy = item.fromY ?? item.y;
        const line = document.createElementNS(svgNS, 'line');
        line.setAttribute('x1', String(fx));
        line.setAttribute('y1', String(fy));
        line.setAttribute('x2', String(item.x));
        line.setAttribute('y2', String(item.y));
        line.setAttribute('stroke', color);
        line.setAttribute('stroke-width', '4');
        line.setAttribute('stroke-linecap', 'round');
        const markerId = `ov-head-${shapeIndex}`;
        const defs = document.createElementNS(svgNS, 'defs');
        const marker = document.createElementNS(svgNS, 'marker');
        marker.setAttribute('id', markerId);
        marker.setAttribute('markerWidth', '10');
        marker.setAttribute('markerHeight', '10');
        marker.setAttribute('refX', '7');
        marker.setAttribute('refY', '5');
        marker.setAttribute('orient', 'auto');
        const head = document.createElementNS(svgNS, 'path');
        head.setAttribute('d', 'M0,0 L10,5 L0,10 z');
        head.setAttribute('fill', color);
        marker.appendChild(head);
        defs.appendChild(marker);
        svg.appendChild(defs);
        line.setAttribute('marker-end', `url(#${markerId})`);
        line.style.filter = `drop-shadow(0 0 8px ${color}88)`;
        svg.appendChild(line);
        shapeIndex++;
      }
    }
    root.appendChild(svg);
  }

  const labels: OverlayItem[] = [];
  for (const item of items) {
    if (item.shape === 'label' || item.shape === 'card') labels.push(item);
  }
  for (const item of labels) {
    const el = document.createElement('div');
    el.className = item.shape === 'card' ? 'ov-card' : 'ov-label';
    el.textContent = item.text || '';
    const toneStyle = labelStyles[(item.tone || 'accent') as Tone] || labelStyles.accent;
    const bg = item.bg || toneStyle.bg || DEFAULT_BG;
    const fg = item.fg || toneStyle.fg || DEFAULT_FG;
    el.style.background = bg;
    el.style.color = fg;
    if (item.shape === 'card') {
      el.style.left = `${item.x}px`;
      el.style.top = `${item.y}px`;
    } else {
      el.style.left = `${item.x}px`;
      el.style.top = `${item.y - 10}px`;
    }
    el.style.animation = 'ov-in .18s ease-out';
    const style = document.createElement('style');
    style.textContent = '@keyframes ov-in { from { opacity: 0; transform: translate(-50%, -90%); } }';
    root.appendChild(style);
    root.appendChild(el);
  }

  if (pickMode) {
    const wrap = document.createElement('div');
    wrap.className = 'ov-prompt';
    const pill = document.createElement('div');
    const dot = document.createElement('span');
    dot.className = 'ov-dot';
    pill.appendChild(dot);
    pill.appendChild(document.createTextNode('Click the point on your screen. Press Escape to cancel.'));
    wrap.appendChild(pill);
    const cross = document.createElement('div');
    cross.className = 'ov-cross';
    cross.innerHTML =
      '<svg viewBox="0 0 26 26" width="26" height="26"><circle cx="13" cy="13" r="9" fill="none" stroke="#ffffff" stroke-width="2"/><circle cx="13" cy="13" r="2.5" fill="#2dd4bf"/></svg>';
    wrap.appendChild(cross);
    wrap.addEventListener('mousemove', (e) => {
      cross.style.left = `${e.clientX}px`;
      cross.style.top = `${e.clientY}px`;
    });
    wrap.addEventListener('click', (e) => {
      pa?.sendPicked({ x: e.clientX, y: e.clientY });
    });
    root.appendChild(wrap);
  }
}

/* ---------------- Teach mode overlay ---------------- */

function renderTeach() {
  const backdrop = document.createElement('div');
  backdrop.className = 'ov-teach';
  backdrop.dataset.pa = 'teach.overlay';
  backdrop.addEventListener('click', (e) => {
    const target = e.target as HTMLElement;
    if (target.closest('.ov-teach-bar')) return;
    pa?.sendTeachClick({ x: e.clientX, y: e.clientY });
  });
  root.appendChild(backdrop);

  const bar = document.createElement('div');
  bar.className = 'ov-teach-bar';
  bar.dataset.pa = 'teach.bar';
  if (barPos) {
    bar.style.left = `${barPos.left}px`;
    bar.style.top = `${barPos.top}px`;
    bar.style.transform = 'none';
  }

  const head = document.createElement('div');
  head.className = 'ov-teach-head';
  const dot = document.createElement('span');
  dot.className = 'ov-dot';
  head.appendChild(dot);
  const title = document.createElement('strong');
  title.textContent = 'Teach Parachute';
  head.appendChild(title);
  const count = document.createElement('span');
  count.className = 'ov-teach-count';
  count.textContent = `${teachState.steps.length} step${teachState.steps.length === 1 ? '' : 's'} recorded`;
  head.appendChild(count);
  head.addEventListener('pointerdown', (e) => {
    if ((e.target as HTMLElement).closest('button')) return;
    const rect = bar.getBoundingClientRect();
    barDrag = { dx: e.clientX - rect.left, dy: e.clientY - rect.top, moved: false };
    try {
      head.setPointerCapture(e.pointerId);
    } catch {
      /* ignore */
    }
  });
  head.addEventListener('pointermove', (e) => {
    if (!barDrag) return;
    barDrag.moved = true;
    const left = Math.max(8, Math.min(window.innerWidth - 260, e.clientX - barDrag.dx));
    const top = Math.max(8, Math.min(window.innerHeight - 80, e.clientY - barDrag.dy));
    barPos = { left, top };
    bar.style.left = `${left}px`;
    bar.style.top = `${top}px`;
    bar.style.transform = 'none';
  });
  head.addEventListener('pointerup', (e) => {
    barDrag = null;
    try {
      head.releasePointerCapture(e.pointerId);
    } catch {
      /* ignore */
    }
  });
  bar.appendChild(head);

  const prompt = document.createElement('div');
  prompt.className = 'ov-teach-prompt';
  prompt.dataset.pa = 'teach.prompt';
  prompt.textContent = teachState.prompt || 'Please speak or click on the area that needs to be interacted with, when I have recorded this path I will say "Proceed".';
  bar.appendChild(prompt);

  const hint = document.createElement('div');
  hint.className = 'ov-teach-hint';
  hint.textContent = teachState.hint || 'Continue until you tap "Approve this workflow".';
  bar.appendChild(hint);

  if (teachState.status) {
    const status = document.createElement('div');
    status.className = 'ov-teach-status';
    status.dataset.pa = 'teach.status';
    status.textContent = teachState.status;
    bar.appendChild(status);
  }

  const steps = document.createElement('ol');
  steps.className = 'ov-teach-steps';
  steps.dataset.pa = 'teach.steps';
  if (!teachState.steps.length) {
    const li = document.createElement('li');
    li.className = 'is-empty';
    li.textContent = 'No steps recorded yet. Click the first area on screen, or speak a step like "type hello".';
    steps.appendChild(li);
  } else {
    teachState.steps.slice(-7).forEach((label, idx, arr) => {
      const li = document.createElement('li');
      const offset = teachState.steps.length - arr.length;
      li.textContent = `${offset + idx + 1}. ${label}`;
      steps.appendChild(li);
    });
  }
  bar.appendChild(steps);

  const btns = document.createElement('div');
  btns.className = 'ov-teach-btns';
  const addBtn = (type: 'proceed' | 'undo' | 'approve' | 'stop', label: string, cls: string, attrs: Record<string, string> = {}) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = cls;
    b.textContent = label;
    for (const [k, v] of Object.entries(attrs)) b.setAttribute(k, v);
    b.addEventListener('click', (e) => {
      e.stopPropagation();
      pa?.sendTeachAction({ type });
    });
    btns.appendChild(b);
    return b;
  };
  addBtn('proceed', 'Proceed', 'ov-btn', { 'data-pa': 'teach.proceed' });
  addBtn('undo', 'Undo last', 'ov-btn', { 'data-pa': 'teach.undo' });
  addBtn('approve', 'Approve this workflow', 'ov-btn is-primary', { 'data-pa': 'teach.approve' });
  addBtn('stop', 'Stop', 'ov-btn is-danger', { 'data-pa': 'teach.stop' });
  bar.appendChild(btns);

  backdrop.appendChild(bar);
}

window.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') {
    if (teachMode) {
      pa?.sendTeachAction({ type: 'stop' });
      return;
    }
    if (pickMode) pa?.sendPicked({ cancel: true });
  }
});

if (pa) {
  pa.onOverlay((next) => {
    items = Array.isArray(next) ? next : [];
    render();
  });
  pa.onPickMode((on) => {
    if (teachMode) return;
    pickMode = !!on;
    render();
  });
  pa.onOverlayTeach((next) => {
    teachState = next && typeof next === 'object' ? { ...EMPTY_TEACH, ...next } : EMPTY_TEACH;
    teachMode = !!teachState.active;
    if (teachMode) {
      pickMode = false;
    } else {
      barPos = null;
      barDrag = null;
    }
    render();
  });
}
