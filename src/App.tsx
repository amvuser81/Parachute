import { useEffect, useRef, useState, type CSSProperties } from 'react';
import { buildPlan, stepLabel, type Step } from './lib/agent';
import { bridge, type FeedRegion, type OverlayItem, type ReaderResult, type ReaderStatus } from './lib/native';
import { runSelfTest } from './lib/selftest';
import { appMeta, uid, useDesktop } from './lib/store';
import type { AgentCursor, Anno, Mode, Msg, OverlayText, ReviewReq, Status, StepView } from './lib/ui';
import type { AppId } from './lib/types';
import DeskWindow from './components/DeskWindow';
import Panel from './components/Panel';
import { AgentCursorView, AnnotationLayer, OverlayTextView, ReviewModal, type Ripple } from './components/Overlays';

const DOCK: AppId[] = ['files', 'notes', 'mail', 'photos', 'browser', 'messages', 'settings'];

const sleep = (ms: number) => new Promise<void>((resolve) => window.setTimeout(resolve, ms));

// Pick the largest part of the screen that the Parachute window does not cover.
function computeCrop(r: FeedRegion): { x: number; y: number; w: number; h: number } | null {
  const sw = r.screen.width;
  const sh = r.screen.height;
  const wx = Math.max(0, r.window.x - r.screen.x);
  const wy = Math.max(0, r.window.y - r.screen.y);
  const ww = Math.min(sw, r.window.width);
  const wh = Math.min(sh, r.window.height);
  const options = [
    { x: 0, y: 0, w: wx / sw, h: 1 },
    { x: (wx + ww) / sw, y: 0, w: Math.max(0, 1 - (wx + ww) / sw), h: 1 },
    { x: 0, y: 0, w: 1, h: wy / sh },
    { x: 0, y: (wy + wh) / sh, w: 1, h: Math.max(0, 1 - (wy + wh) / sh) },
  ];
  const best = options.reduce((a, b) => (b.w * b.h > a.w * a.h ? b : a));
  return best.w * best.h > 0.15 ? best : null;
}

/* ---------------- Screen reader helpers ---------------- */

type ReaderHit = { text: string; x: number; y: number; w: number; h: number };

const normText = (s: string) =>
  s
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim();
const secsOf = (ms?: number) => ((ms ?? 0) / 1000).toFixed(2);
const clip = (s: string, n: number) => (s.length > n ? `${s.slice(0, n)}…` : s);
const uniqueLines = (lines: { text?: string }[]): string[] => {
  const out: string[] = [];
  for (const l of lines || []) {
    const t = (l.text || '').trim();
    if (t.length >= 2 && !out.includes(t)) out.push(t);
  }
  return out;
};

// Find a word or a run of words on one OCR line and return its bounding box.
function matchReaderWords(lines: { text: string; words?: { text: string; x: number; y: number; w: number; h: number }[] }[], query: string): ReaderHit | null {
  const qWords = normText(query).split(' ').filter(Boolean);
  const q = qWords.join(' ');
  if (!q) return null;
  let exact: ReaderHit | null = null;
  let loose: ReaderHit | null = null;
  const box = (group: { text: string; x: number; y: number; w: number; h: number }[]): ReaderHit => {
    const x = Math.min(...group.map((g) => g.x));
    const y = Math.min(...group.map((g) => g.y));
    const x2 = Math.max(...group.map((g) => g.x + g.w));
    const y2 = Math.max(...group.map((g) => g.y + g.h));
    return { text: group.map((g) => g.text).join(' '), x, y, w: x2 - x, h: y2 - y };
  };
  for (const line of lines) {
    const words = line.words || [];
    if (!words.length) continue;
    const norm = words.map((w) => normText(w.text));
    // Exact match first: the whole phrase on one line, or one whole word.
    if (!exact && qWords.length > 1) {
      for (let i = 0; i + qWords.length <= words.length; i++) {
        if (qWords.every((qw, k) => norm[i + k] === qw)) {
          exact = box(words.slice(i, i + qWords.length));
          break;
        }
      }
    }
    if (!exact && qWords.length === 1) {
      const i = norm.indexOf(q);
      if (i >= 0) exact = words[i];
    }
    if (exact) break;
    // Fall back to a close match: part of a word, or most words of the phrase.
    if (loose) continue;
    if (qWords.length === 1) {
      if (q.length >= 3) {
        const i = norm.findIndex((n) => n && (n.includes(q) || (n.length >= 3 && q.includes(n))));
        if (i >= 0) loose = words[i];
      }
    } else {
      const pick = words.filter((_, k) => qWords.some((qw) => norm[k] === qw || (qw.length >= 4 && norm[k].includes(qw))));
      if (pick.length && qWords.every((qw) => norm.some((n) => n === qw || (qw.length >= 4 && n.includes(qw))))) {
        loose = box(pick);
      }
    }
  }
  return exact || loose;
}

function describeReader(r: ReaderResult, secs: string): string {
  const wins = r.windows || [];
  const front = wins.find((w) => w.front) || wins[0];
  const out: string[] = [];
  if (front) out.push(`Front window: "${clip(front.title, 64)}"${front.app ? ` (${front.app})` : ''} — ${front.w}×${front.h}`);
  const texts = uniqueLines(r.lines || []);
  if (texts.length) {
    const shown = texts.slice(0, 8).map((t) => `"${clip(t, 50)}"`);
    out.push(`Text on screen (${texts.length} lines): ${shown.join(', ')}${texts.length > 8 ? ', …' : ''}`);
  } else {
    out.push('No readable text is visible on the screen.');
  }
  const others = wins.filter((w) => w !== front).slice(0, 4).map((w) => `"${clip(w.title, 48)}"`);
  if (others.length) out.push(`Other open windows: ${others.join(', ')}`);
  return `${out.join('\n')}\n\n(Read in ${secs} s.)`;
}

