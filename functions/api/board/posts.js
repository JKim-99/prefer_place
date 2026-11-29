import { json, readBody, sameOrigin } from '../../../lib/server/auth.js';
import { currentUser } from '../../../lib/server/place-auth.js';
import { categoryFromFields } from '../../../lib/place-category-map.js';
import { ensurePublicPlace } from '../../../lib/server/place-ensure.js';
import { LIMITS, PAGE_SIZE, POST_MAX, SORTS, authorOf, boardFilter, cleanBody, cleanSearch, cleanTitle, likePattern, noDatabase, overLimit, parsePage, validBizPlaceId, validBoardId, validBoardRegion } from '../../../lib/server/board.js';

// 제목이 없는 예전 글은 본문 첫 줄(최대 60자)을 제목으로 보여 줍니다.
const titleOf = row => row.title || String(row.body || '').split('\n')[0].slice(0, 60);
const placeOf = row => (row.place_id && row.place_name ? { id: row.place_id, name: row.place_name, address: row.place_address || '', category: categoryFromFields({ category: row.place_category, category_major: row.place_category_major, category_middle: row.place_category_middle, category_name: row.place_category_name, category_version: row.place_category_version }), categoryName: row.place_category_name || '' } : null);
const PLACE_COLUMNS = 'p.name AS place_name, p.address AS place_address, p.category AS place_category, p.category_name AS place_category_name, p.category_major AS place_category_major, p.category_middle AS place_category_middle, p.category_version AS place_category_version';
const COUNT_COLUMNS = `(SELECT COUNT(*) FROM board_likes l WHERE l.post_id = b.id) AS like_count,
    (SELECT COUNT(*) FROM board_comments c WHERE c.post_id = b.id) AS comment_count`;

// 글 하나(상세): 조회수를 1 올리고 본문을 함께 돌려줍니다.
async function readPost(request, env, id) {
  if (!validBoardId(id)) return json({ error: '글을 확인해 주세요.' }, 400);
  const user = await currentUser(request, env.DB);
  const updated = await env.DB.prepare('UPDATE board_posts SET view_count = view_count + 1 WHERE id = ?').bind(id).run();
  if (!updated.meta.changes) return json({ error: '글을 찾을 수 없습니다.' }, 404);
  const row = await env.DB.prepare(`SELECT b.id, b.user_id, b.post_no, b.title, b.body, b.region_sido, b.region_district, b.view_count, b.created_at, b.updated_at, b.place_id, u.nickname, u.places_public, ${PLACE_COLUMNS}, ${COUNT_COLUMNS},
    EXISTS(SELECT 1 FROM board_likes l2 WHERE l2.post_id = b.id AND l2.user_id = ?) AS liked
    FROM board_posts b JOIN users u ON u.id = b.user_id LEFT JOIN public_places p ON p.id = b.place_id WHERE b.id = ?`).bind(user?.id || '', id).first();
  if (!row) return json({ error: '글을 찾을 수 없습니다.' }, 404);
  return json({ post: {
    id: row.id, no: row.post_no, title: titleOf(row), body: row.body, sido: row.region_sido, district: row.region_district, createdAt: row.created_at, updatedAt: row.updated_at || null,
    author: authorOf(row), mine: !!user && user.id === row.user_id, place: placeOf(row),
    viewCount: Number(row.view_count || 0), likeCount: Number(row.like_count || 0), commentCount: Number(row.comment_count || 0), liked: !!row.liked
  } });
}

// 공개 목록: 로그인하지 않아도 읽을 수 있고, 메모·태그·방문 날짜 등 개인 기록은 포함하지 않는다.
// 지역을 주지 않으면 전체, 시·도만 주면 시·도 전체, 둘 다 주면 시·군·구 목록입니다. 목록에는 본문을 넣지 않습니다.
// q=제목 검색, sort=latest|likes|views, page=1부터의 페이지 번호. ?id=<글 id>이면 글 하나를 읽습니다(조회수 증가).
export async function onRequestGet({ request, env }) {
  if (!env.DB) return json(noDatabase(), 503);
  const url = new URL(request.url);
  if (url.searchParams.has('id')) return readPost(request, env, url.searchParams.get('id') || '');
  const filter = boardFilter(url.searchParams.get('sido') || '', url.searchParams.get('district') || '');
  if (!filter) return json({ error: '지역을 확인해 주세요.' }, 400);
  const search = cleanSearch(url.searchParams.get('q'));
  if (search === null) return json({ error: '검색어는 40자 이하로 입력해 주세요.' }, 400);
  const sortName = url.searchParams.get('sort') || 'latest';
  if (!Object.hasOwn(SORTS, sortName)) return json({ error: '정렬을 확인해 주세요.' }, 400);
  const page = parsePage(url.searchParams.get('page'));
  if (page === null) return json({ error: '페이지를 확인해 주세요.' }, 400);
  const where = [], bindings = [];
  if (filter.scope !== 'all') { where.push('b.region_sido = ?'); bindings.push(filter.sido); }
  if (filter.scope === 'district') { where.push('b.region_district = ?'); bindings.push(filter.district); }
  if (search) { where.push("COALESCE(b.title, substr(b.body, 1, 60)) LIKE ? ESCAPE '\\'"); bindings.push(likePattern(search)); }
  const whereSql = where.length ? `WHERE ${where.join(' AND ')}` : '';
  const total = Number((await env.DB.prepare(`SELECT COUNT(*) AS n FROM board_posts b ${whereSql}`).bind(...bindings).first())?.n || 0);
  const pages = Math.max(1, Math.ceil(total / PAGE_SIZE)), current = Math.min(page, pages);
  const rows = (await env.DB.prepare(`SELECT b.id, b.user_id, b.post_no, b.title, substr(b.body, 1, 80) AS body, b.region_sido, b.region_district, b.view_count, b.created_at, b.place_id, u.nickname, u.places_public, p.name AS place_name, ${COUNT_COLUMNS}
    FROM board_posts b JOIN users u ON u.id = b.user_id LEFT JOIN public_places p ON p.id = b.place_id
    ${whereSql}
    ORDER BY ${SORTS[sortName]} LIMIT ${PAGE_SIZE} OFFSET ${(current - 1) * PAGE_SIZE}`).bind(...bindings).all()).results || [];
  return json({
    posts: rows.map(row => ({
      id: row.id, no: row.post_no, title: titleOf(row), sido: row.region_sido, district: row.region_district, createdAt: row.created_at,
      author: authorOf(row), placeName: row.place_id && row.place_name ? row.place_name : null,
      viewCount: Number(row.view_count || 0), likeCount: Number(row.like_count || 0), commentCount: Number(row.comment_count || 0)
    })),
    total, page: current, pages, pageSize: PAGE_SIZE
  });
}

