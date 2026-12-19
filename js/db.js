// 폰 안에 저장하는 곳 (IndexedDB). 사진처럼 큰 기록도 담을 수 있어요.
const DB_NAME = 'travel-note';
const DB_VERSION = 5;
const STORES = ['trips', 'items', 'meta', 'diary', 'photos', 'stickers', 'places', 'missions', 'missionCards'];
const BLOB_STORES = ['photos', 'stickers'];

let dbp = null;
function open() {
  if (dbp) return dbp;
  dbp = new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains('trips')) db.createObjectStore('trips', { keyPath: 'id' });
      if (!db.objectStoreNames.contains('items')) {
        const s = db.createObjectStore('items', { keyPath: 'id' });
        s.createIndex('tripId', 'tripId');
      }
      if (!db.objectStoreNames.contains('meta')) db.createObjectStore('meta', { keyPath: 'key' });
      if (!db.objectStoreNames.contains('diary')) {
        const s = db.createObjectStore('diary', { keyPath: 'id' });
        s.createIndex('tripId', 'tripId');
      }
      if (!db.objectStoreNames.contains('photos')) db.createObjectStore('photos', { keyPath: 'id' });
      if (!db.objectStoreNames.contains('stickers')) db.createObjectStore('stickers', { keyPath: 'id' });
      if (!db.objectStoreNames.contains('places')) {
        const s = db.createObjectStore('places', { keyPath: 'id' });
        s.createIndex('tripId', 'tripId');
      }
      if (!db.objectStoreNames.contains('missions')) {
        const s = db.createObjectStore('missions', { keyPath: 'id' });
        s.createIndex('tripId', 'tripId');
      }
      if (!db.objectStoreNames.contains('missionCards')) db.createObjectStore('missionCards', { keyPath: 'id' });
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
  return dbp;
}

function wrap(req) {
  return new Promise((resolve, reject) => {
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function store(name, mode = 'readonly') {
  const db = await open();
  return db.transaction(name, mode).objectStore(name);
}

export const db = {
  async all(name) { return wrap((await store(name)).getAll()); },
  async get(name, key) { return wrap((await store(name)).get(key)); },
  async put(name, value) { return wrap((await store(name, 'readwrite')).put(value)); },
  async del(name, key) { return wrap((await store(name, 'readwrite')).delete(key)); },
  async byIndex(name, index, value) { return wrap((await store(name)).index(index).getAll(value)); },
  async clear(name) { return wrap((await store(name, 'readwrite')).clear()); },
};

export async function getMeta(key, fallback = null) {
  const row = await db.get('meta', key);
  return row ? row.value : fallback;
}
export async function setMeta(key, value) { return db.put('meta', { key, value }); }

export function uid() {
  return Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
}

/** 백업: 모든 기록을 파일 하나로 */
export async function exportAll() {
  const data = { app: 'travel-note', version: 1, exportedAt: new Date().toISOString() };
  for (const s of STORES) data[s] = await db.all(s);
  // 사진은 파일 안에 글자로 바꿔 담아요
  for (const s of BLOB_STORES) data[s] = await Promise.all(data[s].map(async (p) => ({ ...p, blob: undefined, dataUrl: await blobToDataUrl(p.blob) })));
  return data;
}

/** 백업 불러오기: 지금 기록을 백업 파일 내용으로 바꿔요 */
export async function importAll(data) {
  if (!data || data.app !== 'travel-note') throw new Error('여행 노트 백업 파일이 아니에요.');
  for (const s of STORES) {
    await db.clear(s);
    for (const row of data[s] || []) {
      if (BLOB_STORES.includes(s) && row.dataUrl) {
        const { dataUrl, ...rest } = row;
        await db.put(s, { ...rest, blob: await (await fetch(dataUrl)).blob() });
      } else await db.put(s, row);
    }
  }
}

/** 브라우저가 저장공간이 부족할 때 기록을 지우지 않도록 부탁해요 */
export async function askPersist() {
  try {
    if (navigator.storage && navigator.storage.persist && !(await navigator.storage.persisted())) {
      await navigator.storage.persist();
    }
  } catch (_) { /* 지원하지 않는 브라우저 */ }
}

function blobToDataUrl(blob) {
  return new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(r.result);
    r.onerror = () => reject(r.error);
    r.readAsDataURL(blob);
  });
}

/** 사진을 화면에서 선명하게 보이는 크기로 줄여서 저장해요 (원본은 갤러리에 그대로) */
export async function savePhoto(file, maxEdge = 1600) {
  const bmp = await createImageBitmap(file, { imageOrientation: 'from-image' }).catch(() => createImageBitmap(file));
  const k = Math.min(1, maxEdge / Math.max(bmp.width, bmp.height));
  const w = Math.round(bmp.width * k), h = Math.round(bmp.height * k);
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  c.getContext('2d').drawImage(bmp, 0, 0, w, h);
  bmp.close?.();
  const blob = await new Promise((res) => c.toBlob(res, 'image/jpeg', 0.82));
  const row = { id: uid(), blob, w, h, createdAt: Date.now() };
  await db.put('photos', row);
  return row;
}
