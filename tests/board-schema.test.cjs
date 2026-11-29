const { test } = require('node:test');
const assert = require('node:assert/strict');
const { execFileSync } = require('node:child_process');
const { readFileSync } = require('node:fs');
const { resolve } = require('node:path');
const { PY, pyEnv } = require('./py.cjs');

test('board migration enforces lengths, enums, uniqueness and cascades on a real SQLite database', () => {
  execFileSync(PY, ['-c', String.raw`
import glob, sqlite3
c = sqlite3.connect(':memory:')
c.execute('PRAGMA foreign_keys = ON')
for f in sorted(glob.glob('migrations/*.sql')): c.executescript(open(f).read())
c.execute('PRAGMA foreign_keys = ON')

def fails(sql, args=()):
    try:
        c.execute(sql, args)
    except sqlite3.IntegrityError:
        return True
    return False

for uid in ('u1', 'u2'):
    c.execute("INSERT INTO users (id, email, nickname, password_hash, created_at, places_public) VALUES (?, ?, ?, 'x', 'now', 1)", (uid, uid + '@example.test', 'nick-' + uid))

P = "INSERT INTO board_posts (id, user_id, region_sido, region_district, body, place_id, created_at) VALUES (?, ?, '충청남도', '천안시', ?, NULL, 100)"
assert not fails(P, ('p1', 'u1', '추천해요'))
assert fails(P, ('p2', 'u1', '')), 'empty post body is rejected'
assert fails(P, ('p3', 'u1', 'x' * 501)), 'post body over 500 chars is rejected'
assert not fails(P, ('p4', 'u1', 'x' * 500)), 'exactly 500 chars is allowed'
assert fails(P, ('p5', 'ghost', '없는 사용자')), 'author must exist'
assert fails(P, ('p1', 'u1', '중복 id')), 'post ids are unique'

C = "INSERT INTO board_comments (id, post_id, user_id, body, created_at) VALUES (?, ?, ?, ?, 101)"
assert not fails(C, ('c1', 'p1', 'u2', '좋아요'))
assert fails(C, ('c2', 'p1', 'u2', '')) and fails(C, ('c3', 'p1', 'u2', 'x' * 301))
assert fails(C, ('c4', 'missing', 'u2', '글 없음')), 'comment needs an existing post'

L = "INSERT INTO board_likes (post_id, user_id, created_at) VALUES (?, ?, 102)"
assert not fails(L, ('p1', 'u2')) and fails(L, ('p1', 'u2')), 'one like per user and post'

R = "INSERT INTO board_reports (id, target_type, target_id, reporter_id, reason, created_at) VALUES (?, ?, ?, ?, ?, 103)"
assert not fails(R, ('r1', 'post', 'p1', 'u2', 'spam'))
assert fails(R, ('r2', 'post', 'p1', 'u2', 'abuse')), 'one report per reporter and target'
assert fails(R, ('r3', 'user', 'p1', 'u2', 'spam')), 'target type is restricted'
assert fails(R, ('r4', 'post', 'p1', 'u1', 'rude')), 'reason is restricted'
assert not fails(R, ('r5', 'comment', 'c1', 'u1', 'other'))

# 글을 지우면 댓글·공감이 함께 지워지고, 신고 기록은 남는다.
c.execute("DELETE FROM board_posts WHERE id = 'p1'")
assert c.execute('SELECT COUNT(*) FROM board_comments').fetchone()[0] == 0
assert c.execute('SELECT COUNT(*) FROM board_likes').fetchone()[0] == 0
assert c.execute('SELECT COUNT(*) FROM board_reports').fetchone()[0] == 2, 'reports outlive their target'

# 사용자를 지우면 그 사용자의 글·댓글·공감·신고가 함께 지워진다.
assert not fails(P, ('p6', 'u1', '다시 작성'))
assert not fails(C, ('c6', 'p6', 'u2', '댓글'))
assert not fails(L, ('p6', 'u2'))
c.execute("DELETE FROM users WHERE id = 'u2'")
assert c.execute('SELECT COUNT(*) FROM board_comments').fetchone()[0] == 0
assert c.execute('SELECT COUNT(*) FROM board_likes').fetchone()[0] == 0
assert c.execute("SELECT COUNT(*) FROM board_reports WHERE reporter_id = 'u2'").fetchone()[0] == 0
c.execute("DELETE FROM users WHERE id = 'u1'")
assert c.execute('SELECT COUNT(*) FROM board_posts').fetchone()[0] == 0

# 목록 조회는 지역 인덱스를 쓴다.
plan = ' '.join(r[3] for r in c.execute("EXPLAIN QUERY PLAN SELECT id FROM board_posts WHERE region_sido = 'a' AND region_district = 'b' ORDER BY created_at DESC, id DESC LIMIT 21"))
assert 'idx_board_posts_region' in plan, plan
`], { cwd: resolve(__dirname, '..'), stdio: 'pipe', env: pyEnv() });
});

