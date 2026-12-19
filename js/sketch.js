// 여행 약도: 실제 지도 대신 종이 위에 장소 스티커, 점선 경로, 나침반, 축척만 그려요.
// 위치는 실제 위도·경도로 계산하니까 거리와 방향은 대략 맞아요.
import { esc } from './ui.js';
import { picto } from './picto.js';

const NS = 'http://www.w3.org/2000/svg';
const PAPER = '#F7F0E1';
const INK = '#5A4632';

/** 간단한 평면 투영 (도시 하나 크기에서는 충분히 맞아요) */
function makeProj(points, w, h, view) {
  const lat0 = points.length ? points.reduce((s, p) => s + p.lat, 0) / points.length : 0;
  const kx = Math.cos((lat0 * Math.PI) / 180);
  const xs = points.map((p) => p.lng * kx), ys = points.map((p) => -p.lat);
  let minX = Math.min(...xs), maxX = Math.max(...xs), minY = Math.min(...ys), maxY = Math.max(...ys);
  // 너무 가까이 모여 있으면 최소 약 1.2km 폭으로
  const minSpan = 0.011;
  if (maxX - minX < minSpan) { const c = (minX + maxX) / 2; minX = c - minSpan / 2; maxX = c + minSpan / 2; }
  if (maxY - minY < minSpan) { const c = (minY + maxY) / 2; minY = c - minSpan / 2; maxY = c + minSpan / 2; }
  const pad = { l: 46, r: 46, t: 100, b: 64 };
  const k0 = Math.min((w - pad.l - pad.r) / (maxX - minX), (h - pad.t - pad.b) / (maxY - minY));
  const k = k0 * view.zoom;
  const cx0 = (minX + maxX) / 2, cy0 = (minY + maxY) / 2;
  const ox = pad.l + (w - pad.l - pad.r) / 2 + view.dx, oy = pad.t + (h - pad.t - pad.b) / 2 + view.dy;
  return {
    k, // 위도 1도가 몇 px인지
    to: (p) => [ox + (p.lng * kx - cx0) * k, oy + (-p.lat - cy0) * k],
    from: (x, y) => ({ lng: ((x - ox) / k + cx0) / kx, lat: -((y - oy) / k + cy0) }),
  };
}

/** 손으로 그린 듯 살짝 흔들리는 선 */
function wobble(pts, amp, seed = 1) {
  let s = seed;
  const rnd = () => { s = (s * 9301 + 49297) % 233280; return s / 233280 - 0.5; };
  return pts.map(([x, y]) => [x + rnd() * amp, y + rnd() * amp]);
}
function smoothPath(pts, close = false) {
  if (pts.length < 2) return '';
  let d = `M${pts[0][0].toFixed(1)} ${pts[0][1].toFixed(1)}`;
  for (let i = 1; i < pts.length; i++) {
    const [x0, y0] = pts[i - 1], [x1, y1] = pts[i];
    d += ` Q${x0.toFixed(1)} ${y0.toFixed(1)} ${((x0 + x1) / 2).toFixed(1)} ${((y0 + y1) / 2).toFixed(1)}`;
  }
  const last = pts[pts.length - 1];
  d += ` T${last[0].toFixed(1)} ${last[1].toFixed(1)}`;
  return close ? d + ' Z' : d;
}

function frameBorder(w, h) {
  const m = 12, pts = [];
  const seg = (x1, y1, x2, y2) => { for (let i = 0; i < 8; i++) pts.push([x1 + ((x2 - x1) * i) / 8, y1 + ((y2 - y1) * i) / 8]); };
  seg(m, m, w - m, m); seg(w - m, m, w - m, h - m); seg(w - m, h - m, m, h - m); seg(m, h - m, m, m);
  pts.push([m, m]);
  return smoothPath(wobble(pts, 2.2, 7));
}

