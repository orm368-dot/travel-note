// 미션: 하루 한 장, 카드 3장 중 하나를 뒤집어 고르고, 다 하면 도장 쾅. 모은 카드는 도감에.
import { db, uid, savePhoto } from './db.js';
import { state } from './app.js';
import { esc, tripDays, todayIndex, weekday, sheet, toast } from './ui.js';
import { picto, PICTO_LABEL } from './picto.js';
import { BASE_CARDS, CATS, CONDS, fits } from './missions-data.js';

const ICONS = ['cat', 'palette', 'camera', 'train', 'note', 'sign', 'suitcase', 'book', 'teacup', 'dango', 'bridge', 'mug', 'plant', 'pagoda', 'bamboo'];
const GONE = { id: '', no: '?', cat: 'obs', title: '지운 카드', where: '', level: 1, time: '', tip: '', icons: ['note'], when: ['all'] };

let urls = [];
const photoUrl = (p) => { const u = URL.createObjectURL(p.blob); urls.push(u); return u; };
const freeUrls = () => { urls.forEach((u) => URL.revokeObjectURL(u)); urls = []; };
let justStamped = false;

async function allCards() {
  const mine = (await db.all('missionCards')).sort((a, b) => a.no - b.no);
  return [...BASE_CARDS, ...mine];
}

function shuffle(a) {
  for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
  return a;
}

/** 상황에 맞는 카드 3장. 아직 못 모은 카드를 먼저 뽑아요. */
function drawThree(cards, cond, collected, exclude) {
  const ok = cards.filter((c) => fits(c, cond) && !exclude.has(c.id));
  const fresh = shuffle(ok.filter((c) => !collected.has(c.id)));
  const seen = shuffle(ok.filter((c) => collected.has(c.id)));
  const out = [...fresh, ...seen].slice(0, 3);
  if (out.length < 3) out.push(...shuffle(cards.filter((c) => !out.includes(c) && !exclude.has(c.id))).slice(0, 3 - out.length));
  return out.map((c) => c.id);
}

const city = (trip) => (trip.title.split(/[\s\d]/)[0] || trip.title).slice(0, 6);
const stars = (n) => '★'.repeat(n) + '☆'.repeat(3 - n);

function cardFace(card, size = 'big') {
  const cat = CATS[card.cat] || CATS.obs;
  const art = card.icons.slice(0, 2).map((k, i) => picto(k, size === 'big' ? (i ? 56 : 84) : 40)).join('');
  return `<div class="mc-front mc-${size}" style="--cat:${cat.color}">
    <div class="mc-top"><span class="mc-no">No.${card.no}</span><span class="mc-cat"><i aria-hidden="true"></i>${cat.label}</span></div>
    <div class="mc-art" aria-hidden="true">${art}</div>
    <h3 class="mc-title">${esc(card.title)}</h3>
    ${size === 'big' ? `${card.where ? `<p class="mc-where">${esc(card.where)}</p>` : ''}
    <p class="mc-meta"><span aria-label="난이도 ${card.level}">${stars(card.level)}</span>${card.time ? ` · ${esc(card.time)}` : ''}</p>
    ${card.tip ? `<p class="mc-tip">${esc(card.tip)}</p>` : ''}` : ''}
  </div>`;
}
const cardBack = () => '<div class="mc-back" aria-hidden="true"><span class="q">?</span><span class="brand">TRAVEL NOTE</span></div>';

let stampSeq = 0;
function stampSvg(trip, day, date, cls = '') {
  const id = `st${stampSeq++}`;
  return `<svg class="stamp ${cls}" viewBox="0 0 120 120" role="img" aria-label="DAY ${day} 미션 완료 도장">
    <defs>
      <filter id="${id}f" x="0" y="0" width="100%" height="100%">
        <feTurbulence type="fractalNoise" baseFrequency=".85" numOctaves="2" seed="${day * 7}" result="n"/>
        <feColorMatrix in="n" values="0 0 0 0 .72  0 0 0 0 .27  0 0 0 0 .16  -1.6 0 0 0 1.95" result="c"/>
        <feComposite in="c" in2="SourceGraphic" operator="in"/>
      </filter>
      <path id="${id}r" d="M60 60 m-45 0 a45 45 0 1 1 90 0 a45 45 0 1 1 -90 0"/>
    </defs>
    <g filter="url(#${id}f)">
      <circle cx="60" cy="60" r="56" fill="none" stroke="#000" stroke-width="3.2"/>
      <circle cx="60" cy="60" r="37" fill="none" stroke="#000" stroke-width="1.4"/>
      <text class="st-ring"><textPath href="#${id}r" startOffset="2">TRAVEL NOTE · DAY ${day} · MISSION ·</textPath></text>
      <text x="60" y="62" text-anchor="middle" class="st-city">${esc(city(trip))}</text>
      <text x="60" y="80" text-anchor="middle" class="st-date">${date.getMonth() + 1}.${date.getDate()} 완료</text>
    </g>
  </svg>`;
}

