import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import crypto from 'crypto';
import 'dotenv/config';
import express, { type NextFunction, type Request, type Response } from 'express';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const APPEAL_COOLDOWN_MS = 5 * 60 * 1000;
const recentAppealByUser = new Map<string, number>();
let daygridUnavailable = false;

type MediaBucket = 'avatars' | 'post-images' | 'stories';

function formatDateUkServer(isoDate: string): string {
  try {
    return new Date(isoDate).toLocaleString('uk-UA', {
      day: 'numeric',
      month: 'long',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
      timeZone: 'Europe/Kyiv',
    });
  } catch {
    return isoDate;
  }
}

function getSupabaseConfig() {
  const url = (
    process.env.VITE_SUPABASE_URL ||
    process.env.SUPABASE_URL ||
    ''
  ).trim();
  const anonKey = (
    process.env.VITE_SUPABASE_ANON_KEY ||
    process.env.SUPABASE_ANON_KEY ||
    ''
  ).trim();
  const serviceRoleKey = (process.env.SUPABASE_SERVICE_ROLE_KEY || '').trim();
  return { url, anonKey, serviceRoleKey };
}

function createUserSupabaseClient(token: string): SupabaseClient | null {
  const { url, anonKey } = getSupabaseConfig();
  if (!url || !anonKey) return null;
  return createClient(url, anonKey, {
    global: {
      headers: {
        Authorization: `Bearer ${token}`,
      },
    },
    auth: {
      persistSession: false,
      autoRefreshToken: false,
    },
  });
}

function createAdminSupabaseClient(): SupabaseClient | null {
  const { url, serviceRoleKey } = getSupabaseConfig();
  if (!url || !serviceRoleKey) return null;
  return createClient(url, serviceRoleKey, {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
    },
  });
}

function extractBearerToken(req: Request): string {
  const authHeader = req.headers.authorization || '';
  return authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
}

