  /* ---------- 확장 칸의 TQE 줄과 업데이트 내역 ---------- */
  // 새것이 위. 쉬운 말(해요체)로 짧게. 버전을 올릴 때 맨 위 칸에 version을 적음 (manifest.json과 같은지 tests/news.js가 확인)
  // version이 빈 칸: 버전 번호를 올리지 않고 먼저 내보낸 것. 맨 위에 하나만 둘 수 있음
  const NEWS = [
    { version: '', date: '2026-12-25', items: [
      '확장 메뉴에 TQE 줄이 생겼어요. 이름 옆 버전을 누르면 이 업데이트 내역이 나와요.',
      '프롬쌤에게 월드인포를 연결할 수 있어요(🌐). 캐릭터 카드에 연결하는 것처럼 모든 토글에서 알고 답해요.',
      '프롬쌤에게 함께 보여줄 토글과 월드인포 항목을 골라서 물어볼 수 있어요.',
    ] },
    { version: '1.1.0', date: '2026-12-24', items: [
      '프롬쌤에게 주는 안내문을 ⚙에서 직접 고칠 수 있어요.',
      '프롬쌤이 setvar, getvar, if 같은 변수도 알고 봐요.',
    ] },
    { version: '1.0.0', date: '2026-12-24', items: [
      'SillyTavern 확장으로 옮겼어요. 업데이트는 확장 관리에서 받아요.',
      'AI에게 프롬프트를 물어보는 프롬쌤이 생겼어요. 받은 수정본은 비교 칸에 넣어서 원하는 곳만 적용해요.',
      '다른 앱으로 넘어가거나 바로 새로고침해도 쓰던 내용이 남아요.',
    ] },
  ];

  function openNews() {
    const c = stCtx(), box = D.createElement('div');
    box.className = `${ID}-news`;
    box.innerHTML = `<h3>TQE 업데이트 내역</h3>${NEWS.map((v) => `<section>
      <h4>${v.version ? `v${v.version}` : `v${VERSION} 이후`}${v.version === VERSION ? ' <span>지금 버전</span>' : ''}<small>${v.date}</small></h4>
      <ul>${v.items.map((t) => `<li>${esc(t)}</li>`).join('')}</ul></section>`).join('')}`;
    c.callGenericPopup(box, c.POPUP_TYPE.TEXT, '', { okButton: '닫기', allowVerticalScrolling: true });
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
