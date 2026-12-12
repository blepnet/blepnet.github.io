import type {
  NotificationItem,
  NotificationType,
  Post,
  Profile,
} from '../types';
import { resolveBannerId } from '../utils/bannerPresets';
import { hydrateSupabasePostsByIds } from './postService';
import { restrictionService } from './restrictionService';
import { getSupabaseClient, isSupabaseConfigured } from './supabaseClient';

const LOCAL_READ_IDS_KEY = 'blepnet_read_fallback_notifications';
let notifSubSeq = 0;
let notificationsTableMissing = false;

function normalizeProfile(p: Profile): Profile {
  return {
    ...p,
    banner_color: resolveBannerId(p.banner_color),
  };
}

function loadLocalReadSet(): Set<string> {
  try {
    const raw = localStorage.getItem(LOCAL_READ_IDS_KEY);
    if (!raw) return new Set();
    return new Set(JSON.parse(raw) as string[]);
  } catch {
    return new Set();
  }
}

function addLocalReadIds(ids: string[]): void {
  try {
    const current = loadLocalReadSet();
    for (const id of ids) current.add(id);
    const trimmed = Array.from(current).slice(-300);
    localStorage.setItem(LOCAL_READ_IDS_KEY, JSON.stringify(trimmed));
  } catch {
    // ignore storage error
  }
}

function isMissingNotificationsTable(message: string): boolean {
  const lower = message.toLowerCase();
  return (
    lower.includes('notifications') &&
    (lower.includes('does not exist') ||
      lower.includes('schema cache') ||
      lower.includes('42p01'))
  );
}

async function synthesizeFallbackNotifications(
  userId: string,
  limit = 40
): Promise<NotificationItem[]> {
  const supabase = getSupabaseClient();
  const readSet = loadLocalReadSet();

  const { data: myPosts } = await supabase
    .from('posts')
    .select('id')
    .eq('author_id', userId)
    .order('created_at', { ascending: false })
    .limit(50);

  const myPostIds = (myPosts ?? []).map((p) => p.id as string);

  const [
    likesRes,
    repostsRes,
    commentsRes,
    followsRes,
    convsRes,
  ] = await Promise.all([
    myPostIds.length > 0
      ? supabase
          .from('likes')
          .select('user_id, post_id, created_at')
          .in('post_id', myPostIds)
          .neq('user_id', userId)
          .order('created_at', { ascending: false })
          .limit(20)
      : Promise.resolve({ data: [] }),
    myPostIds.length > 0
      ? supabase
          .from('reposts')
          .select('id, user_id, post_id, created_at')
          .in('post_id', myPostIds)
          .neq('user_id', userId)
          .order('created_at', { ascending: false })
          .limit(20)
      : Promise.resolve({ data: [] }),
    myPostIds.length > 0
      ? supabase
          .from('comments')
          .select('id, author_id, post_id, content, created_at')
          .in('post_id', myPostIds)
          .neq('author_id', userId)
          .order('created_at', { ascending: false })
          .limit(20)
      : Promise.resolve({ data: [] }),
    supabase
      .from('follows')
      .select('follower_id, created_at')
      .eq('following_id', userId)
      .order('created_at', { ascending: false })
      .limit(20),
    supabase
      .from('conversations')
      .select('id')
      .or(`participant_one.eq.${userId},participant_two.eq.${userId}`),
  ]);

  const convIds = (convsRes.data ?? []).map((c) => c.id as string);
  const messagesRes =
    convIds.length > 0
      ? await supabase
          .from('messages')
          .select('id, sender_id, content, is_read, created_at')
          .in('conversation_id', convIds)
          .neq('sender_id', userId)
          .order('created_at', { ascending: false })
          .limit(20)
      : { data: [] };

  const rawItems: NotificationItem[] = [];

  for (const row of likesRes.data ?? []) {
    const id = `fb-like-${row.user_id}-${row.post_id}`;
    rawItems.push({
      id,
      recipient_id: userId,
      actor_id: row.user_id as string,
      type: 'like',
      post_id: row.post_id as string,
      is_read: readSet.has(id),
      created_at: row.created_at as string,
    });
  }

  for (const row of repostsRes.data ?? []) {
    const id = `fb-repost-${row.id}`;
    rawItems.push({
      id,
      recipient_id: userId,
      actor_id: row.user_id as string,
      type: 'repost',
      post_id: row.post_id as string,
      is_read: readSet.has(id),
      created_at: row.created_at as string,
    });
  }

  for (const row of commentsRes.data ?? []) {
    const id = `fb-comment-${row.id}`;
    rawItems.push({
      id,
      recipient_id: userId,
      actor_id: row.author_id as string,
      type: 'comment',
      post_id: row.post_id as string,
      comment_id: row.id as string,
      message_preview: String(row.content ?? '').slice(0, 120),
      is_read: readSet.has(id),
      created_at: row.created_at as string,
    });
  }

  for (const row of followsRes.data ?? []) {
    const id = `fb-follow-${row.follower_id}`;
    rawItems.push({
      id,
      recipient_id: userId,
      actor_id: row.follower_id as string,
      type: 'follow',
      is_read: readSet.has(id),
      created_at: row.created_at as string,
    });
  }

  for (const row of messagesRes.data ?? []) {
    const id = `fb-msg-${row.id}`;
    rawItems.push({
      id,
      recipient_id: userId,
      actor_id: row.sender_id as string,
      type: 'message',
      message_preview: String(row.content ?? '').slice(0, 120),
      is_read: Boolean(row.is_read) || readSet.has(id),
      created_at: row.created_at as string,
    });
  }

  rawItems.sort((a, b) => b.created_at.localeCompare(a.created_at));
  const sliced = rawItems.slice(0, limit);

  return hydrateNotificationExtras(sliced, userId);
}

