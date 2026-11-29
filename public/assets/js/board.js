(function () {
  'use strict';
  // 지역별 장소 추천 게시판 화면. 글 본문과 닉네임은 항상 textContent로만 출력합니다.
  const $ = id => document.getElementById(id);
  const MAX_BODY = 500, REGION_KEY = 'prefer-place-board-region', HOME_REGION_KEY = 'prefer-place-region';
  const status = $('board-status'), list = $('board-posts'), moreButton = $('board-more');
  const form = $('board-form'), bodyInput = $('board-body'), formStatus = $('board-form-status');
  const sidoTabs = $('board-sido'), districtTabs = $('board-district'), composeSection = $('board-compose'), composeOpen = $('board-compose-open');
  const placeDialog = $('board-place-dialog'), reportDialog = $('board-report-dialog');
  // 시·도는 익숙한 순서(서울·부산·…·제주)로 보여 줍니다. 목록에 없는 이름은 뒤에 붙습니다.
  const SIDO_ORDER = ['서울', '부산', '대구', '인천', '전남광주', '광주', '대전', '울산', '세종', '경기', '강원', '충청북', '충청남', '전북', '전라북', '전라남', '경상북', '경상남', '제주'];
  const sidoRank = name => { const index = SIDO_ORDER.findIndex(prefix => name.startsWith(prefix)); return index === -1 ? SIDO_ORDER.length : index; };
  const sidoNames = () => Object.keys(regions).sort((a, b) => sidoRank(a) - sidoRank(b));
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
    const sido = sidoNames()[0]; return { sido, district: regions[sido][0] };
  }
  function showRegion(next, { reload = true } = {}) {
    region = next;
    window.paintTabRow(sidoTabs, sidoNames().map(value => ({ value, label: value })), region.sido, sido => showRegion({ sido, district: regions[sido][0] }));
    window.paintTabRow(districtTabs, regions[region.sido].map(value => ({ value, label: value })), region.district, district => showRegion({ sido: region.sido, district }));
    safeSet(REGION_KEY, region);
    try { history.replaceState(null, '', `?sido=${encodeURIComponent(region.sido)}&district=${encodeURIComponent(region.district)}`); } catch { /* 주소 갱신은 선택 사항입니다. */ }
    $('board-list-region').textContent = `${region.district} 추천 글`;
    clearAttachment(); formStatus.textContent = '';
    if (reload) loadPosts();
  }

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
    const like = document.createElement('button'); like.type = 'button'; like.className = 'board-like';
    const paintLike = () => { like.textContent = `공감 ${item.likeCount || 0}`; like.setAttribute('aria-pressed', item.liked ? 'true' : 'false'); };
    paintLike(); like.addEventListener('click', () => toggleLike(item, like, paintLike));
    const toggle = document.createElement('button'); toggle.type = 'button'; toggle.className = 'board-comment-toggle';
    const paintToggle = () => { toggle.textContent = `댓글 ${item.commentCount || 0}`; };
    paintToggle(); toggle.setAttribute('aria-expanded', 'false');
    const panel = document.createElement('div'); panel.className = 'board-comments'; panel.hidden = true;
    toggle.addEventListener('click', () => {
      panel.hidden = !panel.hidden; toggle.setAttribute('aria-expanded', String(!panel.hidden));
      if (!panel.hidden && !panel.dataset.ready) { panel.dataset.ready = '1'; openComments(item, panel, paintToggle); }
    });
    actions.append(like, toggle);
    if (item.mine) {
      const remove = document.createElement('button'); remove.type = 'button'; remove.textContent = '삭제'; remove.setAttribute('aria-label', '내 글 삭제');
      remove.addEventListener('click', () => removePost(item, remove)); actions.append(remove);
    } else {
      const report = document.createElement('button'); report.type = 'button'; report.textContent = '신고'; report.setAttribute('aria-label', `${item.author?.nickname || ''} 글 신고`.trim());
      report.addEventListener('click', () => openReport('post', item.id, report)); actions.append(report);
    }
    article.append(actions, panel); li.append(article); return li;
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

  async function toggleLike(item, button, paint) {
    if (!signedIn()) { requireLogin(); return; }
    const epoch = userKey(), next = !item.liked;
    button.disabled = true;
    try {
      const data = await post('/api/board/likes', { postId: item.id, liked: next });
      if (epoch !== userKey()) return;
      item.liked = !!data.liked; item.likeCount = Number(data.likeCount) || 0; paint();
    } catch (error) { status.textContent = error.message; }
    finally { button.disabled = false; }
  }

  // 댓글: 펼칠 때 처음 불러오고, 작성·삭제 후 글의 댓글 수를 맞춥니다.
  function renderComment(comment, ctx) {
    const li = document.createElement('li'), head = document.createElement('p'); head.className = 'board-comment-head';
    let name;
    if (comment.author?.id) { name = document.createElement('a'); name.href = `/profile.html?id=${encodeURIComponent(comment.author.id)}`; } else name = document.createElement('span');
    name.className = 'board-author'; name.textContent = comment.author?.nickname || '알 수 없음';
    const time = document.createElement('time'); time.dateTime = new Date(comment.createdAt * 1000).toISOString(); time.textContent = formatTime(comment.createdAt);
    const text = document.createElement('p'); text.className = 'board-comment-body'; text.textContent = comment.body;
    const button = document.createElement('button'); button.type = 'button'; button.className = 'board-comment-action';
    if (comment.mine) {
      button.textContent = '삭제'; button.setAttribute('aria-label', '내 댓글 삭제');
      button.addEventListener('click', async () => {
        if (!window.confirm('이 댓글을 삭제할까요?')) return;
        button.disabled = true;
        try {
          await api(`/api/board/comments?id=${encodeURIComponent(comment.id)}`, { method: 'DELETE' });
          ctx.comments = ctx.comments.filter(entry => entry.id !== comment.id);
          ctx.item.commentCount = Math.max(0, (ctx.item.commentCount || 0) - 1); ctx.paintToggle(); ctx.render();
        } catch (error) { button.disabled = false; ctx.status.textContent = error.message; }
      });
    } else {
      button.textContent = '신고'; button.setAttribute('aria-label', `${comment.author?.nickname || ''} 댓글 신고`.trim());
      button.addEventListener('click', () => openReport('comment', comment.id, button));
    }
    head.append(name, time, button); li.append(head, text); return li;
  }
  function openComments(item, panel, paintToggle) {
    const ctx = { item, paintToggle, comments: [], hasMore: false, cursor: null, error: false, status: document.createElement('p') };
    ctx.status.className = 'board-comment-status'; ctx.status.setAttribute('role', 'status');
    const ul = document.createElement('ul'); ul.className = 'board-comment-list';
    const more = document.createElement('button'); more.type = 'button'; more.className = 'board-secondary'; more.textContent = '댓글 더 보기'; more.hidden = true;
    const form = document.createElement('form'); form.className = 'board-comment-form';
    const input = document.createElement('textarea'); input.rows = 2; input.maxLength = 300; input.placeholder = '댓글을 남겨 보세요.'; input.setAttribute('aria-label', '댓글 내용');
    const submit = document.createElement('button'); submit.type = 'submit'; submit.className = 'board-primary'; submit.textContent = '댓글 달기';
    const signin = document.createElement('button'); signin.type = 'button'; signin.className = 'board-secondary'; signin.textContent = '로그인하고 댓글 쓰기'; signin.addEventListener('click', requireLogin);
    form.append(input, submit);
    const syncAuth = () => { form.hidden = !signedIn(); signin.hidden = signedIn(); if (!signedIn()) input.value = ''; };
    syncAuth(); document.addEventListener('place-auth-change', syncAuth);
    ctx.render = () => {
      ul.replaceChildren(...ctx.comments.map(comment => renderComment(comment, ctx)));
      more.hidden = !ctx.hasMore;
      if (!ctx.error) ctx.status.textContent = ctx.comments.length ? '' : '아직 댓글이 없어요.';
    };
    async function load(append) {
      ctx.error = false; ctx.status.textContent = '불러오는 중...'; more.disabled = true;
      try {
        const data = await api(`/api/board/comments?postId=${encodeURIComponent(item.id)}${append ? `&cursor=${encodeURIComponent(ctx.cursor)}` : ''}`);
        const seen = new Set(ctx.comments.map(entry => entry.id));
        ctx.comments = ctx.comments.concat((data.comments || []).filter(entry => !seen.has(entry.id)));
        ctx.hasMore = !!data.hasMore; ctx.cursor = typeof data.nextCursor === 'string' ? data.nextCursor : null;
        ctx.render();
      } catch (error) { ctx.error = true; ctx.status.textContent = error.message; }
      finally { more.disabled = false; }
    }
    more.addEventListener('click', () => load(true));
    form.addEventListener('submit', async event => {
      event.preventDefault();
      if (!signedIn()) { requireLogin(); return; }
      const text = input.value.trim();
      if (!text) { ctx.error = true; ctx.status.textContent = '댓글 내용을 입력해 주세요.'; input.focus(); return; }
      const epoch = userKey(); submit.disabled = true; ctx.error = true; ctx.status.textContent = '올리는 중...';
      try {
        await post('/api/board/comments', { postId: item.id, body: text });
        if (epoch !== userKey()) return;
        input.value = ''; item.commentCount = (item.commentCount || 0) + 1; paintToggle();
        // 새 댓글은 맨 뒤에 붙으므로 처음부터 끝까지 다시 불러옵니다.
        ctx.comments = []; ctx.cursor = null; await load(false);
        while (ctx.hasMore && ctx.cursor && !ctx.error) await load(true);
      } catch (error) { if (epoch === userKey()) { ctx.error = true; ctx.status.textContent = error.message; } }
      finally { submit.disabled = false; }
    });
    panel.append(ctx.status, ul, more, form, signin);
    load(false);
  }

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
  // 글쓰기 창은 기본으로 닫혀 있고 '글쓰기' 버튼으로 엽니다. 로그아웃되면 닫습니다.
  function setCompose(open) {
    composeSection.hidden = !open; composeOpen.setAttribute('aria-expanded', String(open));
    if (open) { composeSection.scrollIntoView?.({ block: 'nearest' }); bodyInput.focus(); }
  }
  function updateCompose() { if (!signedIn() && !composeSection.hidden) setCompose(false); }
  composeOpen.addEventListener('click', () => { if (!signedIn()) { requireLogin(); return; } setCompose(composeSection.hidden); });
  $('board-compose-close').addEventListener('click', () => { setCompose(false); composeOpen.focus(); });
  function clearAttachment() { attached = null; $('board-attached').hidden = true; $('board-attached-name').textContent = ''; }
  function setAttachment(place) { attached = place; $('board-attached-name').textContent = `${place.name}${place.address ? ` · ${place.address}` : ''}`; $('board-attached').hidden = false; }
  bodyInput.addEventListener('input', updateCount);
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
      bodyInput.value = ''; updateCount(); clearAttachment(); formStatus.textContent = '';
      setCompose(false); composeOpen.focus();
      loadPosts().then(() => { if (posts.length) status.textContent = `추천 글을 올렸어요. ${status.textContent}`; });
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
    $('board-report-title').textContent = type === 'comment' ? '댓글 신고' : '글 신고';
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
