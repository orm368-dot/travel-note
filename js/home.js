// 홈: 잡지 표지. 왼쪽은 표지와 숫자 띠, 오른쪽은 목차·편집장의 한 줄·지난 여행
import { db, uid, exportAll, importAll, savePhoto, getMeta, setMeta } from './db.js';
import { state, loadTrips, selectTrip, render } from './app.js';
import { esc, todayIndex, tripDays, tripLength, parseDay, fmtDay, addDays, sheet, toast } from './ui.js';
import { picto, pictoSilhouette, PICTO, PICTO_LABEL } from './picto.js';
import { deleteTripDiary } from './diary.js';
import { deleteTripPlaces } from './map.js';
import { deleteTripMissions } from './mission.js';

// 계절마다 표지 노을 색: [위, 가운데, 아래, 실루엣, 해]
const SEASON = {
  winter: { en: 'WINTER', ko: '겨울', c: ['#8C79A6', '#E2867A', '#F4B07E', '#3B2A36', '#F6D7A8'] },
  spring: { en: 'SPRING', ko: '봄', c: ['#D995AE', '#F2B9A6', '#FBE3BF', '#5A3446', '#FFF1D4'] },
  summer: { en: 'SUMMER', ko: '여름', c: ['#4E9CC2', '#86C9C0', '#F1E2A2', '#1F4555', '#FFF3BA'] },
  autumn: { en: 'AUTUMN', ko: '가을', c: ['#A84E37', '#DE8549', '#F2C279', '#43211A', '#FCE2A4'] },
};
const ISSUE_COLORS = ['#2C6EA6', '#1F7A6A', '#C2573A', '#C99528', '#6E5A9A', '#8A5A3B'];

function season(trip) {
  const m = parseDay(trip.start).getMonth() + 1;
  return SEASON[m <= 2 || m === 12 ? 'winter' : m <= 5 ? 'spring' : m <= 8 ? 'summer' : 'autumn'];
}
const volOf = (trip) => state.trips.length - state.trips.findIndex((t) => t.id === trip.id);
const pad2 = (n) => String(n).padStart(2, '0');
const coverTitle = (trip) => trip.coverTitle || trip.title.split(/\s+/)[0];
const coverSub = (trip) => trip.coverSub || `${season(trip).ko} ${trip.title} · ${tripLength(trip)}`;

/** 여행 전·중·후 상태 */
function phase(trip) {
  const t = parseDay(fmtDay(new Date()));
  const s = parseDay(trip.start), e = parseDay(trip.end);
  const diff = Math.round((s - t) / 864e5);
  if (diff > 0) return { k: 'before', small: '출발까지', big: `D-${diff}` };
  if (t <= e) return { k: 'during', small: '여행 중', big: `D${Math.round((t - s) / 864e5) + 1}` };
  return { k: 'after', small: '여행', big: '완결' };
}

let urls = [];
const blobUrl = (b) => { const u = URL.createObjectURL(b); urls.push(u); return u; };
function freeUrls() { urls.forEach((u) => URL.revokeObjectURL(u)); urls = []; }

// ---------- 처음 쓰는 사람 ----------
function tripForm(trip, withCover = false) {
  const today = fmtDay(new Date());
  return `
    <label class="field">어디로 가요?<input name="title" required maxlength="20" placeholder="예: 교토" value="${esc(trip?.title || '')}" autocomplete="off"></label>
    <div class="row" style="gap:10px">
      <label class="field" style="flex:1">출발<input type="date" name="start" required value="${trip?.start || today}"></label>
      <label class="field" style="flex:1">돌아오는 날<input type="date" name="end" required value="${trip?.end || fmtDay(addDays(new Date(), 4))}"></label>
    </div>
    ${withCover ? `
    <label class="field">표지 제목<input name="coverTitle" maxlength="14" placeholder="${esc(coverTitle({ ...trip, coverTitle: '' }))}" value="${esc(trip?.coverTitle || '')}" autocomplete="off"></label>
    <label class="field">표지 부제<textarea name="coverSub" rows="2" maxlength="34" placeholder="${esc(coverSub({ ...trip, coverSub: '' }))}">${esc(trip?.coverSub || '')}</textarea></label>
    <p class="note" style="margin:-6px 0 0">비워 두면 흐린 글씨대로 들어가요.</p>` : ''}`;
}

