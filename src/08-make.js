  /* ---------- 새 토글 / 새 프리셋 ---------- */
  // http로 접속한 휴대폰에서는 randomUUID가 없어서 직접 만들기
  const newId = () => 'xxxxxxxx-xxxx-4xxx-8xxx-xxxxxxxxxxxx'.replace(/x/g, () => (P.crypto.getRandomValues(new Uint8Array(1))[0] & 15).toString(16));

  // 만들기 창. make(body, alive)가 false를 돌려주면 창을 그대로 둠. alive(): 만드는 동안 창을 닫지 않았는지
  // more: 왼쪽에 더 넣을 버튼
  function openMake(title, html, make, { label = '만들기', fail = '만들지 못했어요', focus = true, more = [] } = {}) {
    const body = D.createElement('div');
    body.className = `${ID}-mlist ${ID}-make`;
    body.innerHTML = html;
    let busy = false;
    const alive = () => modalOpen() && body.isConnected;
    const go = async () => {
      if (busy) return;
      busy = true;
      btn.disabled = true;
      try { if (await make(body, alive) !== false && alive()) closeModal(); } catch (e) {
        console.error(`[pdiff] ${title}`, e);
        toast('error', `${fail}. ${e.message}`);
      }
      busy = false;
      btn.disabled = false;
    };
    openModal(title, body, [...more, { label: '취소', main: !focus, onClick: closeModal }, { label, main: focus, onClick: go }]);
    const btn = $('mfoot').lastElementChild;
    const name = body.querySelector('[data-k="name"]');
    if (name) name.onkeydown = (e) => { if (e.key === 'Enter' && !e.isComposing) { e.preventDefault(); go(); } };
    if (focus) name.focus({ preventScroll: true });
    return body;
  }
  const OLD_ST = '실리의 프리셋을 직접 고칠 수 없는 버전이에요. 실리를 업데이트해 주세요';
  const field = (label, inner) => `<label><span class="${ID}-label">${label}</span>${inner}</label>`;

  // 원본에서 순서 목록 꺼내기
  function needOrder(raw) {
    const order = rawOrder(raw);
    if (!order) throw new Error('토글 순서가 없는 예전 프리셋이에요. 실리에서 고르고 저장한 뒤 다시 해 주세요');
    return order;
  }
  // after: 이 토글 앞에 있을 id들. 뒤에서부터 찾아서 처음 있는 것 바로 아래에 (파일과 지금 쓰는 설정의 목록이 다를 수 있음)
  function putAfter(order, entry, after) {
    const at = [...after].reverse().map((id) => order.findIndex((x) => x.identifier === id)).find((i) => i >= 0) ?? -1;
    order.splice(at + 1, 0, entry);
  }
  // 파일과, 지금 쓰는 프리셋이면 'in_use'에도 같은 변경을 쓰기. id가 있으면 그 토글이 있는 쪽에만
  // 반환: 프리셋 파일에도 썼으면 true
  const writeBoth = (name, id, change) => inLine(async () => {
    const has = (n) => !!rawPreset(n) && (id === null || rawPreset(n).prompts.some((x) => x && x.identifier === id));
    const live = () => name === 'in_use' || name === loadedName();
    const was = live(), inFile = name !== 'in_use' && has(name);
    if (!inFile && !(was && has('in_use'))) throw new Error('프리셋에서 해당 토글을 찾지 못했어요');
    if (inFile) await editRaw(name, change);
    if (live() && has('in_use')) {
      try { await editRaw('in_use', change); } catch (e) { if (was) throw e; console.warn('[pdiff] 지금 쓰는 설정에는 쓰지 못함', e); }
    }
    return inFile;
  });
  const addPrompt = (name, prompt, after) => writeBoth(name, null, (raw) => {
    if (raw.prompts.some((x) => x && x.identifier === prompt.identifier)) return;
    putAfter(needOrder(raw), { identifier: prompt.identifier, enabled: prompt.enabled }, after);
    raw.prompts.push({ ...prompt, injection_trigger: [] });
  });

  // 새 토글과 토글 설정에서 같이 쓰는 칸
  const promptLabel = (p) => esc(p.name || p.id || '(이름 없음)');
  const NAME_FIELD = field('이름', '<input class="text_pole" data-k="name" maxlength="200" placeholder="예: 문체 지침">');
  const ROLE_FIELD = field('역할', '<select class="text_pole" data-k="role"><option value="system">시스템</option><option value="user">사용자</option><option value="assistant">AI</option></select>');
  const atField = (list, first = '', end = '') => field('목록에서 넣을 자리', `<select class="text_pole" data-k="at">${first}<option value="0">맨 위</option>${list.map((p, i) => `<option value="${i + 1}">${promptLabel(p)} 아래</option>`).join('')}${end}</select>`);
  const POS_FIELD = field('보내는 방식', '<select class="text_pole" data-k="pos"><option value="0">목록 순서대로</option><option value="1">채팅 사이에 넣기 (깊이 지정)</option></select>')
    + `<div data-k="deep" hidden>${field('깊이 · 0이면 마지막 메시지 바로 뒤예요', '<input class="text_pole" data-k="depth" type="number" min="0" step="1" value="4">')}</div>`;
  const keyIn = (b) => (k) => b.querySelector(`[data-k="${k}"]`);
  const depthOf = (v) => Math.max(0, Math.floor(Number(v('depth').value) || 0));
  function wirePos(v) {
    const show = () => { v('deep').hidden = v('pos').value !== '1'; };
    v('pos').onchange = show;
    show();
  }

  async function openNewToggle() {
    const name = presetName;
    if (!name || !prompts.length) { toast('warning', '토글을 넣을 프리셋을 먼저 골라 주세요'); return; }
    if (!rawPreset(name)) { toast('warning', OLD_ST); return; }
    const id = newId(); // 실패해서 다시 눌러도 같은 토글
    const used = prompts.filter((p) => !unused.has(p));
    const chat = used.findIndex((p) => p.id === 'chatHistory');
    const body = openMake('새 토글', NAME_FIELD + ROLE_FIELD + atField(used) + POS_FIELD
      + `<label class="${ID}-chk"><input type="checkbox" data-k="on" checked> 켠 상태로 만들기</label>`, async (b, alive) => {
      const v = keyIn(b);
      const label = v('name').value.trim();
      if (!label) { toast('warning', '이름을 적어 주세요'); v('name').focus(); return false; }
      const deep = v('pos').value === '1';
      const prompt = {
        identifier: id, name: label, system_prompt: false, marker: false, enabled: v('on').checked, role: v('role').value, content: '',
        injection_position: deep ? 1 : 0, injection_depth: deep ? depthOf(v) : 4, injection_order: 100, forbid_overrides: false,
      };
      const inFile = await addPrompt(name, prompt, used.slice(0, Number(v('at').value)).map((p) => p.id));
      toast(inFile ? 'success' : 'info', inFile ? `'${label}' 토글을 만들었어요` : LIVE_ONLY);
      if (presetName !== name || panel.dataset.view !== 'list') return true;
      if (!(await loadPresetPrompts()) || !alive()) return true;
      const made = prompts.find((p) => p.id === id);
      if (made) { closeModal(); openDetail(made); }
      return true;
    });
    // 채팅 기록 바로 위. 없으면 맨 아래
    keyIn(body)('at').value = String(chat < 0 ? used.length : chat);
    wirePos(keyIn(body));
  }

  // 새 프리셋의 내용: 프롬프트는 실리에 들어 있는 처음 상태의 Default (사용자가 자기 Default를 고쳤거나 지웠어도 원본이 옴),
  // 월드인포 형식, 새 채팅 문구 같은 글도 Default, 나머지 설정은 지금 쓰는 값. 연결(모델, 주소, 키)은 넣지 않음
  // 빠진 값이 있으면 실리가 바로 전에 쓰던 프리셋의 값을 그대로 이어 씀
  const TEXT_KEYS = ['send_if_empty', 'impersonation_prompt', 'new_chat_prompt', 'new_group_chat_prompt', 'new_example_chat_prompt', 'continue_nudge_prompt', 'group_nudge_prompt',
    'wi_format', 'scenario_format', 'personality_format', 'assistant_prefill', 'assistant_impersonation', 'bias_preset_selected'];
  const SET_KEYS = { temperature: 'temp_openai', frequency_penalty: 'freq_pen_openai', presence_penalty: 'pres_pen_openai', top_p: 'top_p_openai', top_k: 'top_k_openai', top_a: 'top_a_openai', min_p: 'min_p_openai', repetition_penalty: 'repetition_penalty_openai' };
  ['max_context_unlocked', 'openai_max_context', 'openai_max_tokens', 'n', 'stream_openai', 'seed', 'squash_system_messages', 'reasoning_effort', 'verbosity', 'show_thoughts', 'request_images', 'function_calling',
    'enable_web_search', 'image_inlining', 'media_inlining', 'inline_image_quality', 'video_inlining', 'names_behavior', 'wrap_in_quotes',
    'use_sysprompt', 'continue_prefill', 'continue_postfix', 'tool_reasoning_mode', 'tool_call_recurse_limit', 'request_image_aspect_ratio', 'request_image_resolution'].forEach((k) => { SET_KEYS[k] = k; });
  async function freshPreset() {
    const { preset } = await stPost('/api/presets/restore', { apiId: 'openai', name: 'Default' });
    if (!preset?.prompts?.length || !rawOrder(preset)) throw new Error('실리에서 Default 프리셋을 불러오지 못했어요');
    const now = rawPreset('in_use'), out = {};
    Object.entries(SET_KEYS).forEach(([k, from]) => { if (now[from] != null && now[from] !== 'undefined') out[k] = now[from]; }); // 'undefined'는 Tavern Helper가 빈 설정에 적는 값
    TEXT_KEYS.forEach((k) => { if (preset[k] !== undefined) out[k] = preset[k]; else if (k.startsWith('assistant_')) out[k] = ''; });
    return { ...out, prompts: preset.prompts, prompt_order: [{ character_id: 100001, order: rawOrder(preset) }], extensions: {} };
  }

  // 대소문자만 다른 이름은 윈도우에서 같은 파일이라 덮어쓰게 됨
  const nameTaken = (names, name) => names.some((n) => n.normalize('NFC').toLowerCase() === name.normalize('NFC').toLowerCase());
  // 파일 이름으로 쓸 수 있는지. 안 되면 이유
  const SAME_NAME = '같은 이름의 프리셋이 있어요';
  function presetNameBad(name) {
    if (!name) return '이름을 적어 주세요';
    if (/[\\/:*?"<>|\u0000-\u001f\u0080-\u009f]/.test(name)) return '이름에 \\ / : * ? " < > | 는 쓸 수 없어요';
    if (/^\.|\.$/.test(name) || /^(con|prn|aux|nul|com\d|lpt\d)(\..*)?$/i.test(name) || name.toLowerCase() === 'in_use') return '이 이름은 쓸 수 없어요. 다른 이름을 적어 주세요';
    if (new TextEncoder().encode(name).length > 200) return '이름이 너무 길어요';
    return nameTaken(thCall('getPresetNames'), name) ? SAME_NAME : '';
  }

  // 만든 프리셋을 실리의 목록에 넣기 (실리의 프리셋 선택 칸은 바꾸지 않음)
  function listPreset(name, preset) {
    const pm = stCtx().getPresetManager('openai'), { presets, preset_names: list } = pm.getPresetList();
    list[name] = presets.push(preset) - 1;
    const o = D.createElement('option');
    o.value = list[name];
    o.textContent = name;
    pm.select.append(o);
    // 같은 이름으로 지웠던 프리셋의 초안, 이력, 대화가 새 프리셋에 이어지지 않게
    preset.prompts.forEach((p) => [LSK, VK, ASK_PFX, REF_PFX].forEach((k) => bigDel(`${k}${name}::${p.identifier}`)));
  }

  // 실리에서 고르기. 실리가 값을 다 바꾼 뒤에 끝남 (그 전에 읽으면 이전 프리셋 내용이 나옴)
  async function switchPreset(name) {
    const { eventSource: ev, eventTypes: types } = stCtx();
    const type = types?.OAI_PRESET_CHANGED_AFTER;
    let done;
    const wait = new Promise((r) => { done = r; });
    if (type) ev.once(type, done);
    const ok = thCall('loadPreset', name);
    if (ok) await Promise.race([wait, new Promise((r) => { setTimeout(r, type ? 3000 : 500); })]);
    if (type) ev.removeListener(type, done);
    return ok;
  }

  function openNewPreset() {
    if (!th('getPresetNames')) { toast('warning', '새 프리셋을 만들려면 Tavern Helper 확장이 필요해요'); return; }
    if (!rawPreset('in_use')) { toast('warning', OLD_ST); return; }
    openMake('새 프리셋', field('이름', '<input class="text_pole" data-k="name" maxlength="100" placeholder="예: 내 프리셋">')
      + `<div class="${ID}-label">실리에 처음부터 들어 있는 Default 프롬프트로 시작해요. 온도, 답변 길이 같은 설정은 지금 쓰는 값을 그대로 가져와요.</div>`
      + `<label class="${ID}-chk"><input type="checkbox" data-k="use"> 실리에서도 이 프리셋으로 바꾸기</label>`
      + `<div class="${ID}-label">바꾸면 지금 쓰는 프리셋에서 아직 저장하지 않은 변경은 사라져요.</div>`, async (b, alive) => {
      const el = b.querySelector('[data-k="name"]'), name = el.value.trim().replace(/\s+/g, ' '), use = b.querySelector('[data-k="use"]').checked;
      const bad = presetNameBad(name);
      if (bad) { toast('warning', bad); el.focus(); return false; }
      // 이 화면을 연 뒤에 다른 기기에서 만든 프리셋을 덮어쓰지 않게 서버의 목록도 확인
      const [preset, { openai_setting_names: taken = [] }] = await Promise.all([freshPreset(), stPost('/api/settings/get', {})]);
      if (nameTaken(taken, name)) throw new Error(`다른 곳에서 만든 ${SAME_NAME}. 새로고침하면 보여요`);
      const made = await inLine(async () => {
        if (!alive()) return false; // 기다리는 동안 취소함
        if (nameTaken(thCall('getPresetNames'), name)) throw new Error(SAME_NAME); // 취소했던 만들기가 늦게 끝난 경우
        await savePresetFile(name, preset);
        listPreset(name, preset);
        return true;
      });
      if (!made) return true;
      const stay = alive(), used = use && stay && await switchPreset(name);
      toast(use && !used ? 'warning' : 'success', `'${name}' 프리셋을 만들었어요${use && !used ? '. 실리에서 바꾸지는 않았으니 필요하면 직접 골라 주세요' : ''}`);
      await fillPresetNames();
      if (!stay || panel.dataset.view !== 'list') return true;
      $('sel').value = name;
      $('search').value = '';
      opt.filter = 'all';
      saveOpt();
      await loadPresetPrompts();
      $('list').scrollTop = 0;
      return true;
    });
  }
