// Regression scenarios for the 2026-12-24 review (called from run.js). One block per fixed problem.
module.exports = ({ scenario, check, openPage, browser }) => {
  const P = (id, name, content, enabled = true) => ({ id, name, enabled, role: 'system', content });
  const two = () => ({
    A: { prompts: [P('main', 'Main', 'A main.'), P('x1', 'Code', 'a\nb\nc')], prompts_unused: [] },
    B: { prompts: [P('main', 'Main', 'B main.')], prompts_unused: [] },
  });
  const wait = (pg, ms) => pg.waitForTimeout(ms);
  const item = async (pg, name) => {
    await pg.click(`.pdiff-item:not(.scr):has(.pdiff-name:text("${name}"))`);
    await pg.waitForSelector('#pdiff-panel[data-view="detail"]');
  };
  const names = (pg) => pg.$$eval('.pdiff-item .pdiff-name', (e) => e.map((x) => x.textContent));
  const save = async (pg) => { await pg.click('#pdiff-save'); await pg.click('#pdiff-mfoot button:last-child'); };
  const toasts = (pg) => pg.evaluate(() => window.T);
  const state = (pg) => pg.evaluate(() => ({ A: window.__files.A?.prompts[0], B: window.__files.B?.prompts[0], live: window.__inuse.prompts[0] }));
  const pickPreset = async (pg, n) => { await pg.selectOption('#pdiff-sel', n); await wait(pg, 50); };
  const store = (pg) => pg.evaluate(() => new Promise((res) => {
    const r = indexedDB.open('pdiff', 1);
    r.onsuccess = () => {
      const out = {}, c = r.result.transaction('kv').objectStore('kv').openCursor();
      c.onsuccess = () => { if (!c.result) { r.result.close(); res(out); return; } out[c.result.key] = c.result.value; c.result.continue(); };
    };
  }));
  const S = (name, fn, opts) => scenario(browser, name, fn, { presets: two(), ...opts });

  S('switching presets while saving', async (pg) => {
    await pg.evaluate(() => { window.__lat = 500; });
    await pg.open();
    check('in_use hidden from dropdown', (await pg.$$eval('#pdiff-sel option', (e) => e.map((x) => x.value))).join() === 'A,B');
    await pickPreset(pg, 'B');
    await item(pg, 'Main');
    await pg.fill('#pdiff-orig', 'B NEW');
    await save(pg);
    await pg.click('#pdiff-back');
    await pickPreset(pg, 'A');
    await wait(pg, 900);
    let s = await state(pg);
    check('save stays in its preset', s.B.content === 'B NEW' && s.A.content === 'A main.' && s.live.content === 'A main.', s);
    let db = await store(pg);
    check('history filed under its preset', db['pdiff:ver:B::main']?.[0].text === 'B main.' && !db['pdiff:ver:A::main'], Object.keys(db));
    await item(pg, 'Main');
    await pg.fill('#pdiff-orig', 'A NEW');
    await save(pg);
    await pg.click('#pdiff-back');
    await pickPreset(pg, 'B');
    await wait(pg, 900);
    s = await state(pg);
    check('loaded preset also updates in_use', s.A.content === 'A NEW' && s.live.content === 'A NEW' && s.B.content === 'B NEW', s);
    await pg.click('.pdiff-item:not(.scr) .pdiff-sw');
    await pickPreset(pg, 'A');
    await wait(pg, 900);
    s = await state(pg);
    check('switch stays in its preset', !s.B.enabled && s.A.enabled && s.live.enabled, s);
  });

  S('back before the save finishes', async (pg) => {
    await pg.evaluate(() => { window.__lat = 400; });
    await pg.open();
    await item(pg, 'Main');
    await pg.fill('#pdiff-orig', 'EDITED');
    await save(pg);
    await pg.click('#pdiff-back');
    await wait(pg, 800);
    check('no leftover draft badge', !(await names(pg)).some((n) => n.includes('수정 중')), await names(pg));
    await item(pg, 'Main');
    await wait(pg, 100);
    check('no false conflict warning', !(await toasts(pg)).some((t) => t.startsWith('W:')), await toasts(pg));
    check('↶ still has the old text', await (async () => { await pg.click('#pdiff-undo'); return (await pg.val('#pdiff-orig')) === 'A main.'; })());
  });

  S('quick double tap on a switch', async (pg) => {
    await pg.evaluate(() => { window.__lat = 300; });
    await pg.open();
    const sw = '.pdiff-item:not(.scr) .pdiff-sw >> nth=0';
    await pg.click(sw);
    check('switch shows at once', await pg.$eval('.pdiff-item:not(.scr)', (e) => !e.classList.contains('en')));
    await wait(pg, 100);
    await pg.click(sw);
    await wait(pg, 1000);
    const s = await state(pg);
    check('ends in the last tapped state', s.A.enabled && s.live.enabled && await pg.$eval('.pdiff-item:not(.scr)', (e) => e.classList.contains('en')), s);
    await pg.evaluate(() => { window.__fail = true; });
    await pg.click(sw);
    await wait(pg, 500);
    check('switch reverts when saving fails', await pg.$eval('.pdiff-item:not(.scr)', (e) => e.classList.contains('en')));
  });

  S('open preset deleted', async (pg) => {
    await pg.open();
    await item(pg, 'Main');
    await pg.fill('#pdiff-orig', 'A DRAFT');
    await pg.click('#pdiff-back');
    await pickPreset(pg, 'B');
    await item(pg, 'Main');
    await pg.fill('#pdiff-orig', 'B DRAFT');
    await pg.click('#pdiff-close2');
    await pg.evaluate(() => { delete window.__files.B; });
    await pg.open();
    check('returns to list with a notice', (await pg.getAttribute('#pdiff-panel', 'data-view')) === 'list' && (await pg.textContent('#pdiff-mtitle')).includes('찾을 수 없어요'));
    await pg.click('#pdiff-mfoot button:first-child');
    await item(pg, 'Main');
    check('own draft untouched', (await pg.val('#pdiff-orig')) === 'A DRAFT', await pg.val('#pdiff-orig'));
  });

  S('toggle changed in ST while the panel was closed', async (pg) => {
    await pg.open();
    await item(pg, 'Main');
    await pg.click('#pdiff-close2');
    await pg.evaluate(() => { window.__inuse.prompts[0].content = 'ST EDIT'; });
    await pg.open();
    check('unedited toggle loads the new text', (await pg.val('#pdiff-orig')) === 'ST EDIT');
    await pg.fill('#pdiff-orig', 'MY DRAFT');
    await pg.click('#pdiff-close2');
    await pg.evaluate(() => { window.__inuse.prompts[0].content = 'ST EDIT 2'; });
    await pg.open();
    check('real draft kept', (await pg.val('#pdiff-orig')) === 'MY DRAFT');
    await pg.click('#pdiff-undo');
    check('↶ reaches the new saved text', (await pg.val('#pdiff-orig')) === 'ST EDIT 2');
    await pg.click('#pdiff-redo');
    check('↷ returns to the draft', (await pg.val('#pdiff-orig')) === 'MY DRAFT');
  });

  S('undone draft stays reachable after a refresh', async (pg) => {
    await pg.open();
    await item(pg, 'Main');
    await pg.fill('#pdiff-orig', 'MY LONG DRAFT');
    await wait(pg, 600);
    await pg.click('#pdiff-undo');
    await pg.click('#pdiff-close2');
    await pg.evaluate(() => { window.__inuse.prompts[0].content = 'ST EDIT'; });
    await pg.open();
    check('new text loaded', (await pg.val('#pdiff-orig')) === 'ST EDIT');
    await pg.click('#pdiff-undo');
    check('↶ reaches the draft', (await pg.val('#pdiff-orig')) === 'MY LONG DRAFT', await pg.val('#pdiff-orig'));
  });

  S('drafts made under in_use can be opened and saved', async (pg) => {
    await pg.open();
    await pickPreset(pg, 'in_use');
    await item(pg, 'Main');
    check('draft opens', (await pg.val('#pdiff-orig')) === 'IN USE DRAFT');
    await save(pg);
    await wait(pg, 200);
    check('live copy only, and says so', (await state(pg)).live.content === 'IN USE DRAFT' && (await toasts(pg)).some((t) => t.includes('실리에서 프리셋을 저장')));
    await pg.click('#pdiff-back');
    await pg.click('#pdiff-refresh');
    await pg.click('#pdiff-close1');
    await pg.open();
    check('in_use gone once done', !(await pg.$('#pdiff-sel option[value="in_use"]')));
  }, { before: (pg) => pg.evaluate(() => localStorage.setItem('pdiff:ws:in_use::main', JSON.stringify({
    base: 'A main.', draft: 'IN USE DRAFT', input: '', hist: ['IN USE DRAFT'], hpos: 0, skip: [] }))) });

  S('compare text kept when the toggle changed elsewhere', async (pg) => {
    await pg.open();
    await item(pg, 'Main');
    await pg.click('#pdiff-compare');
    await pg.fill('#pdiff-input', 'LONG PASTE');
    await pg.click('#pdiff-back');
    await pg.evaluate(() => { window.__inuse.prompts[0].content = 'ST EDIT'; });
    await pg.click('#pdiff-refresh');
    await item(pg, 'Main');
    check('pasted text kept, box is new text', (await pg.val('#pdiff-input')) === 'LONG PASTE' && (await pg.val('#pdiff-orig')) === 'ST EDIT');
    await pg.click('#pdiff-back');
    check('not marked as a draft', !(await names(pg)).some((n) => n.includes('수정 중')));
  });

  S('Windows line breaks are not an edit', async (pg) => {
    await pg.open();
    await item(pg, 'Win');
    check('no difference shown', !(await pg.textContent('#pdiff-ocnt')).includes('대비'), await pg.textContent('#pdiff-ocnt'));
    await pg.click('#pdiff-compare');
    await pg.click('#pdiff-back');
    await wait(pg, 100);
    check('no draft badge', !(await names(pg)).some((n) => n.includes('수정 중')), await names(pg));
  }, { presets: { A: { prompts: [P('w', 'Win', 'a\r\nb\r\n')], prompts_unused: [] } } });

  S('toggle not yet saved in the preset file', async (pg) => {
    await pg.evaluate(() => { window.__inuse.prompts.push({ id: 'new', name: 'Fresh', enabled: true, content: 'n' }); });
    await pg.open();
    await item(pg, 'Fresh');
    await pg.fill('#pdiff-orig', 'n2');
    await save(pg);
    await wait(pg, 200);
    check('live copy updated', (await pg.evaluate(() => window.__inuse.prompts[2].content)) === 'n2');
    check('told to save the preset', (await toasts(pg)).some((t) => t.includes('실리에서 프리셋을 저장')), await toasts(pg));
  });

  S('retry after a failed server save', async (pg) => {
    await pg.open();
    await pickPreset(pg, 'B');
    await item(pg, 'Main');
    await pg.fill('#pdiff-orig', 'EDIT');
    await pg.evaluate(() => { window.__fail = true; });
    await save(pg);
    await wait(pg, 150);
    check('failure reported', (await toasts(pg)).some((t) => t.startsWith('E:')));
    await pg.evaluate(() => { window.__fail = false; });
    await save(pg);
    await wait(pg, 150);
    check('no false conflict', !(await pg.isVisible('#pdiff-modal')));
    const db = await store(pg);
    check('original kept in history', db['pdiff:ver:B::main']?.map((v) => v.text).join() === 'B main.', db['pdiff:ver:B::main']);
  });

  S('order list with a missing toggle', async (pg) => {
    await pg.open();
    await pickPreset(pg, 'B');
    check('all other toggles listed', (await names(pg)).join().includes('Last'), await names(pg));
    await pg.click('.pdiff-item:not(.scr) .pdiff-sw >> nth=0');
    await wait(pg, 100);
    check('can still be written', (await state(pg)).B.enabled === false);
  }, { presets: { ...two(), B: { prompts: [P('main', 'Main', 'x'), null, P('z', 'Last', 'y')], prompts_unused: [] } } });

  S('two tabs keep each other\'s drafts and history', async (a) => {
    const b = await openPage(browser, { presets: two(), ctx: a.ctx });
    await a.open(); await b.open();
    await item(a, 'Main');
    for (const t of ['v1', 'v2']) { await a.fill('#pdiff-orig', t); await save(a); await wait(a, 100); }
    await a.click('#pdiff-back');
    await item(a, 'Code');
    await a.fill('#pdiff-orig', 'CODE DRAFT');
    await a.click('#pdiff-back');
    await b.click('.pdiff-item.scr');
    await b.fill('#pdiff-orig', 'scratch');
    await wait(b, 700);
    await b.click('#pdiff-close2');
    await b.open();
    await b.click('#pdiff-back');
    check('other tab sees the draft badge', (await names(b)).some((n) => n.includes('Code') && n.includes('수정 중')), await names(b));
    const c = await openPage(browser, { presets: two(), ctx: a.ctx });
    await c.open();
    await item(c, 'Code');
    check('draft survives', (await c.val('#pdiff-orig')) === 'CODE DRAFT');
    await c.click('#pdiff-back');
    await item(c, 'Main');
    await c.click('#pdiff-hist');
    await wait(c, 100);
    check('history survives', (await c.$$('#pdiff-mbody .pdiff-item')).length === 2);
    check('no errors in other tabs', !b.errs.length && !c.errs.length, [b.errs, c.errs]);
  });

  S('data hidden by an old index comes back', async (pg) => {
    await pg.open();
    check('draft badge rebuilt', (await names(pg)).some((n) => n.includes('Main') && n.includes('수정 중')), await names(pg));
    await item(pg, 'Main');
    check('draft opens', (await pg.val('#pdiff-orig')) === 'HIDDEN');
    check('old index removed', !('__meta' in await store(pg)));
  }, { before: (pg) => pg.evaluate(() => new Promise((res) => {
    const r = indexedDB.open('pdiff', 1);
    r.onupgradeneeded = () => r.result.createObjectStore('kv');
    r.onsuccess = () => {
      const tx = r.result.transaction('kv', 'readwrite'), s = tx.objectStore('kv');
      s.put({ base: 'A main.', draft: 'HIDDEN', input: '', hist: ['HIDDEN'], hpos: 0, skip: [] }, 'pdiff:ws:A::main');
      s.put({}, '__meta');
      tx.oncomplete = () => { r.result.close(); res(); };
    };
  })) });

  S('storage connection dropped by the browser', async (pg) => {
    await pg.open();
    await item(pg, 'Main');
    const cdp = await pg.ctx.newCDPSession(pg);
    await cdp.send('Storage.clearDataForOrigin', { origin: 'http://t.local', storageTypes: 'indexeddb' });
    await wait(pg, 200);
    await pg.fill('#pdiff-orig', 'AFTER');
    await wait(pg, 800);
    check('draft stored after reconnecting', (await store(pg))['pdiff:ws:A::main']?.draft === 'AFTER');
    check('no storage warning', !(await toasts(pg)).some((t) => t.includes('보관하지 못')), await toasts(pg));
  });

  S('newer localStorage copy wins', async (pg) => {
    await pg.open();
    await item(pg, 'Main');
    check('newer draft shown', (await pg.val('#pdiff-orig')) === 'NEWER');
    const db = await store(pg);
    check('histories merged', db['pdiff:ver:A::main'].map((v) => v.text).join() === 'one,two', db['pdiff:ver:A::main']);
    check('localStorage freed', (await pg.evaluate(() => Object.keys(localStorage).filter((k) => /^pdiff:(ws|ver)/.test(k)).length)) === 0);
  }, { before: (pg) => pg.evaluate(() => new Promise((res) => {
    const ws = (draft) => ({ base: 'A main.', draft, input: '', hist: [draft], hpos: 0, skip: [] });
    localStorage.setItem('pdiff:ws:A::main', JSON.stringify(ws('NEWER')));
    localStorage.setItem('pdiff:ver:A::main', JSON.stringify([{ t: 2, text: 'two' }]));
    const r = indexedDB.open('pdiff', 1);
    r.onupgradeneeded = () => r.result.createObjectStore('kv');
    r.onsuccess = () => {
      const tx = r.result.transaction('kv', 'readwrite'), s = tx.objectStore('kv');
      s.put(ws('OLD'), 'pdiff:ws:A::main');
      s.put([{ t: 1, text: 'one' }], 'pdiff:ver:A::main');
      tx.oncomplete = () => { r.result.close(); res(); };
    };
  })) });

  S('applying keeps spaces between sentences', async (pg) => {
    await pg.scratch();
    for (const [a, b] of [['Be kind.', 'Be kind. Be brief.'], ['A one. B two.', 'A one.'], ['고양이다. 강아지다.', '고양이다. 새다. 강아지다.'],
      ['One. Two.\nThree.', 'One. Two. New.\nThree.']]) {
      await pg.compare(a, b);
      await pg.click('#pdiff-applyall');
      check(`"${b.replace('\n', '⏎')}"`, (await pg.val('#pdiff-orig')) === b, await pg.val('#pdiff-orig'));
    }
  });

  S('editing a deleted part keeps line breaks', async (pg) => {
    await pg.scratch();
    for (const [a, b, want] of [['A\nB\nC', 'A\nC', 'A\nNEW\nC'], ['A\nB', 'A', 'A\nNEW'], ['A\nB', 'B', 'NEW\nB'], ['Aa. Bb. Cc.', 'Aa. Cc.', 'Aa. NEW Cc.']]) {
      await pg.compare(a, b);
      await pg.click('.pdiff-hed');
      await pg.fill('.pdiff-hedit textarea', 'NEW');
      await pg.click('.pdiff-hedit [data-act="ok"]');
      check(want.replace(/\n/g, '⏎'), (await pg.val('#pdiff-orig')) === want && (await pg.val('#pdiff-input')) === want, [await pg.val('#pdiff-orig'), await pg.val('#pdiff-input')]);
    }
  });

  S('edit box: emptied text and uneven line endings', async (pg) => {
    await pg.scratch();
    for (const [unit, a, b, type, want] of [['line', 'keep\nold line\nend', 'keep\nnew line\nend', '', 'keep\n\nend'],
      ['sent', 'Rule one.\nRule two.', 'Rule one.  \nRule new.\nRule two.', 'My rule.', 'Rule one.  \nMy rule.\nRule two.']]) {
      await pg.click(`[data-unit="${unit}"]`);
      await pg.compare(a, b);
      await pg.click('.pdiff-hed');
      await pg.fill('.pdiff-hedit textarea', type);
      await pg.click('.pdiff-hedit [data-act="ok"]');
      check(want.replace(/\n/g, '⏎'), (await pg.val('#pdiff-orig')) === want, await pg.val('#pdiff-orig'));
    }
  });

  S('open folds and [수정] boxes survive navigation', async (pg) => {
    await pg.scratch();
    const mid = Array.from({ length: 12 }, (_, i) => `line ${i}`).join('\n');
    await pg.compare(`one\n${mid}\ntwo\n${mid}\nthree`, `ONE x\n${mid}\nTWO x\n${mid}\nTHREE x`);
    await pg.click('.pdiff-foldbar >> nth=0');
    await pg.click('.pdiff-hed >> nth=0');
    await pg.fill('.pdiff-hedit textarea', 'typing…');
    await pg.click('#pdiff-next');
    check('fold stays open', (await pg.$$('#pdiff-result .pdiff-fold.open')).length === 1);
    check('typed text kept on ▶', (await pg.val('.pdiff-hedit textarea')) === 'typing…');
    await pg.click('.pdiff-hunk:not(.editing) .pdiff-hskip >> nth=0');
    check('typed text kept on skip', (await pg.val('.pdiff-hedit textarea')) === 'typing…');
    await pg.click('.pdiff-hunk:not(.editing) .pdiff-apply >> nth=0');
    check('typed text kept on applying another', (await pg.val('.pdiff-hedit textarea')) === 'typing…');
    await pg.click('.pdiff-hed >> nth=0').catch(() => {});
    await pg.focus('.pdiff-hedit textarea');
    await pg.keyboard.press('Escape');
    check('esc closes only the edit box', !(await pg.$('.pdiff-hedit')) && (await pg.getAttribute('#pdiff-panel', 'data-view')) === 'detail');
  });

  S('skip only the tapped one of identical changes', async (pg) => {
    await pg.scratch();
    await pg.click('[data-unit="line"]');
    const f = (v) => `top\nx: ${v}\nmid 1\nx: ${v}\nmid 2\nx: ${v}\nend`;
    await pg.compare(f(1), f(2));
    await pg.click('.pdiff-hskip >> nth=1');
    check('one skipped', (await pg.textContent('#pdiff-navcnt')) === '2곳 · 건너뜀 1', await pg.textContent('#pdiff-navcnt'));
    await pg.click('#pdiff-applyall');
    check('others applied', (await pg.val('#pdiff-orig')) === 'top\nx: 2\nmid 1\nx: 1\nmid 2\nx: 2\nend', await pg.val('#pdiff-orig'));
  });

  S('skips and open boxes stay on their own change', async (pg) => {
    await pg.scratch();
    await pg.click('[data-unit="line"]');
    await pg.compare('a1\nkeep\nb1\nkeep2\nc1', 'a2\nkeep\nb2\nkeep2\nc2');
    await pg.click('.pdiff-hskip >> nth=1');
    await pg.click('.pdiff-hed >> nth=0');
    await pg.fill('.pdiff-hedit textarea', 'a3');
    await pg.click('.pdiff-hedit [data-act="ok"]');
    await pg.fill('#pdiff-input', 'a3\nkeep\nb2\nkeep2\nc22');
    await wait(pg, 350);
    check('still skipped after nearby edits', (await pg.textContent('#pdiff-navcnt')) === '1/1 · 건너뜀 1', await pg.textContent('#pdiff-navcnt'));
    const css = (c) => ['a', 'b', 'c', 'd'].map((n) => `.${n} {\n  color: ${c};\n}`).join('\n');
    await pg.compare(css('red'), css('blue'));
    const hunk = (n) => `#pdiff-result .pdiff-hunk[data-h="${n}"]`;
    await pg.click(`${hunk(2)} .pdiff-hed`);
    await pg.fill(`${hunk(2)} textarea`, '  color: FOR_C;');
    await pg.click(`${hunk(1)} .pdiff-hed`);
    await pg.fill(`${hunk(1)} textarea`, '  color: FOR_B;');
    await pg.click(`${hunk(1)} [data-act="ok"]`);
    await pg.click('.pdiff-hedit [data-act="ok"]');
    check('typed text lands on its own rule', (await pg.val('#pdiff-orig')) === '.a {\n  color: red;\n}\n.b {\n  color: FOR_B;\n}\n.c {\n  color: FOR_C;\n}\n.d {\n  color: red;\n}', await pg.val('#pdiff-orig'));
  });

  S('skips saved by the previous version', async (pg) => {
    await pg.scratch();
    check('still skipped', (await pg.textContent('#pdiff-navcnt')) === '1곳 · 건너뜀 1', await pg.textContent('#pdiff-navcnt'));
  }, { before: (pg) => pg.evaluate(() => localStorage.setItem('pdiff:ws:__scratch', JSON.stringify({
    base: '', draft: 'A one.\nB two.\nC three.', input: 'A uno.\nB two.\nC tres.', cmp: true, hist: ['x'], hpos: 0, skip: ['A one.\n\u0000A uno.\n'] }))) });

  S('tapping an added ending shows its place', async (pg) => {
    await pg.scratch();
    for (const [a, b, box] of [['a cat here', 'a cats here', 'newbox'], ['저 고양이 봐', '저 고양이가 봐', 'newbox'], ['a cats here', 'a cat here', 'old']]) {
      await pg.compare(a, b);
      await pg.click(`.pdiff-${box} mark[data-g]`);
      check(`${a} → ${b}`, (await pg.$$(`.pdiff-${box === 'old' ? 'newbox' : 'old'} .act`)).length === 1);
    }
  });

  S('replacing keeps line breaks in the right place', async (pg) => {
    await pg.scratch();
    await pg.click('#pdiff-findbtn');
    await pg.click('#pdiff-frtog');
    for (const [text, q, r, want] of [
      ['.a{\n  color:red;', '.a { color: red;', '.a { color: blue;', '.a {\n  color: blue;'],
      ['고양이가 밥을\n먹었다.', '고양이가 밥을 먹었다.', '고양이가 맛있는 밥을 먹었다.', '고양이가 맛있는 밥을\n먹었다.'],
      ['red\nblue', 'red blue', 'green yellow', 'green\nyellow'],
      ['x {\n    height: 33px;\n    top: 1px;', 'x { height: 33px; top: 1px;', 'x { top: 1px;', 'x {\n    top: 1px;'],
      ['.a {\n  color: red;\n  width: 10px;\n}', 'color: red; width: 10px;', 'color: red; max-width: 50%;', '.a {\n  color: red;\n  max-width: 50%;\n}'],
      ['.a {\n  color: red;', '.a { color: red;', '.a { background-color: red;', '.a {\n  background-color: red;'],
      ['x\nBob', 'x Bob', 'x {{Bob}}', 'x\n{{Bob}}'],
      ['규칙\n이름을', '규칙 이름을', '규칙 **이름을**', '규칙\n**이름을**'],
      ['say hi\nthere', 'say hi there', '$& $1', null],
    ]) {
      await pg.fill('#pdiff-orig', text);
      await pg.fill('#pdiff-fq', q);
      await pg.fill('#pdiff-fr', r);
      await pg.click('#pdiff-frall');
      const got = await pg.val('#pdiff-orig');
      check(r, want === null ? got.replace(/\s/g, '') === '$&$1' : got === want, got);
    }
    await pg.evaluate(() => { const o = document.querySelector('#pdiff-orig'); o.value = ';\n'.repeat(21000); o.dispatchEvent(new Event('input')); });
    await pg.fill('#pdiff-fq', ';');
    await pg.fill('#pdiff-fr', ',');
    await wait(pg, 300);
    check('capped count is marked', (await pg.textContent('#pdiff-fcnt')).endsWith('/20000+'));
    await pg.click('#pdiff-frall');
    check('replace all has no cap', !(await pg.val('#pdiff-orig')).includes(';'));
  });

  S('find ◀ ▶ moves the mark without searching again', async (pg) => {
    await pg.scratch();
    await pg.fill('#pdiff-orig', 'aa bb aa cc aa');
    await pg.click('#pdiff-findbtn');
    await pg.fill('#pdiff-fq', 'aa');
    await pg.evaluate(() => { document.querySelector('.pdiff-hl.open mark').dataset.same = '1'; });
    const cnt = await pg.textContent('#pdiff-fcnt');
    await pg.click('#pdiff-fnext');
    check('position advanced', (await pg.textContent('#pdiff-fcnt')) !== cnt && (await pg.$$('.pdiff-hl mark.cur')).length === 1);
    check('layer not rebuilt', !!(await pg.$('.pdiff-hl mark[data-same]')));
    await pg.fill('#pdiff-orig', 'aa');
    await pg.click('#pdiff-fnext');
    check('edited text searched again', (await pg.textContent('#pdiff-fcnt')) === '1/1');
  });

  S('highlight layer under css zoom, and find after opening compare', async (pg) => {
    await pg.open();
    await item(pg, 'Main');
    await pg.click('#pdiff-orig');
    await pg.click('#pdiff-compare');
    await pg.click('#pdiff-findbtn');
    await pg.fill('#pdiff-fq', 'main');
    check('edit box searched, not the empty compare box', (await pg.textContent('#pdiff-fcnt')) === '1/1', await pg.textContent('#pdiff-fcnt'));
    const w = await pg.evaluate(() => ['#pdiff-orig', '#pdiff-hl-orig'].map((s) => document.querySelector(s).getBoundingClientRect().width));
    check('same width', Math.abs(w[0] - w[1]) < 0.05, w);
  }, { css: 'body{zoom:.85}' });

  S('tab on thousands of lines does not freeze', async (pg) => {
    await pg.scratch();
    await pg.click('[data-unit="line"]');
    const ms = await pg.evaluate(() => {
      const o = document.querySelector('#pdiff-orig');
      o.value = Array.from({ length: 4000 }, (_, i) => `line number ${i};`).join('\n');
      o.dispatchEvent(new Event('input'));
      o.focus(); o.select();
      const t = performance.now();
      o.dispatchEvent(new KeyboardEvent('keydown', { key: 'Tab', bubbles: true, cancelable: true }));
      return performance.now() - t;
    });
    check('fast', ms < 1500, ms);
    check('all indented', (await pg.val('#pdiff-orig')).split('\n').every((l) => l[0] === '\t'));
  });

  for (const width of [390, 393]) {
    S(`highlight layer wraps like the box (${width}px)`, async (pg) => {
      await pg.scratch();
      const bad = await pg.evaluate(async () => {
        const ta = document.querySelector('#pdiff-orig'), q = document.querySelector('#pdiff-fq');
        document.querySelector('#pdiff-findbtn').click();
        q.value = 'word';
        q.dispatchEvent(new Event('input'));
        const a = ta.getBoundingClientRect().width, b = document.querySelector('#pdiff-hl-orig').getBoundingClientRect().width;
        return { a, b, shadow: getComputedStyle(document.querySelector('#pdiff-hl-orig')).textShadow };
      });
      check('same width, no shadow', Math.abs(bad.a - bad.b) < 0.02 && bad.shadow === 'none', bad);
    }, { css: 'body{text-shadow:0 0 2px #000}', context: { viewport: { width, height: 800 }, deviceScaleFactor: 3, isMobile: true, hasTouch: true } });
  }

  S('find button uses the box tapped last (touch)', async (pg) => {
    await pg.scratch();
    await pg.compare('alpha', 'beta beta');
    await pg.tap('#pdiff-input');
    await pg.tap('#pdiff-findbtn');
    await pg.fill('#pdiff-fq', 'beta');
    check('compare box searched', (await pg.textContent('#pdiff-fcnt')).endsWith('/2'), await pg.textContent('#pdiff-fcnt'));
    await pg.tap('#pdiff-findbtn');
    await pg.tap('#pdiff-orig');
    await pg.tap('#pdiff-findbtn');
    await pg.fill('#pdiff-fq', 'alpha');
    check('edit box searched', (await pg.textContent('#pdiff-fcnt')) === '1/1', await pg.textContent('#pdiff-fcnt'));
  }, { context: { viewport: { width: 360, height: 800 }, isMobile: true, hasTouch: true } });

  S('keys inside the panel stay inside', async (pg) => {
    await pg.evaluate(() => { window.K = []; document.addEventListener('keydown', (e) => window.K.push(e.key)); });
    await pg.open();
    await item(pg, 'Code');
    await pg.focus('#pdiff-orig');
    await pg.keyboard.press('Control+h');
    await pg.focus('#pdiff-fr');
    await pg.keyboard.press('Control+Enter');
    await pg.keyboard.press('ArrowRight');
    check('ST hotkeys not reached', (await pg.evaluate(() => window.K.length)) === 0, await pg.evaluate(() => window.K));
    // Enter on the save popup confirms instead of typing behind it
    await pg.keyboard.press('Escape');
    await pg.fill('#pdiff-orig', 'NEW');
    await pg.focus('#pdiff-orig');
    await pg.keyboard.press('Control+s');
    await pg.keyboard.press('Enter');
    await wait(pg, 150);
    check('enter saves what was shown', (await pg.evaluate(() => window.__files.A.prompts[1].content)) === 'NEW' && (await pg.val('#pdiff-orig')) === 'NEW');
    // Tab indents every selected line and can be undone
    await pg.click('[data-unit="line"]').catch(() => {});
    await pg.click('#pdiff-compare');
    await pg.click('[data-unit="line"]');
    await pg.fill('#pdiff-input', 'a\nb\n\nc');
    await pg.focus('#pdiff-input');
    await pg.keyboard.press('Control+a');
    await pg.keyboard.press('Tab');
    check('tab indents lines', (await pg.val('#pdiff-input')) === '\ta\n\tb\n\n\tc', await pg.val('#pdiff-input'));
    await pg.keyboard.press('Control+z');
    check('ctrl+z in compare box', (await pg.val('#pdiff-input')) === 'a\nb\n\nc', await pg.val('#pdiff-input'));
  });

  S('Tavern Helper missing', async (pg) => {
    await pg.evaluate(() => { delete window.TavernHelper; ['getPresetNames', 'getLoadedPresetName', 'getPreset'].forEach((n) => delete window[n]); });
    await pg.open();
    check('told what is needed', (await pg.textContent('#pdiff-list')).includes('Tavern Helper'), await pg.textContent('#pdiff-list'));
    await pg.click('.pdiff-item.scr');
    await pg.waitForSelector('#pdiff-panel[data-view="detail"]');
    await pg.compare('a', 'b');
    check('free compare still works', (await pg.textContent('#pdiff-navcnt')) === '1곳');
  });

  S('delete popup does not focus the delete button', async (pg) => {
    await pg.open();
    await item(pg, 'Main');
    await pg.fill('#pdiff-orig', 'x');
    await pg.click('#pdiff-back');
    await pg.click('#pdiff-clean');
    await wait(pg, 200);
    await pg.click('#pdiff-mbody .pdiff-item:last-child');
    check('cancel focused', (await pg.evaluate(() => document.activeElement.textContent)) === '취소');
  });

  S('theme colours reset', async (pg) => {
    const row = (css) => pg.evaluate((c) => { document.querySelector('.completion_prompt_manager_prompt').style.cssText = c; }, css);
    await pg.evaluate(() => { const d = document.createElement('div'); d.className = 'completion_prompt_manager_prompt'; document.body.append(d); });
    const bg = () => pg.evaluate(() => document.querySelector('#pdiff-panel').style.getPropertyValue('--pd-bg'));
    await row('background:rgb(255,255,255)');
    await pg.open();
    const first = await bg();
    await pg.click('#pdiff-close1');
    await row('background:transparent');
    await pg.open();
    check('old background cleared', first === 'rgb(255, 255, 255)' && (await bg()) === '', [first, await bg()]);
  });
};
