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

interface OverlayBridge {
  onOverlay: (cb: (items: OverlayItem[]) => void) => void;
  onPickMode: (cb: (on: boolean) => void) => void;
  sendPicked: (payload: { x?: number; y?: number; cancel?: boolean }) => void;
}

const pa = (window as unknown as { parachute?: OverlayBridge }).parachute;

const root = document.getElementById('root')!;
const tones: Record<Tone, string> = {
  accent: '#2f6bff',
  warn: '#ff9f1a',
  ok: '#1fbf75',
};

const DEFAULT_BG = '#10192e';
const DEFAULT_FG = '#ffffff';

let items: OverlayItem[] = [];
let pickMode = false;

function render() {
  root.innerHTML = '';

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
    const bg = item.bg || (item.tone === 'warn' ? '#3a2404' : item.tone === 'ok' ? '#06301f' : DEFAULT_BG);
    const fg = item.fg || DEFAULT_FG;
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
    wrap.addEventListener('mousemove', (e) => {
      cross.style.left = `${e.clientX}px`;
      cross.style.top = `${e.clientY}px`;
    });
    const cross = document.createElement('div');
    cross.className = 'ov-cross';
    cross.innerHTML =
      '<svg viewBox="0 0 26 26" width="26" height="26"><circle cx="13" cy="13" r="9" fill="none" stroke="#ffffff" stroke-width="2"/><circle cx="13" cy="13" r="2.5" fill="#2f6bff"/></svg>';
    wrap.appendChild(cross);
    wrap.addEventListener('click', (e) => {
      pa?.sendPicked({ x: e.clientX, y: e.clientY });
    });
    root.appendChild(wrap);
  }
}

window.addEventListener('keydown', (e) => {
  if (e.key === 'Escape' && pickMode) {
    pa?.sendPicked({ cancel: true });
  }
});

if (pa) {
  pa.onOverlay((next) => {
    items = Array.isArray(next) ? next : [];
    render();
  });
  pa.onPickMode((on) => {
    pickMode = !!on;
    render();
  });
}
