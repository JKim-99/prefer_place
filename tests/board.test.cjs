const { test } = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { resolve } = require('node:path');
const { webcrypto } = require('node:crypto');
if (!globalThis.crypto) globalThis.crypto = webcrypto;

// account-records.test.cjs와 같은 방식: 상대 import를 data URL로 바꿔 Functions 소스를 그대로 불러온다.
const read = p => readFileSync(resolve(__dirname, '..', p), 'utf8');
const url = code => `data:text/javascript;base64,${Buffer.from(code).toString('base64')}`;
const authUrl = url(read('lib/server/auth.js'));
const userUrl = url(read('lib/server/place-auth.js').replace("'./auth.js'", `'${authUrl}'`));
const categoryMapUrl = url(read('lib/place-category-map.js'));
const categoryUrl = url(read('lib/place-categories.js'));
const lookupUrl = url(read('lib/server/catalog-lookup.js').replace("'../place-categories.js'", `'${categoryUrl}'`));
const ensureUrl = url(read('lib/server/place-ensure.js').replace("'./catalog-lookup.js'", `'${lookupUrl}'`));
const regionsUrl = url(read('lib/server/board-regions.js'));
const boardUrl = url(read('lib/server/board.js').replace("'./board-regions.js'", `'${regionsUrl}'`));
const load = path => url(read(path)
  .replace("'../../../lib/server/auth.js'", `'${authUrl}'`)
  .replace("'../../../lib/server/place-auth.js'", `'${userUrl}'`)
  .replace("'../../../lib/place-category-map.js'", `'${categoryMapUrl}'`)
  .replace("'../../../lib/server/place-ensure.js'", `'${ensureUrl}'`)
  .replace("'../../../lib/server/board.js'", `'${boardUrl}'`));
const postsUrl = load('functions/api/board/posts.js');
const commentsUrl = load('functions/api/board/comments.js');
const likesUrl = load('functions/api/board/likes.js');
const reportsUrl = load('functions/api/board/reports.js');

const SIDO = '충청남도', DISTRICT = '천안시';
const POST_ID = '11111111-1111-4111-8111-111111111111';
const OTHER_ID = '22222222-2222-4222-8222-222222222222';

function req(method, path, data, { signed = true, origin = 'https://example.test' } = {}) {
  const headers = { ...(signed ? { cookie: `place_session=${'a'.repeat(64)}` } : {}) };
  if (method !== 'GET' && origin) headers.origin = origin;
  if (data !== undefined) headers['content-type'] = 'application/json';
  return new Request(`https://example.test${path}`, { method, headers, body: data === undefined ? undefined : JSON.stringify(data) });
}
// handler(sql, args, kind) 반환값이 first/all/run 결과가 된다. 세션 조회는 owner 사용자로 응답한다.
function makeDb(handler = () => undefined) {
  const calls = [];
  return {
    calls,
    prepare(sql) {
      return { bind(...args) {
        const record = kind => { calls.push({ sql, args, kind }); };
        return {
          first: async () => { record('first'); if (sql.includes('FROM sessions JOIN users')) return { id: 'owner' }; return handler(sql, args, 'first'); },
          all: async () => { record('all'); const value = handler(sql, args, 'all'); return { results: value || [] }; },
          run: async () => { record('run'); const value = handler(sql, args, 'run'); return value || { meta: { changes: 1 } }; }
        };
      } };
    }
  };
}
const status = async promise => (await promise).status;

