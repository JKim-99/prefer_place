// 디자인 적용 후 검토용: 정적 페이지(HTML + 연결 CSS 인라인)를 hallmark sloplint(정적 + 렌더)로 검사하고 규칙별 집계를 출력한다.
// 사용: node design-trials/lint-page.mjs <html 파일> [--css 추가.css] [--name 라벨]
// 환경 변수(저장소 밖 경로, 설치법은 DESIGN_APPLY_RUNBOOK.md 2절):
//   HALLMARK_SCRIPTS = <hallmark>/skills/hallmark/scripts   (sloplint.mjs 위치)
//   LINT_DIR         = puppeteer-core를 설치한 임시 폴더      (결과는 LINT_DIR/.hallmark 에 저장)
//   CHROME_PATH      = Chrome 실행 파일 (선택)
import { readFileSync, writeFileSync, mkdirSync, existsSync } from 'node:fs';
import { resolve, dirname, join } from 'node:path';
import { spawnSync } from 'node:child_process';

const args = process.argv.slice(2);
const html = args.find((a) => !a.startsWith('--') && a.endsWith('.html'));
const opt = (n, d) => { const i = args.indexOf(n); return i >= 0 ? args[i + 1] : d; };
const { HALLMARK_SCRIPTS, LINT_DIR } = process.env;
if (!html || !HALLMARK_SCRIPTS || !LINT_DIR) {
  console.error('usage: HALLMARK_SCRIPTS=... LINT_DIR=... node design-trials/lint-page.mjs public/index.html [--css extra.css] [--name label]');
  process.exit(2);
}
const sloplint = join(HALLMARK_SCRIPTS, 'sloplint.mjs');
if (!existsSync(sloplint)) { console.error('sloplint.mjs not found:', sloplint); process.exit(2); }

const src = resolve(html), root = dirname(src);
let page = readFileSync(src, 'utf8');
// 연결된 스타일시트를 인라인하고 스크립트는 제거한다(검사기는 정적 페이지만 본다).
const inlined = [];
page = page.replace(/<link rel="stylesheet" href="([^"?]+)[^"]*">/g, (m, href) => {
  const f = resolve(root, href.replace(/^\//, ''));
  if (!existsSync(f)) return m;
  inlined.push(readFileSync(f, 'utf8').replace(/@font-face\s*\{[^}]*\}/g, ''));
  return '';
}).replace(/<script[^>]*><\/script>/g, '');
const extra = opt('--css') ? readFileSync(resolve(opt('--css')), 'utf8').replace(/@font-face\s*\{[^}]*\}/g, '') : '';
page = page.replace('</head>', `<style>${inlined.join('\n')}\n${extra}</style></head>`);

const name = opt('--name', 'page');
mkdirSync(LINT_DIR, { recursive: true });
const out = join(LINT_DIR, `${name}.html`);
writeFileSync(out, page);

const run = spawnSync(process.execPath, [sloplint, out, '--genre', 'modern-minimal', '--render'], {
  cwd: LINT_DIR, encoding: 'utf8', env: { ...process.env, HALLMARK_PUPPETEER: LINT_DIR }, maxBuffer: 64 * 1024 * 1024,
});
const text = (run.stdout || '') + (run.stderr || '');
writeFileSync(join(LINT_DIR, `${name}.out`), text);
const by = new Map();
for (const l of text.split('\n')) { const m = l.match(/^\s+(FAIL|REFLEX|WARN)\s+(\S+)\s/); if (m) by.set(`${m[1]} ${m[2]}`, (by.get(`${m[1]} ${m[2]}`) || 0) + 1); }
console.log(text.split('\n').filter((l) => /^sloplint:|render tier/.test(l)).join('\n'));
console.log([...by].sort((a, b) => b[1] - a[1]).map(([k, v]) => `${v} x ${k}`).join('\n'));
console.log(`전체 결과: ${join(LINT_DIR, name + '.out')} / 스크린샷: ${join(LINT_DIR, '.hallmark', 'shots')}`);
