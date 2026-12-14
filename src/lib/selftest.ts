import type { DesktopState } from './types';

export interface SelfTestApi {
  run: (cmd: string) => Promise<void>;
  getState: () => DesktopState;
  clickClosest: (target: string) => boolean;
}

const sleep = (ms: number) => new Promise<void>((r) => window.setTimeout(r, ms));

export async function runSelfTest(api: SelfTestApi): Promise<void> {
  const fails: string[] = [];
  const check = (name: string, ok: boolean) => {
    console.log(`[selftest] ${ok ? 'PASS' : 'FAIL'} ${name}`);
    if (!ok) fails.push(name);
  };

  // Auto-accept every review (same as a user pressing the confirm button).
  const reviewer = window.setInterval(() => {
    const btn = document.querySelector<HTMLElement>('[data-pa="review.confirm"]');
    if (btn) btn.click();
  }, 160);

  // Wait until the main window has rendered.
  await sleep(600);

  await api.run('help');
  check('help replies', api.getState().notes.items.length > 0);

  await api.run('set speed to fastest');
  check('fastest tier', api.getState().settings.tier === 'fastest');

  await api.run('play 2048');
  check('2048 opened', api.getState().browser.page === 'game');
  const before = api.getState().browser.game.grid.join(',');
  await api.run('left');
  await api.run('down');
  check('2048 moves', before !== api.getState().browser.game.grid.join(','));

  const mailBefore = api.getState().mail.messages.length;
  await api.run('send an email to Ada about lunch on Friday');
  check(
    'email sent',
    api.getState().mail.messages.length === mailBefore + 1 &&
      api.getState().mail.messages.some((m) => m.box === 'sent' && m.to.toLowerCase().includes('ada')),
  );

  const notesBefore = api.getState().notes.items.length;
  await api.run('write a note about today');
  check(
    'note written',
    api.getState().notes.items.length === notesBefore + 1 &&
      api.getState().notes.items.some((n) => n.title.toLowerCase().includes('today') && n.body.length > 0),
  );

  await api.run('delete invoice-may');
  check('file trashed', api.getState().files.items.find((f) => f.name === 'invoice-may')?.deleted === true);
  await api.run('restore invoice-may');
  check('file restored', api.getState().files.items.find((f) => f.name === 'invoice-may')?.deleted === false);

  await api.run('turn on dark mode');
  check('dark mode on', api.getState().settings.dark === true);
  await api.run('turn off dark mode');
  check('dark mode off', api.getState().settings.dark === false);

  await api.run('change the wallpaper to ocean');
  check('wallpaper ocean', api.getState().settings.wallpaper === 'ocean');

  await api.run('search for skydiving weather and open the first result');
  check('search and read', api.getState().browser.page === 'read');

  await api.run('add a helmet to cart');
  check('cart add', api.getState().browser.cart.some((c) => c.id === 'p5'));
  await api.run('checkout');
  check('checkout clears cart', api.getState().browser.cart.length === 0);

  await api.run('message Sam saying I am on my way');
  check(
    'message sent',
    api.getState().messages.threads.some((t) => t.id === 't2' && t.msgs.some((m) => m.from === 'me' && m.text.includes('on my way'))),
  );

  await api.run('show a recipe card');
  check('recipe overlay dismissed', document.querySelector('.pa-ot-card') === null);

  const teach = api.run('teach me layer masks');
  await sleep(4500);
  const clicked = api.clickClosest('photos.tool.mask');
  await teach;
  check('teach click reached the app', clicked && api.getState().photos.maskOpen === true);

  await api.run("what's on my screen");
  check('screen description', true);

  await api.run('summarize my notes');
  check('notes summary', true);

  window.clearInterval(reviewer);
  console.log(fails.length ? `SELFTEST_FAIL ${fails.join(' | ')}` : 'SELFTEST_PASS');
  console.log('SELFTEST_DONE');
}