test('board schema helpers accept only known regions, uuids and clean text', async () => {
  const { validBoardRegion, validBoardId, cleanBody, parseCursor, validBizPlaceId } = await import(boardUrl);
  assert.equal(validBoardRegion(SIDO, DISTRICT), true);
  assert.equal(validBoardRegion(SIDO, '없는시'), false);
  assert.equal(validBoardRegion('서울특별시', '천안시'), false);
  assert.equal(validBoardRegion(undefined, undefined), false);
  assert.equal(validBoardId(POST_ID), true); assert.equal(validBoardId('not-an-id'), false); assert.equal(validBoardId('ABCDEF12-1111-4111-8111-111111111111'), false, 'ids are lowercase uuids');
  assert.equal(validBizPlaceId('biz:MA123'), true); assert.equal(validBizPlaceId('123'), false); assert.equal(validBizPlaceId('biz:'), false);
  assert.equal(cleanBody('  안녕하세요  \r\n\r\n\r\n\r\n좋아요  ', 50), '안녕하세요\n\n좋아요');
  assert.equal(cleanBody('   ', 50), null); assert.equal(cleanBody('가'.repeat(51), 50), null);
  assert.equal(cleanBody('a\u0007b', 50), null); assert.equal(cleanBody('a\u0000b', 50), null); assert.equal(cleanBody(123, 50), null);
  assert.deepEqual(parseCursor(''), { cursor: null });
  assert.deepEqual(parseCursor(`123:${POST_ID}`), { cursor: { createdAt: 123, id: POST_ID } });
  assert.deepEqual(parseCursor('abc'), { error: true });
});

test('post list is public, paginated and never exposes private account or record fields', async () => {
  const { onRequestGet } = await import(postsUrl);
  const rows = Array.from({ length: 21 }, (_, i) => ({ id: `${String(i).padStart(8, '0')}-1111-4111-8111-111111111111`, user_id: i === 0 ? 'owner' : 'someone', body: `추천 ${i}`, region_sido: SIDO, region_district: DISTRICT, post_no: 21 - i, view_count: 0, created_at: 1000 - i, place_id: i === 0 ? 'biz:MA1' : null, nickname: `닉${i}`, places_public: i === 1 ? 1 : 0, place_name: i === 0 ? '좋은 카페' : null, place_address: '주소', place_category: 'cafe', place_category_name: '카페', place_category_major: '음식', place_category_middle: '커피', place_category_version: 1, like_count: 2, comment_count: 3, liked: i === 0 ? 1 : 0 }));
  const db = makeDb((sql, args, kind) => (sql.startsWith('SELECT COUNT(*) AS n FROM board_posts') ? { n: 45 } : kind === 'all' ? rows.slice(0, 20) : undefined));
  const listPath = `/api/board/posts?sido=${encodeURIComponent(SIDO)}&district=${encodeURIComponent(DISTRICT)}`;
  assert.equal(await status(onRequestGet({ request: req('GET', '/api/board/posts?sido=x&district=y', undefined, { signed: false }), env: { DB: db } })), 400);
  const anonymous = await (await onRequestGet({ request: req('GET', listPath, undefined, { signed: false }), env: { DB: db } })).json();
  assert.equal(anonymous.posts.length, 20);
  assert.deepEqual([anonymous.total, anonymous.page, anonymous.pages, anonymous.pageSize], [45, 1, 3, 20]);
  assert.deepEqual(anonymous.posts[0].author, { id: null, nickname: '닉0' }, 'author id stays hidden unless the account is public');
  assert.deepEqual(anonymous.posts[1].author, { id: 'someone', nickname: '닉1' });
  assert.equal(anonymous.posts[0].placeName, '좋은 카페'); assert.equal(anonymous.posts[1].placeName, null);
  assert.equal(anonymous.posts[0].title, '추천 0', 'posts without a title fall back to the first body line');
  assert.equal(anonymous.posts[0].sido, SIDO); assert.equal(anonymous.posts[0].district, DISTRICT);
  assert.equal(anonymous.posts[0].likeCount, 2); assert.equal(anonymous.posts[0].viewCount, 0);
  assert.ok(!('body' in anonymous.posts[0]), 'the list never carries the full body');
  const serialized = JSON.stringify(anonymous);
  for (const secret of ['email', 'password', 'username', 'gender', 'note', 'tags', 'visit_date']) assert.ok(!serialized.includes(`"${secret}"`), `${secret} must not be returned`);
  const query = db.calls.find(c => c.sql.includes('FROM board_posts b')).sql;
  assert.ok(!/\bnote\b|\btags\b|visit_date|u\.email|u\.username/.test(query), 'list query selects no private columns');
  await onRequestGet({ request: req('GET', `${listPath}&page=3`, undefined, { signed: false }), env: { DB: db } });
  assert.match(db.calls.findLast(c => c.sql.includes('FROM board_posts b JOIN')).sql, /LIMIT 20 OFFSET 40/);
  const past = makeDb((sql, args, kind) => (sql.startsWith('SELECT COUNT(*)') ? { n: 45 } : []));
  const clamped = await (await onRequestGet({ request: req('GET', `${listPath}&page=99`, undefined, { signed: false }), env: { DB: past } })).json();
  assert.equal(clamped.page, 3, 'a page past the end shows the last page');
});