async function hydrateNotificationExtras(
  items: NotificationItem[],
  viewerId: string
): Promise<NotificationItem[]> {
  if (items.length === 0) return [];
  const supabase = getSupabaseClient();

  const actorIds = Array.from(new Set(items.map((i) => i.actor_id)));
  const postIds = Array.from(
    new Set(items.map((i) => i.post_id).filter((x): x is string => Boolean(x)))
  );

  const [profilesRes, hydratedPosts] = await Promise.all([
    supabase.from('profiles').select('*').in('id', actorIds),
    postIds.length > 0
      ? hydrateSupabasePostsByIds(postIds, viewerId).catch(() => [] as Post[])
      : Promise.resolve([] as Post[]),
  ]);

  const hydratedActors = await restrictionService.attachRestrictions(
    ((profilesRes.data ?? []) as Profile[]).map(normalizeProfile)
  );
  const actorMap = new Map<string, Profile>(
    hydratedActors.map((p) => [p.id, p])
  );
  const postMap = new Map<string, Post>(hydratedPosts.map((p) => [p.id, p]));

  return items.map((item) => ({
    ...item,
    actor: actorMap.get(item.actor_id) ?? null,
    post: item.post_id ? postMap.get(item.post_id) ?? null : null,
  }));
}

export const notificationService = {
  async getNotifications(
    userId: string,
    limit = 40
  ): Promise<NotificationItem[]> {
    if (!isSupabaseConfigured) return [];
    if (notificationsTableMissing) {
      return synthesizeFallbackNotifications(userId, limit);
    }
    const supabase = getSupabaseClient();

    const { data, error } = await supabase
      .from('notifications')
      .select('*')
      .eq('recipient_id', userId)
      .order('created_at', { ascending: false })
      .limit(limit);

    if (error) {
      if (isMissingNotificationsTable(error.message)) {
        notificationsTableMissing = true;
        return synthesizeFallbackNotifications(userId, limit);
      }
      throw new Error(error.message);
    }

    const base: NotificationItem[] = (data ?? []).map((row) => ({
      id: row.id as string,
      recipient_id: row.recipient_id as string,
      actor_id: row.actor_id as string,
      type: row.type as NotificationType,
      post_id: (row.post_id as string | null) ?? null,
      comment_id: (row.comment_id as string | null) ?? null,
      message_preview: (row.message_preview as string | null) ?? null,
      is_read: Boolean(row.is_read),
      created_at: row.created_at as string,
    }));

    return hydrateNotificationExtras(base, userId);
  },

  async getUnreadCount(userId: string): Promise<number> {
    if (!isSupabaseConfigured) return 0;
    if (notificationsTableMissing) {
      const fallback = await synthesizeFallbackNotifications(userId, 30);
      return fallback.filter((n) => !n.is_read).length;
    }
    const supabase = getSupabaseClient();

    const { count, error } = await supabase
      .from('notifications')
      .select('*', { count: 'exact', head: true })
      .eq('recipient_id', userId)
      .eq('is_read', false);

    if (error) {
      if (isMissingNotificationsTable(error.message)) {
        notificationsTableMissing = true;
        const fallback = await synthesizeFallbackNotifications(userId, 30);
        return fallback.filter((n) => !n.is_read).length;
      }
      return 0;
    }

    return count ?? 0;
  },

  async markOneRead(notificationId: string, userId: string): Promise<void> {
    if (!isSupabaseConfigured) return;
    if (notificationId.startsWith('fb-') || notificationsTableMissing) {
      addLocalReadIds([notificationId]);
      return;
    }
    const supabase = getSupabaseClient();
    const { error } = await supabase
      .from('notifications')
      .update({ is_read: true })
      .eq('id', notificationId)
      .eq('recipient_id', userId);
    if (error && isMissingNotificationsTable(error.message)) {
      notificationsTableMissing = true;
      addLocalReadIds([notificationId]);
    }
  },

  async markAllRead(userId: string, currentIds: string[] = []): Promise<void> {
    if (!isSupabaseConfigured) return;
    const fbIds = currentIds.filter((id) => id.startsWith('fb-'));
    if (fbIds.length > 0) {
      addLocalReadIds(fbIds);
    }
    if (notificationsTableMissing) {
      addLocalReadIds(currentIds);
      return;
    }

    const supabase = getSupabaseClient();
    const { error } = await supabase
      .from('notifications')
      .update({ is_read: true })
      .eq('recipient_id', userId)
      .eq('is_read', false);

    if (error) {
      if (isMissingNotificationsTable(error.message)) {
        notificationsTableMissing = true;
        addLocalReadIds(currentIds);
        return;
      }
      throw new Error(error.message);
    }
  },

  async markMessageNotificationsRead(userId: string): Promise<void> {
    if (!isSupabaseConfigured) return;
    if (notificationsTableMissing) {
      const fallback = await synthesizeFallbackNotifications(userId, 40);
      addLocalReadIds(
        fallback.filter((n) => n.type === 'message').map((n) => n.id)
      );
      return;
    }

    const supabase = getSupabaseClient();
    const { error } = await supabase
      .from('notifications')
      .update({ is_read: true })
      .eq('recipient_id', userId)
      .eq('type', 'message')
      .eq('is_read', false);

    if (error && isMissingNotificationsTable(error.message)) {
      notificationsTableMissing = true;
      const fallback = await synthesizeFallbackNotifications(userId, 40);
      addLocalReadIds(
        fallback.filter((n) => n.type === 'message').map((n) => n.id)
      );
    }
  },

  subscribeToNotifications(
    userId: string,
    onNewNotification: (item: NotificationItem) => void,
    onNotificationUpdated?: (item: NotificationItem) => void
  ): () => void {
    if (!isSupabaseConfigured || notificationsTableMissing) return () => {};
    const supabase = getSupabaseClient();

    const channel = supabase
      .channel(`notifications:${userId}:${++notifSubSeq}`)
      .on(
        'postgres_changes',
        {
          event: 'INSERT',
          schema: 'public',
          table: 'notifications',
          filter: `recipient_id=eq.${userId}`,
        },
        async (payload) => {
          const row = payload.new as NotificationItem;
          const [hydrated] = await hydrateNotificationExtras([row], userId);
          onNewNotification(hydrated ?? row);
        }
      )
      .on(
        'postgres_changes',
        {
          event: 'UPDATE',
          schema: 'public',
          table: 'notifications',
          filter: `recipient_id=eq.${userId}`,
        },
        (payload) => {
          onNotificationUpdated?.(payload.new as NotificationItem);
        }
      )
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  },
};
