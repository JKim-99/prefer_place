(function () {
  'use strict';
  // 장소 추천 게시판 화면. 글 제목·본문과 닉네임은 항상 textContent로만 출력합니다.
  // 목록(번호·말머리 지역·제목·작성자·조회·추천) → 글 보기(?post=<id>) → 돌아가기 흐름입니다.
  const $ = id => document.getElementById(id);
  const MAX_BODY = 500;
  const REGION_KEY = 'prefer-place-board-filter', ALL = '';
  const status = $('board-status'), list = $('board-posts'), pager = $('board-pager');
  const searchForm = $('board-search'), searchInput = $('board-search-q'), sortSelect = $('board-sort');
  const listView = $('board-list-view'), detailView = $('board-detail');
  const form = $('board-form'), titleInput = $('board-title'), bodyInput = $('board-body'), formStatus = $('board-form-status');
  const composeSido = $('board-compose-sido'), composeDistrict = $('board-compose-district');
  const sidoTabs = $('board-sido'), districtTabs = $('board-district'), composeSection = $('board-compose'), composeOpen = $('board-compose-open');
  const placeDialog = $('board-place-dialog'), reportDialog = $('board-report-dialog');
  // 시·도는 익숙한 순서(서울·부산·…·제주)로 보여 줍니다. 목록에 없는 이름은 뒤에 붙습니다.
  const SIDO_ORDER = ['서울', '부산', '대구', '인천', '전남광주', '광주', '대전', '울산', '세종', '경기', '강원', '충청북', '충청남', '전북', '전라북', '전라남', '경상북', '경상남', '제주'];
  const sidoRank = name => { const index = SIDO_ORDER.findIndex(prefix => name.startsWith(prefix)); return index === -1 ? SIDO_ORDER.length : index; };
  const sidoNames = () => Object.keys(regions).sort((a, b) => sidoRank(a) - sidoRank(b));
  // 말머리용 짧은 지역 이름: 서울특별시|강남구 → 서울-강남
  const SIDO_SHORT = { '충청북도': '충북', '충청남도': '충남', '경상북도': '경북', '경상남도': '경남', '전라북도': '전북', '전라남도': '전남' };
  const shortSido = name => SIDO_SHORT[name] || name.replace(/(특별자치시|특별자치도|통합특별시|특별시|광역시|도)$/, '');
  const shortDistrict = name => (name.length > 2 ? name.replace(/[시군구]$/, '') : name);
  const regionLabel = (sido, district) => `${shortSido(sido)}-${shortDistrict(district)}`;
  let regions = {}, filter = { sido: ALL, district: ALL }, posts = [], query = '', sort = 'latest', page = 1, pages = 1, total = 0;
  let generation = 0, attached = null, sending = false, loadedFor = null;
  let regionsReady = false, authReady = window.placeAuthReady !== false, started = false, openPostId = null, detailVersion = 0;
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

  // ---- 주소(?sido=&district=&post=) ----
  function writeUrl() {
    const params = new URLSearchParams();
    if (filter.sido) params.set('sido', filter.sido);
    if (filter.district) params.set('district', filter.district);
    if (query) params.set('q', query);
    if (sort !== 'latest') params.set('sort', sort);
    if (page > 1) params.set('page', String(page));
    if (openPostId) params.set('post', openPostId);
    const search = params.toString();
    try { history.replaceState(null, '', search ? `?${search}` : location.pathname); } catch { /* 주소 갱신은 선택 사항입니다. */ }
  }

  // ---- 지역 필터: 전체 / 시·도 전체 / 시·군·구 ----
  const validFilter = value => !!value && typeof value.sido === 'string' && typeof value.district === 'string' &&
    (value.sido === ALL ? value.district === ALL : Array.isArray(regions[value.sido]) && (value.district === ALL || regions[value.sido].includes(value.district)));
  function initialFilter() {
    const params = new URLSearchParams(location.search), fromUrl = { sido: params.get('sido') || ALL, district: params.get('district') || ALL };
    for (const candidate of [fromUrl, safeGet(REGION_KEY)]) if (validFilter(candidate)) return { sido: candidate.sido, district: candidate.district };
    return { sido: ALL, district: ALL };
  }
  function readListState() {
    const params = new URLSearchParams(location.search);
    query = (params.get('q') || '').slice(0, 40); searchInput.value = query;
    sort = ['latest', 'likes', 'views'].includes(params.get('sort')) ? params.get('sort') : 'latest'; sortSelect.value = sort;
    page = /^[1-9]\d{0,5}$/.test(params.get('page') || '') ? Number(params.get('page')) : 1;
  }
  function filterTitle() {
    if (!filter.sido) return '전체 지역 추천 글';
    return filter.district ? `${filter.sido} ${filter.district} 추천 글` : `${filter.sido} 추천 글`;
  }
  function showFilter(next, { reload = true, keepPage = false } = {}) {
    filter = next; if (!keepPage) page = 1;
    window.paintTabRow(sidoTabs, [{ value: ALL, label: '전체' }, ...sidoNames().map(value => ({ value, label: value }))], filter.sido, sido => showFilter({ sido, district: ALL }));
    districtTabs.hidden = !filter.sido;
    if (filter.sido) window.paintTabRow(districtTabs, [{ value: ALL, label: '전체' }, ...regions[filter.sido].map(value => ({ value, label: value }))], filter.district, district => showFilter({ sido: filter.sido, district }));
    else districtTabs.replaceChildren();
    safeSet(REGION_KEY, filter);
    $('board-list-region').textContent = filterTitle();
    writeUrl();
    if (reload) loadPosts();
  }

  // ---- 목록(표) ----
  const formatTime = seconds => new Date(seconds * 1000).toLocaleString('ko-KR', { year: 'numeric', month: 'long', day: 'numeric', hour: '2-digit', minute: '2-digit' });
  const formatDate = seconds => { const date = new Date(seconds * 1000), now = new Date(); return date.toDateString() === now.toDateString() ? date.toLocaleTimeString('ko-KR', { hour: '2-digit', minute: '2-digit', hour12: false }) : `${String(date.getMonth() + 1).padStart(2, '0')}.${String(date.getDate()).padStart(2, '0')}`; };
  const cell = (className, text) => { const td = document.createElement('td'); td.className = className; if (text !== undefined) td.textContent = text; return td; };
  function renderRow(item) {
    const tr = document.createElement('tr'); tr.className = 'board-row';
    const title = cell('board-col-title'), link = document.createElement('a');
    link.href = `?post=${encodeURIComponent(item.id)}`; link.className = 'board-row-link';
    link.addEventListener('click', event => { if (event.metaKey || event.ctrlKey || event.shiftKey) return; event.preventDefault(); openPost(item.id); });
    const tag = document.createElement('span'); tag.className = 'board-tag'; tag.textContent = `[${regionLabel(item.sido, item.district)}]`;
    const text = document.createElement('span'); text.className = 'board-row-title'; text.textContent = item.title;
    link.append(tag, ' ', text);
    title.append(link);
    if (item.commentCount) { const comments = document.createElement('span'); comments.className = 'board-row-comments'; comments.textContent = `[${item.commentCount}]`; comments.setAttribute('aria-label', `댓글 ${item.commentCount}개`); title.append(comments); }
    const date = document.createElement('time'); date.className = 'board-row-date'; date.dateTime = new Date(item.createdAt * 1000).toISOString(); date.textContent = formatDate(item.createdAt);
    title.append(date);
    // 모바일 카드에서는 숫자 앞에 레이블(조회·추천)이 CSS로 붙습니다.
    const views = cell('board-col-num board-col-views', String(item.viewCount || 0)), likes = cell('board-col-num board-col-likes', String(item.likeCount || 0));
    views.dataset.label = '조회'; likes.dataset.label = '추천';
    tr.append(cell('board-col-no', item.no == null ? '-' : String(item.no)), title, cell('board-col-author', item.author?.nickname || '알 수 없음'), views, likes);
    return tr;
  }
  function renderPosts() {
    list.replaceChildren(...posts.map(renderRow));
    $('board-table').hidden = !posts.length;
    renderPager();
  }
  // 페이지 번호: 처음·마지막과 현재 페이지 주변 5개만 보여 줍니다.
  function renderPager() {
    pager.hidden = pages <= 1;
    if (pages <= 1) { pager.replaceChildren(); return; }
    const numbers = new Set([1, pages]);
    for (let n = page - 2; n <= page + 2; n++) if (n >= 1 && n <= pages) numbers.add(n);
    const items = [], sorted = [...numbers].sort((a, b) => a - b);
    const button = (label, target, { current = false, name } = {}) => {
      const b = document.createElement('button'); b.type = 'button'; b.textContent = label; b.dataset.page = String(target);
      if (name) b.setAttribute('aria-label', name);
      if (current) { b.setAttribute('aria-current', 'page'); b.disabled = true; } else b.addEventListener('click', () => goPage(target));
      return b;
    };
    const prev = button('이전', page - 1, { name: '이전 페이지' }); prev.disabled = page <= 1; items.push(prev);
    sorted.forEach((n, index) => {
      if (index && n - sorted[index - 1] > 1) { const gap = document.createElement('span'); gap.textContent = '…'; gap.setAttribute('aria-hidden', 'true'); items.push(gap); }
      items.push(button(String(n), n, { current: n === page, name: `${n}페이지` }));
    });
    const next = button('다음', page + 1, { name: '다음 페이지' }); next.disabled = page >= pages; items.push(next);
    pager.replaceChildren(...items);
  }
  function goPage(target) { page = target; writeUrl(); loadPosts().then(() => $('board-list-title').scrollIntoView?.({ block: 'start' })); }
  async function loadPosts() {
    const version = ++generation;
    list.replaceChildren(); $('board-table').hidden = true; pager.hidden = true; status.textContent = '불러오는 중...';
    list.setAttribute('aria-busy', 'true');
    try {
      const params = new URLSearchParams();
      if (filter.sido) params.set('sido', filter.sido);
      if (filter.district) params.set('district', filter.district);
      if (query) params.set('q', query);
      params.set('sort', sort); params.set('page', String(page));
      const data = await api(`/api/board/posts?${params}`);
      if (version !== generation) return;
      posts = data.posts || []; total = Number(data.total) || 0; pages = Number(data.pages) || 1; page = Number(data.page) || 1;
      loadedFor = userKey(); writeUrl();
      status.textContent = total ? `${query ? `"${query}" 검색 결과 ` : '총 '}${total}개 · ${page} / ${pages} 페이지` : (query ? `"${query}"에 맞는 글이 없어요.` : (filter.sido ? '이 지역에는 아직 추천 글이 없어요. 첫 글을 남겨 보세요.' : '아직 추천 글이 없어요. 첫 글을 남겨 보세요.'));
      renderPosts();
    } catch (error) {
      if (version !== generation) return;
      status.textContent = error.message; posts = []; renderPosts();
    } finally { if (version === generation) list.setAttribute('aria-busy', 'false'); }
  }
  searchForm.addEventListener('submit', event => { event.preventDefault(); query = searchInput.value.trim().replace(/\s+/g, ' ').slice(0, 40); page = 1; writeUrl(); loadPosts(); });
  sortSelect.addEventListener('change', () => { sort = sortSelect.value; page = 1; writeUrl(); loadPosts(); });
  $('board-search-clear').addEventListener('click', () => { searchInput.value = ''; query = ''; page = 1; writeUrl(); loadPosts(); searchInput.focus(); });

  // ---- 글 보기 ----
  function showList({ reload = false, focusRow = null } = {}) {
    openPostId = null; detailVersion++; detailView.hidden = true; listView.hidden = false; detailView.replaceChildren(); writeUrl();
    if (reload) loadPosts();
    const link = focusRow && [...list.querySelectorAll('.board-row-link')].find(a => a.getAttribute('href') === `?post=${encodeURIComponent(focusRow)}`);
    (link || $('board-list-title')).focus?.({ preventScroll: false });
  }
  async function openPost(id) {
    if (!composeSection.hidden) setCompose(false);
    openPostId = id; const version = ++detailVersion; writeUrl();
    listView.hidden = true; detailView.hidden = false;
    const loading = document.createElement('p'); loading.className = 'board-status'; loading.setAttribute('role', 'status'); loading.textContent = '불러오는 중...';
    detailView.replaceChildren(backButton(id), loading);
    try {
      const data = await api(`/api/board/posts?id=${encodeURIComponent(id)}`);
      if (version !== detailVersion) return;
      detailView.replaceChildren(backButton(id), renderDetail(data.post));
      const listed = posts.find(entry => entry.id === id);
      if (listed) { listed.viewCount = data.post.viewCount; listed.likeCount = data.post.likeCount; listed.commentCount = data.post.commentCount; }
      detailView.querySelector('h2')?.focus();
      window.scrollTo?.({ top: 0 });
    } catch (error) { if (version === detailVersion) loading.textContent = error.message; }
  }
  function backButton(id) {
    const button = document.createElement('button'); button.type = 'button'; button.className = 'board-secondary board-back'; button.textContent = '목록으로';
    button.addEventListener('click', () => { renderPosts(); showList({ focusRow: id }); });
    return button;
  }
  function renderDetail(item) {
    const article = document.createElement('article'); article.className = 'board-post board-detail-post';
    const head = document.createElement('header'); head.className = 'board-detail-head';
    const heading = document.createElement('h2'); heading.tabIndex = -1;
    const tag = document.createElement('span'); tag.className = 'board-tag'; tag.textContent = `[${regionLabel(item.sido, item.district)}]`;
    const title = document.createElement('span'); title.textContent = item.title;
    heading.append(tag, ' ', title);
    const meta = document.createElement('p'); meta.className = 'board-post-head';
    let name;
    if (item.author?.id) { name = document.createElement('a'); name.href = `/profile.html?id=${encodeURIComponent(item.author.id)}`; } else name = document.createElement('span');
    name.className = 'board-author'; name.textContent = item.author?.nickname || '알 수 없음';
    const time = document.createElement('time'); time.dateTime = new Date(item.createdAt * 1000).toISOString(); time.textContent = formatTime(item.createdAt);
    const edited = document.createElement('span'); edited.className = 'board-edited'; edited.textContent = '(수정됨)'; edited.hidden = !item.updatedAt;
    const counts = document.createElement('span'); counts.className = 'board-detail-counts';
    const paintCounts = () => { counts.textContent = `조회 ${item.viewCount || 0} · 추천 ${item.likeCount || 0}`; };
    paintCounts();
    meta.append(name, time, edited, counts);
    head.append(heading, meta); article.append(head);
    if (item.place) {
      const place = document.createElement('p'); place.className = 'board-post-place';
      const placeTitle = document.createElement('strong'); placeTitle.textContent = item.place.name;
      const detail = document.createElement('span'); detail.textContent = [item.place.categoryName, item.place.address].filter(Boolean).join(' · ');
      place.append(placeTitle, detail); article.append(place);
    }
    const body = document.createElement('p'); body.className = 'board-post-body'; body.textContent = item.body;
    article.append(body);
    const actions = document.createElement('div'); actions.className = 'board-post-actions';
    const like = document.createElement('button'); like.type = 'button'; like.className = 'board-like';
    const paintLike = () => { like.textContent = `추천 ${item.likeCount || 0}`; like.setAttribute('aria-pressed', item.liked ? 'true' : 'false'); paintCounts(); };
    paintLike(); like.addEventListener('click', () => toggleLike(item, like, paintLike));
    actions.append(like);
    if (item.mine) {
      const edit = document.createElement('button'); edit.type = 'button'; edit.textContent = '수정'; edit.setAttribute('aria-label', '내 글 수정');
      edit.addEventListener('click', () => startEdit(item, article, heading, title, body, edited, actions)); actions.append(edit);
      const remove = document.createElement('button'); remove.type = 'button'; remove.textContent = '삭제'; remove.setAttribute('aria-label', '내 글 삭제');
      remove.addEventListener('click', () => removePost(item, remove)); actions.append(remove);
    } else {
      const report = document.createElement('button'); report.type = 'button'; report.textContent = '신고'; report.setAttribute('aria-label', `${item.author?.nickname || ''} 글 신고`.trim());
      report.addEventListener('click', () => openReport('post', item.id, report)); actions.append(report);
    }
    const commentTitle = document.createElement('h3'); commentTitle.className = 'board-comments-title';
    const paintToggle = () => { commentTitle.textContent = `댓글 ${item.commentCount || 0}`; const listed = posts.find(entry => entry.id === item.id); if (listed) listed.commentCount = item.commentCount; };
    paintToggle();
    const panel = document.createElement('div'); panel.className = 'board-comments';
    article.append(actions, commentTitle, panel);
    openComments(item, panel, paintToggle);
    return article;
  }

  async function toggleLike(item, button, paint) {
    if (!signedIn()) { requireLogin(); return; }
    const epoch = userKey(), next = !item.liked;
    button.disabled = true;
    try {
      const data = await post('/api/board/likes', { postId: item.id, liked: next });
      if (epoch !== userKey()) return;
      item.liked = !!data.liked; item.likeCount = Number(data.likeCount) || 0; paint();
      const listed = posts.find(entry => entry.id === item.id); if (listed) listed.likeCount = item.likeCount;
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
    // 글 보기를 닫아 패널이 화면에서 빠지면 리스너를 정리합니다.
    const syncAuth = () => { if (ctx.attached && !panel.isConnected) { document.removeEventListener('place-auth-change', syncAuth); return; } form.hidden = !signedIn(); signin.hidden = signedIn(); if (!signedIn()) input.value = ''; };
    syncAuth(); ctx.attached = true; document.addEventListener('place-auth-change', syncAuth);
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

  // 글 수정: 제목·본문 입력란으로 바꾸고 저장하면 상세와 목록의 제목을 함께 갱신합니다. 입력 내용은 textContent/value로만 다룹니다.
  function startEdit(item, article, heading, titleSpan, bodyEl, edited, actions) {
    const form = document.createElement('form'); form.className = 'board-edit-form';
    const titleLabel = document.createElement('label'); titleLabel.textContent = '제목';
    const titleField = document.createElement('input'); titleField.type = 'text'; titleField.maxLength = 60; titleField.value = item.title; titleLabel.append(titleField);
    const bodyLabel = document.createElement('label'); bodyLabel.textContent = '본문';
    const bodyField = document.createElement('textarea'); bodyField.rows = 6; bodyField.maxLength = MAX_BODY; bodyField.value = item.body; bodyLabel.append(bodyField);
    const message = document.createElement('p'); message.className = 'board-form-status'; message.setAttribute('role', 'status');
    const row = document.createElement('div'); row.className = 'board-form-row';
    const cancel = document.createElement('button'); cancel.type = 'button'; cancel.className = 'board-secondary'; cancel.textContent = '취소';
    const save = document.createElement('button'); save.type = 'submit'; save.className = 'board-primary'; save.textContent = '저장';
    row.append(cancel, save); form.append(titleLabel, bodyLabel, row, message);
    bodyEl.hidden = true; actions.hidden = true; bodyEl.after(form); titleField.focus();
    const close = () => { form.remove(); bodyEl.hidden = false; actions.hidden = false; };
    cancel.addEventListener('click', () => { close(); actions.querySelector('button:nth-child(2)')?.focus(); });
    form.addEventListener('submit', async event => {
      event.preventDefault();
      const nextTitle = titleField.value.trim(), nextBody = bodyField.value.trim();
      if (!nextTitle) { message.textContent = '제목을 입력해 주세요.'; titleField.focus(); return; }
      if (!nextBody) { message.textContent = '본문을 입력해 주세요.'; bodyField.focus(); return; }
      save.disabled = true; message.textContent = '저장하는 중...';
      try {
        await api('/api/board/posts', { method: 'PATCH', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ id: item.id, title: nextTitle, body: nextBody }) });
        item.title = nextTitle; item.body = nextBody; item.updatedAt = Math.floor(Date.now() / 1000);
        titleSpan.textContent = nextTitle; bodyEl.textContent = nextBody; edited.hidden = false;
        const listed = posts.find(entry => entry.id === item.id); if (listed) listed.title = nextTitle;
        close(); status.textContent = '글을 수정했어요.'; heading.focus();
      } catch (error) { save.disabled = false; message.textContent = error.message; }
    });
  }

  async function removePost(item, button) {
    if (!window.confirm('이 글을 삭제할까요?')) return;
    button.disabled = true;
    try {
      await api(`/api/board/posts?id=${encodeURIComponent(item.id)}`, { method: 'DELETE' });
      posts = posts.filter(entry => entry.id !== item.id); renderPosts();
      showList();
      status.textContent = '글을 삭제했어요.';
    } catch (error) { button.disabled = false; status.textContent = error.message; }
  }

  // ---- 글쓰기: 지역 · 제목 · 장소 · 본문 ----
  function updateCount() { $('board-count').textContent = `${bodyInput.value.length} / ${MAX_BODY}`; }
  const fillSelect = (select, values, selected, placeholder) => {
    const first = document.createElement('option'); first.value = ''; first.textContent = placeholder;
    select.replaceChildren(first, ...values.map(value => { const option = document.createElement('option'); option.value = value; option.textContent = value; return option; }));
    select.value = values.includes(selected) ? selected : '';
  };
  const composeRegion = () => (composeSido.value && composeDistrict.value ? { sido: composeSido.value, district: composeDistrict.value } : null);
  function paintComposeRegion(sido, district) {
    fillSelect(composeSido, sidoNames(), sido, '시·도 선택');
    fillSelect(composeDistrict, composeSido.value ? regions[composeSido.value] : [], district, '시·군·구 선택');
    composeDistrict.disabled = !composeSido.value;
  }
  composeSido.addEventListener('change', () => { paintComposeRegion(composeSido.value, ''); clearAttachment(); });
  composeDistrict.addEventListener('change', clearAttachment);
  // 글쓰기 창은 기본으로 닫혀 있고 '글쓰기' 버튼으로 엽니다. 로그아웃되면 닫습니다.
  function setCompose(open) {
    composeSection.hidden = !open; composeOpen.setAttribute('aria-expanded', String(open));
    if (open) {
      if (!composeRegion()) paintComposeRegion(filter.sido, filter.district);
      composeSection.scrollIntoView?.({ block: 'nearest' });
      (composeRegion() ? titleInput : composeSido).focus();
    }
  }
  function updateCompose() { if (!signedIn() && !composeSection.hidden) setCompose(false); }
  composeOpen.addEventListener('click', () => { if (!signedIn()) { requireLogin(); return; } if (openPostId) showList(); setCompose(composeSection.hidden); });
  $('board-compose-close').addEventListener('click', () => { setCompose(false); composeOpen.focus(); });
  function clearAttachment() { attached = null; $('board-attached').hidden = true; $('board-attached-name').textContent = ''; }
  function setAttachment(place) { attached = place; $('board-attached-name').textContent = `${place.name}${place.address ? ` · ${place.address}` : ''}`; $('board-attached').hidden = false; }
  bodyInput.addEventListener('input', updateCount);
  $('board-attached-remove').addEventListener('click', () => { clearAttachment(); $('board-attach-open').focus(); });

  form.addEventListener('submit', async event => {
    event.preventDefault();
    if (sending) return;
    if (!signedIn()) { requireLogin(); return; }
    const region = composeRegion(), title = titleInput.value.trim(), text = bodyInput.value.trim();
    if (!region) { formStatus.textContent = '글을 올릴 지역을 골라 주세요.'; (composeSido.value ? composeDistrict : composeSido).focus(); return; }
    if (!title) { formStatus.textContent = '제목을 입력해 주세요.'; titleInput.focus(); return; }
    if (!text) { formStatus.textContent = '본문을 입력해 주세요.'; bodyInput.focus(); return; }
    sending = true; $('board-submit').disabled = true; formStatus.textContent = '올리는 중...';
    const epoch = userKey();
    try {
      const created = await post('/api/board/posts', { sido: region.sido, district: region.district, title, body: text, ...(attached ? { placeId: attached.id } : {}) });
      if (epoch !== userKey()) return;
      if (epoch !== userKey()) return;
      titleInput.value = ''; bodyInput.value = ''; updateCount(); clearAttachment(); formStatus.textContent = '';
      setCompose(false);
      // 글을 올린 지역이 지금 목록에 포함되지 않으면 그 지역 목록으로 옮깁니다.
      const inFilter = !filter.sido || (filter.sido === region.sido && (!filter.district || filter.district === region.district));
      if (!inFilter) showFilter({ sido: region.sido, district: region.district }, { reload: false });
      await loadPosts();
      status.textContent = `추천 글을 올렸어요. ${status.textContent}`;
      composeOpen.focus();
    } catch (error) { if (epoch === userKey()) formStatus.textContent = error.message; }
    finally { sending = false; $('board-submit').disabled = false; }
  });

  // ---- 장소 첨부(글쓰기에서 고른 지역 안에서 검색) ----
  const placeStatus = $('board-place-status'), placeResults = $('board-place-results');
  $('board-attach-open').addEventListener('click', () => {
    if (!composeRegion()) { formStatus.textContent = '장소를 찾을 지역을 먼저 골라 주세요.'; (composeSido.value ? composeDistrict : composeSido).focus(); return; }
    searchVersion++; placeResults.replaceChildren(); placeStatus.textContent = ''; $('board-place-query').value = '';
    placeDialog.showModal(); $('board-place-query').focus();
  });
  $('board-place-close').addEventListener('click', () => placeDialog.close());
  placeDialog.addEventListener('close', () => { searchVersion++; $('board-attach-open').focus(); });
  $('board-place-form').addEventListener('submit', async event => {
    event.preventDefault();
    const placeQuery = $('board-place-query').value.trim(), version = ++searchVersion, region = composeRegion();
    if (!region) return;
    if (placeQuery.length < 2) { placeStatus.textContent = '두 글자 이상 입력해 주세요.'; return; }
    placeStatus.textContent = '검색 중...'; placeResults.replaceChildren();
    try {
      const result = await window.searchPublicCatalog(region.sido, region.district, placeQuery);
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
    if (!signedIn()) { titleInput.value = ''; bodyInput.value = ''; updateCount(); clearAttachment(); formStatus.textContent = ''; closeReport(); if (placeDialog.open) placeDialog.close(); }
    if (!authReady) { authReady = true; maybeStart(); return; }
    if (started && loadedFor !== null && loadedFor !== userKey()) { loadPosts(); if (openPostId) openPost(openPostId); }
  }
  document.addEventListener('place-auth-change', onAuthChange);

  function maybeStart() {
    if (started || !regionsReady || !authReady) return;
    started = true; updateCompose(); loadPosts();
    const postId = new URLSearchParams(location.search).get('post');
    if (postId && /^[0-9a-f-]{36}$/.test(postId)) openPost(postId);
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
    readListState();
    showFilter(initialFilter(), { reload: false, keepPage: true });
    paintComposeRegion(filter.sido, filter.district);
    maybeStart();
  }
  init();
})();
