// 홈 (임시본). 잡지 표지형 홈은 6단계에서 완성해요.
import { db, uid, exportAll, importAll } from './db.js';
import { state, loadTrips, selectTrip, render } from './app.js';
import { esc, mark, weekday, todayIndex, tripDays, tripLength, parseDay, fmtDay, addDays, sheet, toast } from './ui.js';
import { picto } from './picto.js';
import { deleteTripDiary } from './diary.js';
import { deleteTripPlaces } from './map.js';
import { deleteTripMissions } from './mission.js';

function tripForm(trip) {
  const today = fmtDay(new Date());
  return `
    <label class="field">어디로 가요?<input name="title" required maxlength="20" placeholder="예: 교토" value="${esc(trip?.title || '')}" autocomplete="off"></label>
    <div class="row" style="gap:10px">
      <label class="field" style="flex:1">출발<input type="date" name="start" required value="${trip?.start || today}"></label>
      <label class="field" style="flex:1">돌아오는 날<input type="date" name="end" required value="${trip?.end || fmtDay(addDays(new Date(), 4))}"></label>
    </div>`;
}

function checkDates(data) {
  if (data.end < data.start) { toast('돌아오는 날이 출발보다 빨라요'); return false; }
  if (tripDays(data).length > 60) { toast('여행은 60일까지 만들 수 있어요'); return false; }
  return true;
}

export async function renderWelcome(view) {
  view.innerHTML = `<div class="welcome">
    <div aria-hidden="true">${picto('suitcase', 96)}</div>
    <h1>TRAVEL NOTE</h1>
    <p>첫 여행을 만들어 볼까요?</p>
    <form id="first">${tripForm()}<button class="btn">여행 만들기</button></form>
  </div>`;
  view.querySelector('#first').addEventListener('submit', async (e) => {
    e.preventDefault();
    const data = Object.fromEntries(new FormData(e.target));
    if (!checkDates(data)) return;
    const trip = { id: uid(), title: data.title.trim(), start: data.start, end: data.end, createdAt: Date.now() };
    await db.put('trips', trip);
    await selectTrip(trip.id);
    location.hash = '#/sched';
    await render();
  });
}

function dday(trip) {
  const t = parseDay(fmtDay(new Date()));
  const s = parseDay(trip.start), e = parseDay(trip.end);
  const diff = Math.round((s - t) / 864e5);
  if (diff > 0) return `D-${diff}`;
  if (t <= e) return `여행 ${Math.round((t - s) / 864e5) + 1}일째`;
  return '다녀왔어요';
}

function todayHtml(trip, items) {
  const days = tripDays(trip);
  const ti = todayIndex(trip);
  const d = days[(ti || 1) - 1];
  const list = items.filter((i) => i.day === d.n).sort((a, b) => (a.time || '99').localeCompare(b.time || '99') || a.order - b.order).slice(0, 6);
  return `<h2>${ti ? '오늘 일정' : '첫날 일정'} <small style="font-family:var(--sans);font-size:12px;color:var(--muted);font-weight:400">DAY ${d.n} · ${d.date.getMonth() + 1}.${d.date.getDate()} ${weekday(d.date)}</small></h2>
    <a class="today-card" href="#/sched">
      ${list.length ? `<ul>${list.map((i) => `<li>${mark(i.type, i.done)}<span class="hand">${esc(i.text)}</span>${i.time ? `<small>${esc(i.time)}</small>` : ''}</li>`).join('')}</ul>` : '<p class="note" style="margin:0">아직 일정이 없어요. 눌러서 추가해 보세요.</p>'}
    </a>`;
}