export async function onRequestPost({ request, env }) {
  if (!env.DB) return json(noDatabase(), 503);
  const body = await readBody(request, 4096); if (!body) return json({ error: '올바른 요청이 아닙니다.' }, 400);
  const user = await currentUser(request, env.DB); if (!user) return json({ error: '로그인이 필요합니다.' }, 401);
  const { sido, district } = body;
  if (!validBoardRegion(sido, district)) return json({ error: '지역을 확인해 주세요.' }, 400);
  const title = cleanTitle(body.title);
  if (!title) return json({ error: '제목을 1~60자로 입력해 주세요.' }, 400);
  const text = cleanBody(body.body, POST_MAX);
  if (!text) return json({ error: `내용을 1~${POST_MAX}자로 입력해 주세요.` }, 400);
  const placeId = body.placeId === undefined || body.placeId === null || body.placeId === '' ? null : body.placeId;
  if (placeId !== null && !validBizPlaceId(placeId)) return json({ error: '장소 정보를 확인해 주세요.' }, 400);
  if (await overLimit(env.DB, 'board_posts', user.id, LIMITS.post)) return json({ error: '글을 너무 자주 올리고 있어요. 잠시 후 다시 시도해 주세요.' }, 429);
  if (placeId) {
    try { await ensurePublicPlace(env, placeId, sido, district); }
    catch (error) { return json({ error: error.message }, 502); }
  }
  const id = crypto.randomUUID();
  // 글 번호는 지금까지의 가장 큰 번호 + 1입니다. 동시에 같은 번호가 나오면 고유 인덱스가 막으므로 한 번 더 시도합니다.
  const insert = () => env.DB.prepare('INSERT INTO board_posts (id, user_id, region_sido, region_district, title, body, place_id, created_at, post_no) SELECT ?, ?, ?, ?, ?, ?, ?, ?, COALESCE(MAX(post_no), 0) + 1 FROM board_posts').bind(id, user.id, sido, district, title, text, placeId, Math.floor(Date.now() / 1000)).run();
  try { await insert(); }
  catch (error) { if (!/UNIQUE/i.test(String(error?.message))) throw error; await insert(); }
  return json({ ok: true, id }, 201);
}

// 글 수정: 작성자만 제목·본문을 바꿉니다. 지역·장소·번호·작성 시각·조회수·추천은 바뀔 수 없습니다.
export async function onRequestPatch({ request, env }) {
  if (!env.DB) return json(noDatabase(), 503);
  const body = await readBody(request, 4096); if (!body) return json({ error: '올바른 요청이 아닙니다.' }, 400);
  const user = await currentUser(request, env.DB); if (!user) return json({ error: '로그인이 필요합니다.' }, 401);
  if (!validBoardId(body.id)) return json({ error: '글을 확인해 주세요.' }, 400);
  const title = cleanTitle(body.title);
  if (!title) return json({ error: '제목을 1~60자로 입력해 주세요.' }, 400);
  const text = cleanBody(body.body, POST_MAX);
  if (!text) return json({ error: `내용을 1~${POST_MAX}자로 입력해 주세요.` }, 400);
  const result = await env.DB.prepare('UPDATE board_posts SET title = ?, body = ?, updated_at = ? WHERE id = ? AND user_id = ?').bind(title, text, Math.floor(Date.now() / 1000), body.id, user.id).run();
  if (!result.meta.changes) return json({ error: '글을 찾을 수 없습니다.' }, 404);
  return json({ ok: true });
}

export async function onRequestDelete({ request, env }) {
  if (!env.DB) return json(noDatabase(), 503);
  if (!sameOrigin(request)) return json({ error: '올바른 요청이 아닙니다.' }, 403);
  const user = await currentUser(request, env.DB); if (!user) return json({ error: '로그인이 필요합니다.' }, 401);
  const id = new URL(request.url).searchParams.get('id') || ''; if (!validBoardId(id)) return json({ error: '글을 확인해 주세요.' }, 400);
  const result = await env.DB.prepare('DELETE FROM board_posts WHERE id = ? AND user_id = ?').bind(id, user.id).run();
  if (!result.meta.changes) return json({ error: '글을 찾을 수 없습니다.' }, 404);
  return json({ ok: true });
}
