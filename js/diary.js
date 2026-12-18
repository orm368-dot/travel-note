// 일기: 하루에 한 장. 오려 붙인 글자 제목, 사진 콜라주, 번호 문단, 날씨
import { db, savePhoto } from './db.js';
import { state } from './app.js';
import { esc, tripDays, todayIndex, weekday, toast } from './ui.js';
import { picto } from './picto.js';
import { mountStickers, startDecorate } from './sticker.js';

const MAX_PHOTOS = 4;
const WEATHER = {
  sun: ['맑음', '<circle cx="12" cy="12" r="4.5" fill="#E9B44C" stroke="none"/><path d="M12 2v3M12 19v3M2 12h3M19 12h3M5 5l2 2M17 17l2 2M5 19l2-2M17 7l2-2"/>'],
  cloud: ['흐림', '<path d="M7 18h10a4 4 0 0 0 0-8 6 6 0 0 0-11.3 1.5A3.3 3.3 0 0 0 7 18z" fill="#B9D6EA"/>'],
  rain: ['비', '<path d="M7 14h10a4 4 0 0 0 0-8 6 6 0 0 0-11.3 1.5A3.3 3.3 0 0 0 7 14z" fill="#B9D6EA"/><path d="M8 17l-1 3M12 17l-1 3M16 17l-1 3" stroke="#3F6E94"/>'],
  snow: ['눈', '<path d="M7 14h10a4 4 0 0 0 0-8 6 6 0 0 0-11.3 1.5A3.3 3.3 0 0 0 7 14z" fill="#E7EEF3"/><circle cx="8" cy="18" r="1.2" fill="#8DB8D6" stroke="none"/><circle cx="12" cy="20" r="1.2" fill="#8DB8D6" stroke="none"/><circle cx="16" cy="18" r="1.2" fill="#8DB8D6" stroke="none"/>'],
};
const wxIcon = (k, size = 18) => `<svg aria-hidden="true" width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="var(--ink)" stroke-width="1.6" stroke-linecap="round">${WEATHER[k][1]}</svg>`;

// 오려 붙인 글자 제목: 글자마다 색 종이 조각
const RANSOM = [
  ['#fff', 'var(--ink)', 'var(--serif)', 700, -4], ['var(--t-tom)', 'var(--ink)', "'Do Hyeon'", 400, 3], ['var(--ink)', 'var(--paper)', 'var(--sans)', 400, -2],
  ['var(--t-sun)', 'var(--ink)', 'var(--serif)', 700, 4], ['var(--t-mint)', 'var(--ink)', "'Do Hyeon'", 400, -3], ['#fff', 'var(--tomato)', 'var(--hand)', 400, 2],
  ['var(--t-sky)', 'var(--ink)', 'var(--serif)', 700, -5],
];
function ransom(text) {
  let i = 0;
  return [...text].map((ch) => {
    if (ch === ' ') return '<span class="r-sp"></span>';
    const [bg, fg, f, w, rot] = RANSOM[i++ % RANSOM.length];
    return `<span class="r-ch${f === 'var(--hand)' ? ' r-hand' : ''}" style="background:${bg};color:${fg};font-family:${f};font-weight:${w};transform:rotate(${rot}deg)">${esc(ch)}</span>`;
  }).join('');
}

let urls = [];
function photoUrl(p) { const u = URL.createObjectURL(p.blob); urls.push(u); return u; }
function freeUrls() { urls.forEach((u) => URL.revokeObjectURL(u)); urls = []; }

async function loadEntry(trip, n) {
  return (await db.get('diary', `${trip.id}:${n}`)) || { id: `${trip.id}:${n}`, tripId: trip.id, day: n, title: '', weather: '', paras: [], photos: [] };
}
async function loadPhotos(ids) {
  return (await Promise.all(ids.map((id) => db.get('photos', id)))).filter(Boolean);
}

const md = (d) => `${d.getMonth() + 1}.${d.getDate()} ${weekday(d)}`;

export async function renderDiary(view, _r, [dayArg, mode] = []) {
  freeUrls();
  const trip = state.trip;
  const days = tripDays(trip);
  const n = Number(dayArg);
  if (!n || n < 1 || n > days.length) return renderList(view, trip, days);
  const entry = await loadEntry(trip, n);
  if (mode === 'edit') return renderEdit(view, trip, days, entry);
  return renderEntry(view, trip, days, entry);
}

