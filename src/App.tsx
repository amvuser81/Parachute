import { useEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from 'react';
import {
  buildPlan,
  isPauseListenPhrase,
  isQuitPhrase,
  isResumeListenPhrase,
  isStopPhrase,
  stepLabel,
  type ScreenAction,
  type Step,
} from './lib/agent';
import { bridge, type OverlayItem, type ReaderStatus, type SpeechStatus } from './lib/native';
import { clip, describeReader, matchReaderWords, secsOf, uniqueLines, type ReaderHit } from './lib/reader';
import { runSelfTest } from './lib/selftest';

const sleep = (ms: number) => new Promise<void>((resolve) => window.setTimeout(resolve, ms));
const uid = (p = 'i') => `${p}-${Math.random().toString(36).slice(2, 9)}-${Date.now().toString(36)}`;

type Target = { kind: 'hit'; text: string } | { kind: 'point'; x: number; y: number };

interface Snapshot {
  busy: boolean;
  caption: string;
  reply: string;
  heard: string;
  paused: boolean;
  speech: SpeechStatus['state'];
  reader: string;
  lastTarget: Target | null;
}

interface TestHook {
  command: (text: string) => Promise<Snapshot>;
  speech: (text: string, confidence?: number) => Snapshot;
  state: () => Snapshot;
}

interface StepResult {
  reply?: string;
  stop?: boolean;
}

export default function App() {
  const [speech, setSpeech] = useState<SpeechStatus>({ state: 'idle' });
  const [reader, setReader] = useState<ReaderStatus | null>(null);
  const [paused, setPaused] = useState(false);
  const [busy, setBusy] = useState(false);
  const [caption, setCaption] = useState('');
  const [heard, setHeard] = useState('');
  const [reply, setReply] = useState('');

  const runRef = useRef(0);
  const busyRef = useRef(false);
  const pausedRef = useRef(false);
  const scaleRef = useRef(1);
  const lastTargetRef = useRef<Target | null>(null);
  const runPlanRef = useRef<(text: string) => Promise<string>>(async () => '');
  const handleSpeechRef = useRef<(text: string, confidence?: number) => void>(() => {});
  const dragRef = useRef<{ screenX: number; screenY: number; winX: number; winY: number } | null>(null);
  const snapshotRef = useRef<Snapshot>({
    busy: false,
    caption: '',
    reply: '',
    heard: '',
    paused: false,
    speech: 'idle',
    reader: 'idle',
    lastTarget: null,
  });

  snapshotRef.current = {
    busy,
    caption,
    reply,
    heard,
    paused,
    speech: speech.state,
    reader: reader?.state ?? 'idle',
    lastTarget: lastTargetRef.current,
  };

  function respond(text: string) {
    setReply(text);
  }

  function setPausedBoth(v: boolean) {
    pausedRef.current = v;
    setPaused(v);
  }

  // The popup never takes focus, so it drags itself instead of using the native
  // drag region (which does not move a non-focusable window on Windows).
  function startDrag(e: ReactPointerEvent<HTMLDivElement>) {
    if (!bridge || e.button !== 0) return;
    if ((e.target as HTMLElement).closest('button')) return;
    dragRef.current = { screenX: e.screenX, screenY: e.screenY, winX: window.screenX, winY: window.screenY };
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      /* ignore */
    }
  }

  function moveDrag(e: ReactPointerEvent<HTMLDivElement>) {
    const d = dragRef.current;
    if (!d || !bridge) return;
    bridge.moveWindow(Math.round(d.winX + (e.screenX - d.screenX)), Math.round(d.winY + (e.screenY - d.screenY)));
  }

  function endDrag(e: ReactPointerEvent<HTMLDivElement>) {
    if (!dragRef.current) return;
    dragRef.current = null;
    try {
      e.currentTarget.releasePointerCapture(e.pointerId);
    } catch {
      /* ignore */
    }
  }

  function pauseListening() {
    setPausedBoth(true);
    respond('Listening paused. Say "start listening" or press Resume.');
  }

  function resumeListening() {
    setPausedBoth(false);
    respond('Listening again.');
  }

  function retrySpeech() {
    if (!bridge) return;
    setSpeech({ state: 'starting', error: null });
    bridge.speechStart().then(
      (res) => {
        if (!res.ok) setSpeech({ state: 'error', error: res.error ?? 'Voice could not start.' });
      },
      (err: unknown) => {
        setSpeech({ state: 'error', error: err instanceof Error ? err.message : 'Voice could not start.' });
      },
    );
  }

  function cancelRun() {
    runRef.current++;
    busyRef.current = false;
    setBusy(false);
    setCaption('');
    if (bridge) {
      bridge.overlayClear();
      bridge.overlayHide();
      bridge.overlayCancelPick();
    }
  }

  function handleStop() {
    const wasBusy = busyRef.current;
    cancelRun();
    respond(wasBusy ? 'Stopped.' : 'Nothing to stop.');
  }

  /* ---------------- Screen steps ---------------- */

  async function runScreen(action: ScreenAction, query: string, dead: () => boolean): Promise<{ reply: string }> {
    const b = bridge;
    if (!b) return { reply: 'Screen reading needs the Parachute Windows app.' };
    const needWords = action === 'click' || action === 'doubleclick' || action === 'rightclick' || action === 'locate';
    setCaption(stepLabel({ kind: 'screen', action, query }));
    const first = await b.readerRead({ words: needWords });
    if (dead()) return { reply: '' };
    let res = first;
    let hit: ReaderHit | null = null;
    if (needWords && res.ok) hit = matchReaderWords(res.lines || [], query);
    if (needWords && res.ok && !hit) {
      // One more try in case the screen was still changing.
      await sleep(320);
      if (dead()) return { reply: '' };
      res = await b.readerRead({ words: true });
      if (dead()) return { reply: '' };
      if (res.ok) hit = matchReaderWords(res.lines || [], query);
    }
    console.log(
      `[screen] ${action}${query ? ` "${query}"` : ''} ${res.ok ? 'ok' : 'fail'} ms=${res.ms ?? 0} cap=${res.captureMs ?? 0} ocr=${res.ocrMs ?? 0}`,
    );
    if (!res.ok) return { reply: `I could not read the screen: ${res.error ?? 'the screen reader failed'}.` };
    const secs = secsOf(res.ms);
    const scale = scaleRef.current || 1;
    const toDip = (v: number) => v / scale;

    if (action === 'describe') {
      const text = describeReader(res, secs);
      console.log('[screen] reply:', text.replace(/\n/g, ' | '));
      return { reply: text };
    }

    if (action === 'text') {
      const seen = uniqueLines(res.lines || []);
      let text: string;
      if (!seen.length) {
        text = `I did not find readable text on your screen. (Read in ${secs} s.)`;
      } else {
        const shown = seen.slice(0, 30).map((t) => `• ${clip(t, 100)}`);
        text = `Text on your screen (${seen.length} lines, read in ${secs} s):\n${shown.join('\n')}${seen.length > 30 ? '\n…' : ''}`;
      }
      console.log('[screen] reply:', text.replace(/\n/g, ' | '));
      return { reply: text };
    }

    if (action === 'windows') {
      const wins = res.windows || [];
      if (!wins.length) return { reply: `I did not find open windows. (Read in ${secs} s.)` };
      const lines = wins
        .slice(0, 10)
        .map((w) => `• ${clip(w.title, 60)}${w.app ? ` (${w.app})` : ''}${w.front ? ' — front' : ''}`);
      const text = `Open windows (${wins.length}, read in ${secs} s):\n${lines.join('\n')}`;
      console.log('[screen] reply:', text.replace(/\n/g, ' | '));
      return { reply: text };
    }

    if (action === 'mark') {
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
      if (!boxes) return { reply: `I did not find clear text or windows to mark. (Read in ${secs} s.)` };
      setCaption('Marking text and windows on your screen');
      b.overlayDraw(items);
      await sleep(3500);
      if (dead()) return { reply: '' };
      b.overlayClear();
      b.overlayHide();
      const text = `Marked ${boxes} areas on your screen: ${wins.length} window${wins.length === 1 ? '' : 's'} and ${lines.length} text line${lines.length === 1 ? '' : 's'} found. (Read in ${secs} s.)`;
      console.log('[screen] reply:', text);
      return { reply: text };
    }

    if (!hit) {
      const seen = uniqueLines(res.lines || []);
      const sample = seen
        .slice(0, 6)
        .map((t) => `"${clip(t, 32)}"`)
        .join(', ');
      const text = `I could not find "${clip(query, 40)}" on your screen.${sample ? ` Text I could read: ${sample}${seen.length > 6 ? ', …' : ''}.` : ' I did not find readable text there.'}`;
      console.log('[screen] reply:', text);
      return { reply: text };
    }

    const cx = Math.round(hit.x + hit.w / 2);
    const cy = Math.round(hit.y + hit.h / 2);
    const ox = toDip(hit.x);
    const oy = toDip(hit.y);
    const ow = toDip(hit.w);
    const oh = toDip(hit.h);
    const shown = clip(hit.text, 40);

    if (action === 'locate') {
      lastTargetRef.current = { kind: 'hit', text: hit.text };
      b.overlayDraw([
        { id: uid('sf'), shape: 'circle', x: ox, y: oy, w: ow, h: oh, tone: 'accent' },
        { id: uid('sfl'), shape: 'label', x: ox + ow / 2, y: oy - 2, text: shown, tone: 'accent' },
      ]);
      const text = `Found "${shown}" at about ${cx}, ${cy} (read in ${secs} s). Say "click it", "double click it" or "right click it".`;
      console.log('[screen] reply:', text);
      await sleep(2200);
      if (dead()) return { reply: '' };
      b.overlayClear();
      b.overlayHide();
      return { reply: text };
    }

    setCaption(`${action === 'doubleclick' ? 'Double-clicking' : action === 'rightclick' ? 'Right-clicking' : 'Clicking'} "${shown}"`);
    b.overlayDraw([{ id: uid('sc'), shape: 'circle', x: ox, y: oy, w: ow, h: oh, tone: 'accent' }]);
    await sleep(220);
    if (dead()) {
      b.overlayClear();
      b.overlayHide();
      return { reply: '' };
    }
    const click = await b.input({
      op: 'click',
      x: cx,
      y: cy,
      button: action === 'rightclick' ? 'right' : 'left',
      double: action === 'doubleclick',
    });
    b.overlayClear();
    b.overlayHide();
    if (dead()) return { reply: '' };
    if (!click.ok) {
      const text = `Windows said: ${click.error ?? 'the click failed'}.`;
      console.log('[screen] reply:', text);
      return { reply: text };
    }
    lastTargetRef.current = { kind: 'hit', text: hit.text };
    const verb = action === 'doubleclick' ? 'Double-clicked' : action === 'rightclick' ? 'Right-clicked' : 'Clicked';
    const text = `${verb} "${shown}" at ${cx}, ${cy} (read in ${secs} s).`;
    console.log('[screen] reply:', text);
    return { reply: text };
  }

  /* ---------------- Step executor ---------------- */

  async function execStep(step: Step, dead: () => boolean): Promise<StepResult> {
    switch (step.kind) {
      case 'wait':
        await sleep(step.ms);
        return {};
      case 'say':
        return { reply: step.text };
      case 'pick': {
        if (!bridge) return { reply: 'Picking a point needs the Parachute Windows app.' };
        setCaption('Pick a point on your screen');
        const res = await bridge.overlayPick();
        bridge.overlayClear();
        bridge.overlayHide();
        if (dead()) return {};
        if (res.ok && res.x !== undefined && res.y !== undefined) {
          lastTargetRef.current = { kind: 'point', x: res.x, y: res.y };
          return { reply: `Point saved at ${res.x}, ${res.y}. Say "click there" or give another command.` };
        }
        return { reply: 'Point pick cancelled.' };
      }
      case 'clickLast': {
        const t = lastTargetRef.current;
        if (!t) return { reply: 'There is nothing to click yet. Say "find <text>" or "pick a point" first.' };
        if (t.kind === 'point') {
          if (!bridge) return { reply: 'This needs the Parachute Windows app.' };
          setCaption(stepLabel(step));
          const res = await bridge.input({ op: 'click', x: t.x, y: t.y, button: step.button, double: step.double });
          if (dead()) return {};
          if (!res.ok) return { reply: `Windows said: ${res.error ?? 'the click failed'}.` };
          return {
            reply: step.double
              ? 'Double-clicked the picked point.'
              : step.button === 'right'
                ? 'Right-clicked the picked point.'
                : 'Clicked the picked point.',
          };
        }
        const action: ScreenAction = step.double ? 'doubleclick' : step.button === 'right' ? 'rightclick' : 'click';
        const r = await runScreen(action, t.text, dead);
        return { reply: r.reply };
      }
      case 'screen': {
        const r = await runScreen(step.action, step.query ?? '', dead);
        return { reply: r.reply };
      }
      case 'native': {
        if (!bridge) return { reply: 'This needs the Parachute Windows app.' };
        const res = await bridge.input(step.cmd);
        if (dead()) return {};
        if (!res.ok) return { reply: `Windows said: ${res.error ?? 'the action failed'}.` };
        if (step.cmd.op === 'screenshot' && res.path) return { reply: `Screenshot saved to ${res.path}` };
        if (step.cmd.op === 'clipread') {
          return { reply: res.text ? `Clipboard: ${clip(res.text, 300)}` : 'The clipboard has no text.' };
        }
        if (step.cmd.op === 'focus') {
          return { reply: `Switched to "${clip(res.title ?? String(step.cmd.target ?? ''), 48)}".` };
        }
        return { reply: step.done ?? 'Done.' };
      }
      default:
        return {};
    }
  }

  /* ---------------- Plan runner ---------------- */

  async function runPlan(raw: string): Promise<string> {
    const text = raw.trim();
    if (!text) return '';
    // A new command interrupts the current task.
    if (busyRef.current) {
      runRef.current++;
      busyRef.current = false;
      if (bridge) {
        bridge.overlayClear();
        bridge.overlayHide();
        bridge.overlayCancelPick();
      }
    }
    const plan = buildPlan(text);
    if (!plan) {
      const msg = `I don't know that command yet: "${clip(text, 48)}". Say "help" for examples.`;
      busyRef.current = false;
      setBusy(false);
      setCaption('');
      respond(msg);
      return msg;
    }
    const token = ++runRef.current;
    busyRef.current = true;
    setBusy(true);
    setReply('');
    setCaption(stepLabel(plan.steps[0]));
    const dead = () => runRef.current !== token;
    let last = '';
    try {
      for (const step of plan.steps) {
        if (dead()) return '';
        setCaption(stepLabel(step));
        const res = await execStep(step, dead);
        if (dead()) return '';
        if (res.reply) last = res.reply;
        if (res.stop) break;
      }
    } catch (err) {
      if (!dead()) last = `Something went wrong: ${err instanceof Error ? err.message : String(err)}`;
    }
    if (dead()) return '';
    busyRef.current = false;
    setBusy(false);
    setCaption('');
    const final = last || 'Done.';
    respond(final);
    return final;
  }
  runPlanRef.current = runPlan;

  /* ---------------- Heard phrases ---------------- */

  function handleSpeech(raw: string, _confidence?: number) {
    const text = raw.trim();
    if (!text) return;
    setHeard(text);
    if (isQuitPhrase(text)) {
      respond('Closing Parachute.');
      bridge?.quit();
      return;
    }
    if (isPauseListenPhrase(text)) {
      if (pausedRef.current) {
        respond('Listening is already paused. Say "start listening" to resume.');
      } else {
        pauseListening();
      }
      return;
    }
    if (isResumeListenPhrase(text)) {
      if (pausedRef.current) resumeListening();
      else respond('Still listening.');
      return;
    }
    if (pausedRef.current) return;
    if (isStopPhrase(text)) {
      handleStop();
      return;
    }
    void runPlan(text);
  }
  handleSpeechRef.current = handleSpeech;

  /* ---------------- Wiring: speech, reader, scale ---------------- */

  useEffect(() => {
    const b = bridge;
    if (!b) return;
    let alive = true;
    const offSpeech = b.onSpeech((ev) => {
      if (ev.type === 'ready') setSpeech({ state: 'ready', error: null });
      else if (ev.type === 'error') setSpeech({ state: 'error', error: ev.message ?? 'Voice is not available.' });
      else if (ev.type === 'stopped') setSpeech((prev) => (prev.state === 'error' ? prev : { state: 'idle' }));
      else if (ev.type === 'result' && ev.text) handleSpeechRef.current(ev.text, ev.confidence);
    });
    const offReader = b.onReader((s) => setReader(s));
    b.speechStatus().then(
      (s) => {
        if (!alive) return;
        setSpeech(s);
        if (s.state === 'idle') {
          b.speechStart().then(
            () => {
              if (alive) setSpeech((prev) => (prev.state === 'idle' ? { state: 'starting', error: null } : prev));
            },
            () => {},
          );
        }
      },
      () => {},
    );
    b.readerStatus().then(
      (s) => {
        if (alive) setReader(s);
      },
      () => {},
    );
    b.screenInfo().then(
      (i) => {
        scaleRef.current = i.scaleFactor || 1;
      },
      () => {},
    );
    return () => {
      alive = false;
      offSpeech();
      offReader();
    };
  }, []);

  /* ---------------- Automated self-test (only with PA_SELFTEST=1) ---------------- */

  const selftestRan = useRef(false);
  useEffect(() => {
    const b = bridge;
    if (!b?.selftest || selftestRan.current) return;
    selftestRan.current = true;
    const t = window.setTimeout(() => {
      void runSelfTest({ hasBridge: true })
        .catch((err: unknown) => {
          console.log(`[selftest] CRASH ${err instanceof Error ? err.message : String(err)}`);
        })
        .finally(() => {
          console.log('SELFTEST_DONE');
        });
    }, 900);
    return () => window.clearTimeout(t);
  }, []);

  /* ---------------- Test hook + smoke reader test (only with PA_READER_TEST=1) ---------------- */

  useEffect(() => {
    const b = bridge;
    if (!b?.readertest) return;
    const hook: TestHook = {
      command: async (text) => {
        await runPlanRef.current(text);
        await sleep(80);
        return snapshotRef.current;
      },
      speech: (text, confidence) => {
        handleSpeechRef.current(text, confidence);
        return snapshotRef.current;
      },
      state: () => snapshotRef.current,
    };
    (window as unknown as { __paTest?: TestHook }).__paTest = hook;
    return () => {
      delete (window as unknown as { __paTest?: TestHook }).__paTest;
    };
  }, []);

  useEffect(() => {
    const b = bridge;
    if (!b?.readertest || !b.smoke) return;
    let alive = true;
    const t = window.setTimeout(async () => {
      for (let i = 0; i < 60 && alive; i++) {
        const s = await b.readerStatus();
        if (s.state === 'ready' || s.state === 'error') break;
        await sleep(200);
      }
      for (const cmd of ['whats on my screen?', 'read the text on my screen', 'show what you see']) {
        if (!alive) return;
        const out = await runPlanRef.current(cmd);
        console.log(`[screen] "${cmd}" -> ${out.replace(/\n/g, ' | ')}`);
        await sleep(100);
      }
      if (alive) console.log('READERTEST_DONE');
    }, 1200);
    return () => {
      alive = false;
      window.clearTimeout(t);
    };
  }, []);

  /* ---------------- View ---------------- */

  const speechState = speech.state;
  const readerState = reader?.state ?? 'idle';
  const readerFlag = readerState === 'ready' ? 'true' : readerState === 'error' ? 'error' : 'false';
  let phase: 'starting' | 'listening' | 'working' | 'paused' | 'error';
  let statusText: string;
  let subText: string;
  if (!bridge) {
    phase = 'error';
    statusText = 'Parachute';
    subText = 'Open the installed Windows app to control your PC by voice.';
  } else if (speechState === 'error') {
    phase = 'error';
    statusText = 'Voice is not ready';
    subText = clip(speech.error || 'Check your microphone, then click Retry.', 88);
  } else if (paused) {
    phase = 'paused';
    statusText = 'Paused';
    subText = 'Say "start listening" or press Resume.';
  } else if (busy) {
    phase = 'working';
    statusText = 'Working…';
    subText = caption || 'On it.';
  } else if (speechState === 'ready') {
    phase = 'listening';
    statusText = 'Listening…';
    subText = 'Say a command. Say "stop" to cancel.';
  } else {
    phase = 'starting';
    statusText = 'Starting voice…';
    subText = 'Opening the microphone.';
  }
  const hint = !bridge
    ? 'Voice control runs in the installed Parachute app.'
    : `Say "help" for examples.${readerState === 'ready' ? '' : readerState === 'error' ? ' OCR is not ready.' : ' OCR is still loading.'}`;

  return (
    <div
      className="pa-pop"
      data-pa="popup"
      data-state={phase}
      data-speech={speechState}
      data-reader={readerState}
      data-paused={paused ? 'true' : 'false'}
    >
      <div
        className="pa-pop-top"
        onPointerDown={startDrag}
        onPointerMove={moveDrag}
        onPointerUp={endDrag}
        onPointerCancel={endDrag}
      >
        <div className="pa-pop-brand">
          <span className={`pa-orb ${phase}`} aria-hidden="true" />
          <span className="pa-pop-name">Parachute</span>
          <span className="pa-pop-ver">v{__APP_VERSION__}</span>
        </div>
        <div className="pa-pop-actions">
          <span
            className="pa-ocr"
            data-pa="popup.reader"
            data-ready={readerFlag}
            title={`Windows OCR: ${readerState}`}
          >
            <i className="pa-dot" data-ready={readerFlag} />
            OCR
          </span>
          {bridge && speechState === 'error' ? (
            <button type="button" data-pa="popup.retry" onClick={retrySpeech}>
              Retry
            </button>
          ) : null}
          {bridge && !paused ? (
            <button type="button" data-pa="popup.pause" onClick={pauseListening} title="Pause listening">
              Pause
            </button>
          ) : null}
          {bridge && paused ? (
            <button type="button" data-pa="popup.resume" onClick={resumeListening} title="Resume listening">
              Resume
            </button>
          ) : null}
          {bridge ? (
            <button
              type="button"
              data-pa="popup.close"
              onClick={() => bridge?.quit()}
              aria-label="Close Parachute"
              title="Close Parachute"
            >
              ✕
            </button>
          ) : null}
        </div>
      </div>

      <div className="pa-pop-main">
        <div className="pa-pop-status" data-pa="popup.status">
          {statusText}
        </div>
        <div className="pa-pop-sub" data-pa="popup.caption" data-busy={busy ? 'true' : 'false'}>
          {subText}
        </div>
      </div>

      {heard ? (
        <div className="pa-pop-heard" data-pa="popup.heard">
          “{clip(heard, 72)}”
        </div>
      ) : null}

      <div className={`pa-pop-reply${reply ? '' : ' is-hint'}`} data-pa="popup.reply" data-has-reply={reply ? 'true' : 'false'}>
        {reply || hint}
      </div>
    </div>
  );
}
