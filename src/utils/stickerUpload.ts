import JSZip from 'jszip';

export type StickerMimeType = 'image/png' | 'image/webp' | 'image/gif';

export interface ParsedStickerFile {
  id: string;
  fileName: string;
  mimeType: StickerMimeType;
  ext: 'png' | 'webp' | 'gif';
  blob: Blob;
  previewUrl: string;
  isAnimated: boolean;
  sizeBytes: number;
}

export interface StickerBatchExtractionResult {
  items: ParsedStickerFile[];
  skippedCount: number;
}

export const MAX_STICKER_BYTES = 5 * 1024 * 1024;
export const MAX_ZIP_ARCHIVE_BYTES = 25 * 1024 * 1024;
export const MAX_ZIP_STICKER_COUNT = 60;
export const MAX_ZIP_UNCOMPRESSED_BYTES = 50 * 1024 * 1024;

function readAscii(bytes: Uint8Array, start: number, len: number): string {
  if (start + len > bytes.length) return '';
  let out = '';
  for (let i = 0; i < len; i++) {
    out += String.fromCharCode(bytes[start + i]);
  }
  return out;
}

function isAnimatedWebpBytes(bytes: Uint8Array): boolean {
  if (bytes.length < 16) return false;
  let offset = 12;
  while (offset + 8 <= bytes.length) {
    const chunkId = readAscii(bytes, offset, 4);
    const chunkSize =
      (bytes[offset + 4] ?? 0) |
      ((bytes[offset + 5] ?? 0) << 8) |
      ((bytes[offset + 6] ?? 0) << 16) |
      ((bytes[offset + 7] ?? 0) << 24);
    if (chunkId === 'ANIM' || chunkId === 'ANMF') {
      return true;
    }
    if (chunkId === 'VP8X' && offset + 9 <= bytes.length) {
      // Біт 1 (0x02) у прапорцях VP8X означає анімацію
      if ((bytes[offset + 8] & 0x02) !== 0) {
        return true;
      }
    }
    const padded = chunkSize + (chunkSize % 2);
    if (padded <= 0 || offset + 8 + padded > bytes.length) break;
    offset += 8 + padded;
  }
  return false;
}

export function detectStickerFormatFromBytes(bytes: Uint8Array): {
  mimeType: StickerMimeType;
  ext: 'png' | 'webp' | 'gif';
  isAnimated: boolean;
} | null {
  if (bytes.length < 12) return null;

  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (
    bytes[0] === 0x89 &&
    bytes[1] === 0x50 &&
    bytes[2] === 0x4e &&
    bytes[3] === 0x47 &&
    bytes[4] === 0x0d &&
    bytes[5] === 0x0a &&
    bytes[6] === 0x1a &&
    bytes[7] === 0x0a
  ) {
    return { mimeType: 'image/png', ext: 'png', isAnimated: false };
  }

  // GIF: GIF87a / GIF89a
  const gifSig = readAscii(bytes, 0, 6);
  if (gifSig === 'GIF87a' || gifSig === 'GIF89a') {
    return { mimeType: 'image/gif', ext: 'gif', isAnimated: true };
  }

  // WebP: RIFF....WEBP
  if (
    readAscii(bytes, 0, 4) === 'RIFF' &&
    readAscii(bytes, 8, 4) === 'WEBP'
  ) {
    return {
      mimeType: 'image/webp',
      ext: 'webp',
      isAnimated: isAnimatedWebpBytes(bytes),
    };
  }

  return null;
}

function sanitizeBaseName(rawName: string): string {
  const leaf = rawName.split(/[/\\]/).pop() || 'sticker';
  const cleaned = leaf.replace(/[^a-zA-Z0-9а-яА-ЯіІїЇєЄґҐ._-]/g, '_');
  return cleaned.slice(0, 80) || 'sticker';
}

