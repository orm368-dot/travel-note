// 지도: 장소 핀, 추천·비추천, 날짜별 점선 곡선 경로
import { db, uid } from './db.js';
import { state } from './app.js';
import { esc, TINTS, tripDays, todayIndex, weekday, sheet, toast, svgIcon } from './ui.js';
import { picto, PICTO_LABEL } from './picto.js';
import { PAPER_STYLE, POI_GROUPS } from './mapstyle.js';

// 일정 띠와 같은 날짜 색 (핀·경로는 조금 더 진하게)
const DAY_COLORS = ['#D9603F', '#3E9C84', '#D49A2A', '#4F86B0', '#8A5A3B'];
const dayColor = (n) => DAY_COLORS[(n - 1) % DAY_COLORS.length];
const PLACE_ICONS = ['pagoda', 'teacup', 'dango', 'train', 'bamboo', 'bridge', 'camera', 'book', 'cat', 'suitcase', 'plant', 'sign'];

const THUMB = '<path d="M7 11v9H4v-9z"/><path d="M7 11l4-7c1.5 0 2.6 1.2 2.1 3l-.9 3h5.4a2 2 0 0 1 2 2.3l-1.2 6a2 2 0 0 1-2 1.7H7"/>';
export const thumb = (kind, size = 22) => `<svg aria-hidden="true" class="thumb thumb-${kind}" width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="#fff" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><g ${kind === 'down' ? 'transform="rotate(180 12 12)"' : ''}>${THUMB}</g></svg>`;

let maplibre = null;
let map = null;
let markers = [];
let pressTimer = null;

async function loadMapLibre() {
  if (maplibre) return maplibre;
  if (!document.querySelector('link[data-ml]')) {
    const l = document.createElement('link');
    l.rel = 'stylesheet'; l.href = 'vendor/maplibre/maplibre-gl.css'; l.dataset.ml = '1';
    document.head.appendChild(l);
  }
  maplibre = await import('../vendor/maplibre/maplibre-gl.mjs');
  return maplibre;
}

export function cleanupMap() {
  clearTimeout(pressTimer);
  markers.forEach((m) => m.remove());
  markers = [];
  if (map) { map.remove(); map = null; }
}

const byOrder = (a, b) => a.day - b.day || a.order - b.order;

/** 두 점 사이를 살짝 휜 곡선으로 */
function curve(a, b, bend = 0.18) {
  const [x1, y1] = [a.lng, a.lat], [x2, y2] = [b.lng, b.lat];
  const mx = (x1 + x2) / 2, my = (y1 + y2) / 2;
  const dx = x2 - x1, dy = y2 - y1;
  const cx = mx - dy * bend, cy = my + dx * bend;
  const pts = [];
  for (let i = 0; i <= 24; i++) {
    const t = i / 24, u = 1 - t;
    pts.push([u * u * x1 + 2 * u * t * cx + t * t * x2, u * u * y1 + 2 * u * t * cy + t * t * y2]);
  }
  return pts;
}

function routeGeoJSON(places, activeDay) {
  const features = [];
  const days = [...new Set(places.map((p) => p.day))];
  for (const d of days) {
    const list = places.filter((p) => p.day === d).sort(byOrder);
    for (let i = 1; i < list.length; i++) {
      features.push({ type: 'Feature', properties: { color: dayColor(d), active: !activeDay || activeDay === d ? 1 : 0 },
        geometry: { type: 'LineString', coordinates: curve(list[i - 1], list[i], i % 2 ? 0.18 : -0.18) } });
    }
  }
  return { type: 'FeatureCollection', features };
}