function checkDates(data) {
  if (data.end < data.start) { toast('돌아오는 날이 출발보다 빨라요'); return false; }
  if (tripDays(data).length > 60) { toast('여행은 60일까지 만들 수 있어요'); return false; }
  return true;
}

export async function renderWelcome(view) {
  view.innerHTML = `<div class="welcome">
    <div class="masthead"><b>TRAVEL NOTE</b><span>나의 여행 기록 · 첫 권</span></div>
    <div class="wl-cover">
      <span class="tape t1" aria-hidden="true"></span>
      <div class="wl-vol">VOL. 01</div>
      <div aria-hidden="true">${picto('suitcase', 84)}</div>
      <p class="hand">첫 여행을 만들어 볼까요?</p>
    </div>
    <form id="first">${tripForm()}<button class="btn">여행 만들기</button></form>
  </div>`;
  view.querySelector('#first').addEventListener('submit', async (e) => {
    e.preventDefault();
    const data = Object.fromEntries(new FormData(e.target));
    if (!checkDates(data)) return;
    const trip = { id: uid(), title: data.title.trim(), start: data.start, end: data.end, createdAt: Date.now() };
    await db.put('trips', trip);
    await selectTrip(trip.id);
    location.hash = '#/home';
    await render();
  });
}

// ---------- 표지 ----------
function skyline(color) {
  return `<svg class="cv-sky" viewBox="0 0 300 70" preserveAspectRatio="xMidYMax slice" aria-hidden="true">
    <path fill="${color}" d="M0 70 V34 L22 24 L60 30 V70 Z M58 70 V46 h30 V70Z M206 70 V38 L246 18 L286 32 V70Z M280 70 V44 h20 V70Z"/></svg>`;
}

async function coverHtml(trip) {
  const se = season(trip);
  const [g1, g2, g3, ink, sun] = se.c;
  const ph = phase(trip);
  const year = parseDay(trip.start).getFullYear();
  const photo = trip.coverPhoto ? await db.get('photos', trip.coverPhoto) : null;
  const art = photo
    ? `<img class="cv-photo" src="${blobUrl(photo.blob)}" alt="">`
    : `<span class="cv-sun" style="background:${sun}"></span>
       <span class="cv-pic">${pictoSilhouette(trip.coverPicto || 'pagoda', ink)}</span>
       ${skyline(ink)}`;
  return `<div class="cover-wrap">
    <article class="cover${photo ? ' has-photo' : ''}" style="--g1:${g1};--g2:${g2};--g3:${g3}">
      ${art}
      <div class="cv-vol">VOL. ${pad2(volOf(trip))} · ${se.en} ${year}</div>
      <div class="cv-text"><b class="cv-title">${esc(coverTitle(trip))}</b><span class="cv-sub">${esc(coverSub(trip)).replace(/\n/g, '<br>')}</span></div>
      <button type="button" class="cv-change" data-act="cover" aria-label="표지 바꾸기"><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 8h3l2-3h6l2 3h3v11H4z"/><circle cx="12" cy="13" r="3.5"/></svg></button>
    </article>
    <span class="tape t1" aria-hidden="true"></span><span class="tape t2" aria-hidden="true"></span>
    <div class="cv-badge ${ph.k}" aria-label="${ph.small} ${ph.big}"><small>${ph.small}</small><b>${ph.big}</b></div>
  </div>`;
}

