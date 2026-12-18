// 폰 안에 저장하는 곳 (IndexedDB). 사진처럼 큰 기록도 담을 수 있어요.
const DB_NAME = 'travel-note';
const DB_VERSION = 1;
const STORES = ['trips', 'items', 'meta'];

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
  return data;
}

/** 백업 불러오기: 지금 기록을 백업 파일 내용으로 바꿔요 */
export async function importAll(data) {
  if (!data || data.app !== 'travel-note') throw new Error('여행 노트 백업 파일이 아니에요.');
  for (const s of STORES) {
    await db.clear(s);
    for (const row of data[s] || []) await db.put(s, row);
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
