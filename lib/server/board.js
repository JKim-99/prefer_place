import { BOARD_REGIONS } from './board-regions.js';

// 게시판 API가 함께 쓰는 검증 헬퍼입니다.
export const POST_MAX = 500;
export const TITLE_MAX = 60;
export const COMMENT_MAX = 300;
export const REPORT_REASONS = ['spam', 'abuse', 'privacy', 'other'];
export const PAGE_SIZE = 20;
export const SEARCH_MAX = 40;
// 정렬(동점은 글 번호가 큰 순 = 최신순; 같은 초에 올린 글도 작성 순서가 맞음): 스키마 이름이 아니라 고정된 ORDER BY 문장으로만 매핑합니다(사용자 입력을 SQL에 넣지 않음).
export const SORTS = {
  latest: 'b.post_no DESC',
  likes: 'like_count DESC, b.post_no DESC',
  views: 'b.view_count DESC, b.post_no DESC'
};
export const validSort = value => Object.hasOwn(SORTS, value);
// 검색어: 앞뒤 공백 제거, 1~40자. LIKE 특수문자(% _ \)는 이스케이프합니다. 빈 값이면 검색 없음(''), 길면 null.
export function cleanSearch(value) {
  if (value === null || value === undefined) return '';
  if (typeof value !== 'string') return null;
  const text = value.replace(/\s+/g, ' ').trim();
  if (text.length > SEARCH_MAX || /[\u0000-\u001f\u007f]/.test(text)) return null;
  return text;
}
export const likePattern = text => `%${text.replace(/[\\%_]/g, '\\$&')}%`;
export function parsePage(value) {
  if (value === null || value === undefined || value === '') return 1;
  return /^[1-9]\d{0,5}$/.test(String(value)) ? Number(value) : null;
}
export const COMMENT_PAGE_SIZE = 50;

// 쓰기 제한(창 길이 초, 최대 건수). 로그인 시도 제한과 달리 "성공한 작성"의 횟수를 센다.
export const LIMITS = {
  post: { windowSeconds: 600, max: 5 },
  comment: { windowSeconds: 600, max: 10 },
  report: { windowSeconds: 86400, max: 20 }
};

const ID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const CURSOR_PATTERN = /^(\d{1,12}):([0-9a-f-]{36})$/;
// 줄바꿈(\n)만 허용하고 나머지 제어문자는 거부합니다.
const CONTROL = /[\u0000-\u0009\u000b-\u001f\u007f]/;

export const noDatabase = () => ({ error: '데이터베이스가 설정되지 않았습니다.' });
// 목록 필터: 지역 없음(전체), 시·도만, 시·도+시·군·구. 알 수 없는 값은 거부합니다.
const BOARD_SIDOS = new Set([...BOARD_REGIONS].map(key => key.split('|')[0]));
export function boardFilter(sido, district) {
  if (!sido && !district) return { scope: 'all' };
  if (sido && !district) return BOARD_SIDOS.has(sido) ? { scope: 'sido', sido } : null;
  return validBoardRegion(sido, district) ? { scope: 'district', sido, district } : null;
}
// 제목: 한 줄, 1~60자. 유효하지 않으면 null.
export function cleanTitle(value) {
  if (typeof value !== 'string') return null;
  const text = value.replace(/\s+/g, ' ').trim();
  if (!text || text.length > TITLE_MAX || /[\u0000-\u001f\u007f]/.test(text)) return null;
  return text;
}
export const validBoardRegion = (sido, district) => typeof sido === 'string' && typeof district === 'string' && BOARD_REGIONS.has(`${sido}|${district}`);
export const validBoardId = value => typeof value === 'string' && ID_PATTERN.test(value);
export const validBizPlaceId = value => typeof value === 'string' && /^biz:[A-Za-z0-9]{1,40}$/.test(value);

// 본문 정리: 줄바꿈을 통일하고 줄 끝·앞뒤 공백을 지우며 3줄 이상 연속된 빈 줄은 줄입니다.
// 유효하지 않으면 null을 반환합니다. 본문은 화면에서 textContent로만 출력해야 합니다.
export function cleanBody(value, max) {
  if (typeof value !== 'string') return null;
  const text = value.replace(/\r\n?/g, '\n').replace(/[ \t]+\n/g, '\n').trim().replace(/\n{3,}/g, '\n\n');
  if (!text || text.length > max || CONTROL.test(text)) return null;
  return text;
}

export function parseCursor(value) {
  if (!value) return { cursor: null };
  const match = String(value).match(CURSOR_PATTERN);
  return match ? { cursor: { createdAt: Number(match[1]), id: match[2] } } : { error: true };
}

// 한 사용자의 최근 작성 건수가 제한 이상인지 확인합니다. table/column은 아래 화이트리스트만 허용합니다.
const COUNTABLE = { board_posts: 'user_id', board_comments: 'user_id', board_reports: 'reporter_id' };
export async function overLimit(db, table, userId, limit, now = Math.floor(Date.now() / 1000)) {
  const column = COUNTABLE[table];
  if (!column) throw new Error('unsupported table');
  const row = await db.prepare(`SELECT COUNT(*) AS n FROM ${table} WHERE ${column} = ? AND created_at > ?`).bind(userId, now - limit.windowSeconds).first();
  return Number(row?.n || 0) >= limit.max;
}

// 작성자 표시: 닉네임과, 계정 공개 설정이 켜진 경우에만 프로필 링크용 id를 노출합니다.
export const authorOf = row => ({ id: row.places_public ? row.user_id : null, nickname: row.nickname });
