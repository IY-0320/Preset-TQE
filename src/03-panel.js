  /* ---------- 마법봉 메뉴 항목 ---------- */
  const fab = D.createElement('div');
  fab.id = `${ID}-fab`;
  fab.className = 'list-group-item flex-container flexGap5 interactable';
  fab.tabIndex = 0;
  fab.innerHTML = '<div class="fa-solid fa-code-compare extensionsMenuExtensionButton"></div><span>프리셋 비교</span>';
  const mount = () => {
    const m = D.getElementById('extensionsMenu');
    if (m) { m.appendChild(fab); return true; }
    return false;
  };
  let mountIv = null;
  if (!mount()) {
    let tries = 0;
    mountIv = setInterval(() => { if (mount() || ++tries > 20) { clearInterval(mountIv); mountIv = null; } }, 500);
  }

  /* ---------- 패널 ---------- */
  const copyBtn = (key) =>
    `<button class="${ID}-copy ${ID}-btn menu_button" data-copy="${key}" title="복사"><i class="fa-regular fa-copy"></i></button>`;

  const panel = D.createElement('div');
  panel.id = `${ID}-panel`;
  panel.dataset.view = 'list';
  panel.innerHTML = `
    <div id="${ID}-listview">
      <div class="${ID}-row nowrap">
        <select id="${ID}-sel" class="text_pole"></select>
        <button class="${ID}-btn menu_button" id="${ID}-refresh" title="새로고침"><i class="fa-solid fa-arrows-rotate"></i></button>
        <button class="${ID}-btn menu_button" id="${ID}-clean" title="보관 데이터 정리"><i class="fa-solid fa-broom"></i></button>
        <button class="${ID}-btn menu_button" id="${ID}-close1">✕</button>
      </div>
      <div class="${ID}-row nowrap">
        <input id="${ID}-search" class="text_pole" type="search" placeholder="토글 이름/내용 검색">
        <button class="${ID}-btn menu_button" id="${ID}-order" title="토글 순서 바꾸기"><i class="fa-solid fa-arrow-down-up-across-line"></i> 순서</button>
      </div>
      <div class="${ID}-row" style="gap:4px">
        <button class="${ID}-btn menu_button sm" data-filter="all">전체</button>
        <button class="${ID}-btn menu_button sm" data-filter="on">켜진 것</button>
        <button class="${ID}-btn menu_button sm" data-filter="draft">수정 중</button>
        <span class="${ID}-row nowrap" style="gap:4px;margin-left:auto">
        <button class="${ID}-btn menu_button sm" id="${ID}-newtog" title="이 프리셋에 새 토글 추가">＋ 토글</button>
        <button class="${ID}-btn menu_button sm" id="${ID}-newpre" title="실리의 Default에서 새 프리셋 만들기">＋ 프리셋</button>
        </span>
      </div>
      <div class="${ID}-row nowrap" id="${ID}-ordbar">
        <div class="${ID}-label" style="flex:1;margin:0">오른쪽 손잡이를 끌어서 순서를 바꾸세요</div>
        <button class="${ID}-btn menu_button" id="${ID}-ordno">취소</button>
        <button class="${ID}-btn menu_button" id="${ID}-ordok">저장</button>
      </div>
      <div id="${ID}-list"></div>
    </div>
    <div id="${ID}-detail">
      <div class="${ID}-row nowrap">
        <button class="${ID}-btn menu_button" id="${ID}-back">← 뒤로</button>
        <button class="${ID}-btn menu_button" id="${ID}-undo" title="되돌리기 (Ctrl+Z)"><i class="fa-solid fa-rotate-left"></i></button>
        <button class="${ID}-btn menu_button" id="${ID}-redo" title="다시 실행 (Ctrl+Y)"><i class="fa-solid fa-rotate-right"></i></button>
        <button class="${ID}-btn menu_button ${ID}-tonly" id="${ID}-hist" title="저장 이력"><i class="fa-solid fa-clock-rotate-left"></i></button>
        <button class="${ID}-btn menu_button" id="${ID}-findbtn" title="찾기·바꾸기 (Ctrl+F)"><i class="fa-solid fa-magnifying-glass"></i></button>
        <span class="${ID}-spacer"></span>
        <button class="${ID}-btn menu_button" id="${ID}-close2">✕</button>
      </div>
      <div class="${ID}-row">
        <button class="${ID}-btn menu_button" id="${ID}-compare">비교</button>
        <button class="${ID}-btn menu_button ${ID}-tonly" id="${ID}-save" title="저장 (Ctrl+S)">저장</button>
        <button class="${ID}-btn menu_button ${ID}-sonly" id="${ID}-ofile" title="파일을 열어서 위 칸에 불러오기"><i class="fa-solid fa-folder-open"></i> 파일 열기</button>
        <button class="${ID}-btn menu_button" id="${ID}-askbtn" title="AI 선생님에게 묻기"><i class="fa-solid fa-graduation-cap"></i> <span id="${ID}-askbtnname"></span></button>
        <button class="${ID}-btn menu_button" id="${ID}-dl" title="위 칸 내용을 파일로 내려받기"><i class="fa-solid fa-download"></i> 다운로드</button>
      </div>
      <div id="${ID}-find">
        <div class="${ID}-row nowrap">
          <input id="${ID}-fq" class="text_pole" type="search" placeholder="찾기 (띄어쓰기·줄바꿈 무시)" enterkeyhint="search" autocomplete="off">
          <span id="${ID}-fcnt"></span>
          <button class="${ID}-btn menu_button sm" id="${ID}-fprev" title="이전 (Shift+Enter)">◀</button>
          <button class="${ID}-btn menu_button sm" id="${ID}-fnext" title="다음 (Enter)">▶</button>
          <button class="${ID}-btn menu_button sm" id="${ID}-fcase" title="대소문자 구분">Aa</button>
          <button class="${ID}-btn menu_button sm" id="${ID}-frtog" title="바꾸기 열기"><i class="fa-solid fa-right-left"></i></button>
          <button class="${ID}-btn menu_button sm" id="${ID}-fclose" title="찾기 닫기 (Esc)">✕</button>
        </div>
        <div class="${ID}-row nowrap" id="${ID}-frow">
          <textarea id="${ID}-fr" class="text_pole" rows="1" placeholder="바꿀 내용 (여러 줄 가능)" autocomplete="off" spellcheck="false"></textarea>
          <button class="${ID}-btn menu_button sm" id="${ID}-frep" title="지금 찾은 곳 하나만 바꾸기">바꾸기</button>
          <button class="${ID}-btn menu_button sm" id="${ID}-frall" title="찾은 곳 모두 바꾸기">모두</button>
        </div>
      </div>
      <div id="${ID}-dbody">
        <div class="${ID}-row nowrap">
          <div id="${ID}-title" style="flex:1;min-width:0"></div>
          <button class="${ID}-btn menu_button sm ${ID}-tonly" id="${ID}-tset" title="이름, 역할, 자리 바꾸기와 지우기"><i class="fa-solid fa-sliders"></i> 설정</button>
        </div>
        <div>
          <div class="${ID}-lhead"><div class="${ID}-label" id="${ID}-olabel"></div><div class="${ID}-label ${ID}-cnt" id="${ID}-ocnt" style="flex:0 0 auto;text-align:right"></div></div>
          <div class="${ID}-wrap">
            <textarea id="${ID}-orig" class="text_pole" spellcheck="false"></textarea>
            <button class="${ID}-clear ${ID}-btn menu_button ${ID}-sonly" id="${ID}-oclear" title="비우기"><i class="fa-regular fa-trash-can"></i></button>
            <button class="${ID}-paste ${ID}-btn menu_button ${ID}-sonly" id="${ID}-opaste" title="붙여넣기"><i class="fa-regular fa-paste"></i></button>
            ${copyBtn('orig')}
          </div>
        </div>
        <div id="${ID}-cmp">
          <div>
            <div class="${ID}-lhead top">
              <div>
                <div id="${ID}-ititle"></div>
                <div class="${ID}-label" style="margin:0">비교할 내용 입력</div>
                <div class="${ID}-label" id="${ID}-isrc" style="margin:0"></div>
              </div>
              <div class="${ID}-rcol">
                <div class="${ID}-row" style="justify-content:flex-end;gap:4px">
                  <button class="${ID}-btn menu_button sm" id="${ID}-ifile" title="파일을 열어서 비교 칸에 불러오기"><i class="fa-solid fa-folder-open"></i> 파일</button>
                  <button class="${ID}-btn menu_button sm" id="${ID}-pick">다른 토글에서 불러오기</button>
                </div>
                <div class="${ID}-label ${ID}-cnt" id="${ID}-icnt" style="margin:0;text-align:right"></div>
              </div>
            </div>
            <div class="${ID}-wrap">
              <textarea id="${ID}-input" class="text_pole" spellcheck="false" placeholder="여기에 비교할 내용을 적으세요"></textarea>
              <button class="${ID}-clear ${ID}-btn menu_button" id="${ID}-clear" title="비우기"><i class="fa-regular fa-trash-can"></i></button>
              <button class="${ID}-paste ${ID}-btn menu_button" id="${ID}-paste" title="붙여넣기"><i class="fa-regular fa-paste"></i></button>
              ${copyBtn('input')}
            </div>
          </div>
          <div class="${ID}-row">
            <button class="${ID}-btn menu_button sm" data-unit="sent">문장 단위</button>
            <button class="${ID}-btn menu_button sm" data-unit="line">줄 단위 (코드)</button>
            <button class="${ID}-btn menu_button sm" id="${ID}-ws">공백 무시</button>
            <button class="${ID}-btn menu_button sm" id="${ID}-foldopt" title="바뀌지 않은 긴 부분을 접어서 보여줘요">같은 부분 접기</button>
          </div>
          <div>
            <div class="${ID}-lhead top">
              <div class="${ID}-label">차이 표시 · 붉은색 = 지금 내용에서 바뀌는 부분, 초록 = 비교 내용, 파랑 = 위치만 옮겨진 부분<br>색칠된 부분을 누르면 반대쪽 어디에 해당하는지 표시돼요 · [적용]을 누르면 그 부분만 편집칸에 반영돼요</div>
              <div class="${ID}-nav">
                <button class="${ID}-btn menu_button sm" id="${ID}-prev" title="이전 변경">◀</button>
                <span id="${ID}-navcnt"></span>
                <button class="${ID}-btn menu_button sm" id="${ID}-next" title="다음 변경">▶</button>
                <button class="${ID}-btn menu_button sm" id="${ID}-applyall">모두 적용</button>
              </div>
            </div>
            <div class="${ID}-wrap">
              <div class="${ID}-box" id="${ID}-result"></div>
              ${copyBtn('result')}
            </div>
          </div>
          <div class="${ID}-row">
            <button class="${ID}-btn menu_button" id="${ID}-extract">바뀐 문장만 추출</button>
          </div>
          <div id="${ID}-exwrap">
            <div class="${ID}-label" id="${ID}-exlabel">바뀐 문장만 추출</div>
            <div class="${ID}-wrap">
              <div class="${ID}-box" id="${ID}-exbox"></div>
              ${copyBtn('extract')}
            </div>
          </div>
        </div>
      </div>
    </div>`;
  // AI 선생님 화면은 내용 화면 위에 덮어서 보여줌 (닫으면 보던 자리 그대로)
  panel.insertAdjacentHTML('beforeend', `
    <div id="${ID}-ask">
      <div class="${ID}-row nowrap">
        <button class="${ID}-btn menu_button" id="${ID}-askback">← 뒤로</button>
        <b id="${ID}-askname"></b>
        <span class="${ID}-spacer"></span>
        <button class="${ID}-btn menu_button" id="${ID}-askbook" title="선생님에게 월드인포 연결"></button>
        <button class="${ID}-btn menu_button" id="${ID}-askset" title="선생님 설정"><i class="fa-solid fa-gear"></i></button>
      </div>
      <select id="${ID}-askprof" class="text_pole" title="물어볼 연결 프로필"></select>
      <div class="${ID}-aerr" id="${ID}-askwhy"></div>
      <div id="${ID}-asklog"></div>
      <div class="${ID}-row" id="${ID}-askquick"></div>
      <div class="${ID}-row nowrap" id="${ID}-askform">
        <textarea id="${ID}-askq" class="text_pole" rows="1" placeholder="궁금한 것을 적어 주세요"></textarea>
        <button class="${ID}-btn menu_button" id="${ID}-asksend"></button>
      </div>
      <div class="${ID}-row">
        <button class="${ID}-btn menu_button sm" id="${ID}-asktog" title="이 프리셋의 다른 토글을 골라서 함께 보여줘요"></button>
        <button class="${ID}-btn menu_button sm" id="${ID}-askwi" title="월드인포 항목을 골라서 함께 보여줘요"></button>
        <span class="${ID}-label" id="${ID}-askcost" style="margin:0"></span>
      </div>
    </div>`);
  D.body.appendChild(panel);

  const $ = (s) => D.getElementById(`${ID}-${s}`);

  // 패널 안 팝업(확인/이력/토글 선택)
  const modal = D.createElement('div');
  modal.id = `${ID}-modal`;
  modal.innerHTML = `<div id="${ID}-mcard"><div id="${ID}-mtitle"></div><div id="${ID}-mbody"></div><div id="${ID}-mfoot"></div></div>`;
  panel.appendChild(modal);
