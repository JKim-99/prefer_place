-- 게시판 2차: 글 제목·글 번호·조회수.
-- 기존 글은 제목이 없으므로(NULL) 화면에서 본문 첫 줄을 제목처럼 보여 줍니다.
-- 글 번호는 작성 순서대로 붙는 1부터의 번호이며, 기존 글은 작성 시각 순으로 채웁니다.

ALTER TABLE board_posts ADD COLUMN title TEXT;
ALTER TABLE board_posts ADD COLUMN post_no INTEGER;
ALTER TABLE board_posts ADD COLUMN view_count INTEGER NOT NULL DEFAULT 0;

UPDATE board_posts SET post_no = (
  SELECT COUNT(*) FROM board_posts b2
  WHERE b2.created_at < board_posts.created_at OR (b2.created_at = board_posts.created_at AND b2.id <= board_posts.id)
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_board_posts_no ON board_posts(post_no);
-- 전체 지역 목록과 시·도 단위 목록에 쓰는 인덱스입니다.
CREATE INDEX IF NOT EXISTS idx_board_posts_created ON board_posts(created_at DESC, id DESC);
CREATE INDEX IF NOT EXISTS idx_board_posts_sido ON board_posts(region_sido, created_at DESC);
