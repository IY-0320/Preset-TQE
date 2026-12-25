  /* ---------- 토글 설정 (이름·역할·자리·지우기) ---------- */
  // 실리에 원래 있는 토글: 실리도 지우거나 빼지 못하게 함 (끄기와 옮기기는 됨)
  const isBuiltin = (p) => isMarker(p) || ['main', 'nsfw', 'jailbreak', 'enhanceDefinitions'].includes(p.id);

  // 고친 뒤 목록과, 열어 둔 토글의 이름을 새로
  async function reloadAfterEdit(name) {
    if (presetName !== name) return;
    const st = $('list').scrollTop;
    await loadPresetPrompts();
    $('list').scrollTop = st;
    const now = current && !isScratch(current) && prompts.find((x) => samePrompt(x, current));
    if (now) { current.name = now.name; current.role = now.role; current.enabled = now.enabled; renderTitle(); }
  }

  function openToggleSet(p) {
    const name = presetName, raw = rawPreset(name === loadedName() ? 'in_use' : name);
    if (!raw) { toast('warning', OLD_ST); return; }
    const o = raw.prompts.find((x) => x && x.identifier === p.id);
    if (!o) { toast('warning', '이 토글을 프리셋에서 찾지 못했어요. 새로고침해 주세요'); return; }
    if (raw.prompts.filter((x) => x && x.identifier === p.id).length > 1) { toast('warning', '같은 id를 쓰는 토글이 둘 이상이라 구분할 수 없어요. 실리에서 고쳐 주세요'); return; }
    const marker = isMarker(p), un = [...unused].some((x) => samePrompt(x, p)), fixed = isBuiltin(p);
    const others = prompts.filter((x) => !unused.has(x) && !samePrompt(x, p));
    const at = atField(others, `<option value="">${un ? '넣지 않음 (미사용)' : '지금 자리 그대로'}</option>`, un || fixed ? '' : '<option value="out">목록에서 빼기 (미사용)</option>');
    const html = marker ? `<div>${promptLabel(p)}</div><div class="${ID}-label">자리 표시 토글이라 자리만 바꿀 수 있어요.</div>${at}` : NAME_FIELD + ROLE_FIELD + at + POS_FIELD;
    const body = openMake('토글 설정', html, async (b) => {
      const w = keyIn(b), ch = {};
      if (!marker) {
        const label = w('name').value.trim();
        if (!label) { toast('warning', '이름을 적어 주세요'); w('name').focus(); return false; }
        if (label !== (o.name || '').trim()) ch.name = label;
        // 역할이 없는 토글은 채팅 사이에 넣으면 실리가 빼고 보내서, 보이는 역할을 적어 주기
        if (w('role').value !== was.role || (!o.role && w('pos').value === '1')) ch.role = w('role').value;
        if (w('pos').value !== was.pos) ch.injection_position = Number(w('pos').value);
        if (w('pos').value === '1' && (was.pos !== '1' || depthOf(w) !== Number(was.depth))) ch.injection_depth = depthOf(w);
      }
      const to = w('at').value;
      if (!to && !Object.keys(ch).length) return true;
      const after = others.slice(0, Number(to) || 0).map((x) => x.id);
      const inFile = await writeBoth(name, p.id, (r) => {
        const order = to ? needOrder(r) : null;
        Object.assign(r.prompts.find((x) => x && x.identifier === p.id), ch);
        if (!order) return;
        // 파일과 지금 쓰는 설정 중 한쪽 목록에만 있어도, 켜짐은 화면에 보이던 대로
        let entry = null;
        for (let i = order.length; i--;) if (order[i].identifier === p.id) [entry] = order.splice(i, 1);
        if (!entry) entry = { identifier: p.id, enabled: !un && !!p.enabled };
        if (un) entry.enabled = false;
        if (to !== 'out') putAfter(order, entry, after);
      });
      toast(inFile ? 'success' : 'info', !inFile ? LIVE_ONLY : un && to ? '목록에 꺼진 상태로 넣었어요. 스위치로 켜 주세요' : '저장했어요');
      await reloadAfterEdit(name);
      return true;
    }, { label: '저장', fail: '저장하지 못했어요', focus: false, more: fixed ? [] : [{ label: '지우기', onClick: () => openToggleDelete(name, p) }] });
    if (marker) return;
    const v = keyIn(body);
    v('name').value = o.name || '';
    v('role').value = ['user', 'assistant'].includes(o.role) ? o.role : 'system';
    v('pos').value = o.injection_position === 1 ? '1' : '0';
    v('depth').value = o.injection_depth ?? 4;
    const was = { role: v('role').value, pos: v('pos').value, depth: v('depth').value };
    wirePos(v);
  }

  async function openToggleDelete(name, p) {
    const key = wsKeyOf(p), here = () => panel.dataset.view === 'detail' && current && !isScratch(current) && wsKeyOf(current) === key;
    const draft = here() ? $('orig').value : hasDraft(p) ? await refDraft(key) : null;
    if (presetName !== name) return;
    const text = draft ?? norm(p.content);
    openMake('이 토글을 지울까요?', `<div>'${promptLabel(p)}' 토글을 프리셋에서 지워요. 저장 이력과 ${esc(askName())}과의 대화도 함께 지워지고, 되돌릴 수 없어요.</div>
      <div class="${ID}-box" style="max-height:35vh;overflow-y:auto">${esc(text) || '(빈 내용)'}</div>`, async () => {
      const inFile = await writeBoth(name, p.id, (r) => {
        r.prompts = r.prompts.filter((x) => !x || x.identifier !== p.id);
        (r.prompt_order || []).forEach((x) => { if (Array.isArray(x.order)) x.order = x.order.filter((y) => y.identifier !== p.id); });
      });
      if (askJob?.key === key) { askJob.gone = true; askStop(); askJob = null; } // 받고 있던 답이 지운 대화를 다시 만들지 않게
      if (here()) backToList();
      if (ask.key === key) ask.msgs = [];
      [LSK, VK, ASK_PFX, REF_PFX].forEach((k) => bigDel(k + key));
      toast(inFile ? 'success' : 'info', inFile ? '토글을 지웠어요' : LIVE_ONLY);
      await reloadAfterEdit(name);
      return true;
    }, { label: '지우기', fail: '지우지 못했어요', focus: false, more: [{ label: '내용 복사', onClick: async () => {
      const ok = await copyText(text);
      toast(ok ? 'success' : 'error', ok ? '복사했어요' : '복사하지 못했어요');
    } }] });
  }

  /* ---------- 순서 바꾸기 ---------- */
  let ord = null; // 순서 바꾸는 중: {name, ids, was}
  let dragStop = null; // 끄는 중이면 끌기를 끝내는 함수
  let calm = 0; // 이때까지는 위쪽 버튼을 무시. [저장]을 두 번 누르면 그 자리에 나타난 ✕가 눌림
  function orderEnd() {
    ord = null;
    dragStop?.();
    calm = Date.now() + 400;
    panel.classList.remove('ordering');
  }
  function orderStart() {
    const ids = [...new Set(prompts.filter((p) => !unused.has(p)).map((p) => p.id))];
    if (ids.length < 2) { toast('info', '순서를 바꿀 토글이 없어요'); return; }
    if (!rawPreset(presetName)) { toast('warning', OLD_ST); return; }
    ord = { name: presetName, ids, was: ids.join('\n') };
    panel.classList.add('ordering');
    renderList();
    $('list').scrollTop = 0;
  }
  function orderCancel() {
    const quit = () => { closeModal(); orderEnd(); renderList(); };
    if (ord.busy) return;
    dragStop?.();
    if (ord.ids.join('\n') === ord.was) { quit(); return; }
    openModal('바꾼 순서를 버릴까요?', '<div>아직 저장하지 않았어요.</div>', [{ label: '계속 바꾸기', main: true, onClick: closeModal }, { label: '버리기', onClick: quit }]);
  }
  async function orderSave() {
    const job = ord;
    if (!job || job.busy) return;
    dragStop?.();
    if (job.ids.join('\n') === job.was) { orderCancel(); return; }
    job.busy = true;
    $('ordok').disabled = true;
    try {
      const rank = new Map(job.ids.map((id, i) => [id, i]));
      // 목록에 없던 토글(그 사이 실리에서 만든 것 등)은 제자리에 두고, 나머지만 새 순서로 채우기
      const inFile = await writeBoth(job.name, null, (raw) => {
        const order = needOrder(raw), seen = new Set();
        // 같은 토글이 두 번 적힌 프리셋은 하나만 남기기
        for (let i = 0; i < order.length; i++) if (rank.has(order[i].identifier) && (seen.has(order[i].identifier) || !seen.add(order[i].identifier))) order.splice(i--, 1);
        const known = order.filter((x) => rank.has(x.identifier)).sort((a, b) => rank.get(a.identifier) - rank.get(b.identifier));
        order.forEach((x, i) => { if (rank.has(x.identifier)) order[i] = known.shift(); });
      });
      toast(inFile ? 'success' : 'info', inFile ? '순서를 저장했어요' : LIVE_ONLY);
      if (ord === job) { orderEnd(); await reloadAfterEdit(job.name); }
    } catch (e) {
      console.error('[pdiff] 순서 저장 실패', e);
      toast('error', `저장하지 못했어요. ${e.message}`);
    }
    job.busy = false;
    $('ordok').disabled = false;
  }

  // 순서 바꾸는 중이면 손잡이가 있는 목록을 그리고 true
  function renderOrder() {
    if (ord && ord.name !== presetName) orderEnd(); // 프리셋이 없어짐
    if (!ord) return false;
    dragStop?.(); // 줄을 새로 그리면 끌기가 끝났다는 신호가 오지 않음
    const used = prompts.filter((p) => !unused.has(p)), by = new Map(used.map((p) => [p.id, p]));
    ord.ids = [...new Set([...ord.ids.filter((id) => by.has(id)), ...by.keys()])];
    const list = $('list');
    list.innerHTML = '';
    ord.ids.forEach((id) => {
      const p = by.get(id), el = D.createElement('div');
      el.className = `${ID}-item` + (p.enabled ? '' : ' off');
      el.dataset.id = id;
      el.innerHTML = `<span class="${ID}-name">${promptLabel(p)}</span>${isMarker(p) ? `<span class="${ID}-badge">자리 표시</span>` : p.enabled ? '' : `<span class="${ID}-badge">꺼짐</span>`}`
        + `<i class="${ID}-grip fa-solid fa-grip-lines" role="button" tabindex="0" title="끌어서 옮기기 (키보드는 ↑ ↓)"></i>`;
      list.appendChild(el);
    });
    return true;
  }
  const orderRead = () => {
    const ids = [...$('list').children].map((el) => el.dataset.id).filter(Boolean);
    if (ord && ids.length) ord.ids = ids; // '불러오는 중…'일 때는 그대로
  };
  // 끄는 줄은 그대로 두고 옆줄을 옮김 (끄는 줄을 옮기면 브라우저가 끌기를 끊음)
  function orderDrag(row, e) {
    const list = $('list'), grip = e.target, id = e.pointerId;
    const y0 = e.clientY;
    let y = y0, raf = 0;
    const mid = (el) => { const r = el.getBoundingClientRect(); return r.top + r.height / 2; };
    const place = () => {
      let n, moved = false;
      while ((n = row.previousElementSibling) && y < mid(n)) { row.after(n); moved = true; }
      while ((n = row.nextElementSibling) && y > mid(n)) { row.before(n); moved = true; }
      if (moved) orderRead(); // 바로 기억. 끄는 중에 목록을 새로 그려도 옮긴 자리가 남게
    };
    const tick = () => { // 끝에 가까우면 목록을 밀기. 끝에 있는 손잡이를 누르기만 했을 때는 가만히
      const r = list.getBoundingClientRect(), d = y < y0 - 8 && y < r.top + 40 ? y - r.top - 40 : y > y0 + 8 && y > r.bottom - 40 ? y - r.bottom + 40 : 0;
      if (d) { list.scrollTop += Math.max(-14, Math.min(14, d / 3)); place(); }
      raf = P.requestAnimationFrame(tick);
    };
    const move = (ev) => { if (ev.pointerId === id) { y = ev.clientY; place(); } };
    const end = (ev) => {
      if (ev && ev.pointerId !== id) return;
      dragStop = null;
      P.cancelAnimationFrame(raf);
      row.classList.remove('drag');
      grip.removeEventListener('pointermove', move);
      ['pointerup', 'pointercancel', 'lostpointercapture'].forEach((n) => grip.removeEventListener(n, end));
    };
    e.preventDefault();
    dragStop = () => end();
    grip.setPointerCapture(id);
    row.classList.add('drag');
    grip.addEventListener('pointermove', move);
    ['pointerup', 'pointercancel', 'lostpointercapture'].forEach((n) => grip.addEventListener(n, end));
    raf = P.requestAnimationFrame(tick);
  }
  $('listview').addEventListener('click', (e) => { if (Date.now() < calm && !$('list').contains(e.target)) { e.preventDefault(); e.stopPropagation(); } }, true);
  $('list').addEventListener('pointerdown', (e) => {
    if (!ord || ord.busy || e.button || !e.target.classList.contains(`${ID}-grip`) || dragStop) return;
    orderDrag(e.target.parentElement, e);
  });
  $('list').addEventListener('keydown', (e) => {
    const up = e.key === 'ArrowUp';
    if (!ord || ord.busy || !(up || e.key === 'ArrowDown') || !e.target.classList.contains(`${ID}-grip`)) return;
    e.preventDefault();
    const row = e.target.parentElement, n = up ? row.previousElementSibling : row.nextElementSibling;
    if (!n) return;
    if (up) row.after(n); else row.before(n);
    row.scrollIntoView({ block: 'nearest' });
    orderRead();
  });