export async function renderMap(view, _r, [dayArg] = []) {
  cleanupMap();
  const trip = state.trip;
  const days = tripDays(trip);
  const places = (await db.byIndex('places', 'tripId', trip.id)).sort(byOrder);
  const activeDay = Number(dayArg) || 0;
  const shown = activeDay ? places.filter((p) => p.day === activeDay) : places;

  const tabs = `<div class="day-tabs" role="tablist" aria-label="날짜 고르기">
    <a role="tab" href="#/map" aria-selected="${!activeDay}">전체</a>
    ${days.map((d) => `<a role="tab" href="#/map/${d.n}" aria-selected="${activeDay === d.n}" style="--c:${dayColor(d.n)}">DAY ${d.n}</a>`).join('')}
  </div>`;

  const groups = (activeDay ? days.filter((d) => d.n === activeDay) : days).map((d) => {
    const list = places.filter((p) => p.day === d.n);
    if (!list.length && !activeDay) return '';
    return `<section class="place-day">
      <h2 class="band" style="--tint:${TINTS[(d.n - 1) % TINTS.length]}"><span class="d">DAY ${d.n}</span><span>${d.date.getDate()} ${weekday(d.date)}</span></h2>
      ${list.length ? `<ol class="places">${list.map((p, i) => placeRow(p, i, list.length)).join('')}</ol>` : '<p class="note">아직 장소가 없어요.</p>'}
    </section>`;
  }).join('');

  view.innerHTML = `<div class="mapv">
    <div class="map-page">
      <div class="map-frame">
        <span class="tape" aria-hidden="true"></span>
        <div id="map" role="region" aria-label="여행 지도. 길게 누르면 그 자리에 장소를 넣어요"></div>
        <div class="map-note" id="map-note" hidden>지도 배경을 불러오지 못했어요. 핀과 경로만 보여요.</div>
        <button type="button" class="map-btn locate" data-locate aria-label="내 위치 보기"><svg aria-hidden="true" viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="12" cy="12" r="4"/><path d="M12 2v3M12 19v3M2 12h3M19 12h3"/></svg></button>
      </div>
    </div>
    <div class="place-page">
      <header class="sched-head"><div><div class="dates">추천·비추천과 다닌 길</div><h1>${esc(trip.title)} 지도</h1></div>
        <button type="button" class="btn" data-search>${svgIcon('plus', 18)}장소 넣기</button></header>
      ${tabs}
      <p class="map-hint">지도를 크게 키우면 가게·명소 이름이 나와요. 이름을 누르면 바로 넣고, 아무 데나 길게 눌러도 넣을 수 있어요.</p>
      ${places.length ? groups : `<div class="entry-empty">${picto('sign', 64)}<p>아직 넣은 장소가 없어요.<br>「장소 넣기」로 가볼 곳을 찾아보세요.</p></div>`}
    </div>
  </div>`;

  view.onclick = async (e) => {
    const b = e.target.closest('button');
    if (!b) return;
    if (b.hasAttribute('data-search')) return searchPlace(view, activeDay || todayIndex(trip) || 1);
    if (b.hasAttribute('data-locate')) return locate();
    const p = places.find((x) => x.id === b.dataset.id);
    if (!p) return;
    if (b.dataset.act === 'rate') {
      p.rating = p.rating === b.dataset.val ? '' : b.dataset.val;
      await db.put('places', p);
      return renderMap(view, _r, [dayArg]);
    }
    if (b.dataset.act === 'move') {
      const list = places.filter((x) => x.day === p.day).sort(byOrder);
      const i = list.indexOf(p), j = i + Number(b.dataset.val);
      if (j < 0 || j >= list.length) return;
      [list[i].order, list[j].order] = [list[j].order, list[i].order];
      await db.put('places', list[i]); await db.put('places', list[j]);
      return renderMap(view, _r, [dayArg]);
    }
    if (b.dataset.act === 'focus') {
      map?.flyTo({ center: [p.lng, p.lat], zoom: Math.max(map.getZoom(), 15) });
      document.querySelectorAll('.pin.is-focus').forEach((el) => el.classList.remove('is-focus'));
      markers.find((m) => m._placeId === p.id)?.getElement().classList.add('is-focus');
      if (window.matchMedia('(max-width: 699px)').matches) document.getElementById('map')?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      return;
    }
    if (b.dataset.act === 'edit') return editPlace(view, p);
  };

  // 지도 그리기
  let ml;
  try { ml = await loadMapLibre(); } catch (_) { document.getElementById('map').innerHTML = '<p class="note" style="padding:20px">지도를 열지 못했어요.</p>'; return; }
  if (!document.getElementById('map')) return; // 그새 다른 화면으로 갔어요
  const center = await tripCenter(trip, places);
  map = new ml.Map({
    container: 'map', style: PAPER_STYLE, center: center.lnglat, zoom: center.zoom,
    attributionControl: { compact: true }, dragRotate: false, pitchWithRotate: false,
  });
  map.touchZoomRotate.disableRotation();
  // 멀리서 볼 때는 핀 이름을 숨겨서 겹치지 않게
  const names = () => map.getContainer().classList.toggle('show-names', map.getZoom() >= 14);
  map.on('zoomend', names);
  map.once('idle', names);
  map.on('error', () => { if (!navigator.onLine) document.getElementById('map-note')?.removeAttribute('hidden'); });

  map.on('load', () => {
    map.addSource('route', { type: 'geojson', data: routeGeoJSON(places, activeDay) });
    map.addLayer({ id: 'route-under', type: 'line', source: 'route', layout: { 'line-cap': 'round' }, paint: { 'line-color': '#FFFDF7', 'line-width': 6, 'line-opacity': ['case', ['==', ['get', 'active'], 1], 0.9, 0.3] } });
    map.addLayer({ id: 'route', type: 'line', source: 'route', layout: { 'line-cap': 'round' }, paint: { 'line-color': ['get', 'color'], 'line-width': 3, 'line-dasharray': [1.6, 1.6], 'line-opacity': ['case', ['==', ['get', 'active'], 1], 1, 0.25] } });
  });

  // 핀
  for (const d of days) {
    const list = places.filter((p) => p.day === d.n);
    list.forEach((p, i) => {
      const el = document.createElement('button');
      el.type = 'button';
      el.className = `pin${activeDay && activeDay !== p.day ? ' is-dim' : ''}`;
      el.style.setProperty('--c', dayColor(p.day));
      el.setAttribute('aria-label', `DAY ${p.day} ${i + 1}번째: ${p.name}${p.rating === 'up' ? ', 추천' : p.rating === 'down' ? ', 비추천' : ''}`);
      el.innerHTML = `<span class="pin-drop"><span class="pin-n">${i + 1}</span></span>${p.rating ? `<span class="pin-th">${thumb(p.rating, 14)}</span>` : ''}<span class="pin-name">${esc(p.name)}</span>`;
      el.addEventListener('click', (ev) => {
        ev.stopPropagation();
        const row = view.querySelector(`.place[data-id="${p.id}"]`);
        view.querySelectorAll('.place.is-focus').forEach((r) => r.classList.remove('is-focus'));
        document.querySelectorAll('.pin.is-focus').forEach((x) => x.classList.remove('is-focus'));
        el.classList.add('is-focus');
        if (row) { row.classList.add('is-focus'); row.scrollIntoView({ behavior: 'smooth', block: 'nearest' }); }
      });
      const m = new ml.Marker({ element: el, anchor: 'bottom' }).setLngLat([p.lng, p.lat]).addTo(map);
      m._placeId = p.id;
      markers.push(m);
    });
  }
  if (shown.length > 1) {
    const bounds = new ml.LngLatBounds();
    shown.forEach((p) => bounds.extend([p.lng, p.lat]));
    map.fitBounds(bounds, { padding: 60, maxZoom: 15, duration: 0 });
  } else if (shown.length === 1) map.jumpTo({ center: [shown[0].lng, shown[0].lat], zoom: 15 });

  // 길게 눌러 장소 넣기
  const startPress = (lngLat) => {
    clearTimeout(pressTimer);
    pressTimer = setTimeout(() => newPlaceAt(view, lngLat, activeDay || todayIndex(trip) || 1), 600);
  };
  map.on('touchstart', (e) => { if (e.points.length === 1) startPress(e.lngLat); else clearTimeout(pressTimer); });
  ['touchend', 'touchcancel', 'movestart', 'zoomstart'].forEach((ev) => map.on(ev, () => clearTimeout(pressTimer)));
  map.on('contextmenu', (e) => newPlaceAt(view, e.lngLat, activeDay || todayIndex(trip) || 1));

  // 지도에 보이는 가게·명소 이름을 누르면 그 이름 그대로 넣기
  map.on('click', (e) => {
    const r = 12; // 손가락 크기만큼 넉넉하게
    const box = [[e.point.x - r, e.point.y - r], [e.point.x + r, e.point.y + r]];
    const f = map.queryRenderedFeatures(box, { layers: ['poi-label', 'poi-dot'] })[0];
    if (!f) return;
    const pr = f.properties;
    const [lng, lat] = f.geometry.coordinates;
    newPlaceAt(view, { lng, lat }, activeDay || todayIndex(trip) || 1, pr['name:ko'] || pr.name || '', poiIcon(pr.class, pr.subclass));
  });
  map.on('mousemove', (e) => {
    const hit = map.queryRenderedFeatures(e.point, { layers: ['poi-label', 'poi-dot'] }).length;
    map.getCanvas().style.cursor = hit ? 'pointer' : '';
  });

  function locate() {
    if (!navigator.geolocation) return toast('이 폰에서는 위치를 쓸 수 없어요');
    navigator.geolocation.getCurrentPosition((pos) => {
      const ll = [pos.coords.longitude, pos.coords.latitude];
      const el = document.createElement('div'); el.className = 'me-dot'; el.setAttribute('aria-hidden', 'true');
      markers.push(new ml.Marker({ element: el }).setLngLat(ll).addTo(map));
      map.flyTo({ center: ll, zoom: 15 });
    }, () => toast('위치를 가져오지 못했어요. 위치 권한을 확인해 주세요'), { enableHighAccuracy: true, timeout: 10000 });
  }
}

