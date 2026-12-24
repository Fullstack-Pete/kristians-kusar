// Sparar loppen i enhetens egen databas (IndexedDB). Inget skickas någonstans.
//
// Vid en ny version av databasen: höj DB_VERSION och lägg till ett steg i upgrade().
// Ta aldrig bort eller ändra ett gammalt steg, för då kan sparade lopp gå förlorade.

export const DB_NAME = 'kristians-kusar';
export const DB_VERSION = 1;

function upgrade(db, from) {
  if (from < 1) {
    db.createObjectStore('races', { keyPath: 'id' });
    db.createObjectStore('meta');
  }
}

const wait = (req) => new Promise((ok, fail) => { req.onsuccess = () => ok(req.result); req.onerror = () => fail(req.error); });
const done = (tx) => new Promise((ok, fail) => { tx.oncomplete = () => ok(); tx.onerror = tx.onabort = () => fail(tx.error); });

export async function openStore(name = DB_NAME, version = DB_VERSION) {
  const req = indexedDB.open(name, version);
  req.onupgradeneeded = (e) => upgrade(req.result, e.oldVersion);
  const db = await wait(req);
  db.onversionchange = () => db.close();

  // Varje vanlig ändring stänger möjligheten att ångra den senaste inläsningen,
  // eftersom ångra annars skulle ta bort det som har ändrats efteråt.
  const change = async (fn) => {
    const tx = db.transaction(['races', 'meta'], 'readwrite');
    fn(tx.objectStore('races'), tx.objectStore('meta'));
    await done(tx);
  };
  const readAll = () => wait(db.transaction('races').objectStore('races').getAll());
  const readUndo = () => wait(db.transaction('meta').objectStore('meta').get('undo'));

  return {
    all: readAll,
    save: (race) => change((races, meta) => { races.put(race); meta.delete('undo'); }),
    remove: (id) => change((races, meta) => { races.delete(id); meta.delete('undo'); }),
    async importAll(list) {
      const before = await readAll();
      await change((races, meta) => { races.clear(); list.forEach((r) => races.put(r)); meta.put(before, 'undo'); });
    },
    canUndo: async () => Boolean(await readUndo()),
    async undoImport() {
      const before = await readUndo();
      if (!before) return false;
      await change((races, meta) => { races.clear(); before.forEach((r) => races.put(r)); meta.delete('undo'); });
      return true;
    },
    close: () => db.close(),
  };
}

// Ber webbläsaren att inte städa bort loppen när det blir ont om plats.
export async function askToKeep() {
  try { return Boolean(await navigator.storage?.persist?.()); } catch { return false; }
}
