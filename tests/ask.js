// Scenarios for the AI teacher (called from run.js). SillyTavern's connection profile service is mocked;
// each request waits in window.__req until the scenario feeds it.
module.exports = ({ scenario, check, openPage, browser }) => {
  const wait = (pg, ms) => pg.waitForTimeout(ms);
  const mock = (pg, profiles = [{ id: 'p1', name: 'Teacher', model: 'm1' }]) => pg.evaluate((profiles) => {
    window.__req = [];
    const svc = {
      getSupportedProfiles: () => profiles,
      sendRequest: async (id, messages, max, custom) => {
        const r = { id, messages, max, stream: custom.stream, q: [], wake: () => {} };
        window.__req.push(r);
        r.push = (x) => { r.q.push(x); r.wake(); };
        custom.signal.addEventListener('abort', () => r.push({ err: 'aborted' }));
        return async function* () {
          let text = '';
          while (true) {
            while (!r.q.length) await new Promise((ok) => { r.wake = ok; });
            const x = r.q.shift();
            if (x.end) return;
            if (x.err) throw new Error('API request failed', { cause: new Error(x.err) });
            text += x.t || '';
            yield { text, swipes: [], state: { reasoning: x.think || '' } };
          }
        };
      },
    };
    window.SillyTavern = { getContext: () => ({ ConnectionManagerRequestService: svc, extensionSettings: { disabledExtensions: window.__off || [] } }) };
  }, profiles);
  const feed = async (pg, ...xs) => { await pg.evaluate((xs) => xs.forEach((x) => window.__req.at(-1).push(x)), xs); await wait(pg, 150); };
  const item = async (pg, name) => {
    await pg.click(`.pdiff-item:not(.scr):has(.pdiff-name:text("${name}"))`);
    await pg.waitForSelector('#pdiff-panel[data-view="detail"]');
  };
  // The question goes out after the picked material is read, so wait for the request (or give up when none is expected).
  const sent = (pg, n) => pg.waitForFunction((n) => (window.__req || []).length > n, n, { timeout: 700, polling: 10 }).catch(() => {});
  const reqs = (pg) => pg.evaluate(() => (window.__req || []).length);
  const ask = async (pg, q) => { const n = await reqs(pg); await pg.fill('#pdiff-askq', q); await pg.click('#pdiff-asksend'); await sent(pg, n); await wait(pg, 60); };
  const show = async (pg) => { await pg.click('#pdiff-askbtn'); await wait(pg, 120); };
  const start = async (pg, name = 'Main') => { await pg.open(); await item(pg, name); await show(pg); };
  const log = (pg) => pg.textContent('#pdiff-asklog');
  const toasts = (pg) => pg.evaluate(() => window.T.join('|'));
  const req = (pg) => pg.evaluate(() => { const r = window.__req.at(-1); return { id: r.id, max: r.max, stream: r.stream, messages: r.messages }; });
  const live = (pg) => pg.evaluate(() => !!document.getElementById('pdiff-asklive'));

  scenario(browser, 'ask: question, material, answer', async (pg) => {
    await mock(pg);
    await pg.open(); await item(pg, 'Main');
    await pg.fill('#pdiff-orig', 'Edited {{char}} text');
    await show(pg);
    check('single profile is picked', (await pg.inputValue('#pdiff-askprof')) === 'p1');
    check('no compare chip without compare text', !(await pg.isVisible('[data-quick="4"]')));
    await ask(pg, 'How is it?');
    let r = await req(pg);
    check('streams through the profile', r.id === 'p1' && r.stream === true && r.max === 8000, r);
    check('sends the text being edited, macros untouched', r.messages[0].role === 'system' && r.messages[0].content.includes('Edited {{char}} text'));
    check('question is last', r.messages.at(-1).content === 'How is it?' && r.messages.length === 2);
    check('other toggles are not sent', !r.messages[0].content.includes('return 1'));
    check('box is cleared', (await pg.inputValue('#pdiff-askq')) === '');
    check('waiting shown', (await log(pg)).includes('기다리는'));
    await feed(pg, { think: 'hm' });
    check('thinking shown', (await log(pg)).includes('생각하는'));
    await feed(pg, { t: '**Good** <img src=x onerror="window.__xss=1">' });
    check('answer streams in', (await log(pg)).includes('Good'));
    await feed(pg, { end: 1 });
    check('done', !(await live(pg)));
    check('markdown shown', (await pg.textContent('.pdiff-am.ai b')) === 'Good');
    check('html in the answer is only text', (await pg.locator('#pdiff-asklog img').count()) === 0 && !(await pg.evaluate(() => window.__xss)));
    await ask(pg, 'Second');
    r = await req(pg);
    check('earlier turns are sent', r.messages.map((m) => m.role).join() === 'system,user,assistant,user');
    await feed(pg, { t: 'ok' }, { end: 1 });
    await pg.reload(); await pg.install(); await mock(pg);
    await start(pg);
    check('talk survives a reload', (await pg.locator('.pdiff-am').count()) === 4);
    check('preset was never written', await pg.evaluate(() => window.__files === undefined || window.__files.A.prompts[0].content.startsWith('Hello')));
  });

  scenario(browser, 'ask: revised text goes to compare', async (pg) => {
    await mock(pg);
    await start(pg);
    await ask(pg, 'Fix');
    await feed(pg, { t: 'Here:\n<수정본>\nHello world. I like' });
    check('no button while writing', (await pg.locator('[data-ask="use"]').count()) === 0);
    await feed(pg, { t: ' dogs.\nSecond line here.\n</수정본>\nBecause.' }, { end: 1 });
    await pg.click('[data-ask="use"]');
    await wait(pg, 100);
    check('in the compare box', (await pg.val('#pdiff-input')) === 'Hello world. I like dogs.\nSecond line here.');
    check('edit box untouched', (await pg.val('#pdiff-orig')).includes('cats'));
    check('back on the toggle', !(await pg.isVisible('#pdiff-ask')) && (await pg.textContent('#pdiff-navcnt')) === '1곳');
    await pg.click('#pdiff-applyall'); await wait(pg, 100);
    check('applied', (await pg.val('#pdiff-orig')) === 'Hello world. I like dogs.\nSecond line here.');
    await pg.fill('#pdiff-input', 'my own'); await show(pg);
    check('compare chip shown', await pg.isVisible('[data-quick="4"]'));
    await pg.evaluate(() => {}); await pg.click('#pdiff-askback');
    await pg.click('#pdiff-clear'); await pg.fill('#pdiff-input', 'my own text'); await show(pg);
    await pg.click('[data-ask="use"]');
    check('asks before replacing my text', await pg.isVisible('#pdiff-modal'));
    await pg.click('#pdiff-mfoot button:first-child');
    check('kept', (await pg.val('#pdiff-input')) === 'my own text');
  });

  scenario(browser, 'ask: cut off answer cannot be used', async (pg) => {
    await mock(pg);
    await start(pg);
    await ask(pg, 'Fix');
    await feed(pg, { t: '<수정본>\nHalf' }, { err: 'server died' });
    check('text kept with the reason', (await log(pg)).includes('Half') && (await log(pg)).includes('server died'), await log(pg));
    check('no use button', (await pg.locator('[data-ask="use"]').count()) === 0);
  });

  scenario(browser, 'ask: error, retry, stop', async (pg) => {
    await mock(pg);
    await start(pg);
    await ask(pg, 'Q1');
    await feed(pg, { err: 'quota exceeded' });
    check('reason shown', (await log(pg)).includes('quota exceeded'));
    await pg.click('[data-ask="retry"]'); await wait(pg, 60);
    check('retry sends the question once', (await req(pg)).messages.filter((m) => m.role === 'user').length === 1);
    await feed(pg, { t: 'partial' });
    await pg.click('#pdiff-asksend'); await wait(pg, 150);
    check('stopped and kept', !(await live(pg)) && (await log(pg)).includes('partial') && (await log(pg)).includes('멈췄어요'));
    check('one question bubble', (await pg.locator('.pdiff-am.me').count()) === 1);
    await ask(pg, 'Q2');
    await feed(pg, { end: 1 });
    check('empty answer is an error', (await log(pg)).includes('빈 답'));
  });

  scenario(browser, 'ask: leaving while it answers', async (pg) => {
    await mock(pg);
    await start(pg);
    await ask(pg, 'Q main');
    await pg.click('#pdiff-askback'); await pg.click('#pdiff-back');
    await item(pg, 'Code'); await show(pg);
    check('other toggle has its own talk', (await pg.locator('.pdiff-am').count()) === 0);
    await ask(pg, 'Q code');
    check('one at a time, question kept', (await pg.evaluate(() => window.__req.length)) === 1 && (await pg.inputValue('#pdiff-askq')) === 'Q code');
    await feed(pg, { t: 'answer main' }, { end: 1 });
    check('not shown here', !(await log(pg)).includes('answer main'));
    check('told it arrived', (await toasts(pg)).includes('답이 왔어요'));
    await pg.click('#pdiff-askback'); await pg.click('#pdiff-back');
    await item(pg, 'Main'); await show(pg);
    check('filed under its toggle', (await log(pg)).includes('answer main'));
  });

  scenario(browser, 'ask: other toggles and settings', async (pg) => {
    await mock(pg);
    await pg.evaluate(() => { window.__inuse.prompts.push({ id: 'x9', name: 'Style', enabled: true, role: 'system', content: 'STYLE RULE' }); });
    await start(pg);
    await pg.click('#pdiff-asktog'); await pg.click('[data-pall="1"]'); await pg.click('#pdiff-mfoot button:last-child');
    await ask(pg, 'Q');
    const sys = (await req(pg)).messages[0].content;
    check('enabled toggles included', sys.includes('STYLE RULE'));
    check('disabled and unused left out', !sys.includes('return 1') && !sys.includes('unused'));
    await feed(pg, { t: 'a' }, { end: 1 });
    await pg.click('#pdiff-askset');
    await pg.fill('#pdiff-askset-name', '토글이'); await pg.fill('#pdiff-askset-max', '3000');
    await pg.click('#pdiff-mfoot button:last-child');
    check('name changes everywhere', (await pg.textContent('#pdiff-askname')) === '토글이' && (await pg.textContent('#pdiff-askbtnname')) === '토글이');
    await ask(pg, 'Q2');
    const r = await req(pg);
    check('limit and name used', r.max === 3000 && r.messages[0].content.includes("'토글이'"));
    await pg.click('#pdiff-askset');
    await pg.click('#pdiff-mfoot button:first-child'); await pg.click('#pdiff-mfoot button:last-child');
    await feed(pg, { t: 'late' }, { end: 1 });
    check('cleared, late answer dropped', (await pg.locator('.pdiff-am').count()) === 0);
    await ask(pg, 'Q3');
    check('can ask again', (await req(pg)).messages.length === 2);
    await pg.keyboard.press('Escape');
    check('Esc closes only the teacher', !(await pg.isVisible('#pdiff-ask')) && await pg.isVisible('#pdiff-detail'));
  });

  scenario(browser, 'ask: no profile', async (pg) => {
    await mock(pg, []);
    await start(pg);
    check('says what to do', (await pg.textContent('#pdiff-askwhy')).includes('먼저 만들어'));
    await ask(pg, 'Q');
    check('question kept', (await pg.inputValue('#pdiff-askq')) === 'Q' && (await pg.evaluate(() => window.__req.length)) === 0);
    await pg.evaluate(() => { delete window.SillyTavern; });
    await pg.click('#pdiff-askback'); await show(pg);
    check('old SillyTavern explained', (await pg.textContent('#pdiff-askwhy')).includes('업데이트'));
  });

  scenario(browser, 'ask: two profiles, free compare, cleanup', async (pg) => {
    await mock(pg, [{ id: 'p1', name: 'One' }, { id: 'p2', name: 'Two' }]);
    await pg.scratch(); await pg.compare('left text', 'right text'); await show(pg);
    await ask(pg, 'Q');
    check('must pick a profile first', (await pg.evaluate(() => window.__req.length)) === 0 && (await toasts(pg)).includes('골라 주세요'));
    await pg.selectOption('#pdiff-askprof', 'p2');
    await pg.click('#pdiff-asksend'); await wait(pg, 60);
    const r = await req(pg);
    check('both texts sent', r.id === 'p2' && r.messages[0].content.includes('left text') && r.messages[0].content.includes('right text'));
    await feed(pg, { t: 'x' }, { end: 1 });
    await pg.click('#pdiff-askback'); await pg.click('#pdiff-back');
    await pg.click('#pdiff-clean'); await wait(pg, 200);
    check('counted in cleanup', (await pg.textContent('#pdiff-mbody')).includes('선생님과의 대화 1개'), await pg.textContent('#pdiff-mbody'));
    check('not taken for ownerless', (await pg.textContent('#pdiff-mbody')).includes('정리할 게 없어요'));
  });

  // ---------- problems found in the 2026-12-24 review ----------
  const answer = async (pg, q, text) => { await ask(pg, q); await feed(pg, { t: text }, { end: 1 }); };
  const fixOf = async (pg) => { await pg.locator('[data-ask="use"]').last().click(); await wait(pg, 80); return pg.val('#pdiff-input'); };

  scenario(browser, 'ask: reading the revised text', async (pg) => {
    await mock(pg); await start(pg);
    await answer(pg, '1', '아래 <수정본> 안에 넣었어요.\n\n<수정본>\nReal text\n</수정본>\n\n끝.');
    check('tag named in a sentence', (await fixOf(pg)) === 'Real text');
    await show(pg); await answer(pg, '2', '원하시면 `<수정본>` 형태로 써 드릴게요. **계속** 할까요?');
    check('only mentioned: plain answer', (await pg.locator('.pdiff-am.ai').last().locator('.pdiff-afix').count()) === 0 && (await pg.locator('.pdiff-am.ai').last().locator('b').count()) === 1);
    await answer(pg, '3', '고쳤어요.\n\n```xml\n<수정본>\nNew text\n</수정본>\n```\n\n**이유**\n- 첫째');
    const last = pg.locator('.pdiff-am.ai').last();
    check('fence around the tags', !(await last.textContent()).includes('```') && (await last.locator('b').count()) === 1 && (await last.locator('pre').count()) === 0, await last.innerHTML());
    check('text right', (await fixOf(pg)) === 'New text');
    await show(pg); await answer(pg, '4', '<수정본>One line</수정본>');
    check('one line', (await fixOf(pg)) === 'One line');
    await show(pg); await answer(pg, '5', '<수정본>\n```\nWrapped\n```\n</수정본>');
    check('added fence removed', (await fixOf(pg)) === 'Wrapped');
    const own = '```\nHP: 10\n```\nKeep this.\n```\nMP: 5\n```';
    await pg.fill('#pdiff-orig', own); await show(pg); await answer(pg, '6', `<수정본>\n${own}\n</수정본>`);
    check("the prompt's own fences stay", (await fixOf(pg)) === own);
    await show(pg); await answer(pg, '7', '<수정본>\nrev two\n</수정본>');
    await pg.click('#pdiff-askback'); await pg.fill('#pdiff-input', 'my hand edit'); await show(pg);
    await pg.locator('[data-ask="use"]').last().click();
    check('asks before replacing a hand edit', await pg.isVisible('#pdiff-modal') && (await pg.val('#pdiff-input')) === 'my hand edit');
  });

  scenario(browser, 'ask: markdown', async (pg) => {
    await mock(pg); await start(pg);
    await answer(pg, 'Q', '1. 이렇게:\n   ```\n   Write briefly.\n   ```\n2. **`{{user}}` 매크로**는 그대로.\n\n## 정리\n끝.');
    const a = pg.locator('.pdiff-am.ai');
    check('indented code ends', (await a.locator('pre').textContent()).trim() === 'Write briefly.');
    check('bold with code', (await a.locator('b').innerHTML()) === '<code>{{user}}</code> 매크로');
    check('heading', (await a.locator('.pdiff-ah').textContent()) === '정리');
    const h = await a.locator('.pdiff-ali > span').first().evaluate((e) => e.getBoundingClientRect().height);
    check('number and dot on one line', h < 30, h);
  });

  scenario(browser, 'ask: told when the answer comes after leaving', async (pg) => {
    await mock(pg); await start(pg);
    await ask(pg, 'Q'); await pg.click('#pdiff-askback');
    await feed(pg, { t: 'x' }, { end: 1 });
    check('answer', (await toasts(pg)).includes('답이 왔어요'));
    await show(pg); await ask(pg, 'Q2'); await pg.click('#pdiff-askback'); await pg.click('#pdiff-back');
    await feed(pg, { err: 'Got response status 429' });
    check('failure', (await toasts(pg)).includes('답을 받지 못했어요'));
    await item(pg, 'Main'); await show(pg);
    check('reason in plain words', (await log(pg)).includes('사용량 한도'));
  });

  scenario(browser, 'ask: two tabs keep both talks', async (pg) => {
    await mock(pg); await start(pg); await answer(pg, 'A1', 'a1');
    const p2 = await openPage(browser, { ctx: pg.ctx });
    await mock(p2); await start(p2); await answer(p2, 'B1', 'b1');
    await answer(pg, 'A2', 'a2');
    check('merged in order', (await pg.locator('.pdiff-am').allTextContents()).map((x) => x.slice(0, 2)).join() === 'A1,a1,B1,b1,A2,a2', await pg.locator('.pdiff-am').allTextContents());
  });

  scenario(browser, 'ask: delete everything while answering', async (pg) => {
    await mock(pg); await start(pg); await ask(pg, 'secret');
    await pg.click('#pdiff-askback'); await pg.click('#pdiff-back');
    await pg.click('#pdiff-clean'); await wait(pg, 200);
    await pg.click('#pdiff-mbody .pdiff-item:last-child'); await pg.click('#pdiff-mfoot button:last-child'); await wait(pg, 200);
    await pg.click('#pdiff-mfoot button');
    await feed(pg, { t: 'late' }, { end: 1 });
    await item(pg, 'Main'); await show(pg);
    check('stays deleted', (await pg.locator('.pdiff-am').count()) === 0);
  });

  scenario(browser, 'ask: scrolling while it answers', async (pg) => {
    await mock(pg); await start(pg); await ask(pg, 'Q');
    const lines = (n) => Array.from({ length: n }, (_, i) => `Line ${i}\n`).join('');
    const gap = () => pg.$eval('#pdiff-asklog', (b) => Math.round(b.scrollHeight - b.scrollTop - b.clientHeight));
    await feed(pg, { t: lines(80) });
    check('follows the end', (await gap()) < 3);
    await pg.setViewportSize({ width: 420, height: 450 }); await wait(pg, 100);
    check('still at the end with the keyboard up', (await gap()) < 3, await gap());
    await pg.setViewportSize({ width: 420, height: 900 }); await wait(pg, 100);
    await pg.hover('#pdiff-asklog'); await pg.mouse.wheel(0, -30); await wait(pg, 60);
    await feed(pg, { t: lines(10) });
    check('a small scroll up is respected', (await gap()) > 100, await gap());
    await pg.mouse.wheel(0, 9999); await wait(pg, 60); await feed(pg, { t: lines(10) });
    check('back at the end: follows again', (await gap()) < 3, await gap());
    await feed(pg, { t: `<수정본>\n${lines(40)}` });
    check('revised text is not cut while written', await pg.$eval('.pdiff-am.live .pdiff-afixt', (e) => e.scrollHeight - e.clientHeight < 2));
    await feed(pg, { t: '</수정본>' }, { end: 1 });
  });

  scenario(browser, 'ask: small screen with keyboard', async (pg) => {
    await mock(pg); await start(pg); await answer(pg, 'Q', '<수정본>\nabc\n</수정본>');
    await pg.setViewportSize({ width: 360, height: 340 });
    await pg.click('#pdiff-askq'); await pg.fill('#pdiff-askq', 'a\nb\nc\nd\ne\nf'); await wait(pg, 60);
    const r = await pg.evaluate(() => { const a = document.getElementById('pdiff-ask'); return { log: document.getElementById('pdiff-asklog').clientHeight, over: a.scrollHeight - a.clientHeight }; });
    check('talk stays readable', r.log > 90 && r.over < 2, r);
    await pg.locator('[data-ask="use"]').click();
    check('button hit', (await pg.val('#pdiff-input')) === 'abc');
  });

  scenario(browser, 'keys do not reach SillyTavern', async (pg) => {
    await mock(pg); await start(pg);
    await pg.evaluate(() => { window.K = []; document.addEventListener('keydown', (e) => window.K.push(e.key)); document.activeElement.blur(); });
    await pg.keyboard.press('Control+Enter'); await pg.keyboard.press('ArrowRight');
    check('none', (await pg.evaluate(() => window.K.length)) === 0);
    await pg.evaluate(() => document.getElementById('pdiff-panel').classList.remove('open')); await pg.keyboard.press('ArrowRight');
    check('closed panel lets them through', (await pg.evaluate(() => window.K.length)) === 1);
  });

  scenario(browser, 'leaving the page keeps drafts', async (pg) => {
    await pg.open(); await item(pg, 'Main'); await pg.click('#pdiff-close2');
    const p2 = await openPage(browser, { ctx: pg.ctx });
    await p2.open(); await item(p2, 'Main'); await p2.fill('#pdiff-orig', 'draft from B'); await wait(p2, 700);
    await pg.evaluate(() => { Object.defineProperty(document, 'visibilityState', { value: 'hidden', configurable: true }); document.dispatchEvent(new Event('visibilitychange')); });
    await wait(pg, 200);
    await p2.reload(); await p2.install(); await p2.open(); await item(p2, 'Main');
    check('a tab that only looked does not erase it', (await p2.val('#pdiff-orig')) === 'draft from B');
    await p2.fill('#pdiff-orig', 'typed just now'); await p2.reload(); await p2.install(); await p2.open(); await item(p2, 'Main');
    check('typed right before a reload', (await p2.val('#pdiff-orig')) === 'typed just now', await p2.val('#pdiff-orig'));
  });

  scenario(browser, 'ask: guide can be edited', async (pg) => {
    await mock(pg); await start(pg);
    const sys = async () => { await answer(pg, 'Q', 'a'); return (await req(pg)).messages[0].content; };
    const stored = () => pg.evaluate(() => JSON.parse(localStorage.getItem('pdiff:opt')).askGuide);
    const saveSet = () => pg.click('#pdiff-mfoot button:last-child');
    let s = await sys();
    check('variables explained, name filled in', s.includes('{{getvar::이름}}') && s.includes("'프롬쌤'") && !s.includes('{이름}'));
    await pg.click('#pdiff-askset');
    const base = await pg.val('#pdiff-askset-guide');
    await saveSet();
    check('untouched guide is not stored', (await stored()) === '');
    await pg.click('#pdiff-askset'); await pg.fill('#pdiff-askset-guide', "반말로 답하는 {이름} $& $1"); await saveSet();
    s = await sys();
    check('my guide is used', s.startsWith('반말로 답하는 프롬쌤 $& $1') && !s.includes('{{getvar::이름}}'), s.slice(0, 80));
    check('fixed rules stay', s.includes('<수정본>') && s.includes('<자료>') && s.includes('Hello world.'));
    await pg.reload(); await pg.install(); await mock(pg); await start(pg);
    await pg.click('#pdiff-askset');
    check('kept after reload', (await pg.val('#pdiff-askset-guide')).startsWith('반말로'));
    await pg.click('#pdiff-askset-reset');
    await pg.click('#pdiff-mfoot button:nth-child(2)');
    check('cancel keeps mine', (await stored()).startsWith('반말로'));
    await pg.click('#pdiff-askset'); await pg.click('#pdiff-askset-reset');
    check('default is back', (await pg.val('#pdiff-askset-guide')) === base);
    await saveSet();
    check('stored as default', (await stored()) === '');
    await pg.click('#pdiff-askset'); await pg.fill('#pdiff-askset-guide', ''); await saveSet();
    check('empty means default', (await sys()).includes('{{getvar::이름}}'));
  });

  // ---------- picked toggles and world info ----------
  const BOOKS = {
    Empty: [],
    Lore: [
      { uid: 0, name: 'Castle', enabled: true, strategy: { type: 'constant', keys: [], keys_secondary: { logic: 'and_any', keys: [] } }, position: { type: 'before_character_definition', role: 'system', depth: 4, order: 1 }, content: 'CASTLE TEXT', probability: 100 },
      { uid: 3, name: '', enabled: false, strategy: { type: 'selective', keys: ['dragon', 'wyrm'], keys_secondary: { logic: 'not_any', keys: ['egg'] } }, position: { type: 'at_depth', role: 'user', depth: 2, order: 1 }, content: 'DRAGON TEXT', probability: 40 },
    ],
    'My "Book" <b>': [{ uid: 0, name: '<img src=x onerror="window.__xss=1">', enabled: true, strategy: { type: 'vectorized', keys: [] }, position: { type: 'outlet' }, content: 'OTHER BOOK', probability: 100 }],
  };
  const world = (pg, live = []) => pg.evaluate(([books, live]) => {
    window.__books = books;
    window.TavernHelper = Object.assign(window.TavernHelper || {}, {
      getWorldbookNames: () => Object.keys(window.__books),
      getWorldbook: async (n) => {
        if (window.__slow) await new Promise((ok) => setTimeout(ok, window.__slow));
        if (!window.__books[n] || window.__badbook === n) throw new Error('no book');
        return JSON.parse(JSON.stringify(window.__books[n]));
      },
      getCharWorldbookNames: () => { throw new Error('no character'); },
      getChatWorldbookName: () => null,
      getGlobalWorldbookNames: () => live,
    });
  }, [BOOKS, live]);
  const ok = async (pg) => { await pg.click('#pdiff-mfoot button:last-child'); await wait(pg, 120); };
  const pick = (pg, name) => pg.click(`.pdiff-pick:has(.pdiff-name:has-text("${name}"))`);
  const sys = async (pg, q = 'Q') => { await ask(pg, q); const s = (await req(pg)).messages[0].content; await feed(pg, { t: 'a' }, { end: 1 }); return s; };
  const more = (pg) => pg.evaluate(() => { window.__inuse.prompts.splice(1, 0, { id: 'x9', name: 'Style', enabled: true, role: 'user', content: 'STYLE RULE' }, { id: 'x8', name: 'Tone', enabled: true, role: 'system', content: 'TONE RULE' }); });

  scenario(browser, 'refs: pick some toggles', async (pg) => {
    await mock(pg); await more(pg); await start(pg);
    check('nothing extra at first', !(await sys(pg)).includes('RULE') && (await pg.textContent('#pdiff-asktog')) === '함께 볼 토글');
    const cost = await pg.textContent('#pdiff-askcost');
    await pg.click('#pdiff-asktog');
    await pg.waitForSelector('.pdiff-pick');
    const names = await pg.locator('.pdiff-pick .pdiff-name').allTextContents();
    check('no current toggle, no markers', names.join() === 'Style,Tone,Code,Unused', names);
    check('badges', (await pg.textContent('.pdiff-pick:nth-child(3)')).includes('꺼짐') && (await pg.textContent('.pdiff-pick:nth-child(4)')).includes('미사용'));
    await pick(pg, 'Code'); await pick(pg, 'Style');
    check('count shown', (await pg.textContent('#pdiff-mbody .pdiff-row')).includes('2개 고름'));
    await ok(pg);
    check('count on the button', (await pg.textContent('#pdiff-asktog')) === '함께 볼 토글 2');
    check('cost goes up', (await pg.textContent('#pdiff-askcost')) !== cost);
    let s = await sys(pg);
    check('only the picked ones', s.includes('STYLE RULE') && s.includes('return 1') && !s.includes('TONE RULE'));
    check('role and state told, preset order', s.includes('### Style (user · 켜짐)') && s.includes('### Code (system · 꺼짐)') && s.indexOf('### Style') < s.indexOf('### Code'));
    await pg.click('#pdiff-asktog'); await pick(pg, 'Tone'); await pg.click('#pdiff-mfoot button:first-child');
    check('cancel changes nothing', !(await sys(pg)).includes('TONE RULE'));
    await pg.click('#pdiff-askback'); await pg.click('#pdiff-back'); await item(pg, 'Tone'); await show(pg);
    check('picked per toggle', (await pg.textContent('#pdiff-asktog')) === '함께 볼 토글');
    await pg.reload(); await pg.install(); await mock(pg); await more(pg); await start(pg);
    check('kept after a reload', (await pg.textContent('#pdiff-asktog')) === '함께 볼 토글 2');
    await pg.click('#pdiff-asktog'); await pg.click('[data-pall=""]'); await ok(pg);
    s = await sys(pg);
    check('all removed', !s.includes('STYLE RULE') && !s.includes('함께_보는_토글 설명'));
  });

  scenario(browser, 'refs: search and pick all', async (pg) => {
    await mock(pg); await more(pg); await start(pg);
    await pg.click('#pdiff-asktog');
    await pg.click('[data-pall="1"]');
    check('all enabled ones', (await pg.locator('.pdiff-pick.sel').count()) === 2);
    await pg.fill('.pdiff-psearch', 'tone  rule'); await wait(pg, 220);
    check('searches contents', (await pg.locator('.pdiff-pick').allTextContents()).join() === 'Tone');
    await pg.click('[data-pall=""]');
    await pg.fill('.pdiff-psearch', ''); await wait(pg, 220);
    check('only the found one is removed', (await pg.locator('.pdiff-pick.sel').allTextContents()).join() === 'Style');
    await pg.focus('.pdiff-pick:nth-child(2)'); await pg.keyboard.press('Space');
    check('keyboard works', (await pg.getAttribute('.pdiff-pick:nth-child(2)', 'aria-checked')) === 'true');
  });

  scenario(browser, 'refs: unsaved text of a picked toggle, deleted toggle', async (pg) => {
    await mock(pg); await more(pg); await pg.open(); await item(pg, 'Style');
    await pg.fill('#pdiff-orig', 'STYLE DRAFT'); await pg.click('#pdiff-back');
    await item(pg, 'Main'); await show(pg);
    await pg.click('#pdiff-asktog');
    check('says the draft is sent', (await pg.textContent('.pdiff-pick:nth-child(1)')).includes('저장하지 않은 내용'));
    await pick(pg, 'Style'); await pick(pg, 'Tone'); await ok(pg);
    let s = await sys(pg);
    check('draft is sent', s.includes('STYLE DRAFT') && !s.includes('STYLE RULE') && s.includes('아직 저장 전'));
    await pg.evaluate(() => { window.__inuse.prompts = window.__inuse.prompts.filter((p) => p.id !== 'x8'); });
    await pg.click('#pdiff-askback'); await pg.click('#pdiff-close2'); await pg.open(); await wait(pg, 150); await show(pg);
    check('missing one is told', (await pg.textContent('#pdiff-askcost')).includes('찾을 수 없는 1개'), await pg.textContent('#pdiff-askcost'));
    s = await sys(pg);
    check('sent without it', s.includes('STYLE DRAFT') && !s.includes('TONE') && (await toasts(pg)).includes('1개는 찾지 못해서'));
    await pg.click('#pdiff-asktog'); await ok(pg);
    check('confirming drops it', !(await pg.textContent('#pdiff-askcost')).includes('찾을 수 없는'));
  });

  scenario(browser, 'refs: world info', async (pg) => {
    await mock(pg); await world(pg, ['Lore']); await start(pg);
    await pg.click('#pdiff-askwi'); await wait(pg, 100);
    check('book in use comes first', (await pg.inputValue('#pdiff-mbody select')) === 'Lore' && (await pg.getAttribute('#pdiff-mbody optgroup', 'label')).includes('지금 채팅'));
    check('keywords stand in for a missing name', (await pg.textContent('.pdiff-pick:nth-child(2)')).startsWith('dragon, wyrm') && (await pg.textContent('.pdiff-pick:nth-child(2)')).includes('꺼짐'));
    await pick(pg, 'Castle'); await pick(pg, 'dragon');
    await pg.selectOption('#pdiff-mbody select', 'My "Book" <b>'); await wait(pg, 100);
    check('name is only text', (await pg.locator('#pdiff-mbody img').count()) === 0);
    await pg.click('.pdiff-pick');
    check('picks in other books stay', (await pg.textContent('#pdiff-mbody .pdiff-row')).includes('3개 고름') && (await pg.textContent('#pdiff-mbody option[value="Lore"]')).includes('2개 고름'));
    await pg.selectOption('#pdiff-mbody select', 'Empty'); await wait(pg, 100);
    check('empty book', (await pg.textContent('.pdiff-plist')).includes('항목이 없어요'));
    await ok(pg);
    check('count on the button', (await pg.textContent('#pdiff-askwi')) === '함께 볼 월드인포 3');
    let s = await sys(pg);
    check('entries sent', ['CASTLE TEXT', 'DRAGON TEXT', 'OTHER BOOK', '### Lore / Castle (켜짐 · 항상 들어감 · 위치: 캐릭터 설명 앞)',
      '키워드: dragon, wyrm · 보조 키워드(모두 안 나오면): egg · 위치: 채팅 깊이 2 (user) · 확률 40%'].every((x) => s.includes(x)), s.slice(-900));
    await pg.evaluate(() => { window.__books.Lore[0].content = 'CASTLE NEW'; });
    check('always the latest text', (await sys(pg)).includes('CASTLE NEW'));
    await pg.evaluate(() => { delete window.__books['My "Book" <b>']; window.__books.Lore.pop(); });
    s = await sys(pg);
    check('missing book and entry are left out and told', s.includes('CASTLE NEW') && !s.includes('OTHER BOOK') && !s.includes('DRAGON') && (await toasts(pg)).includes('2개는 찾지 못해서'));
    await pg.click('#pdiff-askwi'); await wait(pg, 100); await ok(pg);
    check('cleaned on confirm', (await pg.textContent('#pdiff-askwi')) === '함께 볼 월드인포 1');
    await pg.click('#pdiff-asktog'); await pick(pg, 'Code'); await ok(pg);
    s = await sys(pg);
    check('both kinds together', s.includes('CASTLE NEW') && s.includes('return 1'));
    check('no script ran', !(await pg.evaluate(() => window.__xss)));
  });

  scenario(browser, 'refs: world info trouble', async (pg) => {
    await mock(pg); await start(pg);
    await pg.click('#pdiff-askwi'); await wait(pg, 60);
    check('says what is needed', (await toasts(pg)).includes('Tavern Helper') && !(await pg.isVisible('#pdiff-modal')));
    await world(pg);
    await pg.click('#pdiff-askwi'); await wait(pg, 100);
    await pg.selectOption('#pdiff-mbody select', 'Lore'); await wait(pg, 100); await pick(pg, 'Castle'); await ok(pg);
    await pg.evaluate(() => { window.__badbook = 'Lore'; });
    await pg.click('#pdiff-askwi'); await wait(pg, 100);
    check('read failure shown', (await pg.textContent('.pdiff-plist')).includes('읽지 못했어요'));
    await ok(pg);
    await pg.evaluate(() => { window.__badbook = ''; });
    check('a read failure does not lose the pick', (await sys(pg)).includes('CASTLE TEXT'));
    // stop while the material is still being read; leave while it is being read
    await pg.evaluate(() => { window.__slow = 600; });
    const n = await reqs(pg);
    await pg.fill('#pdiff-askq', 'slow'); await pg.click('#pdiff-asksend'); await wait(pg, 60);
    await pg.click('#pdiff-asksend'); await wait(pg, 100);
    check('can stop while reading', !(await live(pg)) && (await log(pg)).includes('멈췄어요'));
    await wait(pg, 700);
    check('nothing was sent', (await reqs(pg)) === n);
    await pg.fill('#pdiff-askq', 'slow 2'); await pg.click('#pdiff-asksend'); await wait(pg, 60);
    await pg.click('#pdiff-askback'); await pg.click('#pdiff-back'); await item(pg, 'Code'); await wait(pg, 800);
    const s = (await req(pg)).messages[0].content;
    check('sends what was asked about', s.includes('토글 이름: Main') && s.includes('Hello world') && s.includes('CASTLE TEXT') && (await reqs(pg)) === n + 1);
  });

  scenario(browser, 'refs: free compare has world info only, cleanup', async (pg) => {
    await mock(pg); await world(pg, ['Lore']); await pg.scratch(); await pg.fill('#pdiff-orig', 'my text'); await show(pg);
    check('no toggle button', !(await pg.isVisible('#pdiff-asktog')) && await pg.isVisible('#pdiff-askwi'));
    await pg.click('#pdiff-askwi'); await wait(pg, 100); await pick(pg, 'Castle'); await ok(pg);
    check('sent', (await sys(pg)).includes('CASTLE TEXT'));
    await pg.click('#pdiff-askback'); await pg.click('#pdiff-back'); await pg.click('#pdiff-clean'); await wait(pg, 200);
    check('history count is not mixed up', (await pg.textContent('#pdiff-mbody')).includes('저장 이력 토글 0개'));
    await pg.click('#pdiff-mbody .pdiff-item:last-child'); await pg.click('#pdiff-mfoot button:last-child'); await wait(pg, 200);
    await pg.keyboard.press('Escape'); await pg.click('.pdiff-item.scr'); await wait(pg, 100); await show(pg);
    check('picks are wiped too', (await pg.textContent('#pdiff-askwi')) === '함께 볼 월드인포');
  });

  scenario(browser, 'refs: old guide text is updated', async (pg) => {
    await pg.evaluate(() => localStorage.setItem('pdiff:opt', JSON.stringify({ askGuide: "MINE '다른 켜진 토글도 보여주기'를 켜고 다시 물어보라고", askAll: true })));
    await pg.reload(); await pg.install(); await mock(pg); await start(pg);
    const s = await sys(pg);
    check('old button name replaced', s.includes("MINE 아래쪽 '함께 볼 토글'에서 그 토글을 골라 다시") && !s.includes('다른 켜진 토글도'));
  });

  // ---------- problems found in review ----------
  scenario(browser, 'refs: unanswered world info read keeps the picks', async (pg) => {
    await mock(pg); await world(pg, ['Lore']); await start(pg);
    await pg.click('#pdiff-askwi'); await wait(pg, 100); await pick(pg, 'Castle'); await ok(pg);
    // Tavern Helper gives [] and SillyTavern gives null when the server does not answer
    const answer2 = (v) => pg.evaluate((v) => {
      const get = window.SillyTavern.getContext(); get.loadWorldInfo = async () => v; window.SillyTavern.getContext = () => get;
      window.__keep = window.__keep || window.__books.Lore; window.__books.Lore = [];
    }, v);
    await answer2(null);
    await pg.click('#pdiff-askwi'); await wait(pg, 100);
    check('told it could not be read', (await pg.textContent('.pdiff-plist')).includes('읽지 못했어요'));
    await ok(pg);
    await pg.evaluate(() => { window.__books.Lore = window.__keep; });
    check('pick is still there', (await sys(pg)).includes('CASTLE TEXT'));
    await answer2({ entries: {} });
    await pg.click('#pdiff-askwi'); await wait(pg, 100); await ok(pg);
    check('really emptied book is cleaned', (await pg.textContent('#pdiff-askwi')) === '함께 볼 월드인포');
  });

  scenario(browser, 'refs: how entries are described', async (pg) => {
    await mock(pg); await world(pg, ['Lore']);
    await pg.evaluate(() => { Object.assign(window.__books.Lore[1], { name: 'Dragon' }); window.__books.Lore[1].strategy.type = 'vectorized'; });
    await start(pg);
    await pg.click('#pdiff-askwi'); await wait(pg, 100); await pick(pg, 'Dragon'); await ok(pg);
    const s = await sys(pg);
    check('vector entries keep their keywords', s.includes('### Lore / Dragon (꺼짐 · 키워드: dragon, wyrm (벡터 검색으로도 들어갈 수 있음) · 보조 키워드(모두 안 나오면): egg'));
    check('other entries can trigger keywords too', s.includes('함께 들어간 다른 항목의 글에'));
  });

  scenario(browser, 'refs: draft in the picker, scroll, steady rows', async (pg) => {
    await mock(pg); await more(pg);
    await pg.evaluate(() => { for (let i = 0; i < 60; i++) window.__inuse.prompts.push({ id: `n${i}`, name: `Many ${i}`, enabled: false, role: 'system', content: `text ${i}` }); });
    await pg.setViewportSize({ width: 360, height: 640 });
    await pg.open(); await item(pg, 'Style'); await pg.fill('#pdiff-orig', 'zebra word '.repeat(1000)); await pg.click('#pdiff-back');
    await item(pg, 'Main'); await show(pg);
    await pg.click('#pdiff-asktog'); await pg.waitForSelector('.pdiff-pick');
    const top = () => pg.evaluate(() => document.querySelector('.pdiff-plist').getBoundingClientRect().top);
    const t0 = await top();
    await pick(pg, 'Style');
    check('list does not jump on the first pick', (await top()) === t0);
    check('counts the draft', /약 [23],\d{3}토큰/.test(await pg.textContent('#pdiff-mbody .pdiff-row')), await pg.textContent('#pdiff-mbody .pdiff-row'));
    await pg.evaluate(() => { document.querySelector('.pdiff-plist').scrollTop = 1500; });
    await pg.fill('.pdiff-psearch', 'many'); await wait(pg, 220);
    check('search starts at the top', (await pg.evaluate(() => document.querySelector('.pdiff-plist').scrollTop)) === 0);
    await pg.fill('.pdiff-psearch', 'zebra'); await wait(pg, 220);
    check('finds words in the draft', (await pg.locator('.pdiff-pick').count()) === 1);
  });

  scenario(browser, 'refs: slow reads', async (pg) => {
    await mock(pg); await world(pg, ['Lore']); await more(pg);
    await pg.evaluate(() => { window.__books.Big = [{ uid: 0, name: 'Huge', enabled: true, strategy: { type: 'constant', keys: [] }, position: { type: 'outlet' }, content: 'word '.repeat(4000), probability: 100 }]; });
    await start(pg);
    await pg.click('#pdiff-askwi'); await wait(pg, 100); await pick(pg, 'Castle');
    await pg.selectOption('#pdiff-mbody select', 'Big'); await wait(pg, 100); await pick(pg, 'Huge'); await ok(pg);
    await pg.click('#pdiff-askback');
    // the first read is slow, later ones are quick
    await pg.evaluate(() => {
      const get = window.TavernHelper.getWorldbook; let n = 0;
      window.TavernHelper.getWorldbook = async (b) => { if (++n <= 2) await new Promise((r) => setTimeout(r, 700)); return get(b); };
    });
    await show(pg);
    await pg.click('#pdiff-asktog'); await pick(pg, 'Tone'); await ok(pg);
    check('new count', (await pg.textContent('#pdiff-asktog')) === '함께 볼 토글 1');
    await wait(pg, 900);
    check('late first read does not undo it', (await pg.textContent('#pdiff-asktog')) === '함께 볼 토글 1');
    await pg.evaluate(() => { const get = window.TavernHelper.getWorldbook; window.TavernHelper.getWorldbook = async (b) => { if (b === 'Big') await new Promise((r) => setTimeout(r, 400)); return get(b); }; });
    await pg.click('#pdiff-askwi'); await wait(pg, 700);
    check('tokens of the slower book are added', /약 5,\d{3}토큰/.test(await pg.textContent('#pdiff-mbody .pdiff-row')), await pg.textContent('#pdiff-mbody .pdiff-row'));
  });

  scenario(browser, 'refs: draft from another tab, unreadable picks', async (pg) => {
    await mock(pg); await more(pg); await start(pg);
    await pg.click('#pdiff-asktog'); await pick(pg, 'Style'); await ok(pg);
    const two = await openPage(browser, { ctx: pg.ctx });
    await more(two); await two.open(); await item(two, 'Style'); await two.fill('#pdiff-orig', 'TAB2 DRAFT'); await two.click('#pdiff-back'); await wait(two, 150);
    check('draft typed in another tab is sent', (await sys(pg)).includes('TAB2 DRAFT'));
    await two.close();
    await pg.reload(); await pg.install(); await mock(pg); await more(pg);
    await pg.evaluate(() => {
      const get = IDBObjectStore.prototype.get;
      IDBObjectStore.prototype.get = function (k) { if (String(k).startsWith('pdiff:ref:')) throw new Error('broken'); return get.call(this, k); };
    });
    await start(pg);
    const s = await sys(pg);
    check('told when the picks cannot be read', !s.includes('TAB2') && (await toasts(pg)).includes('고른 것을 읽지 못해서'));
  });

  // ---------- world info linked to the teacher ----------
  const entry = (uid, content, o = {}) => ({ uid, name: `E${uid}`, enabled: true, probability: 100, content, ...o,
    strategy: { type: o.keys ? 'selective' : 'constant', keys: o.keys || [], keys_secondary: o.second || { logic: 'and_any', keys: [] }, scan_depth: o.scan ?? 'same_as_global' },
    position: { type: o.pos || 'after_character_definition', role: o.role || 'system', depth: o.depth ?? 4, order: o.order ?? 100 },
    recursion: { prevent_incoming: false, prevent_outgoing: false, delay_until: null, ...o.rec } });
  const link = async (pg, entries, extra = {}) => {
    await world(pg);
    await pg.evaluate(([e, x]) => { window.__books = { Teacher: e, ...x }; }, [entries, extra]);
  };
  const linkUi = async (pg, ...names) => { await pg.click('#pdiff-askbook'); await wait(pg, 60); for (const n of names) await pick(pg, n); await ok(pg); };
  const all = async (pg, q = 'Q') => { await ask(pg, q); const m = (await req(pg)).messages; await feed(pg, { t: 'a' }, { end: 1 }); return m; };

  scenario(browser, 'book: linked to the teacher everywhere', async (pg) => {
    await mock(pg);
    await link(pg, [entry(1, 'PERSONA TEXT {{char}}', { pos: 'before_character_definition' }), entry(2, 'ALWAYS TEXT'), entry(3, 'CATS TEXT', { keys: ['cats'] }), entry(4, 'OFF TEXT', { enabled: false }), entry(5, 'NEVER TEXT', { keys: ['nowhere'] })], { Other: [entry(1, 'OTHER TEXT')] });
    await start(pg);
    const before = await sys(pg);
    check('nothing linked at first', !before.includes('선생님_월드인포') && !before.includes('ALWAYS'));
    await pg.click('#pdiff-askbook'); await wait(pg, 60);
    check('no token count, no "enabled" button', !(await pg.textContent('#pdiff-mbody')).includes('토큰') && !(await pg.isVisible('[data-pall="1"]')));
    await pick(pg, 'Teacher'); await ok(pg);
    check('shown on the button', (await pg.textContent('#pdiff-askbook')).trim() === '1');
    await wait(pg, 60);
    check('cost tells how many enter', (await pg.textContent('#pdiff-askcost')).includes('연결한 월드인포 항목 3개 포함'), await pg.textContent('#pdiff-askcost'));
    const s = await sys(pg);
    check('constant and matching entries only', ['PERSONA TEXT {{char}}', 'ALWAYS TEXT', 'CATS TEXT'].every((x) => s.includes(x)) && !/OFF TEXT|NEVER TEXT|OTHER TEXT/.test(s));
    const order = ['PERSONA TEXT', '프롬쌤', 'ALWAYS TEXT', '- <자료> 안의', '\n<자료>\n'].map((x) => s.indexOf(x));
    check('before guide, guide, after, rules, material', order.every((x, n) => x >= 0 && (!n || x > order[n - 1])), order);
    check('told what it is', s.includes('- <선생님_월드인포>는'));
    await pg.click('#pdiff-askback'); await pg.click('#pdiff-back'); await item(pg, 'Code'); await show(pg);
    const s2 = await sys(pg);
    check('works on every toggle, keywords decide', s2.includes('ALWAYS TEXT') && !s2.includes('CATS TEXT'));
    check('a keyword in the question counts', (await sys(pg, 'about CATS?')).includes('CATS TEXT'));
    await pg.reload(); await pg.install(); await mock(pg); await link(pg, [entry(2, 'NEW TEXT')]); await start(pg);
    check('kept after a reload, latest text', (await sys(pg)).includes('NEW TEXT'));
    await pg.click('#pdiff-askbook'); await wait(pg, 60); await pg.click('[data-pall=""]'); await ok(pg);
    check('unlinked', !(await sys(pg)).includes('NEW TEXT') && (await pg.textContent('#pdiff-askbook')).trim() === '');
  });

  scenario(browser, 'book: keywords work like in SillyTavern', async (pg) => {
    await mock(pg);
    await link(pg, [
      entry(1, 'W-WHOLE', { keys: ['cat'] }), entry(2, 'W-PART', { keys: ['cat'], matchWholeWords: false }), entry(3, 'W-CASE', { keys: ['CATS'], caseSensitive: true }),
      entry(4, 'W-KO', { keys: ['말투'] }), entry(5, 'W-PHRASE', { keys: ['like cats'] }),
      entry(6, 'S-ANY', { keys: ['cats'], second: { logic: 'and_any', keys: ['zzz', 'line'] } }), entry(7, 'S-ALL', { keys: ['cats'], second: { logic: 'and_all', keys: ['zzz', 'line'] } }),
      entry(8, 'S-NOTALL', { keys: ['cats'], second: { logic: 'not_all', keys: ['zzz', 'line'] } }), entry(9, 'S-NOTANY', { keys: ['cats'], second: { logic: 'not_any', keys: ['line'] } }),
      entry(10, 'R-FIRST dragon', { keys: ['cats'] }), entry(11, 'R-CHAIN', { keys: ['dragon'] }), entry(12, 'R-ALONE', { keys: ['dragon'], rec: { prevent_incoming: true } }),
      entry(13, 'R-QUIET phoenix', { rec: { prevent_outgoing: true } }), entry(14, 'R-NOPE', { keys: ['phoenix'] }), entry(15, 'R-LATE', { rec: { delay_until: 1 } }),
      entry(16, 'P-ZERO', { probability: 0 }), entry(17, 'D-ONE', { keys: ['oldword'], scan: 1 }), entry(18, 'D-MANY', { keys: ['oldword'], scan: 9 }), entry(19, 'D-BASE', { keys: ['oldword'] }),
    ]);
    // a regular expression key, like Tavern Helper gives
    await pg.evaluate(() => { const g = window.TavernHelper.getWorldbook; window.TavernHelper.getWorldbook = async (b) => { const r = await g(b); r[4].strategy.keys = [/lik\w+ c/gi]; return r; }; });
    await start(pg); await linkUi(pg, 'Teacher');
    const has = (s, list) => list.filter((x) => s.includes(x)).join();
    let s = await sys(pg, '말투를 바꿔 줘');
    check('words', has(s, ['W-WHOLE', 'W-PART', 'W-CASE', 'W-KO', 'W-PHRASE']) === 'W-PART,W-KO,W-PHRASE', has(s, ['W-WHOLE', 'W-PART', 'W-CASE', 'W-KO', 'W-PHRASE']));
    check('secondary keywords', has(s, ['S-ANY', 'S-ALL', 'S-NOTALL', 'S-NOTANY']) === 'S-ANY,S-NOTALL');
    check('entries that call each other', has(s, ['R-FIRST', 'R-CHAIN', 'R-ALONE', 'R-QUIET', 'R-NOPE', 'R-LATE']) === 'R-FIRST,R-CHAIN,R-QUIET,R-LATE');
    check('probability 0 never enters', !s.includes('P-ZERO'));
    s = await sys(pg, 'oldword');
    check('found in this question', has(s, ['D-ONE', 'D-MANY', 'D-BASE']) === 'D-ONE,D-MANY,D-BASE');
    s = await sys(pg, 'next');
    check('one turn later: scan depth decides', has(s, ['D-ONE', 'D-MANY', 'D-BASE']) === 'D-MANY', has(s, ['D-ONE', 'D-MANY', 'D-BASE']));
    // SillyTavern's own world info settings are followed
    await pg.evaluate(() => document.body.insertAdjacentHTML('beforeend', '<input id="world_info_depth" type="range" max="1000" value="5"><input id="world_info_recursive" type="checkbox"><input id="world_info_match_whole_words" type="checkbox">'));
    s = await sys(pg, 'next 2');
    check('settings followed', has(s, ['W-WHOLE', 'D-BASE', 'R-CHAIN', 'R-LATE']) === 'W-WHOLE,D-BASE', has(s, ['W-WHOLE', 'D-BASE', 'R-CHAIN', 'R-LATE']));
  });

  scenario(browser, 'book: order and chat depth', async (pg) => {
    await mock(pg);
    await link(pg, [entry(1, 'SECOND', { order: 20 }), entry(2, 'FIRST', { order: 10 }), entry(3, 'DEPTH0', { pos: 'at_depth', depth: 0, role: 'assistant' }), entry(4, 'DEPTH1', { pos: 'at_depth', depth: 1, role: 'user' }), entry(5, 'DEPTH99', { pos: 'at_depth', depth: 99 })]);
    await start(pg); await linkUi(pg, 'Teacher');
    await all(pg, 'Q1');
    const m = await all(pg, 'Q2');
    check('smaller order first', m[0].content.indexOf('FIRST') < m[0].content.indexOf('SECOND'));
    const line = m.slice(1).map((x) => `${x.role}:${(x.content.match(/DEPTH\d+|Q\d|^a$/) || [])[0]}`).join();
    check('placed between the talk', line === 'system:DEPTH99,user:Q1,assistant:a,user:DEPTH1,user:Q2,system:DEPTH0', line);
    check('not kept in the talk', !(await log(pg)).includes('DEPTH'));
  });

  scenario(browser, 'book: unreadable, gone, free compare', async (pg) => {
    await mock(pg);
    await link(pg, [entry(1, 'TEACHER TEXT')], { Two: [entry(1, 'TWO TEXT')] });
    await start(pg); await linkUi(pg, 'Teacher', 'Two');
    await pg.evaluate(() => { window.__badbook = 'Two'; });
    let s = await sys(pg);
    check('goes on without it and says so', s.includes('TEACHER TEXT') && !s.includes('TWO TEXT') && (await toasts(pg)).includes('빼고 물었어요: Two'));
    await pg.evaluate(() => { window.__badbook = ''; });
    check('back when readable', (await sys(pg)).includes('TWO TEXT'));
    await pg.evaluate(() => { delete window.__books.Two; });
    await linkUi(pg);
    check('gone book is dropped on confirm', (await pg.textContent('#pdiff-askbook')).trim() === '1');
    await pg.click('#pdiff-askback'); await pg.click('#pdiff-back'); await pg.click('.pdiff-item.scr'); await wait(pg, 80); await show(pg);
    check('works in free compare', (await sys(pg)).includes('TEACHER TEXT'));
    await pg.click('#pdiff-askbook'); await wait(pg, 60); await pick(pg, 'Teacher'); await pg.click('#pdiff-mfoot button:first-child');
    check('cancel keeps the link', (await sys(pg)).includes('TEACHER TEXT'));
  });

  scenario(browser, 'book: same order, delay, marks, step limit', async (pg) => {
    await mock(pg);
    await link(pg, [
      entry(3, 'T-C'), entry(1, 'T-A'), entry(2, 'T-B'), entry(4, 'L-BOX', { keys: ['cats'] }), entry(5, 'L-TWO', { rec: { delay_until: 2 } }),
      entry(6, '@@dont_activate\nM-NO'), entry(7, '@@activate\nM-YES', { keys: ['nowhere'] }), entry(8, 'C-1 dragon'), entry(9, 'C-2', { keys: ['dragon'] }),
    ]);
    // Tavern Helper drops a delay without a number; only the raw book has it
    await pg.evaluate(() => {
      const get = window.SillyTavern.getContext;
      window.SillyTavern.getContext = () => ({ ...get(), loadWorldInfo: async () => ({ entries: { 4: { delayUntilRecursion: true } } }) });
      document.body.insertAdjacentHTML('beforeend', '<input id="world_info_max_recursion_steps" type="range" max="10" value="0"><input id="world_info_recursive" type="checkbox" checked>');
    });
    await start(pg); await linkUi(pg, 'Teacher');
    const has = (s, list) => list.filter((x) => s.includes(x)).join();
    const L = ['L-BOX', 'L-TWO', 'C-1', 'C-2'];
    let s = await sys(pg);
    check('same order number: like SillyTavern, by uid', s.indexOf('T-C') < s.indexOf('T-B') && s.indexOf('T-B') < s.indexOf('T-A') && s.includes('T-A'));
    check('delayed ones enter after others called', has(s, L) === L.join(), has(s, L));
    check('marks obeyed and removed', s.includes('M-YES') && !s.includes('M-NO') && !s.includes('@@'));
    await pg.evaluate(() => { document.getElementById('world_info_max_recursion_steps').value = 1; });
    s = await sys(pg);
    check('step limit', has(s, L) === 'C-1', has(s, L));
    await pg.evaluate(() => { document.getElementById('world_info_max_recursion_steps').value = 0; document.getElementById('world_info_recursive').checked = false; window.__books.Teacher = window.__books.Teacher.filter((e) => e.uid !== 5); });
    s = await sys(pg);
    check('recursion off: delayed level 1 stays out', !s.includes('L-BOX') && !s.includes('C-2'), has(s, L));
  });

  scenario(browser, 'book: last world info deleted, big books', async (pg) => {
    await mock(pg);
    await link(pg, Array.from({ length: 800 }, (_, i) => entry(i, `Name${i + 1} ${'walks through the garden '.repeat(60)}`, i ? { keys: [`Name${i}`, `x${i}`] } : {})));
    await start(pg); await linkUi(pg, 'Teacher'); await wait(pg, 100);
    check('a chain of 800 is followed to the end', (await pg.textContent('#pdiff-askcost')).includes('항목 800개'), await pg.textContent('#pdiff-askcost'));
    const slow = await pg.evaluate(async () => {
      let worst = 0; new PerformanceObserver((l) => l.getEntries().forEach((e) => { worst = Math.max(worst, e.duration); })).observe({ entryTypes: ['longtask'] });
      const q = document.getElementById('pdiff-askq'); q.value = 'hello'; q.dispatchEvent(new Event('input', { bubbles: true }));
      await new Promise((r) => setTimeout(r, 1200)); return worst;
    });
    check('typing does not freeze', slow < 400, slow);
    await pg.evaluate(() => { window.__books = {}; });
    await pg.click('#pdiff-askbook'); await wait(pg, 60);
    check('search says names only', await pg.evaluate(() => document.querySelector('#pdiff-mbody input[type=search], #pdiff-mbody input.text_pole')?.placeholder === '이름 검색'));
    await ok(pg);
    check('can still be unlinked', (await pg.textContent('#pdiff-askbook')).trim() === '');
  });
};
