  /* ---------- AI 선생님에게 함께 보여줄 토글과 월드인포 ---------- */
  // 고른 것만 토글마다 보관: {t: [토글 id], w: [{b: 월드인포 이름, u: 항목 uid}]}. 내용은 물을 때마다 새로 읽음
  const refId = (p) => String(p.id ?? p.name);
  const REF_LOGIC = { and_any: '하나라도 나오면', and_all: '모두 나오면', not_all: '하나라도 안 나오면', not_any: '모두 안 나오면' };
  const REF_POS = { before_character_definition: '캐릭터 설명 앞', after_character_definition: '캐릭터 설명 뒤', before_example_messages: '예시 대화 앞',
    after_example_messages: '예시 대화 뒤', before_author_note: '작가 노트 앞', after_author_note: '작가 노트 뒤', outlet: 'outlet 매크로 자리' };

  // 월드인포 항목 설명
  const wiKeys = (a) => (a || []).map(String).join(', ');
  const wiName = (e) => e.name || wiKeys(e.strategy?.keys?.slice(0, 3)) || '(이름 없음)';
  // 벡터 항목도 실리는 키워드로 똑같이 넣음 (벡터 검색은 따로 켜야 함)
  const wiWhen = (e) => (e.strategy?.type === 'constant' ? '항상 들어감'
    : `키워드: ${wiKeys(e.strategy?.keys) || '없음'}${e.strategy?.type === 'vectorized' ? ' (벡터 검색으로도 들어갈 수 있음)' : ''}`);
  function wiInfo(e) {
    const s = e.strategy || {}, p = e.position || {}, second = s.type !== 'constant' && s.keys_secondary?.keys?.length ? s.keys_secondary : null;
    return [e.enabled ? '켜짐' : '꺼짐', wiWhen(e),
      second && `보조 키워드(${REF_LOGIC[second.logic] || second.logic}): ${wiKeys(second.keys)}`,
      `위치: ${p.type === 'at_depth' ? `채팅 깊이 ${p.depth} (${p.role})` : REF_POS[p.type] || p.type || '모름'}`,
      e.probability < 100 && `확률 ${e.probability}%`].filter(Boolean).join(' · ');
  }

  // 마지막으로 읽은 것 (버튼의 개수와 토큰 수 표시용)
  // t: [{name, role, on, draft: 저장 전 내용인지, text}], w: [{b, e: 항목}], miss: 골랐지만 찾지 못한 수, fail: 고른 목록을 읽지 못함
  // books: 쌤에게 연결한 월드인포의 항목들, lost: 읽지 못한 월드인포 이름
  const NO_REFS = { key: '', seq: 0, t: [], w: [], miss: 0, books: [], lost: [] };
  let refs = NO_REFS, refSeq = 0;
  // 먼저 시작한 읽기가 늦게 끝나도 새 결과를 덮어쓰지 않게
  const refPut = (r) => { if (refs.key === r.key && r.seq < refs.seq) return; refs = r; renderRefs(); askCost(); };
  const refsNow = () => (current && refs.key === wsKeyOf(current) ? refs : NO_REFS);
  const refPicks = (key) => { const v = bigGet(REF_PFX + key); return { t: v?.t || [], w: v?.w || [] }; };

  // 저장하지 않은 수정 내용 (없으면 null). 다른 탭에서 쓰던 것도 보이게 목록(meta)이 아니라 저장소에서 확인
  async function refDraft(wsKey) {
    const ws = await bigLoad(LSK + wsKey);
    return typeof ws?.draft === 'string' && ws.draft !== norm(ws.base) ? ws.draft : null;
  }

  // 서버가 답하지 못해도 Tavern Helper는 빈 목록을 줌. 실리에서 읽지 못한 것이면(null) 오류로 구별
  async function wiRead(b) {
    const got = await thCall('getWorldbook', b);
    if (!got.length && (await stCtx()?.loadWorldInfo?.(b)) === null) throw new Error('월드인포를 받지 못함');
    return got;
  }

  // 연결한 월드인포 읽기. 순서가 같은 항목은 실리처럼 uid 차례로
  async function bookRead(b) {
    const list = await wiRead(b);
    let raw = null;
    try { raw = await stCtx()?.loadWorldInfo?.(b); } catch (e) { /* 아래에서 아는 것만 씀 */ }
    // Tavern Helper는 '재귀까지 미루기'를 숫자 없이 켠 것(true)을 빠뜨리므로 원본에서 확인
    return list.map((e) => ({ ...e, recursion: { ...e.recursion, delay_until: Number(raw?.entries?.[e.uid]?.delayUntilRecursion) || e.recursion?.delay_until || null } })).sort((x, y) => x.uid - y.uid);
  }
  // 바뀐 것이 없으면 앞에서 읽은 것을 그대로 써서 찾아 둔 키워드를 다시 찾지 않게
  let bookLast = { sig: '', list: [] };
  function bookSame(list) {
    const sig = JSON.stringify(list, (k, v) => (typeof v?.test === 'function' ? String(v) : v));
    if (sig !== bookLast.sig) bookLast = { sig, list };
    return bookLast.list;
  }

  async function refLoad(target) {
    const key = wsKeyOf(target), seq = ++refSeq, lost = [];
    const linked = Promise.all(opt.askBooks.map((b) => bookRead(b).catch((e) => { console.warn('[pdiff] 연결한 월드인포를 읽지 못했어요', b, e); lost.push(b); return []; })));
    // 기다리는 동안 다른 프리셋으로 바뀔 수 있으니 지금 목록으로
    const all = isScratch(target) ? [] : prompts.filter((p) => !isMarker(p) && !samePrompt(p, target))
      .map((p) => ({ id: refId(p), name: p.name || p.id || '(이름 없음)', role: p.role || 'system', on: !!p.enabled && !unused.has(p), text: norm(p.content), ws: wsKeyOf(p) }));
    const fail = (await bigLoad(REF_PFX + key)) === undefined && !bigGet(REF_PFX + key);
    const picks = refPicks(key);
    const t = all.filter((p) => picks.t.includes(p.id));
    await Promise.all(t.map(async (p) => {
      const d = await refDraft(p.ws);
      if (d !== null && d !== p.text) { p.text = d; p.draft = true; }
    }));
    const books = [...new Set(picks.w.map((x) => x.b))];
    const w = (await Promise.all(books.map(async (b) => {
      const ids = new Set(picks.w.filter((x) => x.b === b).map((x) => x.u));
      try { return (await thCall('getWorldbook', b)).filter((e) => ids.has(e.uid)).map((e) => ({ b, e })); }
      catch (e) { console.warn('[pdiff] 월드인포를 읽지 못했어요', b, e); return []; }
    }))).flat();
    return { key, seq, fail, t, w, books: bookSame((await linked).flat()), lost, miss: picks.t.length - t.length + picks.w.length - w.length };
  }
  function refText(r) {
    let s = '';
    if (r.t.length) {
      s += '\n<함께_보는_토글 설명="같은 프리셋의 다른 토글. 프리셋에 놓인 순서">\n'
        + r.t.map((p) => `### ${p.name} (${p.role} · ${p.on ? '켜짐' : '꺼짐'}${p.draft ? ' · 고치는 중이라 아직 저장 전' : ''})\n${p.text}`).join('\n\n') + '\n</함께_보는_토글>\n';
    }
    if (r.w.length) {
      s += '\n<함께_보는_월드인포 설명="키워드가 있는 항목은 최근 대화나 함께 들어간 다른 항목의 글에 그 키워드가 나올 때 프롬프트에 들어감">\n'
        + r.w.map(({ b, e }) => `### ${b} / ${wiName(e)} (${wiInfo(e)})\n${norm(e.content)}`).join('\n\n') + '\n</함께_보는_월드인포>\n';
    }
    return s;
  }

  function renderRefs() {
    const r = refsNow();
    [['asktog', '함께 볼 토글', r.t.length], ['askwi', '함께 볼 월드인포', r.w.length]].forEach(([id, label, n]) => {
      $(id).textContent = n ? `${label} ${n}` : label;
      $(id).classList.toggle('on', n > 0);
    });
    const n = opt.askBooks.length;
    $('askbook').innerHTML = `<i class="fa-solid fa-globe"></i>${n ? ` ${n}` : ''}`;
    $('askbook').classList.toggle('on', n > 0);
    $('asktog').style.display = isScratch(current) ? 'none' : '';
  }
  async function refShow() {
    const key = wsKeyOf(current), r = await refLoad(current);
    if (!askOpen() || !current || wsKeyOf(current) !== key) return;
    refPut(r);
  }
  function refSave(key, part) {
    const v = { ...refPicks(key), ...part };
    if (!v.t.length && !v.w.length) bigDel(REF_PFX + key);
    else if (!bigSet(REF_PFX + key, v)) warnStore();
    refShow();
  }

  // 고르는 팝업. top: 맨 위에 넣을 요소, plain: 이름만 고르는 목록(토큰 수와 '켜진 것 모두' 없음). rows: [{id, name, sub, badge, on: 켜짐, text}], picked: 고른 id 모음 (확인을 눌러야 저장)
  function refPicker(title, picked, top, onOk, plain = false) {
    const body = D.createElement('div');
    body.className = `${ID}-mlist`;
    if (top) body.appendChild(top);
    body.insertAdjacentHTML('beforeend', `<input class="text_pole ${ID}-psearch" type="search" placeholder="${plain ? '이름 검색' : '이름/내용 검색'}">
      <div class="${ID}-row"><button class="${ID}-btn menu_button sm" data-pall="1"></button><button class="${ID}-btn menu_button sm" data-pall=""></button><span class="${ID}-label" style="margin:0;flex:1 0 100%"></span></div>
      <div class="${ID}-plist"></div>`);
    const q = body.querySelector(`.${ID}-psearch`), list = body.querySelector(`.${ID}-plist`), cnt = body.querySelector(`.${ID}-row .${ID}-label`);
    const [addAll, delAll] = body.querySelectorAll('[data-pall]');
    const tok = new Map(); // id → 토큰 수 (읽은 것만)
    let rows = [], shown = [];
    const count = () => {
      let n = 0;
      picked.forEach((id) => { n += tok.get(id) || 0; });
      cnt.textContent = picked.size ? `${picked.size}개 고름${plain ? '' : ` · 약 ${n.toLocaleString()}토큰`}` : '고른 것이 없어요';
      ui.onCount?.();
    };
    const mark = (el, on) => {
      el.classList.toggle('sel', on);
      el.setAttribute('aria-checked', on);
      el.firstElementChild.className = `fa-solid ${on ? 'fa-square-check' : 'fa-square'}`;
    };
    const draw = (empty) => {
      const re = findRe(q.value, false);
      shown = rows.filter((r) => !re || re.test(`${r.name}\n${r.sub || ''}\n${r.text}`));
      addAll.style.display = plain ? 'none' : '';
      addAll.textContent = re ? '검색된 것 고르기' : '켜진 것 모두 고르기';
      delAll.textContent = re ? '검색된 것 빼기' : '모두 빼기';
      list.innerHTML = shown.map((r, i) => `<div class="${ID}-item ${ID}-pick" role="checkbox" tabindex="0" data-i="${i}"><i></i><span class="${ID}-name">${esc(r.name)}${r.sub ? `<br><span class="${ID}-draft">${esc(r.sub)}</span>` : ''}</span>${r.badge ? `<span class="${ID}-badge">${esc(r.badge)}</span>` : ''}</div>`).join('')
        || `<div class="${ID}-label">${empty || (re ? '검색 결과가 없어요' : '고를 것이 없어요')}</div>`;
      shown.forEach((r, i) => mark(list.children[i], picked.has(r.id)));
      count();
    };
    const flip = (el) => {
      const { id } = shown[el.dataset.i];
      if (!picked.delete(id)) picked.add(id);
      mark(el, picked.has(id));
      count();
    };
    list.onclick = (e) => { const el = e.target.closest('[data-i]'); if (el) flip(el); };
    list.onkeydown = (e) => { const el = e.target.closest('[data-i]'); if (el && (e.key === ' ' || e.key === 'Enter')) { e.preventDefault(); flip(el); } };
    const all = (on) => {
      const searching = !!findRe(q.value, false);
      shown.forEach((r, i) => {
        if (on && !searching && !r.on) return;
        if (on) picked.add(r.id); else picked.delete(r.id);
        mark(list.children[i], on);
      });
      count();
    };
    addAll.onclick = () => all(true);
    delAll.onclick = () => all(false);
    let t = null;
    q.oninput = () => { clearTimeout(t); t = setTimeout(() => { draw(); list.scrollTop = 0; }, 150); };
    const ui = {
      count,
      learn: (arr) => arr.forEach((r) => tok.set(r.id, textStats(r.text).tokens)),
      show: (arr, empty) => { ui.learn(arr); rows = arr; draw(empty); list.scrollTop = 0; },
      open: () => body.isConnected && modalOpen(),
    };
    openModal(title, body, [
      { label: '취소', onClick: closeModal },
      { label: '확인', main: true, onClick: () => { closeModal(); onOk(); } },
    ]);
    return ui;
  }
  // 고르기 전에 저장된 것을 읽기. 읽지 못했으면 덮어쓰지 않게 열지 않음
  async function refReady() {
    const key = wsKeyOf(current);
    if ((await bigLoad(REF_PFX + key)) === undefined) { toast('warning', '전에 고른 것을 읽지 못했어요. 잠시 뒤에 다시 눌러 주세요'); return null; }
    return askOpen() && current && wsKeyOf(current) === key && !modalOpen() ? key : null;
  }

  async function openRefToggles() {
    const was = wsKeyOf(current);
    const rows = await Promise.all(prompts.filter((p) => !isMarker(p) && !samePrompt(p, current)).map(async (p) => {
      const row = { id: refId(p), name: p.name || p.id || '(이름 없음)', on: !!p.enabled && !unused.has(p), text: norm(p.content), badge: unused.has(p) ? '미사용' : p.enabled ? '' : '꺼짐' };
      const d = hasDraft(p) ? await refDraft(wsKeyOf(p)) : null;
      return d === null || d === row.text ? row : { ...row, text: d, sub: '수정 중 · 저장하지 않은 내용으로 보내요' };
    }));
    if (!current || wsKeyOf(current) !== was) return;
    const key = await refReady();
    if (!key) return;
    const picked = new Set(refPicks(key).t.filter((id) => rows.some((r) => r.id === id))); // 없어진 토글은 빼기
    refPicker('함께 볼 토글', picked, null, () => refSave(key, { t: [...picked] })).show(rows);
  }

  // 지금 채팅에서 쓰는 월드인포 (전체, 캐릭터, 채팅, 페르소나)
  function wiActive() {
    const out = [];
    const add = (f) => { try { out.push(...[f()].flat()); } catch (e) { /* 캐릭터나 채팅이 없으면 오류 */ } };
    add(() => { const c = thCall('getCharWorldbookNames', 'current'); return [c.primary, ...(c.additional || [])]; });
    add(() => thCall('getChatWorldbookName', 'current'));
    add(() => stCtx()?.powerUserSettings?.persona_description_lorebook);
    add(() => thCall('getGlobalWorldbookNames'));
    return new Set(out.filter(Boolean));
  }
  // 월드인포 이름 목록. 고를 수 없으면 이유를 알려주고 null
  function wiNames(emptyOk = false) {
    if (!th('getWorldbook') || !th('getWorldbookNames')) { toast('warning', '월드인포를 읽으려면 Tavern Helper 확장이 필요해요. 켜져 있으면 최신으로 업데이트해 주세요'); return null; }
    const names = [...thCall('getWorldbookNames')];
    if (names.length || emptyOk) return names;
    toast('info', '월드인포가 없어요');
    return null;
  }
  async function openRefWorld() {
    const names = wiNames();
    const key = names && await refReady();
    if (!key) return;
    const live = wiActive();
    const idOf = (b, u) => JSON.stringify([b, u]);
    // 없어진 월드인포는 빼기
    const picked = new Set(refPicks(key).w.filter((x) => names.includes(x.b)).map((x) => idOf(x.b, x.u)));
    const bookOf = (id) => JSON.parse(id)[0];
    const mine = names.filter((n) => live.has(n)), rest = names.filter((n) => !live.has(n));
    const sel = D.createElement('select');
    sel.className = 'text_pole';
    sel.style.cssText = 'font-size:13px;margin:0;width:100%';
    const group = (label, arr) => (arr.length ? `<optgroup label="${label}">${arr.map((n) => `<option value="${esc(n)}"></option>`).join('')}</optgroup>` : '');
    sel.innerHTML = group('지금 채팅에서 쓰는 월드인포', mine) + group(mine.length ? '나머지' : '월드인포', rest);
    const ui = refPicker('함께 볼 월드인포', picked, sel, () => refSave(key, { w: [...picked].map((id) => { const [b, u] = JSON.parse(id); return { b, u }; }) }));
    ui.onCount = () => {
      const n = {};
      picked.forEach((id) => { n[bookOf(id)] = (n[bookOf(id)] || 0) + 1; });
      [...sel.options].forEach((o) => { o.textContent = o.value + (n[o.value] ? ` · ${n[o.value]}개 고름` : ''); });
    };
    const loaded = {}; // 이름 → 줄 목록
    const load = async (b) => {
      if (loaded[b]) return loaded[b];
      const rows = (await wiRead(b)).map((e) => ({ id: idOf(b, e.uid), name: wiName(e), sub: wiWhen(e), on: e.enabled, badge: e.enabled ? '' : '꺼짐', text: norm(e.content) }));
      // 없어진 항목은 빼기
      picked.forEach((id) => { if (bookOf(id) === b && !rows.some((r) => r.id === id)) picked.delete(id); });
      ui.learn(rows);
      return (loaded[b] = rows);
    };
    const show = async () => {
      const b = sel.value;
      ui.show([], '불러오는 중…');
      let rows = [], why = '항목이 없어요';
      try { rows = await load(b); } catch (e) { console.error('[pdiff] 월드인포 읽기 실패', e); why = '월드인포를 읽지 못했어요'; }
      if (sel.value === b) ui.show(rows, rows.length ? '' : why);
    };
    sel.onchange = show;
    sel.value = names.find((n) => [...picked].some((id) => bookOf(id) === n)) || mine[0] || names[0];
    // 고른 것이 있는 다른 월드인포도 읽어서 토큰 수에 더하기
    await Promise.all([show(), ...new Set([...picked].map(bookOf))].map((b) => (typeof b === 'string' && b !== sel.value ? load(b).catch(() => {}) : b)));
    ui.count();
  }

  /* ----- 쌤에게 연결한 월드인포 ----- */
  // 캐릭터 카드에 연결하는 것처럼, 모든 토글에서 쌤의 지식과 지침이 됨. 채팅에는 영향 없음 (opt.askBooks: 월드인포 이름들)
  // 항목을 고르는 방식은 실리의 checkWorldInfo를 따름. 대화는 쌤과의 대화이고, 편집칸과 비교 칸도 늘 함께 살펴봄
  // 따르지 않는 것: 그룹, 지속·쉬기·지연(sticky/cooldown/delay), 캐릭터 필터, 토큰 한도. 매크로도 바꾸지 않음
  const BOOK_RULE = '- <선생님_월드인포>는 사용자가 선생님에게 연결해 둔 지식과 지침입니다. 답할 때 활용하고 따르되, 위의 규칙과 어긋나면 위의 규칙이 먼저입니다. 그 안의 {{char}}는 선생님, {{user}}는 사용자를 뜻합니다.';
  // 실리의 월드인포 설정 (화면의 칸에서 읽고, 없으면 실리의 처음 설정값)
  const wiSet = (id, def) => { const el = D.getElementById(`world_info_${id}`); return !el ? def : el.type === 'checkbox' ? el.checked : Number(el.value); };

  const wiWord = (c) => c !== undefined && /\w/.test(c);

  // 연결한 항목들을 찾기 쉽게 준비. 글 조각마다 '어떤 키워드가 들어 있는지'를 한 번만 찾아서 기억
  // (항목이 서로를 부르면 같은 글을 수십 번 다시 훑게 되어 큰 월드인포에서 화면이 멈추므로)
  function bookIndex(list, cased, whole) {
    const keys = [], ids = new Map();
    const heads = [new Map(), new Map()]; // [소문자로 찾을 것, 대소문자 구분]: 키워드의 앞 1~3글자 → 키워드 번호들
    const add = (key, e) => {
      const re = typeof key?.test === 'function' ? key : null, cs = e.caseSensitive ?? cased;
      let k = re ? String(re) : String(key ?? '').trim();
      if (!re && !cs) k = k.toLowerCase();
      if (!k) return -1;
      const w = !/\s/.test(k) && (e.matchWholeWords ?? whole), id = `${re ? 'r' : ''}${cs ? 1 : 0}${w ? 1 : 0}${k}`;
      if (!ids.has(id)) {
        ids.set(id, keys.length);
        if (!re) { const m = heads[cs ? 1 : 0], h = k.slice(0, 3); m.set(h, [...(m.get(h) || []), keys.length]); }
        keys.push({ k, w, re });
      }
      return ids.get(id);
    };
    const rows = [];
    list.forEach((e) => {
      const lines = norm(e.content).split('\n');
      let n = 0;
      while (lines[n]?.startsWith('@@')) n++; // 실리의 @@activate / @@dont_activate 표시
      const marks = lines.slice(0, n), text = lines.slice(n).join('\n').trim(), s = e.strategy || {};
      if (!e.enabled || !text) return;
      rows.push({ e, text, force: marks.some((x) => x.startsWith('@@activate')), never: marks.some((x) => x.startsWith('@@dont_activate')),
        always: s.type === 'constant', first: (s.keys || []).map((k) => add(k, e)), second: (s.keys_secondary?.keys || []).map((k) => add(k, e)), logic: s.keys_secondary?.logic });
    });
    const scan = (text) => {
      const got = new Set();
      heads.forEach((m, cs) => {
        if (!m.size) return;
        const t = cs ? text : text.toLowerCase(), sizes = [1, 2, 3].filter((n) => [...m.keys()].some((h) => h.length === n));
        for (let at = 0; at < t.length; at++) {
          for (const n of sizes) {
            const cand = m.get(t.substr(at, n));
            if (cand) for (const id of cand) {
              const { k, w } = keys[id];
              if (!got.has(id) && t.startsWith(k, at) && !(w && (wiWord(t[at - 1]) || wiWord(t[at + k.length])))) got.add(id);
            }
          }
        }
      });
      keys.forEach((x, id) => { if (x.re) { x.re.lastIndex = 0; if (x.re.test(text)) got.add(id); } });
      return got;
    };
    const seen = new Map(); // 대화와 편집칸의 글 → 찾은 키워드
    return {
      rows, cased, whole,
      levels: [...new Set(list.map((e) => e.recursion?.delay_until).filter(Boolean))].sort((a, b) => a - b),
      inText: (text) => { if (!seen.has(text)) { if (seen.size > 40) seen.clear(); seen.set(text, scan(text)); } return seen.get(text); },
      inRow: (r) => (r.hits ||= scan(r.text)),
    };
  }
  const bookCache = new WeakMap(); // 항목 목록 → bookIndex

  // talk: 쌤과의 대화 글(오래된 것부터, 마지막이 이번 질문), here: 편집칸과 비교 칸의 글
  function bookFire(entries, talk, here, roll) {
    if (!entries.length) return { n: 0, before: [], after: [], depth: [] };
    const cased = wiSet('case_sensitive', false), whole = wiSet('match_whole_words', true);
    let ix = bookCache.get(entries);
    if (!ix || ix.cased !== cased || ix.whole !== whole) bookCache.set(entries, ix = bookIndex(entries, cased, whole));
    const depth = wiSet('depth', 2), chain = wiSet('recursive', true), max = wiSet('max_recursion_steps', 0);
    const on = new Set(), out = new Set(), called = []; // called: 들어간 항목의 글에서 찾은 키워드
    const mine = ix.inText(here), said = talk.map(ix.inText);
    const levels = ix.levels.slice();
    let level = levels.shift() ?? 0;
    for (let step = 0, go = true; go && !(max && step >= max); step++) {
      const fresh = ix.rows.filter((r) => {
        if (on.has(r) || out.has(r)) return false;
        const { prevent_incoming: alone, delay_until: later } = r.e.recursion || {};
        if (step ? (chain && alone) || later > level : later) return false;
        if (r.force || r.never) return r.force;
        if (r.always) return true;
        const d = typeof r.e.strategy?.scan_depth === 'number' ? r.e.strategy.scan_depth : depth;
        const where = [mine, ...(d > 0 ? said.slice(-d) : []), ...called], hit = (id) => where.some((s) => s.has(id));
        if (!r.first.some(hit)) return false;
        if (!r.second.length) return true;
        return r.logic === 'and_all' ? r.second.every(hit) : r.logic === 'not_all' ? !r.second.every(hit) : r.logic === 'not_any' ? !r.second.some(hit) : r.second.some(hit);
      }).filter((r) => {
        const p = r.e.probability ?? 100, ok = roll && p < 100 ? Math.random() * 100 <= p : p !== 0;
        (ok ? on : out).add(r);
        return ok;
      });
      const calls = fresh.filter((r) => !r.e.recursion?.prevent_outgoing);
      go = chain && calls.length > 0;
      if (!go && levels.length) { level = levels.shift(); go = true; }
      if (go && calls.length) { const all = called[0] || (called[0] = new Set()); calls.forEach((r) => ix.inRow(r).forEach((id) => all.add(id))); }
    }
    // 실리처럼 순서(order)가 큰 것이 뒤로, 같으면 나중 것이 앞으로
    const got = [...on].reverse().sort((a, b) => (a.e.position?.order ?? 0) - (b.e.position?.order ?? 0)), at = (r) => r.e.position?.type;
    return { n: got.length, before: got.filter((r) => at(r) === 'before_character_definition'), depth: got.filter((r) => at(r) === 'at_depth'),
      after: got.filter((r) => at(r) !== 'before_character_definition' && at(r) !== 'at_depth') };
  }
  const bookWrap = (s) => `<선생님_월드인포>\n${s}\n</선생님_월드인포>`;
  const bookText = (list) => (list.length ? bookWrap(list.map((r) => r.text).join('\n\n')) : '');
  // '채팅 깊이' 항목은 쌤과의 대화 사이에. 깊이 0은 이번 질문 뒤
  function bookDepth(msgs, list) {
    const out = [];
    for (let i = 0; i <= msgs.length; i++) {
      list.filter(({ e }) => Math.max(0, msgs.length - (e.position.depth ?? 4)) === i).forEach(({ e, text }) => {
        // 맨 끝이 AI의 말이면 받지 않는 모델이 있어서 system으로
        const role = i === msgs.length && e.position.role === 'assistant' ? 'system' : e.position.role || 'system';
        out.push({ role, content: bookWrap(text) });
      });
      if (i < msgs.length) out.push(msgs[i]);
    }
    return out;
  }

  function openBooks() {
    const names = wiNames(opt.askBooks.length > 0); // 다 지워졌어도 연결은 풀 수 있게
    if (!names) return;
    const live = wiActive(), picked = new Set(opt.askBooks.filter((b) => names.includes(b))); // 없어진 것은 빼기
    const top = D.createElement('div');
    top.className = `${ID}-label`;
    top.style.margin = '0';
    top.innerHTML = `캐릭터 카드에 연결하는 것처럼, 모든 토글에서 쌤이 이 내용을 알고 답해요. 채팅에는 영향이 없어요.<br>항상 들어가는 항목은 매번, 키워드 항목은 질문이나 편집칸에 키워드가 나올 때 들어가요.`;
    const row = (b) => ({ id: b, name: b, sub: live.has(b) ? '지금 채팅에서도 쓰고 있어요' : '', on: true, text: '' });
    refPicker('쌤에게 월드인포 연결', picked, top, () => {
      opt.askBooks = [...picked];
      if (!saveOpt()) warnStore();
      renderRefs();
      refShow();
    }, true).show([...names.filter((b) => picked.has(b)), ...names.filter((b) => !picked.has(b))].map(row));
  }
  renderRefs();