// ---------- 날짜 목록 ----------
async function renderList(view, trip, days) {
  const entries = await db.byIndex('diary', 'tripId', trip.id);
  const ti = todayIndex(trip);
  const cards = await Promise.all(days.map(async (d) => {
    const e = entries.find((x) => x.day === d.n);
    const ph = e?.photos?.length ? await db.get('photos', e.photos[0]) : null;
    const thumb = ph ? `<img src="${photoUrl(ph)}" alt="">` : `<span class="ph-empty">${picto(['camera', 'book', 'teacup', 'pagoda', 'train'][(d.n - 1) % 5], 48)}</span>`;
    const written = e && (e.title || e.paras.some((p) => p.trim()) || e.photos.length);
    return `<li><a class="day-card" href="#/diary/${d.n}" style="--r:${d.n % 2 ? -1.5 : 1.2}deg">
      <span class="pol">${thumb}</span>
      <span class="dc-meta">DAY ${d.n} · ${md(d.date)}${d.n === ti ? ' <span class="today-pill">오늘</span>' : ''}</span>
      <span class="dc-title ${written ? '' : 'muted'}">${written ? esc(e.title || '제목 없는 하루') : '아직 안 썼어요'}</span>
    </a></li>`;
  }));
  view.innerHTML = `<div class="diary-list">
    <header class="sched-head"><div><div class="dates">하루에 한 장</div><h1>${esc(trip.title)} 여행 일기</h1></div></header>
    <ul class="day-cards">${cards.join('')}</ul>
  </div>`;
  view.onclick = null;
}

// ---------- 일기 한 장 ----------
async function renderEntry(view, trip, days, entry) {
  const d = days[entry.day - 1];
  const photos = await loadPhotos(entry.photos);
  const paras = entry.paras.filter((p) => p.trim());
  const empty = !entry.title && !paras.length && !photos.length;
  const nav = `<nav class="day-nav" aria-label="다른 날 일기">
    ${entry.day > 1 ? `<a class="btn line" href="#/diary/${entry.day - 1}">‹ DAY ${entry.day - 1}</a>` : '<span></span>'}
    <a class="btn ghost" href="#/diary">모든 날</a>
    ${entry.day < days.length ? `<a class="btn line" href="#/diary/${entry.day + 1}">DAY ${entry.day + 1} ›</a>` : '<span></span>'}
  </nav>`;
  const title = entry.title || (empty ? '' : '제목 없는 하루');

  view.innerHTML = `<article class="diary book2">
    <div class="page page-l" data-anchor="page-l">
      <div class="entry-top">
        <span class="entry-date">DAY ${entry.day} · ${d.date.getFullYear()}.${md(d.date)}</span>
        ${entry.weather ? `<span class="wx">${wxIcon(entry.weather)}${WEATHER[entry.weather][0]}</span>` : ''}
      </div>
      ${title ? `<h1 class="ransom" aria-label="${esc(title)}"><span aria-hidden="true">${ransom(title)}</span></h1>` : ''}
      ${photos.length ? `<div class="collage" data-n="${photos.length}">${photos.map((p, i) => `<figure class="pol p${i + 1}">${i === 0 ? '<span class="tape" aria-hidden="true"></span>' : ''}<img src="${photoUrl(p)}" alt="DAY ${entry.day} 사진 ${i + 1}"></figure>`).join('')}</div>` : ''}
      ${empty ? `<div class="entry-empty">${picto('book', 72)}<p>DAY ${entry.day} 일기를 아직 안 썼어요.</p><a class="btn" href="#/diary/${entry.day}/edit">일기 쓰기</a></div>` : ''}
    </div>
    <div class="page page-r" data-anchor="page-r">
      ${paras.length ? `<ol class="paras">${paras.map((p) => `<li>${esc(p).replace(/\n/g, '<br>')}</li>`).join('')}</ol>` : ''}
      ${empty ? '' : `<div class="entry-actions"><button type="button" class="btn line deco-btn" data-deco>${picto('cat', 22)}꾸미기</button><a class="btn" href="#/diary/${entry.day}/edit">고치기</a></div>`}
      ${nav}
    </div>
  </article>`;
  await mountStickers(view, entry.stickers || []);
  view.onclick = (e) => {
    if (!e.target.closest('[data-deco]')) return;
    startDecorate(view, entry.stickers || [], async (list) => { entry.stickers = list; await db.put('diary', entry); });
  };
}