function placeRow(p, i, n) {
  return `<li class="place${p.rating ? ' rated-' + p.rating : ''}" data-id="${p.id}">
    <span class="pnum" style="--c:${dayColor(p.day)}" aria-hidden="true">${i + 1}</span>
    <button type="button" class="pfocus" data-act="focus" data-id="${p.id}" aria-label="${esc(p.name)} 지도에서 보기">${picto(p.icon || 'sign', 30)}</button>
    <button type="button" class="pname" data-act="edit" data-id="${p.id}" aria-label="${esc(p.name)} 고치기"><span class="hand">${esc(p.name)}</span>${p.memo ? `<small>${esc(p.memo)}</small>` : ''}</button>
    <span class="prate">
      <button type="button" class="tb up" data-act="rate" data-val="up" data-id="${p.id}" aria-pressed="${p.rating === 'up'}" aria-label="추천">${thumb('up', 16)}</button>
      <button type="button" class="tb down" data-act="rate" data-val="down" data-id="${p.id}" aria-pressed="${p.rating === 'down'}" aria-label="비추천">${thumb('down', 16)}</button>
    </span>
    <span class="porder">
      <button type="button" data-act="move" data-val="-1" data-id="${p.id}" ${i === 0 ? 'disabled' : ''} aria-label="${esc(p.name)} 앞으로">▲</button>
      <button type="button" data-act="move" data-val="1" data-id="${p.id}" ${i === n - 1 ? 'disabled' : ''} aria-label="${esc(p.name)} 뒤로">▼</button>
    </span>
  </li>`;
}

