// Game library storage. Metadata and ROM bytes live in separate object stores,
// so listing the library never loads megabytes of ROM data into memory.
const DB_NAME = "pocket-snes";
const DB_VERSION = 1;
const META = "games";
const BLOBS = "blobs";

let dbPromise = null;

function openDB() {
  if (dbPromise) return dbPromise;
  dbPromise = new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(META)) {
        db.createObjectStore(META, { keyPath: "id", autoIncrement: true });
      }
      if (!db.objectStoreNames.contains(BLOBS)) {
        db.createObjectStore(BLOBS, { keyPath: "id" });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => {
      dbPromise = null;
      reject(req.error);
    };
  });
  return dbPromise;
}

export async function listGames() {
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const req = db.transaction(META, "readonly").objectStore(META).getAll();
    req.onsuccess = () => {
      const games = req.result || [];
      games.sort((a, b) => {
        const recentA = a.lastPlayedAt || 0;
        const recentB = b.lastPlayedAt || 0;
        if (recentA !== recentB) return recentB - recentA;
        return (b.addedAt || 0) - (a.addedAt || 0);
      });
      resolve(games);
    };
    req.onerror = () => reject(req.error);
  });
}

// Returns { ...meta, data } or null.
export async function getGame(id) {
  const db = await openDB();
  const key = Number(id);
  return new Promise((resolve, reject) => {
    const t = db.transaction([META, BLOBS], "readonly");
    let meta = null;
    let blob = null;
    const metaReq = t.objectStore(META).get(key);
    metaReq.onsuccess = () => { meta = metaReq.result; };
    const blobReq = t.objectStore(BLOBS).get(key);
    blobReq.onsuccess = () => { blob = blobReq.result; };
    t.oncomplete = () => {
      if (!meta) return resolve(null);
      resolve(Object.assign({}, meta, { data: blob ? blob.data : null }));
    };
    t.onerror = () => reject(t.error);
  });
}

export function addGame(meta, data) {
  return openDB().then((db) => new Promise((resolve, reject) => {
    const t = db.transaction([META, BLOBS], "readwrite");
    let newId = 0;
    const addReq = t.objectStore(META).add(meta);
    addReq.onsuccess = () => {
      newId = addReq.result;
      try {
        t.objectStore(BLOBS).put({ id: newId, data });
      } catch (err) {
        try { t.abort(); } catch (e) { /* already finishing */ }
        reject(err);
      }
    };
    t.oncomplete = () => resolve(newId);
    t.onerror = () => reject(t.error || new Error("Couldn't save the game"));
    t.onabort = () => reject(t.error || new Error("Saving the game was interrupted"));
  }));
}

export function deleteGame(id) {
  return openDB().then((db) => new Promise((resolve, reject) => {
    const key = Number(id);
    const t = db.transaction([META, BLOBS], "readwrite");
    t.objectStore(META).delete(key);
    t.objectStore(BLOBS).delete(key);
    t.oncomplete = () => resolve(true);
    t.onerror = () => reject(t.error);
    t.onabort = () => reject(t.error || new Error("The library write was interrupted"));
  }));
}

export function clearGames() {
  return openDB().then((db) => new Promise((resolve, reject) => {
    const t = db.transaction([META, BLOBS], "readwrite");
    t.objectStore(META).clear();
    t.objectStore(BLOBS).clear();
    t.oncomplete = () => resolve(true);
    t.onerror = () => reject(t.error);
    t.onabort = () => reject(t.error || new Error("Clearing the library was interrupted"));
  }));
}

export function renameGame(id, title) {
  return updateMeta(id, (game) => { game.title = title; });
}

export function markPlayed(id) {
  return updateMeta(id, (game) => {
    game.lastPlayedAt = Date.now();
    game.playCount = (game.playCount || 0) + 1;
  });
}

function updateMeta(id, mutate) {
  return openDB().then((db) => new Promise((resolve, reject) => {
    const t = db.transaction(META, "readwrite");
    const store = t.objectStore(META);
    const getReq = store.get(Number(id));
    getReq.onsuccess = () => {
      const game = getReq.result;
      if (!game) return;
      mutate(game);
      store.put(game);
    };
    t.oncomplete = () => resolve(true);
    t.onerror = () => reject(t.error);
    t.onabort = () => reject(t.error || new Error("The library update was interrupted"));
  }));
}
