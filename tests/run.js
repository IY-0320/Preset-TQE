// Browser tests with mocked Tavern Helper / SillyTavern globals.
// Usage: node tests/run.js [--script] [part of a scenario name]
//   default: the extension build,  --script: the Tavern Helper script build
// Needs the `playwright` package and a Chromium build.
// Each scenario runs in a fresh browser context, so localStorage / IndexedDB start empty.
const { chromium } = require('playwright');
const fs = require('fs');
const os = require('os');
const path = require('path');

const EXT = !process.argv.includes('--script');
const ONLY = process.argv.slice(2).find((a) => !a.startsWith('--'));
// Both builds use the same element ids here so every scenario can run against either one.
const SCRIPT = require('../tools/build.js').bundle({ ext: EXT, id: 'pdiff' });
const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'pdiff-test-'));
let failed = 0, passed = 0;

// Scenarios run a few at a time; each one's output is buffered so lines do not mix.
const { AsyncLocalStorage } = require('async_hooks');
const WORKERS = 4;
const buf = new AsyncLocalStorage();
const say = (s) => { const b = buf.getStore(); if (b) b.push(s); else console.log(s); };
const queue = [];

function check(name, cond, info) {
  if (cond) { passed++; say(`  PASS ${name}`); }
  else { failed++; say(`  FAIL ${name}${info !== undefined ? ` → ${JSON.stringify(info)}` : ''}`); }
}

// ---------- fixtures ----------
const fx = (name, content) => { const p = path.join(TMP, name); fs.writeFileSync(p, content); return p; };
const FILES = {
  inJson: fx('in.json', '{\r\n  "a": 1,\r\n  "b": 2\r\n}\r\n'),
  newJson: fx('new.json', '﻿{\n  "a": 1,\n  "b": 3,\n  "c": 4\n}\n'),
  bin: fx('bin.dat', require('crypto').randomBytes(2000)),
};
{
  let s = '';
  for (let i = 0; i < 4000; i++) s += `import*as m${i} from"../../../../mod${i}.js";`;
  s += '\n';
  for (let i = 0; i < 8; i++) s += `function f${i}(){return ${i}}\n`;
  FILES.big1 = fx('big.js', s);
  FILES.big2 = fx('big2.js', s.replace('mod2000.js', 'modX.js').replace('return 3', 'return 33'));
  const parts = [];
  for (let i = 0; i < 2500; i++) parts.push(`function fn${i}(t,e){var n=t.next;if(n===${i}){return S("error","Translation failed: ".concat(e))}case ${i % 40}:return t.abrupt("return",null);}`);
  FILES.min1 = fx('min1.js', parts.join('') + '\nconsole.log(1);\n');
  parts[800] = parts[800].replace('Translation failed', 'Translation FAILED badly');
  parts.splice(1500, 0, 'function added(){return 42;}');
  parts[2100] = parts[2100].replace('t.abrupt', 't.stop');
  FILES.min2 = fx('min2.js', parts.join('') + '\nconsole.log(1);\n');
}

const PRESETS = {
  A: {
    prompts: [
      { id: 'main', name: 'Main', enabled: true, role: 'system', content: 'Hello world. I like cats.\nSecond line here.' },
      { id: 'chatHistory', name: 'Chat History', enabled: true, role: 'system' },
      { id: 'x1', name: 'Code', enabled: false, role: 'system', content: 'function a() {\n  return 1;\n}\n' },
    ],
    prompts_unused: [{ id: 'u1', name: 'Unused', enabled: false, role: 'system', content: 'unused' }],
  },
  B: { prompts: [{ id: 'main', name: 'Main', enabled: true, role: 'system', content: 'Other' }], prompts_unused: [] },
};