// ---------- 여행 숫자 모으기 ----------
async function tripNumbers(trip) {
  const [items, diary, places, logs] = await Promise.all([
    db.byIndex('items', 'tripId', trip.id), db.byIndex('diary', 'tripId', trip.id),
    db.byIndex('places', 'tripId', trip.id), db.byIndex('missions', 'tripId', trip.id),
  ]);
  const days = tripDays(trip);
  const ti = todayIndex(trip);
  const ph = phase(trip);
  const tasks = items.filter((i) => i.day > 0 && i.type !== 'memo');
  const written = diary.filter((e) => e.title || (e.paras || []).some((p) => p.trim()) || (e.photos || []).length);
  const visited = places.filter((p) => p.rating);
  const stamps = logs.filter((l) => l.done);
  const todayLog = ti ? logs.find((l) => l.day === ti) : null;
  return {
    items, days, ti,
    walked: ph.k === 'during' ? ti : ph.k === 'after' ? days.length : 0,
    records: written.length + places.length + logs.filter((l) => l.done || l.note || l.photo).length,
    stamps: stamps.length,
    sched: `할 일 ${tasks.filter((i) => i.done).length}/${tasks.length} · ${days.length}일${ti ? ` · 오늘 ${items.filter((i) => i.day === ti).length}개` : ''}`,
    map: places.length ? `다녀온 곳 ${visited.length} · 가볼 곳 ${places.length - visited.length}` : '아직 넣은 장소가 없어요',
    diary: written.length ? `하루 한 장 · ${written.length}편` : '아직 쓴 일기가 없어요',
    mission: `도장 ${stamps.length}개${ti ? ` · ${!todayLog?.picked ? '오늘 카드 뽑기 전' : todayLog.done ? '오늘 완료' : '오늘 미션 중'}` : ''}`,
  };
}

const CHEV = '<svg class="chev" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9 6l6 6-6 6"/></svg>';

