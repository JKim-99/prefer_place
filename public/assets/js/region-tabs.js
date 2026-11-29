(function () {
  'use strict';
  // 시·도 / 시·군·구를 탭 형태로 고르는 공용 도우미(게시판·마이페이지). 선택 상태는 aria-pressed로 표시합니다.
  // items: [{ value, label, count? }] — 글자는 textContent로만 넣습니다.
  window.paintTabRow = function paintTabRow(container, items, selected, onSelect) {
    if (!container) return;
    const hadFocus = container.contains(document.activeElement);
    let current = null;
    container.replaceChildren(...items.map(item => {
      const button = document.createElement('button');
      button.type = 'button'; button.dataset.value = item.value;
      button.setAttribute('aria-pressed', String(item.value === selected));
      button.append(document.createTextNode(item.label));
      if (item.count != null) { const count = document.createElement('span'); count.className = 'tab-count'; count.textContent = String(item.count); button.append(count); }
      button.addEventListener('click', () => onSelect(item.value));
      if (item.value === selected) current = button;
      return button;
    }));
    if (current) {
      if (hadFocus) current.focus({ preventScroll: true });
      // 선택한 탭이 가로 스크롤 밖에 있으면 보이는 위치로 옮깁니다(움직임 줄임 설정이면 즉시).
      const reduce = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
      current.scrollIntoView?.({ block: 'nearest', inline: 'center', behavior: reduce ? 'auto' : 'smooth' });
    }
  };
})();
