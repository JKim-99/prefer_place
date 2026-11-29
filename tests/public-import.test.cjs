const { test } = require('node:test');
const { execFileSync } = require('node:child_process');
const { PY, pyEnv } = require('./py.cjs');
const { resolve } = require('node:path');
const assert = require('node:assert/strict');
test('public CSV import normalizes city districts and safely retains previous records', () => {
  const code = `
import tempfile,zipfile,csv,io,sqlite3,subprocess,sys
from pathlib import Path
root=Path(sys.argv[1]); tmp=Path(tempfile.mkdtemp()); db=sqlite3.connect(tmp/'db.sqlite')
db.executescript((root/'migrations/0001_initial_place_archive.sql').read_text()+(root/'migrations/0003_place_records.sql').read_text()+(root/'migrations/0004_manual_places.sql').read_text()+(root/'migrations/0005_account_mypage.sql').read_text().replace("category IN ('restaurant', 'cafe', 'stay', 'other')", "category IN ('restaurant', 'cafe', 'stay', 'shopping', 'beauty', 'medical', 'culture', 'education', 'other')").replace("category IN ('restaurant','cafe','stay','other')", "category IN ('restaurant','cafe','stay','shopping','beauty','medical','culture','education','other')")+(root/'migrations/0006_public_places.sql').read_text().replace("category IN ('restaurant','cafe','stay','other')", "category IN ('restaurant','cafe','stay','shopping','beauty','medical','culture','education','other')")+(root/'migrations/0007_public_catalog_version.sql').read_text()+(root/'migrations/0008_catalog_sync.sql').read_text()+(root/'migrations/0009_catalog_sync_integrity.sql').read_text()+(root/'migrations/0010_place_categories.sql').read_text());db.close()
fields=['상가업소번호','상호명','시도명','시군구명','경도','위도','상권업종대분류명','상권업종중분류명','상권업종소분류명','도로명주소']
data=io.StringIO(newline=''); w=csv.DictWriter(data,fieldnames=fields);w.writeheader();w.writerow(dict(zip(fields,['MA123',"카페 오'늘",'충청남도','천안시 서북구','127.1','36.8','음식','비알코올','카페','주소 1'])));w.writerow(dict(zip(fields,['MA456','식당','세종특별자치시','세종특별자치시','127.2','36.5','음식','음식점','한식','주소 2'])));w.writerow(dict(zip(fields,['MA789','미용실','충청남도','천안시 서북구','127.3','36.7','수리·개인','이용·미용','미용실','주소 3'])));w.writerow(dict(zip(fields,['MA790','꽃집','충청남도','천안시 서북구','127.4','36.7','소매','생활용품 소매','꽃집','주소 4'])));w.writerow(dict(zip(fields,['MA791','내과','충청남도','천안시 서북구','127.5','36.7','보건의료','의원','내과/소아과 의원','주소 5'])));w.writerow(dict(zip(fields,['MA792','노래방','충청남도','천안시 서북구','127.6','36.7','예술·스포츠','오락','노래방','주소 6'])));w.writerow(dict(zip(fields,['MA793','학원','충청남도','천안시 서북구','127.7','36.7','교육','학원','입시·교과학원','주소 7'])))
with zipfile.ZipFile(tmp/'data.zip','w') as z:z.writestr('data.csv',data.getvalue().encode('utf-8-sig'))
subprocess.run([sys.executable,str(root/'scripts/import_public_places.py'),'--zip',str(tmp/'data.zip'),'--db',str(tmp/'db.sqlite'),'--version','20260930'],check=True,stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL)
db=sqlite3.connect(tmp/'db.sqlite'); assert db.execute("select name,category,category_name,category_major,category_middle,category_version,region_district from public_places where id='biz:MA123'").fetchone()==("카페 오'늘",'cafe','카페','음식','비알코올',2,'천안시');assert db.execute("select region_district,category from public_places where id='biz:MA456'").fetchone()==('세종시','restaurant');assert db.execute("select category from public_places where id='biz:MA789'").fetchone()==('beauty',);assert [r[0] for r in db.execute("select category from public_places where id in ('biz:MA790','biz:MA791','biz:MA792','biz:MA793') order by id")] == ['shopping','medical','culture','education'];assert db.execute('select data_version from public_catalog_meta').fetchone()[0]=='20260930'
`;
  assert.doesNotThrow(() => execFileSync(PY, ['-c', code, resolve(__dirname, '..')], { encoding: 'utf8', env: pyEnv({ PYTHONPATH: resolve(__dirname, '../lib') }) }));
});
