import { json, readBody } from '../../../lib/server/auth.js';
import { currentUser } from '../../../lib/server/place-auth.js';
import { LIMITS, REPORT_REASONS, noDatabase, overLimit, validBoardId } from '../../../lib/server/board.js';

const TARGETS = { post: 'SELECT user_id FROM board_posts WHERE id = ?', comment: 'SELECT user_id FROM board_comments WHERE id = ?' };

// 신고는 기록만 합니다. 글을 숨기거나 삭제하지 않으며 운영자가 D1에서 직접 확인합니다.
export async function onRequestPost({ request, env }) {
  if (!env.DB) return json(noDatabase(), 503);
  const body = await readBody(request, 1024); if (!body) return json({ error: '올바른 요청이 아닙니다.' }, 400);
  const user = await currentUser(request, env.DB); if (!user) return json({ error: '로그인이 필요합니다.' }, 401);
  const { targetType, targetId, reason } = body;
  if (!Object.hasOwn(TARGETS, targetType) || !validBoardId(targetId) || !REPORT_REASONS.includes(reason)) return json({ error: '신고 내용을 확인해 주세요.' }, 400);
  if (await overLimit(env.DB, 'board_reports', user.id, LIMITS.report)) return json({ error: '신고를 너무 많이 했어요. 내일 다시 시도해 주세요.' }, 429);
  const target = await env.DB.prepare(TARGETS[targetType]).bind(targetId).first();
  if (!target) return json({ error: '신고할 대상을 찾을 수 없습니다.' }, 404);
  if (target.user_id === user.id) return json({ error: '내가 쓴 글은 신고할 수 없어요.' }, 400);
  const result = await env.DB.prepare('INSERT INTO board_reports (id, target_type, target_id, reporter_id, reason, created_at) VALUES (?, ?, ?, ?, ?, ?) ON CONFLICT(target_type, target_id, reporter_id) DO NOTHING').bind(crypto.randomUUID(), targetType, targetId, user.id, reason, Math.floor(Date.now() / 1000)).run();
  if (!result.meta.changes) return json({ error: '이미 신고한 글이에요.' }, 409);
  return json({ ok: true }, 201);
}