function defaultDay(trip, days) {
  const t = todayIndex(trip);
  if (t) return t;
  const today = new Date(); today.setHours(0, 0, 0, 0);
  return today < days[0].date ? 1 : days.length;
}

export async function renderMission(view, _r, [dayArg] = []) {
  freeUrls();
  const trip = state.trip;
  const days = tripDays(trip);
  const n = Math.min(days.length, Math.max(1, Number(dayArg) || defaultDay(trip, days)));
  const d = days[n - 1];
  const cards = await allCards();
  const byId = Object.fromEntries(cards.map((c) => [c.id, c]));
  const logs = await db.all('missions');
  const tripLogs = logs.filter((l) => l.tripId === trip.id);
  // 도감은 모든 여행을 통틀어 모아요
  const collected = new Map();
  for (const l of logs.filter((x) => x.done && x.picked).sort((a, b) => (a.doneAt || 0) - (b.doneAt || 0))) if (!collected.has(l.picked)) collected.set(l.picked, l);

  let log = tripLogs.find((l) => l.day === n);
  const otherUsed = new Set(tripLogs.filter((l) => l.day !== n).flatMap((l) => (l.picked ? [l.picked] : [])));
  if (!log) log = { id: `${trip.id}:${n}`, tripId: trip.id, day: n, cond: n === days.length && days.length > 1 ? 'last' : 'sun', choices: [], picked: null, redrawn: false, accepted: false, done: false, note: '', photo: null };
  if (!log.picked && (log.choices.length < 3 || log.choices.some((id) => !byId[id]))) {
    log.choices = drawThree(cards, log.cond, collected, otherUsed);
    await db.put('missions', log);
  }
  const picked = log.picked ? byId[log.picked] || GONE : null;
  const photo = log.photo ? await db.get('photos', log.photo) : null;

  // 연속 기록: 오늘(또는 여행 끝난 뒤면 마지막 날)까지 이어서 해낸 날
  const doneDays = new Set(tripLogs.filter((l) => l.done).map((l) => l.day));
  const tIdx = todayIndex(trip);
  const now = new Date(); now.setHours(0, 0, 0, 0);
  const endDay = tIdx || (now > days[days.length - 1].date ? days.length : 0);
  let streak = 0;
  for (let k = doneDays.has(endDay) ? endDay : endDay - 1; k >= 1 && doneDays.has(k); k--) streak++;
  let run = 0, best = 0;
  days.forEach((x) => { run = doneDays.has(x.n) ? run + 1 : 0; best = Math.max(best, run); });

  const isToday = tIdx === n;
  const head = `<header class="m-head">
    <div><div class="dates">DAY ${n} · ${d.date.getMonth() + 1}월 ${d.date.getDate()}일 ${weekday(d.date)}</div>
      <h1>${isToday ? '오늘의 미션' : `DAY ${n} 미션`}</h1></div>
    ${streak >= 2 ? `<span class="m-streak hand">${streak}일 연속!</span>` : ''}
  </header>
  <nav class="m-daynav" aria-label="날짜 바꾸기">
    <a class="btn ghost" href="#/mission/${n - 1}" ${n === 1 ? 'aria-disabled="true" tabindex="-1"' : ''} aria-label="전날">‹</a>
    <span>${days.map((x) => `<a href="#/mission/${x.n}" class="dd${x.n === n ? ' on' : ''}${doneDays.has(x.n) ? ' done' : ''}" aria-label="DAY ${x.n}${doneDays.has(x.n) ? ' 완료' : ''}" ${x.n === n ? 'aria-current="page"' : ''}>${x.n}</a>`).join('')}</span>
    <a class="btn ghost" href="#/mission/${n + 1}" ${n === days.length ? 'aria-disabled="true" tabindex="-1"' : ''} aria-label="다음 날">›</a>
  </nav>
  <div class="m-conds" role="radiogroup" aria-label="오늘 상황">
    ${CONDS.map((c) => `<button type="button" role="radio" class="chip${log.cond === c.id ? ' on' : ''}" aria-checked="${log.cond === c.id}" data-cond="${c.id}" ${picked ? 'disabled' : ''}>${c.label}</button>`).join('')}
  </div>`;

  let today;
  if (!picked) {
    today = `<p class="m-hint hand">한 장을 골라 뒤집어 보세요</p>
    <div class="m-fan">${log.choices.map((id, i) => `<button type="button" class="flip f${i + 1}" data-pick="${id}" aria-label="${i + 1}번째 카드 뒤집기"><span class="flip-in">${cardBack()}${cardFace(byId[id])}</span></button>`).join('')}</div>`;
  } else {
    const others = log.choices.filter((id) => id !== log.picked);
    const stampSpot = log.done
      ? `<button type="button" class="stamp-spot is-done" data-unstamp aria-label="도장 지우기">${stampSvg(trip, n, d.date, justStamped ? 'thunk' : '')}</button>`
      : log.accepted
        ? `<button type="button" class="stamp-spot" data-stamp><span class="sp-city">${esc(city(trip))}</span><span class="sp-t hand">도장 자리</span><span class="sp-s">다 하면 꾹!</span></button>`
        : `<div class="stamp-spot is-wait" aria-hidden="true"><span class="sp-t hand">도장 자리</span><span class="sp-s">미션을 고르면 생겨요</span></div>`;
    today = `<div class="m-main">
      <div class="m-card${log.accepted && !log.done ? ' doing' : ''}">${cardFace(picked)}${log.accepted && !log.done ? '<span class="doing-tape hand">하는 중</span>' : ''}</div>
      <div class="m-side">
        ${!log.accepted ? `<div class="m-others"><span>고르지 않은 카드</span><div>${others.map(() => cardBack()).join('')}</div></div>
        <div class="m-acts">
          ${!log.redrawn ? '<button type="button" class="round line" data-redraw aria-label="다시 뽑기 (하루 한 번)"><svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M20 11a8 8 0 0 0-14.5-4.5L4 8"/><path d="M4 4v4h4"/><path d="M4 13a8 8 0 0 0 14.5 4.5L20 16"/><path d="M20 20v-4h-4"/></svg></button>' : ''}
          <button type="button" class="round fill" data-accept aria-label="미션 할래요"><svg viewBox="0 0 24 24" width="26" height="26" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg></button>
        </div>
        <p class="m-actnote">${!log.redrawn ? '<span>다시 뽑기<small>하루 한 번</small></span>' : ''}<span>미션 할래요</span></p>` : ''}
        ${stampSpot}
      </div>
    </div>
    ${log.accepted ? `<div class="m-record">
      <span class="tape" aria-hidden="true"></span>
      <label for="m-note" class="m-rec-l">미션 기록</label>
      <textarea id="m-note" class="hand" rows="2" maxlength="140" placeholder="어땠어요? 한 줄로 남겨요">${esc(log.note || '')}</textarea>
      <div class="m-rec-photo">${photo
        ? `<figure class="pol"><img src="${photoUrl(photo)}" alt="미션 사진"><button type="button" class="x" data-rm-photo aria-label="사진 빼기">×</button></figure>`
        : '<label class="thumb add">+<span>사진</span><input type="file" accept="image/*" class="sr" id="m-photo"></label>'}</div>
    </div>` : ''}`;
  }

  // 도감
  const dex = cards.map((c) => {
    const got = collected.has(c.id);
    const cat = CATS[c.cat] || CATS.obs;
    const mine = c.id.startsWith('u');
    if (got) return `<button type="button" class="dex got" data-dex="${c.id}" style="--cat:${cat.color}" aria-label="No.${c.no} ${esc(c.title)}, 모은 카드"><span class="dx-no">No.${c.no}</span><i aria-hidden="true"></i>${picto(c.icons[0], 36)}<span class="dx-t">${esc(c.title)}</span></button>`;
    return `<button type="button" class="dex" data-dex="${c.id}" aria-label="No.${c.no} 아직 못 모은 카드${mine ? ', 내가 만든 카드' : ''}"><span class="q">?</span><span class="dx-no2">No.${c.no}</span>${mine ? '<span class="dx-mine">내 카드</span>' : ''}</button>`;
  }).join('');

  const streakBox = `<section class="m-week" aria-label="연속 기록">
    <div class="mw-h"><h2>이번 여행 미션</h2><span class="hand">${best >= 5 ? '특별 도장 받았어요!' : '5일 연속이면 특별 도장!'}</span></div>
    <ol class="mw-days">${days.map((x) => `<li class="${doneDays.has(x.n) ? 'ok' : ''}${x.n === tIdx ? ' now' : ''}"><span class="mw-dot">${doneDays.has(x.n) ? '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="#fff" stroke-width="3" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>' : ''}</span><span>${weekday(x.date)}</span></li>`).join('')}</ol>
    ${best >= 5 ? `<div class="m-special">${picto('pagoda', 40)}<span class="hand">${best}일 연속 미션 달성!</span></div>` : ''}
  </section>`;

  view.innerHTML = `<div class="mission">
    <div class="m-page m-left">${head}${today}</div>
    <div class="m-page m-right">
      <header class="m-dex-h"><h2>미션 카드 도감</h2><span class="m-count"><b>${collected.size}</b> / ${cards.length}장</span></header>
      <ul class="m-legend">${Object.values(CATS).map((c) => `<li><i style="background:${c.tint}"></i>${c.label}</li>`).join('')}</ul>
      <div class="m-dex">${dex}</div>
      <button type="button" class="btn line m-make" data-make>+ 내 미션 만들기</button>
      ${streakBox}
    </div>
  </div>`;
  justStamped = false;

  const save = async () => { await db.put('missions', log); };
  const again = () => renderMission(view, _r, [String(n)]);

  view.onclick = async (e) => {
    const b = e.target.closest('button, a[aria-disabled]');
    if (!b) return;
    if (b.matches('a[aria-disabled]')) { e.preventDefault(); return; }
    if (b.dataset.cond && !log.picked) {
      log.cond = b.dataset.cond;
      log.choices = drawThree(cards, log.cond, collected, otherUsed);
      await save(); return again();
    }
    if (b.dataset.pick) {
      view.querySelectorAll('.flip').forEach((f) => { f.disabled = true; });
      b.classList.add('is-flipped');
      view.querySelector('.m-fan').classList.add('has-pick');
      await new Promise((r) => setTimeout(r, 900));
      log.picked = b.dataset.pick;
      await save(); return again();
    }
    if (b.hasAttribute('data-redraw')) {
      log.choices = drawThree(cards, log.cond, collected, new Set([...otherUsed, ...log.choices]));
      log.picked = null; log.redrawn = true;
      await save(); return again();
    }
    if (b.hasAttribute('data-accept')) { log.accepted = true; await save(); return again(); }
    if (b.hasAttribute('data-stamp')) {
      log.done = true; log.doneAt = Date.now();
      navigator.vibrate?.(40);
      justStamped = true;
      await save(); return again();
    }
    if (b.hasAttribute('data-unstamp')) {
      const r = await sheet(`<h2>도장을 지울까요?</h2><p class="note">미션은 '하는 중'으로 돌아가요. 기록은 그대로 남아요.</p>
        <div class="row"><button class="btn ghost" value="cancel">그대로 두기</button><button class="btn danger" value="yes">도장 지우기</button></div>`);
      if (r?.action === 'yes') { log.done = false; log.doneAt = null; await save(); return again(); }
      return;
    }
    if (b.hasAttribute('data-rm-photo')) {
      if (log.photo) await db.del('photos', log.photo);
      log.photo = null; await save(); return again();
    }
    if (b.hasAttribute('data-make')) { if (await editCard(null, cards)) again(); return; }
    if (b.dataset.dex) {
      const c = byId[b.dataset.dex];
      const got = collected.get(c.id);
      if (got) { if (await showRecord(c, got)) again(); return; }
      if (c.id.startsWith('u')) { if (await editCard(c, cards)) again(); return; }
      toast(`No.${c.no}은 아직 못 모은 카드예요`);
    }
  };

  const note = view.querySelector('#m-note');
  if (note) {
    let t;
    note.addEventListener('input', () => { clearTimeout(t); t = setTimeout(async () => { log.note = note.value.trim(); await save(); }, 500); });
    note.addEventListener('change', async () => { clearTimeout(t); log.note = note.value.trim(); await save(); });
  }
  view.querySelector('#m-photo')?.addEventListener('change', async (e) => {
    const f = e.target.files?.[0];
    if (!f) return;
    try {
      const row = await savePhoto(f);
      log.photo = row.id; await save(); again();
    } catch (_) { toast('사진을 넣지 못했어요'); }
  });
}