export async function renderHome(view) {
  freeUrls();
  const trip = state.trip;
  const num = await tripNumbers(trip);
  const others = state.trips.filter((t) => t.id !== trip.id);
  const lastBackup = await getMeta('lastBackup');
  const toc = [
    ['01', '일정', '#/sched', 'var(--t-sun)', num.sched],
    ['02', '지도', '#/map', 'var(--t-mint)', num.map],
    ['03', '일기', '#/diary', 'var(--t-tom)', num.diary],
    ['04', '미션', '#/mission', 'var(--t-sky)', num.mission],
  ];

  view.innerHTML = `<div class="home"><div class="home-l">
    <div class="masthead"><b>TRAVEL NOTE</b><span>나의 여행 기록 · ${volOf(trip)}권째</span></div>
    ${await coverHtml(trip)}
    <div class="stats">
      <div class="stat"><b>${num.walked}</b><span>여행한 날</span></div>
      <div class="stat"><b>${num.records}</b><span>기록</span></div>
      <div class="stat red"><b>${num.stamps}</b><span>모은 도장</span></div>
    </div>
  </div><div class="home-r">
    <section class="toc" aria-labelledby="toc-h">
      <div class="kicker">CONTENTS</div>
      <h2 id="toc-h">이번 여행 · ${esc(trip.title)}</h2>
      <ul>${toc.map(([no, name, href, tint, sub]) => `<li><a href="${href}"><span class="toc-no" style="background:${tint}">${no}</span><b>${name}</b><span class="toc-sub hand">${esc(sub)}</span>${CHEV}</a></li>`).join('')}</ul>
    </section>

    <button type="button" class="ed-note" data-act="note">
      <span class="tape" aria-hidden="true"></span>
      <small>편집장의 한 줄</small>
      <span class="hand${trip.note ? '' : ' empty'}">${trip.note ? esc(trip.note) : '눌러서 이번 여행 한 줄을 남겨요'}</span>
    </button>

    <section class="issues-sec" aria-labelledby="iss-h">
      <div class="iss-head"><h2 id="iss-h">지난 여행</h2><button type="button" class="new-trip" data-act="new"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" aria-hidden="true"><path d="M12 5v14M5 12h14"/></svg>새 여행</button></div>
      ${others.length ? `<ul class="issues">${others.map((t) => {
        const v = volOf(t);
        const s = parseDay(t.start);
        return `<li><button type="button" data-trip="${t.id}" style="--ic:${ISSUE_COLORS[(v - 1) % ISSUE_COLORS.length]};--r:${v % 2 ? -1.6 : 1.4}deg">
          <span class="tape" aria-hidden="true"></span>
          <span class="iss-vol">VOL. ${pad2(v)}</span><b>${esc(coverTitle(t))}</b><small>${s.getFullYear()}.${pad2(s.getMonth() + 1)} · ${tripLength(t)}</small></button></li>`;
      }).join('')}</ul>` : '<p class="note">다른 여행을 만들면 여기에 잡지처럼 쌓여요.</p>'}
    </section>

    <div class="home-foot">
      <div class="foot-btns">
        <button type="button" data-act="edit">이번 여행 고치기</button>
        <button type="button" data-act="export">백업 내보내기</button>
        <button type="button" data-act="import">백업 불러오기</button>
        <input type="file" id="import-file" accept="application/json,.json" hidden>
      </div>
      <p class="note">기록은 이 폰 안에만 저장돼요. ${lastBackup ? `마지막 백업 ${lastBackup.slice(5).replace('-', '.')}` : '아직 백업한 적이 없어요'}.</p>
    </div>
  </div></div>`;

  view.onclick = async (ev) => {
    const b = ev.target.closest('button');
    if (!b) return;
    if (b.dataset.trip) { await selectTrip(b.dataset.trip); await render(); window.scrollTo(0, 0); return; }
    const act = b.dataset.act;
    if (act === 'cover') { if (await changeCover(trip)) await render(); }
    else if (act === 'note') { if (await editNote(trip)) await render(); }
    else if (act === 'new' || act === 'edit') await editTrip(act === 'edit' ? trip : null, num.items);
    else if (act === 'export') {
      const data = await exportAll();
      const blob = new Blob([JSON.stringify(data)], { type: 'application/json' });
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = `travel-note-backup-${fmtDay(new Date())}.json`;
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 5000);
      await setMeta('lastBackup', fmtDay(new Date()));
      await render();
    } else if (act === 'import') {
      const input = view.querySelector('#import-file');
      input.onchange = async () => {
        const f = input.files[0];
        if (!f) return;
        if (!confirm('지금 기록을 백업 파일 내용으로 바꿀까요? 지금 기록은 사라져요.')) return;
        try {
          await importAll(JSON.parse(await f.text()));
          await loadTrips();
          toast('백업을 불러왔어요');
          await render();
        } catch (err) { toast(err.message || '불러오지 못했어요'); }
      };
      input.click();
    }
  };
}