test('creating a post requires a session, a known region, clean text and respects the write limit', async () => {
  const { onRequestPost } = await import(postsUrl);
  const good = { sido: SIDO, district: DISTRICT, title: ' 제목 ', body: '  여기 정말 좋아요  ' };
  const run = (data, options, db = makeDb((sql, args, kind) => (sql.includes('COUNT(*)') ? { n: 0 } : undefined)), env = {}) => onRequestPost({ request: req('POST', '/api/board/posts', data, options), env: { DB: db, ...env } });
  assert.equal(await status(run(good, { signed: false })), 401);
  assert.equal(await status(run(good, { origin: 'https://evil.test' })), 400);
  assert.equal(await status(run({ ...good, district: '없는시' })), 400);
  assert.equal(await status(run({ ...good, body: '   ' })), 400);
  assert.equal(await status(run({ ...good, title: '  ' })), 400, 'a title is required');
  assert.equal(await status(run({ ...good, title: 'x'.repeat(61) })), 400);
  assert.equal(await status(run({ ...good, body: 'x'.repeat(501) })), 400);
  assert.equal(await status(run({ ...good, body: 'a\u0001b' })), 400);
  assert.equal(await status(run({ ...good, placeId: '12345' })), 400);
  const limited = makeDb((sql) => (sql.includes('COUNT(*)') ? { n: 5 } : undefined));
  assert.equal(await status(run(good, undefined, limited)), 429);
  assert.ok(!limited.calls.some(c => c.sql.startsWith('INSERT INTO board_posts')), 'limited requests write nothing');
  const db = makeDb((sql) => (sql.includes('COUNT(*)') ? { n: 4 } : undefined));
  const response = await run({ ...good, userId: 'attacker', user_id: 'attacker' }, undefined, db);
  assert.equal(response.status, 201);
  const insert = db.calls.find(c => c.sql.startsWith('INSERT INTO board_posts'));
  assert.equal(insert.args[1], 'owner', 'author always comes from the session, never from the body');
  assert.deepEqual(insert.args.slice(2, 7), [SIDO, DISTRICT, '제목', '여기 정말 좋아요', null]);
  assert.match(insert.sql, /COALESCE\(MAX\(post_no\), 0\) \+ 1/, 'post numbers continue from the largest one');
  assert.match((await response.json()).id, /^[0-9a-f-]{36}$/);
});

