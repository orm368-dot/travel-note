// 여러 화면이 같이 쓰는 조각들
export const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

export const TINTS = ['var(--t-tom)', 'var(--t-mint)', 'var(--t-sun)', 'var(--t-sky)', 'var(--t-kraft)'];
const WEEK = ['일', '월', '화', '수', '목', '금', '토'];

/** 'YYYY-MM-DD' → 로컬 Date */
export function parseDay(s) {
  const [y, m, d] = s.split('-').map(Number);
  return new Date(y, m - 1, d);
}
export function fmtDay(date) {
  const p = (n) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${p(date.getMonth() + 1)}-${p(date.getDate())}`;
}
export function addDays(date, n) { const d = new Date(date); d.setDate(d.getDate() + n); return d; }
export function weekday(date) { return WEEK[date.getDay()]; }

/** 여행 날짜 목록 */
export function tripDays(trip) {
  const start = parseDay(trip.start), end = parseDay(trip.end);
  const out = [];
  for (let d = start, i = 1; d <= end && i <= 60; d = addDays(d, 1), i++) out.push({ n: i, date: d });
  return out;
}
export function tripLength(trip) {
  const n = tripDays(trip).length;
  return n <= 1 ? '당일치기' : `${n - 1}박 ${n}일`;
}
export function todayIndex(trip) {
  const t = fmtDay(new Date());
  const i = tripDays(trip).findIndex((d) => fmtDay(d.date) === t);
  return i < 0 ? 0 : i + 1;
}

/** 체크 기호: 할 일 □, 완료 ☑, 예약 ○, 메모 • */
export function mark(type, done) {
  const c = 'var(--ink)', r = 'var(--red)';
  if (type === 'memo') return `<svg class="mark" viewBox="0 0 18 18" aria-hidden="true"><circle cx="9" cy="9" r="2.6" fill="${c}"/></svg>`;
  const shape = type === 'resv'
    ? `<circle cx="9" cy="9" r="6.5" fill="none" stroke="${c}" stroke-width="1.8"/>`
    : `<rect x="2.5" y="2.5" width="13" height="13" rx="1.5" fill="none" stroke="${c}" stroke-width="1.8"/>`;
  const tick = done ? `<path d="M5 9.5l3 3 6-7.5" fill="none" stroke="${r}" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/>` : '';
  return `<svg class="mark" viewBox="0 0 18 18" aria-hidden="true">${shape}${tick}</svg>`;
}
export const TYPE_LABEL = { todo: '할 일', resv: '예약', memo: '메모' };

export const LEGEND = `<div class="legend" aria-label="기호 설명">
  <span>${mark('todo')}할 일</span><span>${mark('todo', true)}완료</span><span>${mark('resv')}예약</span><span>${mark('memo')}메모</span></div>`;

/** 아래에서 올라오는 창. 닫히면 폼 값(또는 null)을 돌려줘요 */
export function sheet(innerHtml, { onOpen } = {}) {
  return new Promise((resolve) => {
    const dlg = document.createElement('dialog');
    dlg.className = 'sheet';
    dlg.innerHTML = `<form method="dialog"><div class="grip" aria-hidden="true"></div>${innerHtml}</form>`;
    document.body.appendChild(dlg);
    const form = dlg.querySelector('form');
    let result = null;
    form.addEventListener('submit', (e) => {
      const action = e.submitter?.value || 'save';
      if (action === 'cancel') { result = null; return; }
      if (action === 'save' && !form.reportValidity()) { e.preventDefault(); return; }
      result = { action, data: Object.fromEntries(new FormData(form)) };
    });
    dlg.addEventListener('click', (e) => { if (e.target === dlg) dlg.close(); });
    dlg.addEventListener('close', () => { dlg.remove(); resolve(result); });
    dlg.showModal();
    onOpen?.(dlg);
  });
}

let toastTimer;
export function toast(msg) {
  document.querySelector('.toast')?.remove();
  const el = document.createElement('div');
  el.className = 'toast';
  el.setAttribute('role', 'status');
  el.textContent = msg;
  document.body.appendChild(el);
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.remove(), 2200);
}

export const ICON = {
  home: '<path d="M4 11l8-7 8 7v9a1 1 0 0 1-1 1h-4v-6h-6v6H5a1 1 0 0 1-1-1z"/>',
  diary: '<rect x="5" y="3" width="14" height="18" rx="2"/><path d="M9 8h6M9 12h6M9 16h3"/>',
  map: '<path d="M3 6l6-2 6 2 6-2v14l-6 2-6-2-6 2z"/><path d="M9 4v14M15 6v14"/>',
  sched: '<rect x="4" y="5" width="16" height="16" rx="2"/><path d="M8 3v4M16 3v4M4 10h16"/><path d="M9 15l2 2 4-4"/>',
  mission: '<rect x="3" y="6" width="12" height="15" rx="2"/><path d="M8 3h11a2 2 0 0 1 2 2v13"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
};
export const svgIcon = (name, size = 22) =>
  `<svg aria-hidden="true" width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${ICON[name]}</svg>`;