export async function renderHome(view) {
  const trip = state.trip;
  const items = await db.byIndex('items', 'tripId', trip.id);
  const vol = state.trips.length - state.trips.findIndex((t) => t.id === trip.id);
  const s = parseDay(trip.start), e = parseDay(trip.end);
  const md = (d) => `${d.getFullYear()}.${d.getMonth() + 1}.${d.getDate()}`;

  view.innerHTML = `<div class="home"><div class="home-l">
    <div class="masthead"><b>TRAVEL NOTE</b><span>Vol.${String(vol).padStart(2, '0')}</span></div>
    <article class="cover-card">
      <div class="vol">THIS ISSUE</div>
      <h1>${esc(trip.title)}</h1>
      <div class="when">${md(s)} – ${md(e)} · ${tripLength(trip)}</div>
      <span class="stamp-badge dday">${dday(trip)}</span>
      <div class="art" aria-hidden="true">${picto('pagoda', 64)}${picto('teacup', 52)}</div>
      <div style="height:56px"></div>
    </article>
    <div class="stats">
      <div class="stat"><b>${items.filter((i) => i.day > 0).length}</b><span>일정</span></div>
      <div class="stat"><b>${items.filter((i) => i.done).length}</b><span>완료</span></div>
      <div class="stat"><b>${tripDays(trip).length}</b><span>일</span></div>
    </div>
    <div class="actions">
      <a class="btn" href="#/sched">일정 보러 가기</a>
      <button class="btn line" data-act="edit">여행 정보 고치기</button>
      <button class="btn line" data-act="new">새 여행</button>
    </div>
  </div><div class="home-r">
    ${todayHtml(trip, items)}

    <h2>모든 여행</h2>${state.trips.length ? `<ul class="list">${state.trips.map((t) => `<li><button data-trip="${t.id}" ${t.id === trip.id ? 'aria-current="true"' : ''}><span>${esc(t.title)}</span><small>${t.start.replaceAll('-', '.')} · ${tripLength(t)}</small></button></li>`).join('')}</ul>` : ''}

    <div class="backup"><h2>백업</h2>
    <p class="note">기록은 이 폰 안에만 저장돼요. 폰을 바꾸거나 브라우저 데이터를 지우기 전에 백업 파일을 내보내 두세요.</p>
    <div class="actions">
      <button class="btn line" data-act="export">백업 내보내기</button>
      <button class="btn line" data-act="import">백업 불러오기</button>
      <input type="file" id="import-file" accept="application/json,.json" hidden>
    </div></div>
    <div style="height:24px"></div>
  </div></div>`;
  view.querySelector('.actions a').style.textDecoration = 'none';

  view.onclick = async (ev) => {
    const b = ev.target.closest('button');
    if (!b) return;
    if (b.dataset.trip) { await selectTrip(b.dataset.trip); await render(); return; }
    const act = b.dataset.act;
    if (act === 'new' || act === 'edit') {
      const cur = act === 'edit' ? trip : null;
      const res = await sheet(`<h2>${cur ? '여행 정보 고치기' : '새 여행'}</h2>${tripForm(cur)}
        <div class="row">${cur ? '<button class="btn danger" value="delete" formnovalidate>여행 지우기</button>' : '<button class="btn ghost" value="cancel" formnovalidate>닫기</button>'}<button class="btn" value="save">저장</button></div>`);
      if (!res) return;
      if (res.action === 'delete') {
        if (!confirm(`'${trip.title}' 여행과 그 안의 기록을 모두 지울까요? 되돌릴 수 없어요.`)) return;
        for (const it of items) await db.del('items', it.id);
        await deleteTripDiary(trip.id);
        await deleteTripPlaces(trip.id);
        await deleteTripMissions(trip.id);
        await db.del('trips', trip.id);
        await loadTrips();
        if (state.trip) await selectTrip(state.trip.id);
        await render();
        return;
      }
      if (!checkDates(res.data)) return;
      const row = cur || { id: uid(), createdAt: Date.now() };
      Object.assign(row, { title: res.data.title.trim(), start: res.data.start, end: res.data.end });
      await db.put('trips', row);
      // 여행 기간이 줄면 넘치는 날의 일정은 마지막 날로 옮겨요
      const n = tripDays(row).length;
      for (const it of items) if (it.day > n) { it.day = n; await db.put('items', it); }
      await selectTrip(row.id);
      await render();
    } else if (act === 'export') {
      const data = await exportAll();
      const blob = new Blob([JSON.stringify(data)], { type: 'application/json' });
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = `travel-note-backup-${fmtDay(new Date())}.json`;
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 5000);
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