test('attaching a place reuses saved places and rejects unverifiable ones', async () => {
  const { onRequestPost } = await import(postsUrl);
  const data = { sido: SIDO, district: DISTRICT, title: '제목', body: '추천해요', placeId: 'biz:MA123' };
  const known = makeDb((sql) => (sql.includes('COUNT(*)') ? { n: 0 } : sql.includes('FROM public_places') ? { id: 'biz:MA123', category: 'cafe' } : undefined));
  assert.equal(await status(onRequestPost({ request: req('POST', '/api/board/posts', data), env: { DB: known } })), 201);
  assert.equal(known.calls.find(c => c.sql.startsWith('INSERT INTO board_posts')).args[6], 'biz:MA123');
  assert.ok(!known.calls.some(c => c.sql.includes('INSERT OR IGNORE INTO public_places')), 'a saved place needs no lookup');
  const unknown = makeDb((sql) => (sql.includes('COUNT(*)') ? { n: 0 } : undefined));
  const response = await onRequestPost({ request: req('POST', '/api/board/posts', data), env: { DB: unknown } });
  assert.equal(response.status, 502, 'without the public-data service the unknown place cannot be verified');
  assert.ok(!unknown.calls.some(c => c.sql.startsWith('INSERT INTO board_posts')), 'no post is stored for an unverified place');
});

test('deleting a post is limited to its author', async () => {
  const { onRequestDelete } = await import(postsUrl);
  const del = (path, options, db) => onRequestDelete({ request: req('DELETE', path, undefined, options), env: { DB: db } });
  assert.equal(await status(del(`/api/board/posts?id=${POST_ID}`, { origin: null }, makeDb())), 403);
  assert.equal(await status(del(`/api/board/posts?id=${POST_ID}`, { signed: false }, makeDb())), 401);
  assert.equal(await status(del('/api/board/posts?id=nope', {}, makeDb())), 400);
  assert.equal(await status(del(`/api/board/posts?id=${POST_ID}`, {}, makeDb((sql, args, kind) => (kind === 'run' ? { meta: { changes: 0 } } : undefined)))), 404);
  const db = makeDb();
  assert.equal(await status(del(`/api/board/posts?id=${POST_ID}`, {}, db)), 200);
  const call = db.calls.find(c => c.sql.startsWith('DELETE FROM board_posts'));
  assert.match(call.sql, /WHERE id = \? AND user_id = \?/);
  assert.deepEqual(call.args, [POST_ID, 'owner']);
});

test('comments are public to read and need a session, a real post and the write limit to create', async () => {
  const { onRequestGet, onRequestPost, onRequestDelete } = await import(commentsUrl);
  assert.equal(await status(onRequestGet({ request: req('GET', '/api/board/comments?postId=bad', undefined, { signed: false }), env: { DB: makeDb() } })), 400);
  const rows = Array.from({ length: 51 }, (_, i) => ({ id: `${String(i).padStart(8, '0')}-3333-4333-8333-333333333333`, user_id: i === 0 ? 'owner' : 'x', body: `댓글 ${i}`, created_at: 10 + i, nickname: `닉${i}`, places_public: 0 }));
  const readDb = makeDb((sql, args, kind) => (kind === 'all' ? rows : undefined));
  const list = await (await onRequestGet({ request: req('GET', `/api/board/comments?postId=${POST_ID}`), env: { DB: readDb } })).json();
  assert.equal(list.comments.length, 50); assert.equal(list.hasMore, true); assert.equal(list.comments[0].mine, true); assert.equal(list.comments[1].mine, false);
  assert.deepEqual(Object.keys(list.comments[0].author).sort(), ['id', 'nickname']);
  const create = (data, options, db) => onRequestPost({ request: req('POST', '/api/board/comments', data, options), env: { DB: db } });
  const free = () => makeDb((sql) => (sql.includes('COUNT(*)') ? { n: 0 } : sql.includes('FROM board_posts') ? { id: POST_ID } : undefined));
  assert.equal(await status(create({ postId: POST_ID, body: '좋아요' }, { signed: false }, free())), 401);
  assert.equal(await status(create({ postId: 'bad', body: '좋아요' }, {}, free())), 400);
  assert.equal(await status(create({ postId: POST_ID, body: ' ' }, {}, free())), 400);
  assert.equal(await status(create({ postId: POST_ID, body: 'x'.repeat(301) }, {}, free())), 400);
  assert.equal(await status(create({ postId: POST_ID, body: '좋아요' }, {}, makeDb((sql) => (sql.includes('COUNT(*)') ? { n: 10 } : { id: POST_ID })))), 429);
  assert.equal(await status(create({ postId: POST_ID, body: '좋아요' }, {}, makeDb((sql) => (sql.includes('COUNT(*)') ? { n: 0 } : undefined)))), 404, 'unknown post');
  const db = free();
  assert.equal(await status(create({ postId: POST_ID, body: ' 좋아요 ', userId: 'attacker' }, {}, db)), 201);
  const insert = db.calls.find(c => c.sql.startsWith('INSERT INTO board_comments'));
  assert.deepEqual([insert.args[1], insert.args[2], insert.args[3]], [POST_ID, 'owner', '좋아요']);
  const del = makeDb();
  assert.equal(await status(onRequestDelete({ request: req('DELETE', `/api/board/comments?id=${OTHER_ID}`), env: { DB: del } })), 200);
  assert.match(del.calls.find(c => c.sql.startsWith('DELETE FROM board_comments')).sql, /WHERE id = \? AND user_id = \?/);
  assert.equal(await status(onRequestDelete({ request: req('DELETE', `/api/board/comments?id=${OTHER_ID}`), env: { DB: makeDb((s, a, kind) => (kind === 'run' ? { meta: { changes: 0 } } : undefined)) } })), 404);
  assert.equal(await status(onRequestDelete({ request: req('DELETE', `/api/board/comments?id=${OTHER_ID}`, undefined, { origin: null }), env: { DB: makeDb() } })), 403);
});

