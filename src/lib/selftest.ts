import {
  buildPlan,
  COMMAND_CONFIDENCE,
  isChatterPhrase,
  isPauseListenPhrase,
  isQuitPhrase,
  isResumeListenPhrase,
  isStopPhrase,
  planCommand,
  stepLabel,
  type Step,
} from './agent';
import { checkOcrTarget, verifyReaderLines } from './ocrCheck';
import {
  describeReader,
  matchReaderWordsDetailed,
  queryTextConfidence,
  TARGET_CONFIDENCE,
  textAgreement,
  uniqueLineItems,
  verifyReaderReading,
  wordAtPoint,
  type OcrVerifyInput,
} from './reader';
import {
  parseSkillJson,
  phraseSimilarity,
  skillToSteps,
  SKILL_CONFIDENCE,
  type Skill,
} from './skills';
import { findSite, siteSearchUrl } from './sites';
import { chooseTarget, labelSimilarity, uiaElementAtPoint } from './targeting';
import { correctTranscript, phoneticKey, repairTranscriptWithContext, spellSimilarity } from './transcriptFix';
import type { UiaElement } from './native';
import {
  VoiceSegmenter,
  SPEECH_SAMPLE_RATE,
  choosePhysicalMicrophone,
  pickableMicrophones,
  cleanTranscript,
  encodeWav,
  formatMicLabel,
  isLikelySpeechNoise,
  isVirtualMicLabel,
  micErrorMessage,
  resamplePcm,
} from './voice';
import {
  buildFreebuffPrompt,
  COPY_INSTRUCTION,
  FREEBUFF_SKILLS_GUIDE_URL,
  skillChangeAnnouncement,
  skillFilePath,
  draftToSkill,
  isAgreementPhrase,
  isApproveWorkflowPhrase,
  isProceedPhrase,
  isUndoPhrase,
  isWaitContinuePhrase,
  makeDraft,
  MISSION_PREFIX,
  parseTeachRequest,
  planToSkillSteps,
  RECORD_HINT,
  RECORD_PROMPT,
  TASK_FAILED_REPLY,
} from './teach';

export interface SelfTestOptions {
  hasBridge?: boolean;
}

interface CheckResult {
  name: string;
  ok: boolean;
  detail?: string;
}