/** 모은 카드 보기 */
async function showRecord(card, log) {
  const trip = await db.get('trips', log.tripId);
  const photo = log.photo ? await db.get('photos', log.photo) : null;
  const url = photo ? URL.createObjectURL(photo.blob) : '';
  const days = trip ? tripDays(trip) : [];
  const d = days[log.day - 1];
  const res = await sheet(`<div class="m-rec-view">${cardFace(card)}
    <div><p class="dates">${trip ? `${esc(trip.title)} · DAY ${log.day}${d ? ` · ${d.date.getMonth() + 1}.${d.date.getDate()}` : ''}` : '지운 여행'}</p>
    ${log.note ? `<p class="hand rv-note">${esc(log.note)}</p>` : '<p class="note">남긴 기록이 없어요.</p>'}
    ${url ? `<figure class="pol"><img src="${url}" alt="미션 사진"></figure>` : ''}</div></div>
    <div class="row">${card.id.startsWith('u') ? '<button class="btn ghost" value="edit">카드 고치기</button>' : ''}<button class="btn" value="cancel">닫기</button></div>`);
  if (url) URL.revokeObjectURL(url);
  if (res?.action === 'edit') return editCard(card, await allCards());
  return false;
}

/** 내 미션 만들기 / 고치기 */
async function editCard(card, cards) {
  const c = card || { cat: 'try', title: '', where: '', level: 1, time: '', tip: '', icons: ['note'], when: ['all'] };
  const when = c.when.includes('all') ? CONDS.map((x) => x.id) : c.when;
  const res = await sheet(`
    <h2>${card ? '내 미션 고치기' : '내 미션 만들기'}</h2>
    <label class="field">미션<input name="title" required maxlength="18" value="${esc(c.title)}" placeholder="예: 현지 빵집에서 빵 고르기" autocomplete="off"></label>
    <fieldset class="seg wrap"><legend>종류</legend>${Object.entries(CATS).map(([k, v]) => `<label><input type="radio" name="cat" value="${k}" ${c.cat === k ? 'checked' : ''}>${v.label}</label>`).join('')}</fieldset>
    <div class="row" style="gap:10px">
      <label class="field" style="flex:1.4">어디서<input name="where" maxlength="16" value="${esc(c.where)}" placeholder="예: 동네 빵집" autocomplete="off"></label>
      <label class="field" style="flex:1">걸리는 시간<input name="time" maxlength="8" value="${esc(c.time)}" placeholder="예: 20분" autocomplete="off"></label>
    </div>
    <fieldset class="seg"><legend>난이도</legend>${[1, 2, 3].map((k) => `<label><input type="radio" name="level" value="${k}" ${Number(c.level) === k ? 'checked' : ''}>${stars(k)}</label>`).join('')}</fieldset>
    <label class="field">한 줄 팁<input name="tip" maxlength="18" value="${esc(c.tip)}" placeholder="예: 제일 오래된 빵 고르기" autocomplete="off"></label>
    <fieldset class="seg icon-seg"><legend>그림</legend>${ICONS.map((k) => `<label title="${PICTO_LABEL[k]}"><input type="radio" name="icon" value="${k}" ${c.icons[0] === k ? 'checked' : ''} aria-label="${PICTO_LABEL[k]}">${picto(k, 30)}</label>`).join('')}</fieldset>
    <fieldset class="seg wrap"><legend>이럴 때 뽑혀요</legend>${CONDS.map((x) => `<label><input type="checkbox" name="w-${x.id}" ${when.includes(x.id) ? 'checked' : ''}>${x.label}</label>`).join('')}</fieldset>
    <div class="row">
      ${card ? '<button class="btn danger" value="delete" formnovalidate>지우기</button>' : '<button class="btn ghost" value="cancel" formnovalidate>닫기</button>'}
      <button class="btn" value="save">저장</button>
    </div>`);
  if (!res) return false;
  if (res.action === 'delete') {
    await db.del('missionCards', card.id);
    toast('카드를 지웠어요');
    return true;
  }
  const w = CONDS.map((x) => x.id).filter((k) => res.data[`w-${k}`]);
  const maxNo = Math.max(...cards.map((x) => Number(x.no) || 0));
  const row = {
    id: card?.id || `u${uid()}`, no: card?.no || maxNo + 1,
    cat: res.data.cat || 'try', title: res.data.title.trim(), where: (res.data.where || '').trim(), time: (res.data.time || '').trim(),
    level: Number(res.data.level) || 1, tip: (res.data.tip || '').trim(), icons: [res.data.icon || 'note'],
    when: w.length === CONDS.length || !w.length ? ['all'] : w,
  };
  await db.put('missionCards', row);
  toast(card ? '고쳤어요' : `No.${row.no} 카드를 만들었어요`);
  return true;
}

export async function deleteTripMissions(tripId) {
  for (const l of await db.byIndex('missions', 'tripId', tripId)) {
    if (l.photo) await db.del('photos', l.photo);
    await db.del('missions', l.id);
  }
}