function getKyivDateString(): string {
  try {
    return new Intl.DateTimeFormat('en-CA', {
      timeZone: 'Europe/Kyiv',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).format(new Date());
  } catch {
    return new Date().toISOString().slice(0, 10);
  }
}

function isMissingDayGridSchemaError(message: string): boolean {
  const lower = message.toLowerCase();
  return (
    lower.includes('record_daygrid_event') ||
    lower.includes('daygrid_') ||
    lower.includes('42883') ||
    lower.includes('42p01') ||
    lower.includes('pgrst202') ||
    lower.includes('pgrst205')
  );
}

type DayGridAggregationMode = 'increment_event' | 'daily_sum' | 'daily_max';

async function recordDayGridServerEvent(params: {
  trackerId: string;
  bindingId?: string | null;
  eventDate?: string;
  amount?: number;
  mode?: DayGridAggregationMode;
  endpoint?: string | null;
  method?: string | null;
  statusCode?: number | null;
  metadata?: Record<string, unknown>;
}): Promise<number | null> {
  if (daygridUnavailable) return null;
  const supabaseAdmin = createAdminSupabaseClient();
  if (!supabaseAdmin) return null;

  try {
    const { data, error } = await supabaseAdmin.rpc('record_daygrid_event', {
      p_tracker_id: params.trackerId,
      p_binding_id: params.bindingId ?? null,
      p_event_date: params.eventDate || getKyivDateString(),
      p_amount:
        typeof params.amount === 'number' && Number.isFinite(params.amount)
          ? Math.max(0, params.amount)
          : 1,
      p_mode: params.mode ?? 'increment_event',
      p_endpoint: params.endpoint ? params.endpoint.slice(0, 240) : null,
      p_method: params.method ? params.method.toUpperCase().slice(0, 16) : null,
      p_status_code:
        typeof params.statusCode === 'number' && Number.isInteger(params.statusCode)
          ? params.statusCode
          : null,
      p_metadata: params.metadata ?? {},
    });

    if (error) {
      if (isMissingDayGridSchemaError(error.message)) {
        daygridUnavailable = true;
      }
      return null;
    }
    return typeof data === 'number' ? data : Number(data ?? 0);
  } catch {
    return null;
  }
}

function daygridApiMiddleware(req: Request, res: Response, next: NextFunction) {
  if (!req.path.startsWith('/api/') || req.path === '/api/daygrid/event') {
    next();
    return;
  }

  const startedAt = performance.now();
  res.on('finish', () => {
    if (daygridUnavailable) return;
    const durationMs = Math.max(0, Math.round(performance.now() - startedAt));
    const safeEndpoint = req.path.slice(0, 240);
    const method = req.method.toUpperCase().slice(0, 16);
    const statusCode = res.statusCode;

    void recordDayGridServerEvent({
      trackerId: 'blepnet-api-requests',
      bindingId: 'blepnet-api-http',
      amount: 1,
      mode: 'increment_event',
      endpoint: safeEndpoint,
      method,
      statusCode,
      metadata: { duration_ms: durationMs },
    });

    void recordDayGridServerEvent({
      trackerId: 'blepnet-api-latency',
      bindingId: 'blepnet-api-max-latency',
      amount: durationMs,
      mode: 'daily_max',
      endpoint: safeEndpoint,
      method,
      statusCode,
      metadata: { duration_ms: durationMs },
    });
  });

  next();
}

function timingSafeSecretEqual(provided: string, expected: string): boolean {
  const a = Buffer.from(provided);
  const b = Buffer.from(expected);
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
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

function normalizeBucketPath(bucket: MediaBucket, raw: string | null | undefined): string | null {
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

  // 1. Зібрати явні шляхи з профілю, постів та історій користувача
  try {
    const [{ data: profileRow }, { data: postRows }, { data: storyRows }] =
      await Promise.all([
        supabaseAdmin
          .from('profiles')
          .select('avatar_url')
          .eq('id', userId)
          .maybeSingle(),
        supabaseAdmin
          .from('posts')
          .select('id')
          .eq('author_id', userId),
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
      .map((r) => r.id as string)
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
    // Продовжуємо через перелік теки користувача у Storage
  }

  // 2. Додати всі файли з теки `${userId}/...` (рекурсивно) у кожному bucket та видалити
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
        // У Supabase Storage у папок id === null та metadata === null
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
      // Ігноруємо некритичні помилки очищення Storage
    }
  }
}

async function handleAppealRequest(req: Request, res: Response) {
  try {
    const token = extractBearerToken(req);
    if (!token) {
      res.status(401).json({
        error: 'Потрібна авторизація для подання апеляції.',
      });
      return;
    }

    const rawReason =
      typeof req.body?.reason === 'string' ? req.body.reason.trim() : '';
    if (rawReason.length < 5 || rawReason.length > 1000) {
      res.status(400).json({
        error: 'Текст апеляції має містити від 5 до 1000 символів.',
      });
      return;
    }

    const supabase = createUserSupabaseClient(token);
    if (!supabase) {
      res.status(503).json({
        error: 'Сервер не має доступу до конфігурації Supabase.',
      });
      return;
    }

    const { data: userData, error: authErr } = await supabase.auth.getUser(token);
    if (authErr || !userData?.user) {
      res.status(401).json({
        error: 'Сесія недійсна. Оновіть сторінку або увійдіть повторно.',
      });
      return;
    }

    const authUser = userData.user;
    const { data: profile, error: profErr } = await supabase
      .from('profiles')
      .select('id, username, display_name, status, muted_until, role')
      .eq('id', authUser.id)
      .maybeSingle();

    if (profErr || !profile) {
      res.status(404).json({
        error: 'Профіль користувача не знайдено.',
      });
      return;
    }

    const { data: restrictionRow, error: restrictionErr } = await supabase
      .from('user_restrictions')
      .select('status, muted_until')
      .eq('user_id', authUser.id)
      .maybeSingle();

    const effectiveStatus = restrictionErr
      ? profile.status
      : restrictionRow?.status ?? 'active';
    const effectiveMutedUntil = restrictionErr
      ? profile.muted_until
      : restrictionRow?.muted_until ?? null;

    const isBanned = effectiveStatus === 'banned';
    const isMuted =
      effectiveStatus === 'muted' &&
      (!effectiveMutedUntil ||
        new Date(effectiveMutedUntil as string).getTime() > Date.now());

    if (!isBanned && !isMuted) {
      res.status(400).json({
        error: 'На вашому акаунті зараз немає активного муту чи блокування.',
      });
      return;
    }

    const now = Date.now();
    const lastSentAt = recentAppealByUser.get(authUser.id) ?? 0;
    const remainingMs = APPEAL_COOLDOWN_MS - (now - lastSentAt);
    if (remainingMs > 0) {
      const mins = Math.max(1, Math.ceil(remainingMs / 60_000));
      res.status(429).json({
        error: `Апеляцію вже надіслано. Повторно можна буде надіслати через ${mins} хв.`,
      });
      return;
    }

    const botToken = (process.env.TELEGRAM_BOT_TOKEN || '').trim();
    const chatId = (process.env.TELEGRAM_ADMIN_CHAT_ID || '').trim();

    if (!botToken || !chatId) {
      res.status(503).json({
        error: 'Сервіс апеляцій тимчасово недоступний. Спробуйте пізніше.',
      });
      return;
    }

    const restrictionLine = isBanned
      ? 'Блокування (Бан, режим «тільки читання»)'
      : `Тимчасовий мут${
          effectiveMutedUntil
            ? ` (до ${formatDateUkServer(effectiveMutedUntil as string)})`
            : ' (безстроково)'
        }`;

    const appUrl = (process.env.APP_URL || '').trim().replace(/\/+$/, '');
    const profileUrl =
      appUrl && !appUrl.includes('MY_APP_URL')
        ? `${appUrl}/profile/@${encodeURIComponent(profile.username)}`
        : null;

    const lines = [
      '🐾 Нова апеляція в BlepNet',
      '',
      `Користувач: ${profile.display_name} (@${profile.username})`,
      `ID: ${profile.id}`,
      `Email: ${authUser.email || 'не вказано'}`,
      `Тип обмеження: ${restrictionLine}`,
      ...(profileUrl ? [`Профіль: ${profileUrl}`] : []),
      '',
      'Текст апеляції:',
      rawReason,
    ];

    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 8000);

    try {
      const tgResponse = await fetch(
        `https://api.telegram.org/bot${botToken}/sendMessage`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            chat_id: chatId,
            text: lines.join('\n'),
            disable_web_page_preview: true,
          }),
          signal: controller.signal,
        }
      );

      if (!tgResponse.ok) {
        res.status(502).json({
          error: 'Не вдалося доставити апеляцію до Telegram. Спробуйте пізніше.',
        });
        return;
      }
    } finally {
      clearTimeout(timeout);
    }

    recentAppealByUser.set(authUser.id, now);
    res.json({ ok: true });
  } catch {
    res.status(500).json({
      error: 'Сталася помилка під час надсилання апеляції.',
    });
  }
}

