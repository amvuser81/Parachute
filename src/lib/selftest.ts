import {
  buildPlan,
  isPauseListenPhrase,
  isQuitPhrase,
  isResumeListenPhrase,
  isStopPhrase,
  stepLabel,
  type Step,
} from './agent';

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
    check('chain waits longer after opening an app', !!gap && gap.kind === 'wait' && gap.ms >= 800);
    const st2 = steps('find Save then click it');
    check(
      'chain: find Save then click it',
      st2.length === 3 && st2[0].kind === 'screen' && st2[0].action === 'locate' && st2[2].kind === 'clickLast',
    );
  }
  check('unknown phrase returns no plan', buildPlan('make me a sandwich') === null);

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

  /* Popup DOM checks */
  if (typeof document !== 'undefined') {
    const pop = document.querySelector('[data-pa="popup"]');
    check('DOM popup rendered', !!pop);
    check('DOM status element', !!document.querySelector('[data-pa="popup.status"]'));
    check('DOM no text inputs (voice only)', document.querySelectorAll('input, textarea, [contenteditable="true"]').length === 0);
    check('DOM no video or screen feed', document.querySelectorAll('video, canvas, iframe').length === 0);
    check('DOM OCR indicator', !!document.querySelector('[data-pa="popup.reader"]'));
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
