(function () {
  'use strict';
  const $ = id => document.getElementById(id), dialog = $('mypage-dialog'), profilePage = document.body.classList.contains('mypage-route') ? $('profile-page') : null;
  const icons = { restaurant: '🍴', cafe: '☕', stay: '🛏', shopping: '🛍', beauty: '💇', medical: '⚕️', culture: '🎭', education: '📚', other: '📍' };
  const labels = { restaurant: '음식점', cafe: '카페·디저트', stay: '숙박', shopping: '쇼핑', beauty: '미용', medical: '의료', culture: '문화', education: '교육', other: '기타' };
  const visitLabels = { want:'가보고 싶은 곳', again:'다시 방문할 곳', avoid:'다시 방문하지 않을 곳' };
  let avatar = null, records = [], category = 'all', regionSido = 'all', regionDistrict = 'all', authEpoch = 0, loadGeneration = 0;
  let firstTab = window.location?.hash === '#places' ? 'places' : 'profile';
  const drafts = new Map();
  async function api(url, options) {
    const epoch = authEpoch;
    const response = await fetch(url, options);
    if (response.status === 401 && epoch === authEpoch && window.placeCurrentUser) { window.placeShowUser(null); $('auth-open')?.click(); }
    const data = await response.json();
    if (!response.ok) throw new Error(data.error || '요청을 처리하지 못했습니다.'); return data;
  }
  const patch = body => api('/api/auth/profile', { method: 'PATCH', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
  function showAvatar() { $('profile-avatar-preview').hidden = !avatar; $('avatar-placeholder').hidden = !!avatar; if (avatar) $('profile-avatar-preview').src = avatar; else $('profile-avatar-preview').removeAttribute('src'); }
  function fillProfile(user) {
    $('profile-username').value = user.username || ''; $('profile-username').readOnly = !!user.username;
    $('profile-username-hint').textContent = user.username ? '아이디는 변경할 수 없습니다.' : '기존 계정의 새 로그인 아이디를 설정해 주세요. 영문·숫자·밑줄 4~30자';
    $('profile-nickname').value = user.nickname; $('profile-email').value = user.email; $('profile-gender').value = user.gender || '';
    if ($('places-public')) $('places-public').checked = !!user.places_public;
    avatar = user.avatar || null; $('profile-avatar').value = ''; showAvatar();
  }
  $('places-public')?.addEventListener('change', async event => {
    const input = event.target, desired = input.checked, epoch = authEpoch;
    if (desired && !window.confirm('모든 장소의 이름, 위치와 방문 의향이 공개됩니다. 공개할까요?')) { input.checked = false; return; }
    input.disabled = true;
    try { await patch({ action: 'visibility', isPublic: desired }); if (epoch === authEpoch) { window.placeCurrentUser.places_public = desired ? 1 : 0; $('visibility-status').textContent = '공개 설정을 저장했습니다.'; document.dispatchEvent(new CustomEvent('place-records-change')); } }
    catch (error) { if (epoch === authEpoch) { input.checked = !desired; $('visibility-status').textContent = error.message; } }
    finally { input.disabled = false; }
  });
  function selectTab(name) {
    dialog.querySelectorAll('[data-tab]').forEach(button => button.setAttribute('aria-pressed', String(button.dataset.tab === name)));
    ['profile', 'places', 'password'].forEach(tab => { $(`mypage-${tab}`).hidden = tab !== name; });
    if (name === 'places') loadPlaces();
  }
  // The account control is a real anchor to /mypage.html; do not intercept it.
  $('mypage-close')?.addEventListener('click', () => dialog.close());
  dialog?.querySelectorAll('[data-tab]').forEach(button => button.addEventListener('click', () => selectTab(button.dataset.tab)));
  document.addEventListener('place-auth-change', event => {
    authEpoch++; loadGeneration++;
    if (!event.detail.signedIn) {
      drafts.clear(); records = []; avatar = null;
      if (profilePage) {
        profilePage.hidden = true;
        $('mypage-place-list').replaceChildren();
        $('profile-form').reset(); $('password-form').reset();
        $('place-record-search').value = ''; $('place-visit-filter').value = 'all'; category = 'all'; regionSido = 'all'; regionDistrict = 'all'; $('mypage-sido')?.replaceChildren(); $('mypage-district')?.replaceChildren();
        dialog.querySelectorAll('[data-category]').forEach(button => button.setAttribute('aria-pressed', String(button.dataset.category === 'all')));
        $('profile-status').textContent = ''; $('password-status').textContent = ''; $('mypage-places-status').textContent = '';
        showAvatar();
      }
    }
    if (!event.detail.signedIn && dialog?.open) dialog.close();
    if (profilePage && event.detail.signedIn) { profilePage.hidden = false; fillProfile(event.detail.user); selectTab(firstTab); firstTab = 'profile'; }
  });
  $('profile-avatar')?.addEventListener('change', async event => {
    const file = event.target.files[0]; if (!file) return;
    if (!['image/png', 'image/jpeg', 'image/webp'].includes(file.type) || file.size > 5 * 1024 * 1024) { $('profile-status').textContent = '5MB 이하의 PNG, JPEG 또는 WebP 이미지를 선택해 주세요.'; event.target.value = ''; return; }
    try {
      const bitmap = await createImageBitmap(file), canvas = document.createElement('canvas'); canvas.width = 192; canvas.height = 192;
      const ctx = canvas.getContext('2d'), size = Math.min(bitmap.width, bitmap.height);
      ctx.drawImage(bitmap, (bitmap.width-size)/2, (bitmap.height-size)/2, size, size, 0, 0, 192, 192); bitmap.close();
      avatar = canvas.toDataURL('image/jpeg', .85); showAvatar(); $('profile-status').textContent = '저장하기를 누르면 이미지가 적용됩니다.';
    } catch { $('profile-status').textContent = '이미지를 읽지 못했습니다.'; }
  });
  $('avatar-remove')?.addEventListener('click', () => { avatar = null; if ($('profile-avatar')) $('profile-avatar').value = ''; showAvatar(); });
  $('profile-form')?.addEventListener('submit', async event => {
    event.preventDefault(); const status = $('profile-status'), submit = event.currentTarget.querySelector('[type=submit]'); submit.disabled = true;
    const epoch = authEpoch;
    try { const result = await patch({ action: 'profile', username: $('profile-username').value, nickname: $('profile-nickname').value, gender: $('profile-gender').value, avatar }); if (epoch !== authEpoch) return; window.placeShowUser(result.user); fillProfile(result.user); status.textContent = '내 정보를 저장했습니다.'; }
    catch (error) { if (epoch === authEpoch) status.textContent = error.message; } finally { submit.disabled = false; }
  });
  $('password-form')?.addEventListener('submit', async event => {
    event.preventDefault(); const status = $('password-status'), form = event.currentTarget, data = Object.fromEntries(new FormData(form));
    if (data.newPassword !== data.passwordConfirm) { status.textContent = '새 비밀번호 확인이 일치하지 않습니다.'; return; }
    const submit = form.querySelector('[type=submit]'); submit.disabled = true; const epoch = authEpoch;
    try { await patch({ action: 'password', ...data }); if (epoch !== authEpoch) return; form.reset(); status.textContent = '비밀번호를 변경했습니다. 다른 기기의 로그인은 해제됩니다.'; }
    catch (error) { if (epoch === authEpoch) status.textContent = error.message; } finally { submit.disabled = false; }
  });
  function matchesPlaceFilters(record) {
    const query = ($('place-record-search')?.value || '').trim().toLocaleLowerCase();
    const filter = $('place-visit-filter')?.value ?? 'all';
    return (category === 'all' || record.category === category) && (regionSido === 'all' || record.region_sido === regionSido) && (regionDistrict === 'all' || record.region_district === regionDistrict) && (filter === 'all' || (record.visit_status || '') === filter) && [record.alias, record.name, record.address, record.region_sido, record.region_district, record.note, record.visit_date, ...(record.tags || [])].some(value => (value || '').toLocaleLowerCase().includes(query));
  }
  // 지역별 보기: 시·도 탭(저장한 장소가 있는 지역만, 개수 표시) → 선택하면 아래에 시·군·구 탭이 나옵니다.
  function paintRegionTabs() {
    const sidoCounts = new Map(), districtCounts = new Map();
    records.forEach(record => {
      if (!record.region_sido) return;
      sidoCounts.set(record.region_sido, (sidoCounts.get(record.region_sido) || 0) + 1);
      if (record.region_sido === regionSido) districtCounts.set(record.region_district, (districtCounts.get(record.region_district) || 0) + 1);
    });
    if (regionSido !== 'all' && !sidoCounts.has(regionSido)) { regionSido = 'all'; regionDistrict = 'all'; }
    if (regionDistrict !== 'all' && !districtCounts.has(regionDistrict)) regionDistrict = 'all';
    const sorted = map => [...map.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], 'ko'));
    window.paintTabRow($('mypage-sido'), [{ value: 'all', label: '전체', count: records.length }, ...sorted(sidoCounts).map(([value, count]) => ({ value, label: value, count }))], regionSido, value => { regionSido = value; regionDistrict = 'all'; renderPlaces(); });
    const sub = $('mypage-district'); sub.hidden = regionSido === 'all';
    if (regionSido === 'all') sub.replaceChildren();
    else window.paintTabRow(sub, [{ value: 'all', label: '전체', count: sidoCounts.get(regionSido) }, ...sorted(districtCounts).map(([value, count]) => ({ value, label: value, count }))], regionDistrict, value => { regionDistrict = value; renderPlaces(); });
    $('mypage-region').hidden = !records.length;
  }
  function renderPlaces() {
    const list = $('mypage-place-list'); list.replaceChildren();
    paintRegionTabs();
    const visible = records.filter(matchesPlaceFilters);
    $('mypage-places-status').textContent = visible.length ? `${visible.length}개의 장소` : (records.length ? '조건에 맞는 장소가 없어요.' : '아직 저장한 장소가 없어요. 지도에서 장소를 추가해 보세요.');
    visible.forEach(record => {
      const li = document.createElement('li'), info = document.createElement('div'), link = document.createElement('a'), region = document.createElement('small'), toggle = document.createElement('button');
      if (/^\d+$/.test(record.place_id)) { link.href = `https://place.map.kakao.com/${encodeURIComponent(record.place_id)}`; link.target = '_blank'; link.rel = 'noopener noreferrer'; }
      link.textContent = `${icons[record.category] || icons.other} ${record.alias || record.name || '기존 카카오 장소 보기'}${record.name ? '' : ' ↗'}`;
      region.textContent = `${record.region_sido} ${record.region_district} · ${labels[record.category] || labels.other}`; info.append(link, region);
      const badges = document.createElement('div'); badges.className = 'record-badges';
      function updateBadges() {
        badges.replaceChildren();
        if (visitLabels[record.visit_status]) { const badge = document.createElement('span'); badge.className = 'visit-badge'; badge.textContent = visitLabels[record.visit_status]; badges.append(badge); }
        if (record.visit_date) { const badge = document.createElement('span'); badge.textContent = `방문일 ${record.visit_date}`; badges.append(badge); }
        (record.tags || []).forEach(tag => { const badge = document.createElement('button'); badge.type = 'button'; badge.textContent = `#${tag}`; badge.setAttribute('aria-label', `${tag} 태그로 검색`); badge.addEventListener('click', () => { $('place-record-search').value = tag; renderPlaces(); $('place-record-search').focus(); }); badges.append(badge); });
        badges.hidden = !badges.children.length;
      }
      updateBadges(); info.append(badges);
      const editor = document.createElement('form'), noteLabel = document.createElement('label'), note = document.createElement('textarea'), visitLabel = document.createElement('label'), visit = document.createElement('select'), dateLabel = document.createElement('label'), visitDate = document.createElement('input'), tagLabel = document.createElement('label'), tagInput = document.createElement('input'), save = document.createElement('button'), message = document.createElement('p');
      editor.className = 'place-record-editor';
      const draft = drafts.get(record.place_id) || { note: record.note || '', visitStatus: record.visit_status || '', visitDate: record.visit_date || '', tags: (record.tags || []).join(', ') };
      noteLabel.textContent = '나만의 메모'; note.maxLength = 1000; note.rows = 3; note.value = draft.note; noteLabel.append(note);
      visitLabel.textContent = '방문 상태';
      [['want', '가보고 싶은 곳'], ['again', '다시 방문할 곳'], ['avoid', '다시 방문하지 않을 곳']].forEach(([value, text]) => { const option = document.createElement('option'); option.value = value; option.textContent = text; visit.append(option); });
      visit.value = draft.visitStatus; visitLabel.append(visit); save.type = 'submit'; save.textContent = '기록 저장'; message.setAttribute('role', 'status');
      dateLabel.textContent = '방문 날짜 (선택)'; visitDate.type = 'date'; visitDate.min = '1900-01-01'; visitDate.max = '2100-12-31'; visitDate.value = draft.visitDate || ''; dateLabel.append(visitDate);
      tagLabel.textContent = '나만의 태그 (쉼표로 구분, 최대 8개)'; tagInput.type = 'text'; tagInput.maxLength = 167; tagInput.placeholder = '예: 조용함, 작업하기 좋은'; tagInput.value = draft.tags; tagLabel.append(tagInput);
      const rememberDraft = () => drafts.set(record.place_id, { note: note.value, visitStatus: visit.value, visitDate: visitDate.value, tags: tagInput.value });
      note.addEventListener('input', rememberDraft); visit.addEventListener('change', rememberDraft); visitDate.addEventListener('change', rememberDraft); tagInput.addEventListener('input', rememberDraft);
      editor.append(noteLabel, visitLabel, dateLabel, tagLabel, save, message);
      editor.addEventListener('submit', async event => {
        event.preventDefault(); save.disabled = true; message.textContent = '저장 중...';
        const epoch = authEpoch, tagText = tagInput.value, saved = { note: note.value, visitStatus: visit.value, visitDate: visitDate.value, tags: tagText.split(',').map(tag => tag.trim()).filter(Boolean) };
        try { await api('/api/places/records', { method: 'PATCH', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ action: 'details', placeId: record.place_id, ...saved }) }); if (epoch !== authEpoch) return; record.note = saved.note; record.visit_status = saved.visitStatus; record.visit_date = saved.visitDate; record.tags = saved.tags; updateBadges(); if (note.value === saved.note && visit.value === saved.visitStatus && visitDate.value === saved.visitDate && tagInput.value === tagText) { drafts.delete(record.place_id); if (!matchesPlaceFilters(record)) { renderPlaces(); $('mypage-places-status').textContent += ' 기록을 저장했으며 현재 조건에 맞지 않아 숨겼어요.'; } else message.textContent = '기록을 저장했습니다.'; } else message.textContent = '저장 후 바뀐 내용은 다시 저장해 주세요.'; }
        catch (error) { if (epoch === authEpoch) message.textContent = error.message; } finally { save.disabled = false; }
      });
      const details = document.createElement('details'), summary = document.createElement('summary'); summary.textContent = '메모·방문 기록·태그'; details.append(summary, editor);
      info.append(details); li.append(info); list.append(li);
    });
  }
  async function loadPlaces() { const generation = ++loadGeneration, epoch = authEpoch; records = []; $('mypage-place-list').replaceChildren(); $('mypage-places-status').textContent = '불러오는 중...'; try { const result = await api('/api/places/records?mode=mypage'); if (generation !== loadGeneration || epoch !== authEpoch) return; records = result.records || []; renderPlaces(); } catch (error) { if (generation === loadGeneration && epoch === authEpoch) $('mypage-places-status').textContent = error.message; } }
  dialog?.querySelectorAll('[data-category]').forEach(button => button.addEventListener('click', () => { category = button.dataset.category; dialog.querySelectorAll('[data-category]').forEach(item => item.setAttribute('aria-pressed', String(item === button))); renderPlaces(); }));
  $('place-record-search')?.addEventListener('input', renderPlaces);
  $('place-visit-filter')?.addEventListener('change', renderPlaces);
})();