// ---------- page helpers ----------
async function openPage(browser, { presets = PRESETS, loaded = 'A', css = '', before, context, ctx: reuse } = {}) {
  const ctx = reuse || await browser.newContext({ viewport: { width: 420, height: 900 }, acceptDownloads: true, ...context });
  const pg = await ctx.newPage();
  pg.errs = [];
  pg.on('pageerror', (e) => pg.errs.push(e.message));
  await pg.route('http://t.local/', (r) => r.fulfill({
    contentType: 'text/html',
    body: `<html><head><meta name="viewport" content="width=device-width"><style>${css}</style></head><body><div id="extensionsMenu"></div></body></html>`,
  }));
  await pg.goto('http://t.local/');
  pg.install = async () => {
    await pg.evaluate(([presets, loaded]) => {
      const clone = (x) => JSON.parse(JSON.stringify(x));
      window.__files = window.__files || clone(presets);
      window.__inuse = window.__inuse || clone(window.__files[loaded] || { prompts: [], prompts_unused: [] });
      window.T = [];
      const t = (k) => (m) => window.T.push(k + m);
      window.toastr = { success: t('S:'), error: t('E:'), info: t('I:'), warning: t('W:') };
      window.getPresetNames = () => ['in_use', ...Object.keys(window.__files)]; // same order as Tavern Helper
      window.getLoadedPresetName = () => window.__loaded || loaded;
      const getP = window.getPreset = (n) => clone(n === 'in_use' ? window.__inuse : window.__files[n]);
      window.updatePresetWith = async (n, f) => {
        const p = f(getP(n));
        // like Tavern Helper: memory changes first, then the server request
        if (n === 'in_use') window.__inuse = p;
        else {
          window.__files[n] = p;
          if (window.__lat) await new Promise((r) => setTimeout(r, window.__lat));
          if (window.__fail) throw new Error('server');
        }
        return p;
      };
    }, [presets, loaded]);
    if (EXT) {
      // An extension only sees Tavern Helper through window.TavernHelper, and is loaded as a module.
      await pg.evaluate(() => {
        window.TavernHelper = {};
        for (const n of ['getPresetNames', 'getLoadedPresetName', 'getPreset', 'updatePresetWith']) { window.TavernHelper[n] = window[n]; delete window[n]; }
      });
      await pg.addScriptTag({ content: SCRIPT, type: 'module' });
      await pg.waitForSelector('#pdiff-panel', { state: 'attached' });
    } else await pg.addScriptTag({ content: SCRIPT });
  };
  if (before) await before(pg);
  await pg.install();
  pg.open = async () => { await pg.click('#pdiff-fab'); await pg.waitForTimeout(250); };
  pg.scratch = async () => { await pg.open(); await pg.click('.pdiff-item.scr'); await pg.waitForTimeout(100); };
  pg.compare = async (a, b) => { await pg.fill('#pdiff-orig', a); await pg.fill('#pdiff-input', b); await pg.waitForTimeout(350); };
  pg.pick = (sel, file) => Promise.all([pg.waitForEvent('filechooser'), pg.click(sel)]).then(([c]) => c.setFiles(file));
  pg.val = (s) => pg.inputValue(s);
  pg.ctx = ctx;
  return pg;
}

function scenario(browser, name, fn, opts) {
  if (ONLY && !name.includes(ONLY)) return;
  queue.push(() => buf.run([`\n# ${name}`], async () => {
    const pg = await openPage(browser, opts);
    try { await fn(pg); } catch (e) { check(`${name} threw`, false, e.message); }
    check('no page errors', !pg.errs.length, pg.errs);
    await pg.ctx.close();
    console.log(buf.getStore().join('\n'));
  }));
}
async function runAll() {
  await Promise.all(Array.from({ length: WORKERS }, async () => { while (queue.length) await queue.shift()(); }));
}