function compass(x, y) {
  return `<g class="sk-compass" transform="translate(${x} ${y}) rotate(-6)" aria-hidden="true">
    <circle r="17" fill="none" stroke="${INK}" stroke-width="1.2" stroke-dasharray="3 3" opacity=".5"/>
    <path d="M0 -15 L5 0 L0 15 L-5 0 Z" fill="#FFFDF7" stroke="${INK}" stroke-width="1.3" stroke-linejoin="round"/>
    <path d="M0 -15 L5 0 L-5 0 Z" fill="#D9603F"/>
    <text y="-21" text-anchor="middle" class="sk-n">N</text>
  </g>`;
}

const NICE = [20, 50, 100, 200, 300, 500, 1000, 2000, 3000, 5000, 10000, 20000, 50000, 100000];
function scaleBar(x, y, k) {
  const mPerPx = 111320 / k;
  const dist = NICE.find((d) => d / mPerPx >= 46) || NICE[NICE.length - 1];
  const len = dist / mPerPx;
  const label = dist >= 1000 ? `${dist / 1000}km` : `${dist}m`;
  return `<g class="sk-scale" transform="translate(${x} ${y})" aria-hidden="true">
    <path d="M0 -4 V0 H${len.toFixed(1)} V-4" fill="none" stroke="${INK}" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/>
    <text x="${(len / 2).toFixed(1)}" y="-8" text-anchor="middle">${label}</text>
  </g>`;
}

/** 두 점 사이 살짝 휜 곡선 + 가운데 화살표 */
function routeSeg(a, b, bend, color, dim) {
  const [x1, y1] = a, [x2, y2] = b;
  const dx = x2 - x1, dy = y2 - y1;
  const cx = (x1 + x2) / 2 - dy * bend, cy = (y1 + y2) / 2 + dx * bend;
  // t=0.5 지점과 방향
  const mx = 0.25 * x1 + 0.5 * cx + 0.25 * x2, my = 0.25 * y1 + 0.5 * cy + 0.25 * y2;
  const tx = x2 - x1, ty = y2 - y1; // t=0.5 에서의 접선은 (P2-P0) 방향
  const ang = (Math.atan2(ty, tx) * 180) / Math.PI;
  const long = Math.hypot(dx, dy) > 70;
  return `<g class="sk-route${dim ? ' is-dim' : ''}">
    <path d="M${x1} ${y1} Q${cx} ${cy} ${x2} ${y2}" fill="none" stroke="#FFFDF7" stroke-width="6" stroke-linecap="round" opacity=".8"/>
    <path d="M${x1} ${y1} Q${cx} ${cy} ${x2} ${y2}" fill="none" stroke="${color}" stroke-width="2.4" stroke-dasharray="7 6" stroke-linecap="round"/>
    ${long ? `<path d="M-5 -5 L2 0 L-5 5" transform="translate(${mx.toFixed(1)} ${my.toFixed(1)}) rotate(${ang.toFixed(1)})" fill="none" stroke="${color}" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/>` : ''}
  </g>`;
}

// ---------- 산·나무 낙서 (꾸밈용, 실제 지형은 아니에요) ----------
const DOODLE = {
  mount: `<path d="M-24 10 L-8 -15 L2 -2 L10 -10 L26 10" fill="#EADFC8" stroke-width="1.5"/>
    <path d="M-12 -8.5 L-8 -5 L-4.5 -9" fill="none"/><path d="M-3 -2 L-9 7 M3 1 L-1 7 M14 -4 L18 3" fill="none" opacity=".6"/>`,
  mount2: `<path d="M-16 9 L-2 -12 L16 9" fill="#E4D6BB" stroke-width="1.5"/><path d="M-6 -6 L-2 -3 L1.5 -7" fill="none"/><path d="M2 -2 L-3 7" fill="none" opacity=".6"/>`,
  pine: `<path d="M0 -18 L-8 -6 L-4 -6 L-11 5 L11 5 L4 -6 L8 -6 Z" fill="#D2DFB8" stroke-width="1.4"/><path d="M0 5 V11" fill="none" stroke-width="1.6"/>`,
  tree: `<path d="M-1 -19 C7 -19 12 -13 10 -6 C13 -1 8 5 1 4 C-6 6 -12 1 -10 -5 C-13 -12 -7 -19 -1 -19 Z" fill="#DAE5C2" stroke-width="1.4"/><path d="M0 4 V12 M0 8 L3 5" fill="none" stroke-width="1.6"/>`,
  grass: `<path d="M-6 4 Q-6 -1 -8 -4 M-2 4 Q-1 -3 0 -6 M3 4 Q4 -1 7 -3" fill="none" stroke-width="1.3"/>`,
};
const DOODLE_BOX = { mount: [52, 28], mount2: [34, 24], pine: [24, 32], tree: [26, 34], grass: [18, 12] };