async function handleInstantAccountDelete(req: Request, res: Response) {
  try {
    const token = extractBearerToken(req);
    if (!token) {
      res.status(401).json({ error: 'Потрібна авторизація.' });
      return;
    }

    const supabase = createUserSupabaseClient(token);
    const supabaseAdmin = createAdminSupabaseClient();
    if (!supabase) {
      res.status(503).json({
        error: 'Сервер не має доступу до конфігурації Supabase.',
      });
      return;
    }

    if (!supabaseAdmin) {
      res.status(503).json({
        error:
          'Сервер ще не налаштований для автоматичного видалення акаунтів (потрібен SUPABASE_SERVICE_ROLE_KEY).',
      });
      return;
    }

    const { data: userData, error: authErr } = await supabase.auth.getUser(token);
    if (authErr || !userData?.user) {
      res.status(401).json({
        error: 'Сесія недійсна. Оновіть сторінку або увійдіть повторно.',
      });
      return;
    }

    const authUser = userData.user;
    const { data: profile, error: profErr } = await supabaseAdmin
      .from('profiles')
      .select('id, username, role')
      .eq('id', authUser.id)
      .maybeSingle();

    if (profErr || !profile) {
      res.status(404).json({ error: 'Профіль користувача не знайдено.' });
      return;
    }

    if (profile.role === 'owner') {
      res.status(403).json({
        error:
          'Акаунт власника платформи захищено від видалення, щоб уникнути втрати адміністрування.',
      });
      return;
    }

    const confirmedSteps = req.body?.confirmedSteps;
    const confirmUsernameRaw =
      typeof req.body?.confirmUsername === 'string'
        ? req.body.confirmUsername.trim().replace(/^@+/, '').toLowerCase()
        : '';

    if (
      confirmedSteps !== 3 ||
      confirmUsernameRaw !== String(profile.username).toLowerCase()
    ) {
      res.status(400).json({
        error:
          'Необхідно пройти всі 3 кроки підтвердження та ввести свій @нікнейм.',
      });
      return;
    }

    // 1. Очистити всі пов’язані медіафайли зі Storage (avatars, post-images, stories)
    await deleteUserStorageObjects(supabaseAdmin, authUser.id);

    // 2. Видалити користувача з auth.users (каскадно очищає profiles і всі пов’язані таблиці)
    const { error: delUserErr } =
      await supabaseAdmin.auth.admin.deleteUser(authUser.id);

    if (delUserErr) {
      res.status(500).json({
        error: `Не вдалося видалити акаунт: ${delUserErr.message}`,
      });
      return;
    }

    res.json({ ok: true });
  } catch {
    res.status(500).json({
      error: 'Сталася помилка під час видалення акаунта.',
    });
  }
}