async function tripCenter(trip, places) {
  if (places.length) return { lnglat: [places[0].lng, places[0].lat], zoom: 13 };
  if (trip.center) return { lnglat: trip.center, zoom: 12 };
  try {
    const r = await geocode(trip.title, 1);
    if (r[0]) {
      trip.center = [r[0].lng, r[0].lat];
      await db.put('trips', trip);
      return { lnglat: trip.center, zoom: 12 };
    }
  } catch (_) { /* 오프라인 */ }
  return { lnglat: [127.5, 36], zoom: 3 };
}

// 오픈스트리트맵에는 해외 장소의 한국어 이름이 적은 편이라,
// 한글로 찾으면 한국어 위키백과(좌표가 있는 문서)도 같이 찾아서 합쳐요.
const HANGUL = /[\u3131-\u318E\uAC00-\uD7A3]/;

async function searchOsm(q, limit) {
  const params = new URLSearchParams({ q, format: 'jsonv2', limit: String(limit), 'accept-language': 'ko' });
  if (map) {
    const b = map.getBounds();
    params.set('viewbox', [b.getWest(), b.getNorth(), b.getEast(), b.getSouth()].map((v) => v.toFixed(4)).join(','));
  }
  const res = await fetch(`https://nominatim.openstreetmap.org/search?${params}`, { headers: { Accept: 'application/json' } });
  if (!res.ok) throw new Error('search failed');
  return (await res.json()).map((x) => ({ name: x.name || x.display_name.split(',')[0], addr: x.display_name, lat: Number(x.lat), lng: Number(x.lon) }));
}

