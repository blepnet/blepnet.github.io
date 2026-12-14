import type { StickerItem, StickerPack } from '../types';
import type { ParsedStickerFile } from '../utils/stickerUpload';
import { parseSingleStickerFile } from '../utils/stickerUpload';
import { getSupabaseClient, isSupabaseConfigured } from './supabaseClient';

const STICKER_BUCKET = 'stickers';
const SLUG_REGEX = /^[a-z0-9_-]{2,60}$/;
let stickerSchemaMissing = false;

interface StickerPackRow {
  id: string;
  name: string;
  slug: string | null;
  cover_url: string | null;
  cover_storage_path: string | null;
  is_builtin: boolean;
  is_published: boolean;
  created_by: string | null;
  created_at: string;
  updated_at?: string;
}

interface StickerRow {
  id: string;
  pack_id: string;
  image_url: string;
  storage_path: string;
  is_animated: boolean;
  sort_order: number;
  created_at: string;
}

const PACK_SELECT =
  'id, name, slug, cover_url, cover_storage_path, is_builtin, is_published, created_by, created_at, updated_at';

const UK_TRANSLIT: Record<string, string> = {
  а: 'a',
  б: 'b',
  в: 'v',
  г: 'h',
  ґ: 'g',
  д: 'd',
  е: 'e',
  є: 'ye',
  ж: 'zh',
  з: 'z',
  и: 'y',
  і: 'i',
  ї: 'yi',
  й: 'y',
  к: 'k',
  л: 'l',
  м: 'm',
  н: 'n',
  о: 'o',
  п: 'p',
  р: 'r',
  с: 's',
  т: 't',
  у: 'u',
  ф: 'f',
  х: 'kh',
  ц: 'ts',
  ч: 'ch',
  ш: 'sh',
  щ: 'shch',
  ь: '',
  ю: 'yu',
  я: 'ya',
  ы: 'y',
  э: 'e',
  ё: 'yo',
  ъ: '',
};

export function normalizeStickerSlug(raw: string): string {
  return raw
    .trim()
    .toLowerCase()
    .replace(/\s+/g, '_')
    .replace(/[^a-z0-9_-]/g, '')
    .replace(/[_-]{2,}/g, '_')
    .replace(/^[_-]+|[_-]+$/g, '')
    .slice(0, 60);
}

export function slugifyStickerPackName(name: string): string {
  const lower = name.trim().toLowerCase();
  let transliterated = '';
  for (const ch of lower) {
    if (ch in UK_TRANSLIT) {
      transliterated += UK_TRANSLIT[ch];
    } else if (/[a-z0-9_-]/.test(ch)) {
      transliterated += ch;
    } else if (/\s/.test(ch)) {
      transliterated += '_';
    }
  }
  const clean = normalizeStickerSlug(transliterated);
  return clean.length >= 2 ? clean : '';
}

export function isValidStickerSlug(slug: string): boolean {
  return SLUG_REGEX.test(slug.trim().toLowerCase());
}

function isMissingStickersSchema(message: string): boolean {
  const lower = message.toLowerCase();
  return (
    (lower.includes('sticker_packs') ||
      lower.includes('stickers') ||
      lower.includes('user_sticker_packs') ||
      lower.includes('is_builtin') ||
      lower.includes('is_published') ||
      lower.includes('slug') ||
      lower.includes('bucket')) &&
    (lower.includes('does not exist') ||
      lower.includes('schema cache') ||
      lower.includes('not found') ||
      lower.includes('42p01') ||
      lower.includes('42703') ||
      lower.includes('pgrst204') ||
      lower.includes('pgrst205'))
  );
}

function mapPackMutationError(rawMsg: string, fallback: string): Error {
  const lower = rawMsg.toLowerCase();
  if (
    lower.includes('idx_sticker_packs_slug_unique') ||
    lower.includes('duplicate key') ||
    lower.includes('23505')
  ) {
    return new Error(
      'Це посилання (/addstickers/...) вже зайняте іншим паком. Оберіть інше.'
    );
  }
  if (lower.includes('sticker_packs_slug_format')) {
    return new Error(
      'Посилання може містити лише латинські літери, цифри, «_» або «-» (від 2 до 60 символів).'
    );
  }
  if (isMissingStickersSchema(rawMsg)) {
    stickerSchemaMissing = true;
    return new Error(
      'Схема таблиці стікерів у Supabase потребує оновлення. Виконайте актуальний SQL-скрипт у SQL Editor.'
    );
  }
  return new Error(`${fallback}: ${rawMsg}`);
}

