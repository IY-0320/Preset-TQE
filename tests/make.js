// New toggles, new presets, and saving only what changed (called from run.js).
// Here SillyTavern's own preset data is the source of truth, and the Tavern Helper calls read from it.
module.exports = ({ scenario, check, browser }) => {
  const wait = (pg, ms = 150) => pg.waitForTimeout(ms);
  const ok = async (pg, ms) => { await pg.click('#pdiff-mfoot button:last-child'); await wait(pg, ms); };
  const set = (pg, k, v) => pg.fill(`.pdiff-make [data-k="${k}"]`, v);
  const get = (pg) => pg.evaluate(() => ({ disk: window.__disk, mem: Object.fromEntries(Object.entries(window.__names).map(([n, i]) => [n, window.__list[i]])), live: window.__oai, T: window.T, posts: window.__posts,
    loaded: window.__loaded, open: document.getElementById('pdiff-modal').classList.contains('open'), view: document.getElementById('pdiff-panel').dataset.view, sel: document.getElementById('pdiff-sel').value }));
  const order = (raw) => raw.prompt_order.find((o) => o.character_id === 100001).order;
  const names = (raw) => order(raw).map((o) => raw.prompts.find((p) => p.identifier === o.identifier).name + (o.enabled ? '' : '-')).join();

  const before = (pg) => pg.evaluate(() => {
    const clone = (x) => JSON.parse(JSON.stringify(x));
    const P = (identifier, name, content, x) => ({ identifier, name, role: 'system', content, system_prompt: false, marker: false, ...x });
    const chat = { identifier: 'chatHistory', name: 'Chat History', system_prompt: true, marker: true };
    const mk = (prompts, rest) => ({ max_context_unlocked: false, inline_image_quality: 'high', extensions: { regex_scripts: [{ id: 'r', substituteRegex: 2 }] }, ...rest,
      prompts, prompt_order: [{ character_id: 100000, order: [] }, { character_id: 100001, order: prompts.filter((p) => p.name !== 'Unused').map((p) => ({ identifier: p.identifier, enabled: true })) }] });
    const A = mk([P('main', 'Main', 'A main.', { injection_trigger: ['continue'], forbid_overrides: true }), chat, P('x1', 'Code', 'a', { injection_depth: 7, system_prompt: undefined }), P('u1', 'Unused', 'u')], { temperature: 0.7 });
    window.__disk = { A, B: mk([P('main', 'Main', 'B main.')], { temperature: 1 }) };
    window.__disk = clone(window.__disk);
    window.__default = { openai_max_tokens: 300, wi_format: '{0}', new_chat_prompt: '[Start]', prompts: [{ identifier: 'main', name: 'Main Prompt', system_prompt: true, role: 'system', content: 'DEFAULT' }, chat, { identifier: 'enhanceDefinitions', name: 'Enhance', system_prompt: true, content: 'E' }],
      prompt_order: [{ character_id: 100001, order: [{ identifier: 'main', enabled: true }, { identifier: 'enhanceDefinitions', enabled: false }, { identifier: 'chatHistory', enabled: true }] }] };
    window.__list = Object.values(clone(window.__disk)); window.__names = { A: 0, B: 1 };
    const { temperature, ...rest } = clone(window.__disk.A);
    window.__oai = { ...rest, temp_openai: temperature, openai_max_tokens: 8000, reasoning_effort: 'undefined', min_p_openai: null, wi_format: '<lore>', assistant_prefill: 'Sure', use_sysprompt: true, custom_url: 'http://secret' };
    window.__loaded = 'A'; window.__posts = []; window.__saved = 0;
    let once = [];
    window.SillyTavern = { getContext: () => ({
      getRequestHeaders: () => ({ 'X-T': '1' }), extensionSettings: { disabledExtensions: [] }, eventTypes: { OAI_PRESET_CHANGED_AFTER: 'after' },
      eventSource: { once: (t, f) => once.push(f), removeListener: () => {} }, saveSettingsDebounced: () => { window.__saved++; },
      getPresetManager: () => ({ getPresetList: () => ({ presets: window.__list, preset_names: window.__names }), select: { append: (o) => { window.__opt = [o.value, o.textContent]; } } }), chatCompletionSettings: window.__oai,
    }) };
    window.fetch = async (url, o) => {
      const body = JSON.parse(o.body);
      window.__posts.push(url);
      await new Promise((r) => setTimeout(r, window.__lat || 0));
      if (window.__fail && url.includes(window.__fail)) return { ok: false, status: 500 };
      if (url.endsWith('/save')) { window.__disk[body.name] = body.preset; return { ok: true, json: async () => ({ name: body.name }) }; }
      return { ok: true, json: async () => (url.endsWith('/restore') ? { isDefault: true, preset: clone(window.__default) } : { openai_setting_names: Object.keys(window.__disk) }) };
    };
    // the shape Tavern Helper returns
    const conv = (raw) => {
      const ord = raw.prompt_order.find((o) => o.character_id === 100001).order;
      const one = (p, enabled) => ({ id: p.identifier, name: p.name, enabled, role: p.role || 'system', ...(p.marker || typeof p.system_prompt !== 'boolean' ? {} : { content: p.content }) });
      return clone({ settings: {}, prompts: ord.map((o) => one(raw.prompts.find((p) => p.identifier === o.identifier), o.enabled)), prompts_unused: raw.prompts.filter((p) => !ord.some((o) => o.identifier === p.identifier)).map((p) => one(p, false)) });
    };
    window.__th = {
      getPresetNames: () => ['in_use', ...Object.keys(window.__names)], getLoadedPresetName: () => window.__loaded,
      getPreset: (n) => conv(n === 'in_use' ? window.__oai : window.__list[window.__names[n]]),
      updatePresetWith: async () => { throw new Error('rewrites the whole preset'); },
      loadPreset: (n) => { // the name changes at once, the content a little later (like SillyTavern)
        window.__loaded = n;
        setTimeout(() => { Object.assign(window.__oai, clone(window.__list[window.__names[n]])); once.splice(0).forEach((f) => f()); }, 200);
        return true;
      },
    };
  });
  const S = (name, fn) => scenario(browser, `make: ${name}`, async (pg) => {
    await pg.evaluate(() => Object.assign(window.TavernHelper || window, window.__th));
    await pg.open();
    await fn(pg);
  }, { before });
  const main = async (pg) => { await pg.click('.pdiff-item:not(.scr):has(.pdiff-name:text("Main"))'); await pg.waitForSelector('#pdiff-panel[data-view="detail"]'); };

  S('new toggle in the loaded preset', async (pg) => {
    // a toggle SillyTavern has not saved into the preset yet: the neighbour is missing in the file
    await pg.evaluate(() => { window.__oai.prompts.push({ identifier: 'n1', name: 'Unsaved', content: '' }); window.__oai.prompt_order[1].order.splice(1, 0, { identifier: 'n1', enabled: true }); });
    await pg.click('#pdiff-refresh'); await wait(pg);
    await pg.click('#pdiff-newtog');
    check('unused toggles are not offered as a place', !(await pg.textContent('.pdiff-make [data-k="at"]')).includes('Unused'));
    await ok(pg);
    let s = await get(pg);
    check('a name is needed', s.open && !s.posts.length && s.T.length > 0, s.T);
    await set(pg, 'name', 'gone');
    await pg.keyboard.press('Escape'); await pg.click('#pdiff-newtog'); // cancel makes nothing
    await set(pg, 'name', ' <b>문체</b> ');
    await pg.selectOption('.pdiff-make [data-k="role"]', 'user');
    await pg.focus('.pdiff-make [data-k="name"]'); await pg.keyboard.press('Enter'); await wait(pg, 300);
    s = await get(pg);
    check('file: above the chat history', names(s.disk.A) === 'Main,<b>문체</b>,Chat History,Code' && names(s.mem.A) === names(s.disk.A), names(s.disk.A));
    check('live: above the chat history, unsaved toggle kept', names(s.live) === 'Main,Unsaved,<b>문체</b>,Chat History,Code', names(s.live));
    const a = s.disk.A.prompts.at(-1), b = s.live.prompts.at(-1);
    check('same id, right settings', a.identifier === b.identifier && a.identifier.length === 36 && a.role === 'user' && a.content === '' && a.injection_position === 0 && a.system_prompt === false && a.marker === false, a);
    check('opens in the editor', s.view === 'detail' && !s.open && (await pg.textContent('#pdiff-title')) === '<b>문체</b>');
    await pg.fill('#pdiff-orig', 'short'); await pg.click('#pdiff-save'); await ok(pg, 300);
    s = await get(pg);
    check('can be written and saved', s.disk.A.prompts.at(-1).content === 'short' && s.live.prompts.at(-1).content === 'short', s.T);
  });

  S('new toggle in another preset, at a depth, on top', async (pg) => {
    await pg.selectOption('#pdiff-sel', 'B'); await wait(pg);
    const was = await get(pg);
    await pg.click('#pdiff-newtog');
    check('no chat history: at the end', (await pg.inputValue('.pdiff-make [data-k="at"]')) === '1');
    check('depth hidden first', !(await pg.isVisible('.pdiff-make [data-k="depth"]')));
    await set(pg, 'name', 'Deep'); await pg.selectOption('.pdiff-make [data-k="at"]', '0');
    await pg.selectOption('.pdiff-make [data-k="pos"]', 'in_chat'); await set(pg, 'depth', '2'); await pg.uncheck('.pdiff-make [data-k="on"]');
    await ok(pg, 300);
    const s = await get(pg), p = s.disk.B.prompts.at(-1);
    check('written as chosen', names(s.disk.B) === 'Deep-,Main' && p.injection_position === 1 && p.injection_depth === 2, p);
    check('nothing else is touched', JSON.stringify([s.live, s.disk.A]) === JSON.stringify([was.live, was.disk.A]));
  });

  S('new toggle: a failed save leaves nothing, and trying again makes one', async (pg) => {
    const was = await get(pg);
    await pg.evaluate(() => { window.__fail = '/save'; });
    await pg.click('#pdiff-newtog'); await set(pg, 'name', 'X'); await ok(pg, 300);
    let s = await get(pg);
    check('says so and keeps what was typed', s.open && s.T.at(-1).startsWith('E:') && (await pg.inputValue('.pdiff-make [data-k="name"]')) === 'X', s.T);
    check('file, list and live settings are untouched', JSON.stringify([s.disk, s.mem, s.live]) === JSON.stringify([was.disk, was.mem, was.live]));
    await pg.evaluate(() => { window.__fail = ''; });
    await ok(pg, 300);
    s = await get(pg);
    check('one toggle', names(s.disk.A) === 'Main,X,Chat History,Code' && names(s.live) === names(s.disk.A), names(s.disk.A));
  });

  S('cancelled while being made', async (pg) => {
    await pg.evaluate(() => { window.__lat = 250; });
    await pg.click('#pdiff-newpre'); await set(pg, 'name', 'N'); await pg.check('.pdiff-make [data-k="use"]'); await ok(pg, 50);
    await pg.keyboard.press('Escape'); await wait(pg, 700);
    let s = await get(pg);
    check('before the preset is written: nothing is made', !s.disk.N && !s.mem.N && s.loaded === 'A' && s.sel === 'A', s.posts);
    await pg.click('#pdiff-newpre'); await set(pg, 'name', 'N'); await pg.check('.pdiff-make [data-k="use"]'); await ok(pg, 350);
    await pg.keyboard.press('Escape'); await wait(pg, 700);
    s = await get(pg);
    check('while it is written: made, but nothing switches', !!s.disk.N && !!s.mem.N && s.loaded === 'A' && s.sel === 'A' && s.T.at(-1).includes('N'), s.T);
    await pg.click('#pdiff-newtog'); await set(pg, 'name', 'X'); await ok(pg, 50);
    await pg.keyboard.press('Escape'); await wait(pg, 700);
    s = await get(pg);
    check('a toggle does not open by itself', s.view === 'list' && names(s.disk.A) === 'Main,X,Chat History,Code' && (await pg.textContent('#pdiff-list')).includes('X'));
  });

  S('new preset from the SillyTavern default', async (pg) => {
    await pg.evaluate(() => { window.__lat = 100; });
    const was = await get(pg);
    await pg.click('[data-filter="draft"]'); await pg.fill('#pdiff-search', 'zzz');
    await pg.click('#pdiff-newpre');
    for (const bad of ['', 'a', 'a/b', 'in_use', 'x.', 'NUL', '가'.repeat(80)]) { await set(pg, 'name', bad); await ok(pg, 30); }
    let s = await get(pg);
    check('bad and taken names are refused', s.open && !s.posts.length && s.T.length === 7, s.T);
    await set(pg, 'name', ' 새   작품 '); // Tavern Helper shows runs of spaces as one
    await pg.evaluate(() => { const b = document.querySelector('#pdiff-mfoot button:last-child'); b.click(); b.click(); });
    await wait(pg, 600);
    s = await get(pg);
    const f = s.disk['새 작품'];
    check('made once, chosen in the list', s.posts.filter((u) => u.endsWith('/save')).length === 1 && s.sel === '새 작품' && !s.open && (await pg.evaluate(() => window.__opt.join())) === '2,새 작품', s.T);
    check('default prompts in order', f && names(f) === 'Main Prompt,Enhance-,Chat History' && f.prompts[0].content === 'DEFAULT', f);
    check('settings in use, without the connection', f.temperature === 0.7 && f.openai_max_tokens === 8000 && f.max_context_unlocked === false && f.inline_image_quality === 'high' && !('custom_url' in f) && !('reasoning_effort' in f) && !('min_p' in f) && !f.extensions.regex_scripts, f);
    check('every other setting has a value of its own', f.wi_format === '{0}' && f.new_chat_prompt === '[Start]' && f.assistant_prefill === '' && f.use_sysprompt === true, f);
    check('all toggles are shown', (await pg.$$eval('.pdiff-item', (e) => e.length)) === 4);
    check('SillyTavern keeps its preset', s.loaded === 'A' && JSON.stringify([s.live, s.disk.A]) === JSON.stringify([was.live, was.disk.A]));
  });

  S('new preset, also chosen in SillyTavern', async (pg) => {
    await pg.click('#pdiff-newpre'); await set(pg, 'name', 'N'); await pg.check('.pdiff-make [data-k="use"]'); await ok(pg, 500);
    const s = await get(pg);
    check('switched, and the list shows the new content', s.loaded === 'N' && (await pg.textContent('#pdiff-list')).includes('Main Prompt'), s.T);
  });

  S('new preset: failures and names taken elsewhere', async (pg) => {
    await pg.click('#pdiff-newpre'); await set(pg, 'name', 'N');
    for (const step of ['/restore', '/settings/get', '/save']) {
      await pg.evaluate((f) => { window.__fail = f; }, step);
      await ok(pg, 100);
      const s = await get(pg);
      check(`${step} fails: nothing is left`, s.open && !s.disk.N && !s.mem.N && s.T.at(-1).startsWith('E:'), s.T);
    }
    // made on another device after this page was opened
    await pg.evaluate(() => { window.__fail = ''; window.__disk.n = { mine: 1 }; });
    await ok(pg, 100);
    let s = await get(pg);
    check('a file from another device is not overwritten', s.open && s.disk.n.mine === 1 && !s.disk.N && s.T.at(-1).startsWith('E:'), s.T);
    await pg.evaluate(() => { delete window.__disk.n; });
    await ok(pg, 100);
    s = await get(pg);
    check('works when tried again', !s.open && !!s.disk.N, s.T);
  });

  S('new preset with the name of a deleted one', async (pg) => {
    await pg.click('#pdiff-newpre'); await set(pg, 'name', 'N'); await ok(pg, 200);
    await main(pg);
    await pg.fill('#pdiff-orig', 'one'); await pg.click('#pdiff-save'); await ok(pg, 200);
    await pg.fill('#pdiff-orig', 'old draft'); await wait(pg, 400); await pg.click('#pdiff-back');
    check('draft is there', (await pg.textContent('#pdiff-list')).includes('수정 중'));
    await pg.evaluate(() => { delete window.__disk.N; delete window.__names.N; });
    await pg.click('#pdiff-refresh'); await wait(pg);
    await pg.click('#pdiff-newpre'); await set(pg, 'name', 'N'); await ok(pg, 200);
    check('no old draft', !(await pg.textContent('#pdiff-list')).includes('수정 중'));
    await main(pg);
    check('default content', (await pg.inputValue('#pdiff-orig')) === 'DEFAULT');
    await pg.click('#pdiff-hist'); await wait(pg);
    check('no old history', (await pg.textContent('#pdiff-mbody')).includes('아직 저장 이력이 없어요'));
  });

  S('saving changes only what was changed', async (pg) => {
    const was = await get(pg);
    await pg.evaluate(() => { window.__lat = 120; });
    await pg.click('.pdiff-item:has-text("Main") .pdiff-sw'); await pg.click('.pdiff-item:has-text("Code") .pdiff-sw');
    await wait(pg, 700);
    await main(pg);
    await pg.fill('#pdiff-orig', 'NEW'); await pg.click('#pdiff-save'); await ok(pg, 300);
    const s = await get(pg);
    const want = (raw) => { const c = JSON.parse(JSON.stringify(raw)); order(c)[0].enabled = false; order(c)[2].enabled = false; c.prompts[0].content = 'NEW'; return JSON.stringify(c); };
    check('file', JSON.stringify(s.disk.A) === want(was.disk.A), s.disk.A);
    check('SillyTavern list', JSON.stringify(s.mem.A) === want(was.mem.A), s.mem.A);
    check('settings in use', JSON.stringify(s.live) === want(was.live), s.live);
    check('one request each, settings saved', s.posts.length === 3 && (await pg.evaluate(() => window.__saved)) === 3, s.posts);
  });

  S('a toggle without a system_prompt value', async (pg) => {
    const open = async () => { await pg.click('.pdiff-item:has-text("Code")'); await pg.waitForSelector('#pdiff-panel[data-view="detail"]'); };
    await open();
    check('its text is shown', (await pg.inputValue('#pdiff-orig')) === 'a');
    for (const v of ['one', 'two']) { await pg.fill('#pdiff-orig', v); await pg.click('#pdiff-save'); await ok(pg, 200); }
    let s = await get(pg);
    check('saves twice without a false conflict', !s.open && s.disk.A.prompts[2].content === 'two', s.T);
    await pg.click('#pdiff-back'); await pg.click('#pdiff-refresh'); await wait(pg); await open();
    check('and shows the saved text', (await pg.inputValue('#pdiff-orig')) === 'two');
  });

  S('the preset is chosen in SillyTavern while it is being saved', async (pg) => {
    await pg.selectOption('#pdiff-sel', 'B'); await wait(pg);
    await main(pg);
    await pg.evaluate(() => { window.__lat = 600; });
    await pg.fill('#pdiff-orig', 'EDIT'); await pg.click('#pdiff-save'); await ok(pg, 50);
    await pg.evaluate(() => { window.__th.loadPreset('B'); });
    await wait(pg, 800);
    const s = await get(pg);
    check('settings in use get the new text', s.live.prompts[0].content === 'EDIT' && s.disk.B.prompts[0].content === 'EDIT', s.live.prompts);
  });

  S('an old preset file without an order', async (pg) => {
    await pg.evaluate(() => { [window.__list[0], window.__disk.A].forEach((p) => p.prompt_order.pop()); });
    const was = await get(pg);
    await pg.click('.pdiff-item:has-text("Main") .pdiff-sw'); await wait(pg, 200);
    const s = await get(pg);
    check('switches only the settings in use, and says so', order(s.live)[0].enabled === false && JSON.stringify(s.disk) === JSON.stringify(was.disk) && s.T.at(-1).startsWith('I:'), s.T);
  });

  S('quick edit boxes of SillyTavern', async (pg) => {
    await pg.evaluate(() => { const b = document.createElement('textarea'); b.id = 'main_prompt_quick_edit_textarea'; b.value = 'A main.'; document.body.append(b); });
    await main(pg);
    await pg.fill('#pdiff-orig', 'NEW'); await pg.click('#pdiff-save'); await ok(pg, 200);
    check('get the new text', (await pg.inputValue('#main_prompt_quick_edit_textarea')) === 'NEW');
  });

  S('the same new preset twice on a slow server', async (pg) => {
    await pg.evaluate(() => { window.__lat = 300; });
    await pg.click('#pdiff-newpre'); await set(pg, 'name', 'N'); await ok(pg, 400); await pg.keyboard.press('Escape');
    await pg.click('#pdiff-newpre'); await set(pg, 'name', 'N'); await ok(pg, 900);
    const s = await get(pg);
    check('made once', s.posts.filter((u) => u.endsWith('/save')).length === 1 && s.T.at(-1).startsWith('E:') | s.T.at(-1).startsWith('W:'), [s.posts, s.T]);
  });

  S('a failed switch changes nothing', async (pg) => {
    const was = await get(pg);
    await pg.evaluate(() => { window.__fail = '/save'; });
    await pg.click('.pdiff-item:has-text("Main") .pdiff-sw'); await wait(pg, 200);
    const s = await get(pg);
    check('nothing changed', JSON.stringify([s.disk, s.mem, s.live]) === JSON.stringify([was.disk, was.mem, was.live]) && s.T.at(-1).startsWith('E:'), s.T);
  });
};