// ---------- 표지 바꾸기 ----------
async function changeCover(trip) {
  const diary = await db.byIndex('diary', 'tripId', trip.id);
  const ids = [...new Set(diary.sort((a, b) => a.day - b.day).flatMap((e) => e.photos || []))].slice(0, 12);
  const photos = (await Promise.all(ids.map((id) => db.get('photos', id)))).filter(Boolean);
  const cur = trip.coverPhoto ? '' : trip.coverPicto || 'pagoda';
  let file = null;
  const res = await sheet(`<h2>표지 바꾸기</h2>
    <h3 class="cv-h">그림</h3>
    <div class="cv-picks">${Object.keys(PICTO).map((k) => `<button type="button" value="p:${k}" class="${k === cur ? 'on' : ''}" aria-label="${PICTO_LABEL[k]}" ${k === cur ? 'aria-pressed="true"' : ''}>${picto(k, 40)}</button>`).join('')}</div>
    <h3 class="cv-h">사진</h3>
    <div class="cv-photos">
      <label class="cv-gal"><input type="file" accept="image/*" hidden><svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M12 5v14M5 12h14"/></svg><span>갤러리</span></label>
      ${photos.map((p) => `<button type="button" value="d:${p.id}" class="${p.id === trip.coverPhoto ? 'on' : ''}" aria-label="일기 사진"><img src="${blobUrl(p.blob)}" alt=""></button>`).join('')}
    </div>
    ${photos.length ? '' : '<p class="note">일기에 넣은 사진도 여기서 고를 수 있어요.</p>'}
    <div class="row"><button class="btn ghost" value="cancel" formnovalidate>닫기</button></div>`, {
    onOpen(dlg) {
      dlg.querySelectorAll('.cv-picks button, .cv-photos button').forEach((btn) => { btn.type = 'submit'; btn.formNoValidate = true; });
      dlg.querySelector('.cv-gal input').addEventListener('change', (e) => { file = e.target.files[0]; if (file) dlg.close(); });
    },
  });
  const oldOwn = trip.coverPhotoOwn ? trip.coverPhoto : null;
  if (file) {
    try {
      const row = await savePhoto(file, 1400);
      Object.assign(trip, { coverPhoto: row.id, coverPhotoOwn: true });
    } catch { toast('사진을 열지 못했어요'); return false; }
  } else if (res?.action?.startsWith('p:')) {
    Object.assign(trip, { coverPicto: res.action.slice(2), coverPhoto: null, coverPhotoOwn: false });
  } else if (res?.action?.startsWith('d:')) {
    Object.assign(trip, { coverPhoto: res.action.slice(2), coverPhotoOwn: false });
  } else return false;
  if (oldOwn && oldOwn !== trip.coverPhoto) await db.del('photos', oldOwn);
  await db.put('trips', trip);
  return true;
}

async function editNote(trip) {
  const res = await sheet(`<h2>편집장의 한 줄</h2>
    <label class="field">이번 여행을 한 줄로 남긴다면?<textarea name="note" rows="2" maxlength="40" placeholder="예: 용기 내길 잘했다, 진짜로.">${esc(trip.note || '')}</textarea></label>
    <div class="row"><button class="btn ghost" value="cancel" formnovalidate>닫기</button><button class="btn" value="save">저장</button></div>`);
  if (!res) return false;
  trip.note = res.data.note.trim().replace(/\s*\n\s*/g, ' ');
  await db.put('trips', trip);
  return true;
}

async function editTrip(cur, items) {
  const res = await sheet(`<h2>${cur ? '이번 여행 고치기' : '새 여행'}</h2>${tripForm(cur, !!cur)}
    <div class="row">${cur ? '<button class="btn danger" value="delete" formnovalidate>여행 지우기</button>' : '<button class="btn ghost" value="cancel" formnovalidate>닫기</button>'}<button class="btn" value="save">저장</button></div>`);
  if (!res) return;
  if (res.action === 'delete') {
    if (!confirm(`'${cur.title}' 여행과 그 안의 기록을 모두 지울까요? 되돌릴 수 없어요.`)) return;
    for (const it of items) await db.del('items', it.id);
    await deleteTripDiary(cur.id);
    await deleteTripPlaces(cur.id);
    await deleteTripMissions(cur.id);
    if (cur.coverPhotoOwn && cur.coverPhoto) await db.del('photos', cur.coverPhoto);
    await db.del('trips', cur.id);
    await loadTrips();
    if (state.trip) await selectTrip(state.trip.id);
    await render();
    return;
  }
  if (!checkDates(res.data)) return;
  const row = cur || { id: uid(), createdAt: Date.now() };
  Object.assign(row, { title: res.data.title.trim(), start: res.data.start, end: res.data.end });
  if (cur) Object.assign(row, { coverTitle: (res.data.coverTitle || '').trim(), coverSub: (res.data.coverSub || '').trim() });
  await db.put('trips', row);
  if (cur) {
    // 여행 기간이 줄면 넘치는 날의 일정은 마지막 날로 옮겨요
    const n = tripDays(row).length;
    for (const it of items) if (it.day > n) { it.day = n; await db.put('items', it); }
  }
  await selectTrip(row.id);
  await render();
}