test('likes toggle once per user and report the new count', async () => {
  const { onRequestPost } = await import(likesUrl);
  const like = (data, options, db) => onRequestPost({ request: req('POST', '/api/board/likes', data, options), env: { DB: db } });
  const exists = (extra) => makeDb((sql, args, kind) => (sql.includes('FROM board_posts') ? { id: POST_ID } : sql.includes('COUNT(*)') ? { n: 3 } : extra?.(sql, args, kind)));
  assert.equal(await status(like({ postId: POST_ID, liked: true }, { signed: false }, exists())), 401);
  assert.equal(await status(like({ postId: POST_ID, liked: 'yes' }, {}, exists())), 400);
  assert.equal(await status(like({ postId: 'bad', liked: true }, {}, exists())), 400);
  assert.equal(await status(like({ postId: POST_ID, liked: true }, {}, makeDb())), 404);
  const db = exists();
  const on = await like({ postId: POST_ID, liked: true }, {}, db);
  assert.deepEqual(await on.json(), { ok: true, liked: true, likeCount: 3 });
  const insert = db.calls.find(c => c.sql.startsWith('INSERT INTO board_likes'));
  assert.match(insert.sql, /ON CONFLICT\(post_id, user_id\) DO NOTHING/); assert.deepEqual(insert.args.slice(0, 2), [POST_ID, 'owner']);
  const off = exists();
  await like({ postId: POST_ID, liked: false }, {}, off);
  assert.deepEqual(off.calls.find(c => c.sql.startsWith('DELETE FROM board_likes')).args, [POST_ID, 'owner']);
});

