import type { SupabaseClient } from '@supabase/supabase-js';
import { storageService, type MediaBucket } from './storageService';
import { getSupabaseClient, isSupabaseConfigured } from './supabaseClient';

function isMissingDeleteRpcError(message: string, code?: string): boolean {
  const lower = message.toLowerCase();
  return (
    code === '42883' ||
    code === 'PGRST202' ||
    lower.includes('delete_my_account') &&
      (lower.includes('does not exist') ||
        lower.includes('could not find') ||
        lower.includes('schema cache'))
  );
}

async function cleanupOwnStorageMedia(
  supabase: SupabaseClient,
  userId: string
): Promise<void> {
  const bucketPaths: Record<MediaBucket, Set<string>> = {
    avatars: new Set(),
    'post-images': new Set(),
    stories: new Set(),
  };

  try {
    const [{ data: profileRow }, { data: postRows }, { data: storyRows }] =
      await Promise.all([
        supabase
          .from('profiles')
          .select('avatar_url')
          .eq('id', userId)
          .maybeSingle(),
        supabase.from('posts').select('id').eq('author_id', userId),
        supabase
          .from('stories')
          .select('storage_path, image_url')
          .eq('author_id', userId),
      ]);

    const avatarPath = storageService.extractStoragePath(
      'avatars',
      profileRow?.avatar_url as string | null | undefined
    );
    if (avatarPath) bucketPaths.avatars.add(avatarPath);

    const postIds = (postRows ?? [])
      .map((r) => r.id as string)
      .filter(Boolean);
    if (postIds.length > 0) {
      const { data: postImages } = await supabase
        .from('post_images')
        .select('storage_path, image_url')
        .in('post_id', postIds);

      for (const img of postImages ?? []) {
        const direct = (img.storage_path as string | null | undefined)?.replace(
          /^\/+/,
          ''
        );
        const fromUrl = storageService.extractStoragePath(
          'post-images',
          img.image_url as string | null | undefined
        );
        if (direct) bucketPaths['post-images'].add(direct);
        if (fromUrl) bucketPaths['post-images'].add(fromUrl);
      }
    }

    for (const story of storyRows ?? []) {
      const direct = (story.storage_path as string | null | undefined)?.replace(
        /^\/+/,
        ''
      );
      const fromUrl = storageService.extractStoragePath(
        'stories',
        story.image_url as string | null | undefined
      );
      if (direct) bucketPaths.stories.add(direct);
      if (fromUrl) bucketPaths.stories.add(fromUrl);
    }
  } catch {
    // Продовжуємо через перелік теки користувача у Storage
  }

  const collectFolderPaths = async (
    bucket: MediaBucket,
    prefix: string,
    depth = 0
  ) => {
    if (depth > 3) return;
    let offset = 0;
    while (true) {
      const { data: items, error } = await supabase.storage
        .from(bucket)
        .list(prefix, { limit: 100, offset });
      if (error || !items || items.length === 0) break;

      for (const item of items) {
        if (!item.name) continue;
        const cleanName = item.name.replace(/^\/+|\/+$/g, '');
        if (!cleanName) continue;
        const fullPath = `${prefix}/${cleanName}`;
        if (item.id === null && item.metadata === null) {
          await collectFolderPaths(bucket, fullPath, depth + 1);
        } else {
          bucketPaths[bucket].add(fullPath);
        }
      }

      if (items.length < 100) break;
      offset += 100;
    }
  };

  const buckets: MediaBucket[] = ['avatars', 'post-images', 'stories'];
  for (const bucket of buckets) {
    try {
      await collectFolderPaths(bucket, userId);
      const paths = Array.from(bucketPaths[bucket]);
      for (let i = 0; i < paths.length; i += 100) {
        await supabase.storage
          .from(bucket)
          .remove(paths.slice(i, i + 100));
      }
    } catch {
      // Некритично: акаунт усе одно має бути видалено
    }
  }
}

export const accountDeletionService = {
  async deleteAccount(confirmUsername: string): Promise<void> {
    if (!isSupabaseConfigured) {
      throw new Error('Supabase не налаштовано.');
    }

    const supabase = getSupabaseClient();
    const { data: sessionData } = await supabase.auth.getSession();
    const token = sessionData?.session?.access_token;
    const userId = sessionData?.session?.user?.id;
    if (!token || !userId) {
      throw new Error('Потрібно увійти в акаунт, щоб видалити його.');
    }

    const cleanUsername = confirmUsername.trim().replace(/^@+/, '').toLowerCase();
    if (!cleanUsername) {
      throw new Error('Введіть свій @нікнейм для підтвердження видалення.');
    }

    // 1. Попередньо видалити власні медіафайли користувача зі Storage
    await cleanupOwnStorageMedia(supabase, userId);

    // 2. Спробувати серверний endpoint (/api/account/delete), якщо він доступний
    try {
      const response = await fetch('/api/account/delete', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          confirmedSteps: 3,
          confirmUsername: cleanUsername,
        }),
      });

      const contentType = response.headers.get('content-type') || '';
      if (contentType.includes('application/json')) {
        const data = (await response.json().catch(() => ({}))) as {
          ok?: boolean;
          error?: string;
        };

        if (response.ok && data.ok) {
          await supabase.auth.signOut({ scope: 'local' }).catch(() => {});
          return;
        }

        // Валідаційні або доменні помилки повертаємо одразу без обходу
        if (response.status === 400 || response.status === 403 || response.status === 404) {
          throw new Error(data.error || 'Не вдалося видалити акаунт.');
        }
      }
    } catch (err) {
      // Якщо це явна доменна помилка від JSON-відповіді сервера — прокидаємо далі
      if (
        err instanceof Error &&
        (err.message.includes('власника') ||
          err.message.includes('нікнейм') ||
          err.message.includes('Профіль користувача не знайдено'))
      ) {
        throw err;
      }
      // Інакше (статичний хостинг / 404 HTML / відсутній SERVICE_ROLE_KEY) переходимо на прямий RPC
    }

    // 3. Основний прямий шлях у Supabase — RPC delete_my_account
    const { error: rpcError } = await supabase.rpc('delete_my_account', {
      confirm_username: cleanUsername,
    });

    if (!rpcError) {
      await supabase.auth.signOut({ scope: 'local' }).catch(() => {});
      return;
    }

    if (!isMissingDeleteRpcError(rpcError.message, rpcError.code)) {
      throw new Error(rpcError.message || 'Не вдалося видалити акаунт.');
    }

    // 4. Резервний шлях — Supabase Edge Function delete-account
    try {
      const { data: fnData, error: fnError } = await supabase.functions.invoke(
        'delete-account',
        {
          body: {
            confirmedSteps: 3,
            confirmUsername: cleanUsername,
          },
        }
      );

      if (!fnError && (fnData as { ok?: boolean } | null)?.ok) {
        await supabase.auth.signOut({ scope: 'local' }).catch(() => {});
        return;
      }
    } catch {
      // Edge Function може бути не розгорнута — нижче пояснюємо причину
    }

    throw new Error(
      'У базі даних ще не активовано функцію прямого видалення акаунта. Виконайте оновлений supabase/schema.sql у Supabase SQL Editor.'
    );
  },
};
