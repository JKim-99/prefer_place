const { test } = require('node:test');
const { execFileSync } = require('node:child_process');
const { PY, pyEnv } = require('./py.cjs');
const { resolve } = require('node:path');
// 추천 지도: 선택한 방문 의향으로 저장한 사람이 20명 이상인 장소만 나온다(지역 전체 저장자 수와 비교하지 않음). 공개 여부는 무관.
test('recommendations need 20 saves for the chosen visit intent, count private accounts and ignore the region size', () => {
  execFileSync(PY, ['-c', String.raw`
import glob, sqlite3, re
c=sqlite3.connect(':memory:'); c.row_factory=sqlite3.Row
for f in sorted(glob.glob('migrations/*.sql')): c.executescript(open(f).read())
for i in range(300):
 c.execute('INSERT INTO users(id,email,nickname,password_hash,places_public) VALUES(?,?,?,?,?)',(str(i),f'{i}@test.com',f'nick{i}','hash',int(i%2==0)))
for pid,name in (('biz:1','P1'),('biz:2','P2'),('biz:3','P3')):
 c.execute("INSERT INTO public_places(id,name,address,category,category_name,region_sido,region_district,longitude,latitude,data_version) VALUES(?,?,'Address','other','','A','B',127,37,'1')",(pid,name))
def save(place, users, intent):
 for u in users: c.execute("INSERT INTO place_records(user_id,place_id,region_sido,region_district,alias,created_at,visit_intent) VALUES(?, ?, 'A','B','',1,?)",(str(u),place,intent))
source=open('functions/api/places/records.js').read()
assert 'const POPULAR_MIN_SAVES = 20;' in source
part=source.split("if (mode === 'popular')",1)[1]; query=part.split('prepare('+chr(96),1)[1].split(chr(96)+')',1)[0]
query=query.replace(chr(36)+'{POPULAR_MIN_SAVES}','20')
assert 'POPULAR_MIN_SAVES' not in query
def results(intent): return {r['place_id']:r['count'] for r in c.execute(query,('A','B',intent,intent)).fetchall()}
save('biz:1', range(0,19), 'again')          # 19명: 기준 미달
assert results('all')=={} and results('again')=={}
save('biz:1', [19], 'again')                # 20명: 기준 도달(경계값 포함)
assert results('all')=={'biz:1':20} and results('again')=={'biz:1':20}
assert results('want')=={} and results('avoid')=={}
save('biz:2', range(0,25), 'avoid')         # 25명이 '다시 방문하지 않을 고'
assert results('avoid')=={'biz:2':25} and 'biz:2' in results('all') and 'biz:2' not in results('again')
save('biz:3', range(0,12), 'again'); save('biz:3', range(12,24), 'want')   # 전체 24명, again 12 / want 12
assert results('all')['biz:3']==24 and 'biz:3' not in results('again') and 'biz:3' not in results('want')
# 지역 인원이 늘어도(다른 장소 저장자 추가) 기준은 변하지 않는다.
c.execute("INSERT INTO public_places(id,name,address,category,category_name,region_sido,region_district,longitude,latitude,data_version) VALUES('biz:9','P9','Address','other','','A','B',127,37,'1')")
save('biz:9', range(100,250), 'want')
assert results('again')=={'biz:1':20} and 'biz:1' in results('all')
# 다른 지역의 기록은 섞이지 않는다.
c.execute("UPDATE place_records SET region_district='Z' WHERE place_id='biz:1'")
assert 'biz:1' not in results('all')
# 결과에는 개인 정보가 없다.
assert not any(x in query for x in ['r.note','r.tags','r.visit_date','u.nickname','u.id','users'])
`], { cwd: resolve(__dirname, '..'), stdio: 'pipe', env: pyEnv() });
});
