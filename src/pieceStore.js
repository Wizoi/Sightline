/* Pieces: the recent list on the Open music screen, the PDFs behind it, and
 * each piece's own settings.
 *
 * Replaces the old Save settings / Load defaults / per-piece Presets buttons.
 * Everything a player tunes for a piece (turn timing, size, tempo, mode) is
 * saved on its own, a couple of seconds after it changes, under that piece's
 * content hash; opening the same PDF again, under any file name, brings it
 * all back. A piece with no saved settings starts from the global ones
 * (settings.js), which also follow the latest change, so a new piece starts
 * the way the last one was left.
 *
 * The PDF itself is kept in IndexedDB so a recent piece reopens with one tap
 * and no file picker (important on a phone or tablet, where finding the file
 * again is the slow part). Storage can be refused (private browsing, quota);
 * then the recent list still shows the piece, and tapping it asks for the
 * file again.
 */

const DB_NAME = 'sightline-pieces';
const DB_VERSION = 1;
const STORE = 'pdfs';
const RECENT_KEY = 'sightline.recent';
const PIECE_PREFIX = 'sightline.piece.';
export const MAX_RECENT = 8;

// The key a piece is stored under: its SHA-256 when the browser can hash
// (secure contexts), else its file name and size, which is good enough to
// recognise the same file reopened from the same place.
export function pieceKey(hash, name, size) {
  return hash || `file:${name}:${size}`;
}

function openDb() {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') { reject(new Error('no IndexedDB')); return; }
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => { req.result.createObjectStore(STORE); };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function withStore(mode, fn) {
  const db = await openDb();
  try {
    return await new Promise((resolve, reject) => {
      const tx = db.transaction(STORE, mode);
      const req = fn(tx.objectStore(STORE));
      tx.oncomplete = () => resolve(req ? req.result : undefined);
      tx.onerror = () => reject(tx.error);
      tx.onabort = () => reject(tx.error);
    });
  } finally {
    db.close();
  }
}

export async function savePdfBytes(key, bytes) {
  try { await withStore('readwrite', (s) => s.put(bytes, key)); return true; } catch { return false; }
}
export async function loadPdfBytes(key) {
  try { return (await withStore('readonly', (s) => s.get(key))) || null; } catch { return null; }
}
async function deletePdfBytes(key) {
  try { await withStore('readwrite', (s) => s.delete(key)); } catch { /* nothing stored */ }
}

/* ---------------------------------------------------------------------- *
 *  Recent list. Pure helpers are exported for tests.
 * ---------------------------------------------------------------------- */
export function upsertRecent(list, entry, max = MAX_RECENT) {
  const rest = (list || []).filter((e) => e && e.key !== entry.key);
  return [entry, ...rest].slice(0, max);
}

export function readRecent() {
  try {
    const v = JSON.parse(localStorage.getItem(RECENT_KEY) || '[]');
    return Array.isArray(v) ? v.filter((e) => e && typeof e.key === 'string') : [];
  } catch { return []; }
}
function writeRecent(list) {
  try { localStorage.setItem(RECENT_KEY, JSON.stringify(list)); } catch { /* storage blocked */ }
}

// Records a piece as just opened. Pieces that fall off the end of the list
// also lose their stored PDF, so storage doesn't grow without bound; their
// settings stay (they're tiny), so reopening the file later still restores
// how it was set up.
export async function rememberPiece({ key, name, pages, bytes }) {
  const before = readRecent();
  const after = upsertRecent(before, { key, name, pages, openedAt: Date.now() });
  writeRecent(after);
  const kept = new Set(after.map((e) => e.key));
  await Promise.all(before.filter((e) => !kept.has(e.key)).map((e) => deletePdfBytes(e.key)));
  if (bytes) return savePdfBytes(key, bytes);
  return true;
}

export async function forgetPiece(key) {
  writeRecent(readRecent().filter((e) => e.key !== key));
  await deletePdfBytes(key);
}

/* ---------------------------------------------------------------------- *
 *  Per-piece settings
 * ---------------------------------------------------------------------- */
export function loadPieceSettings(key) {
  if (!key) return null;
  try { return JSON.parse(localStorage.getItem(PIECE_PREFIX + key) || 'null'); } catch { return null; }
}
export function savePieceSettings(key, snapshot) {
  if (!key) return;
  try { localStorage.setItem(PIECE_PREFIX + key, JSON.stringify(snapshot)); } catch { /* storage blocked */ }
}
export function clearPieceSettings(key) {
  if (!key) return;
  try { localStorage.removeItem(PIECE_PREFIX + key); } catch { /* storage blocked */ }
}

// "3 days ago" style text for the recent list.
export function ago(ts, now = Date.now()) {
  const s = Math.max(0, Math.round((now - ts) / 1000));
  if (s < 60) return 'just now';
  const m = Math.round(s / 60);
  if (m < 60) return m === 1 ? '1 minute ago' : `${m} minutes ago`;
  const h = Math.round(m / 60);
  if (h < 24) return h === 1 ? '1 hour ago' : `${h} hours ago`;
  const d = Math.round(h / 24);
  if (d < 14) return d === 1 ? 'yesterday' : `${d} days ago`;
  return new Date(ts).toLocaleDateString();
}
