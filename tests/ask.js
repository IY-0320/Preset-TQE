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
  const ask = async (pg, q) => { await pg.fill('#pdiff-askq', q); await pg.click('#pdiff-asksend'); await wait(pg, 60); };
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
    await pg.click('#pdiff-askall');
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
};