test('the server-side board region allowlist matches the 230 regions the site uses', async () => {
  const source = readFileSync(resolve(__dirname, '../lib/server/board-regions.js'), 'utf8');
  const { BOARD_REGIONS } = await import(`data:text/javascript;base64,${Buffer.from(source).toString('base64')}`);
  const regions = JSON.parse(readFileSync(resolve(__dirname, '../workers/regions.json'), 'utf8'));
  assert.equal(BOARD_REGIONS.size, 230);
  assert.deepEqual([...BOARD_REGIONS].sort(), regions.map(r => `${r.sido}|${r.district}`).sort());
});

test('the board page region list shipped to the browser matches the 230 regions', () => {
  const shipped = JSON.parse(readFileSync(resolve(__dirname, '../public/assets/data/board-regions.json'), 'utf8'));
  const regions = JSON.parse(readFileSync(resolve(__dirname, '../workers/regions.json'), 'utf8'));
  const pairs = Object.entries(shipped).flatMap(([sido, districts]) => districts.map(district => `${sido}|${district}`));
  assert.deepEqual(pairs.sort(), regions.map(r => `${r.sido}|${r.district}`).sort());
});

test('0017 numbers existing posts in order and adds title and view count', () => {
  execFileSync(PY, ['-c', String.raw`
import glob, sqlite3
c = sqlite3.connect(':memory:')
files = sorted(glob.glob('migrations/*.sql'))
before = [f for f in files if f < 'migrations/0017']
for f in before: c.executescript(open(f).read())
c.execute("INSERT INTO users (id, email, nickname, password_hash, created_at, places_public) VALUES ('u1', 'u1@example.test', 'nick', 'x', 'now', 1)")
for pid, t in (('b', 200), ('a', 100), ('c', 200)):
    c.execute("INSERT INTO board_posts (id, user_id, region_sido, region_district, body, created_at) VALUES (?, 'u1', '충청남도', '천안시', '본문', ?)", (pid, t))
for f in files:
    if f >= 'migrations/0017': c.executescript(open(f).read())
c.execute('PRAGMA foreign_keys = ON')
assert [r for r in c.execute('SELECT id, post_no, view_count, title FROM board_posts ORDER BY post_no')] == [('a', 1, 0, None), ('b', 2, 0, None), ('c', 3, 0, None)]
try:
    c.execute("UPDATE board_posts SET post_no = 1 WHERE id = 'b'"); raise SystemExit('post numbers must be unique')
except sqlite3.IntegrityError: pass
assert c.execute("SELECT COUNT(*) FROM sqlite_master WHERE name = 'board_photos'").fetchone()[0] == 0, 'no photo table'
`], { cwd: resolve(__dirname, '..'), stdio: 'pipe', env: pyEnv() });
});

test('0018 adds a nullable edit time without touching existing posts', () => {
  execFileSync(PY, ['-c', String.raw`
import glob, sqlite3
c = sqlite3.connect(':memory:')
files = sorted(glob.glob('migrations/*.sql'))
for f in [f for f in files if f < 'migrations/0018']: c.executescript(open(f).read())
c.execute("INSERT INTO users (id, email, nickname, password_hash, created_at, places_public) VALUES ('u1', 'u1@example.test', 'nick', 'x', 'now', 1)")
c.execute("INSERT INTO board_posts (id, user_id, region_sido, region_district, body, created_at) VALUES ('a', 'u1', '충청남도', '천안시', '본문', 5)")
for f in [f for f in files if f >= 'migrations/0018']: c.executescript(open(f).read())
assert c.execute("SELECT updated_at, body FROM board_posts").fetchone() == (None, '본문')
`], { cwd: resolve(__dirname, '..'), stdio: 'pipe', env: pyEnv() });
});
