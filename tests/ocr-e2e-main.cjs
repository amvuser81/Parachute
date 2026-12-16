/* Real-OCR regression checks. Run through tests/ocr-e2e.mjs (Electron main process). */

const fs = require('fs');
const { BrowserWindow } = require('electron');

const FAIL_REPLY =
  'Sorry, but I was unable to complete your requested task; would you like to teach this task?';
const LONG_LABEL =
  'Approve the quarterly regional billing statement and continue to the next review screen safely';

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const norm = (s) =>
  String(s || '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();

function findWindow(part) {
  return BrowserWindow.getAllWindows().find((w) => {
    try {
      return !w.isDestroyed() && String(w.webContents.getURL()).includes(part);
    } catch (_err) {
      return false;
    }
  });
}

async function waitFor(label, fn, timeout = 15000, interval = 120) {
  const started = Date.now();
  let last;
  while (Date.now() - started < timeout) {
    try {
      const value = await fn();
      if (value) return value;
      last = value;
    } catch (err) {
      last = err && err.message ? err.message : String(err);
    }
    await sleep(interval);
  }
  throw new Error(`Timed out waiting for ${label}: ${last === undefined ? 'no value' : JSON.stringify(last)}`);
}

function logMark(ctx) {
  try {
    return fs.statSync(ctx.logPath).size;
  } catch (_err) {
    return 0;
  }
}

function logSince(ctx, mark) {
  try {
    const buf = fs.readFileSync(ctx.logPath);
    return buf.subarray(Math.min(mark, buf.length)).toString('utf8');
  } catch (_err) {
    return '';
  }
}

async function waitReady(ctx) {
  const popup = await waitFor(
    'popup test hook',
    async () => {
      const w = findWindow('index.html');
      if (!w || w.isDestroyed() || w.webContents.isLoading()) return false;
      const ok = await w.webContents.executeJavaScript('!!(window.__paTest && window.parachute)', true);
      return ok ? w : false;
    },
    15000,
  );
  await popup.webContents.executeJavaScript('window.parachute.readerLoad().then(() => true)', true);
  await waitFor(
    'screen reader ready',
    async () => {
      const s = await popup.webContents.executeJavaScript('window.parachute.readerStatus()', true);
      return s && s.state === 'ready' ? s : false;
    },
    20000,
  );
  await waitFor(
    'OCR fixture window',
    async () => {
      const w = ctx.fixture();
      if (!w || w.isDestroyed() || w.webContents.isLoading()) return false;
      const ok = await w.webContents.executeJavaScript('!!window.__fixture', true);
      return ok ? w : false;
    },
    10000,
  );
  await sleep(400);
  return popup;
}

function popupState(popup) {
  return popup.webContents.executeJavaScript('window.__paTest.state()', true);
}

function command(popup, text) {
  return popup.webContents.executeJavaScript(`window.__paTest.command(${JSON.stringify(text)})`, true);
}

function popupEval(popup, expr) {
  return popup.webContents.executeJavaScript(expr, true);
}

function fixtureEval(ctx, expr) {
  const w = ctx.fixture();
  if (!w || w.isDestroyed()) throw new Error('OCR fixture window is missing');
  return w.webContents.executeJavaScript(expr, true);
}

function lastLogLine(log, part) {
  return log
    .split('\n')
    .map((l) => l.trim())
    .filter((l) => l.includes(part))
    .slice(-1)[0];
}

async function runReal(ctx, check, popup) {
  const info = await popupEval(popup, 'window.parachute.screenInfo()');
  check('primary display is large enough for the rendered fixture', info.width >= 1280 && info.height >= 720, info);

  const fixtureUia = await popupEval(popup, 'window.parachute.readerUia()');
  check(
    'OCR fixture ignores accessibility controls from background windows',
    fixtureUia && fixtureUia.ok === true && Array.isArray(fixtureUia.elements) && fixtureUia.elements.length === 0,
    fixtureUia && fixtureUia.elements ? fixtureUia.elements.slice(0, 3) : fixtureUia,
  );

  const primary = await popupEval(popup, 'window.parachute.readerRead({ words: true })');
  const primaryText = (primary.lines || []).map((l) => l.text).join(' | ');
  check(
    'primary OCR finds the rendered dark, light, near-miss and long labels',
    primary.ok &&
      primaryText.includes('Dark Confirm 4821') &&
      primaryText.includes('Light Confirm 7741') &&
      primaryText.includes('Confirm Billing 4821') &&
      norm(primaryText).includes(norm(LONG_LABEL)),
    primaryText.slice(0, 700),
  );

  /* Confirmed dark target */
  let mark = logMark(ctx);
  let st = await command(popup, 'verify text Dark Confirm 4821');
  await sleep(150);
  let log = logSince(ctx, mark);
  check(
    'real OCR: dark target confirms with OCR double-check',
    !st.busy &&
      !st.pendingTeach &&
      /Verified "Dark Confirm 4821"/i.test(st.reply) &&
      /OCR double-checked/.test(st.reply) &&
      /confidence [01]\.\d\d/.test(st.reply),
    st.reply,
  );
  check(
    'real OCR: dark target logs check=confirmed',
    /screen verify "dark confirm 4821" ok=true .*check=confirmed agreement=/.test(log),
    lastLogLine(log, 'screen verify'),
  );

  /* Confirmed light target */
  mark = logMark(ctx);
  st = await command(popup, 'verify text Light Confirm 7741');
  await sleep(150);
  log = logSince(ctx, mark);
  check(
    'real OCR: light target confirms with OCR double-check',
    !st.busy &&
      !st.pendingTeach &&
      /Verified "Light Confirm 7741"/i.test(st.reply) &&
      /OCR double-checked/.test(st.reply) &&
      /confidence [01]\.\d\d/.test(st.reply),
    st.reply,
  );
  check(
    'real OCR: light target logs check=confirmed',
    /screen verify "light confirm 7741" ok=true .*check=confirmed agreement=/.test(log),
    lastLogLine(log, 'screen verify'),
  );

  /* Long label at 100% scale */
  mark = logMark(ctx);
  st = await command(popup, `verify text ${LONG_LABEL}`);
  await sleep(150);
  log = logSince(ctx, mark);
  check(
    'real OCR: long label confirms at 100% scale',
    !st.busy &&
      !st.pendingTeach &&
      /Verified "Approve the quarterly regional billing/.test(st.reply) &&
      /OCR double-checked/.test(st.reply),
    st.reply,
  );
  check(
    'real OCR: long label logs check=confirmed',
    /screen verify "approve the quarterly regional billi[^"]*" ok=true .*check=confirmed/.test(log),
    lastLogLine(log, 'screen verify'),
  );

  /* Verified screen-reading answers */
  mark = logMark(ctx);
  st = await command(popup, "what's on my screen");
  await sleep(200);
  log = logSince(ctx, mark);
  check(
    'screen answer: describe shows verified text and confidence',
    !st.pendingTeach &&
      /Dark Confirm 4821|Light Confirm 7741/.test(st.reply) &&
      /OCR double-checked, confidence [01]\.\d\d/.test(st.reply),
    st.reply,
  );
  check(
    'screen answer: describe logs verified line checks',
    /screen describe ok=true .*check=(confirmed|partial) .*confirmed=[1-9]\d*/.test(log),
    lastLogLine(log, 'screen describe'),
  );

  mark = logMark(ctx);
  st = await command(popup, 'read the text on my screen');
  await sleep(200);
  log = logSince(ctx, mark);
  check(
    'screen answer: read text shows verified dark and light lines with confidence',
    !st.pendingTeach &&
      st.reply.includes('Dark Confirm 4821') &&
      st.reply.includes('Light Confirm 7741') &&
      /OCR double-checked, confidence [01]\.\d\d/.test(st.reply),
    st.reply.slice(0, 700),
  );
  check(
    'screen answer: read text logs verified line checks',
    /screen text ok=true .*check=(confirmed|partial) .*confirmed=[1-9]\d*/.test(log),
    lastLogLine(log, 'screen text'),
  );

  /* Partial screen-reading mismatch from real OCR: one swapped line is omitted */
  await fixtureEval(ctx, 'window.__fixture.reset()');
  const armedLine = await fixtureEval(ctx, 'window.__fixture.armSwap("light", "Light Changed 7741")');
  check('fixture armed the light line swap', armedLine && armedLine.ok, armedLine);
  mark = logMark(ctx);
  st = await command(popup, 'read the text on my screen');
  await sleep(200);
  log = logSince(ctx, mark);
  await fixtureEval(ctx, 'window.__fixture.reset()');
  check(
    'screen answer: a swapped line is omitted while other lines stay confirmed',
    st.reply.includes('Dark Confirm 4821') &&
      !st.reply.includes('Light Confirm 7741') &&
      !st.reply.includes('Light Changed 7741') &&
      /could not be confirmed/.test(st.reply) &&
      /OCR double-checked, confidence [01]\.\d\d/.test(st.reply),
    st.reply.slice(0, 800),
  );
  check(
    'screen answer: partial line mismatch logs confirmed and unconfirmed counts',
    /screen text ok=true .*check=partial .*confirmed=[1-9]\d* unconfirmed=[1-9]\d*/.test(log),
    lastLogLine(log, 'screen text'),
  );

  /* Line coverage from real OCR: a short prefix must not confirm the long line */
  await fixtureEval(ctx, 'window.__fixture.reset()');
  const armedPrefix = await fixtureEval(ctx, 'window.__fixture.armSwap("long", "Approve")');
  check('fixture armed the long-line prefix swap', armedPrefix && armedPrefix.ok, armedPrefix);
  mark = logMark(ctx);
  st = await command(popup, 'read the text on my screen');
  await sleep(200);
  log = logSince(ctx, mark);
  await fixtureEval(ctx, 'window.__fixture.reset()');
  check(
    'screen answer: a short prefix does not confirm the long line',
    st.reply.includes('Dark Confirm 4821') &&
      !st.reply.includes('Approve the quarterly') &&
      /could not be confirmed/.test(st.reply) &&
      /OCR double-checked, confidence [01]\.\d\d/.test(st.reply),
    st.reply.slice(0, 800),
  );
  check(
    'screen answer: line coverage rejection is logged',
    /screen text ok=true .*check=partial .*read too little of the (target )?line \(coverage/.test(log),
    lastLogLine(log, 'screen text'),
  );

  /* Unconfirmed screen reading must not be presented as fact */
  process.env.PA_TEST_OCR = 'mismatch';
  mark = logMark(ctx);
  st = await command(popup, 'read the text on my screen');
  await sleep(200);
  log = logSince(ctx, mark);
  delete process.env.PA_TEST_OCR;
  check(
    'screen answer: unconfirmed reading is not presented as fact',
    /could not confirm the text/i.test(st.reply) &&
      !st.reply.includes('Dark Confirm 4821') &&
      !st.reply.includes('Light Confirm 7741'),
    st.reply,
  );
  check(
    'screen answer: unconfirmed reading logs check=mismatch with zero confirmed',
    /screen text ok=true .*check=mismatch .*confirmed=0/.test(log),
    lastLogLine(log, 'screen text'),
  );

  mark = logMark(ctx);
  st = await command(popup, 'show what you see');
  await sleep(200);
  log = logSince(ctx, mark);
  check(
    'screen answer: mark reports verified text lines and confidence',
          /Marked \d+ area/.test(st.reply) &&
      /text lines? found/.test(st.reply) &&
      /OCR double-checked, confidence [01]\.\d\d/.test(st.reply),
    st.reply,
  );
  check(
    'screen answer: mark logs confirmed line checks',
    /screen mark ok=true .*check=(confirmed|partial) .*confirmed=[1-9]\d*/.test(log),
    lastLogLine(log, 'screen mark'),
  );

  /* Genuine second-pass mismatch from real OCR: near-miss text swapped after primary read */
  await fixtureEval(ctx, 'window.__fixture.reset()');
  const armed = await fixtureEval(ctx, 'window.__fixture.armSwap("near", "Confirm Billing 4999")');
  check('fixture armed the near-miss swap', armed && armed.ok, armed);
  mark = logMark(ctx);
  st = await command(popup, 'verify text Confirm Billing 4821');
  await sleep(180);
  log = logSince(ctx, mark);
  check(
    'real OCR: genuine second-pass mismatch blocks and offers teach mode',
    st.reply === FAIL_REPLY &&
      !!st.pendingTeach &&
      Array.isArray(st.actions) &&
      st.actions.includes('teach.accept') &&
      st.actions.includes('teach.decline'),
    { reply: st.reply, pending: !!st.pendingTeach, actions: st.actions },
  );
  check(
    'real OCR: genuine mismatch logs the primary hit and check=mismatch',
    /screen verify "confirm billing 4821" ok=true .*check=mismatch agreement=/.test(log) &&
      /OCR check failed:/.test(log) &&
      /task stopped mid-run:/.test(log),
    log
      .split('\n')
      .filter((l) => l.includes('screen verify') || l.includes('task stopped mid-run'))
      .slice(-2),
  );
  await fixtureEval(ctx, 'window.__fixture.reset()');

  /* Self-heal: starting to talk hides the teach offer, then the words are handled normally */
  await fixtureEval(ctx, 'window.__fixture.armSwap("near", "Confirm Billing 4999")');
  mark = logMark(ctx);
  st = await command(popup, 'verify text Confirm Billing 4821');
  await sleep(180);
  check('self-heal: mismatch first shows the teach offer', !!st.pendingTeach && st.reply === FAIL_REPLY, st.reply);
  await popupEval(popup, 'window.__paTest.talkStart(); true');
  st = await popupState(popup);
  check(
    'self-heal: starting to talk clears the teach offer at once',
    !st.pendingTeach && (!st.actions || st.actions.length === 0),
    { pending: !!st.pendingTeach, actions: st.actions },
  );
  log = logSince(ctx, mark);
  check(
    'self-heal: starting to talk logs that the offer healed',
    /teach: offer dismissed when user started talking \(self-heal\)/.test(log),
    log.split('\n').filter((l) => l.includes('teach:')).slice(-2),
  );
  await popupEval(popup, 'window.__paTest.speech("show what you see"); true');
  st = await waitFor(
    'self-heal: new command runs after talking over the offer',
    async () => {
      const s = await popupState(popup);
      return !s.busy && /Marked \d+ area/.test(s.reply || '') ? s : false;
    },
    8000,
  );
  log = logSince(ctx, mark);
  check(
    'self-heal: talking over the offer treats the next words as a new command',
    /Marked \d+ area/.test(st.reply || '') && !st.pendingTeach,
    st.reply,
  );
  check(
    'self-heal: unrelated command runs its own plan and does not start teach mode',
    /plan start .*phrase="show what you see"/.test(log) &&
      !/teach: start /.test(log) &&
      st.teachStage === 'idle' &&
      (!st.actions || st.actions.length === 0),
    {
      stage: st.teachStage,
      actions: st.actions,
      lines: log
        .split('\n')
        .filter((l) => l.includes('plan start') || l.includes('teach:'))
        .slice(-4),
    },
  );
  await fixtureEval(ctx, 'window.__fixture.reset()');
  await fixtureEval(ctx, 'window.__fixture.armSwap("near", "Confirm Billing 4999")');
  mark = logMark(ctx);
  st = await command(popup, 'verify text Confirm Billing 4821');
  await sleep(180);
  check('self-heal: second mismatch shows the teach offer before no', !!st.pendingTeach && st.reply === FAIL_REPLY, st.reply);
  await popupEval(popup, 'window.__paTest.talkStart(); true');
  await popupEval(popup, 'window.__paTest.speech("no"); true');
  st = await waitFor(
    'self-heal: decline reply',
    async () => {
      const s = await popupState(popup);
      return !s.busy && /Say a command when you are ready/.test(s.reply || '') ? s : false;
    },
    4000,
  );
  log = logSince(ctx, mark);
  check(
    'self-heal: a later no declines the hidden offer',
    /Say a command when you are ready/.test(st.reply || '') && !st.pendingTeach,
    st.reply,
  );
  check(
    'self-heal: a later no logs the self-heal and starts no teach mode or action',
    st.reply === 'Okay. Say a command when you are ready.' &&
      st.teachStage === 'idle' &&
      (!st.actions || st.actions.length === 0) &&
      /teach: offer dismissed when user started talking \(self-heal\)/.test(log) &&
      !/teach: start /.test(log) &&
      !/plan start /.test(log.split('teach: offer dismissed when user started talking (self-heal)').slice(-1)[0] || ''),
    {
      reply: st.reply,
      stage: st.teachStage,
      actions: st.actions,
      lines: log.split('\n').filter((l) => l.includes('teach:') || l.includes('plan start')).slice(-3),
    },
  );
  await fixtureEval(ctx, 'window.__fixture.reset()');
  await fixtureEval(ctx, 'window.__fixture.armSwap("near", "Confirm Billing 4999")');
  mark = logMark(ctx);
  st = await command(popup, 'verify text Confirm Billing 4821');
  await sleep(180);
  check('self-heal: third mismatch shows the teach offer before yes', !!st.pendingTeach && st.reply === FAIL_REPLY, st.reply);
  await popupEval(popup, 'window.__paTest.talkStart(); true');
  await popupEval(popup, 'window.__paTest.speech("yes"); true');
  st = await waitFor(
    'self-heal: hidden offer accepts yes',
    async () => {
      const s = await popupState(popup);
      return s.teachStage === 'waiting' && !s.pendingTeach ? s : false;
    },
    6000,
  );
  log = logSince(ctx, mark);
  check(
    'self-heal: a later yes accepts the hidden offer and starts teach mode',
    st.teachStage === 'waiting' &&
      !st.pendingTeach &&
      /teach: offer dismissed when user started talking \(self-heal\)/.test(log) &&
      /teach: start source=confidence failure trigger=yes/.test(log),
    log
      .split('\n')
      .filter((l) => l.includes('teach:'))
      .slice(-4),
  );
  check(
    'self-heal: a later yes opens the teach panel with Stop and wait status',
    st.teachStage === 'waiting' &&
      Array.isArray(st.actions) &&
      st.actions.includes('teach.stop') &&
      !!st.teach &&
      !!st.teach.wait &&
      !!st.teach.draft &&
      /Confirm Billing 4821/i.test(String(st.teach.draft.trigger || '')),
    {
      stage: st.teachStage,
      actions: st.actions,
      hasWait: !!(st.teach && st.teach.wait),
      draftTrigger: st.teach && st.teach.draft && st.teach.draft.trigger,
      waitCaption: st.teach && st.teach.waitCaption,
    },
  );
  await popupEval(popup, 'window.__paTest.speech("stop"); true');
  await waitFor(
    'self-heal: teach test stops cleanly',
    async () => {
      const s = await popupState(popup);
      return s.teachStage === 'idle' ? s : false;
    },
    4000,
  );
  await fixtureEval(ctx, 'window.__fixture.reset()');

  /* Every target action fails closed to teach mode on a real second-pass mismatch */
  const targetActions = [
    ['find Confirm Billing 4821', 'locate'],
    ['click Confirm Billing 4821', 'click'],
    ['double click Confirm Billing 4821', 'doubleclick'],
    ['right click Confirm Billing 4821', 'rightclick'],
  ];
  for (const [phrase, action] of targetActions) {
    await fixtureEval(ctx, 'window.__fixture.reset()');
    const armedAction = await fixtureEval(ctx, 'window.__fixture.armSwap("near", "Confirm Billing 4999")');
    check(`fixture armed the near-miss swap for ${action}`, armedAction && armedAction.ok, armedAction);
    mark = logMark(ctx);
    st = await command(popup, phrase);
    await sleep(180);
    log = logSince(ctx, mark);
    check(
      `real OCR: ${action} mismatch blocks and offers teach mode`,
      st.reply === FAIL_REPLY &&
        !!st.pendingTeach &&
        Array.isArray(st.actions) &&
        st.actions.includes('teach.accept') &&
        st.actions.includes('teach.decline') &&
        !/Found "|Clicked "/.test(st.reply),
      { phrase, reply: st.reply, pending: !!st.pendingTeach, actions: st.actions },
    );
    check(
      `real OCR: ${action} mismatch logs check=mismatch without acting`,
      new RegExp(`screen ${action} "confirm billing 4821" ok=true .*check=mismatch agreement=`).test(log) &&
        /task stopped mid-run:/.test(log) &&
        !/\[confidence\] .* ok confidence=/.test(log) &&
        !/screen reply: (Found|Clicked|Double-clicked|Right-clicked)/.test(log),
      lastLogLine(log, `screen ${action}`),
    );
    await fixtureEval(ctx, 'window.__fixture.reset()');
    await popupEval(popup, 'window.__paTest.speech("no"); true');
    await waitFor(
      `pending teach cleared after ${action}`,
      async () => {
        const s = await popupState(popup);
        return !s.busy && !s.pendingTeach ? s : false;
      },
      3000,
    );
  }

  /* Position check with real crop and OCR */
  const control = await popupEval(popup, `window.__paTest.verifyProbe("Dark Confirm 4821", 0, 0)`);
  check(
    'position check: real label confirms at its real position',
    control.status === 'confirmed' &&
      control.verifyText &&
      norm(control.verifyText).includes('dark confirm 4821') &&
      control.verifyRect &&
      control.verifyRect.w > 0,
    control,
  );
  const shifted = await popupEval(popup, `window.__paTest.verifyProbe("Dark Confirm 4821", 520, 0)`);
  check(
    'position check: real OCR match shifted outside the target box is rejected',
    shifted.status === 'mismatch' &&
      /outside the first target area/.test(shifted.reason || '') &&
      shifted.verifyText &&
      norm(shifted.verifyText).includes('dark confirm 4821'),
    shifted,
  );

  /* Recorded click fallback from a real second-pass mismatch */
  await fixtureEval(ctx, 'window.__fixture.reset()');
  await popupEval(popup, `window.__paTest.speech("teach parachute how to run a click fallback test"); true`);
  await waitFor(
    'teach copy stage',
    async () => {
      const s = await popupState(popup);
      return s.teachStage === 'copy' && s.teach && s.teach.mission && s.teach.mission.status === 'waiting' ? s : false;
    },
    12000,
  );
  const teachWin = await waitFor(
    'teach window',
    async () => {
      const w = findWindow('teach.html');
      if (!w || w.isDestroyed() || w.webContents.isLoading()) return false;
      const has = await w.webContents.executeJavaScript(`!!document.querySelector('[data-pa="teach.record"]')`, true);
      return has ? w : false;
    },
    8000,
  );
  await teachWin.webContents.executeJavaScript(`document.querySelector('[data-pa="teach.record"]').click(); true`, true);
  await waitFor(
    'recording stage',
    async () => {
      const s = await popupState(popup);
      return s.teachStage === 'recording' ? s : false;
    },
    5000,
  );
  const overlayWin = await waitFor(
    'overlay window',
    async () => {
      const w = findWindow('overlay.html');
      if (!w || w.isDestroyed() || w.webContents.isLoading()) return false;
      const has = await w.webContents.executeJavaScript(`!!(window.parachute && window.parachute.sendTeachClick)`, true);
      return has ? w : false;
    },
    8000,
  );
  const darkWord = await waitFor(
    'dark target word box',
    async () => {
      const r = await popupEval(popup, 'window.parachute.readerRead({ words: true })');
      if (!r || !r.ok) return false;
      for (const line of r.lines || []) {
        if (norm(line.text) === 'dark confirm 4821' && line.words) {
          const w = line.words.find((x) => norm(x.text) === 'dark');
          if (w) return w;
        }
      }
      return false;
    },
    8000,
  );
  await fixtureEval(ctx, 'window.__fixture.armSwap("dark", "Changed Label 9988")');
  const px = Math.round(darkWord.x + darkWord.w / 2);
  const py = Math.round(darkWord.y + darkWord.h / 2);
  const scale = info.scaleFactor || 1;
  mark = logMark(ctx);
  await overlayWin.webContents.executeJavaScript(
    `window.parachute.sendTeachClick({ x: ${px / scale}, y: ${py / scale} }); true`,
    true,
  );
  const recorded = await waitFor(
    'recorded click step',
    async () => {
      const s = await popupState(popup);
      return s.teach && s.teach.steps && s.teach.steps.length === 1 ? s : false;
    },
    10000,
  );
  await sleep(150);
  log = logSince(ctx, mark);
  const step = recorded.teach.steps[0];
  check(
    'recorded click: unconfirmed real label falls back to clickPoint',
    step &&
      step.op === 'clickPoint' &&
      typeof step.x === 'number' &&
      typeof step.y === 'number' &&
      Math.abs(step.x - px) <= 2 &&
      Math.abs(step.y - py) <= 2,
    step,
  );
  check(
    'recorded click: fallback is logged as clickPoint',
    /teach: step recorded op=clickPoint total=1/.test(log),
    lastLogLine(log, 'teach: step recorded'),
  );
  await popupEval(popup, `window.__paTest.speech("stop"); true`);
  await waitFor(
    'teaching stopped',
    async () => {
      const s = await popupState(popup);
      return s.teachStage === 'idle' ? s : false;
    },
    6000,
  );
  await fixtureEval(ctx, 'window.__fixture.reset()');
}

async function runUnavailable(ctx, check, popup) {
  check(
    'unavailable scenario is configured to fail the second OCR pass',
    process.env.PA_TEST_OCR === 'error',
    { PA_TEST_OCR: process.env.PA_TEST_OCR },
  );
  let mark = logMark(ctx);
  let st = await command(popup, 'verify text Dark Confirm 4821');
  await sleep(180);
  let log = logSince(ctx, mark);
  check(
    'unavailable check blocks the target and offers teach mode',
    st.reply === FAIL_REPLY &&
      !!st.pendingTeach &&
      Array.isArray(st.actions) &&
      st.actions.includes('teach.accept') &&
      st.actions.includes('teach.decline'),
    { reply: st.reply, pending: !!st.pendingTeach, actions: st.actions },
  );
  check(
    'unavailable check logs check=unavailable, not mismatch',
    /screen verify "dark confirm 4821" ok=true .*check=unavailable /.test(log) &&
      /second OCR pass unavailable: Simulated OCR check failure/.test(log) &&
      !/screen verify .*check=mismatch/.test(log),
    log
      .split('\n')
      .filter((l) => l.includes('screen verify') || l.includes('task stopped mid-run'))
      .slice(-2),
  );

  mark = logMark(ctx);
  st = await command(popup, 'read the text on my screen');
  await sleep(180);
  log = logSince(ctx, mark);
  check(
    'unavailable check keeps screen reading answers unconfirmed',
    /could not confirm the text/i.test(st.reply) &&
      !st.reply.includes('Dark Confirm 4821') &&
      !st.reply.includes('Light Confirm 7741'),
    st.reply,
  );
  check(
    'unavailable screen reading logs check=unavailable',
    /screen text ok=true .*check=unavailable .*confirmed=0 unconfirmed=/.test(log),
    lastLogLine(log, 'screen text'),
  );
}

async function runDpi(ctx, check, popup) {
  const info = await popupEval(popup, 'window.parachute.screenInfo()');
  check('DPI run uses 150% display scale', Math.abs((info.scaleFactor || 1) - 1.5) < 0.02, info);

  const fixtureInfo = await fixtureEval(ctx, 'window.__fixture.info()');
  const longBox = fixtureInfo && fixtureInfo.targets && fixtureInfo.targets.long;
  check(
    'fixture long label is fully rendered at 150% scale',
    !!longBox &&
      longBox.scrollW <= longBox.clientW + 1 &&
      longBox.x >= 0 &&
      longBox.x + longBox.w <= fixtureInfo.width + 1 &&
      longBox.y + longBox.h <= fixtureInfo.height + 1 &&
      longBox.w * fixtureInfo.devicePixelRatio > 1200,
    { longBox, width: fixtureInfo && fixtureInfo.width, height: fixtureInfo && fixtureInfo.height, dpr: fixtureInfo && fixtureInfo.devicePixelRatio },
  );

  const probe = await popupEval(popup, `window.__paTest.verifyProbe(${JSON.stringify(LONG_LABEL)}, 0, 0)`);
  check(
    '150% DPI: long label real crop and OCR confirm',
    probe.status === 'confirmed' &&
      probe.verifyText &&
      norm(probe.verifyText).includes(norm(LONG_LABEL)) &&
      probe.verifyMs > 0,
    {
      status: probe.status,
      reason: probe.reason,
      verifyMs: probe.verifyMs,
      verifyText: (probe.verifyText || '').slice(0, 200),
    },
  );
  check(
    '150% DPI: long label crop is wider than the old 1200px cap and fits the OCR limit',
    probe.rect &&
      probe.rect.w > 1200 &&
      probe.verifyRect &&
      probe.verifyRect.w > 1200 &&
      probe.verifyScale &&
      probe.verifyScale > 0 &&
      probe.verifyImage &&
      probe.verifyImage.width <= 10000,
    { rect: probe.rect, verifyRect: probe.verifyRect, scale: probe.verifyScale, image: probe.verifyImage },
  );

  let mark = logMark(ctx);
  let st = await command(popup, `verify text ${LONG_LABEL}`);
  await sleep(200);
  let log = logSince(ctx, mark);
  check(
    '150% DPI: app confirms the long target instead of blocking',
    !st.pendingTeach &&
      /Verified "Approve the quarterly regional billing/.test(st.reply) &&
      /OCR double-checked/.test(st.reply) &&
      /confidence [01]\.\d\d/.test(st.reply),
    st.reply,
  );
  check(
    '150% DPI: long target logs check=confirmed',
    /screen verify "approve the quarterly regional billi[^"]*" ok=true .*check=confirmed/.test(log) &&
      !/check=mismatch/.test(log),
    lastLogLine(log, 'screen verify'),
  );

  mark = logMark(ctx);
  st = await command(popup, 'verify text Dark Confirm 4821');
  await sleep(200);
  log = logSince(ctx, mark);
  check(
    '150% DPI: dark target confirms with real OCR',
    !st.pendingTeach &&
      /Verified "Dark Confirm 4821"/.test(st.reply) &&
      /OCR double-checked/.test(st.reply) &&
      /screen verify "dark confirm 4821" ok=true .*check=confirmed/.test(log),
    { reply: st.reply, log: lastLogLine(log, 'screen verify') },
  );
}

