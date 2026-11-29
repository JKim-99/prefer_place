(function () {
  'use strict';
  // 지역별 장소 추천 게시판 화면. 글 본문과 닉네임은 항상 textContent로만 출력합니다.
  const $ = id => document.getElementById(id);
  const MAX_BODY = 500, REGION_KEY = 'prefer-place-board-region', HOME_REGION_KEY = 'prefer-place-region';
  const status = $('board-status'), list = $('board-posts'), moreButton = $('board-more');
  const form = $('board-form'), bodyInput = $('board-body'), formStatus = $('board-form-status');
  const sidoSelect = $('board-sido'), districtSelect = $('board-district');
  const placeDialog = $('board-place-dialog'), reportDialog = $('board-report-dialog');
  let regions = {}, region = null, posts = [], nextCursor = null, hasMore = false;
  let generation = 0, loadingMore = false, attached = null, sending = false, loadedFor = null;
  let regionsReady = false, authReady = window.placeAuthReady !== false, started = false;
  let reportTarget = null, reporting = false, searchVersion = 0;

  const signedIn = () => !!window.placeCurrentUser;
  const userKey = () => window.placeCurrentUser?.id || '';
  const safeGet = key => { try { return JSON.parse(localStorage.getItem(key)); } catch { return null; } };
  const safeSet = (key, value) => { try { localStorage.setItem(key, JSON.stringify(value)); } catch { /* 저장소는 선택 사항입니다. */ } };

  async function api(url, options) {
    const requestUser = window.placeCurrentUser;
    const response = await fetch(url, options);
    if (response.status === 401 && requestUser && requestUser === window.placeCurrentUser) window.placeShowUser?.(null);
    let data; try { data = await response.json(); } catch { data = {}; }
    if (!response.ok) throw new Error(data.error || '요청을 처리하지 못했어요. 잠시 후 다시 시도해 주세요.');
    return data;
  }
  const post = (url, body) => api(url, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
  const requireLogin = () => { $('auth-open')?.click(); };

  // ---- 지역 선택 ----
  const validRegion = value => !!value && typeof value.sido === 'string' && typeof value.district === 'string' && Array.isArray(regions[value.sido]) && regions[value.sido].includes(value.district);
  function initialRegion() {
    const params = new URLSearchParams(location.search), fromUrl = { sido: params.get('sido'), district: params.get('district') };
    for (const candidate of [fromUrl, safeGet(REGION_KEY), safeGet(HOME_REGION_KEY)]) if (validRegion(candidate)) return { sido: candidate.sido, district: candidate.district };
    const sido = Object.keys(regions)[0]; return { sido, district: regions[sido][0] };
  }
  function fillSelect(select, values, selected) {
    select.replaceChildren(...values.map(value => { const option = document.createElement('option'); option.value = value; option.textContent = value; option.selected = value === selected; return option; }));
    select.value = selected;
  }
  function showRegion(next, { reload = true } = {}) {
    region = next;
    fillSelect(sidoSelect, Object.keys(regions), region.sido);
    fillSelect(districtSelect, regions[region.sido], region.district);
    safeSet(REGION_KEY, region);
    try { history.replaceState(null, '', `?sido=${encodeURIComponent(region.sido)}&district=${encodeURIComponent(region.district)}`); } catch { /* 주소 갱신은 선택 사항입니다. */ }
    $('board-list-region').textContent = `${region.district} 추천 글`;
    clearAttachment(); formStatus.textContent = '';
    if (reload) loadPosts();
  }
  sidoSelect.addEventListener('change', () => showRegion({ sido: sidoSelect.value, district: regions[sidoSelect.value][0] }));
  districtSelect.addEventListener('change', () => showRegion({ sido: sidoSelect.value, district: districtSelect.value }));

  // ---- 목록 ----
  const formatTime = seconds => new Date(seconds * 1000).toLocaleString('ko-KR', { year: 'numeric', month: 'long', day: 'numeric', hour: '2-digit', minute: '2-digit' });
  function renderPost(item) {
    const li = document.createElement('li'), article = document.createElement('article'); article.className = 'board-post';
    const head = document.createElement('header'); head.className = 'board-post-head';
    let name;
    if (item.author?.id) { name = document.createElement('a'); name.href = `/profile.html?id=${encodeURIComponent(item.author.id)}`; } else name = document.createElement('span');
    name.className = 'board-author'; name.textContent = item.author?.nickname || '알 수 없음';
    const time = document.createElement('time'); time.dateTime = new Date(item.createdAt * 1000).toISOString(); time.textContent = formatTime(item.createdAt);
    head.append(name, time);
    const body = document.createElement('p'); body.className = 'board-post-body'; body.textContent = item.body;
    article.append(head, body);
    if (item.place) {
      const place = document.createElement('p'); place.className = 'board-post-place';
      const title = document.createElement('strong'); title.textContent = item.place.name;
      const detail = document.createElement('span'); detail.textContent = [item.place.categoryName, item.place.address].filter(Boolean).join(' · ');
      place.append(title, detail); article.append(place);
    }
    const actions = document.createElement('div'); actions.className = 'board-post-actions';
    if (item.mine) {
      const remove = document.createElement('button'); remove.type = 'button'; remove.textContent = '삭제'; remove.setAttribute('aria-label', '내 글 삭제');
      remove.addEventListener('click', () => removePost(item, remove)); actions.append(remove);
    } else {
      const report = document.createElement('button'); report.type = 'button'; report.textContent = '신고'; report.setAttribute('aria-label', `${item.author?.nickname || ''} 글 신고`.trim());
      report.addEventListener('click', () => openReport('post', item.id, report)); actions.append(report);
    }
    article.append(actions); li.append(article); return li;
  }
  function renderPosts() {
    list.replaceChildren(...posts.map(renderPost));
    moreButton.hidden = !hasMore; moreButton.disabled = loadingMore;
  }
  async function loadPosts({ append = false } = {}) {
    if (!region || (append && (!hasMore || !nextCursor || loadingMore))) return;
    const version = ++generation;
    if (append) { loadingMore = true; moreButton.disabled = true; }
    else { posts = []; hasMore = false; nextCursor = null; loadingMore = false; list.replaceChildren(); moreButton.hidden = true; status.textContent = '불러오는 중...'; }
    list.setAttribute('aria-busy', 'true');
    try {
      const params = new URLSearchParams({ sido: region.sido, district: region.district });
      if (append) params.set('cursor', nextCursor);
      const data = await api(`/api/board/posts?${params}`);
      if (version !== generation) return;
      const seen = new Set(posts.map(item => item.id));
      posts = append ? posts.concat((data.posts || []).filter(item => !seen.has(item.id))) : (data.posts || []);
      hasMore = !!data.hasMore; nextCursor = typeof data.nextCursor === 'string' ? data.nextCursor : null;
      loadedFor = userKey();
      status.textContent = posts.length ? `${posts.length}개의 추천 글${hasMore ? ' · 더 보기로 이어서 볼 수 있어요.' : ''}` : '이 지역에는 아직 추천 글이 없어요. 첫 글을 남겨 보세요.';
      renderPosts();
    } catch (error) {
      if (version !== generation) return;
      status.textContent = append ? `글을 더 불러오지 못했어요. ${error.message}` : error.message;
      if (!append) { posts = []; renderPosts(); }
    } finally {
      if (version === generation) { loadingMore = false; list.setAttribute('aria-busy', 'false'); moreButton.disabled = false; moreButton.hidden = !hasMore; }
    }
  }
  moreButton.addEventListener('click', () => loadPosts({ append: true }));

  async function removePost(item, button) {
    if (!window.confirm('이 글을 삭제할까요?')) return;
    button.disabled = true;
    try {
      await api(`/api/board/posts?id=${encodeURIComponent(item.id)}`, { method: 'DELETE' });
      posts = posts.filter(entry => entry.id !== item.id); renderPosts();
      status.textContent = '글을 삭제했어요.';
    } catch (error) { button.disabled = false; status.textContent = error.message; }
  }

  // ---- 글쓰기 ----
  function updateCount() { $('board-count').textContent = `${bodyInput.value.length} / ${MAX_BODY}`; }
  function updateCompose() { form.hidden = !signedIn(); $('board-signin').hidden = signedIn(); }
  function clearAttachment() { attached = null; $('board-attached').hidden = true; $('board-attached-name').textContent = ''; }
  function setAttachment(place) { attached = place; $('board-attached-name').textContent = `${place.name}${place.address ? ` · ${place.address}` : ''}`; $('board-attached').hidden = false; }
  bodyInput.addEventListener('input', updateCount);
  $('board-signin-button').addEventListener('click', requireLogin);
  $('board-attached-remove').addEventListener('click', () => { clearAttachment(); $('board-attach-open').focus(); });
  form.addEventListener('submit', async event => {
    event.preventDefault();
    if (sending || !region) return;
    if (!signedIn()) { requireLogin(); return; }
    const text = bodyInput.value.trim();
    if (!text) { formStatus.textContent = '추천 내용을 입력해 주세요.'; bodyInput.focus(); return; }
    sending = true; $('board-submit').disabled = true; formStatus.textContent = '올리는 중...';
    const epoch = userKey();
    try {
      await post('/api/board/posts', { sido: region.sido, district: region.district, body: text, ...(attached ? { placeId: attached.id } : {}) });
      if (epoch !== userKey()) return;
      bodyInput.value = ''; updateCount(); clearAttachment(); formStatus.textContent = '추천 글을 올렸어요.';
      loadPosts();
    } catch (error) { if (epoch === userKey()) formStatus.textContent = error.message; }
    finally { sending = false; $('board-submit').disabled = false; }
  });

  // ---- 장소 첨부 ----
  const placeStatus = $('board-place-status'), placeResults = $('board-place-results');
  $('board-attach-open').addEventListener('click', () => {
    if (!region) return;
    searchVersion++; placeResults.replaceChildren(); placeStatus.textContent = ''; $('board-place-query').value = '';
    placeDialog.showModal(); $('board-place-query').focus();
  });
  $('board-place-close').addEventListener('click', () => placeDialog.close());
  placeDialog.addEventListener('close', () => { searchVersion++; $('board-attach-open').focus(); });
  $('board-place-form').addEventListener('submit', async event => {
    event.preventDefault();
    const query = $('board-place-query').value.trim(), version = ++searchVersion;
    if (query.length < 2) { placeStatus.textContent = '두 글자 이상 입력해 주세요.'; return; }
    placeStatus.textContent = '검색 중...'; placeResults.replaceChildren();
    try {
      const result = await window.searchPublicCatalog(region.sido, region.district, query);
      if (version !== searchVersion) return;
      placeStatus.textContent = result.total ? `${result.total}개 중 ${result.places.length}개를 보여 드려요.` : '검색 결과가 없어요.';
      placeResults.replaceChildren(...result.places.map(place => {
        const li = document.createElement('li'), button = document.createElement('button'); button.type = 'button'; button.className = 'board-place-choice';
        const title = document.createElement('strong'); title.textContent = place.name;
        const detail = document.createElement('span'); detail.textContent = [place.categoryName, place.address].filter(Boolean).join(' · ');
        button.append(title, detail);
        button.addEventListener('click', () => { setAttachment(place); placeDialog.close(); });
        li.append(button); return li;
      }));
    } catch (error) { if (version === searchVersion) placeStatus.textContent = error.message; }
  });

  // ---- 신고 ----
  let reportOpener = null;
  function openReport(type, id, opener) {
    if (!signedIn()) { requireLogin(); return; }
    reportTarget = { type, id }; reportOpener = opener || null; reporting = false;
    $('board-report-status').textContent = ''; $('board-report-submit').disabled = false;
    reportDialog.showModal(); $('board-report-reason').focus();
  }
  function closeReport() { if (reportDialog.open) reportDialog.close(); }
  reportDialog.addEventListener('close', () => { reportTarget = null; if (reportOpener) { reportOpener.focus(); reportOpener = null; } });
  $('board-report-close').addEventListener('click', closeReport);
  $('board-report-cancel').addEventListener('click', closeReport);
  $('board-report-form').addEventListener('submit', async event => {
    event.preventDefault();
    if (!reportTarget || reporting) return;
    reporting = true; $('board-report-submit').disabled = true; $('board-report-status').textContent = '접수하는 중...';
    const target = reportTarget;
    try {
      await post('/api/board/reports', { targetType: target.type, targetId: target.id, reason: $('board-report-reason').value });
      $('board-report-status').textContent = '신고가 접수됐어요. 글이 자동으로 숨겨지지는 않습니다.';
    } catch (error) { $('board-report-status').textContent = error.message; $('board-report-submit').disabled = false; }
    finally { reporting = false; }
  });

  // ---- 로그인 상태 ----
  function onAuthChange() {
    updateCompose();
    if (!signedIn()) { bodyInput.value = ''; updateCount(); clearAttachment(); formStatus.textContent = ''; closeReport(); if (placeDialog.open) placeDialog.close(); }
    if (!authReady) { authReady = true; maybeStart(); return; }
    if (started && loadedFor !== null && loadedFor !== userKey()) loadPosts();
  }
  document.addEventListener('place-auth-change', onAuthChange);

  function maybeStart() {
    if (started || !regionsReady || !authReady) return;
    started = true; updateCompose(); loadPosts();
  }
  async function init() {
    updateCount(); updateCompose();
    try {
      const response = await fetch('/assets/data/board-regions.json');
      if (!response.ok) throw new Error();
      regions = await response.json();
      if (!Object.keys(regions).length) throw new Error();
    } catch {
      status.textContent = '지역 목록을 불러오지 못했어요. 새로고침해 주세요.'; list.setAttribute('aria-busy', 'false'); return;
    }
    regionsReady = true;
    showRegion(initialRegion(), { reload: false });
    maybeStart();
  }
  init();
})();