export function createParsedStickerId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `stk_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;
}

export async function parseSingleStickerFile(
  file: File
): Promise<ParsedStickerFile> {
  if (file.size <= 0) {
    throw new Error(`Файл «${file.name}» порожній.`);
  }
  if (file.size > MAX_STICKER_BYTES) {
    throw new Error(
      `Файл «${file.name}» завеликий (максимум 5 МБ на один стікер).`
    );
  }

  const buffer = await file.arrayBuffer();
  const bytes = new Uint8Array(buffer);
  const detected = detectStickerFormatFromBytes(bytes);

  if (!detected) {
    throw new Error(
      `Файл «${file.name}» має непідтримуваний формат. Дозволено лише .png, .webp або .gif.`
    );
  }

  const blob = new Blob([bytes], { type: detected.mimeType });
  return {
    id: createParsedStickerId(),
    fileName: sanitizeBaseName(file.name),
    mimeType: detected.mimeType,
    ext: detected.ext,
    blob,
    previewUrl: URL.createObjectURL(blob),
    isAnimated: detected.isAnimated,
    sizeBytes: blob.size,
  };
}

export async function extractStickersFromFiles(
  fileList: File[]
): Promise<StickerBatchExtractionResult> {
  const items: ParsedStickerFile[] = [];
  let skippedCount = 0;

  for (const file of fileList) {
    const lowerName = file.name.toLowerCase();
    const isZip =
      lowerName.endsWith('.zip') ||
      file.type === 'application/zip' ||
      file.type === 'application/x-zip-compressed';

    if (!isZip) {
      const parsed = await parseSingleStickerFile(file);
      items.push(parsed);
      continue;
    }

    if (file.size > MAX_ZIP_ARCHIVE_BYTES) {
      throw new Error(
        `Архів «${file.name}» перевищує ліміт у 25 МБ.`
      );
    }

    const archive = await JSZip.loadAsync(file);
    const candidateEntries = Object.values(archive.files)
      .filter((entry) => {
        if (entry.dir) return false;
        const normalized = entry.name.replace(/\\/g, '/');
        if (
          normalized.startsWith('__MACOSX/') ||
          normalized.includes('/__MACOSX/')
        ) {
          return false;
        }
        const leaf = normalized.split('/').pop() || '';
        if (!leaf || leaf.startsWith('.')) return false;
        return /\.(png|webp|gif)$/i.test(leaf);
      })
      .sort((a, b) =>
        a.name.localeCompare(b.name, undefined, { numeric: true })
      );

    if (candidateEntries.length === 0) {
      throw new Error(
        `У .zip-архіві «${file.name}» не знайдено файлів .png, .webp або .gif.`
      );
    }

    if (candidateEntries.length > MAX_ZIP_STICKER_COUNT) {
      throw new Error(
        `У .zip-архіві «${file.name}» занадто багато файлів (максимум ${MAX_ZIP_STICKER_COUNT} стікерів за один імпорт).`
      );
    }

    let totalUncompressed = 0;
    for (const entry of candidateEntries) {
      const arrayBuf = await entry.async('arraybuffer');
      const bytes = new Uint8Array(arrayBuf);
      totalUncompressed += bytes.byteLength;
      if (totalUncompressed > MAX_ZIP_UNCOMPRESSED_BYTES) {
        throw new Error(
          `Розпакований вміст архіву «${file.name}» перевищує безпечний ліміт у 50 МБ.`
        );
      }

      if (bytes.byteLength === 0 || bytes.byteLength > MAX_STICKER_BYTES) {
        skippedCount += 1;
        continue;
      }

      const detected = detectStickerFormatFromBytes(bytes);
      if (!detected) {
        skippedCount += 1;
        continue;
      }

      const blob = new Blob([arrayBuf], { type: detected.mimeType });
      items.push({
        id: createParsedStickerId(),
        fileName: sanitizeBaseName(entry.name),
        mimeType: detected.mimeType,
        ext: detected.ext,
        blob,
        previewUrl: URL.createObjectURL(blob),
        isAnimated: detected.isAnimated,
        sizeBytes: blob.size,
      });
    }
  }

  return { items, skippedCount };
}

export function revokeParsedStickerPreviews(items: ParsedStickerFile[]): void {
  for (const item of items) {
    try {
      URL.revokeObjectURL(item.previewUrl);
    } catch {
      // ignore object URL revocation errors
    }
  }
}
