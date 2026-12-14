export interface LocalFontMeta {
  name: string;
  fileName: string;
  format: 'woff2' | 'woff' | 'ttf' | 'otf';
  sizeBytes: number;
  uploadedAt: string;
}

const DB_NAME = 'blepnet_local_fonts_db';
const STORE_NAME = 'fonts';
const FONT_KEY = 'active_font';
const META_STORAGE_KEY = 'blepnet_local_font_meta_v1';
const LOCAL_FONT_FAMILY = 'BlepNetLocalFont';
const MAX_FONT_BYTES = 2 * 1024 * 1024; // 2 MB

let activeFontFace: FontFace | null = null;

function openFontDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('IndexedDB недоступна у цьому браузері.'));
      return;
    }
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME);
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () =>
      reject(req.error ?? new Error('Не вдалося відкрити сховище шрифтів.'));
  });
}

function detectFontFormat(
  fileName: string,
  bytes: Uint8Array
): LocalFontMeta['format'] | null {
  const lower = fileName.toLowerCase();
  if (bytes.length < 12) return null;

  const sig4 = String.fromCharCode(bytes[0], bytes[1], bytes[2], bytes[3]);

  if (lower.endsWith('.woff2') || sig4 === 'wOF2') {
    return sig4 === 'wOF2' ? 'woff2' : null;
  }
  if (lower.endsWith('.woff') || sig4 === 'wOFF') {
    return sig4 === 'wOFF' ? 'woff' : null;
  }
  if (lower.endsWith('.otf') || sig4 === 'OTTO') {
    return sig4 === 'OTTO' ? 'otf' : null;
  }
  if (lower.endsWith('.ttf')) {
    const isTrueType =
      (bytes[0] === 0x00 &&
        bytes[1] === 0x01 &&
        bytes[2] === 0x00 &&
        bytes[3] === 0x00) ||
      sig4 === 'true' ||
      sig4 === 'typ1';
    return isTrueType ? 'ttf' : null;
  }
  return null;
}

export function loadLocalFontMeta(): LocalFontMeta | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = localStorage.getItem(META_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<LocalFontMeta>;
    if (
      typeof parsed.name === 'string' &&
      typeof parsed.fileName === 'string' &&
      (parsed.format === 'woff2' ||
        parsed.format === 'woff' ||
        parsed.format === 'ttf' ||
        parsed.format === 'otf')
    ) {
      return {
        name: parsed.name,
        fileName: parsed.fileName,
        format: parsed.format,
        sizeBytes: typeof parsed.sizeBytes === 'number' ? parsed.sizeBytes : 0,
        uploadedAt:
          typeof parsed.uploadedAt === 'string'
            ? parsed.uploadedAt
            : new Date().toISOString(),
      };
    }
  } catch {
    // ignore storage errors
  }
  return null;
}

function saveLocalFontMeta(meta: LocalFontMeta | null): void {
  if (typeof window === 'undefined') return;
  try {
    if (meta) {
      localStorage.setItem(META_STORAGE_KEY, JSON.stringify(meta));
    } else {
      localStorage.removeItem(META_STORAGE_KEY);
    }
  } catch {
    // ignore storage errors
  }
}

async function activateFontBuffer(buffer: ArrayBuffer): Promise<void> {
  if (typeof document === 'undefined' || typeof FontFace === 'undefined') {
    return;
  }
  if (activeFontFace) {
    document.fonts.delete(activeFontFace);
    activeFontFace = null;
  }
  const face = new FontFace(LOCAL_FONT_FAMILY, buffer, {
    display: 'swap',
  });
  const loaded = await face.load();
  document.fonts.add(loaded);
  activeFontFace = loaded;
}

export async function saveAndActivateLocalFont(
  file: File
): Promise<LocalFontMeta> {
  if (file.size === 0) {
    throw new Error('Файл шрифту порожній.');
  }
  if (file.size > MAX_FONT_BYTES) {
    throw new Error('Розмір файлу шрифту не може перевищувати 2 МБ.');
  }

  const buffer = await file.arrayBuffer();
  const bytes = new Uint8Array(buffer);
  const format = detectFontFormat(file.name, bytes);
  if (!format) {
    throw new Error(
      'Підтримуються лише коректні файли шрифтів .woff2, .woff, .ttf або .otf.'
    );
  }

  await activateFontBuffer(buffer);

  const displayName =
    file.name
      .replace(/\.(woff2?|ttf|otf)$/i, '')
      .replace(/[_-]+/g, ' ')
      .trim()
      .slice(0, 48) || 'Власний шрифт';

  const meta: LocalFontMeta = {
    name: displayName,
    fileName: file.name.slice(0, 80),
    format,
    sizeBytes: file.size,
    uploadedAt: new Date().toISOString(),
  };

  try {
    const db = await openFontDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).put({ buffer, meta }, FONT_KEY);
      tx.oncomplete = () => resolve();
      tx.onerror = () =>
        reject(tx.error ?? new Error('Не вдалося зберегти шрифт у браузері.'));
    });
    db.close();
  } catch (err) {
    throw err instanceof Error
      ? err
      : new Error('Не вдалося зберегти шрифт локально.');
  }

  saveLocalFontMeta(meta);
  return meta;
}

export async function restoreSavedLocalFont(): Promise<LocalFontMeta | null> {
  if (typeof window === 'undefined') return null;
  try {
    const db = await openFontDb();
    const record = await new Promise<{
      buffer?: ArrayBuffer;
      meta?: LocalFontMeta;
    } | null>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const req = tx.objectStore(STORE_NAME).get(FONT_KEY);
      req.onsuccess = () => resolve((req.result as { buffer?: ArrayBuffer; meta?: LocalFontMeta }) ?? null);
      req.onerror = () => reject(req.error);
    });
    db.close();

    if (record?.buffer && record?.meta) {
      await activateFontBuffer(record.buffer);
      saveLocalFontMeta(record.meta);
      return record.meta;
    }
  } catch {
    // fallback silently if IndexedDB unavailable
  }
  return loadLocalFontMeta();
}

export async function clearSavedLocalFont(): Promise<void> {
  if (typeof document !== 'undefined' && activeFontFace) {
    document.fonts.delete(activeFontFace);
    activeFontFace = null;
  }
  saveLocalFontMeta(null);
  try {
    const db = await openFontDb();
    await new Promise<void>((resolve) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).delete(FONT_KEY);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    });
    db.close();
  } catch {
    // ignore cleanup errors
  }
}

export function isLocalFontLoaded(): boolean {
  return activeFontFace !== null;
}