test('reports are recorded once per reporter, never against yourself, and hide nothing', async () => {
  const { onRequestPost } = await import(reportsUrl);
  const report = (data, options, db) => onRequestPost({ request: req('POST', '/api/board/reports', data, options), env: { DB: db } });
  const data = { targetType: 'post', targetId: POST_ID, reason: 'spam' };
  const base = (target = { user_id: 'someone' }, changes = 1) => makeDb((sql, args, kind) => (sql.includes('COUNT(*)') ? { n: 0 } : kind === 'first' ? target : kind === 'run' ? { meta: { changes } } : undefined));
  assert.equal(await status(report(data, { signed: false }, base())), 401);
  assert.equal(await status(report({ ...data, reason: 'bad' }, {}, base())), 400);
  assert.equal(await status(report({ ...data, targetType: 'user' }, {}, base())), 400);
  assert.equal(await status(report({ ...data, targetType: '__proto__' }, {}, base())), 400);
  assert.equal(await status(report({ ...data, targetId: 'x' }, {}, base())), 400);
  assert.equal(await status(report(data, {}, makeDb((sql) => (sql.includes('COUNT(*)') ? { n: 20 } : undefined)))), 429);
  assert.equal(await status(report(data, {}, makeDb((sql) => (sql.includes('COUNT(*)') ? { n: 0 } : undefined)))), 404);
  assert.equal(await status(report(data, {}, base({ user_id: 'owner' }))), 400, 'cannot report your own post');
  assert.equal(await status(report(data, {}, base(undefined, 0))), 409, 'duplicate report');
  const db = base();
  assert.equal(await status(report({ ...data, targetType: 'comment', reason: 'privacy' }, {}, db)), 201);
  const insert = db.calls.find(c => c.sql.startsWith('INSERT INTO board_reports'));
  assert.equal(insert.args[1], 'comment'); assert.equal(insert.args[3], 'owner'); assert.equal(insert.args[4], 'privacy');
  assert.match(db.calls.find(c => c.sql.startsWith('SELECT user_id FROM board_comments')).sql, /board_comments/);
  assert.ok(!db.calls.some(c => /UPDATE|DELETE/.test(c.sql)), 'a report never hides or deletes content');
});

test('every board route answers 503 when the database binding is missing', async () => {
  for (const [path, method] of [[postsUrl, 'onRequestGet'], [postsUrl, 'onRequestPost'], [postsUrl, 'onRequestDelete'], [commentsUrl, 'onRequestGet'], [commentsUrl, 'onRequestPost'], [commentsUrl, 'onRequestDelete'], [likesUrl, 'onRequestPost'], [reportsUrl, 'onRequestPost']]) {
    const handler = (await import(path))[method];
    assert.equal(await status(handler({ request: req(method.replace('onRequest', '').toUpperCase(), '/api/board/x', method === 'onRequestGet' || method === 'onRequestDelete' ? undefined : {}), env: {} })), 503, `${method} without DB`);
  }
});

test('the post list can show every region or one province, and rejects unknown ones', async () => {
  const { onRequestGet } = await import(postsUrl);
  const db = makeDb(() => []);
  const get = path => onRequestGet({ request: req('GET', path, undefined, { signed: false }), env: { DB: db } });
  assert.equal(await status(get('/api/board/posts')), 200);
  const all = db.calls.findLast(c => c.sql.includes('FROM board_posts b'));
  assert.doesNotMatch(all.sql, /region_sido = \?/, 'no region filter for the whole board');
  assert.equal(await status(get(`/api/board/posts?sido=${encodeURIComponent(SIDO)}`)), 200);
  const province = db.calls.findLast(c => c.sql.includes('FROM board_posts b'));
  assert.match(province.sql, /b\.region_sido = \?/); assert.doesNotMatch(province.sql, /region_district = \?/);
  assert.deepEqual(province.args, [SIDO]);
  assert.equal(await status(get('/api/board/posts?sido=%EC%97%86%EB%8A%94%EB%8F%84')), 400);
  assert.equal(await status(get(`/api/board/posts?district=${encodeURIComponent(DISTRICT)}`)), 400, 'a district needs its province');
});

