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
  const NO_REFS = { key: '', seq: 0, t: [], w: [], miss: 0 };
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

  async function refLoad(target) {
    const key = wsKeyOf(target), seq = ++refSeq;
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
    return { key, seq, fail, t, w, miss: picks.t.length - t.length + picks.w.length - w.length };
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

  // 고르는 팝업. rows: [{id, name, sub, badge, on: 켜짐, text}], picked: 고른 id 모음 (확인을 눌러야 저장)
  function refPicker(title, picked, top, onOk) {
    const body = D.createElement('div');
    body.className = `${ID}-mlist`;
    if (top) body.appendChild(top);
    body.insertAdjacentHTML('beforeend', `<input class="text_pole ${ID}-psearch" type="search" placeholder="이름/내용 검색">
      <div class="${ID}-row"><button class="${ID}-btn menu_button sm" data-pall="1"></button><button class="${ID}-btn menu_button sm" data-pall=""></button><span class="${ID}-label" style="margin:0;flex:1 0 100%"></span></div>
      <div class="${ID}-plist"></div>`);
    const q = body.querySelector(`.${ID}-psearch`), list = body.querySelector(`.${ID}-plist`), cnt = body.querySelector(`.${ID}-row .${ID}-label`);
    const [addAll, delAll] = body.querySelectorAll('[data-pall]');
    const tok = new Map(); // id → 토큰 수 (읽은 것만)
    let rows = [], shown = [];
    const count = () => {
      let n = 0;
      picked.forEach((id) => { n += tok.get(id) || 0; });
      cnt.textContent = picked.size ? `${picked.size}개 고름 · 약 ${n.toLocaleString()}토큰` : '고른 것이 없어요';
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
  async function openRefWorld() {
    if (!th('getWorldbook') || !th('getWorldbookNames')) { toast('warning', '월드인포를 읽으려면 Tavern Helper 확장이 필요해요. 켜져 있으면 최신으로 업데이트해 주세요'); return; }
    const key = await refReady();
    if (!key) return;
    const names = [...thCall('getWorldbookNames')], live = wiActive();
    if (!names.length) { toast('info', '월드인포가 없어요'); return; }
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
      const got = await thCall('getWorldbook', b);
      // 서버가 답하지 못해도 Tavern Helper는 빈 목록을 줌. 실리에서 읽지 못한 것이면(null) 고른 것을 지우지 않게 오류로
      if (!got.length && (await stCtx()?.loadWorldInfo?.(b)) === null) throw new Error('월드인포를 받지 못함');
      const rows = got.map((e) => ({ id: idOf(b, e.uid), name: wiName(e), sub: wiWhen(e), on: e.enabled, badge: e.enabled ? '' : '꺼짐', text: norm(e.content) }));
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
  renderRefs();
