import { useEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from 'react';
import {
  COMMAND_CONFIDENCE,
  isChatterPhrase,
  isPauseListenPhrase,
  isQuitPhrase,
  isResumeListenPhrase,
  isStopPhrase,
  planCommand,
  stepLabel,
  type ScreenAction,
  type Step,
} from './lib/agent';
import {
  bridge,
  type OverlayItem,
  type ParachuteBridge,
  type ReaderLine,
  type ReaderResult,
  type ReaderStatus,
  type ReaderVerifyResult,
  type SkillsChangedEvent,
  type SpeechStatus,
  type SpeechTranscribeResult,
  type UiaResult,
} from './lib/native';
import { chooseTarget, uiaElementAtPoint, type TargetActionKind } from './lib/targeting';
import { correctTranscript, type TranscriptContext } from './lib/transcriptFix';
import { checkOcrTarget, verifyReaderLines, type VerifiedLinesResult } from './lib/ocrCheck';
import {
  clip,
  describeReader,
  normText,
  secsOf,
  TARGET_CONFIDENCE,
  uniqueLineItems,
  wordAtPoint,
  type OcrCheck,
  type ReaderHit,
} from './lib/reader';
import { runSelfTest } from './lib/selftest';
import { parseSkillJson, type Skill, type SkillStep } from './lib/skills';
import {
  buildFreebuffPrompt,
  CLIPBOARD_FAILED_MSG,
  CLIPBOARD_LOADED_MSG,
  CLIPBOARD_LOADING_MSG,
  COPY_INSTRUCTION,
  draftToSkill,
  emptyDraft,
  FREEBUFF_REF_URL,
  isAgreementPhrase,
  isApproveWorkflowPhrase,
  isImportSkillPhrase,
  isListSkillsPhrase,
  isProceedPhrase,
  isStopWorkflowPhrase,
  isUndoPhrase,
  isWaitContinuePhrase,
  makeDraft,
  parseTeachRequest,
  planToSkillSteps,
  RECORD_HINT,
  RECORD_PROMPT,
  skillChangeAnnouncement,
  stepLabelForSkill,
  TASK_FAILED_REPLY,
  type OverlayTeachAction,
  type SkillDraft,
  type TeachAction,
  type TeachMissionState,
  type TeachOverlayState,
  type TeachStage,
  type TeachUiState,
  type WaitInfo,
} from './lib/teach';
import {
  VoiceCapture,
  cleanTranscript,
  isLikelySpeechNoise,
  isVirtualMicLabel,
  pickableMicrophones,
  type MicDeviceLike,
  type VoicePhase,
} from './lib/voice';

const sleep = (ms: number) => new Promise<void>((resolve) => window.setTimeout(resolve, ms));
const uid = (p = 'i') => `${p}-${Math.random().toString(36).slice(2, 9)}-${Date.now().toString(36)}`;
type SavedMic = { deviceId: string; label: string };
const EMPTY_MIC: SavedMic = { deviceId: '', label: '' };

type Target = { kind: 'hit'; text: string } | { kind: 'point'; x: number; y: number };

interface PendingTeach {
  trigger: string;
  confidence: number;
  reason: string;
}

interface StepResult {
  reply?: string;
  stop?: boolean;
  failed?: boolean;
  confidence?: number;
  reason?: string;
}

interface ScreenResult extends StepResult {
  reply: string;
  missing?: boolean;
}

interface PopupAction {
  id: string;
  label: string;
  primary?: boolean;
  onClick: () => void;
}

const EMPTY_OVERLAY: TeachOverlayState = {
  active: false,
  prompt: RECORD_PROMPT,
  hint: RECORD_HINT,
  status: '',
  steps: [],
  canUndo: false,
  canApprove: false,
};

const START_RECORDING_PHRASES = new Set([
  'record workflow',
  'record the workflow',
  'record task',
  'record task steps',
  'record steps',
  'start recording',
  'start recording workflow',
  'begin recording',
  'record a workflow',
  'record this task',
]);

export default function App() {
  const [speech, setSpeech] = useState<SpeechStatus>({ state: 'idle' });
  const [voicePhase, setVoicePhase] = useState<VoicePhase>('listening');
  const [voiceError, setVoiceError] = useState<string | null>(null);
  const [micLabel, setMicLabel] = useState('');
  const [micLevel, setMicLevel] = useState(0);
  const [preferredMic, setPreferredMic] = useState<SavedMic>(EMPTY_MIC);
  const [microphones, setMicrophones] = useState<MicDeviceLike[]>([]);
  const [micPickerOpen, setMicPickerOpen] = useState(false);
  const [reader, setReader] = useState<ReaderStatus | null>(null);
  const [paused, setPaused] = useState(false);
  const [busy, setBusy] = useState(false);
  const [caption, setCaption] = useState('');
  const [heard, setHeard] = useState('');
  const [reply, setReply] = useState('');

  const [teachStage, setTeachStageState] = useState<TeachStage>('idle');
  const teachStageRef = useRef<TeachStage>('idle');
  const [draft, setDraftState] = useState<SkillDraft>(() => emptyDraft());
  const draftRef = useRef<SkillDraft>(draft);
  const [skills, setSkillsState] = useState<Skill[]>([]);
  const skillsRef = useRef<Skill[]>([]);
  const [pendingTeach, setPendingTeachState] = useState<PendingTeach | null>(null);
  const pendingTeachRef = useRef<PendingTeach | null>(null);
  const pendingTeachAnswerRef = useRef<PendingTeach | null>(null);
  const pendingTeachTimerRef = useRef<number | null>(null);
  const selfHealTeachRef = useRef<() => void>(() => {});
  const [waitInfo, setWaitInfo] = useState<WaitInfo | null>(null);
  const waitRef = useRef<WaitInfo | null>(null);
  const [waitCaption, setWaitCaptionState] = useState('');
  const waitCaptionRef = useRef('');
  const [recordingStatus, setRecordingStatusState] = useState('');
  const recordingStatusRef = useRef('');
  const [mission, setMissionState] = useState<TeachMissionState | null>(null);
  const missionRef = useRef<TeachMissionState | null>(null);
  const [clipboardMsg, setClipboardMsgState] = useState('');
  const clipboardMsgRef = useRef('');
  const clipboardTokenRef = useRef(0);
  const lastOpenedUrlRef = useRef<string | null>(null);
  const skillsDirRef = useRef('');
  const lastSpokenRef = useRef<string | null>(null);
  const lastOverlayRef = useRef<TeachOverlayState>(EMPTY_OVERLAY);
  const overlayTeachActiveRef = useRef(false);

  const runRef = useRef(0);
  const busyRef = useRef(false);
  const pausedRef = useRef(false);
  const scaleRef = useRef(1);
  const lastTargetRef = useRef<Target | null>(null);
  const runPlanRef = useRef<(text: string) => Promise<string>>(async () => '');
  const handleSpeechRef = useRef<(text: string, confidence?: number) => void>(() => {});
  const startVoiceRef = useRef<(() => void) | null>(null);
  const preferredMicRef = useRef<SavedMic>(EMPTY_MIC);
  const micTouchedRef = useRef(false);
  const startTeachRef = useRef<(trigger?: string, source?: string) => Promise<void>>(async () => {});
  const teachEventRef = useRef<(ev: TeachAction | { type: string; [key: string]: unknown }) => void>(() => {});
  const skillsChangedRef = useRef<(ev: SkillsChangedEvent) => void>(() => {});
  const overlayActionRef = useRef<(ev: OverlayTeachAction) => void>(() => {});
  const dragRef = useRef<{ screenX: number; screenY: number; winX: number; winY: number } | null>(null);
  const waitTokenRef = useRef(0);
  const waitTimerRef = useRef<number | null>(null);
  const teachClickBusyRef = useRef(false);

  function respond(text: string) {
    setReply(text);
  }

  function setPausedBoth(v: boolean) {
    pausedRef.current = v;
    setPaused(v);
  }

  function setTeachStage(st: TeachStage) {
    teachStageRef.current = st;
    setTeachStageState(st);
  }

  function setDraft(d: SkillDraft) {
    draftRef.current = d;
    setDraftState(d);
  }

  function setSkills(list: Skill[]) {
    skillsRef.current = list;
    setSkillsState(list);
  }

  function clearPendingTeachAnswer() {
    pendingTeachAnswerRef.current = null;
    if (pendingTeachTimerRef.current !== null) {
      window.clearTimeout(pendingTeachTimerRef.current);
      pendingTeachTimerRef.current = null;
    }
  }

  function setPendingTeach(p: PendingTeach | null) {
    if (p) clearPendingTeachAnswer();
    pendingTeachRef.current = p;
    setPendingTeachState(p);
  }

  function clearPendingTeach() {
    clearPendingTeachAnswer();
    pendingTeachRef.current = null;
    setPendingTeachState(null);
  }

  // If the user starts talking while the teach offer is on screen, hide the offer at once.
  // The next transcript still counts as an answer: "yes" opens teach mode, anything else is a new command.
  function selfHealPendingTeachOnTalk() {
    const offer = pendingTeachRef.current;
    if (!offer) return;
    pendingTeachAnswerRef.current = offer;
    pendingTeachRef.current = null;
    setPendingTeachState(null);
    setReply('');
    clearPendingTeachAnswerTimerOnly();
    pendingTeachTimerRef.current = window.setTimeout(() => {
      pendingTeachAnswerRef.current = null;
      pendingTeachTimerRef.current = null;
    }, 12000);
    bridge?.log('teach: offer dismissed when user started talking (self-heal)');
  }

  function clearPendingTeachAnswerTimerOnly() {
    if (pendingTeachTimerRef.current !== null) {
      window.clearTimeout(pendingTeachTimerRef.current);
      pendingTeachTimerRef.current = null;
    }
  }
  selfHealTeachRef.current = selfHealPendingTeachOnTalk;

  // Shared by the real microphone phase callback and the test talk-start hook.
  function handleVoicePhase(phase: VoicePhase) {
    setVoicePhase(phase);
    if (phase === 'hearing' || phase === 'transcribing') selfHealTeachRef.current();
  }

  function setWaitCaption(v: string) {
    waitCaptionRef.current = v;
    setWaitCaptionState(v);
  }

  function setRecordingStatus(v: string) {
    recordingStatusRef.current = v;
    setRecordingStatusState(v);
  }

  function setMission(m: TeachMissionState | null) {
    missionRef.current = m;
    setMissionState(m);
  }

  function setClipboardMsg(v: string) {
    clipboardMsgRef.current = v;
    setClipboardMsgState(v);
  }

  function buildTeachUi(): TeachUiState {
    const d = draftRef.current || emptyDraft();
    return {
      stage: teachStageRef.current,
      draft: d,
      template: buildFreebuffPrompt(d, skillsRef.current, skillsDirRef.current),
      wait: waitRef.current,
      waitMessage: waitCaptionRef.current,
      skills: skillsRef.current,
      recordingPrompt: RECORD_PROMPT,
      recordingStatus: recordingStatusRef.current,
      overlaySteps: d.steps.map(stepLabelForSkill),
      mission: missionRef.current,
      clipboardMsg: clipboardMsgRef.current,
    };
  }

  function pushTeachUi() {
    bridge?.teachSetState(buildTeachUi());
  }

  async function loadMissionClipboard(reason: string): Promise<boolean> {
    const b = bridge;
    if (!b) return false;
    const token = ++clipboardTokenRef.current;
    const stale = () => token !== clipboardTokenRef.current || teachStageRef.current === 'idle';
    if (!stale() && clipboardMsgRef.current !== CLIPBOARD_LOADING_MSG) {
      setClipboardMsg(CLIPBOARD_LOADING_MSG);
      pushTeachUi();
    }
    const fail = (errText: string): false => {
      if (!stale()) {
        setClipboardMsg(CLIPBOARD_FAILED_MSG);
        pushTeachUi();
        b.log(`teach: clipboard load failed (${reason}): ${clip(errText, 120)}`);
      }
      return false;
    };
    try {
      if (!skillsDirRef.current) {
        const lr = await b.skillsList();
        if (stale()) return false;
        if (lr.ok) {
          if (lr.dir) skillsDirRef.current = lr.dir;
          setSkills(lr.skills);
        }
      }
      if (stale()) return false;
      const template = buildFreebuffPrompt(draftRef.current, skillsRef.current, skillsDirRef.current);
      const res = await b.clipboardWrite(template);
      if (stale()) return false;
      if (res && res.ok) {
        setClipboardMsg(CLIPBOARD_LOADED_MSG);
        b.log(`teach: mission text loaded to clipboard (${reason}, chars=${template.length})`);
        pushTeachUi();
        return true;
      }
      return fail((res && res.error) || 'clipboard write failed');
    } catch (err) {
      return fail(err instanceof Error ? err.message : String(err));
    }
  }

  function setOverlayTeach(state: TeachOverlayState, active: boolean) {
    lastOverlayRef.current = state;
    overlayTeachActiveRef.current = active;
    bridge?.overlayTeachSet(state);
  }

  function makeOverlayState(d: SkillDraft, active: boolean, status: string): TeachOverlayState {
    const labels = d.steps.map(stepLabelForSkill);
    return {
      active,
      prompt: RECORD_PROMPT,
      hint: RECORD_HINT,
      status,
      steps: labels,
      canUndo: labels.length > 0,
      canApprove: labels.length > 0,
    };
  }

  function refreshSkills(): Promise<Skill[]> {
    const b = bridge;
    if (!b) return Promise.resolve(skillsRef.current);
    return b.skillsList().then(
      (r) => {
        if (r.ok) {
          if (r.dir) skillsDirRef.current = r.dir;
          setSkills(r.skills);
          pushTeachUi();
        }
        return skillsRef.current;
      },
      () => skillsRef.current,
    );
  }

  function announceSkillChange(ev: SkillsChangedEvent) {
    const b = bridge;
    if (!b || !ev) return;
    if (ev.dir) skillsDirRef.current = ev.dir;
    const added = Array.isArray(ev.added) ? ev.added : [];
    const updated = Array.isArray(ev.updated) ? ev.updated : [];
    const removed = Array.isArray(ev.removed) ? ev.removed : [];
    setSkills(Array.isArray(ev.skills) ? ev.skills : []);
    let missionFinished = false;
    if (missionRef.current && missionRef.current.status === 'waiting') {
      const expectedId = draftRef.current.id;
      const match = [...added, ...updated].find((s) => s && s.id === expectedId);
      if (match) {
        missionFinished = true;
        setMission({
          status: 'finished',
          skillId: match.id,
          skillName: match.name,
          phrase: match.phrases && match.phrases[0] ? match.phrases[0] : match.name,
          via: 'freebuff',
        });
        b.log(`teach: freebuff mission finished id=${match.id} name=${clip(match.name, 60)}`);
      }
    }
    pushTeachUi();
    b.log(
      `skills: live change added=${added.map((s) => s.id).join(',') || 'none'} updated=${updated.map((s) => s.id).join(',') || 'none'} removed=${removed.join(',') || 'none'}`,
    );
    const msg = skillChangeAnnouncement(added, updated);
    if (!msg) return;
    lastSpokenRef.current = msg;
    b.log(`announce: ${clip(msg, 180)}`);
    b.speak(msg).then(
      (r) => {
        if (!r || !r.ok) b.log(`speak failed: ${r && r.error ? r.error : 'unknown error'}`);
      },
      (err: unknown) => b.log(`speak error: ${err instanceof Error ? err.message : String(err)}`),
    );
    if (!busyRef.current && !pendingTeachRef.current) {
      if (missionFinished && (teachStageRef.current === 'copy' || teachStageRef.current === 'review')) {
        respond(`Freebuff finished. ${msg}`);
      } else if (teachStageRef.current === 'idle') {
        respond(msg);
      }
    }
  }
  skillsChangedRef.current = announceSkillChange;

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

  function refreshMicrophones() {
    if (typeof navigator === 'undefined' || !navigator.mediaDevices?.enumerateDevices) return Promise.resolve();
    return navigator.mediaDevices.enumerateDevices().then(
      (raw) => {
        const list = pickableMicrophones(raw.filter((d) => d.kind === 'audioinput').map((d) => ({ deviceId: d.deviceId, label: d.label })));
        // Names can be blank before permission is granted or during a device change; keep the last good list.
        if (list.length) setMicrophones(list);
      },
      () => {},
    );
  }

  function toggleMicPicker() {
    if (micPickerOpen) {
      setMicPickerOpen(false);
      return;
    }
    void refreshMicrophones();
    setMicPickerOpen(true);
  }

  function selectMicrophone(deviceId: string) {
    const id = deviceId || '';
    const picked = id ? microphones.find((d) => d.deviceId === id) : null;
    const next: SavedMic = { deviceId: id, label: picked ? picked.label : '' };
    micTouchedRef.current = true;
    preferredMicRef.current = next;
    setPreferredMic(next);
    setMicPickerOpen(false);
    if (bridge) {
      void bridge.micSet(next).catch(() => {});
      bridge.log(`voice mic pick: ${id ? clip(next.label || id, 80) : 'automatic'}`);
    }
    // Always restart capture when the user picks a mic, even the same one, so it can recover from an error.
    setVoiceError(null);
    setMicLevel(0);
    startVoiceRef.current?.();
  }

  function retrySpeech() {
    if (!bridge) return;
    setVoiceError(null);
    setMicLevel(0);
    setSpeech({ state: 'starting', error: null });
    bridge.speechStart().then(
      (res) => {
        if (!res.ok) {
          setSpeech({ state: 'error', error: res.error ?? 'Voice could not start.' });
          return;
        }
        bridge?.speechStatus().then(
          (s) => setSpeech(s),
          () => {},
        );
      },
      (err: unknown) => {
        setSpeech({ state: 'error', error: err instanceof Error ? err.message : 'Voice could not start.' });
      },
    );
    startVoiceRef.current?.();
  }

  function cancelRun(keepOverlay = false) {
    runRef.current++;
    busyRef.current = false;
    setBusy(false);
    setCaption('');
    if (bridge && !keepOverlay) {
      bridge.overlayClear();
      bridge.overlayHide();
      bridge.overlayCancelPick();
    }
  }

  function stopWaitPings() {
    waitTokenRef.current++;
    if (waitTimerRef.current !== null) {
      window.clearTimeout(waitTimerRef.current);
      waitTimerRef.current = null;
    }
  }

  function endTeach(message: string, reason = 'ended') {
    stopWaitPings();
    cancelRun(false);
    clearPendingTeach();
    recordingStatusRef.current = '';
    setRecordingStatusState('');
    clipboardTokenRef.current++;
    setMission(null);
    setClipboardMsg('');
    teachClickBusyRef.current = false;
    if (bridge) {
      setOverlayTeach(makeOverlayState(draftRef.current, false, ''), false);
      bridge.overlayClear();
      bridge.teachClose();
    }
    setTeachStage('idle');
    setDraft(emptyDraft());
    setWaitCaption('');
    respond(message);
    pushTeachUi();
    bridge?.log(`teach: ${reason}`);
  }

  function cancelTeach(message = 'Teaching stopped.') {
    endTeach(message, 'cancelled');
  }

  function handleStop() {
    const wasBusy = busyRef.current;
    const hadPending = !!pendingTeachRef.current || !!pendingTeachAnswerRef.current;
    const stage = teachStageRef.current;
    if (stage !== 'idle') {
      cancelTeach('Teaching stopped.');
      return;
    }
    clearPendingTeach();
    cancelRun();
    respond(wasBusy || hadPending ? 'Stopped.' : 'Nothing to stop.');
  }

  /* ---------------- Screen steps ---------------- */

  async function readScreenInputs(
    b: ParachuteBridge,
    words: boolean,
    wantUia: boolean,
  ): Promise<{ res: ReaderResult; uia: UiaResult | null }> {
    const [res, uia] = await Promise.all([
      b.readerRead({ words }).catch(
        (err: unknown) =>
          ({
            ok: false,
            error: err instanceof Error ? err.message : String(err),
          }) as ReaderResult,
      ),
      wantUia && typeof b.readerUia === 'function' ? b.readerUia().catch(() => null) : Promise.resolve(null),
    ]);
    return { res, uia };
  }

  async function runScreen(
    action: ScreenAction,
    query: string,
    dead: () => boolean,
    quick = false,
    opts?: { timeoutMs?: number; holdMs?: number; optional?: boolean },
  ): Promise<ScreenResult> {
    const b = bridge;
    if (!b) return { reply: 'Screen reading needs the Parachute Windows app.' };
    const targetAction =
      action === 'click' ||
      action === 'doubleclick' ||
      action === 'rightclick' ||
      action === 'locate' ||
      action === 'verify' ||
      action === 'circle';
    const verifyLines = action === 'describe' || action === 'text' || action === 'mark';
    const needWords = targetAction || verifyLines;
    setCaption(stepLabel({ kind: 'screen', action, query }));
    let inputs = await readScreenInputs(b, needWords, targetAction);
    if (dead()) return { reply: '' };
    let res = inputs.res;
    let uia = inputs.uia;
    const pickTarget = () =>
      targetAction ? chooseTarget(query, res.lines || [], uia?.ok ? uia.elements || [] : [], action as TargetActionKind) : null;
    let choice = pickTarget();
    if (targetAction && (!choice || !choice.hit)) {
      if (action === 'circle') {
        // Search results can take a moment to load. Poll OCR and accessibility until a match appears.
        const deadline = Date.now() + Math.max(1500, Math.min(20000, opts?.timeoutMs ?? 8000));
        setCaption(`Waiting for ${query} results`);
        await sleep(900);
        while (!dead() && Date.now() < deadline && (!choice || !choice.hit)) {
          inputs = await readScreenInputs(b, true, true);
          if (dead()) return { reply: '' };
          res = inputs.res;
          uia = inputs.uia;
          choice = pickTarget();
          if (choice && choice.hit) break;
          await sleep(550);
        }
      } else {
        // One more try in case the screen was still changing or OCR or accessibility missed a word.
        await sleep(320);
        if (dead()) return { reply: '' };
        inputs = await readScreenInputs(b, true, true);
        if (dead()) return { reply: '' };
        res = inputs.res;
        uia = inputs.uia;
        choice = pickTarget();
      }
    }
    const hit: ReaderHit | null = choice?.hit ?? null;
    let conf = choice?.confidence ?? 0;
    let check: OcrCheck | null = null;
    let verifyRes: ReaderVerifyResult | null = null;
    let screenRead: VerifiedLinesResult | null = null;
    if (verifyLines && res.ok) {
      let selected: ReaderLine[] = [];
      if (action === 'describe') {
        selected = uniqueLineItems(res.lines || [], 8) as ReaderLine[];
      } else if (action === 'text') {
        selected = uniqueLineItems(res.lines || [], 30) as ReaderLine[];
      } else {
        selected = (res.lines || []).slice(0, 20).filter((l) => {
          const label = (l.text || '').trim();
          return !!label && l.w >= 8 && l.h >= 6;
        });
      }
      if (selected.length) setCaption(`${stepLabel({ kind: 'screen', action, query })} · OCR check`);
      screenRead = await verifyReaderLines(b.readerVerify, selected);
      if (dead()) return { reply: '' };
      conf = screenRead.confidence;
    }
    // Accessibility-only matches (for example an exact control or a result link chosen
    // over a different OCR word) use the accessibility check, not OCR on another box.
    if (targetAction && res.ok && hit && choice?.ocrHit && choice.source !== 'uia') {
      setCaption(`${stepLabel({ kind: 'screen', action, query })} · OCR check`);
      const outcome = await checkOcrTarget(b.readerVerify, choice.ocrHit, choice.ocrHit.text, query, Math.max(choice.ocr.confidence, choice.confidence));
      if (dead()) return { reply: '' };
      check = outcome.check;
      verifyRes = outcome.verify;
      conf = check.confidence;
      if (choice.source === 'both' && check.status === 'confirmed') {
        conf = Math.min(1, Math.max(check.confidence, choice.confidence));
      }
    }
    const totalMs = (res.ms ?? 0) + (verifyRes?.ms ?? 0) + (screenRead?.verifyMs ?? 0);
    const uiaUsed = !!choice && (choice.source === 'uia' || choice.source === 'both');
    const uiaOnly = !!choice && choice.source === 'uia';
    const checkStatus = targetAction ? (check?.status ?? (uiaOnly ? 'accessibility' : 'not run')) : verifyLines ? screenRead?.status ?? 'not run' : 'not run';
    const agreement = check?.agreement ?? (uiaOnly ? choice?.confidence ?? 0 : screenRead?.agreement ?? 0);
    const checkNote = targetAction
      ? ` verifyMs=${uiaOnly ? uia?.ms ?? 0 : verifyRes?.ms ?? 0} check=${checkStatus} agreement=${agreement.toFixed(2)}${uiaUsed ? ` uia=1 role=${choice?.role ?? 'control'} source=${choice?.source}` : ''}`
      : verifyLines
        ? ` verifyMs=${screenRead?.verifyMs ?? 0} check=${screenRead?.status ?? 'not run'} agreement=${(screenRead?.agreement ?? 0).toFixed(2)} confirmed=${screenRead?.confirmed ?? 0} unconfirmed=${screenRead?.unconfirmed ?? 0}`
        : '';
    const checkDetail = targetAction
      ? check && check.status !== 'confirmed'
        ? ` ocrCheck=${clip(check.reason, 100)}`
        : ''
      : screenRead && screenRead.unconfirmed > 0
        ? ` ocrCheck=${clip(screenRead.reason, 120)}`
        : '';
    const logReason = targetAction ? (choice?.reason ?? 'n/a') : verifyLines ? (screenRead?.reason ?? 'n/a') : 'n/a';
    const boxNote = action === 'circle' && hit ? ` box=${Math.round(hit.x)},${Math.round(hit.y)},${Math.round(hit.w)},${Math.round(hit.h)}` : '';
    console.log(
      `[screen] ${action}${query ? ` "${query}"` : ''} ${res.ok ? 'ok' : 'fail'} ms=${totalMs} cap=${res.captureMs ?? 0} ocr=${res.ocrMs ?? 0}${checkNote} confidence=${conf.toFixed(2)} threshold=${TARGET_CONFIDENCE} reason=${logReason}${checkDetail}${boxNote}`,
    );
    b.log(
      `screen ${action}${query ? ` "${clip(query, 40)}"` : ''} ok=${res.ok} ms=${totalMs} confidence=${conf.toFixed(2)} threshold=${TARGET_CONFIDENCE}${checkNote} reason=${clip(logReason, 120)}${checkDetail}${boxNote}`,
    );
    if (!res.ok && !hit) return { reply: `I could not read the screen: ${res.error ?? 'the screen reader failed'}.` };
    if (targetAction && hit && check && check.status !== 'confirmed') {
      const reason = `${action} "${clip(query, 40)}" OCR check failed: ${check.reason}`;
      console.log('[confidence] ' + reason);
      return { reply: TASK_FAILED_REPLY, failed: true, confidence: check.confidence, reason };
    }
    const secs = secsOf(totalMs);
    const scale = scaleRef.current || 1;
    const toDip = (v: number) => v / scale;

    if (action === 'describe') {
      const checkInfo = screenRead
        ? {
            status: screenRead.status,
            total: screenRead.total,
            confirmed: screenRead.confirmed,
            unconfirmed: screenRead.unconfirmed,
            confidence: screenRead.confidence,
            agreement: screenRead.agreement,
            reason: screenRead.reason,
          }
        : undefined;
      const text = describeReader(screenRead ? { ...res, lines: screenRead.lines } : res, secs, checkInfo);
      console.log('[screen] reply:', text.replace(/\n/g, ' | '));
      return { reply: text, confidence: screenRead?.total ? screenRead.confidence : undefined };
    }

    if (action === 'text') {
      const sr = screenRead;
      const allUnique = uniqueLineItems(res.lines || []);
      let text: string;
      if (!allUnique.length) {
        text = `I did not find readable text on your screen. (Read in ${secs} s.)`;
      } else if (!sr || sr.confirmed === 0) {
        const why = sr?.reason ? ` ${clip(sr.reason, 140)}` : '';
        text = `I could not confirm the text on your screen with the second OCR pass.${why} (Checked in ${secs} s.)`;
      } else {
        const shown = sr.lines.map((l) => `• ${clip(l.text.trim(), 100)}`);
        const unconfNote =
          sr.unconfirmed > 0
            ? `\n${sr.unconfirmed} more line${sr.unconfirmed === 1 ? '' : 's'} could not be confirmed by the second OCR pass and ${sr.unconfirmed === 1 ? 'is' : 'are'} not shown.`
            : '';
        const moreNote = allUnique.length > 30 ? '\n…' : '';
        text = `Text on your screen (${shown.length} line${shown.length === 1 ? '' : 's'} shown, OCR double-checked, confidence ${sr.confidence.toFixed(2)}, read in ${secs} s):\n${shown.join('\n')}${unconfNote}${moreNote}`;
      }
      console.log('[screen] reply:', text.replace(/\n/g, ' | '));
      return { reply: text, confidence: sr?.total ? sr.confidence : undefined };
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
      const sr = screenRead;
      const lines = sr ? sr.lines : [];
      for (const l of lines) {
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
        if (sr && sr.total > 0 && sr.confirmed === 0) {
          const text = `I could not confirm anything to mark: the second OCR pass did not confirm the screen text. (Checked in ${secs} s.)`;
          console.log('[screen] reply:', text);
          return { reply: text, confidence: 0 };
        }
        return { reply: `I did not find clear text or windows to mark. (Read in ${secs} s.)` };
      }
      setCaption('Marking text and windows on your screen');
      b.overlayDraw(items);
      await sleep(3500);
      if (dead()) return { reply: '' };
      b.overlayClear();
      b.overlayHide();
      const lineNote =
        sr && sr.total > 0
          ? sr.confirmed > 0
            ? `, OCR double-checked, confidence ${sr.confidence.toFixed(2)}`
            : ', OCR check did not confirm the screen text'
          : '';
      const unconfNote =
        sr && sr.unconfirmed > 0
          ? ` ${sr.unconfirmed} text line${sr.unconfirmed === 1 ? '' : 's'} could not be confirmed and ${sr.unconfirmed === 1 ? 'was' : 'were'} not marked.`
          : '';
      const text = `Marked ${boxes} areas on your screen: ${wins.length} window${wins.length === 1 ? '' : 's'} and ${lines.length} text line${lines.length === 1 ? '' : 's'} found${lineNote}.${unconfNote} (Read in ${secs} s.)`;
      console.log('[screen] reply:', text);
      return { reply: text, confidence: sr?.total ? sr.confidence : undefined };
    }

    if (action === 'verify') {
      if (!hit) {
        const reason = `verify "${clip(query, 40)}" failed: ${choice?.reason ?? 'not found'} (confidence ${conf.toFixed(2)} < ${TARGET_CONFIDENCE})`;
        console.log('[confidence] ' + reason);
        return { reply: TASK_FAILED_REPLY, failed: true, confidence: conf, reason };
      }
      const viaNote = uiaOnly
        ? `accessibility ${choice?.role ?? 'control'} match, confidence ${conf.toFixed(2)}`
        : `read in ${secs} s, confidence ${conf.toFixed(2)}, OCR double-checked${choice?.source === 'both' ? ', accessibility matched' : ''}`;
      const text = `Verified "${clip(hit.text, 40)}" on screen (${viaNote}).`;
      console.log('[screen] reply:', text);
      return { reply: text, confidence: conf };
    }

    if (!hit) {
      if (action === 'circle') {
        const text = `I could not find "${clip(query, 40)}" on screen to circle.`;
        console.log('[screen] reply:', text);
        return { reply: text, confidence: conf };
      }
      if (opts?.optional) {
        return { reply: '', missing: true, confidence: conf, reason: choice?.reason ?? 'not found' };
      }
      const reason = `${action} "${clip(query, 40)}" failed: ${choice?.reason ?? 'not found'} (confidence ${conf.toFixed(2)} < ${TARGET_CONFIDENCE})`;
      console.log('[confidence] ' + reason);
      return { reply: TASK_FAILED_REPLY, failed: true, confidence: conf, reason };
    }

    const cx = Math.round(hit.x + hit.w / 2);
    const cy = Math.round(hit.y + hit.h / 2);
    const ox = toDip(hit.x);
    const oy = toDip(hit.y);
    const ow = toDip(hit.w);
    const oh = toDip(hit.h);
    const shown = clip(hit.text, 40);

    if (action === 'circle') {
      lastTargetRef.current = { kind: 'hit', text: hit.text };
      const wideShown = clip(hit.text, 70);
      setCaption(`Circling "${wideShown}"`);
      b.overlayDraw([
        { id: uid('sc'), shape: 'circle', x: ox, y: oy, w: ow, h: oh, tone: 'accent' },
        { id: uid('scl'), shape: 'label', x: ox + ow / 2, y: oy - 2, text: wideShown, tone: 'accent' },
      ]);
      const viaText =
        choice?.source === 'both'
          ? 'OCR and accessibility agree'
          : choice?.source === 'uia'
            ? `accessibility ${choice.role ?? 'control'} match`
            : 'OCR checked';
      const text = `Circled "${wideShown}" in the search results (${viaText}).`;
      console.log(`[confidence] circle "${wideShown}" ok confidence=${conf.toFixed(2)} source=${choice?.source ?? 'ocr'} candidates=${choice?.candidates ?? 1}`);
      console.log('[screen] reply:', text);
      const hold = Math.max(500, Math.min(15000, opts?.holdMs ?? 5000));
      await sleep(hold);
      if (dead()) {
        b.overlayClear();
        b.overlayHide();
        return { reply: '' };
      }
      b.overlayClear();
      b.overlayHide();
      return { reply: text, confidence: conf };
    }

    if (action === 'locate') {
      lastTargetRef.current = { kind: 'hit', text: hit.text };
      const wideShown = clip(hit.text, 60);
      b.overlayDraw([
        { id: uid('sf'), shape: 'circle', x: ox, y: oy, w: ow, h: oh, tone: 'accent' },
        { id: uid('sfl'), shape: 'label', x: ox + ow / 2, y: oy - 2, text: shown, tone: 'accent' },
      ]);
      const viaNote = uiaOnly
        ? `accessibility ${choice?.role ?? 'control'} match, confidence ${conf.toFixed(2)}`
        : `read in ${secs} s, OCR double-checked${choice?.source === 'both' ? ', accessibility matched' : ''}, confidence ${conf.toFixed(2)}`;
      const text = `Found "${wideShown}" at about ${cx}, ${cy} (${viaNote}). Say "click it", "double click it" or "right click it".`;
      console.log('[screen] reply:', text);
      if (!quick) {
        await sleep(2200);
        if (dead()) return { reply: '' };
      } else {
        await sleep(200);
        if (dead()) return { reply: '' };
      }
      b.overlayClear();
      b.overlayHide();
      return { reply: text, confidence: conf };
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
    const viaNote = uiaOnly
      ? `accessibility ${choice?.role ?? 'control'} match, confidence ${conf.toFixed(2)}`
      : `read in ${secs} s, OCR double-checked${choice?.source === 'both' ? ', accessibility matched' : ''}, confidence ${conf.toFixed(2)}`;
    const text = `${verb} "${shown}" at ${cx}, ${cy} (${viaNote}).`;
    console.log(
      `[confidence] ${action} "${shown}" ok confidence=${conf.toFixed(2)} source=${choice?.source ?? 'ocr'} role=${choice?.role ?? 'text'} candidates=${choice?.candidates ?? 1}`,
    );
    console.log('[screen] reply:', text);
    return { reply: text, confidence: conf };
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
        return { reply: r.reply, failed: r.failed, confidence: r.confidence, reason: r.reason };
      }
      case 'screen': {
        const r = await runScreen(step.action, step.query ?? '', dead, step.quick === true, {
          timeoutMs: step.timeoutMs,
          holdMs: step.holdMs,
        });
        return { reply: r.reply, failed: r.failed, confidence: r.confidence, reason: r.reason };
      }
      case 'smartClick': {
        if (!bridge) return { reply: 'This needs the Parachute Windows app.' };
        const action: ScreenAction = step.double ? 'doubleclick' : step.button === 'right' ? 'rightclick' : 'click';
        const r = await runScreen(action, step.query, dead, false, { optional: true });
        if (dead()) return {};
        if (r.missing) {
          if (step.fallbackLaunch) {
            setCaption(`Opening ${step.fallbackLabel || step.fallbackLaunch}`);
            const launched = await bridge.input({ op: 'launch', target: step.fallbackLaunch });
            if (dead()) return {};
            if (launched.ok) {
              bridge.log(`smart click "${clip(step.query, 40)}" was not on screen; opened ${clip(step.fallbackLabel || step.fallbackLaunch, 60)}`);
              return { reply: `Opened ${step.fallbackLabel || step.fallbackLaunch}.`, stop: true, confidence: 0.9 };
            }
            return {
              reply: TASK_FAILED_REPLY,
              failed: true,
              confidence: 0.4,
              reason: `"${clip(step.query, 40)}" was not found on screen and opening ${clip(step.fallbackLaunch, 40)} failed: ${clip(launched.error ?? 'launch failed', 80)}`,
            };
          }
          return {
            reply: TASK_FAILED_REPLY,
            failed: true,
            confidence: r.confidence ?? 0.4,
            reason: `screen label "${clip(step.query, 40)}" was not found with OCR or accessibility (confidence ${(r.confidence ?? 0).toFixed(2)} < ${TARGET_CONFIDENCE})`,
          };
        }
        if (r.failed) return { reply: r.reply, failed: true, confidence: r.confidence, reason: r.reason };
        return { reply: r.reply, stop: true, confidence: r.confidence };
      }
      case 'native': {
        if (!bridge) return { reply: 'This needs the Parachute Windows app.' };
        const res = await bridge.input(step.cmd);
        if (dead()) return {};
        if (!res.ok) {
          bridge.log(`native failed op=${String(step.cmd.op ?? '')} target=${clip(String(step.cmd.target ?? ''), 60)} error=${clip(String(res.error ?? 'the action failed'), 120)}`);
          return { reply: `Windows said: ${res.error ?? 'the action failed'}.`, stop: true };
        }
        if (step.cmd.op === 'launch') {
          bridge.log(
            `launch target=${clip(String(step.cmd.target ?? ''), 80)} waited=${res.waited === true} title=${clip(String(res.title ?? ''), 60)}`,
          );
        }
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
    clearPendingTeach();
    const decision = planCommand(text, { skills: skillsRef.current });
    const plan = decision.plan;
    if (!plan || plan.confidence < COMMAND_CONFIDENCE) {
      const fail: PendingTeach = { trigger: text, confidence: decision.confidence, reason: decision.reason };
      setPendingTeach(fail);
      busyRef.current = false;
      setBusy(false);
      setCaption('');
      console.log(
        `[confidence] task blocked before start: phrase="${clip(text, 48)}" confidence=${decision.confidence.toFixed(2)} threshold=${COMMAND_CONFIDENCE} reason=${decision.reason}`,
      );
      bridge?.log(`task blocked before start: confidence ${decision.confidence.toFixed(2)} < ${COMMAND_CONFIDENCE} (${decision.reason})`);
      respond(TASK_FAILED_REPLY);
      return TASK_FAILED_REPLY;
    }
    const token = ++runRef.current;
    busyRef.current = true;
    setBusy(true);
    setReply('');
    setCaption(stepLabel(plan.steps[0]));
    const dead = () => runRef.current !== token;
    let last = '';
    let failed: PendingTeach | null = null;
    try {
      console.log(
        `[plan] start source=${plan.skillId ? `skill:${plan.skillId}` : 'built-in'} confidence=${plan.confidence.toFixed(2)} steps=${plan.steps.length} phrase="${clip(text, 48)}"`,
      );
      bridge?.log(
        `plan start source=${plan.skillId ? `skill:${plan.skillId}` : 'built-in'} confidence=${plan.confidence.toFixed(2)} steps=${plan.steps.length} phrase="${clip(text, 48)}"`,
      );
      for (const step of plan.steps) {
        if (dead()) return '';
        setCaption(stepLabel(step));
        const res = await execStep(step, dead);
        if (dead()) return '';
        if (res.reply) last = res.reply;
        if (res.failed) {
          failed = {
            trigger: text,
            confidence: res.confidence ?? plan.confidence,
            reason: res.reason ?? 'step confidence below threshold',
          };
          break;
        }
        if (res.stop) break;
      }
    } catch (err) {
      if (!dead()) {
        last = `Something went wrong: ${err instanceof Error ? err.message : String(err)}`;
        bridge?.log(`plan error: ${clip(err instanceof Error ? err.message : String(err), 160)}`);
      }
    }
    if (dead()) return '';
    busyRef.current = false;
    setBusy(false);
    setCaption('');
    if (failed) {
      setPendingTeach(failed);
      console.log(
        `[confidence] task stopped mid-run: confidence=${failed.confidence.toFixed(2)} threshold=${TARGET_CONFIDENCE} reason=${failed.reason}`,
      );
      bridge?.log(`task stopped mid-run: confidence ${failed.confidence.toFixed(2)} (${failed.reason})`);
      respond(TASK_FAILED_REPLY);
      return TASK_FAILED_REPLY;
    }
    const final = last || 'Done.';
    respond(final);
    bridge?.log(`task done: phrase="${clip(text, 48)}" reply="${clip(final.replace(/\n/g, ' '), 100)}"`);
    return final;
  }
  runPlanRef.current = runPlan;

  /* ---------------- Teach flow ---------------- */

  function openFreebuffLink(context: 'teach' | 'again'): Promise<boolean> {
    const b = bridge;
    if (!b) return Promise.resolve(false);
    return b.freebuffOpen().then(
      (res) => {
        lastOpenedUrlRef.current = res.url || FREEBUFF_REF_URL;
        if (res.ok) {
          b.log(`freebuff link opened context=${context} opened=${res.opened === true}`);
          if (context === 'again') {
            if (teachStageRef.current === 'copy' || teachStageRef.current === 'review') respond(COPY_INSTRUCTION);
            else if (teachStageRef.current === 'waiting') respond('Opened Freebuff again in your browser.');
          }
          return true;
        }
        const msg = res.error || 'I could not open the browser.';
        b.log(`freebuff link failed: ${msg}`);
        if (context === 'again' || teachStageRef.current === 'copy' || teachStageRef.current === 'review') {
          respond(`I could not open the browser: ${msg}`);
        } else {
          setWaitCaption('Could not open the browser. Choose "Open link again".');
        }
        return false;
      },
      (err: unknown) => {
        const msg = err instanceof Error ? err.message : String(err);
        b.log(`freebuff link error: ${msg}`);
        setWaitCaption('Could not open the browser. Choose "Open link again".');
        return false;
      },
    );
  }

  function enterCopyStage(how: 'auto' | 'manual', evidence?: string | null) {
    if (teachStageRef.current !== 'waiting') return;
    stopWaitPings();
    setWaitCaption('');
    setTeachStage('copy');
    setCaption('');
    respond(COPY_INSTRUCTION);
    setMission({ status: 'waiting', skillId: draftRef.current.id });
    setClipboardMsg(CLIPBOARD_LOADING_MSG);
    pushTeachUi();
    // Do not take focus from the Freebuff browser; the user can paste at once.
    void bridge?.teachShow({ focus: false });
    bridge?.log(`teach: copy stage (${how}, evidence=${evidence || 'none'})`);
    bridge?.log(`teach: freebuff mission waiting id=${draftRef.current.id}`);
    void loadMissionClipboard('copy-stage');
  }

  function continueFromWait(how: 'voice' | 'button') {
    if (teachStageRef.current !== 'waiting') return;
    enterCopyStage('manual', `manual-${how}`);
  }

  function startWaitPings(draftId: string) {
    stopWaitPings();
    const token = waitTokenRef.current;
    const b = bridge;
    if (!b) return;
    const started = Date.now();
    let checks = 0;
    let errors = 0;

    const tick = async () => {
      if (token !== waitTokenRef.current || teachStageRef.current !== 'waiting' || draftRef.current.id !== draftId) return;
      checks++;
      let r: Awaited<ReturnType<typeof b.freebuffProbe>> | null = null;
      try {
        r = await b.freebuffProbe();
      } catch (err) {
        console.log('[teach] probe error:', err instanceof Error ? err.message : String(err));
        b.log(`wait probe error: ${clip(err instanceof Error ? err.message : String(err), 120)}`);
        r = null;
      }
      if (token !== waitTokenRef.current || teachStageRef.current !== 'waiting' || draftRef.current.id !== draftId) return;
      if (r && r.found) {
        const info: WaitInfo = {
          elapsedMs: Date.now() - started,
          checks,
          evidence: r.evidence,
          downloading: false,
          error: null,
          nextCheckMs: 0,
        };
        waitRef.current = info;
        setWaitInfo(info);
        console.log(`[teach] freebuff found evidence=${r.evidence} checks=${checks} elapsed=${info.elapsedMs}ms`);
        enterCopyStage('auto', r.evidence);
        return;
      }
      let msg: string;
      if (!r) {
        errors++;
        msg = `Waiting for Freebuff… check ${checks} failed, retrying.`;
      } else if (r.downloading) {
        errors = 0;
        msg = 'Downloading Freebuff… I will continue when it finishes.';
      } else if (r.error) {
        errors = 0;
        msg = `Waiting for Freebuff… retrying check ${checks}.`;
      } else {
        errors = 0;
        msg = `Waiting for Freebuff… check ${checks}. Install and sign up, or choose "I have Freebuff".`;
      }
      const delay = r ? 1000 : Math.min(5000, 900 + errors * 600);
      const info: WaitInfo = {
        elapsedMs: Date.now() - started,
        checks,
        evidence: null,
        downloading: !!(r && r.downloading),
        error: (r && r.error) || (!r ? 'probe failed' : null),
        nextCheckMs: delay,
      };
      waitRef.current = info;
      setWaitInfo(info);
      setWaitCaption(msg);
      if (checks === 1 || checks % 10 === 0) {
        console.log(`[teach] wait ping #${checks} found=false next=${delay}ms`);
        b.log(
          `wait ping #${checks} found=false next=${delay}ms downloading=${!!(r && r.downloading)} errors=${errors}${r && r.error ? ` probeError=${clip(r.error, 120)}` : ''}`,
        );
      }
      waitTimerRef.current = window.setTimeout(() => {
        void tick();
      }, delay);
    };
    waitTimerRef.current = window.setTimeout(() => {
      void tick();
    }, 300);
  }

  async function startTeach(trigger = '', source = 'manual') {
    const b = bridge;
    if (!b) {
      respond('Teaching needs the Parachute Windows app.');
      return;
    }
    stopWaitPings();
    if (busyRef.current) cancelRun(false);
    recordingStatusRef.current = '';
    setRecordingStatusState('');
    if (overlayTeachActiveRef.current) {
      setOverlayTeach(makeOverlayState(draftRef.current, false, ''), false);
    }
    const d = makeDraft(trigger, skillsRef.current);
    setDraft(d);
    clearPendingTeach();
    setWaitCaption('Opening Freebuff in your browser…');
    waitRef.current = { elapsedMs: 0, checks: 0, evidence: null, downloading: false, error: null, nextCheckMs: 0 };
    setWaitInfo(waitRef.current);
    setMission(null);
    setClipboardMsg('');
    setTeachStage('waiting');
    setReply('');
    respond('Opening Freebuff in your browser. Download it and sign up, then I will show the next step. Say "stop" to cancel.');
    pushTeachUi();
    b.log(`teach: start source=${source} trigger=${trigger ? 'yes' : 'no'}`);
    const opened = await openFreebuffLink('teach');
    if (teachStageRef.current !== 'waiting' || draftRef.current.id !== d.id) return;
    if (opened) {
      setWaitCaption('Opened Freebuff in your browser. Install and sign up, or choose "I have Freebuff".');
    } else if (!waitCaptionRef.current) {
      setWaitCaption('Could not open the browser. Choose "Open link again".');
    }
    startWaitPings(d.id);
  }
  startTeachRef.current = startTeach;

  function reopenFreebuff() {
    const stage = teachStageRef.current;
    if (stage === 'copy' || stage === 'review') void loadMissionClipboard('open-link-again');
    if (stage === 'waiting') {
      void openFreebuffLink('again');
      return;
    }
    void openFreebuffLink('again');
  }

  function startRecording() {
    const b = bridge;
    if (!b) return;
    const stage = teachStageRef.current;
    if (stage !== 'copy' && stage !== 'review') return;
    stopWaitPings();
    const d = draftRef.current;
    recordingStatusRef.current = '';
    setRecordingStatusState('');
    teachClickBusyRef.current = false;
    setTeachStage('recording');
    setCaption('Recording workflow…');
    b.teachHide();
    const overlay = makeOverlayState(d, true, 'Ready for the first step. Click an area on screen, or speak a step.');
    setOverlayTeach(overlay, true);
    respond(`${RECORD_PROMPT} ${RECORD_HINT}`);
    pushTeachUi();
    b.log(`teach: recording started existingSteps=${d.steps.length}`);
  }

  function addRecordedStep(step: SkillStep) {
    const d = draftRef.current;
    const nextDraft: SkillDraft = { ...d, steps: [...d.steps, step], saved: false };
    setDraft(nextDraft);
    const label = stepLabelForSkill(step);
    const status = `Recorded: ${label}. Proceed with the next step, or tap "Approve this workflow".`;
    recordingStatusRef.current = status;
    setRecordingStatusState(status);
    setCaption(`Recording workflow… ${nextDraft.steps.length} step${nextDraft.steps.length === 1 ? '' : 's'}`);
    setOverlayTeach(makeOverlayState(nextDraft, true, status), true);
    respond(status);
    pushTeachUi();
    console.log(`[teach] step recorded: op=${step.op} total=${nextDraft.steps.length}`);
    bridge?.log(`teach: step recorded op=${step.op} total=${nextDraft.steps.length}`);
  }

  function handleOverlayClick(x: number, y: number) {
    if (teachStageRef.current !== 'recording' || teachClickBusyRef.current) return;
    const b = bridge;
    if (!b) return;
    teachClickBusyRef.current = true;
    void (async () => {
      let step: SkillStep = { op: 'clickPoint', x, y, button: 'left' };
      try {
        const [res, uia] = await Promise.all([
          b.readerRead({ words: true }),
          typeof b.readerUia === 'function' ? b.readerUia().catch(() => null) : Promise.resolve(null),
        ]);
        if (teachStageRef.current !== 'recording') return;
        if (res.ok) {
          const w = wordAtPoint(res.lines || [], x, y, 26);
          if (w && w.text.trim()) {
            let labelOk = false;
            let labelWhy = '';
            try {
              const outcome = await checkOcrTarget(b.readerVerify, w, w.text, w.text, 1);
              if (teachStageRef.current !== 'recording') return;
              labelOk = outcome.check.status === 'confirmed';
              if (!labelOk) labelWhy = outcome.check.reason;
            } catch (err) {
              labelWhy = err instanceof Error ? err.message : String(err);
            }
            if (labelOk) {
              step = { op: 'clickText', text: w.text.trim(), button: 'left' };
              console.log(`[teach] click ${x},${y} labelled "${w.text}" (OCR check confirmed)`);
            } else {
              console.log(`[teach] click ${x},${y} OCR check did not confirm label (${clip(labelWhy || 'unknown', 100)}); saved as clickPoint`);
            }
          } else {
            console.log(`[teach] click ${x},${y} has no OCR label; saved as clickPoint`);
          }
        } else {
          console.log(`[teach] click ${x},${y} OCR failed: ${res.error || 'unknown'}; saved as clickPoint`);
        }
        if (step.op === 'clickPoint' && uia && uia.ok && uia.elements && uia.elements.length) {
          const scale = scaleRef.current || 1;
          const el = uiaElementAtPoint(uia.elements, Math.round(x * scale), Math.round(y * scale));
          if (el && el.name && el.name.trim()) {
            step = { op: 'clickText', text: el.name.trim().slice(0, 120), button: 'left' };
            console.log(`[teach] click ${x},${y} labelled "${el.name.trim()}" (accessibility ${el.role})`);
          }
        }
      } catch (err) {
        console.log('[teach] click OCR error:', err instanceof Error ? err.message : String(err));
      } finally {
        teachClickBusyRef.current = false;
      }
      if (teachStageRef.current !== 'recording') return;
      addRecordedStep(step);
    })();
  }

  function handleOverlayProceed() {
    if (teachStageRef.current !== 'recording') return;
    const status = 'Ready for the next step. Click an area on screen, or speak a step.';
    recordingStatusRef.current = status;
    setRecordingStatusState(status);
    setOverlayTeach(makeOverlayState(draftRef.current, true, status), true);
    respond('Proceed. Please speak or click on the next area, or say "approve this workflow".');
    pushTeachUi();
  }

  function undoLastStep() {
    if (teachStageRef.current !== 'recording') return;
    const d = draftRef.current;
    if (!d.steps.length) {
      const msg = 'There is nothing to undo yet.';
      respond(msg);
      return;
    }
    const removed = d.steps[d.steps.length - 1];
    const nextDraft: SkillDraft = { ...d, steps: d.steps.slice(0, -1), saved: false };
    setDraft(nextDraft);
    const status = `Removed: ${stepLabelForSkill(removed)}. ${nextDraft.steps.length} step${nextDraft.steps.length === 1 ? '' : 's'} recorded.`;
    recordingStatusRef.current = status;
    setRecordingStatusState(status);
    setOverlayTeach(makeOverlayState(nextDraft, true, status), true);
    setCaption(`Recording workflow… ${nextDraft.steps.length} step${nextDraft.steps.length === 1 ? '' : 's'}`);
    respond(status);
    pushTeachUi();
    bridge?.log(`teach: undo last step (${nextDraft.steps.length} left)`);
  }

  async function approveWorkflow() {
    const b = bridge;
    if (!b || teachStageRef.current !== 'recording') return;
    const d = draftRef.current;
    if (!d.steps.length) {
      const msg = 'Record at least one step before approving this workflow.';
      recordingStatusRef.current = msg;
      setRecordingStatusState(msg);
      setOverlayTeach(makeOverlayState(d, true, msg), true);
      respond(msg);
      return;
    }
    setOverlayTeach(makeOverlayState(d, false, ''), false);
    b.overlayClear();
    const skill = draftToSkill({ ...d, saved: true });
    let saved: Skill = skill;
    try {
      const res = await b.saveSkill(skill);
      if (res.ok && res.skill) saved = res.skill;
      else {
        const msg = res.error || 'Could not save the skill.';
        b.log(`teach: save approved skill failed: ${msg}`);
        const errStatus = `Could not save the workflow: ${msg}`;
        recordingStatusRef.current = errStatus;
        setRecordingStatusState(errStatus);
        setOverlayTeach(makeOverlayState(d, true, errStatus), true);
        respond(errStatus);
        return;
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      b.log(`teach: save approved skill error: ${msg}`);
      respond(`Could not save the workflow: ${msg}`);
      return;
    }
    let list = skillsRef.current;
    try {
      const lr = await b.skillsList();
      if (lr.ok) list = lr.skills;
    } catch {
      /* use local list */
    }
    if (!list.some((s) => s.id === saved.id)) list = [saved, ...list];
    setSkills(list);
    const nextDraft: SkillDraft = { ...d, saved: true, name: saved.name, phrases: saved.phrases };
    setDraft(nextDraft);
    recordingStatusRef.current = '';
    setRecordingStatusState('');
    setCaption('');
    setTeachStage('review');
    setMission({ status: 'waiting', skillId: saved.id });
    setClipboardMsg(CLIPBOARD_LOADING_MSG);
    respond(`Workflow approved and saved as skill "${saved.name}". Loading the updated mission text to your clipboard…`);
    pushTeachUi();
    b.log(`teach: freebuff mission waiting id=${saved.id}`);
    await b.teachShow();
    b.log(`teach: workflow approved id=${saved.id} steps=${saved.steps.length}`);
    const loaded = await loadMissionClipboard('workflow-approved');
    const stageNow = teachStageRef.current as TeachStage;
    if (stageNow === 'review') {
      respond(
        loaded
          ? `Workflow approved and saved as skill "${saved.name}". The updated mission text is on your clipboard. Paste it into Freebuff so Freebuff can write the updated skill file.`
          : `Workflow approved and saved as skill "${saved.name}". ${CLIPBOARD_FAILED_MSG}`,
      );
    }
  }

  function handleRecordingSpeech(text: string) {
    if (isApproveWorkflowPhrase(text)) {
      void approveWorkflow();
      return;
    }
    if (isUndoPhrase(text)) {
      undoLastStep();
      return;
    }
    if (isProceedPhrase(text)) {
      handleOverlayProceed();
      return;
    }
    if (isStopWorkflowPhrase(text)) {
      cancelTeach('Teaching stopped.');
      return;
    }
    const recorded = planToSkillSteps(text);
    if (!recorded.steps.length) {
      const msg = recorded.error || 'I could not record that step.';
      recordingStatusRef.current = msg;
      setRecordingStatusState(msg);
      setOverlayTeach(makeOverlayState(draftRef.current, true, msg), true);
      respond(msg);
      console.log(`[teach] speech not recorded: ${msg}`);
      return;
    }
    for (const step of recorded.steps) addRecordedStep(step);
  }

  function saveDraftDetails(nameRaw: string, phrasesRaw: string[]) {
    const d = draftRef.current;
    const name = nameRaw.trim().slice(0, 80) || d.name || 'Taught task';
    const phrases = Array.from(new Set(phrasesRaw.map((p) => p.trim().slice(0, 120)).filter(Boolean))).slice(0, 12);
    if (!phrases.length) {
      respond('A skill needs at least one voice phrase.');
      return;
    }
    const updated: SkillDraft = { ...d, name, phrases, trigger: d.trigger || phrases[0] };
    setDraft(updated);
    bridge?.log(`teach: details updated saved=${updated.saved} phrases=${phrases.length}`);
    if (updated.saved) {
      const skill = draftToSkill(updated);
      void bridge?.saveSkill(skill).then(
        (res) => {
          if (res.ok && res.skill) {
            const list = skillsRef.current.map((s) => (s.id === res.skill!.id ? res.skill! : s));
            if (!list.some((s) => s.id === res.skill!.id)) list.unshift(res.skill);
            setSkills(list);
            if (teachStageRef.current === 'copy' || teachStageRef.current === 'review') {
              void loadMissionClipboard('details-saved');
            }
            pushTeachUi();
            respond(`Saved skill details for "${res.skill.name}". Say "${res.skill.phrases[0]}" to run it.`);
          } else {
            respond(`Could not save skill details: ${res.error || 'unknown error'}`);
          }
        },
        (err: unknown) => respond(`Could not save skill details: ${err instanceof Error ? err.message : String(err)}`),
      );
    } else {
      pushTeachUi();
      respond(`Updated the draft details for "${name}". Record steps and approve the workflow to save it.`);
    }
  }

  function finishMissionFromManualImport(skill: Skill) {
    const m = missionRef.current;
    if (!skill || !m || m.status !== 'waiting' || skill.id !== draftRef.current.id) return;
    setMission({
      status: 'finished',
      skillId: skill.id,
      skillName: skill.name,
      phrase: skill.phrases && skill.phrases[0] ? skill.phrases[0] : skill.name,
      via: 'manual',
    });
    bridge?.log(`teach: mission finished via manual import id=${skill.id}`);
    pushTeachUi();
  }

  function installSkillFromEvent(skill: Skill) {
    const b = bridge;
    if (!b) return;
    finishMissionFromManualImport(skill);
    void refreshSkills().then((list) => {
      let finalList = list;
      if (!finalList.some((s) => s.id === skill.id)) finalList = [skill, ...finalList];
      if (finalList !== list) setSkills(finalList);
      pushTeachUi();
      respond(`Installed skill "${skill.name}". Say "${skill.phrases[0]}" to run it.`);
      b.log(`skill installed from teach window: ${skill.id} steps=${skill.steps.length}`);
    });
  }

  async function importSkillByVoice() {
    const b = bridge;
    if (!b) return;
    try {
      const r = await b.importSkillDialog();
      if (r.cancelled) {
        respond('Skill import cancelled.');
        return;
      }
      if (!r.ok || !r.text) {
        respond(r.error || 'Could not read that skill file.');
        return;
      }
      const parsed = parseSkillJson(r.text);
      if (!parsed.ok) {
        respond(`Could not install the skill: ${parsed.error}`);
        b.log(`skill import parse failed: ${parsed.error}`);
        return;
      }
      const saved = await b.saveSkill(parsed.skill);
      if (!saved.ok || !saved.skill) {
        respond(`Could not save the skill: ${saved.error || 'unknown error'}`);
        return;
      }
      finishMissionFromManualImport(saved.skill);
      await refreshSkills();
      pushTeachUi();
      respond(`Installed skill "${saved.skill.name}". Say "${saved.skill.phrases[0]}" to run it.`);
    } catch (err) {
      respond(`Could not import the skill: ${err instanceof Error ? err.message : String(err)}`);
    }
  }

  function handleTeachAction(ev: TeachAction | { type: string; [key: string]: unknown }) {
    switch (ev.type) {
      case 'start-recording':
        startRecording();
        break;
      case 'open-link':
        reopenFreebuff();
        break;
      case 'copy-template':
        void loadMissionClipboard('manual-copy').then((ok) => {
          if (ok) {
            respond(COPY_INSTRUCTION);
            bridge?.log('teach: template copied');
          }
        });
        break;
      case 'save-details': {
        const e = ev as Extract<TeachAction, { type: 'save-details' }>;
        saveDraftDetails(String(e.name || ''), Array.isArray(e.phrases) ? e.phrases : []);
        break;
      }
      case 'install-skill': {
        const e = ev as Extract<TeachAction, { type: 'install-skill' }>;
        if (e.skill) installSkillFromEvent(e.skill);
        break;
      }
      case 'skill-error':
        bridge?.log(`teach window skill error: ${String((ev as { error?: string }).error || 'unknown')}`);
        break;
      case 'finish':
      case 'close': {
        const d = draftRef.current;
        if (d.saved) {
          endTeach(`Teach mode closed. Say "${d.phrases[0] || d.name}" to run "${d.name}".`, 'closed after save');
        } else {
          endTeach('Teach mode closed.', 'closed before save');
        }
        break;
      }
      case 'window-closed': {
        const d = draftRef.current;
        if (teachStageRef.current === 'copy' || teachStageRef.current === 'review') {
          endTeach(
            d.saved ? `Teach window closed. Skill "${d.name}" is saved.` : 'Teach window closed.',
            'window closed',
          );
        } else if (teachStageRef.current === 'idle') {
          bridge?.teachClose();
        }
        break;
      }
      default:
        break;
    }
  }
  teachEventRef.current = handleTeachAction;

  function handleOverlayAction(ev: OverlayTeachAction) {
    if (!ev || typeof ev !== 'object') return;
    switch (ev.type) {
      case 'click':
        handleOverlayClick(Number((ev as { x?: number }).x || 0), Number((ev as { y?: number }).y || 0));
        break;
      case 'proceed':
        handleOverlayProceed();
        break;
      case 'undo':
        undoLastStep();
        break;
      case 'approve':
        void approveWorkflow();
        break;
      case 'stop':
        cancelTeach('Teaching stopped.');
        break;
      default:
        break;
    }
  }
  overlayActionRef.current = handleOverlayAction;

  function acceptPendingTeach() {
    const p = pendingTeachRef.current;
    if (!p) return;
    clearPendingTeach();
    void startTeach(p.trigger, 'confidence failure');
  }

  function declinePendingTeach() {
    if (!pendingTeachRef.current) return;
    clearPendingTeach();
    respond('Okay. Say a command when you are ready.');
  }

  async function gatherTranscriptContext(): Promise<TranscriptContext> {
    const b = bridge;
    const ctx: TranscriptContext = {};
    if (b) {
      const [read, uia] = await Promise.all([
        b.readerRead({ words: true }).catch(() => null),
        typeof b.readerUia === 'function' ? b.readerUia().catch(() => null) : Promise.resolve(null),
      ]);
      if (uia && uia.ok && uia.elements && uia.elements.length) {
        ctx.accessibleNames = uia.elements.map((e) => e.name).filter(Boolean);
      }
      if (read && read.ok) {
        ctx.ocrLines = (read.lines || []).map((l) => l.text || '').filter(Boolean);
        ctx.ocrWords = (read.lines || []).flatMap((l) => (l.words || []).map((w) => w.text || '')).filter(Boolean);
      }
    }
    const skillPhrases = skillsRef.current.flatMap((s) => [s.name, ...s.phrases]);
    if (skillPhrases.length) ctx.skillPhrases = skillPhrases;
    return ctx;
  }

  function handledOutsidePlanner(text: string): boolean {
    const n = normText(text);
    return (
      isStopPhrase(text) ||
      isChatterPhrase(text) ||
      isQuitPhrase(text) ||
      isPauseListenPhrase(text) ||
      isResumeListenPhrase(text) ||
      !!parseTeachRequest(text) ||
      isListSkillsPhrase(text) ||
      isImportSkillPhrase(text) ||
      n === 'open skill folder' ||
      n === 'show skill folder'
    );
  }

  // Repair speech text. Known command homophones are fixed first. If the phrase still
  // needs a screen label (or did not parse), compare its words with visible OCR and
  // accessible names so a misheard target becomes the real label on screen.
  async function repairSpokenText(raw: string): Promise<string> {
    const first = correctTranscript(raw);
    let text = first.text;
    const fixes = [...first.fixes];
    if (
      bridge &&
      !handledOutsidePlanner(text) &&
      !isAgreementPhrase(text) &&
      !pendingTeachRef.current &&
      !pendingTeachAnswerRef.current
    ) {
      const decision = planCommand(text, { skills: skillsRef.current });
      const needsContext =
        !decision.plan ||
        decision.plan.steps.some(
          (st) =>
            st.kind === 'smartClick' ||
            (st.kind === 'screen' &&
              (st.action === 'click' || st.action === 'doubleclick' || st.action === 'rightclick' || st.action === 'locate' || st.action === 'circle')),
        );
      if (needsContext) {
        try {
          const ctx = await gatherTranscriptContext();
          const second = correctTranscript(text, ctx);
          if (second.changed) {
            text = second.text;
            fixes.push(...second.fixes);
          }
        } catch (_err) {
          /* Keep the command-word repair if screen context cannot be read. */
        }
      }
    }
    if (fixes.length && text !== raw.trim()) {
      bridge?.log(`voice fixed "${clip(raw, 100)}" -> "${clip(text, 100)}" (${clip(Array.from(new Set(fixes)).join(', '), 80)})`);
    }
    return text;
  }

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

    // After a low-confidence failure Parachute waits for an answer: agreement starts teach mode.
    // When the user starts talking the offer hides at once (self-heal). The next words still
    // count as the answer: "yes" opens teach mode; any other clear command runs as usual.
    const chatter = isChatterPhrase(text);
    const pendingOffer = pendingTeachRef.current || pendingTeachAnswerRef.current;
    if (pendingOffer) {
      const wasVisible = !!pendingTeachRef.current;
      clearPendingTeach();
      if (isAgreementPhrase(text)) {
        void startTeach(pendingOffer.trigger, 'confidence failure');
        return;
      }
      const normAnswer = normText(text);
      const declined = /^(?:no|nope|nah|not now|later|never ?mind|dont|don't|no thanks|no thank you|not really|skip|skip it)$/.test(normAnswer);
      if (declined) {
        respond('Okay. Say a command when you are ready.');
        return;
      }
      if (chatter) return;
      if (wasVisible) {
        const next = planCommand(text, { skills: skillsRef.current });
        const isKnownCommand =
          (!!next.plan && next.plan.confidence >= COMMAND_CONFIDENCE) ||
          !!parseTeachRequest(text) ||
          isListSkillsPhrase(text) ||
          isImportSkillPhrase(text) ||
          normAnswer === 'open skill folder' ||
          normAnswer === 'show skill folder';
        if (!isKnownCommand) {
          respond('Okay. Say a command when you are ready.');
          return;
        }
      }
      // Fall through so the new command runs.
    }

    const stage = teachStageRef.current;
    const norm = normText(text);
    if (stage === 'idle' && chatter) return;
    if (stage !== 'idle') {
      if (isStopWorkflowPhrase(text)) {
        cancelTeach('Teaching stopped.');
        return;
      }
      if (stage === 'waiting') {
        if (isWaitContinuePhrase(text)) {
          continueFromWait('voice');
        } else {
          respond('Still waiting for Freebuff. Say "I have Freebuff" when you are signed up, or say "stop" to cancel.');
        }
        return;
      }
      if (stage === 'recording') {
        handleRecordingSpeech(text);
        return;
      }
      if (stage === 'copy' || stage === 'review') {
        if (START_RECORDING_PHRASES.has(norm)) {
          startRecording();
        } else if (isImportSkillPhrase(text)) {
          if (norm === 'open skill folder' || norm === 'show skill folder') {
            void bridge?.openSkillsFolder();
            respond('Opened the skills folder.');
          } else {
            void importSkillByVoice();
          }
        } else if (/^(?:open|show)\s+freebuff$/.test(norm)) {
          reopenFreebuff();
        } else {
          respond('Use the Teach window, or say "record workflow". Say "stop" to close teach mode.');
        }
        return;
      }
    }

    if (isListSkillsPhrase(text)) {
      const list = skillsRef.current;
      if (!list.length) {
        respond('No skills are installed yet. Say "teach parachute a new task" to make one.');
      } else {
        respond(
          `Installed skills: ${list
            .slice(0, 8)
            .map((s) => `"${s.name}" (say "${s.phrases[0]}", ${s.steps.length} step${s.steps.length === 1 ? '' : 's'})`)
            .join('; ')}.`,
        );
      }
      return;
    }
    if (norm === 'open skill folder' || norm === 'show skill folder') {
      void bridge?.openSkillsFolder();
      respond('Opened the skills folder.');
      return;
    }
    if (isImportSkillPhrase(text)) {
      void importSkillByVoice();
      return;
    }

    const teachReq = parseTeachRequest(text);
    if (teachReq) {
      void startTeach(teachReq.task, 'voice');
      return;
    }

    void runPlan(text);
  }
  handleSpeechRef.current = handleSpeech;

  /* ---------------- Wiring: speech, reader, scale, teach events, tray ---------------- */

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
    const offTeach = b.onTeachEvent((ev) => teachEventRef.current(ev));
    const offSkillsChanged = b.onSkillsChanged((ev) => skillsChangedRef.current(ev));
    const offOverlayTeach = b.onOverlayTeachAction((ev) => overlayActionRef.current(ev));
    const offTray = b.onTray((ev) => {
      if (!ev) return;
      if (ev.type === 'teach') {
        if (teachStageRef.current === 'idle') void startTeachRef.current('', 'tray');
        else if (teachStageRef.current === 'copy' || teachStageRef.current === 'review') void b.teachShow();
        else if (teachStageRef.current === 'waiting') respond('Still waiting for Freebuff. Say "I have Freebuff" or say "stop" to cancel.');
      } else if (ev.type === 'toggle-pause') {
        if (pausedRef.current) resumeListening();
        else pauseListening();
      }
    });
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
    b.skillsList().then(
      (r) => {
        if (alive && r.ok) {
          if (r.dir) skillsDirRef.current = r.dir;
          setSkills(r.skills);
          pushTeachUi();
        }
      },
      () => {},
    );
    return () => {
      alive = false;
      offSpeech();
      offReader();
      offTeach();
      offSkillsChanged();
      offOverlayTeach();
      offTray();
      if (waitTimerRef.current !== null) window.clearTimeout(waitTimerRef.current);
    };
  }, []);

  /* Microphone capture and local Parakeet transcription. Tests keep the real microphone off. */
  useEffect(() => {
    const b = bridge;
    if (!b || b.selftest || b.readertest) return;
    let disposed = false;
    let active = false;
    let capture: VoiceCapture | null = null;
    const stop = () => {
      active = false;
      if (capture) {
        capture.stop();
        capture = null;
      }
    };
    const start = () => {
      if (disposed) return;
      stop();
      active = true;
      setMicPickerOpen(false);
      setVoiceError(null);
      setVoicePhase('starting');
      setMicLevel(0);
      const vc = new VoiceCapture({
        deviceId: preferredMicRef.current.deviceId,
        deviceLabel: preferredMicRef.current.label,
        onMic: (label) => {
          if (!active) return;
          setMicLabel(label);
          b.log(`voice mic: ${clip(label, 80)}`);
        },
        onDevices: (devices) => {
          if (active) setMicrophones(devices);
        },
        onPreferredResolved: (deviceId, label) => {
          if (!active) return;
          const next: SavedMic = { deviceId, label };
          preferredMicRef.current = next;
          setPreferredMic(next);
          void b.micSet(next).catch(() => {});
          b.log(`voice mic pick updated: ${clip(label, 80)}`);
        },
        onPreferredMissing: () => {
          if (!active) return;
          // Use Automatic for this session but keep the saved mic so it can return when reconnected.
          preferredMicRef.current = EMPTY_MIC;
          setPreferredMic(EMPTY_MIC);
          b.log('voice mic pick fallback: saved microphone unavailable, using automatic for this session');
        },
        onPhase: (phase) => {
          if (!active) return;
          handleVoicePhase(phase);
        },
        onLevel: (level) => {
          if (active) setMicLevel(level);
        },
        onUtterance: async (wav, durationMs) => {
          const started = performance.now();
          let res: SpeechTranscribeResult;
          try {
            res = await b.speechTranscribe(wav);
          } catch (err) {
            res = { ok: false, error: err instanceof Error ? err.message : String(err) };
          }
          if (!active) return;
          if (!res.ok) {
            const message = res.error || 'Parakeet could not transcribe. Click Retry.';
            b.log(`voice transcribe failed: ${clip(message, 140)}`);
            setVoiceError(message);
            return;
          }
          // The speech server answered, so clear any error left by an earlier failed attempt.
          setVoiceError(null);
          const heardRaw = cleanTranscript(res.text || '');
          if (!heardRaw || isLikelySpeechNoise(heardRaw, durationMs)) return;
          const elapsed = Math.round(performance.now() - started);
          b.log(`voice heard "${clip(heardRaw, 140)}" (${elapsed} ms)`);
          const fixedText = await repairSpokenText(heardRaw);
          if (!active) return;
          handleSpeechRef.current(fixedText);
        },
        onError: (message) => {
          if (!active) return;
          setMicLevel(0);
          b.log(`voice capture error: ${clip(message, 140)}`);
          setVoiceError(message);
        },
      });
      capture = vc;
      void vc.start();
    };
    const loadAndStart = async () => {
      try {
        if (typeof b.micGet === 'function') {
          const pref = await b.micGet();
          if (disposed) return;
          if (pref && pref.ok && pref.deviceId && !micTouchedRef.current) {
            const next: SavedMic = { deviceId: pref.deviceId, label: pref.label || '' };
            preferredMicRef.current = next;
            setPreferredMic(next);
          }
        }
      } catch (_err) {
        /* Start with the automatic microphone. */
      }
      if (!disposed) start();
    };
    startVoiceRef.current = start;
    void loadAndStart();
    return () => {
      disposed = true;
      startVoiceRef.current = null;
      clearPendingTeachAnswerTimerOnly();
      stop();
    };
  }, []);

  useEffect(() => {
    bridge?.traySetPaused(paused);
  }, [paused]);

  // Keep the Teach window and overlay capture in sync with draft, stage, skills and status.
  useEffect(() => {
    pushTeachUi();
  }, [teachStage, draft, skills, recordingStatus]);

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

  /* ---------------- Test hooks (test builds only) ---------------- */

  const readTestState = () => ({
    busy,
    caption,
    reply,
    heard,
    paused,
    speech: speech.state,
    reader: reader?.state ?? 'idle',
    lastTarget: lastTargetRef.current,
    teachStage,
    pendingTeach,
    lastSpoken: lastSpokenRef.current,
    skillsDir: skillsDirRef.current,
    draft,
    skills,
    wait: waitInfo,
    waitCaption,
    recordingStatus,
    mission,
    clipboardMsg,
    lastOpenedUrl: lastOpenedUrlRef.current,
    overlayActive: overlayTeachActiveRef.current,
    overlayState: lastOverlayRef.current,
  });
  const testStateRef = useRef(readTestState);
  testStateRef.current = readTestState;

  useEffect(() => {
    if (!__OCR_TEST_HOOKS__) return;
    const b = bridge;
    if (!b?.readertest) return;
    let alive = true;
    let dispose: (() => void) | undefined;
    void import('../tests/ocr-e2e-renderer').then(
      (mod) => {
        if (!alive) return;
        dispose = mod.installOcrTestHooks({
          bridge: b,
          run: (text) => runPlanRef.current(text),
          speech: (text, confidence) => handleSpeechRef.current(text, confidence),
          voice: async (text) => {
            const fixed = await repairSpokenText(String(text || ''));
            handleSpeechRef.current(fixed);
          },
          state: () => testStateRef.current(),
          voiceStart: () => handleVoicePhase('hearing'),
        });
      },
      (err: unknown) => {
        console.log(`[ocr-test] hook load failed: ${err instanceof Error ? err.message : String(err)}`);
      },
    );
    return () => {
      alive = false;
      dispose?.();
    };
  }, []);

  /* ---------------- View ---------------- */

  const speechState = speech.state;
  const readerState = reader?.state ?? 'idle';
  const readerFlag = readerState === 'ready' ? 'true' : readerState === 'error' ? 'error' : 'false';
  const teaching = teachStage !== 'idle';
  let phase: 'starting' | 'listening' | 'working' | 'paused' | 'error' | 'teaching';
  let statusText: string;
  let subText: string;
  if (!bridge) {
    phase = 'error';
    statusText = 'Parachute';
    subText = 'Open the installed Windows app to control your PC by voice.';
  } else if (speechState === 'error' || voiceError) {
    phase = 'error';
    statusText = 'Voice is not ready';
    subText = clip(voiceError || speech.error || 'Check your microphone, then click Retry.', 88);
  } else if (paused) {
    phase = 'paused';
    statusText = 'Paused';
    subText = 'Say "start listening" or press Resume.';
  } else if (teaching) {
    phase = 'teaching';
    if (teachStage === 'waiting') {
      statusText = 'Waiting for Freebuff…';
      subText = clip(waitCaption || 'Opening Freebuff in your browser…', 88);
    } else if (teachStage === 'recording') {
      statusText = 'Recording workflow…';
      subText = clip(recordingStatus || 'Click an area on screen, or speak a step.', 88);
    } else {
      statusText = mission?.status === 'finished' ? 'Freebuff finished' : 'Teach with Freebuff';
      subText =
        mission?.status === 'finished'
          ? clip(`Skill "${mission.skillName || mission.skillId}" is ready. Say "${mission.phrase || mission.skillName}" to run it.`, 88)
          : mission?.status === 'waiting'
            ? 'Waiting for Freebuff to finish. Paste the mission in Freebuff.'
            : 'Use the Teach window, or say "record workflow".';
    }
  } else if (busy) {
    phase = 'working';
    statusText = 'Working…';
    subText = caption || 'On it.';
  } else if (speechState === 'ready') {
    if (voicePhase === 'starting') {
      phase = 'starting';
      statusText = 'Starting voice…';
      subText = 'Opening the microphone.';
    } else if (voicePhase === 'transcribing') {
      phase = 'working';
      statusText = 'Transcribing…';
      subText = 'Parakeet is turning your speech into text.';
    } else if (voicePhase === 'hearing') {
      phase = 'listening';
      statusText = 'Hearing you…';
      subText = 'Keep speaking. Pause when you finish.';
    } else {
      phase = 'listening';
      statusText = 'Listening…';
      subText = micLabel ? `Parakeet · ${clip(micLabel, 64)}` : 'Say a command. Say "stop" to cancel.';
    }
  } else {
    phase = 'starting';
    statusText = 'Starting voice…';
    subText = 'Opening the microphone.';
  }
  const hint = !bridge
    ? 'Voice control runs in the installed Parachute app.'
    : `Say "help" for examples.${readerState === 'ready' ? '' : readerState === 'error' ? ' OCR is not ready.' : ' OCR is still loading.'}`;

  const actions: PopupAction[] = [];
  if (teachStage === 'waiting') {
    actions.push(
      { id: 'teach.open', label: 'Open link again', onClick: () => reopenFreebuff() },
      { id: 'teach.continue', label: 'I have Freebuff', primary: true, onClick: () => continueFromWait('button') },
      { id: 'teach.stop', label: 'Stop', onClick: () => handleStop() },
    );
  } else if (teachStage !== 'idle') {
    actions.push({ id: 'teach.stop', label: 'Stop', onClick: () => handleStop() });
  } else if (pendingTeach) {
    actions.push(
      { id: 'teach.accept', label: 'Yes, teach this task', primary: true, onClick: () => acceptPendingTeach() },
      { id: 'teach.decline', label: 'Not now', onClick: () => declinePendingTeach() },
    );
  }

  return (
    <div
      className="pa-pop"
      data-pa="popup"
      data-state={phase}
      data-speech={speechState}
      data-reader={readerState}
      data-paused={paused ? 'true' : 'false'}
      data-teach={teachStage}
      data-pending-teach={pendingTeach ? 'true' : 'false'}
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
            title={`Windows OCR with second-pass check: ${readerState}`}
          >
            <i className="pa-dot" data-ready={readerFlag} />
            <span>OCR</span>
            <span className="pa-ocr-pass" aria-hidden="true">
              2×
            </span>
          </span>
          {bridge && (speechState === 'error' || voiceError) ? (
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
          <span className="pa-pop-status-text">{statusText}</span>
          {bridge && speechState === 'ready' && !paused && !teaching && phase === 'listening' ? (
            <span
              className="pa-mic-meter"
              data-pa="popup.mic"
              data-active={voicePhase === 'hearing' ? 'true' : 'false'}
              title={`Microphone: ${micLabel || 'default'} · Parakeet local`}
              aria-hidden="true"
            >
              {[0.4, 0.7, 1, 0.55].map((factor, i) => (
                <i key={i} style={{ height: `${Math.round(3 + Math.max(0, micLevel) * 9 * factor)}px` }} />
              ))}
            </span>
          ) : null}
        </div>
        <div className="pa-pop-sub" data-pa="popup.caption" data-busy={busy ? 'true' : 'false'}>
          <span className="pa-pop-sub-text">{subText}</span>
          {bridge ? (
            <button
              type="button"
              className="pa-mic-btn"
              data-pa="popup.micPicker"
              data-open={micPickerOpen ? 'true' : 'false'}
              aria-haspopup="dialog"
              aria-expanded={micPickerOpen}
              onClick={toggleMicPicker}
              title={`Choose microphone (current: ${micLabel || 'automatic'})`}
            >
              Mic <span aria-hidden="true">▾</span>
            </button>
          ) : null}
        </div>
      </div>

      {heard ? (
        <div className="pa-pop-heard" data-pa="popup.heard">
          “{clip(heard, 72)}”
        </div>
      ) : null}

      {actions.length ? (
        <div className="pa-pop-acts" data-pa="popup.actions">
          {actions.map((a) => (
            <button
              key={a.id}
              type="button"
              data-pa={a.id}
              className={a.primary ? 'is-primary' : ''}
              onClick={a.onClick}
            >
              {a.label}
            </button>
          ))}
        </div>
      ) : null}

      <div className={`pa-pop-reply${reply ? '' : ' is-hint'}`} data-pa="popup.reply" data-has-reply={reply ? 'true' : 'false'}>
        {reply || hint}
      </div>

      {micPickerOpen ? (
        <>
          <div className="pa-mic-backdrop" data-pa="popup.micBackdrop" onClick={() => setMicPickerOpen(false)} />
          <div className="pa-mic-panel" data-pa="popup.micPanel" role="dialog" aria-label="Choose microphone">
            <div className="pa-mic-panel-head">
              <span>Microphone</span>
              <button
                type="button"
                className="pa-mic-close"
                data-pa="popup.micClose"
                onClick={() => setMicPickerOpen(false)}
                aria-label="Close microphone picker"
              >
                ✕
              </button>
            </div>
            <div className="pa-mic-list">
              <button
                type="button"
                className="pa-mic-option"
                data-pa="popup.micAuto"
                data-active={preferredMic.deviceId ? 'false' : 'true'}
                onClick={() => selectMicrophone('')}
              >
                <span className="pa-mic-option-text">
                  <b>Automatic</b>
                  <small>Best physical microphone</small>
                </span>
                {!preferredMic.deviceId ? <span className="pa-mic-check">✓</span> : null}
              </button>
              {microphones.map((d, i) => (
                <button
                  key={d.deviceId}
                  type="button"
                  className="pa-mic-option"
                  data-pa={`popup.micOption.${i}`}
                  data-active={preferredMic.deviceId === d.deviceId ? 'true' : 'false'}
                  onClick={() => selectMicrophone(d.deviceId)}
                  title={d.label}
                >
                  <span className="pa-mic-option-text">
                    <b>{d.label}</b>
                    {isVirtualMicLabel(d.label) ? <small>Virtual input</small> : null}
                  </span>
                  {preferredMic.deviceId === d.deviceId ? <span className="pa-mic-check">✓</span> : null}
                </button>
              ))}
              {!microphones.length ? (
                <div className="pa-mic-empty" data-pa="popup.micEmpty">
                  No microphones found yet. Check Windows microphone access.
                </div>
              ) : null}
            </div>
          </div>
        </>
      ) : null}
    </div>
  );
}
