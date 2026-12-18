/**
 * Borrador de la solicitud guardado EN EL NAVEGADOR DEL CLIENTE (no en el servidor),
 * para no perder lo rellenado si tiene que iniciar sesión, cierra la pestaña o
 * confirma su cuenta desde el correo. Se borra al enviar la solicitud o a los 7 días.
 *  - Datos del formulario → localStorage
 *  - Documentos (fotos/PDF) → IndexedDB (localStorage no admite archivos)
 */
const KEY = 'inmocenter.borrador';
const DB = 'inmocenter';
const STORE = 'borrador-archivos';
const MAX_AGE_MS = 7 * 24 * 3600 * 1000;

export type Draft<V, C> = { values: Partial<V>; caseData: C; step: number; savedAt: number };

export function saveDraft<V, C>(d: Omit<Draft<V, C>, 'savedAt'>) {
  try {
    localStorage.setItem(KEY, JSON.stringify({ ...d, savedAt: Date.now() }));
  } catch {
    /* navegador en modo privado o sin espacio: no se guarda */
  }
}

export function loadDraft<V, C>(): Draft<V, C> | null {
  try {
    const d = JSON.parse(localStorage.getItem(KEY) || 'null') as Draft<V, C> | null;
    if (!d) return null;
    if (Date.now() - d.savedAt > MAX_AGE_MS) { clearDraft(); return null; }
    return d;
  } catch {
    return null;
  }
}

export const hasDraft = () => !!loadDraft();

export function clearDraft() {
  try { localStorage.removeItem(KEY); } catch { /* nada */ }
  clearDraftFiles().catch(() => undefined);
}

// ─── Archivos en IndexedDB ──────────────────────────────────────────
function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB, 1);
    req.onupgradeneeded = () => req.result.createObjectStore(STORE);
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function tx<T>(mode: IDBTransactionMode, fn: (s: IDBObjectStore) => IDBRequest<T> | void): Promise<T | undefined> {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const t = db.transaction(STORE, mode);
    const r = fn(t.objectStore(STORE));
    t.oncomplete = () => { db.close(); resolve(r ? (r as IDBRequest<T>).result : undefined); };
    t.onerror = () => { db.close(); reject(t.error); };
  });
}

export async function saveDraftFiles(files: Record<string, File>) {
  await tx('readwrite', s => {
    s.clear();
    for (const [k, f] of Object.entries(files)) s.put(f, k);
  });
}

export async function loadDraftFiles(): Promise<Record<string, File>> {
  const out: Record<string, File> = {};
  const db = await openDb();
  await new Promise<void>((resolve, reject) => {
    const t = db.transaction(STORE, 'readonly');
    const req = t.objectStore(STORE).openCursor();
    req.onsuccess = () => {
      const c = req.result;
      if (c) { out[String(c.key)] = c.value as File; c.continue(); }
    };
    t.oncomplete = () => { db.close(); resolve(); };
    t.onerror = () => { db.close(); reject(t.error); };
  });
  return out;
}

export async function clearDraftFiles() {
  await tx('readwrite', s => { s.clear(); });
}
