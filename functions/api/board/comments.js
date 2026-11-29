import { json, readBody, sameOrigin } from '../../../lib/server/auth.js';
import { currentUser } from '../../../lib/server/place-auth.js';
import { COMMENT_MAX, COMMENT_PAGE_SIZE, LIMITS, authorOf, cleanBody, noDatabase, overLimit, parseCursor, validBoardId } from '../../../lib/server/board.js';

// 글 하나의 댓글을 오래된 순으로 읽습니다(로그인 불필요).
export async function onRequestGet({ request, env }) {
  if (!env.DB) return json(noDatabase(), 503);
  const url = new URL(request.url), postId = url.searchParams.get('postId') || '';
  if (!validBoardId(postId)) return json({ error: '글을 확인해 주세요.' }, 400);
  const { cursor, error } = parseCursor(url.searchParams.get('cursor'));
  if (error) return json({ error: '목록 위치를 확인해 주세요.' }, 400);
  const user = await currentUser(request, env.DB);
  const whereCursor = cursor ? ' AND (c.created_at > ? OR (c.created_at = ? AND c.id > ?))' : '';
  const bindings = [postId];
  if (cursor) bindings.push(cursor.createdAt, cursor.createdAt, cursor.id);
  const rows = (await env.DB.prepare(`SELECT c.id, c.user_id, c.body, c.created_at, u.nickname, u.places_public FROM board_comments c JOIN users u ON u.id = c.user_id WHERE c.post_id = ?${whereCursor} ORDER BY c.created_at ASC, c.id ASC LIMIT ${COMMENT_PAGE_SIZE + 1}`).bind(...bindings).all()).results || [];
  const hasMore = rows.length > COMMENT_PAGE_SIZE, page = rows.slice(0, COMMENT_PAGE_SIZE), last = page[page.length - 1];
  return json({
    comments: page.map(row => ({ id: row.id, body: row.body, createdAt: row.created_at, author: authorOf(row), mine: !!user && user.id === row.user_id })),
    hasMore, nextCursor: hasMore ? `${last.created_at}:${last.id}` : null
  });
}

export async function onRequestPost({ request, env }) {
  if (!env.DB) return json(noDatabase(), 503);
  const body = await readBody(request, 2048); if (!body) return json({ error: '올바른 요청이 아닙니다.' }, 400);
  const user = await currentUser(request, env.DB); if (!user) return json({ error: '로그인이 필요합니다.' }, 401);
  if (!validBoardId(body.postId)) return json({ error: '글을 확인해 주세요.' }, 400);
  const text = cleanBody(body.body, COMMENT_MAX);
  if (!text) return json({ error: `댓글을 1~${COMMENT_MAX}자로 입력해 주세요.` }, 400);
  if (await overLimit(env.DB, 'board_comments', user.id, LIMITS.comment)) return json({ error: '댓글을 너무 자주 달고 있어요. 잠시 후 다시 시도해 주세요.' }, 429);
  if (!(await env.DB.prepare('SELECT id FROM board_posts WHERE id = ?').bind(body.postId).first())) return json({ error: '글을 찾을 수 없습니다.' }, 404);
  const id = crypto.randomUUID();
  await env.DB.prepare('INSERT INTO board_comments (id, post_id, user_id, body, created_at) VALUES (?, ?, ?, ?, ?)').bind(id, body.postId, user.id, text, Math.floor(Date.now() / 1000)).run();
  return json({ ok: true, id }, 201);
}

export async function onRequestDelete({ request, env }) {
  if (!env.DB) return json(noDatabase(), 503);
  if (!sameOrigin(request)) return json({ error: '올바른 요청이 아닙니다.' }, 403);
  const user = await currentUser(request, env.DB); if (!user) return json({ error: '로그인이 필요합니다.' }, 401);
  const id = new URL(request.url).searchParams.get('id') || ''; if (!validBoardId(id)) return json({ error: '댓글을 확인해 주세요.' }, 400);
  const result = await env.DB.prepare('DELETE FROM board_comments WHERE id = ? AND user_id = ?').bind(id, user.id).run();
  if (!result.meta.changes) return json({ error: '댓글을 찾을 수 없습니다.' }, 404);
  return json({ ok: true });
}
