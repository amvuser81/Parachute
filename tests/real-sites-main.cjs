/* Real-website checks. Run through tests/real-sites-e2e.mjs so the guarded hooks,
   isolated Chrome profile, and local control server are active. */

const fs = require('fs');
const os = require('os');
const path = require('path');
const { execFileSync } = require('child_process');
const { BrowserWindow } = require('electron');

const FAIL_REPLY =
  'Sorry, but I was unable to complete your requested task; would you like to teach this task?';
const SCREENSHOT = process.env.PA_REAL_SCREENSHOT || path.join(os.tmpdir(), 'pa-real-circle.png');
const SCREENSHOT_OCR = process.env.PA_REAL_SCREENSHOT_OCR || path.join(os.tmpdir(), 'pa-real-circle-ocr.png');
const SCREENSHOT_NOLINKS = process.env.PA_REAL_SCREENSHOT_NOLINKS || path.join(os.tmpdir(), 'pa-real-circle-nolinks.png');
const GH_REPO = 'https://github.com/microsoft/vscode';
const WIKI_PAGE = 'https://en.wikipedia.org/wiki/Zebra';

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const norm = (s) =>
  String(s || '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();

let passed = 0;
let failed = 0;
const failures = [];

function check(name, ok, detail) {
  let note = '';
  if (detail !== undefined) {
    try {
      note = ' :: ' + (typeof detail === 'string' ? detail : JSON.stringify(detail)).slice(0, 500);
    } catch (_err) {
      note = '';
    }
  }
  if (ok) {
    passed++;
    console.log(`[real-sites] PASS ${name}${note}`);
  } else {
    failed++;
    failures.push(name);
    console.error(`[real-sites] FAIL ${name}${note}`);
  }
}

function findWindow(part) {
  return BrowserWindow.getAllWindows().find((w) => {
    try {
      return !w.isDestroyed() && String(w.webContents.getURL()).includes(part);
    } catch (_err) {
      return false;
    }
  });
}

async function waitFor(label, fn, timeout = 15000, interval = 150) {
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

function captureScreen(target = SCREENSHOT) {
  try {
    if (fs.existsSync(target)) fs.rmSync(target, { force: true });
    execFileSync(
      'powershell.exe',
      ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', path.join(__dirname, 'capture-screen.ps1'), '-Path', target],
      { encoding: 'utf8', windowsHide: true, timeout: 25000 },
    );
    const size = fs.existsSync(target) ? fs.statSync(target).size : 0;
    return { ok: size > 20000, path: target, size };
  } catch (err) {
    return { ok: false, path: target, error: err && err.message ? err.message : String(err) };
  }
}

function overlapRatio(a, b) {
  if (!a || !b) return 0;
  const ix = Math.max(0, Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x));
  const iy = Math.max(0, Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y));
  const smaller = Math.min(a.w * a.h, b.w * b.h);
  return smaller > 0 ? (ix * iy) / smaller : 0;
}

function boxCenter(box) {
  return { x: box.x + box.w / 2, y: box.y + box.h / 2 };
}

function pointInBox(p, box) {
  return p.x >= box.x && p.x <= box.x + box.w && p.y >= box.y && p.y <= box.y + box.h;
}

function parseCircleBox(line) {
  const m = String(line || '').match(/\bbox=(-?\d+),(-?\d+),(\d+),(\d+)\b/);
  return m ? { x: Number(m[1]), y: Number(m[2]), w: Number(m[3]), h: Number(m[4]) } : null;
}

async function setUiaMode(ctx, mode) {
  const r = await ctx.control('/uia-mode', { mode });
  if (!r || !r.ok || r.mode !== mode) {
    throw new Error(`Could not set accessibility mode ${mode}: ${JSON.stringify(r).slice(0, 200)}`);
  }
  await sleep(140);
  return r;
}

/* Run the full "go to youtube and search for zebras" sitearch/circle flow.
   The caller chooses the accessibility mode before this starts. */
