const DB_NAME = 'urigym';
const DB_VERSION = 4;

// One shared connection for the whole app (opening one per operation made
// dozens of connections per keystroke). Reset if the browser closes it.
let dbPromise = null;

function openDb() {
  if (!dbPromise) {
    dbPromise = openDbOnce().catch((err) => {
      dbPromise = null;
      throw err;
    });
  }
  return dbPromise;
}

function openDbOnce() {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, DB_VERSION);
    // Another tab still has the old version open: ask to close it instead of
    // waiting forever.
    request.onblocked = () => {
      alert("URIGYM s'està actualitzant. Tanca les altres pestanyes o finestres d'URIGYM i torna a obrir-la.");
    };
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains('profile')) {
        db.createObjectStore('profile', { keyPath: 'id' });
      }
      if (!db.objectStoreNames.contains('program')) {
        db.createObjectStore('program', { keyPath: 'id' });
      }
      if (!db.objectStoreNames.contains('sessionLog')) {
        const store = db.createObjectStore('sessionLog', { keyPath: 'id', autoIncrement: true });
        store.createIndex('date', 'date');
      }
      if (!db.objectStoreNames.contains('weightLog')) {
        const store = db.createObjectStore('weightLog', { keyPath: 'id', autoIncrement: true });
        store.createIndex('date', 'date');
      }
      if (!db.objectStoreNames.contains('exerciseWeights')) {
        db.createObjectStore('exerciseWeights', { keyPath: 'exerciseId' });
      }
      // One row per logged set. id = `${date}|${exerciseId}|${setIndex}` so
      // editing a set overwrites it instead of duplicating it.
      if (!db.objectStoreNames.contains('setLog')) {
        const store = db.createObjectStore('setLog', { keyPath: 'id' });
        store.createIndex('exerciseId', 'exerciseId');
        store.createIndex('date', 'date');
      }
      // One row per day of the coach meal plan: chosen options, swaps, done.
      if (!db.objectStoreNames.contains('mealLog')) {
        db.createObjectStore('mealLog', { keyPath: 'date' });
      }
    };
    request.onsuccess = () => {
      const db = request.result;
      // A newer version opened elsewhere: let it upgrade, reconnect next time.
      db.onversionchange = () => {
        db.close();
        dbPromise = null;
      };
      db.onclose = () => {
        dbPromise = null;
      };
      resolve(db);
    };
    request.onerror = () => reject(request.error);
  });
}

export async function put(storeName, value) {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(storeName, 'readwrite');
    tx.objectStore(storeName).put(value);
    tx.oncomplete = () => resolve(value);
    tx.onerror = () => reject(tx.error);
  });
}

export async function get(storeName, key) {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(storeName, 'readonly');
    const req = tx.objectStore(storeName).get(key);
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

export async function getAll(storeName) {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(storeName, 'readonly');
    const req = tx.objectStore(storeName).getAll();
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

export async function getAllByDateRange(storeName, startIso, endIso) {
  const all = await getAll(storeName);
  return all.filter((row) => row.date >= startIso && row.date <= endIso);
}

export async function getAllByIndex(storeName, indexName, value) {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(storeName, 'readonly');
    const req = tx.objectStore(storeName).index(indexName).getAll(value);
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

// Writes rows to several stores in ONE transaction: either all rows are
// stored or, if any put fails, none are. `rowsByStore` = { storeName: [rows] }.
export async function putAllAtomic(rowsByStore) {
  const db = await openDb();
  const names = Object.keys(rowsByStore);
  if (names.length === 0) return;
  return new Promise((resolve, reject) => {
    const tx = db.transaction(names, 'readwrite');
    for (const name of names) {
      const store = tx.objectStore(name);
      for (const row of rowsByStore[name]) store.put(row);
    }
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error ?? new Error('Importació cancel·lada'));
  });
}

export async function del(storeName, key) {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(storeName, 'readwrite');
    tx.objectStore(storeName).delete(key);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}
