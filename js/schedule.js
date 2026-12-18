import { db, uid } from './db.js';
import { state } from './app.js';
import { esc, mark, LEGEND, TINTS, TYPE_LABEL, tripDays, todayIndex, weekday, sheet, svgIcon, toast } from './ui.js';
import { picto } from './picto.js';
import { mountStickers, startDecorate } from './sticker.js';

const PACK = 0; // 'day 0' = 챙길 것 목록

function sortItems(a, b) {
  // 시간 있는 항목은 시간순, 없는 항목은 넣은 순서대로 뒤에
  if (a.time && b.time) return a.time.localeCompare(b.time) || a.order - b.order;
  if (a.time) return -1;
  if (b.time) return 1;
  return a.order - b.order;
}

function itemHtml(it) {
  const canTick = it.type !== 'memo';
  const state = it.type === 'memo' ? '메모' : it.done ? '완료' : TYPE_LABEL[it.type];
  return `<li class="item ${it.done ? 'is-done' : ''}">
    <button class="tick" data-tick="${it.id}" ${canTick ? '' : 'disabled'} aria-label="${esc(it.text)}: ${state}${canTick ? (it.done ? ', 누르면 완료 취소' : ', 누르면 완료') : ''}">${mark(it.type, it.done)}</button>
    <button class="txt" data-edit="${it.id}" aria-label="${esc(it.text)} 고치기">${esc(it.text)}</button>
    ${it.time ? `<span class="time">${esc(it.time)}</span>` : ''}
  </li>`;
}

function dayHtml(d, items, today) {
  const tint = TINTS[(d.n - 1) % TINTS.length];
  return `<section class="day" data-anchor="day-${d.n}" aria-labelledby="day-${d.n}">
    <h2 class="band" id="day-${d.n}" style="--tint:${tint}">
      <span class="d">DAY ${d.n}${today ? '<span class="today-pill">오늘</span>' : ''}</span>
      <span>${d.date.getDate()} ${weekday(d.date)}</span>
    </h2>
    <ul class="items">${items.map(itemHtml).join('')}</ul>
    <button class="add-item" data-add="${d.n}">${svgIcon('plus', 16)}<span>추가</span><span class="sr">: DAY ${d.n}</span></button>
  </section>`;
}

const STRIP_L = ['suitcase', 'camera', 'plant', 'train'];
const STRIP_R = ['pagoda', 'bridge', 'book', 'teacup'];
const strip = (names, cls) => `<aside class="strip ${cls}" aria-hidden="true">${names.map((n, i) => `<div style="transform:rotate(${i % 2 ? 6 : -5}deg)">${picto(n, 44)}</div>`).join('')}<div class="shelf">${picto(cls === 'strip-l' ? 'mug' : 'dango', 36)}</div></aside>`;

export async function renderSchedule(view) {
  const trip = state.trip;
  const all = (await db.byIndex('items', 'tripId', trip.id)).sort(sortItems);
  const days = tripDays(trip);
  const ti = todayIndex(trip);
  const doneCount = all.filter((i) => i.done).length;
  const first = days[0].date, last = days[days.length - 1].date;
  const md = (d) => `${d.getMonth() + 1}.${d.getDate()}`;

  const half = Math.ceil(days.length / 2);
  const dayList = (list) => list.map((d) => dayHtml(d, all.filter((i) => i.day === d.n), d.n === ti)).join('');
  const badge = doneCount ? `<span class="stamp-badge">${doneCount}개 완료!</span>` : '';
  view.innerHTML = `<div class="sched"><div class="book">
    <div class="page page-l">
      ${strip(STRIP_L, 'strip-l')}
      <div class="col">
        <header class="sched-head">
          <div><div class="dates">${md(first)} – ${md(last)} · ${days.length}일</div><h1>${esc(trip.title)} 여행 일정</h1></div>
          <div class="head-r">${badge}<button type="button" class="btn line deco-btn" data-deco>${picto('cat', 22)}꾸미기</button></div>
        </header>
        ${dayList(days.slice(0, half))}
      </div>
    </div>
    <div class="page page-r">
      <div class="col">
        ${badge ? `<div class="right-badge" aria-hidden="true">${badge}</div>` : ''}
        ${dayList(days.slice(half))}
        <section class="pack" data-anchor="pack" aria-labelledby="pack-h">
          <span class="tape" aria-hidden="true"></span>
          <h2 id="pack-h">챙길 것</h2>
          <ul class="items">${all.filter((i) => i.day === PACK).map(itemHtml).join('')}</ul>
          <button class="add-item" data-add="${PACK}">${svgIcon('plus', 16)}<span>추가</span><span class="sr">: 챙길 것</span></button>
        </section>
        ${LEGEND}
      </div>
      ${strip(STRIP_R, 'strip-r')}
    </div>
  </div></div>`;

  await mountStickers(view, trip.schedStickers || []);
  view.onclick = async (e) => {
    if (document.body.classList.contains('decorating')) return;
    const b = e.target.closest('button');
    if (!b) return;
    if (b.hasAttribute('data-deco')) {
      startDecorate(view, trip.schedStickers || [], async (list) => { trip.schedStickers = list; await db.put('trips', trip); });
      return;
    }
    if (b.dataset.tick) {
      const it = all.find((i) => i.id === b.dataset.tick);
      it.done = !it.done;
      await db.put('items', it);
      await renderSchedule(view);
      view.querySelector(`[data-tick="${it.id}"]`)?.focus();
    } else if (b.dataset.edit) {
      await editItem(view, all.find((i) => i.id === b.dataset.edit));
    } else if (b.dataset.add !== undefined) {
      await editItem(view, null, Number(b.dataset.add), all);
    }
  };
}

async function editItem(view, it, day, all = []) {
  const isNew = !it;
  const pack = (it ? it.day : day) === PACK;
  const type = it?.type || 'todo';
  const res = await sheet(`
    <h2>${isNew ? (pack ? '챙길 것 추가' : `DAY ${day} 일정 추가`) : '일정 고치기'}</h2>
    <label class="field">내용<input name="text" required maxlength="80" value="${esc(it?.text || '')}" placeholder="${pack ? '예: 보조배터리' : '예: 야사카 탑 해 질 녘 사진'}" autocomplete="off"></label>
    ${pack ? '<input type="hidden" name="type" value="todo">' : `<fieldset class="seg"><legend>종류</legend>
      ${['todo', 'resv', 'memo'].map((t) => `<label><input type="radio" name="type" value="${t}" ${t === type ? 'checked' : ''}>${mark(t)}${TYPE_LABEL[t]}</label>`).join('')}
    </fieldset>
    <label class="field">시간 (없어도 돼요)<input type="time" name="time" value="${esc(it?.time || '')}"></label>`}
    <div class="row">
      ${isNew ? '<button class="btn ghost" value="cancel" formnovalidate>닫기</button>' : '<button class="btn danger" value="delete" formnovalidate>지우기</button>'}
      <button class="btn" value="save">저장</button>
    </div>`, { onOpen: (dlg) => { if (isNew) dlg.querySelector('[name=text]').focus(); } });
  if (!res) return;
  if (res.action === 'delete') {
    await db.del('items', it.id);
    toast('지웠어요');
  } else {
    const text = res.data.text.trim();
    if (!text) return;
    const row = it || { id: uid(), tripId: state.trip.id, day, done: false, order: Date.now() };
    Object.assign(row, { text, type: res.data.type || 'todo', time: res.data.time || '' });
    if (row.type === 'memo') row.done = false;
    await db.put('items', row);
  }
  await renderSchedule(view);
}
