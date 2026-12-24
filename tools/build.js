#!/usr/bin/env node
// src/*.js (번호 순서) + src/style.css → 가져다 쓰는 파일 두 개
//   index.js               SillyTavern 확장
//   프리셋_토글_비교.json   Tavern Helper 스크립트 (id가 고정이라 다시 가져오면 기존 것이 교체됨)
// 사용: node tools/build.js          만들기
//       node tools/build.js --check  만든 파일이 최신인지만 확인
const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..');
const read = (...p) => fs.readFileSync(path.join(ROOT, ...p), 'utf8');

// id: 화면 요소 이름의 앞부분. 확장과 스크립트가 함께 켜져 있어도 부딪히지 않게 서로 다름
function bundle({ ext, id }) {
  const { version } = JSON.parse(read('manifest.json'));
  const parts = fs.readdirSync(path.join(ROOT, 'src')).filter((f) => /^\d\d-.*\.js$/.test(f)).sort();
  const css = read('src', 'style.css').replace(/\bpdiff\b/g, id);
  if (/[`\\]|\$\{/.test(css)) throw new Error('style.css에는 ` \\ ${ 를 쓸 수 없어요');
  return `// 프리셋 토글 비교 (TQE) ${version}
// 자동으로 만들어진 파일이에요. 고칠 때는 src/ 를 고치고 node tools/build.js 를 실행하세요.
(() => {
  const IS_EXT = ${ext};
  const ID = '${id}';
  const VERSION = '${version}';
  const CSS = \`
${css}\`;

${parts.map((f) => `  /* ===== src/${f} ===== */\n${read('src', f).trimEnd()}\n`).join('\n')}})();
`;
}

const script = () => JSON.stringify({
  type: 'script',
  enabled: true,
  name: '프리셋 토글 비교',
  id: 'd76329e9-0728-4bcb-a3da-c6ac1cdcb82e',
  content: bundle({ ext: false, id: 'pdiff' }),
  info: '',
  button: { enabled: true, buttons: [] },
  data: {},
  export_with: { data: true, button: true },
}, null, 2);

const OUT = { 'index.js': () => bundle({ ext: true, id: 'tqe' }), '프리셋_토글_비교.json': script };

module.exports = { bundle };
if (require.main === module) {
  const check = process.argv.includes('--check');
  let old = 0;
  for (const [name, make] of Object.entries(OUT)) {
    const text = make();
    if (!check) { fs.writeFileSync(path.join(ROOT, name), text); console.log(`${name}: ${text.length.toLocaleString()}자`); }
    else if (!fs.existsSync(path.join(ROOT, name)) || read(name) !== text) { old++; console.log(`${name}: 최신이 아니에요`); }
  }
  if (old) process.exit(1);
}