async function searchKoWiki(q, limit) {
  const params = new URLSearchParams({
    action: 'query', format: 'json', origin: '*', generator: 'search', gsrsearch: q, gsrlimit: String(limit),
    prop: 'coordinates|description', colimit: 'max',
  });
  const res = await fetch(`https://ko.wikipedia.org/w/api.php?${params}`);
  if (!res.ok) throw new Error('wiki failed');
  const pages = Object.values((await res.json()).query?.pages || {});
  return pages
    .filter((pg) => pg.coordinates?.length)
    .sort((x, y) => x.index - y.index)
    .map((pg) => ({ name: pg.title, addr: pg.description ? `${pg.description} · 위키백과` : '위키백과', lat: pg.coordinates[0].lat, lng: pg.coordinates[0].lon }));
}

async function geocode(q, limit = 8) {
  const jobs = [searchOsm(q, limit)];
  if (HANGUL.test(q)) jobs.push(searchKoWiki(q, limit));
  const done = await Promise.allSettled(jobs);
  if (done.every((d) => d.status === 'rejected')) throw new Error('offline');
  const [osm, wiki] = done.map((d) => (d.status === 'fulfilled' ? d.value : []));
  const out = [];
  for (const r of [...(wiki || []), ...osm]) {
    // 같은 곳(약 150m 안, 같은 이름)은 한 번만
    if (!out.some((o) => Math.abs(o.lat - r.lat) < 0.0015 && Math.abs(o.lng - r.lng) < 0.0015)) out.push(r);
  }
  return out.slice(0, limit);
}

// ---------- 장소 찾기 ----------
async function searchPlace(view, day) {
  let results = [];
  const res = await sheet(`
    <h2>장소 찾기</h2>
    <div class="row" style="gap:8px;align-items:flex-end">
      <label class="field" style="flex:1">이름<input name="q" placeholder="예: 야사카 탑" autocomplete="off" enterkeyhint="search"></label>
      <button type="button" class="btn" data-go>찾기</button>
    </div>
    <p class="note" style="margin:-4px 0 0">유명한 곳은 한국어로 찾을 수 있어요. 작은 가게는 영어나 현지어로 찾거나, 지도를 길게 눌러 넣어 주세요.</p>
    <ul class="results" id="results" aria-live="polite"></ul>
    <div class="row"><button class="btn ghost" value="cancel" formnovalidate>닫기</button></div>`, {
    onOpen: (dlg) => {
      const input = dlg.querySelector('[name=q]');
      const out = dlg.querySelector('#results');
      input.focus();
      const go = async () => {
        const q = input.value.trim();
        if (!q) return;
        out.innerHTML = '<li class="note">찾는 중…</li>';
        try {
          results = await geocode(q);
          out.innerHTML = results.length
            ? results.map((r, i) => `<li><button class="result" value="pick-${i}" formnovalidate><b>${esc(r.name)}</b><small>${esc(r.addr)}</small></button></li>`).join('')
            : '<li class="note">찾는 장소가 없어요. 영어나 현지어 이름으로 찾거나, 지도를 길게 눌러 넣어 보세요.</li>';
        } catch (_) {
          out.innerHTML = '<li class="note">인터넷이 없어서 찾지 못했어요. 지도를 길게 눌러 그 자리에 넣을 수 있어요.</li>';
        }
      };
      dlg.querySelector('[data-go]').addEventListener('click', go);
      input.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); go(); } });
    },
  });
  if (!res || !res.action.startsWith('pick-')) return;
  const r = results[Number(res.action.slice(5))];
  await editPlace(view, { id: uid(), tripId: state.trip.id, day, name: r.name, lat: r.lat, lng: r.lng, rating: '', memo: '', icon: 'sign', order: Date.now(), isNew: true });
}

