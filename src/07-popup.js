  /* ---------- 팝업 ---------- */
  function openModal(title, body, buttons) {
    $('mtitle').textContent = title;
    const mb = $('mbody');
    mb.innerHTML = '';
    if (typeof body === 'string') mb.innerHTML = body; else mb.appendChild(body);
    const mf = $('mfoot');
    mf.innerHTML = '';
    buttons.forEach((b) => {
      const el = D.createElement('button');
      el.className = `${ID}-btn menu_button`;
      el.textContent = b.label;
      el.onclick = b.onClick;
      mf.appendChild(el);
    });
    if (!modalOpen()) mPrev = D.activeElement;
    modal.classList.add('open');
    mb.scrollTop = 0;
    // 뒤의 편집칸에 글자가 들어가지 않게 버튼으로 포커스 (main이 없으면 취소/닫기 쪽)
    const at = Math.max(0, buttons.findIndex((b) => b.main));
    mf.children[at]?.focus({ preventScroll: true });
  }
  let mPrev = null; // 팝업을 열기 전에 포커스가 있던 곳
  function closeModal() {
    if (!modalOpen()) return;
    modal.classList.remove('open');
    // 휴대폰에서는 키보드가 다시 올라오므로 마우스를 쓰는 기기에서만 되돌리기
    if (mPrev && panel.contains(mPrev) && P.matchMedia?.('(pointer: fine)').matches) mPrev.focus({ preventScroll: true });
    mPrev = null;
  }
  const modalOpen = () => modal.classList.contains('open');

  async function openHistory() {
    if (!current || isScratch(current)) return;
    await bigLoad(VK + wsKeyOf(current));
    const vs = verGet(wsKeyOf(current)).slice().reverse();
    const wrap = D.createElement('div');
    wrap.className = `${ID}-mlist`;
    if (!vs.length) wrap.textContent = '아직 저장 이력이 없어요. 저장할 때마다 덮어쓰기 전 내용이 여기에 쌓여요.';
    vs.forEach((v) => {
      const el = D.createElement('div');
      el.className = `${ID}-item`;
      const first = (v.text.split('\n').find((l) => l.trim()) || '(빈 내용)').trim().slice(0, 40);
      el.innerHTML = `<span class="${ID}-name">${esc(fmtTime(v.t))} 저장 전 버전<br><span class="${ID}-draft">${esc(first)} · ${Array.from(v.text).length.toLocaleString()}자</span></span>`;
      el.onclick = () => openVersionPreview(v);
      wrap.appendChild(el);
    });
    openModal('저장 이력', wrap, [{ label: '닫기', onClick: closeModal }]);
  }

  function openVersionPreview(v) {
    const cur = $('orig').value;
    const body = D.createElement('div');
    body.innerHTML = `<div class="${ID}-label">현재 편집 내용 → 이 버전으로 바꾸면 달라지는 부분</div>` +
      `<div class="${ID}-box">${renderResult(cur, v.text)}</div>`;
    openModal(`${fmtTime(v.t)} 저장 전 버전`, body, [
      { label: '← 목록', onClick: openHistory },
      { label: '편집칸에 불러오기', onClick: () => {
        histPush();
        $('orig').value = v.text;
        histPush();
        updateDiff();
        wsSchedule();
        closeModal();
        toast('success', '편집칸에 불러왔어요. 저장하면 프리셋에 적용돼요');
      } },
    ]);
  }

  // 다른 토글(같은/다른 프리셋)의 내용을 비교 입력칸으로
  function openPicker() {
    const sel = D.createElement('select');
    sel.className = 'text_pole';
    sel.style.cssText = 'font-size:13px;margin-bottom:6px;width:100%';
    Array.from($('sel').options).forEach((o) => {
      const op = D.createElement('option');
      op.value = o.value;
      op.textContent = o.textContent;
      sel.appendChild(op);
    });
    sel.value = presetName;
    const list = D.createElement('div');
    list.className = `${ID}-mlist`;
    const fill = (arr) => {
      list.innerHTML = '';
      arr = arr.filter((p) => !isMarker(p));
      if (!arr.length) { list.textContent = '토글이 없어요'; return; }
      arr.forEach((p) => {
        const el = D.createElement('div');
        el.className = `${ID}-item`;
        el.innerHTML = `<span class="${ID}-name">${esc(p.name || p.id || '(이름 없음)')}</span>`;
        el.onclick = () => {
          const text = norm(p.content);
          $('input').value = text;
          setSrc({ name: p.name || p.id || '(이름 없음)', preset: sel.value, content: text });
          closeModal();
          updateDiff(true);
          wsSchedule();
          toast('success', '비교 입력칸에 불러왔어요');
        };
        list.appendChild(el);
      });
    };
    fill(prompts);
    sel.onchange = async () => {
      list.textContent = '불러오는 중…';
      try { fill(allPrompts(await readPreset(sel.value))); } catch (e) { list.textContent = '불러오지 못했어요'; }
    };
    const body = D.createElement('div');
    body.append(sel, list);
    openModal('토글 선택 → 비교 입력칸에 불러오기', body, [{ label: '닫기', onClick: closeModal }]);
  }

  /* ---------- 보관 데이터 정리 ---------- */
  const fmtSize = (b) => (!b ? '0KB' : b < 1024 * 1024 ? `${Math.max(1, Math.round(b / 1024)).toLocaleString()}KB` : `${(b / 1048576).toFixed(1)}MB`);
  const OLD_DAYS = 30;

  // 지금 없는 프리셋/토글의 데이터인지 (확인할 수 없으면 남겨둠)
  function makeExistsCheck() {
    let names = [];
    try { names = thCall('getPresetNames'); } catch (e) { return () => true; }
    const ids = {};
    return (k) => {
      const rest = k.slice([LSK, VK, ASK_PFX].find((x) => k.startsWith(x)).length);
      if (rest === '__scratch') return true;
      const cut = rest.lastIndexOf('::');
      if (cut < 0) return false;
      const pn = rest.slice(0, cut), id = rest.slice(cut + 2);
      if (pn === 'in_use') return !!meta[k]?.d;
      if (!names.includes(pn)) return false;
      if (!ids[pn]) {
        try {
          ids[pn] = new Set(allPrompts(thCall('getPreset', pn === loadedName() ? 'in_use' : pn)).map((x) => String(x.id ?? x.name)));
        } catch (e) { return true; }
      }
      return ids[pn].has(id);
    };
  }

  async function openCleanup() {
    await bigLoaded;
    openModal('보관 데이터 정리', `<div class="${ID}-label">확인하는 중…</div>`, [{ label: '닫기', onClick: closeModal }]);
    await metaRefresh();
    const keys = Object.keys(meta);
    const sum = (ks) => ks.reduce((a, k) => a + (meta[k]?.n || 0), 0);
    const exists = makeExistsCheck();
    const orphan = keys.filter((k) => !exists(k));
    const verKeys = keys.filter((k) => k.startsWith(VK) && !orphan.includes(k));
    await Promise.all(verKeys.map(bigLoad));
    const cutoff = Date.now() - OLD_DAYS * 864e5;
    let oldN = 0, oldB = 0;
    verKeys.forEach((k) => (bigGet(k) || []).forEach((v) => { if (v.t < cutoff) { oldN++; oldB += sizeOf(v); } }));
    const wsN = keys.filter((k) => k.startsWith(LSK)).length, askN = keys.filter((k) => k.startsWith(ASK_PFX)).length;

    const wrap = D.createElement('div');
    wrap.className = `${ID}-mlist`;
    const info = D.createElement('div');
    info.className = `${ID}-label`;
    info.style.cssText = 'font-size:12px;margin-bottom:4px';
    info.innerHTML = `보관 중: 약 <b>${fmtSize(sum(keys))}</b> · 작업 내용 ${wsN}개 · 저장 이력 토글 ${keys.length - wsN - askN}개 · 선생님과의 대화 ${askN}개<br>`
      + `${useIdb ? '브라우저의 이 도구 전용 저장소(IndexedDB)에 있어요. 실리 동작에는 영향이 없어요.' : '브라우저 localStorage에 있어요.'}<br>버전 ${VERSION}`;
    wrap.appendChild(info);

    const addAction = (title, desc, count, run) => {
      const el = D.createElement('div');
      el.className = `${ID}-item`;
      if (!count) el.style.opacity = '.45';
      el.innerHTML = `<span class="${ID}-name">${esc(title)}<br><span class="${ID}-draft">${esc(desc)}</span></span>`;
      el.onclick = () => {
        if (!count) return;
        openModal('정말 지울까요?', `<div>${esc(title)}</div><div class="${ID}-label" style="margin-top:6px">${esc(desc)}<br>지운 데이터는 되돌릴 수 없어요.</div>`, [
          { label: '취소', onClick: openCleanup },
          { label: '지우기', onClick: async () => { await run(); renderList(); toast('success', '정리했어요'); openCleanup(); } },
        ]);
      };
      wrap.appendChild(el);
    };

    addAction('없는 프리셋·토글의 데이터 지우기',
      orphan.length ? `지워졌거나 이름이 바뀐 프리셋/토글 ${orphan.length}개 · 약 ${fmtSize(sum(orphan))}` : '정리할 게 없어요',
      orphan.length, async () => { orphan.forEach(bigDel); });
    addAction(`${OLD_DAYS}일 지난 저장 이력 지우기`,
      oldN ? `저장 이력 ${oldN}개 · 약 ${fmtSize(oldB)}` : '정리할 게 없어요',
      oldN, async () => {
        verKeys.forEach((k) => {
          const a = (bigGet(k) || []).filter((v) => v.t >= cutoff);
          if (a.length) bigSet(k, a); else bigDel(k);
        });
      });
    addAction('전부 지우기',
      keys.length ? `수정 중인 내용, 자유 비교, 저장 이력, 선생님과의 대화까지 모두 (약 ${fmtSize(sum(keys))}). 프리셋 자체는 그대로예요` : '정리할 게 없어요',
      keys.length, async () => { askForget(); Object.keys(meta).forEach(bigDel); });

    openModal('보관 데이터 정리', wrap, [{ label: '닫기', onClick: closeModal }]);
  }
