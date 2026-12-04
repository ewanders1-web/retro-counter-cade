/**
 * On-device library. Cartridge bytes and battery saves stay in IndexedDB.
 * This module never talks to a network.
 */
const DB_NAME = "counter-cade";
const DB_VERSION = 1;

function openDb() {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, DB_VERSION);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains("games")) db.createObjectStore("games", { keyPath: "id" });
      if (!db.objectStoreNames.contains("roms")) db.createObjectStore("roms", { keyPath: "id" });
      if (!db.objectStoreNames.contains("saves")) db.createObjectStore("saves", { keyPath: "id" });
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

function done(tx, resolve, reject) {
  tx.oncomplete = () => resolve();
  tx.onerror = () => reject(tx.error);
  tx.onabort = () => reject(tx.error || new Error("The browser aborted local storage."));
}

export function listGames() {
  return openDb().then(
    (db) =>
      new Promise((resolve, reject) => {
        const request = db.transaction("games", "readonly").objectStore("games").getAll();
        request.onsuccess = () => resolve(request.result || []);
        request.onerror = () => reject(request.error);
      }),
  );
}

export function getGame(id) {
  return openDb().then(
    (db) =>
      new Promise((resolve, reject) => {
        const tx = db.transaction(["games", "roms", "saves"], "readonly");
        const out = {};
        tx.objectStore("games").get(id).onsuccess = (event) => {
          out.meta = event.target.result;
        };
        tx.objectStore("roms").get(id).onsuccess = (event) => {
          out.rom = event.target.result;
        };
        tx.objectStore("saves").get(id).onsuccess = (event) => {
          out.sav = event.target.result;
        };
        tx.oncomplete = () => {
          if (!out.meta) {
            resolve(null);
            return;
          }
          resolve({
            ...out.meta,
            rom: out.rom ? out.rom.data : null,
            sav: out.sav ? out.sav.data : null,
          });
        };
        tx.onerror = () => reject(tx.error);
      }),
  );
}

export function putCartridge(meta, romBuffer) {
  return openDb().then(
    (db) =>
      new Promise((resolve, reject) => {
        const tx = db.transaction(["games", "roms"], "readwrite");
        tx.objectStore("games").put(meta);
        tx.objectStore("roms").put({ id: meta.id, data: romBuffer });
        done(tx, resolve, reject);
      }),
  );
}

export function touchPlayed(id, lastPlayed) {
  return openDb().then(
    (db) =>
      new Promise((resolve, reject) => {
        const tx = db.transaction("games", "readwrite");
        const store = tx.objectStore("games");
        const request = store.get(id);
        request.onsuccess = () => {
          const meta = request.result;
          if (!meta) return;
          meta.lastPlayed = lastPlayed;
          store.put(meta);
        };
        done(tx, resolve, reject);
      }),
  );
}

export function putSave(id, savBuffer, { force = false } = {}) {
  return openDb().then(
    (db) =>
      new Promise((resolve, reject) => {
        const tx = db.transaction(["games", "saves"], "readwrite");
        tx.objectStore("saves").put({ id, data: savBuffer });
        const request = tx.objectStore("games").get(id);
        request.onsuccess = () => {
          const meta = request.result;
          if (!meta) return;
          meta.forceSav = force;
          tx.objectStore("games").put(meta);
        };
        done(tx, resolve, reject);
      }),
  );
}

export function clearForceSav(id) {
  return openDb().then(
    (db) =>
      new Promise((resolve, reject) => {
        const tx = db.transaction("games", "readwrite");
        const store = tx.objectStore("games");
        const request = store.get(id);
        request.onsuccess = () => {
          const meta = request.result;
          if (!meta) return;
          meta.forceSav = false;
          store.put(meta);
        };
        done(tx, resolve, reject);
      }),
  );
}

export function removeGame(id) {
  return openDb().then(
    (db) =>
      new Promise((resolve, reject) => {
        const tx = db.transaction(["games", "roms", "saves"], "readwrite");
        tx.objectStore("games").delete(id);
        tx.objectStore("roms").delete(id);
        tx.objectStore("saves").delete(id);
        done(tx, resolve, reject);
      }),
  );
}