// ---------- 쓰기 / 고치기 ----------
async function renderEdit(view, trip, days, entry) {
  const d = days[entry.day - 1];
  const original = [...entry.photos];
  let photoIds = [...entry.photos];
  const added = [];
  const photoCache = new Map((await loadPhotos(photoIds)).map((p) => [p.id, p]));
  let paras = entry.paras.length ? [...entry.paras] : [''];

  const photoList = () => photoIds.map((id, i) => {
    const p = photoCache.get(id);
    return `<li class="thumb"><img src="${p ? photoUrl(p) : ''}" alt="사진 ${i + 1}"><button type="button" class="x" data-rm-photo="${id}" aria-label="사진 ${i + 1} 빼기">×</button></li>`;
  }).join('') + (photoIds.length < MAX_PHOTOS ? `<li><label class="thumb add">+<span>사진</span><input type="file" accept="image/*" multiple class="sr" id="photo-in"></label></li>` : '');

  const paraList = () => paras.map((p, i) => `<li><span class="num" aria-hidden="true">${i + 1}</span>
    <textarea name="para" rows="3" aria-label="${i + 1}번 문단" placeholder="${i === 0 ? '오늘 어땠어요?' : '이어서 써요'}">${esc(p)}</textarea>
    ${paras.length > 1 ? `<button type="button" class="x" data-rm-para="${i}" aria-label="${i + 1}번 문단 지우기">×</button>` : ''}</li>`).join('');

  view.innerHTML = `<form class="diary-edit" id="dform">
    <header class="edit-head">
      <div><div class="dates">DAY ${entry.day} · ${md(d.date)}</div><h1>일기 ${entry.title || entry.paras.length ? '고치기' : '쓰기'}</h1></div>
      <div class="actions"><button type="button" class="btn ghost" data-cancel>취소</button><button class="btn">저장</button></div>
    </header>
    <div class="edit-cols">
      <div>
        <label class="field">제목 <small>(오려 붙인 글자로 보여요 · 16자까지)</small><input name="title" maxlength="16" value="${esc(entry.title)}" placeholder="예: 행복한 둘째 날" autocomplete="off"></label>
        <fieldset class="seg wx-seg"><legend>날씨</legend>
          ${['', ...Object.keys(WEATHER)].map((k) => `<label><input type="radio" name="weather" value="${k}" ${entry.weather === k ? 'checked' : ''}>${k ? wxIcon(k) + WEATHER[k][0] : '없음'}</label>`).join('')}
        </fieldset>
        <div class="field"><span>사진 <small>(${MAX_PHOTOS}장까지)</small></span><ul class="thumbs" id="thumbs">${photoList()}</ul></div>
      </div>
      <div>
        <div class="field"><span>문단</span><ol class="para-edit" id="paras">${paraList()}</ol></div>
        <button type="button" class="add-item" data-add-para>+ 문단</button>
      </div>
    </div>
  </form>`;

  const form = view.querySelector('#dform');
  const syncParas = () => { paras = [...form.querySelectorAll('[name=para]')].map((t) => t.value); };
  const redrawPhotos = () => { form.querySelector('#thumbs').innerHTML = photoList(); };
  const redrawParas = () => { form.querySelector('#paras').innerHTML = paraList(); };

  form.addEventListener('change', async (e) => {
    if (e.target.id !== 'photo-in') return;
    const files = [...e.target.files].slice(0, MAX_PHOTOS - photoIds.length);
    if (e.target.files.length > files.length) toast(`사진은 ${MAX_PHOTOS}장까지 넣을 수 있어요`);
    for (const f of files) {
      try {
        const row = await savePhoto(f);
        photoCache.set(row.id, row); photoIds.push(row.id); added.push(row.id);
      } catch (_) { toast('이 사진은 넣을 수 없어요'); }
    }
    redrawPhotos();
  });

  view.onclick = async (e) => {
    const b = e.target.closest('button');
    if (!b) return;
    if (b.dataset.rmPhoto) { photoIds = photoIds.filter((id) => id !== b.dataset.rmPhoto); redrawPhotos(); }
    else if (b.dataset.rmPara !== undefined) { syncParas(); paras.splice(Number(b.dataset.rmPara), 1); redrawParas(); }
    else if (b.hasAttribute('data-add-para')) {
      syncParas(); paras.push(''); redrawParas();
      form.querySelectorAll('[name=para]')[paras.length - 1].focus();
    } else if (b.hasAttribute('data-cancel')) {
      for (const id of added) await db.del('photos', id);
      location.hash = `#/diary/${entry.day}`;
    }
  };

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    syncParas();
    const data = new FormData(form);
    Object.assign(entry, {
      title: String(data.get('title') || '').trim(),
      weather: String(data.get('weather') || ''),
      paras: paras.map((p) => p.trim()).filter(Boolean),
      photos: photoIds,
      updatedAt: Date.now(),
    });
    await db.put('diary', entry);
    // 뺀 사진은 저장공간에서도 지워요
    for (const id of [...original, ...added]) if (!photoIds.includes(id)) await db.del('photos', id);
    toast('저장했어요');
    location.hash = `#/diary/${entry.day}`;
  });
}

/** 여행을 지울 때 일기와 사진도 같이 지워요 */
export async function deleteTripDiary(tripId) {
  for (const e of await db.byIndex('diary', 'tripId', tripId)) {
    for (const id of e.photos) await db.del('photos', id);
    await db.del('diary', e.id);
  }
}