export default function App() {
  const { state, set, openApp } = useDesktop();

  const [mode, setMode] = useState<Mode>('studio');
  const [messages, setMessages] = useState<Msg[]>([]);
  const [steps, setSteps] = useState<StepView[]>([]);
  const [status, setStatus] = useState<Status>('idle');
  const [input, setInput] = useState('');
  const [annos, setAnnos] = useState<Anno[]>([]);
  const [cursor, setCursor] = useState<AgentCursor>({ x: 260, y: 220, dur: 320, visible: false });
  const [ripple, setRipple] = useState<Ripple | null>(null);
  const [overlayText, setOverlayText] = useState<OverlayText | null>(null);
  const [skin, setSkin] = useState({ bg: '#10192e', fg: '#ffffff' });
  const [caption, setCaption] = useState('');
  const [banner, setBanner] = useState<string | null>(null);
  const [review, setReview] = useState<ReviewReq | null>(null);
  const [listening, setListening] = useState(false);
  const [actions, setActions] = useState(0);
  const [elapsed, setElapsed] = useState(0);
  const [lastPick, setLastPick] = useState<{ x: number; y: number } | null>(null);
  const [feedOn, setFeedOn] = useState(false);
  const [feedError, setFeedError] = useState<string | null>(null);
  const [feedCrop, setFeedCrop] = useState<{ x: number; y: number; w: number; h: number } | null>(null);
  const [speechNote, setSpeechNote] = useState<string | null>(null);
  const [reader, setReader] = useState<ReaderStatus | null>(null);

  const stageRef = useRef<HTMLDivElement | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const readerScaleRef = useRef(1);
  const runRef = useRef(0);
  const busyRef = useRef(false);
  const teachRef = useRef(false);
  const reviewResolveRef = useRef<((r: 'confirm' | 'cancel') => void) | null>(null);
  const sessionStartRef = useRef<number | null>(null);
  const stateRef = useRef(state);
  const modeRef = useRef(mode);
  const listeningRef = useRef(listening);
  const lastPickRef = useRef(lastPick);
  const runPlanRef = useRef<(raw: string, source?: 'text' | 'voice') => Promise<void>>(async () => {});
  const endRef = useRef<() => void>(() => {});

  stateRef.current = state;
  modeRef.current = mode;
  listeningRef.current = listening;
  lastPickRef.current = lastPick;

  function pushMsg(who: Msg['who'], text: string) {
    setMessages((m) => [...m, { id: uid('m'), who, text }]);
  }

  /* ---------------- automated self-test (only with PA_SELFTEST=1) ---------------- */

  const selftestRan = useRef(false);
  useEffect(() => {
    if (!bridge?.selftest || selftestRan.current) return;
    selftestRan.current = true;
    const t = window.setTimeout(() => {
      void runSelfTest({
        run: async (cmd) => {
          await runPlanRef.current(cmd, 'text');
          await sleep(150);
        },
        getState: () => stateRef.current,
        clickClosest: (target) => {
          const el = document.querySelector<HTMLElement>(`[data-pa="${target}"]`);
          if (el) {
            el.click();
            return true;
          }
          return false;
        },
      }).catch((err: unknown) => {
        console.log(`[selftest] CRASH ${err instanceof Error ? err.message : String(err)}`);
        console.log('SELFTEST_DONE');
      });
    }, 1400);
    return () => window.clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  /* ---------------- live mode check (only with PA_LIVE_TEST=1) ---------------- */

  useEffect(() => {
    const b = bridge;
    if (!b?.livetest) return;
    const t = window.setTimeout(async () => {
      setMode('live');
      await sleep(4500);
      const v = videoRef.current;
      console.log(`[livetest] video=${v?.videoWidth ?? 0}x${v?.videoHeight ?? 0} stream=${v?.srcObject ? 'yes' : 'no'} feed=${feedOn ? 'on' : 'off'}`);
      const shown = await b.overlayShow();
      b.overlayDraw([{ id: 'lt', shape: 'label', x: 420, y: 300, text: 'Parachute overlay test' }]);
      await sleep(1400);
      b.overlayClear();
      b.overlayHide();
      console.log(`[livetest] overlay show=${shown.ok ? 'yes' : 'no'}`);
      console.log('LIVETEST_DONE');
    }, 1500);
    return () => window.clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  /* ---------------- screen reader status + check (only with PA_READER_TEST=1) ---------------- */

  useEffect(() => {
    if (!bridge) return;
    let alive = true;
    bridge.readerStatus().then(
      (s) => {
        if (alive) setReader(s);
      },
      () => {},
    );
    bridge.screenInfo().then(
      (i) => {
        readerScaleRef.current = i.scaleFactor || 1;
      },
      () => {},
    );
    const off = bridge.onReader((s) => setReader(s));
    return () => {
      alive = false;
      if (typeof off === 'function') off();
    };
  }, []);

  useEffect(() => {
    const b = bridge;
    if (!b?.readertest) return;
    const t = window.setTimeout(async () => {
      setMode('live');
      await sleep(4600);
      for (const cmd of ["what's on my screen?", 'read the text on my screen', 'show what you see']) {
        console.log(`[screen] test "${cmd}" mode=${modeRef.current}`);
        await runPlanRef.current(cmd, 'text');
        await sleep(250);
      }
      console.log('READERTEST_DONE');
    }, 1500);
    return () => window.clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  /* ---------------- session timer ---------------- */

  useEffect(() => {
    const t = window.setInterval(() => {
      if (sessionStartRef.current !== null) {
        setElapsed(Math.floor((Date.now() - sessionStartRef.current) / 1000));
      }
    }, 500);
    return () => window.clearInterval(t);
  }, []);

  /* ---------------- stop / takeover helpers ---------------- */

  function halt() {
    runRef.current++;
    busyRef.current = false;
    teachRef.current = false;
    if (reviewResolveRef.current) {
      const r = reviewResolveRef.current;
      reviewResolveRef.current = null;
      r('cancel');
      setReview(null);
    }
    setStatus('idle');
    setCaption('');
    setAnnos([]);
    setOverlayText(null);
    setRipple(null);
    setSteps((list) => list.map((s) => (s.state === 'doing' || s.state === 'todo' ? { ...s, state: 'skipped' } : s)));
    setCursor((c) => ({ ...c, visible: false }));
    if (bridge) {
      bridge.overlayClear();
      bridge.overlayHide();
    }
  }

  function onStageInteract() {
    if (teachRef.current) return;
    if (busyRef.current) {
      halt();
      setBanner('You have control. Parachute is paused.');
      pushMsg('system', 'You took control, so Parachute stopped its task.');
    } else if (banner) {
      setBanner(null);
    }
  }

  function endSession() {
    const hadSession = sessionStartRef.current !== null;
    halt();
    setListening(false);
    if (bridge) bridge.speechStop();
    setBanner(null);
    setAnnos([]);
    setOverlayText(null);
    sessionStartRef.current = null;
    setElapsed(0);
    if (hadSession) pushMsg('system', 'Session ended. The screen feed, voice and actions were not saved.');
  }
  endRef.current = endSession;

  /* ---------------- Escape twice ends the session ---------------- */

  useEffect(() => {
    let last = 0;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      const now = Date.now();
      if (now - last < 1200) {
        last = 0;
        endRef.current();
      } else {
        last = now;
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  /* ---------------- voice input ---------------- */

  useEffect(() => {
    if (!bridge) return;
    bridge.onSpeech((ev) => {
      if (ev.type === 'result' && ev.text) {
        if (listeningRef.current) runPlanRef.current(ev.text, 'voice');
      } else if (ev.type === 'error') {
        setListening(false);
        bridge?.speechStop();
        const msg = `Voice is not ready: ${ev.message ?? 'Windows speech recognition failed'}. Check Windows Settings > Time & language > Speech, or type instead.`;
        setSpeechNote(msg);
        pushMsg('system', msg);
      } else if (ev.type === 'stopped') {
        setListening(false);
      }
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  function toggleMic() {
    if (listening) {
      bridge?.speechStop();
      setListening(false);
      return;
    }
    if (!bridge) {
      pushMsg('system', 'Voice needs the installed Parachute Windows app. Type your command instead.');
      return;
    }
    setSpeechNote(null);
    setListening(true);
    bridge.speechStart();
  }

  /* ---------------- live screen feed ---------------- */

  useEffect(() => {
    if (mode !== 'live' || !bridge) {
      setFeedOn(false);
      return;
    }
    let cancelled = false;
    let stream: MediaStream | null = null;
    setFeedError(null);
    navigator.mediaDevices
      .getDisplayMedia({ video: { frameRate: 15 }, audio: false })
      .then((s) => {
        if (cancelled) {
          s.getTracks().forEach((t) => t.stop());
          return;
        }
        stream = s;
        if (videoRef.current) {
          videoRef.current.srcObject = s;
          videoRef.current.play().catch(() => {});
        }
        setFeedOn(true);
        bridge
          ?.setFeedActive(true)
          .then(() => bridge?.feedRegion())
          .then((r) => {
            if (!cancelled && r) {
              readerScaleRef.current = r.scaleFactor || 1;
              setFeedCrop(computeCrop(r));
            }
          })
          .catch(() => {});
        bridge
          ?.readerLoad()
          .then((s) => {
            if (!cancelled) setReader(s);
          })
          .catch(() => {});
      })
      .catch((err: unknown) => {
        if (cancelled) return;
        setFeedOn(false);
        bridge?.setFeedActive(false).catch(() => {});
        setFeedError(
          `The screen feed did not start: ${err instanceof Error ? err.message : 'unknown error'}. Switch to Studio and back to try again.`,
        );
      });
    return () => {
      cancelled = true;
      setFeedOn(false);
      setFeedCrop(null);
      bridge?.setFeedActive(false).catch(() => {});
      stream?.getTracks().forEach((t) => t.stop());
    };
  }, [mode]);

  // Draw the part of the screen the Parachute window does not cover. Draw once
  // per new video frame so the feed adds as little CPU load as possible.
  useEffect(() => {
    if (!feedCrop || !feedOn) return;
    let stopped = false;
    let raf = 0;
    let vfc = 0;
    const video = videoRef.current as
      | (HTMLVideoElement & {
          requestVideoFrameCallback?: (cb: () => void) => number;
          cancelVideoFrameCallback?: (handle: number) => void;
        })
      | null;
    const draw = () => {
      if (stopped) return;
      const v = videoRef.current;
      const c = canvasRef.current;
      if (v && c && v.videoWidth > 0) {
        const dpr = window.devicePixelRatio || 1;
        const box = c.getBoundingClientRect();
        const cw = Math.max(1, Math.round(box.width * dpr));
        const ch = Math.max(1, Math.round(box.height * dpr));
        if (c.width !== cw || c.height !== ch) {
          c.width = cw;
          c.height = ch;
        }
        const sx = feedCrop.x * v.videoWidth;
        const sy = feedCrop.y * v.videoHeight;
        const sw = feedCrop.w * v.videoWidth;
        const sh = feedCrop.h * v.videoHeight;
        const scale = Math.max(cw / sw, ch / sh);
        const dw = sw * scale;
        const dh = sh * scale;
        const ctx = c.getContext('2d');
        if (ctx) ctx.drawImage(v, sx, sy, sw, sh, (cw - dw) / 2, (ch - dh) / 2, dw, dh);
      }
    };
    if (video && typeof video.requestVideoFrameCallback === 'function') {
      const tick = () => {
        draw();
        if (!stopped) vfc = video.requestVideoFrameCallback!(tick);
      };
      vfc = video.requestVideoFrameCallback(tick);
      return () => {
        stopped = true;
        try {
          video.cancelVideoFrameCallback?.(vfc);
        } catch {
          /* ignore */
        }
      };
    }
    const loop = () => {
      draw();
      if (!stopped) raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    return () => {
      stopped = true;
      cancelAnimationFrame(raf);
    };
  }, [feedCrop, feedOn]);

  function switchMode(next: Mode) {
    if (next === mode) return;
    halt();
    setBanner(null);
    setCaption('');
    setMode(next);
    if (next === 'live' && !bridge) {
      pushMsg('system', 'Live mode needs the installed Parachute Windows app. This preview runs the Studio demo.');
    }
  }

  /* ---------------- live point picker ---------------- */

  async function pickPoint() {
    if (!bridge) return;
    const res = await bridge.overlayPick();
    if (res.ok && res.x !== undefined && res.y !== undefined) {
      setLastPick({ x: res.x, y: res.y });
      pushMsg('agent', `Point saved at ${res.x}, ${res.y}. Say "click there" to click it.`);
    }
  }

  /* ---------------- the plan runner ---------------- */

  async function runPlan(raw: string, source: 'text' | 'voice' = 'text') {
    const text = raw.trim();
    if (!text) return;

    const plan = buildPlan(text, stateRef.current, {
      mode: modeRef.current,
      hasPick: !!lastPickRef.current,
    }) ?? { title: 'No plan', steps: [] };

    // A new command interrupts the current task.
    if (busyRef.current) {
      runRef.current++;
      busyRef.current = false;
      teachRef.current = false;
      if (reviewResolveRef.current) {
        const r = reviewResolveRef.current;
        reviewResolveRef.current = null;
        r('cancel');
        setReview(null);
      }
      setAnnos([]);
      setOverlayText(null);
      if (bridge) {
        bridge.overlayClear();
        bridge.overlayHide();
      }
    }

    if (sessionStartRef.current === null) sessionStartRef.current = Date.now();
    pushMsg('me', text);
    if (source === 'voice') setInput('');

    const token = ++runRef.current;
    busyRef.current = true;
    setBanner(null);
    setStatus('thinking');
    setCaption('');
    setSteps(plan.steps.map((s, i) => ({ id: `s-${i}`, label: stepLabel(s), state: 'todo' })));

    const dead = () => runRef.current !== token;
    const factor = () => (stateRef.current.settings.tier === 'fastest' ? 0.4 : 1);
    const pause = async (ms: number) => {
      await sleep(Math.round(ms * factor()));
      return !dead();
    };

    const waitEl = async (target: string, timeout = 1800): Promise<HTMLElement | null> => {
      const t0 = performance.now();
      while (performance.now() - t0 < timeout) {
        const el = document.querySelector<HTMLElement>(`[data-pa="${target}"]`);
        if (el) return el;
        if (dead()) return null;
        await sleep(40);
      }
      return null;
    };

    const rectOf = (e: HTMLElement) => {
      try {
        e.scrollIntoView({ block: 'center', inline: 'nearest' });
      } catch {
        /* ignore */
      }
      const r = e.getBoundingClientRect();
      const root = stageRef.current?.getBoundingClientRect();
      const ox = root ? root.left : 0;
      const oy = root ? root.top : 0;
      return {
        x: r.left - ox,
        y: r.top - oy,
        w: r.width,
        h: r.height,
        cx: r.left - ox + r.width / 2,
        cy: r.top - oy + r.height / 2,
      };
    };

    const glide = async (x: number, y: number) => {
      const speed = Math.max(0.5, stateRef.current.settings.cursorSpeed || 1);
      const dur = Math.round(300 / speed);
      setCursor({ x, y, dur, visible: true });
      return pause(dur + 80);
    };

    const writeField = async (e: HTMLInputElement | HTMLTextAreaElement, value: string, clearFirst: boolean) => {
      e.focus();
      const proto = e instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
      const setter = Object.getOwnPropertyDescriptor(proto, 'value')?.set;
      if (!setter) return true;
      const fire = (v: string) => {
        setter.call(e, v);
        e.dispatchEvent(new Event('input', { bubbles: true }));
      };
      const base = clearFirst ? '' : e.value;
      if (clearFirst) fire('');
      const chunk = Math.max(1, Math.ceil(value.length / 10));
      for (let i = 0; i < value.length; i += chunk) {
        fire(base + value.slice(0, Math.min(value.length, i + chunk)));
        if (!(await pause(28))) return false;
      }
      fire(base + value);
      return !dead();
    };

    const addAnnoLocal = (a: Omit<Anno, 'id'>, ms: number): string => {
      const id = uid('a');
      setAnnos((list) => [...list, { ...a, id }]);
      if (ms > 0) {
        window.setTimeout(() => {
          setAnnos((list) => list.filter((x) => x.id !== id));
        }, ms);
      }
      return id;
    };

    async function execStep(step: Step, setNote: (t: string) => void): Promise<boolean> {
      switch (step.kind) {
        case 'say': {
          pushMsg('agent', step.text);
          return pause(120);
        }
        case 'open': {
          openApp(step.app);
          return pause(240);
        }
        case 'wait': {
          return pause(step.ms);
        }
        case 'click': {
          setNote(step.note ?? `Click ${step.target}`);
          const e = await waitEl(step.target);
          if (!e) {
            pushMsg('agent', `I could not find "${step.note ?? step.target}" on the screen.`);
            return true;
          }
          const r = rectOf(e);
          if (!(await pause(70))) return false;
          if (!(await glide(r.cx, r.cy))) return false;
          const key = Date.now();
          setRipple({ x: r.cx, y: r.cy, key });
          window.setTimeout(() => {
            setRipple((cur) => (cur && cur.key === key ? null : cur));
          }, 560);
          setActions((n) => n + 1);
          e.click();
          return pause(260);
        }
        case 'type': {
          setNote(step.note ?? `Type into ${step.target}`);
          const found = await waitEl(step.target);
          if (!found || !(found instanceof HTMLInputElement || found instanceof HTMLTextAreaElement)) {
            pushMsg('agent', `I could not find the text box for "${step.note ?? step.target}".`);
            return true;
          }
          const r = rectOf(found);
          if (!(await pause(60))) return false;
          if (!(await glide(r.cx, Math.min(r.y + 20, r.cy)))) return false;
          setActions((n) => n + 1);
          const ok = await writeField(found, step.text, !!step.clear);
          return ok && (await pause(140));
        }
        case 'annotate': {
          const e = await waitEl(step.target, 1400);
          if (!e || dead()) return true;
          const r = rectOf(e);
          if (!(await pause(60))) return false;
          if (step.shape === 'label') {
            addAnnoLocal({ shape: 'label', x: r.cx, y: r.y - 6, text: step.text, tone: step.tone }, step.ms ?? 2600);
          } else {
            addAnnoLocal(
              { shape: step.shape, x: r.x, y: r.y, w: r.w, h: r.h, text: step.text, tone: step.tone },
              step.ms === 0 ? 0 : step.ms ?? 2600,
            );
          }
          return pause(step.shape === 'label' ? 450 : 520);
        }
        case 'overlay': {
          const obj: OverlayText = { text: step.text, card: step.card };
          setOverlayText(obj);
          const ms = step.ms ?? (step.card ? 6000 : 2200);
          const ok = await pause(ms);
          setOverlayText((cur) => (cur === obj ? null : cur));
          return ok;
        }
        case 'teach': {
          setNote('Waiting for your click');
          const e = await waitEl(step.target);
          if (!e) {
            pushMsg('agent', 'I could not find that control to show you.');
            return true;
          }
          const r = rectOf(e);
          await pause(70);
          if (!(await glide(r.cx - Math.min(r.w / 2 + 16, 56), r.cy + 4))) return false;
          setCursor((c) => ({ ...c, visible: false }));
          const ringId = addAnnoLocal({ shape: 'circle', x: r.x, y: r.y, w: r.w, h: r.h, tone: 'accent' }, 0);
          const labelId = step.text
            ? addAnnoLocal({ shape: 'label', x: r.cx, y: r.y - 10, text: step.text }, 0)
            : null;
          pushMsg('agent', step.text || 'Click the circled control.');
          teachRef.current = true;
          const clicked = await new Promise<boolean>((resolve) => {
            let done = false;
            const finish = (v: boolean) => {
              if (done) return;
              done = true;
              document.removeEventListener('click', onClick, true);
              window.clearTimeout(timer);
              window.clearInterval(poll);
              resolve(v);
            };
            const onClick = (ev: MouseEvent) => {
              const t = (ev.target as HTMLElement | null)?.closest?.('[data-pa]');
              if (t && t.getAttribute('data-pa') === step.target) finish(true);
            };
            document.addEventListener('click', onClick, true);
            const timer = window.setTimeout(() => finish(false), 25000);
            const poll = window.setInterval(() => {
              if (dead()) finish(false);
            }, 150);
          });
          teachRef.current = false;
          setAnnos((list) => list.filter((a) => a.id !== ringId && a.id !== labelId));
          if (dead()) return false;
          if (clicked) {
            if (step.after) pushMsg('agent', step.after);
            return pause(220);
          }
          pushMsg('agent', 'I left the marker on the screen. Click the circled control when you are ready, or ask me something else.');
          return true;
        }
        case 'review': {
          setNote('Waiting for your review');
          const decision = await new Promise<'confirm' | 'cancel'>((resolve) => {
            reviewResolveRef.current = resolve;
            setReview({
              title: step.title,
              detail: step.detail,
              confirmLabel: step.confirmLabel,
              remaining: 4,
              onDecision: (r) => {
                const fn = reviewResolveRef.current;
                if (fn) {
                  reviewResolveRef.current = null;
                  fn(r);
                }
              },
            });
          });
          setReview(null);
          if (dead()) return false;
          if (decision !== 'confirm') {
            pushMsg('agent', 'Cancelled. Nothing changed.');
            return false;
          }
          return runSteps(step.then, false);
        }
        case 'patch': {
          setNote(step.label);
          set((st) => step.fn(st));
          return pause(160);
        }
        case 'skin': {
          setSkin((sk) => (step.target === 'bg' ? { ...sk, bg: step.color } : { ...sk, fg: step.color }));
          return pause(150);
        }
        case 'native': {
          if (!bridge) {
            pushMsg('agent', 'Live actions need the installed Parachute Windows app.');
            return true;
          }
          setNote(step.note ?? 'Windows action');
          const res = await bridge.input(step.cmd);
          if (dead()) return false;
          if (!res.ok) {
            pushMsg('agent', `Windows said: ${res.error ?? 'the action failed'}.`);
            return true;
          }
          setActions((n) => n + 1);
          if (step.cmd.op === 'screenshot' && res.path) {
            pushMsg('agent', `Screenshot saved to ${res.path}`);
          }
          return pause(260);
        }
        case 'pick': {
          if (!bridge) {
            pushMsg('agent', 'Picking a point needs the installed Parachute Windows app.');
            return true;
          }
          setNote('Pick a point on your screen');
          const res = await bridge.overlayPick();
          if (dead()) {
            bridge.overlayHide();
            return false;
          }
          if (res.ok && res.x !== undefined && res.y !== undefined) {
            setLastPick({ x: res.x, y: res.y });
            pushMsg('agent', `Point saved at ${res.x}, ${res.y}. Say "click there" when you want me to click it.`);
          } else {
            pushMsg('agent', 'Point pick cancelled.');
          }
          return pause(150);
        }
        case 'clickPicked': {
          const p = lastPickRef.current;
          if (!bridge || !p) {
            pushMsg('agent', 'No point saved yet. Say "pick a point" first.');
            return true;
          }
          setNote(`Click at ${p.x}, ${p.y}`);
          const res = await bridge.input({ op: 'click', x: p.x, y: p.y });
          if (!res.ok) pushMsg('agent', `Windows said: ${res.error ?? 'the click failed'}.`);
          setActions((n) => n + 1);
          return pause(240);
        }
        case 'liveAnno': {
          if (!bridge) return true;
          setNote('Writing on your screen');
          bridge.overlayDraw(step.draw.map((d) => ({ ...d, id: uid('o') })));
          const ok = await pause(step.ms);
          bridge.overlayClear();
          bridge.overlayHide();
          return ok;
        }
        case 'liveClear': {
          if (bridge) {
            bridge.overlayClear();
            bridge.overlayHide();
          }
          return true;
        }
        case 'screen': {
          if (!bridge) {
            pushMsg('agent', 'Screen reading needs the installed Parachute Windows app. Open Live on Windows in the app.');
            return true;
          }
          console.log(`[screen] step ${step.action}${step.query ? ` "${step.query}"` : ''}`);
          setNote(step.note ?? 'Reading your screen');
          const needWords = step.action === 'click' || step.action === 'locate';
          const res = await bridge.readerRead({ words: needWords });
          if (dead()) return false;
          console.log(`[screen] ${step.action} ${res.ok ? 'ok' : 'fail'} ms=${res.ms ?? 0} cap=${res.captureMs ?? 0} ocr=${res.ocrMs ?? 0}`);
          if (!res.ok) {
            const err = `I could not read the screen: ${res.error ?? 'the screen reader failed'}.`;
            pushMsg('agent', err);
            console.log('[screen] reply:', err);
            return true;
          }
          const secs = secsOf(res.ms);
          const scale = readerScaleRef.current || 1;
          const toDip = (v: number) => v / scale;
          if (step.action === 'describe') {
            setActions((n) => n + 1);
            const reply = describeReader(res, secs);
            pushMsg('agent', reply);
            console.log('[screen] reply:', reply.replace(/\n/g, ' | '));
            return pause(20);
          }
          if (step.action === 'text') {
            setActions((n) => n + 1);
            const seen = uniqueLines(res.lines || []);
            let reply: string;
            if (!seen.length) {
              reply = `I did not find readable text on your screen. (Read in ${secs} s.)`;
            } else {
              const shown = seen.slice(0, 30).map((t) => `• ${clip(t, 100)}`);
              reply = `Text on your screen (${seen.length} lines, read in ${secs} s):\n${shown.join('\n')}${seen.length > 30 ? '\n…' : ''}`;
            }
            pushMsg('agent', reply);
            console.log('[screen] reply:', reply.replace(/\n/g, ' | '));
            return pause(20);
          }
          if (step.action === 'mark') {
            setActions((n) => n + 1);
            const items: OverlayItem[] = [];
            const wins = (res.windows || []).slice(0, 4);
            for (const w of wins) {
              const x = toDip(w.x);
              const y = toDip(w.y);
              const ww = toDip(w.w);
              const hh = toDip(w.h);
              items.push({ id: uid('sw'), shape: 'box', x, y, w: ww, h: hh, tone: w.front ? 'accent' : 'warn' });
              items.push({ id: uid('swl'), shape: 'label', x: x + ww / 2, y: y - 2, text: clip(w.title, 34), tone: w.front ? 'accent' : 'warn' });
            }
            const lines = res.lines || [];
            for (const l of lines.slice(0, 20)) {
              const label = (l.text || '').trim();
              if (!label || l.w < 8 || l.h < 6) continue;
              const x = toDip(l.x);
              const y = toDip(l.y);
              const ww = toDip(l.w);
              const hh = toDip(l.h);
              items.push({ id: uid('st'), shape: 'box', x, y, w: ww, h: hh, tone: 'ok' });
              if (ww > 24) items.push({ id: uid('stl'), shape: 'label', x: x + ww / 2, y: y - 2, text: clip(label, 28), tone: 'ok' });
            }
            const boxes = items.filter((i) => i.shape === 'box').length;
            if (!boxes) {
              const reply = `I did not find clear text or windows to mark. (Read in ${secs} s.)`;
              pushMsg('agent', reply);
              console.log('[screen] reply:', reply);
              return true;
            }
            setNote('Marking text and windows on your screen');
            bridge.overlayDraw(items);
            const reply = `Marked ${boxes} areas on your screen: ${wins.length} window${wins.length === 1 ? '' : 's'} and ${lines.length} text line${lines.length === 1 ? '' : 's'} found. (Read in ${secs} s.)`;
            pushMsg('agent', reply);
            console.log('[screen] reply:', reply);
            const ok = await pause(4000);
            bridge.overlayClear();
            bridge.overlayHide();
            return ok;
          }
          // click / locate: find the named text in the OCR words
          const hit = matchReaderWords(res.lines || [], step.query ?? '');
          if (!hit) {
            const seen = uniqueLines(res.lines || []);
            const sample = seen.slice(0, 8).map((t) => `"${clip(t, 36)}"`).join(', ');
            const reply = `I could not find "${step.query ?? ''}" on your screen.${sample ? ` Text I could read: ${sample}${seen.length > 8 ? ', …' : ''}.` : ' I did not find readable text there.'}`;
            pushMsg('agent', reply);
            console.log('[screen] reply:', reply);
            return true;
          }
          const cx = Math.round(hit.x + hit.w / 2);
          const cy = Math.round(hit.y + hit.h / 2);
          const ox = toDip(hit.x);
          const oy = toDip(hit.y);
          const ow = toDip(hit.w);
          const oh = toDip(hit.h);
          const shown = clip(hit.text, 40);
          if (step.action === 'locate') {
            setLastPick({ x: cx, y: cy });
            lastPickRef.current = { x: cx, y: cy };
            bridge.overlayDraw([
              { id: uid('sf'), shape: 'circle', x: ox, y: oy, w: ow, h: oh, tone: 'accent' },
              { id: uid('sfl'), shape: 'label', x: ox + ow / 2, y: oy - 2, text: shown, tone: 'accent' },
            ]);
            const reply = `I found "${shown}" at about ${cx}, ${cy} (read in ${secs} s). Say "click there" or "click ${shown}" to click it.`;
            pushMsg('agent', reply);
            console.log('[screen] reply:', reply);
            const ok = await pause(2600);
            bridge.overlayClear();
            bridge.overlayHide();
            return ok;
          }
          setNote(`Click "${shown}"`);
          bridge.overlayDraw([{ id: uid('sc'), shape: 'circle', x: ox, y: oy, w: ow, h: oh, tone: 'accent' }]);
          await pause(240);
          if (dead()) {
            bridge.overlayClear();
            bridge.overlayHide();
            return false;
          }
          const click = await bridge.input({ op: 'click', x: cx, y: cy });
          if (dead()) return false;
          if (!click.ok) {
            bridge.overlayClear();
            bridge.overlayHide();
            pushMsg('agent', `Windows said: ${click.error ?? 'the click failed'}.`);
            return true;
          }
          setActions((n) => n + 1);
          const reply = `Clicked "${shown}" at ${cx}, ${cy} (read in ${secs} s).`;
          pushMsg('agent', reply);
          console.log('[screen] reply:', reply);
          const ok = await pause(420);
          bridge.overlayClear();
          bridge.overlayHide();
          return ok;
        }
        default:
          return true;
      }
    }

    async function runSteps(list: Step[], track: boolean): Promise<boolean> {
      for (let i = 0; i < list.length; i++) {
        if (dead()) return false;
        if (track) {
          setSteps((s) => s.map((x, idx) => (idx === i ? { ...x, state: 'doing' } : x)));
        }
        const ok = await execStep(list[i], (t) => {
          if (track) setCaption(t);
        });
        if (dead()) return false;
        if (track) {
          setSteps((s) => s.map((x, idx) => (idx === i ? { ...x, state: ok ? 'done' : 'skipped' } : x)));
        }
        if (!ok) return false;
      }
      return true;
    }

    await pause(modeRef.current === 'live' ? 40 : 180);
    if (dead()) return;
    setStatus('acting');
    await runSteps(plan.steps, true);
    if (dead()) return;
    setSteps((list) => list.map((s) => (s.state === 'todo' || s.state === 'doing' ? { ...s, state: 'skipped' } : s)));
    setStatus('idle');
    busyRef.current = false;
    setCaption('');
    setCursor((c) => ({ ...c, visible: false }));
    if (bridge) {
      bridge.overlayClear();
      bridge.overlayHide();
    }
  }
  runPlanRef.current = runPlan;

  function submit(text?: string) {
    const value = (text ?? input).trim();
    if (!value) return;
    setInput('');
    void runPlan(value, 'text');
  }

  const cssVars = { '--pa-accent': state.settings.accent } as CSSProperties;
  const openWindows = state.windows.filter((w) => !w.min);
  const busy = status === 'thinking' || status === 'acting';
  const readerUi = reader?.state ?? 'idle';
  const readerTag =
    readerUi === 'ready' ? 'OCR ready' : readerUi === 'starting' ? 'OCR loading…' : readerUi === 'error' ? 'OCR off' : 'OCR';

  return (
    <div className="pa-app" data-theme={state.settings.dark ? 'dark' : 'light'} style={cssVars}>
      <header className="pa-topbar">
        <div className="pa-brand">
          <svg width="22" height="22" viewBox="0 0 32 32" aria-hidden="true">
            <path
              d="M3.5 15.5C3.5 8.6 9.1 3 16 3s12.5 5.6 12.5 12.5c-2.1-1.6-4.2-1.6-6.3 0-2.1-1.6-4.2-1.6-6.2 0-2.1-1.6-4.2-1.6-6.3 0-2-1.6-4.1-1.6-6.2 0Z"
              fill="var(--pa-accent)"
            />
            <path d="M11 15.5 16 27m5-11.5L16 27m0 0v2.5" stroke="var(--pa-accent)" strokeWidth="1.8" strokeLinecap="round" fill="none" />
            <circle cx="16" cy="27" r="2.2" fill="var(--pa-accent)" />
          </svg>
          <span>Parachute</span>
          <small>Windows</small>
        </div>

        <div className="pa-seg" role="tablist" aria-label="Mode">
          <button role="tab" aria-selected={mode === 'studio'} data-active={mode === 'studio'} onClick={() => switchMode('studio')}>
            Studio demo
          </button>
          <button role="tab" aria-selected={mode === 'live'} data-active={mode === 'live'} onClick={() => switchMode('live')}>
            Live on Windows
          </button>
        </div>

        <div className="pa-top-right">
          <span className="pa-feed-tag">
            <i className="pa-pulse" style={{ opacity: mode === 'live' && !feedOn ? 0.3 : 1 }} />
            {mode === 'live' ? (feedOn ? 'Live screen feed' : 'Screen feed') : 'Screen feed · live'}
            <span style={{ opacity: 0.55, fontWeight: 500 }}>· not saved</span>
          </span>
          {mode === 'live' ? (
            <span className="pa-feed-tag" data-pa="reader.status" title="Windows OCR reads your screen on this computer">
              <i className="pa-pulse" style={{ opacity: readerUi === 'ready' ? 1 : 0.3 }} />
              {readerTag}
            </span>
          ) : null}
          <span className="pa-status-pill" data-busy={busy}>
            {busy ? (status === 'thinking' ? 'Thinking…' : 'Acting…') : listening ? 'Listening…' : 'Ready'}
          </span>
        </div>
      </header>

      <section className="pa-stage-wrap">
        {mode === 'studio' ? (
          <div
            className="pa-stage"
            data-wallpaper={state.settings.wallpaper}
            ref={stageRef}
            onPointerDown={onStageInteract}
          >
            <div className="pa-menubar">
              <span style={{ fontWeight: 700 }}>Desktop</span>
              <span style={{ opacity: 0.55 }}>
                {openWindows.length} window{openWindows.length === 1 ? '' : 's'} open
              </span>
              <span style={{ marginLeft: 'auto', opacity: 0.6 }}>Click the desktop to take over</span>
            </div>

            {state.windows.filter((w) => !w.min).map((w) => (
              <DeskWindow key={w.id} win={w} />
            ))}

            <div className="pa-dock" role="toolbar" aria-label="Apps">
              {DOCK.map((app) => {
                const open = state.windows.some((w) => w.app === app && !w.min);
                return (
                  <button
                    key={app}
                    data-pa={`dock.${app}`}
                    className="pa-dock-item"
                    style={{ background: appMeta[app].tone }}
                    title={appMeta[app].name}
                    aria-label={`Open ${appMeta[app].name}`}
                    onClick={() => openApp(app)}
                  >
                    {appMeta[app].short}
                    {open ? <span className="pa-dock-dot" style={{ position: 'absolute', bottom: 4, left: '50%', transform: 'translateX(-50%)' }} /> : null}
                  </button>
                );
              })}
            </div>

            <AnnotationLayer annos={annos} ripple={ripple} />
            <AgentCursorView cursor={cursor} />

            {caption ? (
              <div className="pa-live-caption" style={{ top: 'auto', bottom: 96 }}>
                <i className="pa-pulse" />
                {caption}
              </div>
            ) : null}

            {overlayText ? <OverlayTextView ot={overlayText} skin={skin} /> : null}

            {banner ? (
              <div className="pa-banner">
                <span>{banner}</span>
                <button className="pa-btn" data-variant="ghost" onClick={() => setBanner(null)}>
                  Dismiss
                </button>
              </div>
            ) : null}

            {review ? <ReviewModal req={review} /> : null}
          </div>
        ) : (
          <div className="pa-live-stage">
            <video ref={videoRef} className="pa-live-video" muted autoPlay playsInline />
            {feedCrop ? <canvas ref={canvasRef} className="pa-live-canvas" /> : null}
            <div className="pa-filmframe" />

            {!bridge ? (
              <div className="pa-live-empty">
                <div className="pa-orb" style={{ width: 40, height: 40, margin: '0 auto 14px' }} />
                <div style={{ fontWeight: 700, fontSize: 17, marginBottom: 6 }}>Live mode needs the Parachute Windows app</div>
                <div className="pa-hint" style={{ maxWidth: 380 }}>
                  Install Parachute on Windows, then open the <b>Live on Windows</b> tab. Parachute will stream your screen here and
                  move your real mouse and keyboard. The Studio demo on the left works everywhere.
                </div>
              </div>
            ) : null}

            {bridge && !feedOn && !feedError ? (
              <div className="pa-live-empty">
                <div className="pa-orb" style={{ width: 40, height: 40, margin: '0 auto 14px' }} />
                <div style={{ fontWeight: 700, fontSize: 16, marginBottom: 6 }}>Starting the live screen feed…</div>
                <div className="pa-hint" style={{ maxWidth: 360 }}>
                  Your screen is shown here while the feed runs. Video and audio are never stored.
                </div>
              </div>
            ) : null}

            {bridge && feedError ? (
              <div className="pa-live-empty">
                <div style={{ fontWeight: 700, fontSize: 16, marginBottom: 6 }}>The screen feed did not start</div>
                <div className="pa-hint" style={{ maxWidth: 380 }}>{feedError}</div>
              </div>
            ) : null}

            {caption ? (
              <div className="pa-live-caption">
                <i className="pa-pulse" />
                {caption}
              </div>
            ) : null}

            {mode === 'live' && bridge ? (
              <div className="pa-live-tip">
                Put this window to one side. Ask <b>“what’s on my screen?”</b> to read the screen, or use <b>Pick point</b> to aim at
                something.
              </div>
            ) : null}

            {banner ? (
              <div className="pa-banner">
                <span>{banner}</span>
                <button className="pa-btn" data-variant="ghost" onClick={() => setBanner(null)}>
                  Dismiss
                </button>
              </div>
            ) : null}

            {review ? <ReviewModal req={review} /> : null}
          </div>
        )}
      </section>

      <Panel
        mode={mode}
        messages={messages}
        steps={steps}
        status={status}
        input={input}
        setInput={setInput}
        onSubmit={submit}
        onHalt={halt}
        listening={listening}
        onToggleMic={toggleMic}
        elapsed={elapsed}
        actions={actions}
        tier={state.settings.tier}
        hasBridge={!!bridge}
        lastPick={lastPick}
        onPick={() => {
          void pickPoint();
        }}
        statusNote={speechNote ?? feedError}
      />
    </div>
  );
}
