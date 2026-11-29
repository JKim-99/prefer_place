const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { resolve } = require('node:path');
const { test } = require('node:test');
const root = resolve(__dirname, '..');
const html = readFileSync(resolve(root, 'public/index.html'), 'utf8');
const geo = JSON.parse(readFileSync(resolve(root, 'public/assets/data/sigungu.geojson'), 'utf8'));

test('homepage provides a manual region picker and a map', () => {
  for (const expected of ['지금 어디에 있나요?', '시·도 선택', '시·군·구 선택', 'region-dialog', 'region-map']) assert.ok(html.includes(expected), `missing: ${expected}`);
  assert.doesNotMatch(html, /navigator\.geolocation/);
});

test('homepage includes recent-region history and the large site title', () => {
  assert.match(html, /class="site-title">취향지도/);
  assert.match(html, /id="recent-regions"/);
  assert.match(readFileSync(resolve(root, 'public/assets/js/app.js'), 'utf8'), /prefer-place-recent-regions/);
  assert.match(readFileSync(resolve(root, 'public/assets/js/app.js'), 'utf8'), /recent-region-remove/);
});

test('map detail styling follows the homepage palette without removing map controls', () => {
  const css = readFileSync(resolve(__dirname, '../public/assets/css/styles.css'), 'utf8');
  for (const expected of ['#region-map .region-other', '#region-map .region-side', '#region-map .region-selected', '#region-map .neighborhood-border', '#region-map #neighborhood-labels text', '#region-map .place-marker-position{pointer-events:none}', '#region-map .place-marker{pointer-events:none}', '#region-map .place-marker-hit{pointer-events:visible']) {
    assert.ok(css.includes(expected), `missing map surface style: ${expected}`);
  }
  for (const expected of ['id="zoom-in"', 'id="zoom-out"', 'id="zoom-reset"', 'id="region-map"']) assert.ok(html.includes(expected), `missing existing map control: ${expected}`);
  const app = readFileSync(resolve(__dirname, '../public/assets/js/app.js'), 'utf8');
  assert.match(app, /\['0%', '#b9d1d7'\]/);
  assert.match(app, /\['100%', '#9ebbc7'\]/);
  assert.match(app, /svg\.addEventListener\('wheel'/);
  assert.match(app, /svg\.addEventListener\('pointerdown'/);
  assert.match(app, /event\.target\.closest\('\.place-marker-hit'\)/);
  assert.match(app, /id = 'neighborhood-borders'/);
  assert.match(app, /for \(let layer = 1; layer >= 1; layer--\)/);
  assert.match(app, /path\.setAttribute\('stroke-linejoin', 'round'\)/);
  assert.match(css, /#region-map #region-overview-selected path\.region-selected\{stroke-width:2px!important\}/);
  const places = readFileSync(resolve(__dirname, '../public/assets/js/places.js'), 'utf8');
  assert.match(places, /position\.setAttribute\('class', 'place-marker-position'\)/);
  assert.match(places, /hit\.append\(hitArea, symbol\); marker\.append\(hit\)/);
  assert.match(places, /marker-center/);
  assert.match(places, /marker-category-icon/);
  assert.match(css, /#region-map \.place-marker-hit \.marker-icon\{[^}]*transform:none!important;transition:none!important\}/);
  assert.doesNotMatch(css, /\.place-marker-hit-area\{[^}]*pointer-events:all/);
});

test('mypage is a dedicated route and the account control navigates to it', () => {
  const mypage = readFileSync(resolve(root, 'public/mypage.html'), 'utf8');
  assert.match(html, /id="auth-user"[^>]*href="\/mypage\.html"/);
  assert.doesNotMatch(html, /id="profile-page"/, 'home page no longer carries a hidden copy of the mypage');
  assert.doesNotMatch(html, /id="mypage-dialog"/);
  assert.doesNotMatch(html, /assets\/js\/mypage\.js/);
  assert.doesNotMatch(html, /<dialog id="mypage-dialog"/);
  assert.match(mypage, /id="profile-page"/);
  assert.match(mypage, /id="mypage-dialog" class="mypage-dialog"/);
  assert.match(mypage, /href="\/"[^>]*>지도 돌아가기/);
});

test('boundary data covers the source dataset and the requested examples', () => {
  const provinces = new Set(geo.features.map(f => f.properties.sidonm));
  assert.equal(provinces.size, 16);
  assert.ok(provinces.has('전남광주통합특별시'));
  assert.ok(geo.features.some(f => f.properties.sidonm === '서울특별시' && f.properties.sggnm === '강남구'));
  assert.equal(geo.features.filter(f => f.properties.sidonm === '충청남도' && /^천안시.*구$/.test(f.properties.sggnm)).length, 2);
  assert.ok(geo.features.some(f => f.properties.sidonm === '세종특별자치시'));
});

test('administrative neighborhood data includes Cheonan Buldang boundaries', () => {
  const dong = JSON.parse(readFileSync(resolve(root, 'public/assets/data/emd.geojson'), 'utf8'));
  const matches = dong.features.filter(f => f.properties.sidonm === '충청남도' && f.properties.sggnm === '천안시서북구' && /^불당[12]동$/.test(f.properties.dong));
  assert.deepEqual(matches.map(f => f.properties.dong).sort(), ['불당1동', '불당2동']);
  assert.ok(matches.every(f => ['Polygon', 'MultiPolygon'].includes(f.geometry.type)));
});

test('board page is a dedicated route linked from the header and renders posts safely', () => {
  const board = readFileSync(resolve(root, 'public/board.html'), 'utf8');
  const script = readFileSync(resolve(root, 'public/assets/js/board.js'), 'utf8');
  const mypage = readFileSync(resolve(root, 'public/mypage.html'), 'utf8');
  assert.match(html, /href="\/board\.html"/);
  assert.match(mypage, /href="\/board\.html"/);
  assert.match(board, /class="board-route"/);
  assert.match(board, /class="site-title"[^>]*>취향지도</);
  assert.match(board, /id="board-form"/);
  assert.match(board, /id="board-report-dialog"/);
  assert.match(board, /assets\/js\/board\.js/);
  assert.doesNotMatch(script, /innerHTML|insertAdjacentHTML|outerHTML/, 'user text must only be written with textContent');
  assert.match(script, /body\.textContent = item\.body/);
});

test('board posts carry like and comment controls that also stay textContent-only', () => {
  const script = readFileSync(resolve(root, 'public/assets/js/board.js'), 'utf8');
  assert.match(script, /\/api\/board\/likes/);
  assert.match(script, /\/api\/board\/comments/);
  assert.match(script, /aria-pressed/);
  assert.match(script, /text\.textContent = comment\.body/);
  assert.match(script, /openReport\('comment'/);
});

test('the header title acts as a keyboard-accessible link back to the first screen', () => {
  const app = readFileSync(resolve(root, 'public/assets/js/app.js'), 'utf8');
  assert.match(app, /querySelector\('\.site-title'\)/);
  assert.match(app, /setAttribute\('role', 'link'\)/);
  assert.match(app, /setAttribute\('tabindex', '0'\)/);
  assert.match(app, /event\.key === 'Enter' \|\| event\.key === ' '/);
  assert.match(app, /\$\('back-home'\)\.click\(\)/);
});

test('board opens on the post list with region tabs and a closed compose form; mypage places can be browsed by region', () => {
  const board = readFileSync(resolve(root, 'public/board.html'), 'utf8');
  const boardJs = readFileSync(resolve(root, 'public/assets/js/board.js'), 'utf8');
  const mypage = readFileSync(resolve(root, 'public/mypage.html'), 'utf8');
  const mypageJs = readFileSync(resolve(root, 'public/assets/js/mypage.js'), 'utf8');
  const tabs = readFileSync(resolve(root, 'public/assets/js/region-tabs.js'), 'utf8');
  assert.match(board, /id="board-compose"[^>]*hidden/, 'compose is closed by default');
  assert.match(board, /id="board-compose-open"/);
  assert.doesNotMatch(board, /<select id="board-(sido|district)"/, 'regions are tabs, not select boxes');
  assert.match(board, /assets\/js\/region-tabs\.js/);
  assert.match(boardJs, /paintTabRow\(sidoTabs/);
  assert.match(mypage, /id="mypage-sido"/);
  assert.match(mypage, /id="mypage-district"/);
  assert.match(mypage, /assets\/js\/region-tabs\.js/);
  assert.match(mypageJs, /regionSido === 'all' \|\| record\.region_sido === regionSido/);
  assert.doesNotMatch(tabs, /innerHTML/);
});

test('marker size comes from the region base view so a region change or zoom cannot inflate it', () => {
  const places = readFileSync(resolve(root, 'public/assets/js/places.js'), 'utf8');
  const app = readFileSync(resolve(root, 'public/assets/js/app.js'), 'utf8');
  assert.match(app, /setAttribute\('data-base-view'/);
  assert.match(places, /getAttribute\?\.\('data-base-view'\)/);
});

test('board page script initializes without a temporal-dead-zone error and keeps list state out of local shadows', () => {
  const script = readFileSync(resolve(root, 'public/assets/js/board.js'), 'utf8');
  // 상태 변수(query/sort/page)를 함수 안에서 다시 선언하면 같은 함수의 앞쪽 사용이 초기화 전 참조 오류가 된다.
  assert.doesNotMatch(script, /^\s{4,}(?:const|let) (?:query|sort|page|pages|total|filter|posts)\b/m, 'do not shadow board list state inside functions');
});

test('board page runs end to end in a fake DOM: list, search, sort and pager render without script errors', async () => {
  const { runInNewContext } = require('node:vm');
  const script = readFileSync(resolve(root, 'public/assets/js/board.js'), 'utf8');
  const els = new Map();
  const make = (id) => {
    const el = { id, children: [], dataset: {}, style: {}, hidden: false, value: '', textContent: '', className: '', listeners: {},
      classList: { add() {}, remove() {}, toggle() {} },
      setAttribute(k, v) { this.attrs = { ...this.attrs, [k]: v }; }, getAttribute(k) { return this.attrs?.[k]; }, removeAttribute() {},
      addEventListener(type, fn) { (this.listeners[type] ||= []).push(fn); }, removeEventListener() {},
      append(...n) { this.children.push(...n); }, replaceChildren(...n) { this.children = n; }, after() {}, remove() {},
      querySelector() { return null; }, querySelectorAll() { return []; }, closest() { return null; }, focus() {}, scrollIntoView() {}, contains() { return false; },
      showModal() {}, close() {}, click() {}, set innerHTML(v) { throw new Error('innerHTML is forbidden'); } };
    return el;
  };
  const getEl = id => { if (!els.has(id)) els.set(id, make(id)); return els.get(id); };
  const fetched = [];
  const regions = { '서울특별시': ['강남구', '종로구'] };
  const posts = Array.from({ length: 3 }, (_, i) => ({ id: `${i}`.padStart(8, '0') + '-1111-4111-8111-111111111111', no: 3 - i, title: `제목 ${i}`, sido: '서울특별시', district: '강남구', createdAt: 1000, author: { id: null, nickname: '닉' }, placeName: null, viewCount: i, likeCount: i, commentCount: 0 }));
  const document = { getElementById: getEl, createElement: () => make(''), createTextNode: t => t, addEventListener() {}, querySelector: () => null, querySelectorAll: () => [], activeElement: null };
  const history = { replaceState(_a, _b, url) { fetched.push(['url', url]); } };
  const context = {
    document, history, location: { search: '?q=%EC%B9%B4%ED%8E%98&sort=likes&page=2', pathname: '/board' }, URLSearchParams, URL, console, Promise, setTimeout, Math, Set, Number, String, Array, Object, JSON, Date, RegExp, Error,
    encodeURIComponent, localStorage: { getItem: () => null, setItem() {} }, window: { placeAuthReady: true, paintTabRow() {}, scrollTo() {}, matchMedia: () => ({ matches: false }) },
    fetch: async (url) => { fetched.push(['fetch', String(url)]); const body = String(url).includes('board-regions') ? regions : { posts, total: 45, page: 2, pages: 3, pageSize: 20 }; return { ok: true, status: 200, json: async () => body }; }
  };
  context.window.document = document;
  runInNewContext(script, context);
  await new Promise(resolve => setTimeout(resolve, 50));
  const listCall = fetched.find(([kind, url]) => kind === 'fetch' && url.startsWith('/api/board/posts?'));
  assert.ok(listCall, 'the board requests its list on start');
  assert.match(listCall[1], /q=%EC%B9%B4%ED%8E%98/); assert.match(listCall[1], /sort=likes/); assert.match(listCall[1], /page=2/);
  assert.equal(getEl('board-posts').children.length, 3, 'rows are rendered');
  assert.equal(getEl('board-pager').hidden, false, 'pager is shown when there are several pages');
  assert.match(getEl('board-status').textContent, /45/);
});