function seeded(str) {
  let s = 0;
  for (const ch of str) s = (s * 31 + ch.charCodeAt(0)) % 233280;
  return () => { s = (s * 9301 + 49297) % 233280; return s / 233280; };
}

/** 곡선 경로 위의 점들 (낙서가 경로를 덮지 않게 확인용) */
function quadPts(a, b, bend) {
  const [x1, y1] = a, [x2, y2] = b, dx = x2 - x1, dy = y2 - y1;
  const cx = (x1 + x2) / 2 - dy * bend, cy = (y1 + y2) / 2 + dx * bend;
  const out = [];
  for (let i = 0; i <= 12; i++) { const t = i / 12, u = 1 - t; out.push([u * u * x1 + 2 * u * t * cx + t * t * x2, u * u * y1 + 2 * u * t * cy + t * t * y2]); }
  return out;
}

/** 글자 폭 어림 (손글씨체 기준) */
const textW = (s, size) => [...s].reduce((w, ch) => w + (/[\u3131-\uD7A3\u4E00-\u9FFF\u3040-\u30FF]/.test(ch) ? 0.82 : 0.48) * size, 0);
const overlap = (a, b) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;

/**
 * 약도 그리기
 * @param {HTMLElement} el 그릴 자리
 * @param {{places, activeDay, dayColor, title, me, onPin, onPress}} o
 */