function mapCommunityPacks(
  packRows: StickerPackRow[],
  stickerRows: StickerRow[],
  addedPackIds: Set<string>
): StickerPack[] {
  const stickersByPack = new Map<string, StickerItem[]>();
  for (const row of stickerRows) {
    const list = stickersByPack.get(row.pack_id) ?? [];
    list.push({
      id: row.id,
      pack_id: row.pack_id,
      image_url: row.image_url,
      storage_path: row.storage_path,
      is_animated: Boolean(row.is_animated),
      sort_order: Number(row.sort_order ?? 0),
      created_at: row.created_at,
    });
    stickersByPack.set(row.pack_id, list);
  }

  return packRows.map((p) => {
    const packStickers = stickersByPack.get(p.id) ?? [];
    return {
      id: p.id,
      name: p.name,
      slug: p.slug ?? null,
      cover_url: p.cover_url || packStickers[0]?.image_url || null,
      cover_storage_path: p.cover_storage_path,
      created_by: p.created_by,
      is_builtin: Boolean(p.is_builtin),
      is_published: Boolean(p.is_published),
      is_added: Boolean(p.is_builtin) || addedPackIds.has(p.id),
      created_at: p.created_at,
      updated_at: p.updated_at,
      stickers: packStickers,
    };
  });
}

async function uploadBlobToStickerBucket(
  storagePath: string,
  blob: Blob,
  mimeType: string
): Promise<string> {
  const supabase = getSupabaseClient();
  const { error } = await supabase.storage
    .from(STICKER_BUCKET)
    .upload(storagePath, blob, {
      contentType: mimeType,
      cacheControl: '31536000',
      upsert: false,
    });

  if (error) {
    if (isMissingStickersSchema(error.message)) {
      stickerSchemaMissing = true;
      throw new Error(
        'У Supabase ще не створено бакет «stickers». Виконайте оновлений supabase/schema.sql у SQL Editor.'
      );
    }
    throw new Error(`Помилка завантаження стікера: ${error.message}`);
  }

  const { data } = supabase.storage
    .from(STICKER_BUCKET)
    .getPublicUrl(storagePath);
  return data.publicUrl;
}

