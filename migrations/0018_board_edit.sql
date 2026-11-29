-- 게시판 3차: 글 수정 시각. 수정하지 않은 글은 NULL이며 화면에서는 '수정됨' 표시에만 씁니다.
ALTER TABLE board_posts ADD COLUMN updated_at INTEGER;
