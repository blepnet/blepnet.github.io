import { createClient, type SupabaseClient } from 'npm:@supabase/supabase-js@2';

type MediaBucket = 'avatars' | 'post-images' | 'stories';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers':
    'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

function jsonResponse(body: Record<string, unknown>, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      ...corsHeaders,
      'Content-Type': 'application/json; charset=utf-8',
    },
  });
}

function extractStoragePathFromUrl(
  bucket: MediaBucket,
  publicUrl: string | null | undefined
): string | null {
  if (!publicUrl) return null;
  const escapedBucket = bucket.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const match = publicUrl.match(
    new RegExp(
      `/storage/v1/object/(?:public/|sign/|authenticated/)?${escapedBucket}/([^?#]+)`
    )
  );
  const rawPath = match?.[1];
  if (!rawPath) return null;
  try {
    return decodeURIComponent(rawPath).replace(/^\/+/, '');
  } catch {
    return rawPath.replace(/^\/+/, '');
  }
}

function normalizeBucketPath(
  bucket: MediaBucket,
  raw: string | null | undefined
): string | null {
  if (!raw) return null;
  const cleaned = raw
    .trim()
    .replace(/^\/+/, '')
    .replace(new RegExp(`^${bucket}/`), '');
  return cleaned || null;
}

async function deleteUserStorageObjects(
  supabaseAdmin: SupabaseClient,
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
        supabaseAdmin
          .from('profiles')
          .select('avatar_url')
          .eq('id', userId)
          .maybeSingle(),
        supabaseAdmin.from('posts').select('id').eq('author_id', userId),
        supabaseAdmin
          .from('stories')
          .select('storage_path, image_url')
          .eq('author_id', userId),
      ]);

    const avatarPath = extractStoragePathFromUrl(
      'avatars',
      profileRow?.avatar_url as string | null | undefined
    );
    if (avatarPath) bucketPaths.avatars.add(avatarPath);

    const postIds = (postRows ?? [])
      .map((r: { id: string }) => r.id)
      .filter(Boolean);
    if (postIds.length > 0) {
      const { data: postImages } = await supabaseAdmin
        .from('post_images')
        .select('storage_path, image_url')
        .in('post_id', postIds);

      for (const img of postImages ?? []) {
        const direct = normalizeBucketPath(
          'post-images',
          img.storage_path as string | null | undefined
        );
        const fromUrl = extractStoragePathFromUrl(
          'post-images',
          img.image_url as string | null | undefined
        );
        if (direct) bucketPaths['post-images'].add(direct);
        if (fromUrl) bucketPaths['post-images'].add(fromUrl);
      }
    }

    for (const story of storyRows ?? []) {
      const direct = normalizeBucketPath(
        'stories',
        story.storage_path as string | null | undefined
      );
      const fromUrl = extractStoragePathFromUrl(
        'stories',
        story.image_url as string | null | undefined
      );
      if (direct) bucketPaths.stories.add(direct);
      if (fromUrl) bucketPaths.stories.add(fromUrl);
    }
  } catch {
    // Continue with directory listing
  }

  const collectStoragePaths = async (
    bucket: MediaBucket,
    prefix: string,
    depth = 0
  ) => {
    if (depth > 3) return;
    let offset = 0;
    while (true) {
      const { data: items, error } = await supabaseAdmin.storage
        .from(bucket)
        .list(prefix, { limit: 100, offset });
      if (error || !items || items.length === 0) break;

      for (const item of items) {
        if (!item.name) continue;
        const cleanName = item.name.replace(/^\/+|\/+$/g, '');
        if (!cleanName) continue;
        const fullPath = `${prefix}/${cleanName}`;
        if (item.id === null && item.metadata === null) {
          await collectStoragePaths(bucket, fullPath, depth + 1);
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
      await collectStoragePaths(bucket, userId);
      const allPaths = Array.from(bucketPaths[bucket]);
      for (let i = 0; i < allPaths.length; i += 100) {
        await supabaseAdmin.storage
          .from(bucket)
          .remove(allPaths.slice(i, i + 100));
      }
    } catch {
      // Ignore non-critical storage cleanup errors
    }
  }
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders });
  }

  if (req.method !== 'POST') {
    return jsonResponse({ error: 'Метод не підтримується.' }, 405);
  }

  try {
    const authHeader = req.headers.get('Authorization') ?? '';
    const token = authHeader.startsWith('Bearer ')
      ? authHeader.slice(7).trim()
      : '';

    if (!token) {
      return jsonResponse({ error: 'Потрібна авторизація.' }, 401);
    }

    const supabaseUrl = (Deno.env.get('SUPABASE_URL') ?? '').trim();
    const anonKey = (Deno.env.get('SUPABASE_ANON_KEY') ?? '').trim();
    const serviceRoleKey = (
      Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? ''
    ).trim();

    if (!supabaseUrl || !anonKey || !serviceRoleKey) {
      return jsonResponse(
        { error: 'Конфігурація Supabase Edge Function неповна.' },
        503
      );
    }

    const userClient = createClient(supabaseUrl, anonKey, {
      global: { headers: { Authorization: `Bearer ${token}` } },
      auth: { persistSession: false, autoRefreshToken: false },
    });

    const adminClient = createClient(supabaseUrl, serviceRoleKey, {
      auth: { persistSession: false, autoRefreshToken: false },
    });

    const { data: userData, error: authErr } =
      await userClient.auth.getUser(token);
    if (authErr || !userData?.user) {
      return jsonResponse(
        { error: 'Сесія недійсна. Оновіть сторінку або увійдіть повторно.' },
        401
      );
    }

    const authUser = userData.user;
    const body = (await req.json().catch(() => ({}))) as {
      confirmedSteps?: unknown;
      confirmUsername?: unknown;
    };

    const { data: profile, error: profErr } = await adminClient
      .from('profiles')
      .select('id, username, role')
      .eq('id', authUser.id)
      .maybeSingle();

    if (profErr || !profile) {
      return jsonResponse({ error: 'Профіль користувача не знайдено.' }, 404);
    }

    if (profile.role === 'owner') {
      return jsonResponse(
        {
          error:
            'Акаунт власника платформи захищено від видалення, щоб уникнути втрати адміністрування.',
        },
        403
      );
    }

    const cleanConfirm =
      typeof body.confirmUsername === 'string'
        ? body.confirmUsername.trim().replace(/^@+/, '').toLowerCase()
        : '';

    if (
      body.confirmedSteps !== 3 ||
      cleanConfirm !== String(profile.username).toLowerCase()
    ) {
      return jsonResponse(
        {
          error:
            'Необхідно пройти всі 3 кроки підтвердження та ввести свій @нікнейм.',
        },
        400
      );
    }

    await deleteUserStorageObjects(adminClient, authUser.id);

    const { error: delUserErr } = await adminClient.auth.admin.deleteUser(
      authUser.id
    );
    if (delUserErr) {
      return jsonResponse(
        { error: `Не вдалося видалити акаунт: ${delUserErr.message}` },
        500
      );
    }

    return jsonResponse({ ok: true }, 200);
  } catch {
    return jsonResponse(
      { error: 'Сталася помилка під час видалення акаунта.' },
      500
    );
  }
});
