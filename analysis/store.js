// IndexedDB: players, sessions (pose data + results + small stills) and settings. No videos are stored.
const DB = 'analysi-texnikis', VER = 1;
let dbp;
function db() {
  return dbp ??= new Promise((res, rej) => {
    const r = indexedDB.open(DB, VER);
    r.onupgradeneeded = () => {
      const d = r.result;
      d.createObjectStore('players', { keyPath: 'id' });
      d.createObjectStore('sessions', { keyPath: 'id' }).createIndex('player', 'playerId');
      d.createObjectStore('kv');
    };
    r.onsuccess = () => res(r.result);
    r.onerror = () => rej(r.error);
  });
}
const tx = async (store, mode, fn) => {
  const d = await db();
  return new Promise((res, rej) => {
    const t = d.transaction(store, mode), s = t.objectStore(store);
    const out = fn(s);
    t.oncomplete = () => res(out?.result ?? out);
    t.onerror = () => rej(t.error);
  });
};
export const put = (store, v, key) => tx(store, 'readwrite', s => s.put(v, key));
export const get = (store, key) => tx(store, 'readonly', s => s.get(key));
export const del = (store, key) => tx(store, 'readwrite', s => s.delete(key));
export const all = store => tx(store, 'readonly', s => s.getAll());
export const byPlayer = id => tx('sessions', 'readonly', s => s.index('player').getAll(id));
export const clearAll = () => Promise.all(['players', 'sessions', 'kv'].map(n => tx(n, 'readwrite', s => s.clear())));
export const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
