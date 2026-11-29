-- 지역별 장소 추천 게시판: 게시글, 댓글, 공감, 신고.
-- 작성자는 users.id만 저장하고 닉네임은 조회 때 JOIN으로 읽습니다.
-- 장소 첨부는 place_id를 FK 없이 저장하고 public_places와 LEFT JOIN합니다(place_records와 같은 방식).
-- D1 쓰기 한도를 고려해 인덱스는 목록·댓글 조회에 필요한 최소한만 둡니다.

CREATE TABLE IF NOT EXISTS board_posts (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  region_sido TEXT NOT NULL,
  region_district TEXT NOT NULL,
  body TEXT NOT NULL CHECK(length(body) BETWEEN 1 AND 500),
  place_id TEXT,
  created_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_board_posts_region ON board_posts(region_sido, region_district, created_at DESC);

CREATE TABLE IF NOT EXISTS board_comments (
  id TEXT PRIMARY KEY,
  post_id TEXT NOT NULL REFERENCES board_posts(id) ON DELETE CASCADE,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  body TEXT NOT NULL CHECK(length(body) BETWEEN 1 AND 300),
  created_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_board_comments_post ON board_comments(post_id, created_at);

CREATE TABLE IF NOT EXISTS board_likes (
  post_id TEXT NOT NULL REFERENCES board_posts(id) ON DELETE CASCADE,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  created_at INTEGER NOT NULL,
  PRIMARY KEY (post_id, user_id)
);

-- 신고는 기록만 하고 글을 숨기지 않습니다. 대상(글/댓글)이 삭제돼도 신고 기록은 남기므로 target_id에는 FK를 두지 않습니다.
CREATE TABLE IF NOT EXISTS board_reports (
  id TEXT PRIMARY KEY,
  target_type TEXT NOT NULL CHECK(target_type IN ('post', 'comment')),
  target_id TEXT NOT NULL,
  reporter_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  reason TEXT NOT NULL CHECK(reason IN ('spam', 'abuse', 'privacy', 'other')),
  created_at INTEGER NOT NULL,
  UNIQUE (target_type, target_id, reporter_id)
);
