// 약도에 그릴 실제 지형: 강, 역, 유명 명소(위키백과 문서가 있는 곳), 산
// 오픈스트리트맵(Overpass)에서 여행 지역만 한 번 받아 폰에 저장해요. 그다음부터는 인터넷 없이도 그려요.
import { getMeta, setMeta, db } from './db.js';

const OVERPASS = 'https://overpass-api.de/api/interpreter';
const MAX_SPAN = 0.8; // 이보다 넓은 지역(약 80km)은 받지 않아요

const key = (tripId) => `terrain:${tripId}`;
const r5 = (v) => Math.round(v * 1e5) / 1e5;
const nameOf = (t) => t['name:ko'] || t.name || '';

/** 장소들이 들어가는 범위 + 여유 */
export function wantBox(places) {
  if (!places.length) return null;
  const lats = places.map((p) => p.lat), lngs = places.map((p) => p.lng);
  let s = Math.min(...lats), n = Math.max(...lats), w = Math.min(...lngs), e = Math.max(...lngs);
  const padY = Math.max((n - s) * 0.25, 0.012), padX = Math.max((e - w) * 0.25, 0.015);
  s -= padY; n += padY; w -= padX; e += padX;
  if (n - s > MAX_SPAN || e - w > MAX_SPAN) return null;
  return { s: r5(s), w: r5(w), n: r5(n), e: r5(e) };
}

const covers = (a, b) => a && b && a.s <= b.s && a.w <= b.w && a.n >= b.n && a.e >= b.e;

export async function cachedTerrain(tripId) {
  return getMeta(key(tripId));
}

/** 저장된 자료가 지금 장소들을 다 덮지 못하면 새로 받아야 해요 */
export function needsFetch(cache, places) {
  const box = wantBox(places);
  if (!box) return false;
  return !covers(cache?.box, box);
}

/** 선을 단순하게 (점이 너무 많으면 저장 크기가 커져요) */
function simplify(pts, tol = 0.00025) {
  if (pts.length < 3) return pts;
  const keep = new Uint8Array(pts.length); keep[0] = keep[pts.length - 1] = 1;
  const stack = [[0, pts.length - 1]];
  while (stack.length) {
    const [a, b] = stack.pop();
    const [ay, ax] = pts[a], [by, bx] = pts[b];
    let best = -1, bd = tol;
    for (let i = a + 1; i < b; i++) {
      const [py, px] = pts[i];
      const dx = bx - ax, dy = by - ay;
      const d = Math.abs(dy * (px - ax) - dx * (py - ay)) / (Math.hypot(dx, dy) || 1e-9);
      if (d > bd) { bd = d; best = i; }
    }
    if (best > 0) { keep[best] = 1; stack.push([a, best], [best, b]); }
  }
  return pts.filter((_, i) => keep[i]);
}

/** 가까운 곳의 같은 이름은 하나로 (역은 노선마다 점이 따로 있어요) */
function dedupe(list, meters) {
  const out = [];
  const deg = meters / 111320;
  for (const x of list) {
    if (!x.name) continue;
    if (out.some((o) => o.name === x.name && Math.abs(o.lat - x.lat) < deg && Math.abs(o.lng - x.lng) < deg * 1.3)) continue;
    out.push(x);
  }
  return out;
}

export function parseOverpass(json) {
  const rivers = [], stations = [], sights = [], peaks = [];
  for (const el of json.elements || []) {
    const t = el.tags || {};
    const name = nameOf(t);
    if (t.waterway === 'river' && el.geometry) {
      rivers.push({ name, pts: simplify(el.geometry.map((g) => [r5(g.lat), r5(g.lon)])) });
      continue;
    }
    const lat = el.lat ?? el.center?.lat, lng = el.lon ?? el.center?.lon;
    if (lat == null || !name) continue;
    const pt = { name, lat: r5(lat), lng: r5(lng) };
    if (t.railway === 'station' || t.public_transport === 'station') stations.push(pt);
    else if (t.natural === 'peak') peaks.push(pt);
    else sights.push(pt);
  }
  return { rivers, stations: dedupe(stations, 500), sights: dedupe(sights, 300), peaks: dedupe(peaks, 300) };
}

export async function fetchTerrain(trip, places) {
  const box = wantBox(places);
  if (!box) return null;
  const bb = `${box.s},${box.w},${box.n},${box.e}`;
  const q = `[out:json][timeout:25];
(way["waterway"="river"]["name"](${bb}););out tags geom;
(node["railway"="station"]["name"](${bb}););out tags;
(nwr["tourism"="attraction"]["wikipedia"](${bb});nwr["historic"]["wikipedia"](${bb});nwr["amenity"="place_of_worship"]["wikipedia"](${bb});nwr["tourism"="museum"]["wikipedia"](${bb}););out tags center;
(node["natural"="peak"]["name"](${bb}););out tags;`;
  const res = await fetch(OVERPASS, { method: 'POST', body: new URLSearchParams({ data: q }) });
  if (!res.ok) throw new Error('terrain failed');
  const data = parseOverpass(await res.json());
  const cache = { box, at: Date.now(), data };
  await setMeta(key(trip.id), cache);
  return cache;
}

export async function deleteTripTerrain(tripId) {
  await db.del('meta', key(tripId));
}
