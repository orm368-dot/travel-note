import { db, getMeta, setMeta, askPersist } from './db.js';
import { esc, svgIcon, tripLength } from './ui.js';
import { renderHome, renderWelcome } from './home.js';
import { renderSchedule } from './schedule.js';
import { renderMission } from './mission.js';
import { renderDiary } from './diary.js';
import { renderMap, cleanupMap } from './map.js';

const TABS = [
  { id: 'home', label: '홈', icon: 'home', tint: 'var(--t-kraft)' },
  { id: 'diary', label: '일기', icon: 'diary', tint: 'var(--t-tom)' },
  { id: 'map', label: '지도', icon: 'map', tint: 'var(--t-mint)' },
  { id: 'sched', label: '일정', icon: 'sched', tint: 'var(--t-sun)' },
  { id: 'mission', label: '미션', icon: 'mission', tint: 'var(--t-sky)' },
];

const view = document.getElementById('view');
const tabsEl = document.getElementById('tabs');
const topTrip = document.getElementById('topbar-trip');

export const state = { trip: null, trips: [] };

export async function loadTrips() {
  state.trips = (await db.all('trips')).sort((a, b) => b.start.localeCompare(a.start));
  const curId = await getMeta('currentTrip');
  state.trip = state.trips.find((t) => t.id === curId) || state.trips[0] || null;
}
export async function selectTrip(id) {
  await setMeta('currentTrip', id);
  await loadTrips();
}

function routeParts() { return (location.hash.replace(/^#\/?/, '') || 'home').split('/'); }
function route() { return routeParts()[0]; }

function renderTabs(current) {
  tabsEl.innerHTML = TABS.map((t) => `<li><a href="#/${t.id}" style="--tab:${t.tint}" ${t.id === current ? 'aria-current="page"' : ''}>${svgIcon(t.icon)}<span>${t.label}</span></a></li>`).join('');
}

export async function render() {
  const r = route();
  tabsEl.parentElement.hidden = !state.trip;
  topTrip.textContent = state.trip ? `${state.trip.title} ${tripLength(state.trip)}` : '';
  if (!state.trip) { await renderWelcome(view); return; }
  renderTabs(r);
  if (r !== 'map') cleanupMap();
  const screens = { home: renderHome, sched: renderSchedule, diary: renderDiary, map: renderMap, mission: renderMission };
  await (screens[r] || renderHome)(view, r, routeParts().slice(1));
  document.title = `${TABS.find((t) => t.id === r)?.label || '홈'} · TRAVEL NOTE`;
}

window.addEventListener('hashchange', async () => { await render(); view.focus({ preventScroll: true }); window.scrollTo(0, 0); });

(async function start() {
  await loadTrips();
  await render();
  askPersist();
  if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});
})();

export { esc };