async function runYoutubeSitearch(ctx, popup, opts = {}) {
  await go(ctx, 'https://example.com');
  await focusChrome(ctx);
  const mark = logMark(ctx);
  const cmd = command(popup, 'go to youtube and search for zebras');
  let circleLine = '';
  let shot = { ok: false };
  try {
    circleLine = await waitFor(
      `${opts.label || 'YouTube'}: circle action`,
      async () => {
        const log = logSince(ctx, mark);
        const m = log.match(/screen circle "zebras" ok=true [^\n]*/);
        return m ? m[0] : false;
      },
      opts.timeout || 45000,
      100,
    );
    await sleep(350);
    if (opts.screenshot) shot = captureScreen(opts.screenshot);
  } catch (err) {
    circleLine = 'MISSING: ' + (err && err.message ? err.message : String(err));
  }
  let st = null;
  try {
    st = await cmd;
  } catch (err) {
    st = { reply: 'COMMAND FAILED: ' + (err && err.message ? err.message : String(err)) };
  }
  const log = logSince(ctx, mark);
  const page = await pageInfo(ctx);
  await waitFor(
    `${opts.label || 'YouTube'}: command idle`,
    async () => {
      const s = await popupState(popup);
      return !s.busy ? s : false;
    },
    10000,
    120,
  ).catch(() => {});
  const finalState = await popupState(popup);
  const reply = String(finalState.reply || '');
  const m = reply.match(/^Circled\s+"([^"]*zebra[^"]*)" in the search results(?:\s+\(([^)]*)\))?\.?/i);
  const circled = { title: m ? m[1] : '', via: m && m[2] ? m[2] : '', reply };
  const hitBox = parseCircleBox(circleLine);
  const ocrNow = await popupEval(popup, 'window.parachute.readerRead({ words: true })');
  const ocrLines = ocrNow && ocrNow.ok ? ocrNow.lines || [] : [];
  return { circleLine, log, page, st, finalState, circled, hitBox, shot, ocrLines };
}

async function checkForcedOcrCircle(r, label, shotPath) {
  check(
    `${label}: sitearch/circle completes with an OCR result title`,
    !!r && !/^MISSING/.test(r.circleLine || '') && /check=confirmed/.test(r.circleLine) && /reason=OCR result title match/.test(r.circleLine) && !/uia=1/.test(r.circleLine),
    r && { circle: r.circleLine, url: r.page && r.page.url },
  );
  check(
    `${label}: reply names a zebra result title from the OCR check`,
    !!r &&
      r.circled.title.length > 16 &&
      /zebra/i.test(r.circled.title) &&
      /OCR checked/i.test(r.circled.via) &&
      !/accessibility/i.test(r.circled.via) &&
      !r.finalState.pendingTeach &&
      r.finalState.reply !== FAIL_REPLY,
    r && { reply: r.finalState.reply, circledTitle: r.circled.title, via: r.circled.via, pendingTeach: !!r.finalState.pendingTeach },
  );
  check(
    `${label}: circle hit box is on the real YouTube results page`,
    !!r && !!r.hitBox && /youtube\.com\/results\?search_query=zebras/.test(String(r.page && r.page.url)),
    r && { hitBox: r.hitBox, url: r.page && r.page.url },
  );
  const searchLine = r && r.ocrLines ? r.ocrLines.find((l) => norm(l.text) === 'zebras') : null;
  const hitCenter = r && r.hitBox ? boxCenter(r.hitBox) : null;
  check(
    `${label}: circle does not land on the search-box word`,
    !!r && !!r.hitBox && !!hitCenter && (!searchLine || (!pointInBox(hitCenter, searchLine) && overlapRatio(r.hitBox, searchLine) < 0.05)),
    r && {
      hitBox: r.hitBox,
      searchLine: searchLine && { text: searchLine.text, x: searchLine.x, y: searchLine.y, w: searchLine.w, h: searchLine.h },
    },
  );
  check(
    `${label}: screenshot during the circle hold was captured`,
    !!r && !!r.shot && r.shot.ok && r.shot.path === shotPath,
    r && r.shot,
  );
}

