// Local persistent JSON store with atomic writes (write temp file, then rename).
import fs from 'node:fs';
import path from 'node:path';

export function createStore(file, seed) {
  fs.mkdirSync(path.dirname(file), {recursive: true});
  let db;
  if (fs.existsSync(file)) {
    try { db = JSON.parse(fs.readFileSync(file, 'utf8')); }
    catch (e) {
      // Preserve a corrupt file for inspection instead of silently discarding it.
      fs.renameSync(file, file + '.corrupt-' + Date.now());
      db = null;
    }
  }
  if (!db) { db = seed(); write(); }
  function write() {
    const tmp = file + '.tmp';
    fs.writeFileSync(tmp, JSON.stringify(db, null, 1));
    fs.renameSync(tmp, file);
  }
  return {
    get db() { return db; },
    save: write,
    // Run a mutation and persist before returning, so callers never advance on unsaved state.
    tx(fn) {
      const snapshot = JSON.stringify(db);
      try { const r = fn(db); write(); return r; }
      catch (e) { db = JSON.parse(snapshot); throw e; } // a rejected change leaves nothing half-applied
    },
    reset() { db = seed(); write(); },
  };
}