export const stickerService = {
  isSchemaUnavailable(): boolean {
    return stickerSchemaMissing;
  },

  async listCatalogPacks(userId: string | null): Promise<{
    packs: StickerPack[];
    schemaMissing: boolean;
  }> {
    if (!isSupabaseConfigured) {
      return { packs: [], schemaMissing: false };
    }

    const supabase = getSupabaseClient();
    const [packsRes, stickersRes, userPacksRes] = await Promise.all([
      supabase
        .from('sticker_packs')
        .select(PACK_SELECT)
        .order('created_at', { ascending: false }),
      supabase
        .from('stickers')
        .select(
          'id, pack_id, image_url, storage_path, is_animated, sort_order, created_at'
        )
        .order('sort_order', { ascending: true })
        .order('created_at', { ascending: true }),
      userId
        ? supabase
            .from('user_sticker_packs')
            .select('pack_id')
            .eq('user_id', userId)
        : Promise.resolve({ data: [], error: null }),
    ]);

    const firstErr = packsRes.error || stickersRes.error || userPacksRes.error;
    if (firstErr) {
      if (isMissingStickersSchema(firstErr.message)) {
        stickerSchemaMissing = true;
        return { packs: [], schemaMissing: true };
      }
      throw new Error(`Не вдалося завантажити стікерпаки: ${firstErr.message}`);
    }

    stickerSchemaMissing = false;
    const addedSet = new Set<string>(
      ((userPacksRes.data ?? []) as { pack_id: string }[]).map((r) => r.pack_id)
    );

    const packs = mapCommunityPacks(
      (packsRes.data ?? []) as StickerPackRow[],
      (stickersRes.data ?? []) as StickerRow[],
      addedSet
    );

    return { packs, schemaMissing: false };
  },

  async getPackBySlug(
    slug: string,
    userId: string | null
  ): Promise<{
    pack: StickerPack | null;
    schemaMissing: boolean;
  }> {
    if (!isSupabaseConfigured) {
      return { pack: null, schemaMissing: false };
    }
    const cleanSlug = slug.trim().toLowerCase();
    if (!cleanSlug) return { pack: null, schemaMissing: false };

    const supabase = getSupabaseClient();
    const { data: packRow, error: packErr } = await supabase
      .from('sticker_packs')
      .select(PACK_SELECT)
      .eq('slug', cleanSlug)
      .maybeSingle();

    if (packErr) {
      if (isMissingStickersSchema(packErr.message)) {
        stickerSchemaMissing = true;
        return { pack: null, schemaMissing: true };
      }
      throw new Error(`Не вдалося знайти стікерпак: ${packErr.message}`);
    }

    if (!packRow) {
      return { pack: null, schemaMissing: false };
    }

    const packId = packRow.id as string;
    const [stickersRes, addedRes] = await Promise.all([
      supabase
        .from('stickers')
        .select(
          'id, pack_id, image_url, storage_path, is_animated, sort_order, created_at'
        )
        .eq('pack_id', packId)
        .order('sort_order', { ascending: true })
        .order('created_at', { ascending: true }),
      userId
        ? supabase
            .from('user_sticker_packs')
            .select('pack_id')
            .eq('user_id', userId)
            .eq('pack_id', packId)
            .maybeSingle()
        : Promise.resolve({ data: null, error: null }),
    ]);

    if (stickersRes.error) {
      throw new Error(
        `Не вдалося завантажити стікери пака: ${stickersRes.error.message}`
      );
    }

    const addedSet = new Set<string>(addedRes.data ? [packId] : []);
    const [mapped] = mapCommunityPacks(
      [packRow as StickerPackRow],
      (stickersRes.data ?? []) as StickerRow[],
      addedSet
    );

    return { pack: mapped ?? null, schemaMissing: false };
  },

  async getPickerPacks(userId: string | null): Promise<{
    packs: StickerPack[];
    schemaMissing: boolean;
  }> {
    if (!isSupabaseConfigured) {
      return { packs: [], schemaMissing: false };
    }

    const supabase = getSupabaseClient();
    const [builtinRes, userAddedRes] = await Promise.all([
      supabase
        .from('sticker_packs')
        .select(PACK_SELECT)
        .eq('is_published', true)
        .eq('is_builtin', true)
        .order('created_at', { ascending: true }),
      userId
        ? supabase
            .from('user_sticker_packs')
            .select('pack_id, added_at')
            .eq('user_id', userId)
            .order('added_at', { ascending: false })
        : Promise.resolve({ data: [], error: null }),
    ]);

    const firstErr = builtinRes.error || userAddedRes.error;
    if (firstErr) {
      if (isMissingStickersSchema(firstErr.message)) {
        stickerSchemaMissing = true;
        return { packs: [], schemaMissing: true };
      }
      return { packs: [], schemaMissing: false };
    }

    stickerSchemaMissing = false;
    const builtinRows = (builtinRes.data ?? []) as StickerPackRow[];
    const builtinIds = new Set(builtinRows.map((p) => p.id));

    const addedIds = ((userAddedRes.data ?? []) as { pack_id: string }[])
      .map((r) => r.pack_id)
      .filter((id) => !builtinIds.has(id));

    let addedRows: StickerPackRow[] = [];
    if (addedIds.length > 0) {
      const { data: extraPacks, error: extraErr } = await supabase
        .from('sticker_packs')
        .select(PACK_SELECT)
        .in('id', addedIds)
        .eq('is_published', true);

      if (!extraErr && extraPacks) {
        addedRows = extraPacks as StickerPackRow[];
      }
    }

    const allRows = [...builtinRows, ...addedRows];
    if (allRows.length === 0) {
      return { packs: [], schemaMissing: false };
    }

    const allPackIds = allRows.map((p) => p.id);
    const { data: stickersData, error: stickersErr } = await supabase
      .from('stickers')
      .select(
        'id, pack_id, image_url, storage_path, is_animated, sort_order, created_at'
      )
      .in('pack_id', allPackIds)
      .order('sort_order', { ascending: true })
      .order('created_at', { ascending: true });

    if (stickersErr) {
      return { packs: [], schemaMissing: false };
    }

    const addedSet = new Set(addedIds);
    const mapped = mapCommunityPacks(
      allRows,
      (stickersData ?? []) as StickerRow[],
      addedSet
    ).filter((p) => p.stickers.length > 0);

    const addedOrder = new Map(addedIds.map((id, idx) => [id, idx]));
    const builtins = mapped.filter((p) => p.is_builtin);
    const customAdded = mapped
      .filter((p) => !p.is_builtin)
      .sort(
        (a, b) => (addedOrder.get(a.id) ?? 0) - (addedOrder.get(b.id) ?? 0)
      );

    return {
      packs: [...builtins, ...customAdded],
      schemaMissing: false,
    };
  },

  async addPackToCollection(userId: string, packId: string): Promise<void> {
    if (!isSupabaseConfigured) throw new Error('Supabase не налаштовано.');
    const supabase = getSupabaseClient();
    const { error } = await supabase.from('user_sticker_packs').upsert(
      { user_id: userId, pack_id: packId },
      { onConflict: 'user_id,pack_id', ignoreDuplicates: true }
    );
    if (error) {
      throw new Error(`Не вдалося додати пак: ${error.message}`);
    }
  },

  async removePackFromCollection(userId: string, packId: string): Promise<void> {
    if (!isSupabaseConfigured) throw new Error('Supabase не налаштовано.');
    const supabase = getSupabaseClient();
    const { error } = await supabase
      .from('user_sticker_packs')
      .delete()
      .eq('user_id', userId)
      .eq('pack_id', packId);
    if (error) {
      throw new Error(`Не вдалося прибрати пак: ${error.message}`);
    }
  },

  async createPack(params: {
    userId: string;
    name: string;
    slug?: string | null;
    isBuiltin?: boolean;
    isPublished?: boolean;
    coverFile: File | null;
    stickerFiles: ParsedStickerFile[];
  }): Promise<StickerPack> {
    if (!isSupabaseConfigured) throw new Error('Supabase не налаштовано.');
    const cleanName = params.name.trim().slice(0, 60);
    if (!cleanName) {
      throw new Error('Вкажіть назву стікерпака.');
    }
    if (params.stickerFiles.length === 0) {
      throw new Error('Додайте хоча б один стікер у пак.');
    }

    const cleanSlug = params.slug ? normalizeStickerSlug(params.slug) : '';
    if (cleanSlug && !isValidStickerSlug(cleanSlug)) {
      throw new Error(
        'Посилання може містити лише латинські літери, цифри, «_» або «-» (від 2 до 60 символів).'
      );
    }
    if (params.isPublished && !cleanSlug) {
      throw new Error('Вкажіть коротке посилання (/addstickers/...) для публікації.');
    }

    const parsedCover = params.coverFile
      ? await parseSingleStickerFile(params.coverFile)
      : null;

    const supabase = getSupabaseClient();
    const isBuiltin = Boolean(params.isBuiltin);
    const isPublished = Boolean(params.isPublished);

    const { data: createdPack, error: packErr } = await supabase
      .from('sticker_packs')
      .insert({
        name: cleanName,
        slug: cleanSlug || null,
        is_builtin: isBuiltin,
        is_published: isPublished,
        created_by: params.userId,
      })
      .select(PACK_SELECT)
      .single();

    if (packErr || !createdPack) {
      if (parsedCover) URL.revokeObjectURL(parsedCover.previewUrl);
      throw mapPackMutationError(
        packErr?.message || 'помилка доступу',
        'Не вдалося створити стікерпак'
      );
    }

    const packId = createdPack.id as string;
    const uploadedPaths: string[] = [];

    try {
      let coverUrl: string | null = null;
      let coverPath: string | null = null;

      if (parsedCover) {
        coverPath = `${packId}/cover_${Date.now()}_${parsedCover.id}.${parsedCover.ext}`;
        coverUrl = await uploadBlobToStickerBucket(
          coverPath,
          parsedCover.blob,
          parsedCover.mimeType
        );
        uploadedPaths.push(coverPath);
      }

      const stickerInsertRows: Array<{
        id: string;
        pack_id: string;
        image_url: string;
        storage_path: string;
        is_animated: boolean;
        sort_order: number;
      }> = [];

      for (let i = 0; i < params.stickerFiles.length; i++) {
        const item = params.stickerFiles[i];
        const stickerId = crypto.randomUUID();
        const storagePath = `${packId}/${stickerId}.${item.ext}`;
        const imageUrl = await uploadBlobToStickerBucket(
          storagePath,
          item.blob,
          item.mimeType
        );
        uploadedPaths.push(storagePath);
        stickerInsertRows.push({
          id: stickerId,
          pack_id: packId,
          image_url: imageUrl,
          storage_path: storagePath,
          is_animated: item.isAnimated,
          sort_order: i,
        });
      }

      const { data: insertedStickers, error: stkErr } = await supabase
        .from('stickers')
        .insert(stickerInsertRows)
        .select(
          'id, pack_id, image_url, storage_path, is_animated, sort_order, created_at'
        );

      if (stkErr) {
        throw new Error(`Не вдалося зберегти стікери: ${stkErr.message}`);
      }

      const finalCoverUrl =
        coverUrl ?? stickerInsertRows[0]?.image_url ?? null;

      await supabase
        .from('sticker_packs')
        .update({
          cover_url: finalCoverUrl,
          cover_storage_path: coverPath,
        })
        .eq('id', packId);

      return {
        id: packId,
        name: cleanName,
        slug: cleanSlug || null,
        cover_url: finalCoverUrl,
        cover_storage_path: coverPath,
        created_by: params.userId,
        is_builtin: isBuiltin,
        is_published: isPublished,
        is_added: isBuiltin,
        created_at: createdPack.created_at as string,
        updated_at: createdPack.updated_at as string | undefined,
        stickers: ((insertedStickers ?? []) as StickerRow[]).map((s) => ({
          id: s.id,
          pack_id: s.pack_id,
          image_url: s.image_url,
          storage_path: s.storage_path,
          is_animated: Boolean(s.is_animated),
          sort_order: Number(s.sort_order ?? 0),
          created_at: s.created_at,
        })),
      };
    } catch (err) {
      if (uploadedPaths.length > 0) {
        await supabase.storage
          .from(STICKER_BUCKET)
          .remove(uploadedPaths)
          .catch(() => {});
      }
      await supabase.from('sticker_packs').delete().eq('id', packId);
      throw err;
    } finally {
      if (parsedCover) {
        URL.revokeObjectURL(parsedCover.previewUrl);
      }
    }
  },

  async updatePack(params: {
    pack: StickerPack;
    name: string;
    slug?: string | null;
    isBuiltin?: boolean;
    isPublished?: boolean;
    coverFile?: File | null;
    removeCover?: boolean;
  }): Promise<void> {
    if (!isSupabaseConfigured) throw new Error('Supabase не налаштовано.');
    const cleanName = params.name.trim().slice(0, 60);
    if (!cleanName) {
      throw new Error('Вкажіть назву стікерпака.');
    }

    const nextPublished =
      typeof params.isPublished === 'boolean'
        ? params.isPublished
        : params.pack.is_published;
    const nextBuiltin =
      typeof params.isBuiltin === 'boolean'
        ? params.isBuiltin
        : params.pack.is_builtin;

    const rawSlug =
      params.slug !== undefined ? params.slug ?? '' : params.pack.slug ?? '';
    const cleanSlug = rawSlug ? normalizeStickerSlug(rawSlug) : '';
    if (cleanSlug && !isValidStickerSlug(cleanSlug)) {
      throw new Error(
        'Посилання може містити лише латинські літери, цифри, «_» або «-» (від 2 до 60 символів).'
      );
    }
    if (nextPublished && !cleanSlug) {
      throw new Error(
        'Вкажіть коротке посилання (/addstickers/...), щоб опублікувати пак.'
      );
    }

    const supabase = getSupabaseClient();
    let nextCoverUrl = params.pack.cover_url;
    let nextCoverPath = params.pack.cover_storage_path ?? null;
    const oldCoverPath = params.pack.cover_storage_path ?? null;

    if (params.coverFile) {
      const parsedCover = await parseSingleStickerFile(params.coverFile);
      try {
        const newPath = `${params.pack.id}/cover_${Date.now()}_${parsedCover.id}.${parsedCover.ext}`;
        const newUrl = await uploadBlobToStickerBucket(
          newPath,
          parsedCover.blob,
          parsedCover.mimeType
        );
        nextCoverUrl = newUrl;
        nextCoverPath = newPath;
      } finally {
        URL.revokeObjectURL(parsedCover.previewUrl);
      }
    } else if (params.removeCover) {
      nextCoverUrl = params.pack.stickers[0]?.image_url ?? null;
      nextCoverPath = null;
    }

    const { error } = await supabase
      .from('sticker_packs')
      .update({
        name: cleanName,
        slug: cleanSlug || null,
        is_builtin: nextBuiltin,
        is_published: nextPublished,
        cover_url: nextCoverUrl,
        cover_storage_path: nextCoverPath,
        updated_at: new Date().toISOString(),
      })
      .eq('id', params.pack.id);

    if (error) {
      throw mapPackMutationError(error.message, 'Не вдалося оновити стікерпак');
    }

    if ((params.coverFile || params.removeCover) && oldCoverPath) {
      await supabase.storage
        .from(STICKER_BUCKET)
        .remove([oldCoverPath])
        .catch(() => {});
    }
  },

  async addStickersToPack(params: {
    packId: string;
    startSortOrder: number;
    stickerFiles: ParsedStickerFile[];
  }): Promise<StickerItem[]> {
    if (!isSupabaseConfigured) throw new Error('Supabase не налаштовано.');
    if (params.stickerFiles.length === 0) return [];

    const supabase = getSupabaseClient();
    const uploadedPaths: string[] = [];

    try {
      const rowsToInsert: Array<{
        id: string;
        pack_id: string;
        image_url: string;
        storage_path: string;
        is_animated: boolean;
        sort_order: number;
      }> = [];

      for (let i = 0; i < params.stickerFiles.length; i++) {
        const item = params.stickerFiles[i];
        const stickerId = crypto.randomUUID();
        const storagePath = `${params.packId}/${stickerId}.${item.ext}`;
        const imageUrl = await uploadBlobToStickerBucket(
          storagePath,
          item.blob,
          item.mimeType
        );
        uploadedPaths.push(storagePath);
        rowsToInsert.push({
          id: stickerId,
          pack_id: params.packId,
          image_url: imageUrl,
          storage_path: storagePath,
          is_animated: item.isAnimated,
          sort_order: params.startSortOrder + i,
        });
      }

      const { data, error } = await supabase
        .from('stickers')
        .insert(rowsToInsert)
        .select(
          'id, pack_id, image_url, storage_path, is_animated, sort_order, created_at'
        );

      if (error) {
        throw new Error(`Не вдалося додати стікери: ${error.message}`);
      }

      return ((data ?? []) as StickerRow[]).map((s) => ({
        id: s.id,
        pack_id: s.pack_id,
        image_url: s.image_url,
        storage_path: s.storage_path,
        is_animated: Boolean(s.is_animated),
        sort_order: Number(s.sort_order ?? 0),
        created_at: s.created_at,
      }));
    } catch (err) {
      if (uploadedPaths.length > 0) {
        await supabase.storage
          .from(STICKER_BUCKET)
          .remove(uploadedPaths)
          .catch(() => {});
      }
      throw err;
    }
  },

  async deleteSticker(sticker: StickerItem): Promise<void> {
    if (!isSupabaseConfigured) return;
    const supabase = getSupabaseClient();
    const { error } = await supabase
      .from('stickers')
      .delete()
      .eq('id', sticker.id);
    if (error) {
      throw new Error(`Не вдалося видалити стікер: ${error.message}`);
    }
    if (sticker.storage_path) {
      await supabase.storage
        .from(STICKER_BUCKET)
        .remove([sticker.storage_path])
        .catch(() => {});
    }
  },

  async deletePack(pack: StickerPack): Promise<void> {
    if (!isSupabaseConfigured) return;
    const supabase = getSupabaseClient();

    const paths = new Set<string>();
    if (pack.cover_storage_path) paths.add(pack.cover_storage_path);
    for (const s of pack.stickers) {
      if (s.storage_path) paths.add(s.storage_path);
    }

    const { error } = await supabase
      .from('sticker_packs')
      .delete()
      .eq('id', pack.id);
    if (error) {
      throw new Error(`Не вдалося видалити стікерпак: ${error.message}`);
    }

    const list = Array.from(paths);
    for (let i = 0; i < list.length; i += 100) {
      await supabase.storage
        .from(STICKER_BUCKET)
        .remove(list.slice(i, i + 100))
        .catch(() => {});
    }
  },
};
