// 시안 전용: 헤더 '취향지도' 제목을 눌러도 인덱스로 돌아가게 함 (#back-home 핸들러 재사용).
// 실제 구현은 DESIGN_IMPLEMENTATION_PLAN.md 참고.
(()=>{const t=document.querySelector('.site-title'),b=document.getElementById('back-home');if(!t||!b)return;
t.setAttribute('role','link');t.setAttribute('tabindex','0');t.setAttribute('aria-label','취향지도 첫 화면으로');
const go=()=>{if(!document.getElementById('explore').hidden)b.click();window.scrollTo(0,0)};
t.addEventListener('click',go);t.addEventListener('keydown',e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();go()}});})();
// 시안 E(스킬 적용): 장소 목록의 '업종 · 주소'를 두 줄로 분리, 버튼의 글리프 아이콘(⌕) 제거 (frontend-design §2, hallmark Floor 10).
(()=>{const fix=()=>{document.querySelectorAll('#saved-places .saved-place-meta').forEach(p=>{if(p.textContent.includes(' · '))p.textContent=p.textContent.split(' · ').join('\n')});
const b=document.getElementById('place-search-open');if(b&&/^⌕\s*/.test(b.textContent))b.textContent=b.textContent.replace(/^⌕\s*/,'');};
new MutationObserver(fix).observe(document.body,{childList:true,subtree:true});fix();})();