(async () => {
  const browser = await chromium.launch();

  scenario(browser, 'list, switches, save with conflict check', async (pg) => {
    await pg.open();
    const items = await pg.$$eval('.pdiff-item', (e) => e.map((x) => x.textContent));
    check('scratch item first', items[0].startsWith('📝 자유 비교'), items);
    check('marker badge', items.some((t) => t.includes('Chat History') && t.includes('자리 표시')), items);
    check('unused badge', items.some((t) => t.includes('Unused') && t.includes('미사용')), items);
    // switch flips the latest state, not the cached one
    await pg.evaluate(() => { window.__inuse.prompts[2].enabled = true; });
    await pg.click('.pdiff-item:nth-child(4) .pdiff-sw');
    await pg.waitForTimeout(100);
    check('switch flips latest (in_use + file)', JSON.stringify(await pg.evaluate(() => [window.__inuse.prompts[2].enabled, window.__files.A.prompts[2].enabled])) === '[false,false]');
    // open Main, edit, external change → conflict modal → overwrite
    await pg.click('.pdiff-item:nth-child(2)');
    await pg.fill('#pdiff-orig', 'Hello world. I like dogs.\nSecond line here.');
    await pg.evaluate(() => { window.__inuse.prompts[0].content = 'CHANGED ELSEWHERE'; });
    await pg.focus('#pdiff-orig');
    await pg.keyboard.press('Control+s');
    await pg.waitForTimeout(100);
    check('save confirm modal', (await pg.textContent('#pdiff-mtitle')) === '이렇게 저장할까요?');
    await pg.click('#pdiff-mfoot button:last-child');
    await pg.waitForTimeout(200);
    check('conflict modal', (await pg.textContent('#pdiff-mtitle')) === '다른 곳에서 바뀌었어요');
    await pg.click('#pdiff-mfoot button:last-child');
    await pg.waitForTimeout(200);
    const o = await pg.val('#pdiff-orig');
    check('written to file and in_use', JSON.stringify(await pg.evaluate(() => [window.__files.A.prompts[0].content, window.__inuse.prompts[0].content])) === JSON.stringify([o, o]));
    await pg.click('#pdiff-hist');
    await pg.waitForTimeout(200);
    check('history keeps overwritten external version', (await pg.innerText('#pdiff-mbody')).includes('CHANGED'));
    await pg.keyboard.press('Escape');
    await pg.fill('#pdiff-orig', o + ' draft');
    await pg.keyboard.press('Escape');
    await pg.waitForTimeout(100);
    await pg.click('[data-filter="draft"]');
    const dl = await pg.$$eval('#pdiff-list .pdiff-item', (e) => e.map((x) => x.textContent));
    check('draft filter', JSON.stringify(dl) === JSON.stringify(['Main · 수정 중']), dl);
  });

  scenario(browser, 'hunks: apply, apply all, undo, line mode, ignore whitespace', async (pg) => {
    await pg.scratch();
    await pg.compare('Hello world. I like cats.\nSecond line here.', 'Hello world. I like dogs.\nSecond line here.\nThird line.');
    check('2 changes', (await pg.textContent('#pdiff-navcnt')) === '2곳');
    await pg.click('.pdiff-apply[data-h="0"]');
    check('apply one', (await pg.val('#pdiff-orig')) === 'Hello world. I like dogs.\nSecond line here.');
    await pg.click('#pdiff-applyall');
    check('apply all equals input', (await pg.val('#pdiff-orig')) === (await pg.val('#pdiff-input')));
    await pg.focus('#pdiff-orig');
    await pg.keyboard.press('Control+z');
    check('ctrl+z undoes apply all', (await pg.val('#pdiff-orig')) === 'Hello world. I like dogs.\nSecond line here.');
    await pg.click('[data-unit="line"]');
    await pg.compare('a\nb', 'a\n\nb\nc');
    await pg.click('#pdiff-applyall');
    check('line mode apply all', (await pg.val('#pdiff-orig')) === 'a\n\nb\nc');
    await pg.click('#pdiff-ws');
    await pg.compare('x  =  1;\ny=2;', 'x = 1;\ny=3;');
    check('ignore whitespace', (await pg.textContent('#pdiff-navcnt')) === '1곳');
  });

  scenario(browser, 'word highlights, affixes, moves, tap to locate', async (pg) => {
    await pg.scratch();
    const marks = async () => pg.$$eval('#pdiff-result mark', (ms) => ms.map((m) => `${m.className.replace('pdiff-', '').split(' ')[0]}:${m.textContent}`));
    await pg.compare('She has two cat in a realism story.', 'She has two cats in a realistic story.');
    check('suffix-only highlights', JSON.stringify(await marks()) === JSON.stringify(['rm:m', 'grn:s', 'grn:tic']), await marks());
    await pg.compare('The colour is happy.', 'The color is unhappy.');
    check('middle change → whole word, prefix → letters', JSON.stringify(await marks()) === JSON.stringify(['rm:colour', 'grn:color', 'grn:un']), await marks());
    await pg.compare('고양이가 밥을 먹었다.', '고양이는 밥을 먹었다.');
    check('Korean particle', JSON.stringify(await marks()) === JSON.stringify(['rm:가', 'grn:는']), await marks());
    await pg.compare(
      '- **Core**: [ experiential writing, pure and intuitive language, intimate tone, supple sentences, emulating prose, literarily flexible prose, airy paragraph breaks ]',
      "- **Core**: [ experiential writing, supple sentences, **pure and intuitive language**, character's voice, intimate tone, exceptionally meandering prose, emulating prose, literarily flexible prose, accumulative emotions, airy paragraph breaks ]",
    );
    const m = await marks();
    check('moved phrase marked on both sides', m.filter((x) => x === 'mov:supple sentences').length === 2, m);
    await pg.click('mark.pdiff-grn:has-text("accumulative")');
    check('tap addition → insertion caret in old box', (await pg.$$eval('.pdiff-old .pdiff-ins.act', (e) => e.length)) === 1);
    await pg.click('.pdiff-newbox mark.pdiff-mov');
    check('tap move → both sides labelled', JSON.stringify(await pg.$$eval('mark.pdiff-mov.act', (e) => e.map((x) => x.dataset.l))) === JSON.stringify(['원래 위치', '옮겨온 위치']));
  });

  scenario(browser, 'fold, skip, edit-then-apply', async (pg) => {
    await pg.scratch();
    const L = Array.from({ length: 20 }, (_, i) => `Line number ${i + 1} stays the same.`);
    const o = [...L.slice(0, 10), 'I like cats.', ...L.slice(10), 'Old ending.'].join('\n');
    const n = [...L.slice(0, 10), 'I like dogs.', ...L.slice(10), 'New ending here.'].join('\n');
    await pg.compare(o, n);
    check('unchanged runs folded', JSON.stringify(await pg.$$eval('.pdiff-foldbar', (e) => e.map((x) => x.textContent))) === JSON.stringify(['··· 같은 내용 8줄 접힘 · 눌러서 펼치기 ···', '··· 같은 내용 6줄 접힘 · 눌러서 펼치기 ···']));
    await pg.click('.pdiff-hskip[data-h="0"]');
    check('skip', (await pg.textContent('#pdiff-navcnt')) === '1곳 · 건너뜀 1');
    await pg.click('#pdiff-next');
    check('nav skips skipped', (await pg.getAttribute('.pdiff-hunk.cur', 'data-h')) === '1');
    await pg.click('.pdiff-hed[data-h="1"]');
    await pg.fill('.pdiff-hedit textarea', 'My own ending.');
    await pg.click('.pdiff-hedit [data-act="ok"]');
    check('edit applies to both boxes', (await pg.val('#pdiff-orig')).endsWith('My own ending.') && (await pg.val('#pdiff-input')).endsWith('My own ending.'));
    check('apply all disabled when only skipped left', await pg.isDisabled('#pdiff-applyall'));
    await pg.click('.pdiff-skipline');
    await pg.click('#pdiff-applyall');
    check('unskip + apply all', (await pg.val('#pdiff-orig')) === (await pg.val('#pdiff-input')));
    await pg.fill('#pdiff-input', n.replace('dogs', 'birds'));
    await pg.waitForTimeout(350);
    await pg.click('.pdiff-foldbar >> nth=0');
    check('fold expands', (await pg.$$eval('.pdiff-fold.open', (e) => e.length)) === 1);
    await pg.click('#pdiff-foldopt');
    check('fold option off', (await pg.$$eval('.pdiff-fold', (e) => e.length)) === 0);
  });

  scenario(browser, 'buttons never overlap with large theme buttons', async (pg) => {
    await pg.scratch();
    await pg.click('[data-unit="line"]');
    await pg.compare('<div>\n  <textarea></textarea>\n<p>end</p>', '<div>\n  <textarea></textarea>\n  </div>\n<p>mid</p>\n  <div class="x">\n  </div>\n<p>end</p>');
    const ok = await pg.$$eval('.pdiff-hbtns', (els) => els.every((e) => { const nx = e.parentElement.nextElementSibling; return !nx || e.getBoundingClientRect().bottom <= nx.getBoundingClientRect().top + 0.5; }));
    check('button rows sit above the next block', ok);
  }, { css: '.menu_button{padding:14px 20px;font-size:18px;min-height:48px}' });

  scenario(browser, 'files: open, CRLF/BOM, binary reject, download', async (pg) => {
    await pg.scratch();
    await pg.pick('#pdiff-ofile', FILES.inJson);
    await pg.pick('#pdiff-ifile', FILES.newJson);
    await pg.waitForTimeout(400);
    check('title shows file', (await pg.textContent('#pdiff-title')) === '📝 자유 비교 · in.json');
    check('code file → line mode', (await pg.getAttribute('[data-unit="line"]', 'class')).includes(' on'));
    await pg.click('#pdiff-applyall');
    const [dl] = await Promise.all([pg.waitForEvent('download'), pg.click('#pdiff-dl')]);
    check('download keeps name + CRLF, BOM stripped', dl.suggestedFilename() === 'in.json' && fs.readFileSync(await dl.path(), 'utf8') === '{\r\n  "a": 1,\r\n  "b": 3,\r\n  "c": 4\r\n}\r\n');
    await pg.pick('#pdiff-ifile', FILES.bin);
    await pg.waitForTimeout(200);
    check('binary rejected', (await pg.evaluate(() => window.T)).some((t) => t.includes('글자로 된 파일이 아니라서')));
    await pg.keyboard.press('Escape');
    await pg.click('.pdiff-item:nth-child(2)');
    const [dl2] = await Promise.all([pg.waitForEvent('download'), pg.click('#pdiff-dl')]);
    check('toggle download name', dl2.suggestedFilename() === 'Main.txt');
  });

  scenario(browser, 'storage: full localStorage, migration, big file, reload', async (pg) => {
    await pg.open();
    check('old localStorage draft migrated', (await pg.$$eval('.pdiff-item', (e) => e.map((x) => x.textContent))).includes('Main · 수정 중'));
    check('old localStorage key removed', await pg.evaluate(() => localStorage.getItem('pdiff:ws:A::main') === null));
    await pg.click('.pdiff-item.scr');
    await pg.pick('#pdiff-ofile', FILES.big1);
    await pg.pick('#pdiff-ifile', FILES.big2);
    await pg.waitForTimeout(400);
    check('big file diff', (await pg.textContent('#pdiff-navcnt')) === '2곳');
    await pg.click('#pdiff-applyall');
    await pg.focus('#pdiff-orig');
    await pg.keyboard.type('// typing');
    await pg.waitForTimeout(800);
    await pg.click('#pdiff-close2');
    await pg.waitForTimeout(500);
    check('no storage warning', !(await pg.evaluate(() => window.T)).some((t) => t.startsWith('W:')), await pg.evaluate(() => window.T));
    await pg.reload();
    await pg.install();
    await pg.scratch();
    const v = await pg.val('#pdiff-orig');
    check('draft survives reload', v.length > 170000 && v.endsWith('// typing'));
    await pg.click('#pdiff-undo');
    check('undo survives reload', !(await pg.val('#pdiff-orig')).endsWith('// typing'));
  }, {
    before: async (pg) => pg.evaluate(() => {
      localStorage.setItem('pdiff:ws:A::main', JSON.stringify({ base: 'Hello world. I like cats.\nSecond line here.', draft: 'EDITED', input: '', hist: ['x'], hpos: 0 }));
      let i = 0;
      try { for (;;) localStorage.setItem(`junk${i++}`, 'x'.repeat(200000)); } catch (e) { /* full */ }
    }),
  });

  scenario(browser, 'minified one-line code', async (pg) => {
    await pg.scratch();
    await pg.pick('#pdiff-ofile', FILES.min1);
    const t0 = Date.now();
    await pg.pick('#pdiff-ifile', FILES.min2);
    await pg.waitForFunction(() => /^[1-9]/.test(document.getElementById('pdiff-navcnt').textContent));
    check('3 changes found', (await pg.textContent('#pdiff-navcnt')) === '3곳');
    say(`    (diff took ${Date.now() - t0}ms)`);
    const marks = await pg.$$eval('#pdiff-result mark', (ms) => ms.map((m) => `${m.className.replace('pdiff-', '')}:${m.textContent}`));
    check('only changed words highlighted', JSON.stringify(marks) === JSON.stringify(['rm:failed', 'grn:FAILED badly', 'grn:function added(){return 42;}', 'rm:abrupt', 'grn:stop']), marks);
    check('unchanged text folded by length', (await pg.innerText('#pdiff-result')).length < 4000);
    await pg.click('#pdiff-applyall');
    check('apply all equals input', (await pg.val('#pdiff-orig')) === (await pg.val('#pdiff-input')));
  });

  scenario(browser, 'lazy load + cleanup screen', async (pg) => {
    await pg.open();
    check('draft flag from index', (await pg.$$eval('.pdiff-item', (e) => e.map((x) => x.textContent))).includes('P · 수정 중'));
    await pg.click('#pdiff-clean');
    await pg.waitForTimeout(300);
    const body = await pg.innerText('#pdiff-mbody');
    check('orphans counted', body.includes('지워졌거나 이름이 바뀐 프리셋/토글 2개'), body);
    check('old history counted', body.includes('저장 이력 1개'), body);
    await pg.click('#pdiff-mbody .pdiff-item >> nth=0');
    await pg.click('#pdiff-mfoot button:last-child');
    await pg.waitForTimeout(300);
    await pg.click('#pdiff-mbody .pdiff-item >> nth=1');
    await pg.click('#pdiff-mfoot button:last-child');
    await pg.waitForTimeout(300);
    check('both cleaned', ((await pg.innerText('#pdiff-mbody')).match(/정리할 게 없어요/g) || []).length === 2);
    await pg.click('#pdiff-mfoot button');
    await pg.click('.pdiff-item:nth-child(2)');
    await pg.waitForTimeout(200);
    check('draft loads on open', (await pg.val('#pdiff-orig')) === 'hi DRAFT');
    await pg.click('#pdiff-hist');
    await pg.waitForTimeout(200);
    check('recent history kept', (await pg.$$eval('#pdiff-mbody .pdiff-item', (e) => e.length)) === 1);
    await pg.keyboard.press('Escape');
    await pg.keyboard.press('Escape');
    await pg.click('#pdiff-clean');
    await pg.waitForTimeout(300);
    await pg.click('#pdiff-mbody .pdiff-item >> nth=2');
    await pg.click('#pdiff-mfoot button:last-child');
    await pg.waitForTimeout(300);
    const keys = await pg.evaluate(() => new Promise((res) => { const r = indexedDB.open('pdiff', 1); r.onsuccess = () => { const q = r.result.transaction('kv').objectStore('kv').getAllKeys(); q.onsuccess = () => res(q.result); }; }));
    check('delete all leaves nothing', keys.length === 0, keys);
  }, {
    presets: { A: { prompts: [{ id: 'p', name: 'P', enabled: true, content: 'hi' }], prompts_unused: [] } },
    before: async (pg) => pg.evaluate((old) => new Promise((res) => {
      const r = indexedDB.open('pdiff', 1);
      r.onupgradeneeded = () => r.result.createObjectStore('kv');
      r.onsuccess = () => {
        const tx = r.result.transaction('kv', 'readwrite');
        const s = tx.objectStore('kv');
        s.put({ base: 'hi', draft: 'hi DRAFT', input: '', hist: ['hi'], hpos: 0 }, 'pdiff:ws:A::p');
        s.put({ base: 'x', draft: 'y', input: '', hist: ['x'], hpos: 0 }, 'pdiff:ws:Deleted::q');
        s.put([{ t: old, text: 'gone' }], 'pdiff:ver:A::gone');
        s.put([{ t: old, text: 'v1' }, { t: Date.now(), text: 'v2' }], 'pdiff:ver:A::p');
        tx.oncomplete = () => res();
      };
    }), Date.now() - 40 * 864e5),
  });

  scenario(browser, 'find & replace (whitespace-tolerant), list search', async (pg) => {
    await pg.open();
    await pg.fill('#pdiff-search', 'return   1;');
    const ls = await pg.$$eval('#pdiff-list .pdiff-item', (e) => e.map((x) => x.textContent));
    check('list search ignores extra spaces', ls.length === 1 && ls[0].startsWith('Code'), ls);
    await pg.fill('#pdiff-search', '');
    await pg.click('.pdiff-item:nth-child(4)');
    await pg.waitForTimeout(150);
    const text = Array.from({ length: 60 }, (_, i) => `line ${i}`).join('\n') + '\n.qr--buttons {\n    height: 33px !important;\n}\nfoo FOO foo\n';
    await pg.fill('#pdiff-orig', text);
    await pg.click('#pdiff-findbtn');
    check('find bar opens', await pg.isVisible('#pdiff-fq'));
    // multi-line paste becomes one line, whitespace/newlines ignored when matching
    await pg.evaluate(() => {
      const dt = new DataTransfer();
      dt.setData('text/plain', '.qr--buttons {\n    height: 33px');
      document.getElementById('pdiff-fq').dispatchEvent(new ClipboardEvent('paste', { clipboardData: dt, bubbles: true, cancelable: true }));
    });
    await pg.waitForTimeout(50);
    check('pasted query flattened', (await pg.val('#pdiff-fq')) === '.qr--buttons { height: 33px');
    check('multi-line match found', (await pg.textContent('#pdiff-fcnt')) === '1/1');
    const sel = await pg.evaluate(() => { const t = document.getElementById('pdiff-orig'); return [t.value.slice(t.selectionStart, t.selectionEnd), t.scrollTop > 0]; });
    check('match selected and scrolled into view', sel[0] === '.qr--buttons {\n    height: 33px' && sel[1], sel);
    check('highlight layer marks match', (await pg.$$eval('#pdiff-hl-orig mark.cur', (e) => e.length)) === 1);
    // case-insensitive by default, Aa toggles
    await pg.fill('#pdiff-fq', 'foo');
    check('case-insensitive count', (await pg.textContent('#pdiff-fcnt')).endsWith('/3'));
    await pg.click('#pdiff-fcase');
    check('case-sensitive count', (await pg.textContent('#pdiff-fcnt')).endsWith('/2'));
    await pg.keyboard.press('Enter');
    check('enter moves to next', (await pg.textContent('#pdiff-fcnt')) === '2/2');
    // replace one, replace all, undo
    await pg.click('#pdiff-frtog');
    await pg.fill('#pdiff-fr', 'bar');
    await pg.click('#pdiff-frep');
    await pg.waitForTimeout(50);
    check('replace one', (await pg.val('#pdiff-orig')).endsWith('foo FOO bar\n'));
    await pg.click('#pdiff-fcase');
    await pg.click('#pdiff-frall');
    await pg.waitForTimeout(50);
    check('replace all', (await pg.val('#pdiff-orig')).endsWith('bar bar bar\n') && (await pg.textContent('#pdiff-fcnt')) === '없음');
    await pg.click('#pdiff-undo');
    check('undo restores before replace all', (await pg.val('#pdiff-orig')).endsWith('foo FOO bar\n'));
    // multi-line match + one-line replacement keeps the original line breaks and indentation
    await pg.fill('#pdiff-fq', '.qr--buttons { height: 33px');
    await pg.fill('#pdiff-fr', '.qr--buttons { height: 36px');
    await pg.click('#pdiff-frep');
    await pg.waitForTimeout(50);
    check('line breaks kept on replace', (await pg.val('#pdiff-orig')).includes('.qr--buttons {\n    height: 36px !important;\n}'), await pg.val('#pdiff-orig'));
    // Enter in the replace box adds a line, Ctrl+Enter replaces; a multi-line replacement is used as written
    await pg.fill('#pdiff-fq', 'height: 36px !important;');
    await pg.fill('#pdiff-fr', 'height: 40px;');
    await pg.focus('#pdiff-fr');
    await pg.keyboard.press('End');
    await pg.keyboard.press('Enter');
    await pg.keyboard.type('min-height: 40px;');
    check('enter adds a line in replace box', (await pg.val('#pdiff-fr')) === 'height: 40px;\nmin-height: 40px;');
    check('replace box grows', (await pg.evaluate(() => document.getElementById('pdiff-fr').offsetHeight)) > 40);
    await pg.keyboard.press('Control+Enter');
    await pg.waitForTimeout(50);
    check('multi-line replacement as written', (await pg.val('#pdiff-orig')).includes('.qr--buttons {\n    height: 40px;\nmin-height: 40px;\n}'), await pg.val('#pdiff-orig'));
    await pg.click('#pdiff-undo');
    await pg.click('#pdiff-undo');
    check('undo both replacements', (await pg.val('#pdiff-orig')).includes('.qr--buttons {\n    height: 33px !important;\n}'));
    // spaces around code punctuation are optional
    await pg.fill('#pdiff-fq', '.qr--buttons{height:33px');
    check('punctuation spacing ignored', (await pg.textContent('#pdiff-fcnt')) === '1/1');
    // compare box can be searched too
    await pg.click('#pdiff-compare');
    await pg.fill('#pdiff-input', 'alpha beta\nalpha');
    await pg.fill('#pdiff-fq', 'alpha');
    check('search follows focused compare box', (await pg.textContent('#pdiff-fcnt')) === '1/2');
    await pg.keyboard.press('Escape');
    check('esc closes find bar only', !(await pg.isVisible('#pdiff-fq')) && (await pg.evaluate(() => document.getElementById('pdiff-panel').dataset.view)) === 'detail');
    check('highlight layer removed', (await pg.$$eval('.pdiff-hl.open', (e) => e.length)) === 0);
    await pg.focus('#pdiff-orig');
    await pg.keyboard.press('Control+f');
    check('ctrl+f opens', await pg.isVisible('#pdiff-fq'));
    await pg.screenshot({ path: path.join(os.tmpdir(), 'pdiff-find.png') });
  });

  require('./regressions.js')({ scenario, check, openPage, browser });
  require('./ask.js')({ scenario, check, openPage, browser });
  require('./make.js')({ scenario, check, browser });
  require('./news.js')({ scenario, check, openPage, browser, ext: EXT });

  await runAll();
  await browser.close();
  fs.rmSync(TMP, { recursive: true, force: true });
  console.log(`\n[${EXT ? 'extension' : 'script'}] ${passed} passed, ${failed} failed`);
  process.exit(failed ? 1 : 0);
})();
