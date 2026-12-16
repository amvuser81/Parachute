/* Test-only renderer hooks for the real-OCR end-to-end run.
   src/App.tsx loads this module only in test builds when PA_READER_TEST=1. */

import type {
  ParachuteBridge,
  ReaderRect,
  ReaderState,
  ReaderVerifyResult,
  SpeechStatus,
} from '../src/lib/native';
import { checkOcrTarget, ocrCheckRect } from '../src/lib/ocrCheck';
import { matchReaderWordsDetailed, type OcrRect } from '../src/lib/reader';
import type { Skill, SkillStep } from '../src/lib/skills';
import {
  buildFreebuffPrompt,
  stepLabelForSkill,
  type SkillDraft,
  type TeachMissionState,
  type TeachOverlayState,
  type TeachStage,
  type WaitInfo,
} from '../src/lib/teach';

interface PendingTeach {
  trigger: string;
  confidence: number;
  reason: string;
}

type Target = { kind: 'hit'; text: string } | { kind: 'point'; x: number; y: number };

export interface AppTestState {
  busy: boolean;
  caption: string;
  reply: string;
  heard: string;
  paused: boolean;
  speech: SpeechStatus['state'];
  reader: string;
  lastTarget: Target | null;
  teachStage: TeachStage;
  pendingTeach: PendingTeach | null;
  lastSpoken: string | null;
  skillsDir: string;
  draft: SkillDraft;
  skills: Skill[];
  wait: WaitInfo | null;
  waitCaption: string;
  recordingStatus: string;
  mission: TeachMissionState | null;
  clipboardMsg: string;
  lastOpenedUrl: string | null;
  overlayActive: boolean;
  overlayState: TeachOverlayState;
}

export interface OcrTestRendererApi {
  bridge: ParachuteBridge;
  run: (text: string) => Promise<string>;
  speech: (text: string, confidence?: number) => void;
  voice?: (text: string) => Promise<void> | void;
  state: () => AppTestState;
  voiceStart?: () => void;
}

interface Snapshot {
  busy: boolean;
  caption: string;
  reply: string;
  heard: string;
  paused: boolean;
  speech: SpeechStatus['state'];
  reader: string;
  lastTarget: Target | null;
  teachStage: TeachStage;
  pendingTeach: PendingTeach | null;
  actions: string[];
  lastSpoken: string | null;
  teach: {
    skillsDir: string;
    stage: TeachStage;
    draft: SkillDraft | null;
    steps: SkillStep[];
    stepLabels: string[];
    template: string;
    skills: { id: string; name: string; phrases: string[]; steps: number; source: string }[];
    wait: WaitInfo | null;
    waitCaption: string;
    recordingStatus: string;
    mission: TeachMissionState | null;
    clipboardMsg: string;
    lastOpenedUrl: string | null;
    overlayActive: boolean;
    overlayState: TeachOverlayState | null;
  };
}

interface TestHook {
  command: (text: string) => Promise<Snapshot>;
  speech: (text: string, confidence?: number) => Snapshot;
  heard: (text: string) => Promise<Snapshot>;
  talkStart: () => Snapshot;
  state: () => Snapshot;
  verifyProbe: (query: string, dx?: number, dy?: number) => Promise<Record<string, unknown>>;
}

const sleep = (ms: number) => new Promise<void>((resolve) => window.setTimeout(resolve, ms));