async function run(ctx) {
  const results = [];
  const check = (name, ok, detail) => {
    results.push({ name, ok: !!ok });
    const suffix =
      detail === undefined ? '' : ` :: ${typeof detail === 'string' ? detail : JSON.stringify(detail)}`;
    console.log(`[ocr-e2e] ${ok ? 'PASS' : 'FAIL'} ${name}${suffix}`);
  };
  try {
    if (!['real', 'unavailable', 'dpi'].includes(ctx.mode)) {
      check('known OCR e2e scenario', false, ctx.mode);
    } else {
      const popup = await waitReady(ctx);
      if (ctx.mode === 'real') await runReal(ctx, check, popup);
      else if (ctx.mode === 'unavailable') await runUnavailable(ctx, check, popup);
      else if (ctx.mode === 'dpi') await runDpi(ctx, check, popup);
    }
  } catch (err) {
    check('driver error', false, err && err.stack ? err.stack : String(err));
  }
  const passed = results.filter((r) => r.ok).length;
  console.log(`[ocr-e2e] SUMMARY ${ctx.mode} ${passed}/${results.length}`);
  const ok = results.length > 0 && passed === results.length;
  console.log(`[ocr-e2e] ${ok ? 'OCR_E2E_PASS' : 'OCR_E2E_FAIL'} ${ctx.mode}`);
  await sleep(150);
  ctx.finish(ok ? 0 : 1);
}

module.exports = { run };