async function handleDayGridIngest(req: Request, res: Response) {
  try {
    const ingestSecret = (process.env.DAYGRID_INGEST_SECRET || '').trim();
    const providedSecret =
      typeof req.headers['x-daygrid-secret'] === 'string'
        ? req.headers['x-daygrid-secret'].trim()
        : '';

    let authorized = Boolean(
      ingestSecret &&
        providedSecret &&
        timingSafeSecretEqual(providedSecret, ingestSecret)
    );

    if (!authorized) {
      const token = extractBearerToken(req);
      if (!token) {
        res.status(401).json({ error: 'Потрібна авторизація.' });
        return;
      }

      const supabase = createUserSupabaseClient(token);
      const supabaseAdmin = createAdminSupabaseClient();
      if (!supabase || !supabaseAdmin) {
        res.status(503).json({
          error: 'Сервер не має доступу до конфігурації Supabase.',
        });
        return;
      }

      const { data: userData, error: authErr } = await supabase.auth.getUser(token);
      if (authErr || !userData?.user) {
        res.status(401).json({ error: 'Недійсний токен.' });
        return;
      }

      const { data: profile } = await supabaseAdmin
        .from('profiles')
        .select('role')
        .eq('id', userData.user.id)
        .maybeSingle();

      if (profile?.role !== 'owner') {
        res.status(403).json({ error: 'Недостатньо прав.' });
        return;
      }
      authorized = true;
    }

    if (!authorized) {
      res.status(401).json({ error: 'Доступ заборонено.' });
      return;
    }

    const trackerId =
      typeof req.body?.trackerId === 'string' ? req.body.trackerId.trim() : '';
    if (!trackerId || trackerId.length > 100) {
      res.status(400).json({ error: 'Некоректний trackerId.' });
      return;
    }

    const bindingId =
      typeof req.body?.bindingId === 'string' && req.body.bindingId.trim()
        ? req.body.bindingId.trim().slice(0, 100)
        : null;

    const eventDate =
      typeof req.body?.eventDate === 'string' &&
      /^\d{4}-\d{2}-\d{2}$/.test(req.body.eventDate)
        ? req.body.eventDate
        : getKyivDateString();

    const rawMode = req.body?.mode;
    const mode: DayGridAggregationMode =
      rawMode === 'increment_event' ||
      rawMode === 'daily_sum' ||
      rawMode === 'daily_max'
        ? rawMode
        : 'daily_sum';

    const amount =
      typeof req.body?.amount === 'number' && Number.isFinite(req.body.amount)
        ? Math.max(0, req.body.amount)
        : 1;

    const endpoint =
      typeof req.body?.endpoint === 'string' ? req.body.endpoint.trim() : null;
    const method =
      typeof req.body?.method === 'string' ? req.body.method.trim() : null;
    const statusCode =
      typeof req.body?.statusCode === 'number' &&
      Number.isInteger(req.body.statusCode)
        ? req.body.statusCode
        : null;
    const metadata =
      req.body?.metadata &&
      typeof req.body.metadata === 'object' &&
      !Array.isArray(req.body.metadata)
        ? (req.body.metadata as Record<string, unknown>)
        : {};

    const value = await recordDayGridServerEvent({
      trackerId,
      bindingId,
      eventDate,
      amount,
      mode,
      endpoint,
      method,
      statusCode,
      metadata,
    });

    if (value === null) {
      res.status(503).json({
        error: 'DayGrid ще не налаштований у базі даних або відсутній SUPABASE_SERVICE_ROLE_KEY.',
      });
      return;
    }

    res.json({ ok: true, value });
  } catch {
    res.status(500).json({ error: 'Помилка запису події DayGrid.' });
  }
}

async function startServer() {
  const app = express();
  app.set('trust proxy', 1);
  app.use(express.json({ limit: '32kb' }));
  app.use(daygridApiMiddleware);

  app.post('/api/appeal', handleAppealRequest);
  app.post('/api/account/delete', handleInstantAccountDelete);
  app.post('/api/daygrid/event', handleDayGridIngest);

  const isProd = process.env.NODE_ENV === 'production';

  if (!isProd) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      const indexFile = path.join(distDir, 'index.html');
      if (fs.existsSync(indexFile)) {
        res.sendFile(indexFile);
      } else {
        res.status(404).send('Not found');
      }
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`BlepNet server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