async function verifyOcrHitOverRealLink(ctx, popup, r, label) {
  await setUiaMode(ctx, 'normal');
  await focusChrome(ctx);
  await sleep(250);
  const uia = await popupEval(popup, 'window.parachute.readerUia()');
  const links = (uia && uia.ok && uia.elements ? uia.elements : []).filter((e) => String(e.role || '').toLowerCase() === 'link');
  const fullTitle = r && r.finalState && r.finalState.lastTarget && r.finalState.lastTarget.text ? String(r.finalState.lastTarget.text) : '';
  const titleWords = norm(fullTitle || (r && r.circled.title) || '').split(' ').filter((w) => w.length >= 3);
  const hitBox = r && r.hitBox;
  const hitLink = hitBox
    ? links.find((l) => {
        const ln = norm(l.name);
        const shared = titleWords.filter((w) => ln.includes(w)).length;
        return overlapRatio(hitBox, l) >= 0.2 && shared >= Math.min(2, titleWords.length);
      })
    : null;
  check(
    `${label}: hit box overlaps a real accessible result title link, not a description`,
    !!hitLink,
    {
      hitBox,
      circled: r && r.circled.title,
      fullTitle,
      uia: { ok: uia && uia.ok, links: links.length, error: uia && uia.error },
      zebraLinks: links
        .filter((l) => /zebra/i.test(String(l.name)))
        .slice(0, 4)
        .map((l) => ({ name: String(l.name).slice(0, 80), x: l.x, y: l.y, w: l.w, h: l.h })),
    },
  );
  return { hitLink, fullTitle };
}

async function popupReady() {
  const popup = await waitFor(
    'popup test hook',
    async () => {
      const w = findWindow('index.html');
      if (!w || w.isDestroyed() || w.webContents.isLoading()) return false;
      const ok = await w.webContents.executeJavaScript('!!(window.__paTest && window.parachute)', true);
      return ok ? w : false;
    },
    20000,
  );
  await popup.webContents.executeJavaScript('window.parachute.readerLoad().then(() => true)', true);
  await waitFor(
    'screen reader ready',
    async () => {
      const s = await popup.webContents.executeJavaScript('window.parachute.readerStatus()', true);
      return s && s.state === 'ready' ? s : false;
    },
    25000,
  );
  await sleep(500);
  return popup;
}

function popupEval(popup, expr) {
  return popup.webContents.executeJavaScript(expr, true);
}

function popupState(popup) {
  return popupEval(popup, 'window.__paTest.state()');
}

function command(popup, text) {
  return popupEval(popup, `window.__paTest.command(${JSON.stringify(text)})`);
}

function heard(popup, text) {
  return popupEval(popup, `window.__paTest.heard(${JSON.stringify(text)})`);
}

async function focusChrome(ctx) {
  const r = await ctx.control('/focus', {});
  if (!r || !r.ok) {
    console.log('[real-sites] focus failed: ' + JSON.stringify(r).slice(0, 300));
    return false;
  }
  await sleep(250);
  return true;
}

async function go(ctx, url) {
  const r = await ctx.control('/navigate', { url });
  if (!r || !r.ok) throw new Error(`Could not open ${url}: ${JSON.stringify(r).slice(0, 240)}`);
  await sleep(350);
  return r;
}

async function pageInfo(ctx) {
  return ctx.control('/page', {});
}

async function clickFlow(ctx, popup, phrase, opts = {}) {
  const before = await pageInfo(ctx);
  await focusChrome(ctx);
  const mark = logMark(ctx);
  await sleep(150);
  if (opts.heard) await heard(popup, phrase);
  else await command(popup, phrase);
  const page = await waitFor(
    `${phrase}: page change`,
    async () => {
      const p = await pageInfo(ctx);
      if (opts.urlIncludes && String(p.url).includes(opts.urlIncludes)) return p;
      if (!opts.urlIncludes && p.url !== before.url) return p;
      return false;
    },
    14000,
    250,
  );
  await waitFor(
    `${phrase}: command idle`,
    async () => {
      const s = await popupState(popup);
      return !s.busy ? s : false;
    },
    8000,
    120,
  );
  const st = await popupState(popup);
  const log = logSince(ctx, mark);
  return { before, page, st, log };
}