function poiIcon(cls, sub) {
  if (cls === 'cafe' || sub === 'tea') return 'teacup';
  if (POI_GROUPS.food.includes(cls)) return 'dango';
  if (cls === 'place_of_worship' || cls === 'castle' || cls === 'monument') return 'pagoda';
  if (cls === 'museum' || cls === 'art_gallery' || cls === 'theatre') return 'camera';
  if (cls === 'books' || cls === 'library') return 'book';
  if (cls === 'park' || cls === 'garden' || cls === 'viewpoint') return 'bamboo';
  if (POI_GROUPS.move.includes(cls)) return 'train';
  if (POI_GROUPS.shop.includes(cls)) return 'suitcase';
  return 'sign';
}

async function newPlaceAt(view, lngLat, day, name = '', icon = 'sign') {
  navigator.vibrate?.(20);
  await editPlace(view, { id: uid(), tripId: state.trip.id, day, name, lat: lngLat.lat, lng: lngLat.lng, rating: '', memo: '', icon, order: Date.now(), isNew: true });
}

// ---------- 장소 넣기 / 고치기 ----------
async function editPlace(view, p) {
  const days = tripDays(state.trip);
  const res = await sheet(`
    <h2>${p.isNew ? '장소 넣기' : '장소 고치기'}</h2>
    <label class="field">이름<input name="name" required maxlength="40" value="${esc(p.name)}" placeholder="예: 야사카 탑" autocomplete="off"></label>
    <div class="row" style="gap:10px;align-items:flex-start">
      <label class="field" style="flex:1">며칠째<select name="day">${days.map((d) => `<option value="${d.n}" ${d.n === p.day ? 'selected' : ''}>DAY ${d.n} · ${d.date.getMonth() + 1}.${d.date.getDate()} ${weekday(d.date)}</option>`).join('')}</select></label>
      <fieldset class="seg rate-seg" style="flex:1.3"><legend>어땠어요?</legend>
        <label><input type="radio" name="rating" value="" ${!p.rating ? 'checked' : ''}>아직</label>
        <label><input type="radio" name="rating" value="up" ${p.rating === 'up' ? 'checked' : ''}><span class="tb up on">${thumb('up', 14)}</span>추천</label>
        <label><input type="radio" name="rating" value="down" ${p.rating === 'down' ? 'checked' : ''}><span class="tb down on">${thumb('down', 14)}</span>비추천</label>
      </fieldset>
    </div>
    <fieldset class="seg icon-seg"><legend>그림</legend>
      ${PLACE_ICONS.map((k) => `<label title="${PICTO_LABEL[k]}"><input type="radio" name="icon" value="${k}" ${(p.icon || 'sign') === k ? 'checked' : ''} aria-label="${PICTO_LABEL[k]}">${picto(k, 30)}</label>`).join('')}
    </fieldset>
    <label class="field">한 줄 메모<input name="memo" maxlength="60" value="${esc(p.memo || '')}" placeholder="예: 해 질 녘이 제일 예뻐요" autocomplete="off"></label>
    <div class="row">
      ${p.isNew ? '<button class="btn ghost" value="cancel" formnovalidate>닫기</button>' : '<button class="btn danger" value="delete" formnovalidate>지우기</button>'}
      <button class="btn" value="save">저장</button>
    </div>`, { onOpen: (dlg) => { if (!p.name) dlg.querySelector('[name=name]').focus(); } });
  if (!res) return;
  if (res.action === 'delete') {
    await db.del('places', p.id);
    toast('지웠어요');
  } else {
    const row = { ...p, name: res.data.name.trim(), day: Number(res.data.day), rating: res.data.rating || '', icon: res.data.icon || 'sign', memo: (res.data.memo || '').trim() };
    if (p.isNew || p.day !== row.day) row.order = Date.now();
    delete row.isNew;
    await db.put('places', row);
  }
  const day = location.hash.split('/')[2];
  await renderMap(view, 'map', [day]);
}

export async function deleteTripPlaces(tripId) {
  for (const p of await db.byIndex('places', 'tripId', tripId)) await db.del('places', p.id);
}
