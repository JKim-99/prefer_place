import { json, readBody } from '../../../lib/server/auth.js';
import { currentUser } from '../../../lib/server/place-auth.js';
import { noDatabase, validBoardId } from '../../../lib/server/board.js';

// 공감을 켜거나 끕니다. 같은 사용자가 같은 글에 여러 번 공감해도 한 번만 기록됩니다.
export async function onRequestPost({ request, env }) {
  if (!env.DB) return json(noDatabase(), 503);
  const body = await readBody(request, 512); if (!body) return json({ error: '올바른 요청이 아닙니다.' }, 400);
  const user = await currentUser(request, env.DB); if (!user) return json({ error: '로그인이 필요합니다.' }, 401);
  if (!validBoardId(body.postId) || typeof body.liked !== 'boolean') return json({ error: '요청을 확인해 주세요.' }, 400);
  if (!(await env.DB.prepare('SELECT id FROM board_posts WHERE id = ?').bind(body.postId).first())) return json({ error: '글을 찾을 수 없습니다.' }, 404);
  if (body.liked) await env.DB.prepare('INSERT INTO board_likes (post_id, user_id, created_at) VALUES (?, ?, ?) ON CONFLICT(post_id, user_id) DO NOTHING').bind(body.postId, user.id, Math.floor(Date.now() / 1000)).run();
  else await env.DB.prepare('DELETE FROM board_likes WHERE post_id = ? AND user_id = ?').bind(body.postId, user.id).run();
  const count = await env.DB.prepare('SELECT COUNT(*) AS n FROM board_likes WHERE post_id = ?').bind(body.postId).first();
  return json({ ok: true, liked: body.liked, likeCount: Number(count?.n || 0) });
}