async function run(ctx) {
  const popup = await popupReady(ctx);

  /* Setup checks: isolated Chrome is in front, OCR and accessibility both read the page. */
  await go(ctx, GH_REPO);
  const focus = await ctx.control('/focus', {});
  check(
    'test Chrome window is in front and covers the screen',
    !!(focus && focus.ok && focus.foreground && focus.foreground.inTree),
    focus && { ok: focus.ok, reason: focus.reason, screen: focus.screen },
  );

  const ghUia = await popupEval(popup, 'window.parachute.readerUia()');
  const ghRead = await popupEval(popup, 'window.parachute.readerRead({ words: true })');
  const ghNames = (ghUia && ghUia.ok && ghUia.elements ? ghUia.elements : []).map((e) => e.name);
  const ghOcr = (ghRead && ghRead.ok ? ghRead.lines || [] : []).map((l) => l.text).join(' | ');
  check(
    'accessibility reads GitHub controls on the first cold browser read',
    !!(
      ghUia &&
      ghUia.ok &&
      ghUia.elements &&
      ghUia.elements.length > 10 &&
      ghNames.some((n) => /^projects$/i.test(n)) &&
      ghNames.some((n) => /^wiki$/i.test(n))
    ),
    ghUia && { ok: ghUia.ok, count: ghUia.elements ? ghUia.elements.length : 0, sample: ghNames.slice(0, 12), error: ghUia.error, ms: ghUia.ms },
  );
  check(
    'OCR still reads the GitHub page',
    !!(ghRead && ghRead.ok && ghRead.lines && ghRead.lines.length > 5 && /github/i.test(ghOcr)),
    ghRead && { ok: ghRead.ok, lines: ghRead.lines ? ghRead.lines.length : 0, text: ghOcr.slice(0, 180), error: ghRead.error },
  );

  /* 1. Bare label on GitHub: "projects" clicks the Projects tab. */
  {
    const r = await clickFlow(ctx, popup, 'projects', { urlIncludes: '/microsoft/vscode/projects' });
    check(
      'GitHub: bare "projects" opens the Projects tab',
      /\/microsoft\/vscode\/projects/.test(String(r.page.url)),
      { url: r.page.url },
    );
    check(
      'GitHub: "projects" click used OCR plus accessibility',
      /screen click "projects" ok=true .*uia=1 role=link source=(both|uia)/.test(r.log),
      r.log.split('\n').filter((l) => l.includes('screen click')).slice(-1)[0],
    );
    check(
      'GitHub: "projects" reply names the click and accessibility',
      /Clicked "projects/i.test(r.st.reply) && /accessibility matched|accessibility link/.test(r.st.reply),
      r.st.reply,
    );
  }

  /* 2. Flexible command: "go to projects" behaves like "projects". */
  await go(ctx, GH_REPO);
  {
    const r = await clickFlow(ctx, popup, 'go to projects', { urlIncludes: '/microsoft/vscode/projects' });
    check(
      'GitHub: "go to projects" clicks the Projects tab',
      /\/microsoft\/vscode\/projects/.test(String(r.page.url)) && /Clicked "projects/i.test(r.st.reply),
      { url: r.page.url, reply: r.st.reply },
    );
  }

  /* 3. Speech self-repair: "clique on projecks" becomes "click on Projects" from screen words. */
  await go(ctx, GH_REPO);
  {
    const r = await clickFlow(ctx, popup, 'clique on projecks', {
      heard: true,
      urlIncludes: '/microsoft/vscode/projects',
    });
    check(
      'Speech repair: clique on projecks is fixed from the visible Projects label',
      /voice fixed "clique on projecks" -> "click on Projects"/.test(r.log),
      r.log.split('\n').filter((l) => l.includes('voice fixed')).slice(-1)[0],
    );
    check(
      'Speech repair: the fixed command clicks the real Projects tab',
      /\/microsoft\/vscode\/projects/.test(String(r.page.url)) && /Clicked "projects/i.test(r.st.reply),
      { url: r.page.url, reply: r.st.reply },
    );
    check(
      'Speech repair: repaired click still used accessibility',
      /screen click "projects" ok=true .*uia=1 role=link source=(both|uia)/.test(r.log),
      r.log.split('\n').filter((l) => l.includes('screen click')).slice(-1)[0],
    );
  }

  /* 4. Flexible web command and Speech repair: "Quick on wiki" clicks the Wiki tab. */
  await go(ctx, GH_REPO);
  {
    const r = await clickFlow(ctx, popup, 'Quick on wiki', { heard: true, urlIncludes: '/microsoft/vscode/wiki' });
    check(
      'Speech repair: Quick on wiki becomes click on wiki',
      /voice fixed "Quick on wiki" -> "click on wiki"/.test(r.log),
      r.log.split('\n').filter((l) => l.includes('voice fixed')).slice(-1)[0],
    );
    check(
      'GitHub: "Quick on wiki" clicks the real Wiki tab with accessibility',
      /\/microsoft\/vscode\/wiki/.test(String(r.page.url)) &&
        /screen click "wiki" ok=true .*uia=1 role=link source=(both|uia)/.test(r.log) &&
        /Clicked "wiki/i.test(r.st.reply),
      { url: r.page.url, reply: r.st.reply, screen: r.log.split('\n').filter((l) => l.includes('screen click')).slice(-1)[0] },
    );
  }

  /* 5. Plain "click on wiki" on a page that has no wiki label opens Wikipedia as a fallback. */
  await go(ctx, 'https://example.com');
  {
    const before = await pageInfo(ctx);
    await focusChrome(ctx);
    const mark = logMark(ctx);
    await command(popup, 'click on wiki');
    const page = await waitFor(
      'click on wiki fallback opens Wikipedia',
      async () => {
        const p = await pageInfo(ctx);
        return /wikipedia\.org/i.test(String(p.url)) ? p : false;
      },
      14000,
      250,
    );
    const log = logSince(ctx, mark);
    const st = await popupState(popup);
    check(
      'fallback: "click on wiki" with no matching label opens Wikipedia',
      /wikipedia\.org/i.test(String(page.url)) && /Opened Wikipedia/i.test(st.reply) && page.url !== before.url,
      { url: page.url, reply: st.reply },
    );
    check(
      'fallback: missing on-screen label is logged and launches Wikipedia',
      /screen click "wiki" ok=true .*confidence=0\.[0-7]\d threshold=0\.8 verifyMs=0 check=not run/.test(log) &&
        /smart click "wiki" was not on screen; opened Wikipedia/.test(log),
      log.split('\n').filter((l) => l.includes('screen click "wiki"') || l.includes('smart click')).slice(-2),
    );
  }

  /* 6. "go to wiki" launches Wikipedia directly. */
  await go(ctx, 'https://example.com');
  {
    await focusChrome(ctx);
    const st = await command(popup, 'go to wiki');
    const page = await waitFor(
      'go to wiki opens Wikipedia',
      async () => {
        const p = await pageInfo(ctx);
        return /wikipedia\.org/i.test(String(p.url)) ? p : false;
      },
      10000,
      250,
    );
    check(
      'flexible launch: "go to wiki" opens Wikipedia',
      /wikipedia\.org/i.test(String(page.url)) && /Opening Wikipedia/i.test(st.reply),
      { url: page.url, reply: st.reply },
    );
  }

  /* 7. Real Wikipedia article: click a contents link with OCR and accessibility. */
  await go(ctx, WIKI_PAGE);
  await sleep(600);
  const wikiUia = await popupEval(popup, 'window.parachute.readerUia()');
  const wikiRead = await popupEval(popup, 'window.parachute.readerRead({ words: true })');
  const wikiElements = wikiUia && wikiUia.ok && wikiUia.elements ? wikiUia.elements : [];
  const wikiOcrText = (wikiRead && wikiRead.ok ? wikiRead.lines || [] : []).map((l) => l.text).join(' ');
  const wikiOcrNorm = norm(wikiOcrText);
  const wikiNames = Array.from(new Set(wikiElements.filter((e) => e.role === 'link').map((e) => e.name))).slice(0, 40);
  const preferred = ['Taxonomy', 'Etymology', 'Habitat', 'Characteristics', 'Evolution', 'References', 'External links'];
  let wikiTarget = '';
  for (const cand of preferred) {
    const hit = wikiElements.find((e) => e.role === 'link' && norm(e.name) === norm(cand));
    if (hit && wikiOcrNorm.includes(norm(cand))) {
      wikiTarget = cand;
      break;
    }
  }
  if (!wikiTarget) {
    for (const cand of preferred) {
      const hit = wikiElements.find((e) => e.role === 'link' && norm(e.name).includes(norm(cand)) && norm(e.name).length <= norm(cand).length + 16);
      if (hit) {
        wikiTarget = hit.name.replace(/\s*\[[^\]]*\]\s*$/, '').trim();
        break;
      }
    }
  }
  if (!wikiTarget) {
    const anyLink = wikiElements.find(
      (e) => e.role === 'link' && /^[A-Za-z][A-Za-z -]{3,24}$/.test(e.name) && wikiOcrNorm.includes(norm(e.name)),
    );
    if (anyLink) wikiTarget = anyLink.name;
  }
  check(
    'Wikipedia: accessibility and OCR expose article links',
    wikiElements.some((e) => e.role === 'link') && wikiOcrNorm.includes('zebra') && !!wikiTarget,
    { uia: wikiUia && { ok: wikiUia.ok, count: wikiElements.length, links: wikiNames.slice(0, 14), error: wikiUia.error }, ocrLen: wikiOcrText.length, wikiTarget },
  );
  if (wikiTarget) {
    const r = await clickFlow(ctx, popup, `click on ${wikiTarget}`, {});
    check(
      `Wikipedia: "click on ${wikiTarget}" follows the link with accessibility`,
      r.page.url !== r.before.url &&
        new RegExp(`screen click "${wikiTarget.toLowerCase()}" ok=true .*uia=1 role=link source=(both|uia)`).test(r.log) &&
        /Clicked "/i.test(r.st.reply),
      { before: r.before.url, after: r.page.url, reply: r.st.reply, screen: r.log.split('\n').filter((l) => l.includes('screen click')).slice(-1)[0] },
    );
  }

  /* 8. YouTube workflow: search for zebras, wait for results, circle a zebra video. */
  await go(ctx, 'https://example.com');
  await focusChrome(ctx);
  const ytMark = logMark(ctx);
  const ytCmd = command(popup, 'go to youtube and search for zebras');
  let circleLogSeen = '';
  let shot = { ok: false };
  try {
    circleLogSeen = await waitFor(
      'YouTube circle drawing',
      async () => {
        const log = logSince(ctx, ytMark);
        const m = log.match(/screen circle "zebras" ok=true [^\n]*/);
        return m ? m[0] : false;
      },
      30000,
      100,
    );
    await sleep(350);
    shot = captureScreen();
  } catch (err) {
    circleLogSeen = 'MISSING: ' + (err && err.message ? err.message : String(err));
  }
  let ytState = null;
  try {
    ytState = await ytCmd;
  } catch (err) {
    ytState = { reply: 'COMMAND FAILED: ' + (err && err.message ? err.message : String(err)) };
  }
  const ytLog = logSince(ctx, ytMark);
  const ytPage = await pageInfo(ctx);
  await waitFor(
    'YouTube command idle',
    async () => {
      const s = await popupState(popup);
      return !s.busy ? s : false;
    },
    10000,
    120,
  ).catch(() => {});
  const ytFinal = await popupState(popup);
  const circledTitle = (() => {
    const m = String(ytFinal.reply || '').match(/^Circled\s+"([^"]*zebra[^"]*)" in the search results/i);
    return m ? m[1] : '';
  })();
  check(
    'YouTube: command opens the zebra search results page',
    /youtube\.com\/results\?search_query=zebras/.test(String(ytPage.url)) && ytPage.watchLinks > 0,
    { url: ytPage.url, title: ytPage.title, watchLinks: ytPage.watchLinks, hasZebra: ytPage.hasZebra },
  );
  check(
    'YouTube: circle action matched a zebra video link with accessibility/OCR',
    !/^MISSING/.test(circleLogSeen) &&
      /confidence=(0\.[89]\d|1\.00)/.test(circleLogSeen) &&
      /check=(confirmed|accessibility)/.test(circleLogSeen) &&
      /uia=1 role=link source=(both|uia)/.test(circleLogSeen),
    circleLogSeen,
  );
  check(
    'YouTube: reply names a zebra video result, not the search box word',
    circledTitle.length > 16 &&
      ytFinal.reply !== FAIL_REPLY &&
      !ytFinal.pendingTeach,
    { reply: ytFinal.reply, circledTitle, pendingTeach: !!ytFinal.pendingTeach, actions: ytFinal.actions },
  );
  check(
    'YouTube: circle did not stop mid-run',
    !/task stopped mid-run/.test(ytLog) && !/OCR check failed/.test(ytLog),
    ytLog.split('\n').filter((l) => l.includes('screen circle') || l.includes('task stopped') || l.includes('OCR check failed')).slice(-3),
  );
  check(
    'YouTube: screenshot during the circle hold was captured',
    !!shot.ok,
    shot,
  );

  /* 9. Forced OCR-only path: accessibility is unavailable for the whole sitearch/circle run. */
  try {
    await setUiaMode(ctx, 'off');
    const forced = await runYoutubeSitearch(ctx, popup, {
      label: 'OCR-only',
      screenshot: SCREENSHOT_OCR,
      timeout: 45000,
    });
    await checkForcedOcrCircle(forced, 'OCR-only', SCREENSHOT_OCR);
    const info = await verifyOcrHitOverRealLink(ctx, popup, forced, 'OCR-only');
    const clickPhrase = `click on ${info.fullTitle || forced.circled.title}`;
    await setUiaMode(ctx, 'off');
    await focusChrome(ctx);
    await ctx.control('/last-click', { reset: true });
    let clickResult = null;
    try {
      clickResult = await clickFlow(ctx, popup, clickPhrase, { urlIncludes: '/watch' });
    } catch (err) {
      clickResult = { error: err && err.message ? err.message : String(err) };
    }
    const clickScreenLine =
      String((clickResult && clickResult.log) || '')
        .split('\n')
        .filter((l) => l.includes('screen click'))
        .slice(-1)[0] || '';
    const titleKeys = norm(info.fullTitle || forced.circled.title)
      .split(' ')
      .filter((w) => w.length >= 5);
    const clickUrl = String(clickResult && clickResult.page && clickResult.page.url);
    const clickReply = String((clickResult && clickResult.st && clickResult.st.reply) || '');
    check(
      'OCR-only: clicking the circled hit opens a video result',
      !clickResult.error && /\/watch\?/.test(clickUrl) && !/\/results/.test(clickUrl),
      clickResult.error ? clickResult.error : { url: clickUrl, reply: clickReply, screen: clickScreenLine },
    );
    check(
      'OCR-only: result click used OCR, not accessibility',
      /check=confirmed/.test(clickScreenLine) && !/uia=1/.test(clickScreenLine) && /Clicked "/i.test(clickReply),
      clickScreenLine,
    );
    let clickProof = null;
    try {
      clickProof = await ctx.control('/last-click', {});
    } catch (_err) {
      clickProof = null;
    }
    const clickPoint = clickProof && clickProof.click ? clickProof.click : null;
    check(
      'OCR-only: guarded click landed inside the circled OCR hit box',
      !!clickPoint &&
        typeof clickPoint.x === 'number' &&
        typeof clickPoint.y === 'number' &&
        !!forced.hitBox &&
        pointInBox(clickPoint, forced.hitBox),
      { click: clickPoint, hitBox: forced.hitBox },
    );
    // The YouTube watch page fills its title after the URL changes; wait for it to settle.
    let openedPage = clickResult && clickResult.page ? clickResult.page : null;
    if (!clickResult.error && openedPage && /\/watch\?/.test(clickUrl)) {
      try {
        openedPage = await waitFor(
          'OCR-only: opened video title',
          async () => {
            const p = await pageInfo(ctx);
            const text = norm(`${p.title || ''} ${p.watchTitle || ''}`);
            return /\/watch\?/.test(String(p.url)) && titleKeys.some((w) => text.includes(w)) ? p : false;
          },
          12000,
          250,
        );
      } catch (_err) {
        openedPage = await pageInfo(ctx);
      }
    }
    const pageTitleText = norm(
      `${(openedPage && openedPage.title) || ''} ${(openedPage && openedPage.watchTitle) || ''}`,
    );
    check(
      'OCR-only: opened video page matches the circled title',
      /\/watch\?/.test(clickUrl) &&
        !!openedPage &&
        titleKeys.length > 0 &&
        openedPage.isWatch === true &&
        titleKeys.some((w) => pageTitleText.includes(w)),
      {
        url: openedPage && openedPage.url,
        pageTitle: openedPage && openedPage.title,
        watchTitle: openedPage && openedPage.watchTitle,
        circled: forced.circled.title,
      },
    );
  } catch (err) {
    check('OCR-only: forced accessibility-off block completed without error', false, err && err.message ? err.message : String(err));
  } finally {
    await setUiaMode(ctx, 'normal').catch(() => {});
  }

  /* 10. Forced no-result-link path: accessibility works but exposes no links. */
  try {
    await setUiaMode(ctx, 'no-links');
    await go(ctx, 'https://example.com');
    const nlUia = await popupEval(popup, 'window.parachute.readerUia()');
    const nlElements = nlUia && nlUia.ok && nlUia.elements ? nlUia.elements : [];
    check(
      'no-link: forced accessibility is active but exposes no result links',
      !!(
        nlUia &&
        nlUia.ok &&
        nlElements.length > 0 &&
        !nlElements.some((e) => String(e.role || '').toLowerCase() === 'link')
      ),
      nlUia && {
        ok: nlUia.ok,
        count: nlElements.length,
        links: nlElements.filter((e) => String(e.role || '').toLowerCase() === 'link').length,
        sample: nlElements.slice(0, 6).map((e) => `${e.role}:${String(e.name).slice(0, 24)}`),
      },
    );
    const forcedNoLinks = await runYoutubeSitearch(ctx, popup, {
      label: 'no-link',
      screenshot: SCREENSHOT_NOLINKS,
      timeout: 45000,
    });
    await checkForcedOcrCircle(forcedNoLinks, 'no-link', SCREENSHOT_NOLINKS);
    await verifyOcrHitOverRealLink(ctx, popup, forcedNoLinks, 'no-link');
  } catch (err) {
    check('no-link: forced no-link block completed without error', false, err && err.message ? err.message : String(err));
  } finally {
    await setUiaMode(ctx, 'normal').catch(() => {});
  }

  console.log(`[real-sites] SCREENSHOT ${SCREENSHOT} ${shot.size || 0} bytes`);
  if (fs.existsSync(SCREENSHOT_OCR)) console.log(`[real-sites] SCREENSHOT_OCR ${SCREENSHOT_OCR} ${fs.statSync(SCREENSHOT_OCR).size} bytes`);
  if (fs.existsSync(SCREENSHOT_NOLINKS)) console.log(`[real-sites] SCREENSHOT_NOLINKS ${SCREENSHOT_NOLINKS} ${fs.statSync(SCREENSHOT_NOLINKS).size} bytes`);
  console.log(`[real-sites] SUMMARY ${passed}/${passed + failed} passed`);
  if (failed) {
    console.error(`[real-sites] FAILED: ${failures.join(' | ')}`);
    console.error('[real-sites] REAL_SITES_FAIL');
  } else {
    console.log('[real-sites] REAL_SITES_PASS');
  }
  return failed ? 1 : 0;
}

module.exports = {
  run: async (ctx) => {
    let code = 1;
    try {
      code = await run(ctx);
    } catch (err) {
      console.error('[real-sites] CRASH', err && err.stack ? err.stack : String(err));
      console.error('[real-sites] REAL_SITES_FAIL');
      code = 1;
    }
    ctx.finish(code);
  },
};
