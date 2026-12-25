// The TQE strip in the Extensions drawer and its update notes (extension build only).
const fs = require('fs');
const path = require('path');

module.exports = ({ browser, scenario, check, ext }) => {
  const { version } = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'manifest.json'), 'utf8'));
  const wait = (pg, ms = 60) => pg.waitForTimeout(ms);
  // SillyTavern's drawer (one delegated click handler) and popup, reduced to what matters here
  const before = (pg) => pg.evaluate(() => {
    document.body.insertAdjacentHTML('beforeend', '<style>.inline-drawer-header{display:flex;justify-content:space-between;align-items:center;padding:5px}.inline-drawer-content{display:none}</style><div id="extensions_settings"></div><div id="extensions_settings2" style="margin-top:40px"></div>');
    document.addEventListener('click', (e) => {
      const c = e.target.closest('.inline-drawer-toggle')?.closest('.inline-drawer').querySelector('.inline-drawer-content');
      if (c) c.style.display = c.style.display === 'block' ? 'none' : 'block';
    });
    window.__pop = [];
    window.SillyTavern = { getContext: () => ({ POPUP_TYPE: { TEXT: 1 }, callGenericPopup: async (box) => { window.__pop.push(box); } }) };
  });
  const state = (pg) => pg.evaluate(() => ({ pops: window.__pop.length, open: document.querySelector('#pdiff-strip .inline-drawer-content').style.display === 'block' }));

  scenario(browser, 'news: strip, version, notes', async (pg) => {
    if (!ext) { check('no strip for the script', !(await pg.$('#pdiff-strip'))); return; }
    check('in the second column, once', await pg.evaluate(() => document.querySelectorAll('#extensions_settings2 > #pdiff-strip').length === 1));
    check('version is the one in the manifest', (await pg.textContent('.pdiff-ver')).trim() === version);
    await pg.click('.pdiff-ver'); await wait(pg);
    let s = await state(pg);
    check('a press on the version opens the notes only', s.pops === 1 && !s.open, s);
    const notes = await pg.evaluate(() => [...window.__pop[0].querySelectorAll('section')].map((x) => ({
      head: x.querySelector('h4').firstChild.textContent.trim(), now: !!x.querySelector('h4 span'), n: x.querySelectorAll('li').length })));
    check('one entry is the current version', notes.filter((x) => x.now).map((x) => x.head).join() === `v${version}`, notes);
    check('only the top one may come after it', notes.findIndex((x) => x.now) <= 1 && notes.slice(1).every((x) => !x.head.includes('이후')) && notes.every((x) => x.n), notes);
    await pg.focus('.pdiff-ver'); await pg.keyboard.press('Enter'); await wait(pg);
    s = await state(pg);
    check('keyboard works', s.pops === 2 && !s.open, s);
    await pg.click('#pdiff-strip b', { position: { x: 4, y: 8 } }); await wait(pg);
    s = await state(pg);
    check('a press on the name opens the strip', s.pops === 2 && s.open, s);
    await pg.click('#pdiff-strip [data-a="open"]'); await wait(pg, 250);
    check('the button opens the panel', await pg.isVisible('#pdiff-listview'));
    await pg.evaluate(() => { window.__keys = []; document.addEventListener('keydown', (e) => window.__keys.push(e.key)); });
    await pg.keyboard.press('ArrowRight'); await pg.keyboard.press('Control+Enter');
    check('keys do not reach SillyTavern behind the panel', !(await pg.evaluate(() => window.__keys.length)), await pg.evaluate(() => window.__keys));
    await pg.install();
    check('still one strip after a restart', await pg.evaluate(() => document.querySelectorAll('#pdiff-strip').length === 1));
  }, { before });

  // Themes that unposition or stretch the button once made every press on the row open the notes (SceneBook+, 12-24)
  scenario(browser, 'news: themes that change the header', async (pg) => {
    if (!ext) return;
    const H = '#pdiff-strip .inline-drawer-header';
    const themes = { static: `${H} button{position:static!important}`, 'no box': `${H} button{display:contents!important}`,
      'covers the row': `${H}{position:relative}${H} button::after{content:"";position:absolute!important;inset:-20px -400px!important}`, 'icons moved': `${H} i,${H} b .fa-solid{position:absolute!important;left:14px}` };
    for (const [name, css] of Object.entries(themes)) {
      await pg.evaluate((t) => { let s = document.getElementById('theme'); if (!s) { s = document.createElement('style'); s.id = 'theme'; document.head.append(s); } s.textContent = t; }, css);
      const r = await pg.locator(H).boundingBox(), v = await pg.locator('.pdiff-ver > span').first().boundingBox(), y = r.y + r.height / 2;
      const a = await state(pg);
      await pg.mouse.click(r.x + r.width * 0.7, y); await wait(pg);
      const b = await state(pg);
      await pg.mouse.click(v.x + v.width / 2, v.y + v.height / 2); await wait(pg);
      const c = await state(pg);
      check(name, b.pops === a.pops && b.open !== a.open && c.pops === b.pops + 1 && c.open === b.open, [a, b, c]);
    }
  }, { before });
};
