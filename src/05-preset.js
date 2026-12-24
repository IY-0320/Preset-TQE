  /* ---------- 테마 따라가기 ---------- */
  function applyTheme() {
    try {
      const base = P.getComputedStyle($('close1')).backgroundColor;
      if (base) panel.style.setProperty('--pd-btnbg', base);
    } catch (e) { /* 무시 */ }
    try {
      const ref = D.querySelector('#completion_prompt_manager_list li, .completion_prompt_manager_prompt');
      if (!ref) return;
      const cs = P.getComputedStyle(ref);
      ['--pd-bg', '--pd-bd', '--pd-r'].forEach((n) => panel.style.removeProperty(n)); // 이전 테마 색 지우기
      if (cs.backgroundColor && cs.backgroundColor !== 'rgba(0, 0, 0, 0)') panel.style.setProperty('--pd-bg', cs.backgroundColor);
      if (cs.borderTopColor && parseFloat(cs.borderTopWidth) > 0) panel.style.setProperty('--pd-bd', cs.borderTopColor);
      if (cs.borderRadius) panel.style.setProperty('--pd-r', cs.borderRadius);
    } catch (e) { /* 무시 */ }
  }

  /* ---------- 프리셋 읽기/쓰기 ---------- */
  let prompts = [];
  let unused = new Set();
  let current = null;
  let presetName = '';

  const SCRATCH = { id: '__scratch', name: '자유 비교', content: '' };
  const isScratch = (p) => p === SCRATCH;
  const MARKER_IDS = new Set(['worldInfoBefore', 'personaDescription', 'charDescription', 'charPersonality',
    'scenario', 'worldInfoAfter', 'dialogueExamples', 'chatHistory']);
  const isMarker = (p) => {
    try { const f = th('isPresetPlaceholderPrompt'); if (f) return f(p); } catch (e) { /* 무시 */ }
    return MARKER_IDS.has(p.id) || p.marker === true;
  };

  const loadedName = () => { try { return thCall('getLoadedPresetName') || ''; } catch (e) { return ''; } };
  // 지금 쓰고 있는 프리셋이면 'in_use'(화면에 보이는 상태, 저장 안 한 수정 포함)에서 읽기
  const readPreset = async (name) => thCall('getPreset', name && name === loadedName() ? 'in_use' : name);
  // 순서 목록에만 있고 실제로는 없는 토글은 빈 값으로 올 수 있어서 거르기
  const allPrompts = (pr) => [...(pr.prompts || []), ...(pr.prompts_unused || [])].filter(Boolean);
  const samePrompt = (x, target) => (target.id !== undefined ? x.id === target.id : x.name === target.name);
  function findPrompt(pr, target) {
    const t = allPrompts(pr).find((x) => samePrompt(x, target));
    if (!t) throw new Error('프리셋에서 해당 토글을 찾지 못했어요');
    return t;
  }

  async function writeOne(name, target, fn) {
    const edit = (pr) => {
      ['prompts', 'prompts_unused'].forEach((k) => { if (pr[k]) pr[k] = pr[k].filter(Boolean); });
      fn(findPrompt(pr, target));
      return pr;
    };
    if (th('updatePresetWith')) await thCall('updatePresetWith', name, edit);
    else await thCall('replacePreset', name, edit(await thCall('getPreset', name)));
  }
  // fn은 값을 '설정'만 하는 함수여야 함 (두 번 실행될 수 있음)
  // 지금 쓰고 있는 프리셋이면 파일과 'in_use' 둘 다 반영 → 바로 적용 + 실리의 저장 안 된 다른 수정도 유지
  // name은 시작할 때의 프리셋 이름: 저장하는 동안 다른 프리셋으로 바꿔도 원래 프리셋에만 쓰기
  // 반환: 프리셋 파일에도 썼으면 true (실리에서 새로 만들고 프리셋을 아직 저장하지 않은 토글이면 false)
  async function writePrompt(name, target, fn) {
    if (name === 'in_use') { await writeOne(name, target, fn); return false; }
    const live = name === loadedName();
    const inFile = !live || allPrompts(await thCall('getPreset', name)).some((x) => samePrompt(x, target));
    if (inFile) await writeOne(name, target, fn);
    if (live && name === loadedName()) await writeOne('in_use', target, fn);
    else if (!inFile) throw new Error('저장하는 동안 프리셋이 바뀌었어요');
    return inFile;
  }
  const LIVE_ONLY = '지금 쓰는 설정에만 반영했어요. 실리에서 프리셋을 저장해야 프리셋에도 남아요';

  async function fillPresetNames() {
    let names = [];
    try { names = thCall('getPresetNames'); } catch (e) { console.error('[pdiff] getPresetNames 실패', e); }
    // 'in_use'(지금 쓰는 설정)는 불러온 프리셋과 같은 것이라 목록에서 빼기
    // (예전 버전에서 in_use를 골라 쓰던 초안이 남아 있으면 꺼낼 수 있게 보여주기)
    const oldDraft = Object.keys(meta).some((k) => k.startsWith(`${WS_PFX}in_use::`) && meta[k].d);
    if (!oldDraft && names.some((n) => n !== 'in_use')) names = names.filter((n) => n !== 'in_use');
    const prev = $('sel').value || presetName;
    const loaded = loadedName();
    $('sel').innerHTML = names.map((n) => `<option value="${esc(n)}">${esc(n)}</option>`).join('');
    if (prev && names.includes(prev)) $('sel').value = prev;
    else if (loaded && names.includes(loaded)) $('sel').value = loaded;
  }

  async function loadPresetPrompts() {
    presetName = $('sel').value;
    if (!presetName) { prompts = []; unused = new Set(); renderList(); return false; }
    try {
      const p = await readPreset(presetName);
      unused = new Set((p.prompts_unused || []).filter(Boolean));
      prompts = allPrompts(p);
    } catch (e) {
      console.error('[pdiff] getPreset 실패', e);
      prompts = [];
      unused = new Set();
      $('list').textContent = '프리셋을 불러오지 못했어요 (콘솔 확인)';
      return false;
    }
    renderList();
    return true;
  }

  // 패널 열 때 / 새로고침 버튼: 항상 최신 내용으로 다시 불러오기
  async function refreshAll(showToast) {
    const oldName = presetName;
    await fillPresetNames();
    let inDetail = panel.dataset.view === 'detail' && current && !isScratch(current);
    if (inDetail && $('sel').value !== oldName) {
      // 열어 둔 토글의 프리셋이 없어짐: 다른 프리셋의 같은 토글에 이어지지 않게 목록으로
      const text = isDirty() ? $('orig').value : null;
      backToList(); // 쓰던 내용은 원래 프리셋 이름으로 보관됨
      inDetail = false;
      presetGone(oldName, text);
    }
    const st = $('list').scrollTop;
    if (!inDetail) $('list').textContent = '불러오는 중…';
    const dirty = inDetail && isDirty(), oldBase = inDetail ? norm(current.content) : '';
    if (!(await loadPresetPrompts())) return;
    $('list').scrollTop = st;
    if (inDetail) {
      const fresh = prompts.find((x) => samePrompt(x, current));
      if (!fresh) { toast('warning', '이 토글을 프리셋에서 찾지 못했어요 (삭제되었을 수 있어요)'); return; }
      current = fresh;
      const text = norm(fresh.content);
      if (text !== oldBase && text !== $('orig').value) {
        if (dirty) {
          histPush();
          histInsert(text);
          toast('warning', '이 토글이 다른 곳에서 바뀌었어요. 편집칸 내용은 그대로 두었어요 (저장하면 덮어써요). ↶ 를 누르면 바뀐 내용을 볼 수 있어요');
        } else {
          histPush();
          $('orig').value = text;
          hist.push(text); // 되돌렸던 내용(↷)을 지우지 않게 뒤에 붙이기
          hpos = hist.length - 1;
          refreshButtons();
          updateDiff(true);
          toast('info', '다른 곳에서 바뀐 최신 내용으로 불러왔어요');
        }
        wsSchedule();
      }
      updateCounts();
    }
    if (showToast) toast('success', '새로 불러왔어요');
  }

  // text: 저장하지 않고 쓰던 내용 (없으면 null)
  function presetGone(name, text) {
    const msg = `'${name}' 프리셋을 찾을 수 없어서 목록으로 돌아왔어요 (지워졌거나 이름이 바뀌었을 수 있어요)`;
    if (text === null) { toast('warning', msg); return; }
    openModal('프리셋을 찾을 수 없어요', `<div>${esc(msg)}</div>
      <div class="${ID}-label" style="margin-top:6px">저장하지 않은 내용이 있어요. 복사해 두면 다른 토글에 붙여넣을 수 있어요.</div>`, [
      { label: '닫기', onClick: closeModal },
      { label: '쓰던 내용 복사', onClick: async () => {
        const ok = await copyText(text);
        toast(ok ? 'success' : 'error', ok ? '복사했어요' : '복사하지 못했어요');
        if (ok) closeModal();
      } },
    ]);
  }

  function renderFilters() {
    panel.querySelectorAll('[data-filter]').forEach((b) => b.classList.toggle('on', b.dataset.filter === opt.filter));
  }

  // 띄어쓰기·줄바꿈 차이를 무시하고 찾는 정규식 ("a  b" 는 "a b", "a\n  b" 와도 맞음)
  // 코드 기호( : ; { } , ( ) [ ] > + ~ = ! ) 앞뒤는 띄어쓰기가 없어도 맞음 ("color:red" 로 "color: red" 찾기)
  const reEsc = (t) => t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const PUNCT = /[:;{},()[\]>+~=!]/;
  function findRe(q, caseSens, global = false) {
    const tokens = String(q || '').trim().match(/\s+|[:;{},()[\]>+~=!]|[^\s:;{},()[\]>+~=!]+/g) || [];
    let src = '', prev = null, gap = false;
    for (const t of tokens) {
      if (/^\s+$/.test(t)) { gap = true; continue; }
      if (prev !== null) src += PUNCT.test(prev) || PUNCT.test(t) ? '\\s*' : gap ? '\\s+' : '';
      src += reEsc(t);
      prev = t;
      gap = false;
    }
    if (!src) return null;
    return new RegExp(src, (global ? 'g' : '') + (caseSens ? '' : 'i'));
  }

  function renderList() {
    renderFilters();
    const list = $('list');
    list.innerHTML = '';
    const q = ($('search').value || '').trim().toLowerCase();
    const qRe = findRe(q, false);

    if (opt.filter === 'all' && !q) {
      const el = D.createElement('div');
      el.className = `${ID}-item scr`;
      el.innerHTML = `<span class="${ID}-name">📝 자유 비교<span class="${ID}-draft"> · 프리셋 없이 글/코드 붙여넣어 비교${hasDraft(SCRATCH) ? ' · 작업 중' : ''}</span></span>`;
      el.onclick = () => openDetail(SCRATCH);
      list.appendChild(el);
    }

    let shown = 0;
    prompts.forEach((p, idx) => {
      if (qRe && !qRe.test(`${p.name || ''}\n${p.content || ''}`)) return;
      const marker = isMarker(p), un = unused.has(p), draft = !marker && hasDraft(p);
      if (opt.filter === 'on' && !(p.enabled && !un)) return;
      if (opt.filter === 'draft' && !draft) return;
      shown++;
      const el = D.createElement('div');
      el.className = `${ID}-item` + (p.enabled ? ' en' : '') + (marker ? ' marker' : '');
      const badge = marker ? `<span class="${ID}-badge">자리 표시</span>` : un ? `<span class="${ID}-badge">미사용</span>` : '';
      const sw = un ? '' : `<i class="${ID}-sw fa-solid ${p.enabled ? 'fa-toggle-on' : 'fa-toggle-off'}"></i>`;
      el.innerHTML = `<span class="${ID}-name">${esc(p.name || p.id || `(이름 없음 ${idx})`)}${draft ? `<span class="${ID}-draft"> · 수정 중</span>` : ''}</span>${badge}${sw}`;
      el.onclick = () => {
        if (marker) { toast('info', '채팅 기록·월드인포 같은 자리 표시 토글이라 내용이 없어요'); return; }
        openDetail(p);
      };
      el.querySelector(`.${ID}-sw`)?.addEventListener('click', (e) => { e.stopPropagation(); toggleEnabled(p, el); });
      list.appendChild(el);
    });
    if (!shown) {
      const msg = D.createElement('div');
      msg.style.cssText = 'opacity:.7;padding:6px 2px';
      msg.textContent = !th('getPresetNames') ? '프리셋을 읽으려면 Tavern Helper(酒馆助手) 확장이 필요해요. 설치하고 켠 뒤에 다시 열어 주세요. 자유 비교는 그대로 쓸 수 있어요'
        : !prompts.length ? '토글이 없어요' : q ? '검색 결과가 없어요' : '해당하는 토글이 없어요';
      list.appendChild(msg);
    }
  }
