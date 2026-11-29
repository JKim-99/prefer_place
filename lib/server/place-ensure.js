import { lookupPlace } from './catalog-lookup.js';

// 장소 저장·게시판 첨부가 함께 쓰는 "공공 장소 확인" 로직입니다.
// 이미 public_places에 있으면 그대로 쓰고, 없으면 공공 API로 확인한 뒤 저장합니다.
export function findPublicPlace(db, placeId, sido, district) {
  return db.prepare('SELECT id, category FROM public_places WHERE id = ? AND region_sido = ? AND region_district = ?').bind(placeId, sido, district).first();
}

// 공공 API 확인에 실패하면 사용자에게 보여 줄 메시지를 담은 Error를 던집니다.
export async function savePublicPlace(env, placeId, sido, district) {
  const p = await lookupPlace(env.PUBLIC_DATA_API_KEY, placeId, sido, district);
  await env.DB.prepare(`INSERT OR IGNORE INTO public_places (id,name,address,category,category_name,category_major,category_middle,region_sido,region_district,longitude,latitude,data_version,source_version,is_active,category_version) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,1,2)`).bind(p.id, p.name, p.address, p.category, p.detail, p.major, p.middle, p.sido, p.district, p.lon, p.lat, 'lookup', p.version).run();
  return { id: p.id, category: p.category };
}

export async function ensurePublicPlace(env, placeId, sido, district) {
  return (await findPublicPlace(env.DB, placeId, sido, district)) || savePublicPlace(env, placeId, sido, district);
}
