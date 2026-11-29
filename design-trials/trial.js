// 시안 전용: 헤더 '취향지도' 제목을 눌러도 인덱스로 돌아가게 함 (#back-home 핸들러 재사용).
// 실제 구현은 DESIGN_IMPLEMENTATION_PLAN.md 참고.
(()=>{const t=document.querySelector('.site-title'),b=document.getElementById('back-home');if(!t||!b)return;
t.setAttribute('role','link');t.setAttribute('tabindex','0');t.setAttribute('aria-label','취향지도 첫 화면으로');
const go=()=>{if(!document.getElementById('explore').hidden)b.click();window.scrollTo(0,0)};
t.addEventListener('click',go);t.addEventListener('keydown',e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();go()}});})();
