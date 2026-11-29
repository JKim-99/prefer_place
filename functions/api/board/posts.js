import { json, readBody, sameOrigin } from '../../../lib/server/auth.js';
import { currentUser } from '../../../lib/server/place-auth.js';
import { categoryFromFields } from '../../../lib/place-category-map.js';
import { ensurePublicPlace } from '../../../lib/server/place-ensure.js';
import { LIMITS, PAGE_SIZE, POST_MAX, authorOf, cleanBody, noDatabase, overLimit, parseCursor, validBizPlaceId, validBoardId, validBoardRegion } from '../../../lib/server/board.js';

// 공개 목록: 로그인하지 않아도 읽을 수 있고, 메모·태그·방문 날짜 등 개인 기록은 포함하지 않는다.
export async function onRequestGet({ request, env }) {
  if (!env.DB) return json(noDatabase(), 503);
  const url = new URL(request.url), sido = url.searchParams.get('sido') || '', district = url.searchParams.get('district') || '';
  if (!validBoardRegion(sido, district)) return json({ error: '지역을 확인해 주세요.' }, 400);
  const { cursor, error } = parseCursor(url.searchParams.get('cursor'));
  if (error) return json({ error: '목록 위치를 확인해 주세요.' }, 400);
  const user = await currentUser(request, env.DB);
  const whereCursor = cursor ? ' AND (b.created_at < ? OR (b.created_at = ? AND b.id < ?))' : '';
  const bindings = [user?.id || '', sido, district];
  if (cursor) bindings.push(cursor.createdAt, cursor.createdAt, cursor.id);
  const rows = (await env.DB.prepare(`SELECT b.id, b.user_id, b.body, b.created_at, b.place_id, u.nickname, u.places_public,
    p.name AS place_name, p.address AS place_address, p.category AS place_category, p.category_name AS place_category_name, p.category_major AS place_category_major, p.category_middle AS place_category_middle, p.category_version AS place_category_version,
    (SELECT COUNT(*) FROM board_likes l WHERE l.post_id = b.id) AS like_count,
    (SELECT COUNT(*) FROM board_comments c WHERE c.post_id = b.id) AS comment_count,
    EXISTS(SELECT 1 FROM board_likes l2 WHERE l2.post_id = b.id AND l2.user_id = ?) AS liked
    FROM board_posts b JOIN users u ON u.id = b.user_id LEFT JOIN public_places p ON p.id = b.place_id
    WHERE b.region_sido = ? AND b.region_district = ?${whereCursor}
    ORDER BY b.created_at DESC, b.id DESC LIMIT ${PAGE_SIZE + 1}`).bind(...bindings).all()).results || [];
  const hasMore = rows.length > PAGE_SIZE, page = rows.slice(0, PAGE_SIZE), last = page[page.length - 1];
  return json({
    posts: page.map(row => ({
      id: row.id, body: row.body, createdAt: row.created_at, author: authorOf(row), mine: !!user && user.id === row.user_id,
      place: row.place_id && row.place_name ? { id: row.place_id, name: row.place_name, address: row.place_address || '', category: categoryFromFields({ category: row.place_category, category_major: row.place_category_major, category_middle: row.place_category_middle, category_name: row.place_category_name, category_version: row.place_category_version }), categoryName: row.place_category_name || '' } : null,
      likeCount: Number(row.like_count || 0), commentCount: Number(row.comment_count || 0), liked: !!row.liked
    })),
    hasMore, nextCursor: hasMore ? `${last.created_at}:${last.id}` : null
  });
}

export async function onRequestPost({ request, env }) {
  if (!env.DB) return json(noDatabase(), 503);
  const body = await readBody(request, 4096); if (!body) return json({ error: '올바른 요청이 아닙니다.' }, 400);
  const user = await currentUser(request, env.DB); if (!user) return json({ error: '로그인이 필요합니다.' }, 401);
  const { sido, district } = body;
  if (!validBoardRegion(sido, district)) return json({ error: '지역을 확인해 주세요.' }, 400);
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
  await env.DB.prepare('INSERT INTO board_posts (id, user_id, region_sido, region_district, body, place_id, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)').bind(id, user.id, sido, district, text, placeId, Math.floor(Date.now() / 1000)).run();
  return json({ ok: true, id }, 201);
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