export async function runSelfTest(_opts: SelfTestOptions = {}): Promise<boolean> {
  const results: CheckResult[] = [];
  const check = (name: string, ok: boolean, detail?: string) => {
    results.push({ name, ok, detail });
  };
  const first = (s: string): Step | undefined => buildPlan(s)?.steps[0];
  const steps = (s: string): Step[] => buildPlan(s)?.steps ?? [];
  const screen = (s: string, action: string, query?: string) => {
    const st = first(s);
    return !!st && st.kind === 'screen' && st.action === action && (query === undefined || (st.query ?? '') === query);
  };
  const native = (s: string, op: string, test?: (cmd: Record<string, unknown>) => boolean, idx = 0) => {
    const st = buildPlan(s)?.steps[idx];
    return !!st && st.kind === 'native' && st.cmd.op === op && (!test || test(st.cmd));
  };
  const keys = (s: string, k: string) => native(s, 'keys', (c) => c.keys === k);
  const win = (s: string, k: string) => native(s, 'win', (c) => c.key === k);
  const winstate = (s: string, a: string) => native(s, 'winstate', (c) => c.action === a);

  /* Screen reading phrases */
  check('describe: whats on my screen (no apostrophe)', screen('whats on my screen', 'describe'));
  check("describe: what's on my screen?", screen("what's on my screen?", 'describe'));
  check('describe: curly apostrophe', screen('what\u2019s on my screen', 'describe'));
  check('describe: what is on the screen', screen('what is on the screen', 'describe'));
  check('describe: what do you see', screen('what do you see', 'describe'));
  check('describe: wake word', screen("Hey Parachute, what's on my screen?", 'describe'));
  check('describe: polite lead-in', screen('Can you tell me what is on my screen', 'describe'));
  check('read text', screen('read the text on my screen', 'text'));
  check('mark: show what you see', screen('show what you see', 'mark'));
  check('windows list', screen('what windows are open', 'windows'));

  /* Finding and clicking text */
  check('find Save', screen('find Save', 'locate', 'save'));
  check('where is the Save button', screen('where is the Save button on my screen', 'locate', 'save'));
  check('click Save', screen('click Save', 'click', 'save'));
  check('click the Save button', screen('click the Save button', 'click', 'save'));
  check("click Save please? keeps the target", screen('Can you click Save please?', 'click', 'save'));
  check('click Save, please keeps the target', screen('click Save, please', 'click', 'save'));
  check('click on the Save button', screen('click on the Save button', 'click', 'save'));
  check('double click the Save button', screen('double click the Save button', 'doubleclick', 'save'));
  check('right-click Save', screen('right-click Save', 'rightclick', 'save'));
  check('verify text Saved', screen('verify text Saved', 'verify', 'saved'));
  check('check for Saved on screen', screen('check for Saved on screen', 'verify', 'saved'));
  {
    const st = first('click it');
    check('click it is clickLast left', !!st && st.kind === 'clickLast' && st.button === 'left' && !st.double);
  }
  {
    const st = first('double click that');
    check('double click that is clickLast double', !!st && st.kind === 'clickLast' && st.double);
  }
  {
    const st = first('right click it');
    check('right click it is clickLast right', !!st && st.kind === 'clickLast' && st.button === 'right');
  }
  check('click at 600 400', native('click at 600 400', 'click', (c) => c.x === 600 && c.y === 400));
  check('click at 600, 400', native('click at 600, 400', 'click', (c) => c.x === 600 && c.y === 400));
  check('pick a point', first('pick a point')?.kind === 'pick');
  {
    const st = steps('pick a point then click there');
    check(
      'pick a point then click there',
      st.length === 3 && st[0].kind === 'pick' && st[1].kind === 'wait' && st[2].kind === 'clickLast',
    );
  }
  check('wait 2 seconds', first('wait 2 seconds')?.kind === 'wait' && (first('wait 2 seconds') as { ms?: number }).ms === 2000);
  check('wait defaults to one second', first('wait')?.kind === 'wait' && (first('wait') as { ms?: number }).ms === 1000);

  /* Keyboard, text, scrolling */
  check('type preserves case', native('type Hello from Parachute', 'type', (c) => c.text === 'Hello from Parachute'));
  check('type strips trailing period', native('Type Hello World.', 'type', (c) => c.text === 'Hello World'));
  check('press ctrl s', keys('press ctrl s', '^s'));
  check('press ctrl shift escape', keys('press ctrl shift escape', '^+{ESC}'));
  check('press enter', keys('press enter', '{ENTER}'));
  check('press the enter key', keys('press the enter key', '{ENTER}'));
  check('press f5', keys('press f5', '{F5}'));
  check('press the save button clicks text', screen('press the save button', 'click', 'save'));
  check('press Save clicks text', screen('press Save', 'click', 'save'));
  check('copy shortcut', keys('copy', '^c'));
  check('paste shortcut', keys('paste', '^v'));
  check('select all shortcut', keys('select all', '^a'));
  check('scroll down 3', native('scroll down 3', 'scroll', (c) => c.delta === -120 && c.amount === 3));
  check('scroll up', native('scroll up', 'scroll', (c) => c.delta === 120 && c.amount === 3));
  check('scroll up two', native('scroll up two', 'scroll', (c) => c.delta === 120 && c.amount === 2));
  check('scroll left 2', native('scroll left 2', 'scroll', (c) => c.delta === -120 && c.amount === 2 && c.horizontal === true));
  check('scroll down a page', keys('scroll down a page', '{PGDN}'));
  check('page up', keys('page up', '{PGUP}'));
  check('scroll to top', keys('scroll to the top', '^{HOME}'));

  /* Apps, web, windows */
  check('open notepad', native('open notepad', 'launch', (c) => c.target === 'notepad'));
  check('open the calculator app', native('open the calculator app', 'launch', (c) => c.target === 'calculator'));
  check('open the downloads folder', native('open the downloads folder', 'launch', (c) => c.target === 'downloads'));
  check('open example.com adds https', native('open example.com', 'launch', (c) => c.target === 'https://example.com'));
  check('switch to chrome', native('switch to chrome', 'focus', (c) => c.target === 'chrome'));
  check('switch windows', keys('switch windows', '%{TAB}'));
  check('close this window', keys('close this window', '%{F4}'));
  check('close notepad', native('close notepad', 'closeapp', (c) => c.target === 'notepad'));
  check('maximize', winstate('maximize', 'max'));
  check('minimize the window', winstate('minimize the window', 'min'));
  check('restore', winstate('restore', 'rest'));
  check('snap left', win('snap left', 'left'));
  check('snap this window to the right', win('snap this window to the right', 'right'));
  check('show the desktop', win('show the desktop', 'd'));
  check('lock the computer', native('lock the computer', 'lock'));
  check(
    'search the web',
    native(
      'search for cats',
      'launch',
      (c) => typeof c.target === 'string' && c.target.startsWith('https://www.google.com/search?q=cats'),
    ),
  );
  check(
    'youtube search',
    native(
      'play jazz on youtube',
      'launch',
      (c) => typeof c.target === 'string' && c.target.startsWith('https://www.youtube.com/results?search_query=jazz'),
    ),
  );
  check('volume up', native('turn the volume up', 'volume', (c) => c.direction === 'up'));
  check('mute', native('mute', 'volume', (c) => c.direction === 'mute'));
  check('next track', native('next track', 'media', (c) => c.action === 'next'));
  check('screenshot', native('screenshot', 'screenshot'));
  check('clipboard read', native("what's on my clipboard", 'clipread'));
  check('help', first('help')?.kind === 'say');
  check('time', first('what time is it')?.kind === 'say');

  /* Chained commands */
  {
    const st = steps('open notepad then type hello');
    check(
      'chain: open notepad then type hello',
      st.length === 3 &&
        st[0].kind === 'native' &&
        st[0].cmd.op === 'launch' &&
        st[1].kind === 'wait' &&
        st[2].kind === 'native' &&
        st[2].cmd.op === 'type' &&
        st[2].cmd.text === 'hello',
    );
    const gap = st[1];
    check('chain waits after opening an app', !!gap && gap.kind === 'wait' && gap.ms >= 400);
    const st2 = steps('find Save then click it');
    check(
      'chain: find Save then click it',
      st2.length === 3 && st2[0].kind === 'screen' && st2[0].action === 'locate' && st2[2].kind === 'clickLast',
    );
    check(
      'chain: find step is quick when it is followed by click it',
      st2[0].kind === 'screen' && st2[0].quick === true,
    );
    const alone = first('find Save');
    check('find alone is not quick', alone?.kind === 'screen' && alone.quick !== true);
  }
  check('unknown phrase returns no plan', buildPlan('make me a sandwich') === null);

  /* Confidence scoring */
  {
    const known = planCommand('open notepad');
    check('command confidence: built-in is 1.0', known.plan !== null && known.confidence === 1);
    const unknown = planCommand('make me a sandwich');
    check('command confidence: unknown is below threshold', unknown.plan === null && unknown.confidence < COMMAND_CONFIDENCE);
    check('command confidence threshold is internal 0.75', COMMAND_CONFIDENCE === 0.75);
    const skill: Skill = {
      schema: 1,
      id: 'weekly-report',
      name: 'Weekly report',
      phrases: ['print weekly report'],
      steps: [
        { op: 'launch', target: 'notepad' },
        { op: 'type', text: 'Weekly report' },
        { op: 'verifyText', text: 'Weekly report' },
      ],
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
      source: 'local',
    };
    const sm = planCommand('print weekly report', { skills: [skill] });
    check(
      'skill plan: exact phrase matches with skill id',
      !!sm.plan && sm.plan.skillId === 'weekly-report' && sm.confidence >= SKILL_CONFIDENCE && sm.plan.steps.length >= 5,
    );
    const fuzzy = planCommand('print the weekly report', { skills: [skill] });
    check('skill plan: fuzzy phrase matches', !!fuzzy.plan && fuzzy.plan.skillId === 'weekly-report');
    const wrong = planCommand('make me a sandwich', { skills: [skill] });
    check('skill plan: unrelated phrase does not match', wrong.plan === null);
    const invoiceSkill: Skill = {
      schema: 1,
      id: 'save-invoice',
      name: 'Save my invoice',
      phrases: ['save my invoice'],
      steps: [{ op: 'clickText', text: 'Send' }],
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
      source: 'imported',
    };
    check('skill match: short command is below threshold against a longer skill phrase', phraseSimilarity('save', 'save my invoice') < SKILL_CONFIDENCE);
    const saveCmd = planCommand('save', { skills: [invoiceSkill] });
    check(
      'skill dispatch: built-in save is not hijacked by a skill named save my invoice',
      !!saveCmd.plan && !saveCmd.plan.skillId && saveCmd.plan.steps[0].kind === 'native' && saveCmd.plan.steps[0].cmd.op === 'keys' && saveCmd.plan.steps[0].cmd.keys === '^s',
    );
    const printCmd = planCommand('print', { skills: [skill] });
    check(
      'skill dispatch: built-in print is not hijacked by print weekly report',
      !!printCmd.plan && !printCmd.plan.skillId && printCmd.plan.steps[0].kind === 'native' && printCmd.plan.steps[0].cmd.keys === '^p',
    );
    const exactSkill = planCommand('save my invoice', { skills: [invoiceSkill] });
    check('skill dispatch: exact taught phrase runs the skill', !!exactSkill.plan && exactSkill.plan.skillId === 'save-invoice');
    const partialSkill = planCommand('report', { skills: [skill] });
    check('skill dispatch: one-word partial does not match a longer skill phrase or name', partialSkill.plan === null && partialSkill.confidence < COMMAND_CONFIDENCE);
    const skillSteps = skillToSteps(skill);
    check(
      'skill steps include wait and verify screen',
      skillSteps.some((s) => s.kind === 'wait') && skillSteps.some((s) => s.kind === 'screen' && s.action === 'verify'),
    );
  }
  {
    const verifyTarget = (
      primaryText: string,
      query: string,
      secondaryText: string,
      primaryConfidence = 1,
      extra: Pick<OcrVerifyInput, 'primaryHit' | 'secondaryLines'> = {},
    ) => verifyReaderReading({ primaryText, query, secondaryText, primaryConfidence, ...extra });
    const verifyLine = (
      primary: NonNullable<OcrVerifyInput['primaryHit']> & { text: string },
      secondaryText: string,
      secondaryLines: NonNullable<OcrVerifyInput['secondaryLines']> = [],
    ) => verifyReaderReading({ primaryText: primary.text, primaryHit: primary, secondaryText, secondaryLines });
    const words = (text: string, x: number, y: number) =>
      text.split(' ').map((w, i) => ({ text: w, x: x + i * 34, y, w: 30, h: 14 }));
    const lines = [
      { text: 'Change the details below, then save your work.', words: words('Change the details below, then save your work.', 680, 260) },
      { text: 'Save', words: [{ text: 'Save', x: 726, y: 462, w: 36, h: 11 }] },
    ];
    const m = matchReaderWordsDetailed(lines, 'save');
    check(
      'button confidence: standalone Save button beats save in a sentence',
      !!m.hit && m.hit.x === 726 && m.confidence >= TARGET_CONFIDENCE,
      `x=${m.hit?.x} conf=${m.confidence.toFixed(2)}`,
    );
    const miss = matchReaderWordsDetailed(lines, 'Zebra');
    check('button confidence: missing target fails below threshold', miss.hit === null && miss.confidence < TARGET_CONFIDENCE);
    const close = matchReaderWordsDetailed([{ text: 'Save', words: [{ text: 'Save', x: 10, y: 20, w: 30, h: 12 }] }], 'sav');
    check('button confidence: close label is accepted', !!close.hit && close.confidence >= TARGET_CONFIDENCE);
    const far = matchReaderWordsDetailed([{ text: 'Cancel', words: [{ text: 'Cancel', x: 10, y: 20, w: 40, h: 12 }] }], 'Save');
    check('button confidence: different label is rejected', far.hit === null);
    const at = wordAtPoint(lines, 740, 468);
    check('wordAtPoint finds the Save button label', !!at && at.text === 'Save');

    // Secondary OCR check consensus.
    const okCheck = verifyTarget('Save', 'save', 'Save', 1);
    check('OCR check: matching second pass confirms the target', okCheck.status === 'confirmed' && okCheck.confidence >= TARGET_CONFIDENCE && okCheck.agreement === 1);
    const cropCheck = verifyTarget('New chat', 'new chat', '6 New chat', 1);
    check('OCR check: extra crop text still confirms the target', cropCheck.status === 'confirmed' && cropCheck.confidence >= TARGET_CONFIDENCE);
    const partialWord = verifyTarget('New', 'new', '3 New ch', 1);
    check('OCR check: clipped neighbour text still confirms a single-word label', partialWord.status === 'confirmed' && partialWord.confidence >= TARGET_CONFIDENCE);
    const gapCheck = verifyTarget('Open item', 'open item', 'Open the item', 1);
    check('OCR check: extra words between matched tokens still confirm', gapCheck.status === 'confirmed' && gapCheck.confidence >= TARGET_CONFIDENCE);
    const wrongCheck = verifyTarget('Save', 'save', 'Cancel', 1);
    check('OCR check: a different second reading rejects the target', wrongCheck.status === 'mismatch' && wrongCheck.confidence < TARGET_CONFIDENCE, wrongCheck.reason);
    const blurCheck = verifyTarget('Save', 'save', '5ave', 1);
    check('OCR check: a distorted second reading rejects the target', blurCheck.status === 'mismatch' && blurCheck.confidence < TARGET_CONFIDENCE, blurCheck.reason);
    const missingCheck = verifyTarget('Save', 'save', '', 1);
    check('OCR check: an empty second reading rejects the target', missingCheck.status === 'mismatch' && missingCheck.confidence === 0);
    check('OCR check: query scoring reads words in the second pass', queryTextConfidence('open item', 'Open Item dialog') >= TARGET_CONFIDENCE);
    check('OCR check: text agreement rejects unrelated readings', textAgreement('Save', 'Cancel') < 0.8, textAgreement('Save', 'Cancel').toFixed(2));

    // Positional agreement: the second pass must find the words inside the first target box.
    const firstHit = { x: 100, y: 50, w: 40, h: 14 };
    const samePlace = verifyTarget('Save', 'save', 'Save', 1, {
      primaryHit: firstHit,
      secondaryLines: [{ text: 'Save', words: [{ text: 'Save', x: 101, y: 50, w: 38, h: 14 }] }],
    });
    check('OCR check: words at the same place confirm the target', samePlace.status === 'confirmed' && samePlace.confidence >= TARGET_CONFIDENCE, samePlace.reason);
    const moved = verifyTarget('Save', 'save', 'Save', 1, {
      primaryHit: firstHit,
      secondaryLines: [{ text: 'Save', words: [{ text: 'Save', x: 300, y: 50, w: 38, h: 14 }] }],
    });
    check('OCR check: words outside the target area reject the target', moved.status === 'mismatch' && moved.confidence === 0 && /outside the first target area/.test(moved.reason), moved.reason);
    const noWords = verifyTarget('Save', 'save', 'Save', 1, { primaryHit: firstHit, secondaryLines: [{ text: 'Other', words: [{ text: 'Other', x: 101, y: 50, w: 38, h: 14 }] }] });
    check('OCR check: missing word boxes reject the target', noWords.status === 'mismatch' && /could not locate the matched words/.test(noWords.reason), noWords.reason);
    const noPositions = verifyTarget('Save', 'save', 'Save', 1, { primaryHit: firstHit });
    check('OCR check: missing second-pass word positions reject the target', noPositions.status === 'mismatch' && /no word positions/.test(noPositions.reason), noPositions.reason);
    const nearby = verifyTarget('New', 'new', 'New chat', 1, {
      primaryHit: { x: 100, y: 50, w: 30, h: 14 },
      secondaryLines: [{ text: 'New chat', words: [{ text: 'New', x: 100, y: 50, w: 26, h: 14 }, { text: 'chat', x: 130, y: 50, w: 32, h: 14 }] }],
    });
    check('OCR check: a neighbouring word does not replace the target', nearby.status === 'confirmed');
    const duplicate = verifyTarget('New', 'new', 'New New', 1, {
      primaryHit: { x: 100, y: 50, w: 30, h: 14 },
      secondaryLines: [
        {
          text: 'New New',
          words: [
            { text: 'New', x: 300, y: 50, w: 26, h: 14 },
            { text: 'New', x: 100, y: 50, w: 26, h: 14 },
          ],
        },
      ],
    });
    check('OCR check: duplicate labels pick the match inside the target', duplicate.status === 'confirmed', duplicate.reason);
    const duplicateOutside = verifyTarget('New', 'new', 'New New', 1, {
      primaryHit: { x: 700, y: 50, w: 30, h: 14 },
      secondaryLines: [
        {
          text: 'New New',
          words: [
            { text: 'New', x: 300, y: 50, w: 26, h: 14 },
            { text: 'New', x: 100, y: 50, w: 26, h: 14 },
          ],
        },
      ],
    });
    check('OCR check: duplicate labels fail closed when all matches are outside', duplicateOutside.status === 'mismatch' && /outside the first target area/.test(duplicateOutside.reason), duplicateOutside.reason);

    // Shared helper: retry, status distinction, and position check.
    const quiet = async () => {};
    let calls = 0;
    const retried = await checkOcrTarget(
      async () => {
        calls++;
        return calls === 1
          ? { ok: false, error: 'temporary failure' }
          : { ok: true, text: 'Save', lines: [{ text: 'Save', x: 101, y: 50, w: 38, h: 14, words: [{ text: 'Save', x: 101, y: 50, w: 38, h: 14 }] }], ms: 5, verifyMs: 5 };
      },
      firstHit,
      'Save',
      'save',
      1,
      quiet,
    );
    check('OCR check helper: retries once and confirms a matching target', calls === 2 && retried.check.status === 'confirmed' && retried.check.confidence >= TARGET_CONFIDENCE);
    const unavailable = await checkOcrTarget(async () => ({ ok: false, error: 'Simulated failure' }), firstHit, 'Save', 'save', 1, quiet);
    check('OCR check helper: unavailable is a distinct status', unavailable.check.status === 'unavailable' && /second OCR pass unavailable/.test(unavailable.check.reason), unavailable.check.reason);
    const stale = await checkOcrTarget(
      async () => ({ ok: true, text: 'Save', lines: [{ text: 'Save', x: 300, y: 50, w: 38, h: 14, words: [{ text: 'Save', x: 300, y: 50, w: 38, h: 14 }] }], ms: 5, verifyMs: 5 }),
      firstHit,
      'Save',
      'save',
      1,
      quiet,
    );
    check('OCR check helper: rejects a label found outside the target area', stale.check.status === 'mismatch' && /outside the first target area/.test(stale.check.reason), stale.check.reason);

    // Screen-reading answers use the same verified line path.
    const items = [{ text: 'One', x: 10, y: 10, w: 20, h: 10 }, { text: 'One', x: 200, y: 10, w: 20, h: 10 }, { text: 'Two', x: 10, y: 40, w: 20, h: 10 }];
    const uniq = uniqueLineItems(items, 8);
    check('screen read: unique line items keep one box per text', uniq.length === 2 && uniq[0].x === 10 && uniq[1].text === 'Two');
    const readLines = [
      { text: 'Dark Confirm 4821', x: 100, y: 50, w: 200, h: 20, words: [{ text: 'Dark', x: 100, y: 50, w: 40, h: 20 }, { text: 'Confirm', x: 145, y: 50, w: 70, h: 20 }, { text: '4821', x: 220, y: 50, w: 50, h: 20 }] },
      { text: 'Light Confirm 7741', x: 100, y: 90, w: 210, h: 20, words: [{ text: 'Light', x: 100, y: 90, w: 45, h: 20 }, { text: 'Confirm', x: 150, y: 90, w: 70, h: 20 }, { text: '7741', x: 225, y: 90, w: 50, h: 20 }] },
      { text: 'Wrong Target', x: 100, y: 130, w: 120, h: 20, words: [{ text: 'Wrong', x: 100, y: 130, w: 50, h: 20 }, { text: 'Target', x: 155, y: 130, w: 55, h: 20 }] },
    ];
    const fakeVerify = async (rect: { x: number; y: number; w: number; h: number }) => {
      const src = readLines.find((l) => l.x >= rect.x && l.x + l.w <= rect.x + rect.w && l.y >= rect.y && l.y + l.h <= rect.y + rect.h) || readLines[0];
      const text = src.text === 'Wrong Target' ? 'Changed Label' : src.text;
      const words = src.words.map((w) => ({ ...w }));
      if (text !== src.text) {
        words[0] = { ...words[0], text: 'Changed' };
        words[1] = { ...words[1], text: 'Label' };
      }
      return { ok: true, text, lines: [{ text, x: src.x, y: src.y, w: src.w, h: src.h, words }], ms: 5, verifyMs: 5 };
    };
    const readCheck = await verifyReaderLines(fakeVerify, readLines, quiet);
    check('screen read: all confirmed lines are accepted', readCheck.status === 'partial' && readCheck.confirmed === 2 && readCheck.unconfirmed === 1 && readCheck.lines.length === 2 && readCheck.confidence >= TARGET_CONFIDENCE, readCheck.reason);
    check('screen read: an unconfirmed line is kept out of the answer', !readCheck.lines.some((l) => l.text === 'Wrong Target') && /not confirmed/.test(readCheck.reason), readCheck.reason);
    let mixedCalls = 0;
    const mixedLines = [readLines[0], readLines[2], readLines[2]];
    const mixedUnavailable = await verifyReaderLines(
      async (rect) => {
        mixedCalls++;
        if (mixedCalls === 1) return { ok: true, text: 'Dark Confirm 4821', lines: [{ ...readLines[0] }], ms: 5, verifyMs: 5 };
        if (mixedCalls === 2) return fakeVerify(rect);
        return { ok: false, error: 'reader down' };
      },
      mixedLines,
      quiet,
    );
    check('screen read: a later unavailable check keeps status unavailable', mixedUnavailable.status === 'unavailable' && mixedUnavailable.confirmed === 1 && mixedUnavailable.unconfirmed === 2 && /second OCR pass unavailable/.test(mixedUnavailable.reason) && mixedCalls === 4, `status=${mixedUnavailable.status} calls=${mixedCalls} reason=${mixedUnavailable.reason}`);
    let unavailableCalls = 0;
    const readUnavailable = await verifyReaderLines(
      async () => {
        unavailableCalls++;
        return { ok: false, error: 'reader down' };
      },
      readLines,
      quiet,
    );
    check('screen read: an unavailable check stops and is logged distinctly', readUnavailable.status === 'unavailable' && readUnavailable.confirmed === 0 && readUnavailable.unconfirmed === 3 && unavailableCalls === 2, `calls=${unavailableCalls}`);
    const descOk = describeReader({ ok: true, lines: [{ text: 'Dark Confirm 4821', x: 100, y: 50, w: 200, h: 20 }] }, '1.20', { status: 'confirmed', total: 1, confirmed: 1, unconfirmed: 0, confidence: 0.94, agreement: 0.94, reason: 'ok' });
    check('screen read: describe reports OCR confidence', descOk.includes('Dark Confirm 4821') && descOk.includes('OCR double-checked') && descOk.includes('confidence 0.94'));
    const descBad = describeReader({ ok: true, lines: [] }, '1.20', { status: 'mismatch', total: 1, confirmed: 0, unconfirmed: 1, confidence: 0, agreement: 0.1, reason: 'second OCR pass disagreed' });
    check('screen read: describe says when text is unconfirmed', descBad.includes('could not be confirmed') && !descBad.includes('Dark Confirm 4821'), descBad);
    const lineBox = { text: 'Connect to workspace', x: 100, y: 50, w: 180, h: 18 };
    const splitRow = verifyLine(lineBox, 'Connect to workspace', [
      { text: 'Connect to', words: [{ text: 'Connect', x: 100, y: 50, w: 55, h: 18 }, { text: 'to', x: 160, y: 50, w: 15, h: 18 }] },
      { text: 'workspace', words: [{ text: 'workspace', x: 180, y: 50, w: 75, h: 18 }] },
    ]);
    check('screen read: a row split into two second-pass lines still confirms', splitRow.status === 'confirmed' && splitRow.confidence >= TARGET_CONFIDENCE, splitRow.reason);
    const droppedWord = verifyLine(lineBox, 'Connect workspace', [
      { text: 'Connect workspace', words: [{ text: 'Connect', x: 100, y: 50, w: 55, h: 18 }, { text: 'workspace', x: 180, y: 50, w: 75, h: 18 }] },
    ]);
    check('screen read: a dropped small word still confirms the line', droppedWord.status === 'confirmed' && droppedWord.confidence >= TARGET_CONFIDENCE, droppedWord.reason);
    const shiftedRow = verifyLine(lineBox, 'Connect to workspace', [
      { text: 'Connect to workspace', words: [{ text: 'Connect', x: 600, y: 50, w: 55, h: 18 }, { text: 'to', x: 660, y: 50, w: 15, h: 18 }, { text: 'workspace', x: 680, y: 50, w: 75, h: 18 }] },
    ]);
    check('screen read: line words outside the first line area are rejected', shiftedRow.status === 'mismatch' && /outside the first line area/.test(shiftedRow.reason), shiftedRow.reason);
    const changedRow = verifyLine(lineBox, 'Connect to workspace', [
      { text: 'Different words here', words: [{ text: 'Different', x: 100, y: 50, w: 60, h: 18 }, { text: 'words', x: 165, y: 50, w: 40, h: 18 }, { text: 'here', x: 210, y: 50, w: 30, h: 18 }] },
    ]);
    check('screen read: different line text is rejected', changedRow.status === 'mismatch' && changedRow.confidence < TARGET_CONFIDENCE, changedRow.reason);
    const longLineBox = { text: 'Approve the quarterly regional billing statement and continue', x: 100, y: 50, w: 500, h: 20 };
    const prefixLine = verifyLine(longLineBox, 'Approve', [{ text: 'Approve', words: [{ text: 'Approve', x: 100, y: 50, w: 60, h: 20 }] }]);
    check('screen read: a short prefix does not confirm a long line', prefixLine.status === 'mismatch' && /too little of the line/.test(prefixLine.reason) && prefixLine.confidence < TARGET_CONFIDENCE, prefixLine.reason);
  }

  /* Teach flow phrases */
  check('failure reply is exact', TASK_FAILED_REPLY === 'Sorry, but I was unable to complete your requested task; would you like to teach this task?');
  check('agreement: yes', isAgreementPhrase('yes'));
  check('agreement: yeah', isAgreementPhrase('yeah'));
  check('agreement: sure', isAgreementPhrase('sure'));
  check('agreement: ok', isAgreementPhrase('ok'));
  check('agreement: okay', isAgreementPhrase('okay'));
  check('agreement: I guess', isAgreementPhrase('I guess'));
  check('agreement: yes please', isAgreementPhrase('yes please'));
  check('agreement: no is not agreement', !isAgreementPhrase('no'));
  check('agreement: open notepad is not agreement', !isAgreementPhrase('open notepad'));
  check('agreement: alright then accepts', isAgreementPhrase('alright then'));
  check('agreement: alrighty is not agreement', !isAgreementPhrase('Alrighty.'));
  check('agreement: alright now is not agreement', !isAgreementPhrase('Alright now.'));
  check('agreement: yes open notepad is not agreement', !isAgreementPhrase('yes open notepad'));
  check('agreement: yes go ahead and teach me accepts', isAgreementPhrase('yes go ahead and teach me'));
  check('agreement: alright go ahead and do it accepts', isAgreementPhrase('alright go ahead and do it'));
  check(
    'chatter: alrighty, mhm, alright now and sibling acknowledgements are chatter',
    isChatterPhrase('Alrighty.') &&
      isChatterPhrase('mhm') &&
      isChatterPhrase('Alright now.') &&
      isChatterPhrase('Sure thing.') &&
      isChatterPhrase('Sounds good.') &&
      isChatterPhrase('All righty.') &&
      isChatterPhrase('Mm-hmm.') &&
      isChatterPhrase('Mm-hm.') &&
      isChatterPhrase('Uh-huh.') &&
      isChatterPhrase('Mmhmm.') &&
      isChatterPhrase('Uhhuh.') &&
      isChatterPhrase('Hey Parachute, alrighty.'),
  );
  check(
    'chatter: real commands and labels are not chatter',
    !isChatterPhrase('open notepad') && !isChatterPhrase('projects') && !isChatterPhrase('click on projects') &&
      !isChatterPhrase('double-click') && !isChatterPhrase('right-click'),
  );
      check(
      'planner: alrighty, mhm and sure thing do not click a screen label',
      planCommand('Alrighty.').plan === null &&
        planCommand('mhm').plan === null &&
        planCommand('Sure thing.').plan === null &&
        planCommand('Mm-hmm.').plan === null &&
        planCommand('Uh-huh.').plan === null &&
        planCommand('Hey Parachute, alrighty.').plan === null,
      JSON.stringify(planCommand('Alrighty.')),
    );
  {
    const bare = parseTeachRequest('teach parachute a new task');
    check('teach request: bare', !!bare && bare.task === '');
    const withTask = parseTeachRequest('teach parachute to print my report');
    check('teach request: task', !!withTask && withTask.task === 'print my report');
    const me = parseTeachRequest('teach me how to fill the form');
    check('teach request: teach me how to', !!me && me.task === 'fill the form');
    check('teach request: not a teach command', parseTeachRequest('open notepad') === null);
  }
  check('wait continue phrase', isWaitContinuePhrase('I have Freebuff'));
  check('approve workflow phrase', isApproveWorkflowPhrase('approve this workflow'));
  check('proceed phrase', isProceedPhrase('proceed'));
  check('undo phrase', isUndoPhrase('undo last step'));
  check('record prompt mentions Proceed', RECORD_PROMPT.includes('Please speak or click on the area that needs to be interacted with') && RECORD_PROMPT.includes('Proceed'));
  check('record hint mentions Approve this workflow', RECORD_HINT.includes('Approve this workflow'));

  /* Recording spoken steps */
  {
    const r1 = planToSkillSteps('click Save');
    check('record: click Save', r1.steps.length === 1 && r1.steps[0].op === 'clickText' && r1.steps[0].text === 'save');
    const r2 = planToSkillSteps('type Hello World');
    check('record: type keeps case', r2.steps.length === 1 && r2.steps[0].op === 'type' && r2.steps[0].text === 'Hello World');
    const r3 = planToSkillSteps('press ctrl s');
    check('record: press keys', r3.steps.length === 1 && r3.steps[0].op === 'keys' && r3.steps[0].keys === '^s');
    const r4 = planToSkillSteps('wait 2 seconds');
    check('record: wait', r4.steps.length === 1 && r4.steps[0].op === 'wait' && r4.steps[0].ms === 2000);
    const r5 = planToSkillSteps('verify text Saved');
    check('record: verify text', r5.steps.length === 1 && r5.steps[0].op === 'verifyText' && r5.steps[0].text === 'saved');
    const r6 = planToSkillSteps('open notepad');
    check('record: launch', r6.steps.length === 1 && r6.steps[0].op === 'launch' && r6.steps[0].target === 'notepad');
    const r7 = planToSkillSteps('open example.com');
    check('record: open URL', r7.steps.length === 1 && r7.steps[0].op === 'openUrl' && r7.steps[0].url === 'https://example.com');
    const r8 = planToSkillSteps('say All done now');
    check('record: spoken reply step', r8.steps.length === 1 && r8.steps[0].op === 'say' && r8.steps[0].text === 'All done now');
    const badLaunch = planToSkillSteps('open C:\\temp\\evil.exe');
    check('record: local executable launch is rejected', badLaunch.steps.length === 0 && !!badLaunch.error);
    const bad = planToSkillSteps('lock the computer');
    check('record: unsafe/unsupported action is rejected', bad.steps.length === 0 && !!bad.error);
  }

  /* Skill file import */
  {
    const good = JSON.stringify({
      schema: 1,
      id: 'save-invoice',
      name: 'Save invoice',
      phrases: ['save my invoice', 'finish the invoice'],
      steps: [
        { op: 'clickText', text: 'Save' },
        { op: 'wait', ms: 500 },
        { op: 'verifyText', text: 'Saved' },
      ],
    });
    const parsed = parseSkillJson('Here is the skill:\n```json\n' + good + '\n```\nThanks!');
    check('skill import: fenced JSON is accepted', parsed.ok && parsed.skill.id === 'save-invoice' && parsed.skill.steps.length === 3);
    check(
      'skill import: source is marked imported',
      parsed.ok && parsed.skill.source === 'imported',
    );
    const alias = parseSkillJson('{"name":"Click alias","steps":[{"op":"click","text":"Save"}]}');
    check('skill import: click alias becomes clickText', alias.ok && alias.skill.steps[0].op === 'clickText' && alias.skill.phrases.length === 1);
    const badOp = parseSkillJson('{"name":"Bad","steps":[{"op":"runShell","cmd":"whoami"}]}');
    check('skill import: unknown op is rejected', !badOp.ok && /unsupported/i.test(badOp.error));
    const noSteps = parseSkillJson('{"name":"Empty","steps":[]}');
    check('skill import: empty steps are rejected', !noSteps.ok);
    const badUrl = parseSkillJson('{"name":"Bad URL","steps":[{"op":"openUrl","url":"file:///C:/Windows"}]}');
    check('skill import: non-web URL is rejected', !badUrl.ok);
    const badSchema = parseSkillJson('{"schema":true,"name":"Bad schema","steps":[{"op":"wait","ms":10}]}');
    check('skill import: non-numeric schema is rejected', !badSchema.ok && /unsupported skill schema/i.test(badSchema.error));
    const badId = parseSkillJson('{"id":"../../evil","name":"Bad id","steps":[{"op":"wait","ms":10}]}');
    check('skill import: unsafe id is sanitized', badId.ok && !badId.skill.id.includes('/') && !badId.skill.id.includes('..'));
    const notJson = parseSkillJson('just some words, no skill here');
    check('skill import: plain text is rejected', !notJson.ok);
    const badLaunch = parseSkillJson('{"name":"Bad launch","steps":[{"op":"launch","target":"C:\\\\Windows\\\\System32\\\\calc.exe"}]}');
    check('skill import: local executable launch target is rejected', !badLaunch.ok && /not allowed/i.test(badLaunch.error));
    const badProto = parseSkillJson('{"name":"Bad proto","steps":[{"op":"launch","target":"javascript:alert(1)"}]}');
    check('skill import: script URL launch target is rejected', !badProto.ok);
    const goodLaunch = parseSkillJson('{"name":"Good launch","steps":[{"op":"launch","target":"notepad"},{"op":"openUrl","url":"https://example.com"}]}');
    check('skill import: built-in app and https URL launch targets are accepted', goodLaunch.ok);
    const badKeys = parseSkillJson('{"name":"Bad keys","steps":[{"op":"keys","keys":""}]}');
    check('skill import: empty keys step is rejected', !badKeys.ok);
    const badMs = parseSkillJson('{"name":"Bad wait","steps":[{"op":"wait","ms":-5}]}');
    check('skill import: negative wait is rejected', !badMs.ok);
  }

  /* Freebuff template and draft */
  {
    const skill: Skill = {
      schema: 1,
      id: 'existing-skill',
      name: 'Existing skill',
      phrases: ['do existing'],
      steps: [{ op: 'say', text: 'Done.' }],
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
      source: 'local',
    };
    const draft = makeDraft('print my report', [skill]);
    draft.steps.push({ op: 'clickText', text: 'Save' }, { op: 'verifyText', text: 'Saved' });
    const dir = 'C:\\Users\\demo\\AppData\\Roaming\\Parachute\\skills';
    const prompt = buildFreebuffPrompt(draft, [skill], dir);
    check(
      'template starts with /mission and a space after the n',
      prompt.startsWith('/mission ') && prompt[8] === ' ' && prompt.slice(0, 9) === MISSION_PREFIX,
    );
    check(
      'mission line points to the GitHub guide and exact target path',
      prompt.split('\n')[0].includes(FREEBUFF_SKILLS_GUIDE_URL) && prompt.split('\n')[0].includes(skillFilePath(dir, draft.id)),
    );
    check('template has exactly one /mission command', (prompt.match(/\/mission\b/g) || []).length === 1);
    check(
      'copy heading stays exact for the popup and teach window',
      COPY_INSTRUCTION === 'Copy this text into a new chat on Freebuff, answer all its questions as thoroughly as possible.',
    );
    check('template includes recorded steps', prompt.includes('Click text "Save"') && prompt.includes('Verify text "Saved"'));
    check('template includes schema and allowed steps', prompt.includes('"schema": 1') && prompt.includes('"op":"verifyText"') && prompt.includes('"op":"clickText"'));
    check('template lists existing skills', prompt.includes('existing-skill'));
    check('template tells Freebuff to read the GitHub skill-writing guide', prompt.includes(FREEBUFF_SKILLS_GUIDE_URL));
    check('template gives Freebuff the exact absolute skill file path', prompt.includes(skillFilePath(dir, draft.id)) && prompt.includes('Skills folder: ' + dir));
    check('template asks Freebuff to write the file directly and not paste JSON back', prompt.includes('Write one valid Parachute skill JSON file to this exact path') && prompt.includes('Do not paste the JSON back to me'));
    check('skill file path joins folder and id with a Windows separator', skillFilePath(dir, 'save-invoice') === dir + '\\save-invoice.json');
    const fallbackPrompt = buildFreebuffPrompt(draft, [skill]);
    check('template fallback shows the standard Parachute skills folder', fallbackPrompt.includes('%APPDATA%\\Parachute\\skills'));
    const announceOne = skillChangeAnnouncement([{ ...skill, id: 'new-skill', name: 'New Skill', phrases: ['run new skill'] }], []);
    check('audio announcement: one new skill', announceOne === 'New skill added: New Skill. Say run new skill to run it.');
    const announceMany = skillChangeAnnouncement([
      { ...skill, id: 'a', name: 'Alpha', phrases: ['run alpha'] },
      { ...skill, id: 'a', name: 'Alpha', phrases: ['run alpha'] },
      { ...skill, id: 'b', name: 'Beta', phrases: ['run beta'] },
    ], []);
    check('audio announcement: multiple new skills are deduplicated and counted once', announceMany === '2 new skills added: Alpha, Beta.');
    const announceUpdated = skillChangeAnnouncement([], [{ ...skill, id: 'new-skill', name: 'New Skill', phrases: ['run new skill'] }]);
    check('audio announcement: one updated skill', announceUpdated === 'Skill updated: New Skill. Say run new skill to run it.');
    check('audio announcement: empty change is silent', skillChangeAnnouncement([], []) === '');
    const saved = draftToSkill(draft);
    check('draft becomes a local skill', saved.schema === 1 && saved.id === draft.id && saved.source === 'local' && saved.steps.length === 2);
    check(
      'default draft has a phrase and id',
      !!draft.id && draft.phrases.length === 1 && draft.phrases[0] === 'print my report',
    );
    const extra = JSON.stringify({
      schema: 1,
      id: 'bad',
      name: 'Bad',
      phrases: ['bad'],
      steps: [{ op: 'say', text: 'x' }, { op: 'type', text: 'y' }],
    });
    const parsedExtra = parseSkillJson(extra);
    check('skill import: extra fields are tolerated', parsedExtra.ok && parsedExtra.skill.steps.length === 2);
  }

  /* Stop, pause, quit phrases */
  check('stop', isStopPhrase('Stop.'));
  check('stop it', isStopPhrase('stop it'));
  check('cancel that', isStopPhrase('cancel that'));
  check('stop listening is not stop', !isStopPhrase('stop listening'));
  check('pause listening', isPauseListenPhrase('stop listening'));
  check('start listening', isResumeListenPhrase('start listening'));
  check('resume listening', isResumeListenPhrase('resume listening'));
  check('stop listening is a pause phrase', isPauseListenPhrase('stop listening'));
  check('quit parachute', isQuitPhrase('quit parachute'));
  check('close is not quit', !isQuitPhrase('close'));
  check('step label', stepLabel({ kind: 'screen', action: 'click', query: 'save' }) === 'Clicking "save"');
  check('step label verify', stepLabel({ kind: 'screen', action: 'verify', query: 'saved' }) === 'Verifying "saved"');

  /* Speech transcripts, microphone choice and audio helpers */
  check('speech: click with a trailing period', screen('Click Save.', 'click', 'save'));
  check("speech: what's on my screen with a question mark", screen("What's on my screen?", 'describe'));
  check('speech: find with a trailing period', screen('Find Confirm Billing.', 'locate', 'confirm billing'));
  check('speech: pause listening with a trailing period', isPauseListenPhrase('Pause listening.'));
  {
    const st = steps('Open Notepad then type "Hello World".');
    const last = st[st.length - 1];
    check(
      'speech: chained command with quoted text and a period',
      st.length >= 3 && !!last && last.kind === 'native' && last.cmd.op === 'type' && last.cmd.text === 'Hello World',
    );
  }
  check('speech: transcript cleanup removes blank audio tags', cleanTranscript('  [BLANK_AUDIO]  Click   Save.\n') === 'Click Save.');
  check(
    'speech: short silence hallucination is ignored',
    isLikelySpeechNoise('Thank you.', 1400) && !isLikelySpeechNoise('Pause listening.', 900),
  );
  check('voice: virtual input is detected', isVirtualMicLabel('Microphone (Steam Streaming Microphone)') && !isVirtualMicLabel('Microphone Array (Realtek(R) Audio)'));
  {
    const devices = [
      { deviceId: 'default', label: 'Default - Microphone (Steam Streaming Microphone)' },
      { deviceId: 'communications', label: 'Communications - Microphone (Steam Streaming Microphone)' },
      { deviceId: 'steam', label: 'Microphone (Steam Streaming Microphone)' },
      { deviceId: 'array', label: 'Microphone Array (Realtek(R) Audio)' },
      { deviceId: 'usb', label: 'USB Microphone' },
    ];
    check('voice: physical microphone is chosen over Steam Streaming Microphone', choosePhysicalMicrophone(devices)?.deviceId === 'array');
    check('voice: preferred microphone wins when it is physical', choosePhysicalMicrophone(devices, 'usb')?.deviceId === 'usb');
    check('voice: preferred virtual microphone is ignored', choosePhysicalMicrophone(devices, 'steam')?.deviceId === 'array');
  }
  {
    const list = pickableMicrophones([
      { deviceId: 'default', label: 'Default - Microphone Array (Realtek(R) Audio)' },
      { deviceId: 'communications', label: 'Communications - Microphone Array (Realtek(R) Audio)' },
      { deviceId: 'steam', label: 'Microphone (Steam Streaming Microphone)' },
      { deviceId: 'array', label: 'Default - Microphone Array (Realtek(R) Audio)' },
      { deviceId: 'usb', label: 'USB Microphone' },
      { deviceId: 'array', label: 'Duplicate Microphone' },
    ]);
    check(
      'voice: picker lists physical microphones first and removes pseudo devices',
      list.length === 3 &&
        list[0].deviceId === 'array' &&
        list[0].label === 'Microphone Array (Realtek(R) Audio)' &&
        list[1].deviceId === 'usb' &&
        list[2].deviceId === 'steam' &&
        list[2].label === 'Microphone (Steam Streaming Microphone)',
    );
  }
  check('voice: label strips Windows Default prefix', formatMicLabel('Default - Microphone Array (Realtek(R) Audio)') === 'Microphone Array (Realtek(R) Audio)');
  check('voice: blocked microphone explains how to fix it', /Allow it in Windows Settings/.test(micErrorMessage({ name: 'NotAllowedError' })));
  {
    const wav = encodeWav(new Float32Array([0, 0.5, -0.5]), SPEECH_SAMPLE_RATE);
    const view = new DataView(wav.buffer, wav.byteOffset, wav.byteLength);
    const tag = (offset: number, length: number) => String.fromCharCode(...wav.slice(offset, offset + length));
    check(
      'voice: WAV is 16 kHz mono 16-bit PCM',
      tag(0, 4) === 'RIFF' && tag(8, 4) === 'WAVE' && view.getUint16(22, true) === 1 && view.getUint32(24, true) === 16000 && view.getUint16(34, true) === 16 && view.getUint32(40, true) === 6,
    );
  }
  {
    const down = resamplePcm(new Float32Array(4800).fill(0.25), 48000);
    check('voice: 48 kHz audio downsamples to 16 kHz', down.length === 1600 && Math.abs(down[0] - 0.25) < 0.0001);
  }
  {
    const segmenter = new VoiceSegmenter();
    const quiet = new Float32Array(320).fill(0.001);
    const speech = new Float32Array(320).fill(0.12);
    let segment = null;
    for (let i = 0; i < 15 && !segment; i++) segment = segmenter.push(quiet);
    for (let i = 0; i < 20 && !segment; i++) segment = segmenter.push(speech);
    let sawSpeaking = segmenter.speaking;
    for (let i = 0; i < 40 && !segment; i++) segment = segmenter.push(quiet);
    check(
      'voice: speech detector captures a spoken phrase and ends on silence',
      sawSpeaking && !!segment && segment.voicedMs >= 380 && segment.durationMs >= 1200 && segment.samples.length > 0 && !segmenter.speaking,
    );
  }
  {
    const segmenter = new VoiceSegmenter();
    const quiet = new Float32Array(320).fill(0.001);
    const speech = new Float32Array(320).fill(0.12);
    let segment = null;
    for (let i = 0; i < 15 && !segment; i++) segment = segmenter.push(quiet);
    for (let i = 0; i < 10 && !segment; i++) segment = segmenter.push(speech);
    const started = segmenter.speaking;
    for (let i = 0; i < 40 && !segment; i++) segment = segmenter.push(quiet);
    check('voice: speech detector keeps short commands like "quit"', started && !!segment && segment.voicedMs >= 180 && segment.voicedMs < 300);
  }
  {
    const segmenter = new VoiceSegmenter();
    const noise = new Float32Array(320).fill(0.04);
    let segment = null;
    for (let i = 0; i < 300 && !segment; i++) segment = segmenter.push(noise);
    check('voice: steady background noise does not trigger speech', segment === null && !segmenter.speaking);
  }
  {
    const segmenter = new VoiceSegmenter();
    const quiet = new Float32Array(320).fill(0.001);
    const loudNoise = new Float32Array(320).fill(0.05);
    for (let i = 0; i < 15; i++) segmenter.push(quiet);
    let event = null;
    for (let i = 0; i < 700 && !event; i++) event = segmenter.push(loudNoise);
    let spokeLater = segmenter.speaking;
    for (let i = 0; i < 300 && !event; i++) {
      event = segmenter.push(loudNoise);
      if (segmenter.speaking) spokeLater = true;
    }
    check('voice: sudden steady noise is rejected and re-learned', event === null && !spokeLater);
  }

  /* Flexible commands, site workflows and screen-label shortcuts */
  {
    const wikiClick = first('click on wiki');
    check(
      'flexible click: click on wiki tries a screen link then opens Wikipedia',
      !!wikiClick && wikiClick.kind === 'smartClick' && wikiClick.query === 'wiki' && wikiClick.fallbackLaunch === 'wikipedia',
    );
    check('flexible go to: go to wiki opens Wikipedia', native('go to wiki', 'launch', (c) => c.target === 'wikipedia'));
    check('flexible open: open wiki opens Wikipedia', native('open wiki', 'launch', (c) => c.target === 'wikipedia'));
    check('flexible go to: go to GitHub opens GitHub', native('go to github', 'launch', (c) => c.target === 'github'));
    const yt = steps('go to youtube and search for zebras');
    check(
      'youtube workflow: opens zebra search results',
      yt.length >= 2 &&
        yt[0].kind === 'native' &&
        yt[0].cmd.op === 'launch' &&
        yt[0].cmd.target === 'https://www.youtube.com/results?search_query=zebras',
    );
    check(
      'youtube workflow: circles the matching zebra result after results load',
      yt.length >= 2 && yt[1].kind === 'screen' && yt[1].action === 'circle' && yt[1].query === 'zebras' && (yt[1].holdMs ?? 0) >= 3000 && (yt[1].timeoutMs ?? 0) >= 5000,
    );
    for (const phrase of ['search for zebras on youtube', 'search youtube for zebras', 'find zebras on youtube']) {
      const ss = steps(phrase);
      check(
        `site search: ${phrase}`,
        ss.length >= 2 &&
          ss[0].kind === 'native' &&
          ss[0].cmd.op === 'launch' &&
          ss[0].cmd.target === 'https://www.youtube.com/results?search_query=zebras' &&
          ss[1].kind === 'screen' &&
          ss[1].action === 'circle',
      );
    }
    const gh = steps('go to github and search for react');
    check(
      'site search: GitHub search opens results',
      gh.length === 1 && gh[0].kind === 'native' && gh[0].cmd.op === 'launch' && gh[0].cmd.target === 'https://github.com/search?q=react',
    );
    const bare = planCommand('projects');
    check(
      'screen label: saying projects makes a click on projects plan',
      !!bare.plan && bare.confidence >= COMMAND_CONFIDENCE && bare.plan.steps[0].kind === 'smartClick' && bare.plan.steps[0].query === 'projects',
    );
    const goProj = first('go to projects');
    check('screen label: go to projects clicks the on-screen label', !!goProj && goProj.kind === 'smartClick' && goProj.query === 'projects');
    const openProj = first('open projects');
    check(
      'screen label: open projects tries the screen first and keeps a launch fallback',
      !!openProj && openProj.kind === 'smartClick' && openProj.query === 'projects' && openProj.fallbackLaunch === 'projects',
    );
    check('screen label: buildPlan still rejects a sentence', buildPlan('make me a sandwich') === null);
    check('site table: wiki alias resolves to Wikipedia', findSite('wiki')?.id === 'wikipedia' && !!siteSearchUrl(findSite('youtube')!, 'zebras'));
  }

  /* Speech self-repair: homophones, site names and screen vocabulary */
  {
    check('transcript fix: clique on wiki becomes click on wiki', correctTranscript('Clique on wiki.').text === 'click on wiki.');
    check('transcript fix: quick on wiki becomes click on wiki', correctTranscript('Quick on wiki').text === 'click on wiki');
    check('transcript fix: go too git hub becomes go to github', correctTranscript('Go too git hub').text === 'go to github');
    check('transcript fix: open you tube becomes open youtube', correctTranscript('Open you tube').text.toLowerCase() === 'open youtube');
    check('transcript fix: write click Save becomes right click Save', correctTranscript('write click Save').text === 'right click Save');
    check('transcript fix: click on wicky becomes click on wiki', correctTranscript('click on wicky').text === 'click on wiki');
    check('transcript fix: clean phrase is unchanged', correctTranscript('search for zebras').text === 'search for zebras');
    check('transcript fix: already-correct screen question is unchanged', correctTranscript("What's on my screen?").text === "What's on my screen?");
    check('transcript fix: clique and click share a sound code', phoneticKey('clique') === phoneticKey('click'));
    check('transcript fix: spell similarity accepts zebres and zebras', spellSimilarity('zebres', 'zebras') >= 0.82);
    check('transcript fix: short distinct words are not sound-alikes in spelling', spellSimilarity('safe', 'save') < 0.82 && spellSimilarity('email', 'gmail') < 0.82);
    check('transcript fix: go to youtub repairs a site typo', correctTranscript('go to youtub').text === 'go to youtube');
    check('transcript fix: open githb repairs a site typo', correctTranscript('open githb').text === 'open github');
    check('transcript fix: play jazz on youtub repairs the site name', correctTranscript('play jazz on youtub').text === 'play jazz on youtube');
    check('transcript fix: search for zebras on youtub repairs the site name', correctTranscript('search for zebras on youtub').text === 'search for zebras on youtube');
    check('transcript fix: scrol down repairs to scroll down', correctTranscript('scrol down').text === 'scroll down');
    check('transcript fix: clcik on save repairs to click on save', correctTranscript('clcik on save').text === 'click on save');
    check('transcript fix: screenshot is not rewritten to shot', correctTranscript('screenshot').text === 'screenshot');
    const fillerClick = correctTranscript('click, hold on projects.');
    check(
      'transcript fix: filler hold on after click is removed',
      fillerClick.text === 'click projects.' && fillerClick.fixes.includes('filler'),
      `${fillerClick.text} [${fillerClick.fixes.join(', ')}]`,
    );
    check(
      'transcript fix: cleaned filler click builds a screen plan',
      first(fillerClick.text)?.kind === 'screen' && (first(fillerClick.text) as { query?: string })?.query === 'projects',
      JSON.stringify(first(fillerClick.text)),
    );
    const leadFiller = correctTranscript('Hey Parachute, can you click, hold on projects.');
    check(
      'transcript fix: filler removal works after a wake word and polite lead-in',
      leadFiller.text === 'Hey Parachute, can you click projects.' && leadFiller.fixes.includes('filler'),
      leadFiller.text,
    );
    const chainFiller = correctTranscript('open notepad then click, um, projects.');
    check(
      'transcript fix: filler removal works inside a chained command',
      chainFiller.text === 'open notepad then click projects.' && chainFiller.fixes.includes('filler'),
      chainFiller.text,
    );
    check(
      'transcript fix: a real Hold On label is not stripped without a pause comma',
      correctTranscript('click Hold On button').text === 'click Hold On button' &&
        correctTranscript('click, hold on button').text === 'click, hold on button',
    );
    check(
      'transcript fix: comma after click is ignored by the planner',
      first('click, projects.')?.kind === 'screen' && (first('click, projects.') as { query?: string })?.query === 'projects',
      JSON.stringify(first('click, projects.')),
    );
    check(
      'transcript fix: standalone hold on and wait commands stay unchanged',
      correctTranscript('hold on').text === 'hold on' && isStopPhrase('hold on') && correctTranscript('wait 2 seconds').text === 'wait 2 seconds',
    );
    const falseFriends = ['pull requests', 'readme', 'safe', 'saved', 'privacy', 'previous', 'watch later', 'email', 'whether', 'search for amazing', 'click on amazing', 'find amazing'];
    for (const phrase of falseFriends) {
      check(`transcript fix: keeps real phrase "${phrase}" unchanged`, correctTranscript(phrase).text === phrase, correctTranscript(phrase).text);
    }
    const ctxFix = repairTranscriptWithContext('click on projecs', { accessibleNames: ['Projects'] });
    check('transcript fix: screen vocabulary repairs a misheard target', ctxFix.text === 'click on Projects' && ctxFix.changed, ctxFix.text);
    const ocrFix = correctTranscript('click on zebres', { ocrLines: ['Zebras', 'National Geographic'] });
    check('transcript fix: OCR words repair a misheard label', ocrFix.text === 'click on Zebras' && ocrFix.changed, ocrFix.text);
    const ctxSearch = correctTranscript('go to youtube and search for zebres', { ocrLines: ['Zebras'] });
    check('transcript fix: screen words repair only the query in a site search', ctxSearch.text === 'go to youtube and search for Zebras' && ctxSearch.changed, ctxSearch.text);
    const ctxSiteSearch = repairTranscriptWithContext('search for zebres on youtube', { accessibleNames: ['Zebras'] });
    check('transcript fix: site search query is repaired and the site stays', ctxSiteSearch.text === 'search for Zebras on youtube', ctxSiteSearch.text);
    const siteArg = repairTranscriptWithContext('search for amazing', { accessibleNames: ['Amazon'] });
    check('transcript fix: context does not turn a search argument into a site name', siteArg.text === 'search for amazing', siteArg.text);
    const wrongTarget = repairTranscriptWithContext('make me a sandwich', { accessibleNames: ['Projects'] });
    check('transcript fix: unrelated sentence is not rewritten from screen words', wrongTarget.text === 'make me a sandwich');
    const zFix = correctTranscript('Go to youtube and search for z-bros.');
    const zSteps = steps(zFix.text);
    check(
      'transcript fix: z-bros in a search query repairs to zebras',
      zFix.text === 'Go to youtube and search for zebras.' && zFix.changed,
      zFix.text,
    );
    check(
      'transcript fix: repaired zebra query opens YouTube results and circles zebras',
      zSteps[0]?.kind === 'native' &&
        zSteps[0].cmd.op === 'launch' &&
        zSteps[0].cmd.target === 'https://www.youtube.com/results?search_query=zebras' &&
        zSteps.some((s) => s.kind === 'screen' && s.action === 'circle' && s.query === 'zebras'),
      JSON.stringify(zSteps),
    );
    check(
      'transcript fix: other zebra mishearings and zee bros repair in a search query',
      correctTranscript('search for z bros').text === 'search for zebras' &&
        correctTranscript('search for zebros on youtube').text === 'search for zebras on youtube' &&
        correctTranscript('go to youtube and search for zee bros').text === 'go to youtube and search for zebras',
      correctTranscript('search for zebros on youtube').text,
    );
    check('transcript fix: z-bros outside a search query is not changed', correctTranscript('click on z-bros').text === 'click on z-bros');
    check(
      'transcript fix: repaired command builds a real plan',
      !!buildPlan(correctTranscript('Clique on wiki.').text) && buildPlan(correctTranscript('Clique on wiki.').text)?.steps[0].kind === 'smartClick',
    );
  }

  /* OCR + accessibility target fusion */
  {
    const ocrLines = [
      {
        text: 'Projects',
        x: 400,
        y: 120,
        w: 70,
        h: 20,
        words: [{ text: 'Projects', x: 400, y: 120, w: 70, h: 20 }],
      },
      {
        text: 'Save',
        x: 900,
        y: 700,
        w: 40,
        h: 20,
        words: [{ text: 'Save', x: 900, y: 700, w: 40, h: 20 }],
      },
    ];
    const links: UiaElement[] = [
      { name: 'Projects', role: 'link', x: 398, y: 118, w: 76, h: 26, enabled: true },
      { name: 'Wikipedia The Free Encyclopedia', role: 'link', x: 90, y: 100, w: 140, h: 38, enabled: true },
      { name: 'Save', role: 'button', x: 1100, y: 700, w: 60, h: 28, enabled: false },
    ];
    const both = chooseTarget('projects', ocrLines, links, 'click');
    check(
      'targets: OCR and accessibility at the same place agree',
      !!both.hit && both.source === 'both' && both.role === 'link' && both.confidence >= TARGET_CONFIDENCE && !!both.ocrHit,
      `${both.source} ${both.reason}`,
    );
    check(
      'targets: fused match uses the control box',
      both.hit?.x === 398 && both.hit?.y === 118 && both.hit?.w === 76 && both.hit?.h === 26,
    );
    const uiaOnly = chooseTarget('projects', [], links, 'click');
    check(
      'targets: accessible link works when OCR misses the label',
      !!uiaOnly.hit && uiaOnly.source === 'uia' && uiaOnly.role === 'link' && uiaOnly.hit.text === 'Projects',
      uiaOnly.reason,
    );
    const ocrOnly = chooseTarget('Save', ocrLines, [], 'click');
    check('targets: OCR still works alone', !!ocrOnly.hit && ocrOnly.source === 'ocr' && ocrOnly.hit.text === 'Save');
    const disabled = chooseTarget('Save', [], links, 'click');
    check('targets: disabled accessible button is rejected', disabled.hit === null && disabled.confidence < TARGET_CONFIDENCE);
    const hidden = chooseTarget('Projects', [], [{ ...links[0], offscreen: true }], 'click');
    check('targets: offscreen accessible link is rejected', hidden.hit === null);
    const moved = chooseTarget('projects', ocrLines, [{ name: 'Projects', role: 'link', x: 1200, y: 400, w: 80, h: 26, enabled: true }], 'click');
    check('targets: click prefers an exact accessible control over a different OCR hit', moved.source === 'uia' && moved.hit?.x === 1200);
    const partial = chooseTarget('the free encyclopedia', [], links, 'click');
    check('targets: words inside a longer accessible name match with a penalty', !!partial.hit && partial.confidence >= TARGET_CONFIDENCE && partial.confidence < 1);
    const chatterTarget = chooseTarget(
      'Alrighty',
      [],
      [{ name: 'Toggle right panel', role: 'button', x: 700, y: 10, w: 30, h: 24, enabled: true }],
      'click',
    );
    check(
      'targets: a filler word does not match part of a button name',
      chatterTarget.hit === null && labelSimilarity('alrighty', 'Toggle right panel') < TARGET_CONFIDENCE,
      `${chatterTarget.confidence.toFixed(2)} ${chatterTarget.reason}`,
    );
    check('targets: label similarity accepts a zebra video title', labelSimilarity('zebras', 'Zebras - National Geographic') >= TARGET_CONFIDENCE);
    const ytSearchBox = [
      { text: 'zebras', x: 652, y: 108, w: 47, h: 12, words: [{ text: 'zebras', x: 652, y: 108, w: 47, h: 12 }] },
    ];
    const ytResults: UiaElement[] = [
      { name: 'Zebras for Kids: Learn all About Zebras - FreeSchool 3 minutes, 31 seconds', role: 'link', x: 963, y: 215, w: 415, h: 26, enabled: true },
      { name: 'zebras - YouTube - Memory usage - 677 MB', role: 'tab', x: 28, y: 0, w: 256, h: 41, enabled: true },
    ];
    const circlePick = chooseTarget('zebras', ytSearchBox, ytResults, 'circle');
    check(
      'targets: circle prefers a zebra video link over the search box word',
      !!circlePick.hit &&
        circlePick.source === 'uia' &&
        circlePick.role === 'link' &&
        /^Zebras for Kids/.test(circlePick.hit.text) &&
        circlePick.hit.x === 963,
      `${circlePick.source} ${circlePick.reason}`,
    );
    const ytTitleLine = {
      text: 'Zebras for Kids: Learn all About Zebras - FreeSchool',
      x: 964,
      y: 220,
      w: 413,
      h: 14,
      words: [{ text: 'Zebras', x: 964, y: 220, w: 48, h: 14 }],
    };
    const circleOcrPick = chooseTarget('zebras', [...ytSearchBox, ytTitleLine], [], 'circle');
    check(
      'targets: circle OCR fallback picks a result title line over the search box word',
      !!circleOcrPick.hit &&
        circleOcrPick.source === 'ocr' &&
        /^Zebras for Kids/.test(circleOcrPick.hit.text) &&
        circleOcrPick.hit.x === 964 &&
        circleOcrPick.confidence >= TARGET_CONFIDENCE,
      `${circleOcrPick.source} ${circleOcrPick.hit?.text ?? ''} ${circleOcrPick.confidence.toFixed(2)}`,
    );
    const ytDescriptionLine = {
      text: 'Discover the unique adaptations and behaviors of African zebras, from their stripes to their herds.',
      x: 964,
      y: 310,
      w: 420,
      h: 12,
    };
    const circleWithDesc = chooseTarget('zebras', [...ytSearchBox, ytDescriptionLine, ytTitleLine], [], 'circle');
    check(
      'targets: circle OCR fallback prefers a result title over a long description line',
      !!circleWithDesc.hit && circleWithDesc.source === 'ocr' && /^Zebras for Kids/.test(circleWithDesc.hit.text),
      `${circleWithDesc.source} ${circleWithDesc.hit?.text ?? 'none'} ${circleWithDesc.confidence.toFixed(2)}`,
    );
    const circleOnlyDesc = chooseTarget('zebras', [...ytSearchBox, ytDescriptionLine], [], 'circle');
    check(
      'targets: circle OCR fallback never circles only the search box word or a description',
      circleOnlyDesc.hit === null && circleOnlyDesc.ocrHit === null,
      `${circleOnlyDesc.source} ${circleOnlyDesc.reason}`,
    );
    const noLinksUia: UiaElement[] = [
      { name: 'zebras', role: 'edit', x: 650, y: 105, w: 250, h: 26, enabled: true },
      { name: 'zebras - YouTube', role: 'tab', x: 28, y: 0, w: 256, h: 41, enabled: true },
      { name: 'Search', role: 'button', x: 905, y: 105, w: 34, h: 26, enabled: true },
    ];
    const circleNoLinkPick = chooseTarget('zebras', [...ytSearchBox, ytDescriptionLine, ytTitleLine], noLinksUia, 'circle');
    check(
      'targets: circle without an accessible result link picks the OCR title, not a text field or tab',
      !!circleNoLinkPick.hit &&
        circleNoLinkPick.source === 'ocr' &&
        /^Zebras for Kids/.test(circleNoLinkPick.hit.text) &&
        circleNoLinkPick.hit.x === 964,
      `${circleNoLinkPick.source} ${circleNoLinkPick.hit?.text ?? 'none'} ${circleNoLinkPick.reason}`,
    );
    const matchingButtonUia: UiaElement[] = [
      { name: 'Zebras for Kids: Learn all About Zebras - FreeSchool', role: 'button', x: 900, y: 500, w: 520, h: 40, enabled: true },
      { name: 'zebras', role: 'edit', x: 650, y: 105, w: 250, h: 26, enabled: true },
    ];
    const circleButtonFallback = chooseTarget('zebras', [...ytSearchBox, ytTitleLine], matchingButtonUia, 'circle');
    check(
      'targets: circle ignores a matching button when no accessible result link exists',
      !!circleButtonFallback.hit && circleButtonFallback.source === 'ocr' && /^Zebras for Kids/.test(circleButtonFallback.hit.text),
      `${circleButtonFallback.source} role=${circleButtonFallback.role ?? 'none'} ${circleButtonFallback.hit?.text ?? 'none'}`,
    );
    const circleSingular = chooseTarget('zebra', [...ytSearchBox, ytTitleLine], [], 'circle');
    check(
      'targets: circle OCR fallback matches a singular query against a plural title',
      !!circleSingular.hit && circleSingular.source === 'ocr' && /^Zebras for Kids/.test(circleSingular.hit.text),
      `${circleSingular.source} ${circleSingular.hit?.text ?? 'none'} ${circleSingular.confidence.toFixed(2)}`,
    );
    const nested: UiaElement[] = [
      { name: 'Card', role: 'link', x: 100, y: 100, w: 500, h: 300 },
      { name: 'Play', role: 'button', x: 120, y: 120, w: 40, h: 40 },
    ];
    check('targets: click point prefers the smallest accessible control', uiaElementAtPoint(nested, 130, 130)?.name === 'Play');
  }

  /* Popup DOM checks */
  if (typeof document !== 'undefined') {
    const pop = document.querySelector('[data-pa="popup"]');
    check('DOM popup rendered', !!pop);
    check('DOM status element', !!document.querySelector('[data-pa="popup.status"]'));
    check('DOM no text inputs (voice only)', document.querySelectorAll('input, textarea, [contenteditable="true"]').length === 0);
    check('DOM no video or screen feed', document.querySelectorAll('video, canvas, iframe').length === 0);
    check('DOM OCR indicator', !!document.querySelector('[data-pa="popup.reader"]'));
    check('DOM microphone level meter', !!document.querySelector('[data-pa="popup.mic"]'));
    check('DOM microphone picker button', !!document.querySelector('[data-pa="popup.micPicker"]'));
    check('DOM teach stage attribute', (pop as HTMLElement | null)?.dataset.teach === 'idle');
  }

  let failed = 0;
  for (const r of results) {
    if (!r.ok) failed++;
    console.log(`[selftest] ${r.ok ? 'ok' : 'FAIL'} ${r.name}${r.detail ? ` — ${r.detail}` : ''}`);
  }
  console.log(`[selftest] ${results.length - failed}/${results.length} checks passed`);
  console.log(failed ? `SELFTEST_FAIL ${failed} failed` : 'SELFTEST_PASS');
  return failed === 0;
}
