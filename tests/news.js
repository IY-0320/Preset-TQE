// The TQE strip in the Extensions drawer and its update notes (extension build only).
const fs = require('fs');
const path = require('path');

module.exports = ({ browser, scenario, check, ext }) => {
  const { version } = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'manifest.json'), 'utf8'));
  const wait = (pg, ms = 60) => pg.waitForTimeout(ms);
  // SillyTavern's drawer (one delegated click handler), reduced to what matters here
  const before = (pg) => pg.evaluate(() => {
    document.body.insertAdjacentHTML('beforeend', '<style>.inline-drawer-header{display:flex;justify-content:space-between;align-items:center;padding:5px}.inline-drawer-content{display:none}</style><div id="extensions_settings"></div><div id="extensions_settings2" style="margin-top:40px"></div>');
    document.addEventListener('click', (e) => {
      const c = e.target.closest('.inline-drawer-toggle')?.closest('.inline-drawer').querySelector('.inline-drawer-content');
      if (c) c.style.display = c.style.display === 'block' ? 'none' : 'block';
    });
  });
  const state = (pg) => pg.evaluate(() => ({ pops: document.querySelectorAll('dialog.pdiff-news[open]').length, open: document.querySelector('#pdiff-strip .inline-drawer-content').style.display === 'block' }));

  scenario(browser, 'news: strip, version, notes', async (pg) => {
    if (!ext) { check('no strip for the script', !(await pg.$('#pdiff-strip'))); return; }
    check('in the second column, once', await pg.evaluate(() => document.querySelectorAll('#extensions_settings2 > #pdiff-strip').length === 1));
    check('version is the one in the manifest', (await pg.textContent('.pdiff-ver')).trim() === version);
    await pg.click('.pdiff-ver'); await wait(pg);
    let s = await state(pg);
    check('a press on the version opens the notes only', s.pops === 1 && !s.open, s);
    const n = await pg.evaluate(() => {
      const d = document.querySelector('dialog.pdiff-news'), q = (x) => [...d.querySelectorAll(x)].map((e) => e.textContent.trim()), r = d.getBoundingClientRect();
      return { now: q('.now')[0], old: [...d.querySelectorAll('h4')].map((e) => e.firstChild.textContent), counts: [...d.querySelectorAll('section')].map((e) => [+e.querySelector('header .pdiff-nchip').textContent, e.querySelectorAll('li').length]),
        texts: q('li b').length === q('li span').length && [...q('li b'), ...q('li span')].every(Boolean), folded: !d.querySelector('details').open, w: Math.round(r.width), over: d.scrollWidth - d.clientWidth };
    });
    check('the current version is in the notes once', [n.now, ...n.old].filter((x) => x === version).length === 1, n);
    check('unnumbered changes only on top', n.now === version || (n.now === `${version} 이후` && n.old[0] === version), n);
    check('cards, counts, older ones folded', n.counts.length && n.counts.every(([a, b]) => a === b && a) && n.texts && n.folded && n.w <= 400 && n.over <= 0, n);
    await pg.click('dialog.pdiff-news summary'); await wait(pg);
    check('older ones unfold', await pg.isVisible('dialog.pdiff-news h4'));
    await pg.click('.pdiff-nclose'); await wait(pg);
    s = await state(pg);
    check('closes, the strip stays as it was', s.pops === 0 && !s.open && !(await pg.$('dialog.pdiff-news')), s);
    await pg.focus('.pdiff-ver'); await pg.keyboard.press('Enter'); await wait(pg);
    s = await state(pg);
    check('keyboard works', s.pops === 1 && !s.open, s);
    await pg.keyboard.press('Escape'); await wait(pg);
    check('Escape closes', (await state(pg)).pops === 0);
    await pg.click('.pdiff-ver'); await wait(pg); await pg.mouse.click(5, 890); await wait(pg);
    s = await state(pg);
    check('a press outside closes', s.pops === 0 && !s.open, s);
    await pg.click('#pdiff-strip b', { position: { x: 4, y: 8 } }); await wait(pg);
    s = await state(pg);
    check('a press on the name opens the strip', s.pops === 0 && s.open, s);
    await pg.click('#pdiff-strip [data-a="open"]'); await wait(pg, 250);
    check('the button opens the panel', await pg.isVisible('#pdiff-listview'));
    await pg.evaluate(() => { window.__keys = []; document.addEventListener('keydown', (e) => window.__keys.push(e.key)); });
    await pg.keyboard.press('ArrowRight'); await pg.keyboard.press('Control+Enter');
    check('keys do not reach SillyTavern behind the panel', !(await pg.evaluate(() => window.__keys.length)), await pg.evaluate(() => window.__keys));
    await pg.install();
    check('still one strip after a restart', await pg.evaluate(() => document.querySelectorAll('#pdiff-strip').length === 1));
  }, { before });

  // Themes that unposition or stretch the button once made every press on the row open the notes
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
      await pg.keyboard.press('Escape'); await wait(pg);
      check(name, b.pops === a.pops && b.open !== a.open && c.pops === b.pops + 1 && c.open === b.open, [a, b, c]);
    }
  }, { before });
};
