const { test } = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { resolve } = require('node:path');
const vm = require('node:vm');

test('adding a search result gives the marker a stable bounded hit target', async () => {
  class Element {
    constructor(tag = 'div') { this.tag = tag; this.children = []; this.listeners = {}; this.attrs = {}; this.value = ''; this.dataset = {}; this.hidden = false; this.style = {}; this.classList = { toggle: (name, on) => { const names = new Set((this.attrs.class || '').split(' ').filter(Boolean)); if (on) names.add(name); else names.delete(name); this.attrs.class = [...names].join(' '); } }; }
    addEventListener(type, fn) { (this.listeners[type] ||= []).push(fn); }
    dispatch(type, extra = {}) { for (const fn of this.listeners[type] || []) fn({ target: this, currentTarget: this, preventDefault() {}, stopPropagation() {}, stopImmediatePropagation() {}, ...extra }); }
    click() { this.dispatch('click'); }
    append(...children) { children.forEach(child => { child.parent = this; }); this.children.push(...children); }
    contains(node) { return this === node || this.children.some(child => child.contains?.(node)); }
    replaceChildren(...children) { this.children = children; }
    remove() { if (this.parent) this.parent.children = this.parent.children.filter(item => item !== this); }
    setAttribute(key, value) { this.attrs[key] = String(value); }
    removeAttribute(key) { delete this.attrs[key]; }
    closest(selector) { const name = selector.replace(/^\./, ''); for (let node = this; node; node = node.parent) if ((node.attrs.class || '').split(' ').includes(name)) return node; return null; }
    get parentNode() { return this.parent; }
    cloneNode() { const copy = new Element(this.tag); copy.attrs = { ...this.attrs }; return copy; }
    querySelector(selector) { if (selector === '#place-markers') return this.children.find(child => child.id === 'place-markers'); return null; }
    querySelectorAll() { return []; }
    getBoundingClientRect() { return {left:10,right:30,top:10,bottom:30,x:10,y:10,width:20,height:20}; }
    focus() { this.focused = true; }
    showModal() { this.open = true; }
    close() { this.open = false; this.dispatch('close'); }
  }
  const ids = new Map();
  const get = id => { if (!ids.has(id)) ids.set(id, new Element()); return ids.get(id); };
  const filters = ['again','want','avoid'].map(value => { const e = new Element('button'); e.dataset.intent = value; return e; });
  get('map-visit-filter').querySelectorAll = () => filters;
  const svg = get('region-map'); svg.viewBox = { baseVal: { width: 1, height: 1 } };
  svg.querySelector = selector => selector === '#place-markers' ? svg.children.find(child => child.id === 'place-markers') : null;
  let selected = ['restaurant','cafe','stay','shopping','beauty','medical','culture','education','other'];
  const all = { value:'all', checked:true }; const legend = new Element();
  const legendIcons = new Map(selected.map(value => { const icon = new Element('svg'); icon.attrs['data-category'] = value; return [value, icon]; }));
  legend.querySelector = selector => {
    const match = selector.match(/^input\[value="([a-z]+)"\]$/);
    if (match && match[1] !== 'all') return { parentElement: { querySelector: () => legendIcons.get(match[1]) } };
    return all;
  };
  legend.querySelectorAll = selector => selected.map(value => ({ value, checked:true }));
  const view = new Element(); view.dataset.view = 'mine';
  const popular = new Element(); popular.dataset.view = 'popular';
  const listeners = {};
  const document = {
    getElementById: get,
    querySelector(selector) { if (selector === '.place-legend') return legend; if (selector === '[data-view="mine"]') return view; return null; },
    querySelectorAll(selector) { return selector === '.place-view' ? [view, popular] : []; },
    activeElement: null,
    createElement(tag) { return new Element(tag); },
    createElementNS(ns, tag) { return new Element(tag); },
    createTextNode(text) { return { textContent: text }; },
    addEventListener(type, fn) { (listeners[type] ||= []).push(fn); }
  };
  const place = { id: 'biz:MA123', name: '테스트 카페', x: '127', y: '37.5', category: 'cafe', address: '주소' };
  let failRecords = false;
  const fetch = async url => { if (failRecords && url.startsWith('/api/places/records?')) throw new Error('network error'); return { ok: true, headers: { get: () => 'application/json' }, json: async () => url.startsWith('/api/places/search') ? { places: [place] } : url.startsWith('/api/places/records?') ? { records: [{ place_id: 'biz:MA123', name: '테스트 카페', longitude: 127, latitude: 37.5, category: 'cafe', alias: '', tags: ['조용함'], note:'개인 메모', visit_status:'again', visit_date:'2026-10-25' }] } : { ok: true } }; };
  const context = { document, window: { placeCurrentUser: { id: 'u' }, confirm: () => false, innerHeight: 800, matchMedia: () => ({ matches: false }) }, fetch, URLSearchParams, AbortController, setTimeout, clearTimeout, console };
  vm.runInNewContext(readFileSync(resolve(__dirname, '../public/assets/js/places.js'), 'utf8'), context);
  const shapes = [{ geometry: { type: 'Polygon', coordinates: [[[126,37],[128,37],[128,38],[126,38],[126,37]]] } }];
  for (const fn of listeners['place-region-change']) fn({ detail: { sido: '서울', district: '강남', shapes } });
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(view.attrs['aria-pressed'], 'true', 'signed-in region entry defaults to my map');
  view.click(); await new Promise(resolve => setImmediate(resolve));
  get('place-search-open').click(); await new Promise(resolve => setImmediate(resolve));
  get('place-query').value = '카페'; get('place-search-form').dispatch('submit'); await new Promise(resolve => setImmediate(resolve));
  const result = get('place-search-results').children[0]; assert.ok(result);
  result.children[2].dispatch('submit'); await new Promise(resolve => setImmediate(resolve));
  const markerLayer = svg.children.find(child => child.id === 'place-markers'); assert.ok(markerLayer);
  const position = markerLayer.children[0], marker = position.children[0], hit = marker.children[0], hitArea = hit.children[0], icon = hit.children[1];
  assert.match(position.attrs.transform, /^translate\(/); assert.equal(position.attrs.class, 'place-marker-position'); assert.equal(marker.attrs.class, 'place-marker');
  assert.equal(hit.tag, 'g'); assert.equal(hit.attrs.class, 'place-marker-hit'); assert.equal(hit.attrs.role, 'button');
  assert.equal(hitArea.tag, 'circle'); assert.equal(hitArea.attrs.class, 'place-marker-hit-area');
  assert.ok(Number(hitArea.attrs.r) > 0);
  assert.match(icon.attrs.transform, /^scale\(/); assert.equal(icon.attrs['pointer-events'], 'none');
  assert.equal(icon.children[0].tag, 'path'); assert.equal(icon.children[0].attrs.fill, '#285ac1');
  assert.equal(icon.children[1].tag, 'circle'); assert.equal(icon.children[1].attrs.class, 'marker-center');
  assert.equal(icon.children[2].tag, 'svg'); assert.equal(icon.children[2].attrs.class, 'marker-category-icon');
  assert.equal(icon.children[2].attrs['data-category'], 'cafe', 'marker reuses the matching legend icon');
  assert.notEqual(icon.children[2], legendIcons.get('cafe'), 'legend icon remains in the legend');
  assert.equal(marker.attrs.role, undefined); assert.equal(marker.attrs.tabindex, undefined);
  svg.dispatch('pointermove', {clientX:100,clientY:100,buttons:0});
  assert.equal(get('marker-tooltip').hidden, true, 'blank map does not show a tooltip');
  svg.dispatch('click', {clientX:100,clientY:100}); assert.equal(get('place-detail').hidden, true, 'blank map does not open a detail');
  svg.dispatch('pointermove', {clientX:20,clientY:20,buttons:0});
  assert.equal(get('marker-tooltip').hidden, false, 'pointer over marker shows tooltip');
  const baseScale = Number(icon.attrs.transform.slice(6, -1));
  svg.dispatch('click', {clientX:20,clientY:20}); assert.equal(get('place-detail').hidden, false, 'marker opens its detail');
  assert.ok(hit.attrs.class.split(' ').includes('is-selected'), 'opened marker is highlighted');
  assert.equal(hit.attrs['aria-pressed'], 'true');
  assert.ok(Math.abs(Number(icon.attrs.transform.slice(6, -1)) - baseScale * 1.25) < 1e-9, 'selected marker is enlarged');
  assert.ok(['top', 'bottom'].includes(get('place-detail').dataset.dock), 'detail docks away from the selected marker');
  get('place-detail-close').click();
  assert.ok(!hit.attrs.class.split(' ').includes('is-selected'), 'closing the detail clears the highlight');
  assert.equal(hit.attrs['aria-pressed'], undefined); assert.ok(Math.abs(Number(icon.attrs.transform.slice(6, -1)) - baseScale) < 1e-9, 'closing restores marker size');
  const savedRow = get('saved-places').children[0];
  assert.equal(savedRow.children[0].tag, 'button');
  assert.ok(savedRow.children[0].children.some(child => child.className === 'saved-place-title'), 'list item shows the place name in its own element');
  savedRow.children[0].click(); assert.equal(get('place-detail').hidden, false);
  assert.equal(get('place-personal-details').hidden, false);
  assert.equal(get('place-personal-note').textContent, '개인 메모');
  assert.match(get('place-personal-visit').textContent, /2026-10-25/);
  savedRow.children[1].click(); assert.equal(get('saved-places').children.length, 1, 'cancelled deletion preserves the record');
  filters[1].click();
  assert.equal(get('saved-places').children.length, 0, 'visit filter hides records with a different status');
  const emptyLayer = svg.children.find(child => child.id === 'place-markers');
  assert.equal(emptyLayer.children.length, 0, 'visit filter hides matching map markers');
  filters[0].click();
  assert.equal(get('saved-places').children.length, 1);
  get('map-tag-filter').value = '산책'; get('map-tag-filter').dispatch('input');
  assert.equal(get('saved-places').children.length, 0, 'tag filter hides nonmatching records');
  get('map-tag-filter').value = '조용'; get('map-tag-filter').dispatch('input');
  assert.equal(get('saved-places').children.length, 1, 'tag filter matches a private tag');
  get('map-tag-filter').value = ''; get('map-tag-filter').dispatch('input');
  popular.click(); await new Promise(resolve => setImmediate(resolve));
  get('saved-places').children[0].children[0].click();
  assert.equal(get('place-personal-details').hidden, true, 'public modes do not show personal details');
  assert.equal(get('place-personal-note').textContent, '');
  view.click(); await new Promise(resolve => setImmediate(resolve));
  selected = ['restaurant']; legend.dispatch('change', {target:{value:'restaurant'}});
  assert.equal(get('saved-places').children.length, 0, 'list follows the category filter');
  failRecords = true; view.click(); await new Promise(resolve => setImmediate(resolve));
  assert.equal(svg.children.some(child => child.id === 'place-markers'), false, 'failed view reload cannot retain old private markers');
  assert.equal(get('place-detail').hidden, true);
  assert.equal(get('map-notice').hidden, false, 'load failure is also explained inside the map'); assert.equal(get('map-notice').dataset.kind, 'error');
  for (const fn of listeners['place-auth-change']) fn({detail:{signedIn:false}});
  assert.equal(get('saved-places').children.length, 0, 'logout immediately removes private places');
  assert.equal(get('place-detail').hidden, true, 'logout hides previously open place detail');
});
