  // 이 파일들은 tools/build.js가 번호 순서대로 하나로 합침 (같은 함수 안이라 변수와 함수를 서로 바로 쓸 수 있음)
  //  - index.js: SillyTavern 확장
  //  - 프리셋_토글_비교.json: Tavern Helper 스크립트 (예전 방식)
  // IS_EXT, ID, VERSION, CSS는 build.js가 맨 위에 넣어 줌
  const P = IS_EXT ? window : window.parent; // 스크립트는 iframe 안에서 실행되므로 실리 화면은 parent
  const D = P.document;
  const CLEANUP = `__${ID}Cleanup`;

  // 프리셋 기능은 Tavern Helper(酒馆助手)의 것을 씀. 확장은 나중에 켜질 수도 있어서 쓸 때마다 찾기
  const th = (name) => {
    const f = P.TavernHelper?.[name] ?? window[name];
    return typeof f === 'function' ? f : null;
  };
  const thCall = (name, ...args) => {
    const f = th(name);
    if (!f) throw new Error(`Tavern Helper의 ${name} 기능을 찾지 못했어요`);
    return f(...args);
  };

  // 중복 실행 방지 (이전 인스턴스 정리)
  try { P[CLEANUP]?.(); } catch (e) { /* 무시 */ }
  D.getElementById(`${ID}-fab`)?.remove();
  D.getElementById(`${ID}-panel`)?.remove();
  D.getElementById(`${ID}-strip`)?.remove();
  D.getElementById(`${ID}-style`)?.remove();

  const style = D.createElement('style');
  style.id = `${ID}-style`;
  style.textContent = CSS;
  D.head.appendChild(style);
