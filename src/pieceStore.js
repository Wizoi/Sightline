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

// Check storage quota and estimate usage
async function estimateStorage() {
  if (!navigator.storage || !navigator.storage.estimate) {
    return { used: 0, total: 0, percentUsed: 0, quotaExceeded: false };
  }
  try {
    const estimate = await navigator.storage.estimate();
    const usedBytes = estimate.usage || 0;
    const totalBytes = estimate.quota || 1; // Default to 1 byte if not available
    const usedMB = (usedBytes / (1024 * 1024));
    const totalMB = (totalBytes / (1024 * 1024));
    const percentUsed = totalMB > 0 ? (usedMB / totalMB) * 100 : 0;
    return {
      used: usedMB,
      total: totalMB,
      percentUsed,
      quotaExceeded: percentUsed >= 100,
      thresholdExceeded: percentUsed >= (STORAGE_THRESHOLD_PCT * 100)
    };
  } catch (error) {
    console.warn('Storage estimate failed:', error);
    return { used: 0, total: 0, percentUsed: 0, quotaExceeded: false };
  }
}

// Get storage info from IndexedDB
async function getDbStorageSize(db) {
  try {
    const store = db.transaction(STORE).objectStore(STORE);
    const range = store.createRange();
    const countReq = store.count(range);
    return countReq.result;
  } catch (error) {
    console.warn('Failed to get DB storage size:', error);
    return 0;
  }
}

// Cleanup old pieces when storage threshold is exceeded
async function cleanupStorage() {
  const storageInfo = await estimateStorage();
  
  // If not over threshold, nothing to do
  if (!storageInfo.thresholdExceeded) {
    return { cleaned: 0, before: storageInfo.used, after: storageInfo.used };
  }
  
  console.log('Storage cleanup triggered:', storageInfo);
  
  // Open DB to clean up old pieces
  const db = await openDb();
  try {
    const store = db.transaction(STORE, 'readwrite').objectStore(STORE);
    let deletedCount = 0;
    
    // Delete all pieces (keeps recent list intact, just removes stored PDFs)
    const deleteReq = store.clear();
    await deleteReq;
    
    deletedCount = store.count().then(count => count);
    
    return {
      cleaned: deletedCount,
      before: storageInfo.used,
      after: 0
    };
  } catch (error) {
    console.error('Storage cleanup failed:', error);
    return { cleaned: 0, before: storageInfo.used, after: storageInfo.used, error: error.message };
  } finally {
    db.close();
  }
}

// Check if storage needs cleanup
function needsCleanup() {
  if (!navigator.storage || !navigator.storage.estimate) {
    return false;
  }
  return navigator.storage.estimate().then(estimate => {
    const usedMB = (estimate.usage || 0) / (1024 * 1024);
    return usedMB >= (50 * 0.85); // 50MB * 85% threshold
  }).catch(() => false);
}

// The key a piece is stored under: its SHA-256 when the browser can hash
// (secure contexts), else its file name and size, which is good enough to
// recognise the same file reopened from the same place.
function pieceKey(hash, name, size) {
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

async function savePdfBytes(key, bytes) {
  try { await withStore('readwrite', (s) => s.put(bytes, key)); return true; } catch { return false; }
}
async function loadPdfBytes(key) {
  try { return (await withStore('readonly', (s) => s.get(key))) || null; } catch { return null; }
}
async function deletePdfBytes(key) {
  try { await withStore('readwrite', (s) => s.delete(key)); } catch { /* nothing stored */ }
}

/* ---------------------------------------------------------------------- *
 *  Recent list. Pure helpers are exported for tests.
 * ---------------------------------------------------------------------- */
function upsertRecent(list, entry, max = MAX_RECENT) {
  const rest = (list || []).filter((e) => e && e.key !== entry.key);
  return [entry, ...rest].slice(0, max);
  // Note: exported via the export block at the end of the file
}

function readRecent() {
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
async function rememberPiece({ key, name, pages, bytes }) {
  const before = readRecent();
  const after = upsertRecent(before, { key, name, pages, openedAt: Date.now() });
  writeRecent(after);
  const kept = new Set(after.map((e) => e.key));
  await Promise.all(before.filter((e) => !kept.has(e.key)).map((e) => deletePdfBytes(e.key)));
  
  // Check storage before saving new piece
  await cleanupIfNeeded();
  
  if (bytes) return savePdfBytes(key, bytes);
  return true;
}

// Cleanup if needed before saving
async function cleanupIfNeeded() {
  const needsCleanup = await needsCleanup();
  if (needsCleanup) {
    await cleanupStorage();
  }
}

async function forgetPiece(key) {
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

// Export all functions
export {
  pieceKey,
  openDb,
  withStore,
  savePdfBytes,
  loadPdfBytes,
  deletePdfBytes,
  upsertRecent,
  readRecent,
  writeRecent,
  rememberPiece,
  forgetPiece,
  estimateStorage,
  cleanupStorage,
  needsCleanup
};