function buildSnapshot(state: AppTestState): Snapshot {
  const actionIds: string[] = [];
  if (state.teachStage === 'waiting') actionIds.push('teach.open', 'teach.continue', 'teach.stop');
  else if (state.teachStage !== 'idle') actionIds.push('teach.stop');
  else if (state.pendingTeach) actionIds.push('teach.accept', 'teach.decline');
  const draft = state.draft;
  return {
    busy: state.busy,
    caption: state.caption,
    reply: state.reply,
    heard: state.heard,
    paused: state.paused,
    speech: state.speech,
    reader: state.reader,
    lastTarget: state.lastTarget,
    teachStage: state.teachStage,
    pendingTeach: state.pendingTeach,
    actions: actionIds,
    lastSpoken: state.lastSpoken,
    teach: {
      skillsDir: state.skillsDir,
      stage: state.teachStage,
      draft:
        state.teachStage === 'idle'
          ? null
          : { ...draft, phrases: [...draft.phrases], steps: [...draft.steps] },
      steps: state.teachStage === 'idle' ? [] : [...draft.steps],
      stepLabels: state.teachStage === 'idle' ? [] : draft.steps.map(stepLabelForSkill),
      template: state.teachStage === 'idle' ? '' : buildFreebuffPrompt(draft, state.skills, state.skillsDir),
      skills: state.skills.map((s) => ({
        id: s.id,
        name: s.name,
        phrases: [...s.phrases],
        steps: s.steps.length,
        source: s.source,
      })),
      wait: state.wait,
      waitCaption: state.waitCaption,
      recordingStatus: state.recordingStatus,
      mission: state.mission ? { ...state.mission } : null,
      clipboardMsg: state.clipboardMsg,
      lastOpenedUrl: state.lastOpenedUrl,
      overlayActive: state.overlayActive,
      overlayState: state.overlayState,
    },
  };
}

export function installOcrTestHooks(api: OcrTestRendererApi): () => void {
  const b = api.bridge;
  const snapshot = () => buildSnapshot(api.state());
  const hook: TestHook = {
    command: async (text) => {
      await api.run(text);
      await sleep(80);
      return snapshot();
    },
    speech: (text, confidence) => {
      api.speech(text, confidence);
      return snapshot();
    },
    // Runs the same speech repair path as a real transcript, then handles the fixed text.
    heard: async (text) => {
      if (api.voice) await api.voice(text);
      else api.speech(text);
      await sleep(120);
      return snapshot();
    },
    talkStart: () => {
      api.voiceStart?.();
      return snapshot();
    },
    state: () => snapshot(),
    // Runs the real second-pass check on a real label crop, with an optional offset
    // on the first target box to exercise the position check.
    verifyProbe: async (query, dx = 0, dy = 0) => {
      const read = await b.readerRead({ words: true });
      const probeMatch = read.ok ? matchReaderWordsDetailed(read.lines || [], query) : null;
      if (!probeMatch || !probeMatch.hit) {
        return { status: 'mismatch', confidence: 0, reason: probeMatch?.reason || read.error || 'no primary hit', query };
      }
      const real = probeMatch.hit;
      const realRect: ReaderRect = ocrCheckRect(real);
      const shifted: OcrRect = { ...real, x: real.x + dx, y: real.y + dy };
      const outcome = await checkOcrTarget(
        async (): Promise<ReaderVerifyResult> => b.readerVerify(realRect),
        shifted,
        real.text,
        query,
        probeMatch.confidence,
        async () => {},
      );
      return {
        ...outcome.check,
        hit: real,
        rect: realRect,
        verifyMs: outcome.verify?.ms ?? 0,
        verifyText: outcome.verify?.text ?? '',
        verifyRect: outcome.verify ? { x: outcome.verify.x, y: outcome.verify.y, w: outcome.verify.w, h: outcome.verify.h } : null,
        verifyScale: outcome.verify?.scale ?? 0,
        verifyImage: outcome.verify ? { width: outcome.verify.width, height: outcome.verify.height } : null,
      };
    },
  };
  (window as unknown as { __paTest?: TestHook }).__paTest = hook;

  let alive = true;
  let smokeTimer: number | undefined;
  if (b.smoke) {
    smokeTimer = window.setTimeout(async () => {
      for (let i = 0; i < 60 && alive; i++) {
        const s = await b.readerStatus();
        if (s.state === 'ready' || s.state === 'error') break;
        await sleep(200);
      }
      for (const cmd of ['whats on my screen?', 'read the text on my screen', 'show what you see']) {
        if (!alive) return;
        const out = await api.run(cmd);
        console.log(`[screen] "${cmd}" -> ${out.replace(/\n/g, ' | ')}`);
        await sleep(100);
      }
      if (alive) console.log('READERTEST_DONE');
    }, 1200);
  }
  return () => {
    alive = false;
    if (smokeTimer !== undefined) window.clearTimeout(smokeTimer);
    delete (window as unknown as { __paTest?: TestHook }).__paTest;
  };
}