export function drawSketch(el, o) {
  const view = { zoom: 1, dx: 0, dy: 0 };
  let proj = null;
  let doodles = [], doodleKey = '';

  // 빈 자리에 산·나무 낙서를 흩어 놓아요. 위치는 위도·경도로 기억해서 옮기고 키울 때 같이 움직여요.
  function planDoodles(w, h, pts) {
    const base = makeProj(pts, w, h, { zoom: 1, dx: 0, dy: 0 });
    const pins = o.places.map((p) => base.to(p));
    const route = [];
    for (const d of new Set(o.places.map((p) => p.day))) {
      const list = o.places.filter((p) => p.day === d);
      for (let i = 1; i < list.length; i++) route.push(...quadPts(base.to(list[i - 1]), base.to(list[i]), i % 2 ? 0.18 : -0.18));
    }
    const rnd = seeded(o.title + o.places.map((p) => p.id).join(''));
    const out = [], cell = 70;
    for (let y = 120; y < h - 60; y += cell) {
      for (let x = 44; x < w - 44; x += cell) {
        const px = x + (rnd() - 0.3) * cell * 0.7, py = y + (rnd() - 0.3) * cell * 0.7;
        const r = rnd();
        if (r > 0.72) continue;
        if (pins.some(([a, b]) => Math.hypot(a - px, b - py) < 62)) continue;
        if (route.some(([a, b]) => Math.hypot(a - px, b - py) < 30)) continue;
        const k = rnd();
        const kind = k < 0.2 ? 'mount' : k < 0.28 ? 'mount2' : k < 0.56 ? 'pine' : k < 0.88 ? 'tree' : 'grass';
        const ll = base.from(px, py);
        out.push({ ...ll, kind, s: 0.85 + rnd() * 0.3, flip: rnd() < 0.5 });
        // 나무는 가끔 두 그루씩
        if ((kind === 'pine' || kind === 'tree') && rnd() < 0.45) out.push({ ...base.from(px + 17, py + 6), kind, s: 0.7, flip: false });
        if (kind === 'mount' && rnd() < 0.5) out.push({ ...base.from(px + 30, py + 4), kind: 'mount2', s: 0.75, flip: false });
      }
    }
    return out.slice(0, 22);
  }

  function render() {
    const w = el.clientWidth, h = el.clientHeight;
    if (!w || !h) return;
    const { places, activeDay, dayColor } = o;
    const focus = activeDay ? places.filter((p) => p.day === activeDay) : places;
    const pts = [...(focus.length ? focus : places), ...(o.me ? [o.me] : [])];
    proj = makeProj(pts, w, h, view);
    const key = `${w}x${h}|${activeDay}|${places.map((p) => p.id + p.day + p.order).join(',')}`;
    if (key !== doodleKey) { doodles = planDoodles(w, h, pts); doodleKey = key; }

    // 장소 위치: 스티커가 겹치면 서로 밀어내서 벌려요 (약도라서 조금 비켜나도 괜찮아요)
    const pos = places.map((p) => { const xy = proj.to(p); return { p, xy, inside: xy[0] > 0 && xy[0] < w && xy[1] > 0 && xy[1] < h }; });
    const GAP = 58;
    for (let it = 0; it < 60; it++) {
      let movedAny = false;
      for (let i = 0; i < pos.length; i++) {
        for (let j = i + 1; j < pos.length; j++) {
          const a = pos[i].xy, b = pos[j].xy;
          let dx = b[0] - a[0], dy = b[1] - a[1];
          let d = Math.hypot(dx, dy);
          if (d >= GAP) continue;
          if (d < 0.01) { const t = (i + j) * 2.4; dx = Math.cos(t); dy = Math.sin(t); d = 1; }
          const push = (GAP - d) / 2 / d * 0.6;
          a[0] -= dx * push; a[1] -= dy * push; b[0] += dx * push; b[1] += dy * push;
          movedAny = true;
        }
      }
      // 종이 밖으로 밀려나지 않게
      for (const q of pos) if (q.inside) { q.xy[0] = Math.min(w - 44, Math.max(44, q.xy[0])); q.xy[1] = Math.min(h - 70, Math.max(104, q.xy[1])); }
      if (!movedAny) break;
    }
    const inFrame = (bx) => bx.x >= 20 && bx.x + bx.w <= w - 20 && bx.y >= 60 && bx.y + bx.h <= h - 44;

    // 경로
    let routes = '';
    const days = [...new Set(places.map((p) => p.day))];
    for (const d of days) {
      const list = pos.filter((x) => x.p.day === d);
      for (let i = 1; i < list.length; i++) routes += routeSeg(list[i - 1].xy, list[i].xy, i % 2 ? 0.18 : -0.18, dayColor(d), activeDay && activeDay !== d);
    }

    // 스티커와 이름 (흐린 날 먼저, 고른 날을 위로)
    const order = [...pos].sort((a, b) => (activeDay ? (a.p.day === activeDay) - (b.p.day === activeDay) : 0));
    const boxes = pos.map(({ xy: [x, y] }) => ({ x: x - 18, y: y - 18, w: 36, h: 36 }));
    const nDays = new Set(places.map((p) => p.day)).size;
    boxes.push({ x: 20, y: 20, w: Math.min(textW(o.title, 30) + 20, w - 100), h: 40 }); // 제목
    if (nDays > 1) boxes.push({ x: 24, y: 62, w: nDays * 54 + 10, h: 22 }); // 날짜 안내
    boxes.push({ x: w - 70, y: 20, w: 56, h: 64 }); // 나침반
    let pins = '', names = '';
    const nums = {};
    places.forEach((p) => { nums[p.day] = (nums[p.day] || 0) + 1; p._n = nums[p.day]; });
    for (const { p, xy: [x, y] } of order) {
      const dim = activeDay && activeDay !== p.day;
      const size = 17;
      const tw = textW(p.name, size);
      const cands = [
        { x: x - tw / 2, y: y + 20, a: 'middle', tx: x, ty: y + 20 + size * 0.85 },
        { x: x + 22, y: y - size / 2, a: 'start', tx: x + 22, ty: y + size * 0.35 },
        { x: x - tw / 2, y: y - 22 - size, a: 'middle', tx: x, ty: y - 26 },
        { x: x - 22 - tw, y: y - size / 2, a: 'end', tx: x - 22, ty: y + size * 0.35 },
      ];
      const free = (c) => !boxes.some((b) => overlap({ x: c.x, y: c.y, w: tw, h: size }, b));
      const fits = (c) => inFrame({ x: c.x, y: c.y, w: tw, h: size });
      const good = cands.find((c) => free(c) && fits(c));
      const pick = good || cands.find(fits) || cands[0];
      if (good) boxes.push({ x: pick.x, y: pick.y, w: tw, h: size });
      const color = dayColor(p.day);
      const icon = picto(p.icon || 'sign', 40).replace('<svg ', `<svg x="${(x - 20).toFixed(1)}" y="${(y - 20).toFixed(1)}" `);
      const th = p.rating ? `<g transform="translate(${(x + 15).toFixed(1)} ${(y - 15).toFixed(1)})"><circle r="9" fill="${p.rating === 'up' ? '#3E9C84' : '#D9603F'}" stroke="#fff" stroke-width="2"/><path d="${p.rating === 'up' ? 'M-4 1 L-1 4 L4 -3' : 'M-3 -3 L3 3 M3 -3 L-3 3'}" fill="none" stroke="#fff" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></g>` : '';
      pins += `<g class="sk-pin${dim ? ' is-dim' : ''}" data-id="${p.id}" role="button" tabindex="0" aria-label="DAY ${p.day} ${p._n}번째 ${esc(p.name)}${p.rating === 'up' ? ', 추천' : p.rating === 'down' ? ', 비추천' : ''}">
        <circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="24" fill="transparent"/>
        ${icon}
        <g transform="translate(${(x - 16).toFixed(1)} ${(y - 15).toFixed(1)})"><circle r="9" fill="${color}" stroke="#fff" stroke-width="2"/><text y="4" text-anchor="middle" class="sk-num">${p._n}</text></g>
        ${th}
      </g>`;
      // 자리가 없으면 이름은 숨겼다가, 스티커를 누르면 보여요
      names += `<text x="${pick.tx.toFixed(1)}" y="${pick.ty.toFixed(1)}" text-anchor="${pick.a}" class="sk-name${good ? '' : ' is-hidden'}${dim ? ' is-dim' : ''}" data-for="${p.id}">${esc(p.name)}</text>`;
    }

    // 낙서: 스티커·이름·경로와 겹치거나 종이 밖이면 그리지 않아요
    const routeNow = [];
    for (const d of days) {
      const list = pos.filter((x) => x.p.day === d);
      for (let i = 1; i < list.length; i++) routeNow.push(...quadPts(list[i - 1].xy, list[i].xy, i % 2 ? 0.18 : -0.18));
    }
    boxes.push({ x: 20, y: h - 56, w: 130, h: 40 }, { x: w - 70, y: h - 70, w: 60, h: 60 }); // 축척, 내 위치 버튼
    let deco = '';
    for (const dd of doodles) {
      const [x, y] = proj.to(dd);
      const [bw, bh] = DOODLE_BOX[dd.kind].map((v) => v * dd.s);
      const bx = { x: x - bw / 2, y: y - bh / 2, w: bw, h: bh };
      if (bx.x < 22 || bx.x + bw > w - 22 || bx.y < 90 || bx.y + bh > h - 20) continue;
      if (boxes.some((b) => overlap(bx, b))) continue;
      if (routeNow.some(([a, b]) => a > bx.x - 4 && a < bx.x + bw + 4 && b > bx.y - 4 && b < bx.y + bh + 4)) continue;
      deco += `<g transform="translate(${x.toFixed(1)} ${y.toFixed(1)}) scale(${dd.flip ? -dd.s : dd.s} ${dd.s})">${DOODLE[dd.kind]}</g>`;
    }

    // 내 위치
    let me = '';
    if (o.me) {
      const [x, y] = proj.to(o.me);
      me = `<g class="sk-me" aria-label="내 위치"><circle cx="${x}" cy="${y}" r="14" fill="#3F6E94" opacity=".18"/><circle cx="${x}" cy="${y}" r="6.5" fill="#3F6E94" stroke="#fff" stroke-width="3"/></g>`;
    }

    // 날짜 색 안내
    const legendDays = days.sort((a, b) => a - b);
    const legend = legendDays.length > 1 ? `<g class="sk-legend" transform="translate(28 76)">${legendDays.map((d, i) =>
      `<g transform="translate(${i * 54} 0)" opacity="${activeDay && activeDay !== d ? 0.35 : 1}"><path d="M0 0 H14" stroke="${dayColor(d)}" stroke-width="2.6" stroke-dasharray="5 4" stroke-linecap="round"/><text x="18" y="5">DAY ${d}</text></g>`).join('')}</g>` : '';

    el.innerHTML = `<svg xmlns="${NS}" class="sketch" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}" role="img" aria-label="${esc(o.title)} 약도">
      <rect width="${w}" height="${h}" fill="${PAPER}"/>
      <path d="${frameBorder(w, h)}" fill="none" stroke="${INK}" stroke-width="1.3" opacity=".55"/>
      <text x="26" y="44" class="sk-title">${esc(o.title)}</text>
      <path d="${smoothPath(wobble([[26, 52], [60, 53], [100, 51], [Math.min(26 + textW(o.title, 30), w - 90), 53]], 1.5, 3))}" fill="none" stroke="#D49A2A" stroke-width="3" stroke-linecap="round" opacity=".55"/>
      ${compass(w - 42, 50)}
      <g class="sk-layer"><g class="sk-deco" aria-hidden="true" stroke="${INK}" stroke-linecap="round" stroke-linejoin="round" stroke-opacity=".6">${deco}</g>${routes}${pins}${names}${me}</g>
      ${legend}
      ${places.length ? scaleBar(28, h - 24, proj.k) : ''}
      ${places.length ? '' : `<text x="${w / 2}" y="${h / 2}" text-anchor="middle" class="sk-empty">장소를 넣으면 여기에 약도가 그려져요</text>`}
    </svg>`;
  }

  // ---------- 손가락으로 옮기기·키우기 ----------
  const ptrs = new Map();
  let start = null, pressTimer = null, moved = false, downPin = null;
  const layer = () => el.querySelector('.sk-layer');
  const live = { s: 1, x: 0, y: 0 };
  const applyLive = () => { const g = layer(); if (g) g.setAttribute('transform', `translate(${live.x} ${live.y}) scale(${live.s})`); };

  el.addEventListener('pointerdown', (e) => {
    if (ptrs.size === 0) downPin = e.target.closest?.('.sk-pin') || null;
    el.setPointerCapture(e.pointerId);
    ptrs.set(e.pointerId, [e.offsetX, e.offsetY]);
    moved = false;
    start = snapshot();
    clearTimeout(pressTimer);
    if (ptrs.size === 1 && o.places.length && o.onPress) {
      const [px, py] = [e.offsetX, e.offsetY];
      pressTimer = setTimeout(() => { if (!moved) { ptrs.clear(); o.onPress(proj.from(px, py)); } }, 600);
    }
  });
  el.addEventListener('pointermove', (e) => {
    if (!ptrs.has(e.pointerId)) return;
    ptrs.set(e.pointerId, [e.offsetX, e.offsetY]);
    const now = snapshot();
    if (Math.hypot(now.cx - start.cx, now.cy - start.cy) > 6 || Math.abs(now.d - start.d) > 6) { moved = true; clearTimeout(pressTimer); }
    if (!moved) return;
    live.s = start.d && now.d ? now.d / start.d : 1;
    live.x = now.cx - start.cx * live.s;
    live.y = now.cy - start.cy * live.s;
    applyLive();
  });
  const end = (e) => {
    clearTimeout(pressTimer);
    if (!ptrs.has(e.pointerId)) return;
    ptrs.delete(e.pointerId);
    if (moved) commit();
    else if (e.type === 'pointerup') {
      if (downPin && ptrs.size === 0) o.onPin?.(downPin.dataset.id);
    }
    start = ptrs.size ? snapshot() : null;
  };
  el.addEventListener('pointerup', end);
  el.addEventListener('pointercancel', end);
  el.addEventListener('wheel', (e) => {
    e.preventDefault();
    const f = e.deltaY < 0 ? 1.2 : 1 / 1.2;
    live.s = f; live.x = e.offsetX - e.offsetX * f; live.y = e.offsetY - e.offsetY * f;
    commit();
  }, { passive: false });
  el.addEventListener('dblclick', () => { view.zoom = 1; view.dx = 0; view.dy = 0; render(); });
  el.addEventListener('keydown', (e) => {
    if ((e.key === 'Enter' || e.key === ' ') && e.target.closest('.sk-pin')) { e.preventDefault(); o.onPin?.(e.target.closest('.sk-pin').dataset.id); }
  });

  function snapshot() {
    const v = [...ptrs.values()];
    const cx = v.reduce((s, p) => s + p[0], 0) / (v.length || 1), cy = v.reduce((s, p) => s + p[1], 0) / (v.length || 1);
    const d = v.length > 1 ? Math.hypot(v[0][0] - v[1][0], v[0][1] - v[1][1]) : 0;
    return { cx, cy, d };
  }
  // 움직인 만큼 투영을 바꿔 다시 그려요 (스티커와 글씨 크기는 그대로)
  function commit() {
    const w = el.clientWidth, h = el.clientHeight;
    const pad = { l: 46, r: 46, t: 100, b: 64 };
    const ox = pad.l + (w - pad.l - pad.r) / 2 + view.dx, oy = pad.t + (h - pad.t - pad.b) / 2 + view.dy;
    const nz = Math.min(40, Math.max(0.3, view.zoom * live.s));
    const s = nz / view.zoom;
    if (s !== live.s) { live.x = live.x / live.s * s; live.y = live.y / live.s * s; } // 한계에 닿으면 대충 맞춰요
    // 새 원점 = live 변환을 원점에 적용한 위치
    view.dx = live.x + ox * s - (pad.l + (w - pad.l - pad.r) / 2);
    view.dy = live.y + oy * s - (pad.t + (h - pad.t - pad.b) / 2);
    view.zoom = nz;
    live.s = 1; live.x = 0; live.y = 0;
    render();
  }

  const ro = new ResizeObserver(() => render());
  ro.observe(el);
  render();
  return {
    update(next) { Object.assign(o, next); render(); },
    reset() { view.zoom = 1; view.dx = 0; view.dy = 0; render(); },
    focus(id) {
      el.querySelectorAll('.is-focus').forEach((g) => g.classList.remove('is-focus'));
      el.querySelector(`.sk-pin[data-id="${id}"]`)?.classList.add('is-focus');
      el.querySelector(`.sk-name[data-for="${id}"]`)?.classList.add('is-focus');
    },
    bounds() { const w = el.clientWidth, h = el.clientHeight; const a = proj.from(0, 0), b = proj.from(w, h); return { west: a.lng, north: a.lat, east: b.lng, south: b.lat }; },
    destroy() { ro.disconnect(); },
  };
}
