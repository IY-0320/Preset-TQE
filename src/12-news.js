  /* ---------- 확장 칸의 TQE 줄과 업데이트 내역 ---------- */
  // 새것이 위. [짧은 이름, 설명]을 쉬운 말(해요체)로. added: 새 기능, fixed: 오류 수정
  // 버전을 올릴 때 맨 위 칸에 version을 적음 (manifest.json과 같은지 tests/news.js가 확인)
  // version이 빈 칸: 버전 번호를 올리지 않고 먼저 내보낸 것. 맨 위에 하나만 둘 수 있음
  const NEWS = [
    { version: '', date: '2026-12-25', added: [
      ['새 토글', '목록의 ＋ 토글에서 이름, 역할, 넣을 자리를 정해서 추가해요.'],
      ['새 프리셋', '목록의 ＋ 프리셋을 누르면 실리의 Default 프롬프트로 처음부터 짤 수 있어요.'],
      ['토글 설정', '토글의 ⋮ 를 누르면 이름, 역할, 자리를 바꾸거나 지울 수 있어요.'],
      ['순서 바꾸기', '순서 버튼을 누르고 손잡이를 끌어서 옮겨요.'],
      ['업데이트 내역', '확장 메뉴의 TQE 줄에서 이름 옆 버전을 누르면 바뀐 내용이 나와요.'],
      ['프롬쌤에게 월드인포 연결', '🌐에서 고른 월드인포를 모든 토글에서 알고 답해요. 캐릭터 카드에 연결하는 것과 같아요.'],
      ['함께 볼 토글 · 월드인포', '프롬쌤에게 함께 보여줄 토글과 월드인포 항목을 골라서 물어볼 수 있어요.'],
    ], fixed: [
      ['저장할 때 다른 설정', '토글의 트리거와 덮어쓰기 금지, 프리셋 정규식의 매크로 옵션 같은 다른 설정이 바뀌지 않아요. 바꾼 부분만 저장해요.'],
    ] },
    { version: '1.1.0', date: '2026-12-24', added: [
      ['프롬쌤 안내문', '쌤에게 주는 안내문을 ⚙에서 직접 고칠 수 있어요.'],
      ['변수', '프롬쌤이 setvar, getvar, if 같은 변수도 알고 봐요.'],
    ] },
    { version: '1.0.0', date: '2026-12-24', added: [
      ['확장', 'SillyTavern 확장으로 옮겼어요. 업데이트는 확장 관리에서 받아요.'],
      ['프롬쌤', 'AI에게 프롬프트를 물어보고, 받은 수정본은 비교 칸에 넣어서 원하는 곳만 적용해요.'],
      ['쓰던 내용 보관', '다른 앱으로 넘어가거나 바로 새로고침해도 쓰던 내용이 남아요.'],
    ] },
  ];

  // 창에 쓸 불투명한 바탕색과, 글자색으로 칠한 곳 위의 글자색. 테마 바탕이 반투명일 수 있어서 계산
  function newsTone() {
    const probe = D.createElement('span');
    probe.style.cssText = 'position:absolute;visibility:hidden;color:var(--SmartThemeBodyColor,#ddd);background-color:var(--SmartThemeBlurTintColor,#222)';
    D.body.append(probe);
    const cs = P.getComputedStyle(probe), read = (v) => (v.match(/[\d.]+/g) || []).map(Number), fg = read(cs.color), bg = read(cs.backgroundColor);
    probe.remove();
    const bright = (c) => 0.299 * c[0] + 0.587 * c[1] + 0.114 * c[2], light = bright(fg) > 140; // 글자가 밝으면 어두운 테마
    const base = light ? [24, 24, 27] : [250, 250, 249], alpha = bg[3] ?? 1, solid = base.map((v, i) => Math.round((bg[i] ?? v) * alpha + v * (1 - alpha)));
    return { bg: `rgb(${((bright(solid) < 128) === light ? solid : base).join(' ')})`, on: light ? '#141416' : '#ffffff' };
  }

  function openNews() {
    const [now, ...old] = NEWS, icon = (n) => `<span class="${ID}-nicon"><i class="fa-solid ${n}" aria-hidden="true"></i></span>`;
    const item = ([name, text]) => `<li><b>${esc(name)}</b><span>${esc(text)}</span></li>`;
    const card = (title, name, list) => (list?.length
      ? `<section><header>${icon(name)}<h3>${title}</h3><span class="${ID}-nchip">${list.length}</span></header><ul>${list.map(item).join('')}</ul></section>` : '');
    const dlg = D.createElement('dialog');
    dlg.className = `${ID}-news`;
    dlg.setAttribute('aria-label', 'TQE 업데이트 내역');
    dlg.innerHTML = `<div class="${ID}-nhead"><h2>이번 업데이트</h2><span class="${ID}-nchip now">${now.version || `${VERSION} 이후`}</span>
        <button type="button" class="${ID}-nclose" title="닫기" aria-label="닫기"><i class="fa-solid fa-xmark" aria-hidden="true"></i></button></div>
      <div class="${ID}-nbody">${card('새 기능', 'fa-wand-magic-sparkles', now.added)}${card('오류 수정', 'fa-screwdriver-wrench', now.fixed)}
        ${old.length ? `<details><summary>${icon('fa-clock-rotate-left')}<h3>지난 업데이트</h3><span class="${ID}-nchip">${old.length}</span></summary>
          ${old.map((v) => `<h4>${v.version}<small>${v.date}</small></h4><ul>${[...(v.added || []), ...(v.fixed || [])].map(item).join('')}</ul>`).join('')}</details>` : ''}</div>`;
    const tone = newsTone(), before = D.activeElement;
    dlg.style.setProperty('--pd-nbg', tone.bg);
    dlg.style.setProperty('--pd-non', tone.on);
    // 창 안에서 누른 것이 뒤의 실리로 이어지면 확장 메뉴가 닫히거나 답변이 넘어감
    ['mousedown', 'pointerdown', 'click', 'touchstart', 'touchend', 'keydown', 'keyup'].forEach((n) => dlg.addEventListener(n, (e) => e.stopPropagation()));
    dlg.addEventListener('click', (e) => {
      const r = dlg.getBoundingClientRect();
      const out = e.target === dlg && (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom);
      if (out || e.target.closest(`.${ID}-nclose`)) dlg.close();
    });
    dlg.addEventListener('close', () => { dlg.remove(); before?.focus?.(); });
    D.body.append(dlg);
    dlg.showModal();
  }

  // 제목 줄에서 버전 글자를 누른 것인지. 테마 CSS가 버튼을 줄 전체로 늘려 놓기도 해서, 눌린 요소가 아니라 글자가 보이는 자리로 확인
  function onVersion(e, button) {
    if (!e.detail && !e.clientX && !e.clientY) return button.contains(e.target); // 키보드
    const text = D.createRange();
    text.selectNodeContents(button.firstElementChild);
    const r = text.getBoundingClientRect();
    return e.clientX >= r.left - 16 && e.clientX <= r.right + 26 && e.clientY >= r.top - 13 && e.clientY <= r.bottom + 13;
  }

  // 스크립트로 쓸 때는 확장이 아니므로 만들지 않음
  const strip = IS_EXT ? D.createElement('div') : null;
  if (strip) {
    strip.id = `${ID}-strip`;
    // ›는 아이콘(<i>)이 아니라 CSS로 그림: 테마가 제목 줄의 아이콘을 왼쪽 끝으로 옮기기도 함
    strip.innerHTML = `<div class="inline-drawer">
      <div class="inline-drawer-toggle inline-drawer-header"><b>TQE<button type="button" class="${ID}-ver" title="업데이트 내역 보기" aria-label="${VERSION} · 업데이트 내역 보기"><span>${VERSION}</span><span class="${ID}-vgo" aria-hidden="true"></span></button></b><div class="inline-drawer-icon fa-solid fa-circle-chevron-down down"></div></div>
      <div class="inline-drawer-content"><div class="${ID}-stripin">
        <p>프리셋 토글을 고치고 비교해요. 마법봉 메뉴의 [프리셋 비교]로도 열 수 있어요.</p>
        <button type="button" class="menu_button" data-a="open"><i class="fa-solid fa-code-compare"></i> 프리셋 비교 열기</button>
      </div></div></div>`;
    const ver = strip.querySelector(`.${ID}-ver`);
    strip.addEventListener('click', (e) => {
      if (e.target.closest('.inline-drawer-header')) {
        if (!onVersion(e, ver)) return;
        e.stopPropagation(); // 줄이 펴지거나 접히지 않게
        openNews();
      } else if (e.target.closest('[data-a="open"]')) {
        D.activeElement?.blur(); // 포커스가 이 버튼에 남으면 패널을 연 채로 누른 키가 실리 단축키로 이어짐
        fab.click();
      }
    });
    ver.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') e.stopPropagation(); });
    (D.getElementById('extensions_settings2') || D.getElementById('extensions_settings'))?.append(strip);
  }