test('reading one post counts a view and returns its body', async () => {
  const { onRequestGet } = await import(postsUrl);
  const row = { id: POST_ID, user_id: 'owner', post_no: 7, title: '제목', body: '본문', region_sido: SIDO, region_district: DISTRICT, view_count: 4, created_at: 10, place_id: null, nickname: '닉', places_public: 0, like_count: 1, comment_count: 2, liked: 1 };
  const db = makeDb((sql, args, kind) => (sql.startsWith('SELECT b.id') ? row : undefined));
  const data = await (await onRequestGet({ request: req('GET', `/api/board/posts?id=${POST_ID}`), env: { DB: db } })).json();
  assert.ok(db.calls.some(c => c.sql.startsWith('UPDATE board_posts SET view_count = view_count + 1') && c.args[0] === POST_ID));
  assert.equal(data.post.no, 7); assert.equal(data.post.body, '본문'); assert.equal(data.post.mine, true); assert.equal(data.post.liked, true);
  const missing = makeDb((sql, args, kind) => (kind === 'run' ? { meta: { changes: 0 } } : undefined));
  assert.equal(await status(onRequestGet({ request: req('GET', `/api/board/posts?id=${POST_ID}`), env: { DB: missing } })), 404);
  assert.equal(await status(onRequestGet({ request: req('GET', '/api/board/posts?id=bad'), env: { DB: missing } })), 400);
});

test('the list can be searched by title and sorted, and bad input is rejected', async () => {
  const { onRequestGet } = await import(postsUrl);
  const db = makeDb((sql) => (sql.startsWith('SELECT COUNT(*)') ? { n: 0 } : []));
  const get = query => onRequestGet({ request: req('GET', `/api/board/posts${query}`, undefined, { signed: false }), env: { DB: db } });
  assert.equal(await status(get('?q=%EC%B9%B4%ED%8E%98&sort=likes')), 200);
  const searched = db.calls.findLast(c => c.sql.includes('FROM board_posts b JOIN'));
  assert.match(searched.sql, /LIKE \? ESCAPE/); assert.match(searched.sql, /ORDER BY like_count DESC/);
  assert.deepEqual(searched.args, ['%카페%']);
  await get('?q=50%25_off');
  assert.deepEqual(db.calls.findLast(c => c.sql.includes('FROM board_posts b JOIN')).args, ['%50\\%\\_off%'], 'LIKE wildcards in the search text are escaped');
  await get('?sort=views'); assert.match(db.calls.findLast(c => c.sql.includes('FROM board_posts b JOIN')).sql, /ORDER BY b\.view_count DESC, b\.post_no DESC/);
  assert.equal(await status(get('?sort=title%3B--')), 400, 'sort accepts only known names');
  assert.equal(await status(get('?sort=toString')), 400);
  assert.equal(await status(get(`?q=${'x'.repeat(41)}`)), 400);
  assert.equal(await status(get('?page=0')), 400); assert.equal(await status(get('?page=abc')), 400);
});

test('editing a post is limited to its author and changes only title and body', async () => {
  const { onRequestPatch } = await import(postsUrl);
  const patch = (data, options, db = makeDb()) => onRequestPatch({ request: req('PATCH', '/api/board/posts', data, options), env: { DB: db } });
  const good = { id: POST_ID, title: ' 새 제목 ', body: ' 새 본문 ' };
  assert.equal(await status(patch(good, { signed: false })), 401);
  assert.equal(await status(patch(good, { origin: 'https://evil.test' })), 400);
  assert.equal(await status(patch({ ...good, id: 'bad' })), 400);
  assert.equal(await status(patch({ ...good, title: '  ' })), 400);
  assert.equal(await status(patch({ ...good, body: '' })), 400);
  assert.equal(await status(patch({ ...good, body: 'x'.repeat(501) })), 400);
  assert.equal(await status(patch(good, undefined, makeDb((sql, args, kind) => (kind === 'run' ? { meta: { changes: 0 } } : undefined)))), 404, 'someone else\'s post is not found');
  const db = makeDb();
  assert.equal(await status(patch({ ...good, userId: 'attacker', sido: '서울특별시' }, undefined, db)), 200);
  const call = db.calls.find(c => c.sql.startsWith('UPDATE board_posts SET title'));
  assert.match(call.sql, /WHERE id = \? AND user_id = \?/); assert.doesNotMatch(call.sql, /region|place_id|view_count|post_no|created_at =/);
  assert.deepEqual([call.args[0], call.args[1], call.args[3], call.args[4]], ['새 제목', '새 본문', POST_ID, 'owner']);
});
