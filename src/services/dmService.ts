import type {
  ConversationItem,
  MessageItem,
  MessageReaction,
  Profile,
} from '../types';
import { resolveBannerId } from '../utils/bannerPresets';
import type { UserPreferences } from '../utils/userSettings';
import { activityService } from './activityService';
import { restrictionService } from './restrictionService';
import { getSupabaseClient, isSupabaseConfigured } from './supabaseClient';

let dmSubSeq = 0;
let reactionsTableMissing = false;
let dmPrivacyRpcMissing = false;

function checkLocalDmAccess(
  targetUserId: string,
  myPrefs?: UserPreferences | null
): { allowed: boolean; reason: string | null } {
  if (!myPrefs) return { allowed: true, reason: null };
  if (myPrefs.dmPrivacyMode === 'none') {
    if (!myPrefs.dmAllowlist.includes(targetUserId)) {
      return {
        allowed: false,
        reason:
          'У ваших налаштуваннях ЛС заборонено (додайте користувача до білого списку, щоб писати).',
      };
    }
    return { allowed: true, reason: null };
  }
  if (myPrefs.dmBlocklist.includes(targetUserId)) {
    return {
      allowed: false,
      reason:
        'Ви заборонили особисті повідомлення з цим користувачем (у чорному списку).',
    };
  }
  return { allowed: true, reason: null };
}

function isMissingDmRpc(message: string): boolean {
  const lower = message.toLowerCase();
  return (
    (lower.includes('get_dm_access_status') ||
      lower.includes('get_dm_access_map')) &&
    (lower.includes('does not exist') ||
      lower.includes('could not find the function') ||
      lower.includes('schema cache') ||
      lower.includes('42883') ||
      lower.includes('pgrst202'))
  );
}

function translateDmError(message: string): string {
  const lower = message.toLowerCase();
  if (
    lower.includes('row-level security') ||
    lower.includes('42501') ||
    lower.includes('violates row-level security')
  ) {
    return 'Особисті повідомлення з цим користувачем обмежено налаштуваннями приватності.';
  }
  return message;
}
const LOCAL_REACTIONS_KEY = 'blepnet_dm_reactions_fallback';

function isMissingReactionsTable(message: string): boolean {
  const lower = message.toLowerCase();
  return (
    lower.includes('message_reactions') &&
    (lower.includes('does not exist') ||
      lower.includes('schema cache') ||
      lower.includes('42p01') ||
      lower.includes('pgrst205'))
  );
}

function loadFallbackReactions(conversationId: string): MessageReaction[] {
  try {
    const raw = localStorage.getItem(LOCAL_REACTIONS_KEY);
    if (!raw) return [];
    const all = JSON.parse(raw) as MessageReaction[];
    return all.filter((r) => r.conversation_id === conversationId);
  } catch {
    return [];
  }
}

function saveFallbackReactions(all: MessageReaction[]): void {
  try {
    localStorage.setItem(LOCAL_REACTIONS_KEY, JSON.stringify(all.slice(-500)));
  } catch {
    // ignore storage errors
  }
}

function toggleFallbackReaction(
  conversationId: string,
  messageId: string,
  userId: string,
  emoji: string
): MessageReaction[] {
  try {
    const raw = localStorage.getItem(LOCAL_REACTIONS_KEY);
    const all: MessageReaction[] = raw ? JSON.parse(raw) : [];
    const idx = all.findIndex(
      (r) => r.message_id === messageId && r.user_id === userId
    );
    if (idx >= 0) {
      if (all[idx].emoji === emoji) {
        all.splice(idx, 1);
      } else {
        all[idx] = { ...all[idx], emoji };
      }
    } else {
      all.push({
        id: `local-react-${messageId}-${userId}`,
        conversation_id: conversationId,
        message_id: messageId,
        user_id: userId,
        emoji,
        created_at: new Date().toISOString(),
      });
    }
    saveFallbackReactions(all);
    return all.filter((r) => r.conversation_id === conversationId);
  } catch {
    return [];
  }
}

function normalizeProfile(p: Profile): Profile {
  return {
    ...p,
    banner_color: resolveBannerId(p.banner_color),
  };
}

export const dmService = {
  async getConversations(userId: string): Promise<ConversationItem[]> {
    if (!isSupabaseConfigured) return [];

    const supabase = getSupabaseClient();
    const { data, error } = await supabase
      .from('conversations')
      .select(
        '*, p1:profiles!conversations_participant_one_fkey(*), p2:profiles!conversations_participant_two_fkey(*)'
      )
      .or(`participant_one.eq.${userId},participant_two.eq.${userId}`)
      .order('last_message_at', { ascending: false });

    if (error) throw new Error(error.message);
    const convs = data ?? [];
    if (convs.length === 0) return [];

    const convIds = convs.map((c) => c.id as string);
    const { data: msgData } = await supabase
      .from('messages')
      .select('*')
      .in('conversation_id', convIds)
      .order('created_at', { ascending: false });

    const lastMsgMap = new Map<string, MessageItem>();
    const unreadMap = new Map<string, number>();

    for (const m of msgData ?? []) {
      const cid = m.conversation_id as string;
      if (!lastMsgMap.has(cid)) {
        lastMsgMap.set(cid, m as MessageItem);
      }
      if (m.sender_id !== userId && !m.is_read) {
        unreadMap.set(cid, (unreadMap.get(cid) ?? 0) + 1);
      }
    }

    const otherUserIds = convs.map((c) => {
      const p1 = (Array.isArray(c.p1) ? c.p1[0] : c.p1) as Profile;
      const p2 = (Array.isArray(c.p2) ? c.p2[0] : c.p2) as Profile;
      return c.participant_one === userId ? p2.id : p1.id;
    });
    const rawOtherUsers = convs.map((c) => {
      const p1 = normalizeProfile(
        (Array.isArray(c.p1) ? c.p1[0] : c.p1) as Profile
      );
      const p2 = normalizeProfile(
        (Array.isArray(c.p2) ? c.p2[0] : c.p2) as Profile
      );
      return c.participant_one === userId ? p2 : p1;
    });
    const [activityMap, mutualSet, hydratedOtherUsers] = await Promise.all([
      activityService.getActivityMap(otherUserIds, userId),
      activityService.getMutualFollowIds(userId, otherUserIds),
      restrictionService.attachRestrictions(rawOtherUsers),
    ]);
    const otherUserMap = new Map(hydratedOtherUsers.map((u) => [u.id, u]));

    return convs.map((c) => {
      const p1 = normalizeProfile(
        (Array.isArray(c.p1) ? c.p1[0] : c.p1) as Profile
      );
      const p2 = normalizeProfile(
        (Array.isArray(c.p2) ? c.p2[0] : c.p2) as Profile
      );
      const otherBase = c.participant_one === userId ? p2 : p1;
      const otherRaw = otherUserMap.get(otherBase.id) ?? otherBase;
      const otherUser: Profile = {
        ...otherRaw,
        is_mutual_follow: mutualSet.has(otherRaw.id),
        last_active_at: activityMap.get(otherRaw.id) ?? null,
      };
      const cid = c.id as string;
      return {
        id: cid,
        other_user: otherUser,
        last_message_at: c.last_message_at as string,
        last_message: lastMsgMap.get(cid) ?? null,
        unread_count: unreadMap.get(cid) ?? 0,
      };
    });
  },

  async getTotalUnreadCount(
    userId: string,
    sinceIso?: string | null
  ): Promise<number> {
    if (!isSupabaseConfigured) return 0;
    const supabase = getSupabaseClient();
    const { data: convs } = await supabase
      .from('conversations')
      .select('id')
      .or(`participant_one.eq.${userId},participant_two.eq.${userId}`);
    const ids = (convs ?? []).map((c) => c.id as string);
    if (ids.length === 0) return 0;

    let req = supabase
      .from('messages')
      .select('*', { count: 'exact', head: true })
      .in('conversation_id', ids)
      .neq('sender_id', userId)
      .eq('is_read', false);

    if (sinceIso) {
      req = req.gt('created_at', sinceIso);
    }

    const { count } = await req;
    return count ?? 0;
  },

  async checkDmAccess(
    currentUserId: string,
    targetUserId: string,
    myPrefs?: UserPreferences | null
  ): Promise<{ allowed: boolean; reason: string | null }> {
    const localCheck = checkLocalDmAccess(targetUserId, myPrefs);
    if (!localCheck.allowed) return localCheck;
    if (!isSupabaseConfigured || dmPrivacyRpcMissing || !currentUserId) {
      return { allowed: true, reason: null };
    }

    try {
      const supabase = getSupabaseClient();
      const { data, error } = await supabase.rpc('get_dm_access_status', {
        target_user_id: targetUserId,
      });

      if (error) {
        if (isMissingDmRpc(error.message)) {
          dmPrivacyRpcMissing = true;
        }
        return localCheck;
      }

      const payload = data as { allowed?: boolean; reason?: string | null } | null;
      if (payload && typeof payload.allowed === 'boolean') {
        return {
          allowed: payload.allowed,
          reason: payload.reason ?? null,
        };
      }
      return localCheck;
    } catch {
      return localCheck;
    }
  },

  async getDmAccessMap(
    currentUserId: string,
    targetIds: string[],
    myPrefs?: UserPreferences | null
  ): Promise<Map<string, { allowed: boolean; reason: string | null }>> {
    const map = new Map<string, { allowed: boolean; reason: string | null }>();
    const uniqueIds = Array.from(
      new Set(targetIds.filter((id) => Boolean(id) && id !== currentUserId))
    );
    if (uniqueIds.length === 0) return map;

    for (const id of uniqueIds) {
      map.set(id, checkLocalDmAccess(id, myPrefs));
    }

    if (!isSupabaseConfigured || dmPrivacyRpcMissing || !currentUserId) {
      return map;
    }

    try {
      const supabase = getSupabaseClient();
      const { data, error } = await supabase.rpc('get_dm_access_map', {
        target_ids: uniqueIds,
      });

      if (error) {
        if (isMissingDmRpc(error.message)) {
          dmPrivacyRpcMissing = true;
        }
        return map;
      }

      for (const row of (data ?? []) as Array<{
        user_id: string;
        allowed: boolean;
        blocked_by_me: boolean;
        blocked_by_other: boolean;
      }>) {
        if (!row.user_id) continue;
        if (row.blocked_by_me) {
          map.set(row.user_id, checkLocalDmAccess(row.user_id, myPrefs));
        } else if (row.blocked_by_other) {
          map.set(row.user_id, {
            allowed: false,
            reason: 'Користувач обмежив доступ до особистих повідомлень.',
          });
        } else {
          map.set(row.user_id, {
            allowed: Boolean(row.allowed),
            reason: row.allowed
              ? null
              : 'Особисті повідомлення з цим користувачем обмежено.',
          });
        }
      }
      return map;
    } catch {
      return map;
    }
  },

  async getOrCreateConversation(
    currentUserId: string,
    otherUserId: string,
    myPrefs?: UserPreferences | null
  ): Promise<string> {
    if (currentUserId === otherUserId) {
      throw new Error('Неможливо створити діалог із самим собою.');
    }

    const [p1, p2] =
      currentUserId < otherUserId
        ? [currentUserId, otherUserId]
        : [otherUserId, currentUserId];

    const supabase = getSupabaseClient();
    const { data: existing } = await supabase
      .from('conversations')
      .select('id')
      .eq('participant_one', p1)
      .eq('participant_two', p2)
      .maybeSingle();

    if (existing) return existing.id as string;

    const access = await this.checkDmAccess(currentUserId, otherUserId, myPrefs);
    if (!access.allowed) {
      throw new Error(
        access.reason ||
          'Особисті повідомлення з цим користувачем обмежено налаштуваннями приватності.'
      );
    }

    const { data, error } = await supabase
      .from('conversations')
      .insert({ participant_one: p1, participant_two: p2 })
      .select('id')
      .single();

    if (error) throw new Error(translateDmError(error.message));
    return data.id as string;
  },

  async getMessages(conversationId: string): Promise<MessageItem[]> {
    if (!isSupabaseConfigured) return [];

    const supabase = getSupabaseClient();
    const { data, error } = await supabase
      .from('messages')
      .select('*')
      .eq('conversation_id', conversationId)
      .order('created_at', { ascending: true });

    if (error) throw new Error(error.message);
    return (data ?? []) as MessageItem[];
  },

  async sendMessage(
    conversationId: string,
    senderId: string,
    content: string,
    replyToId?: string | null,
    sticker?: { id: string; url: string } | null
  ): Promise<MessageItem> {
    const trimmed = content.trim();
    const hasSticker = Boolean(sticker?.id && sticker?.url);
    if (!trimmed && !hasSticker) {
      throw new Error('Повідомлення не може бути порожнім.');
    }
    if (trimmed.length > 2000) {
      throw new Error('Повідомлення може містити до 2000 символів.');
    }

    const supabase = getSupabaseClient();
    const insertPayload: Record<string, unknown> = {
      conversation_id: conversationId,
      sender_id: senderId,
      content: trimmed,
    };
    if (replyToId) {
      insertPayload.reply_to_id = replyToId;
    }
    if (hasSticker && sticker) {
      insertPayload.sticker_id = sticker.id;
      insertPayload.sticker_url = sticker.url;
    }

    let { data, error } = await supabase
      .from('messages')
      .insert(insertPayload)
      .select('*')
      .single();

    // Безпечний фолбек, якщо reply_to_id ще не доданий у БД
    if (error && replyToId && /reply_to_id/i.test(error.message)) {
      const retryPayload: Record<string, unknown> = {
        conversation_id: conversationId,
        sender_id: senderId,
        content: trimmed,
      };
      if (hasSticker && sticker) {
        retryPayload.sticker_id = sticker.id;
        retryPayload.sticker_url = sticker.url;
      }
      const retry = await supabase
        .from('messages')
        .insert(retryPayload)
        .select('*')
        .single();
      data = retry.data;
      error = retry.error;
    }

    if (error && hasSticker && /sticker_id|sticker_url/i.test(error.message)) {
      throw new Error(
        'Стікери в повідомленнях стануть доступними після оновлення бази даних (supabase/schema.sql).'
      );
    }

    if (error) throw new Error(translateDmError(error.message));
    return data as MessageItem;
  },

  async editMessage(
    messageId: string,
    senderId: string,
    content: string
  ): Promise<MessageItem> {
    const trimmed = content.trim();
    if (!trimmed || trimmed.length > 2000) {
      throw new Error('Повідомлення має містити від 1 до 2000 символів.');
    }

    const supabase = getSupabaseClient();
    const { data, error } = await supabase
      .from('messages')
      .update({
        content: trimmed,
        edited_at: new Date().toISOString(),
      })
      .eq('id', messageId)
      .eq('sender_id', senderId)
      .select('*')
      .single();

    if (error) throw new Error(error.message);
    return data as MessageItem;
  },

  async deleteMessage(messageId: string, senderId: string): Promise<void> {
    if (!isSupabaseConfigured) return;
    const supabase = getSupabaseClient();
    const { error } = await supabase
      .from('messages')
      .delete()
      .eq('id', messageId)
      .eq('sender_id', senderId);

    if (error) throw new Error(error.message);
  },

  async markConversationRead(
    conversationId: string,
    viewerId: string
  ): Promise<void> {
    if (!isSupabaseConfigured) return;
    const supabase = getSupabaseClient();
    await supabase
      .from('messages')
      .update({ is_read: true })
      .eq('conversation_id', conversationId)
      .neq('sender_id', viewerId)
      .eq('is_read', false);
  },

  async getConversationReactions(
    conversationId: string
  ): Promise<MessageReaction[]> {
    if (!isSupabaseConfigured || reactionsTableMissing) {
      return loadFallbackReactions(conversationId);
    }

    const supabase = getSupabaseClient();
    const { data, error } = await supabase
      .from('message_reactions')
      .select('*')
      .eq('conversation_id', conversationId)
      .order('created_at', { ascending: true });

    if (error) {
      if (isMissingReactionsTable(error.message)) {
        reactionsTableMissing = true;
        return loadFallbackReactions(conversationId);
      }
      return [];
    }

    return (data ?? []) as MessageReaction[];
  },

  async toggleReaction(
    conversationId: string,
    messageId: string,
    userId: string,
    emoji: string
  ): Promise<{ mode: 'added' | 'updated' | 'removed'; reaction?: MessageReaction }> {
    if (!isSupabaseConfigured || reactionsTableMissing) {
      const before = loadFallbackReactions(conversationId).find(
        (r) => r.message_id === messageId && r.user_id === userId
      );
      const after = toggleFallbackReaction(
        conversationId,
        messageId,
        userId,
        emoji
      );
      const next = after.find(
        (r) => r.message_id === messageId && r.user_id === userId
      );
      if (!next) return { mode: 'removed' };
      return {
        mode: before ? 'updated' : 'added',
        reaction: next,
      };
    }

    const supabase = getSupabaseClient();
    const { data: existing, error: fetchErr } = await supabase
      .from('message_reactions')
      .select('*')
      .eq('message_id', messageId)
      .eq('user_id', userId)
      .maybeSingle();

    if (fetchErr) {
      if (isMissingReactionsTable(fetchErr.message)) {
        reactionsTableMissing = true;
        const after = toggleFallbackReaction(
          conversationId,
          messageId,
          userId,
          emoji
        );
        const next = after.find(
          (r) => r.message_id === messageId && r.user_id === userId
        );
        return next ? { mode: 'added', reaction: next } : { mode: 'removed' };
      }
      throw new Error(fetchErr.message);
    }

    if (existing) {
      if (existing.emoji === emoji) {
        const { error: delErr } = await supabase
          .from('message_reactions')
          .delete()
          .eq('id', existing.id)
          .eq('user_id', userId);
        if (delErr) throw new Error(delErr.message);
        return { mode: 'removed', reaction: existing as MessageReaction };
      }

      const { data: updated, error: updErr } = await supabase
        .from('message_reactions')
        .update({ emoji })
        .eq('id', existing.id)
        .eq('user_id', userId)
        .select('*')
        .single();
      if (updErr) throw new Error(updErr.message);
      return { mode: 'updated', reaction: updated as MessageReaction };
    }

    const { data: inserted, error: insErr } = await supabase
      .from('message_reactions')
      .insert({
        conversation_id: conversationId,
        message_id: messageId,
        user_id: userId,
        emoji,
      })
      .select('*')
      .single();

    if (insErr) throw new Error(insErr.message);
    return { mode: 'added', reaction: inserted as MessageReaction };
  },

  subscribeToConversation(
    conversationId: string,
    handlers: {
      onInsert: (msg: MessageItem) => void;
      onUpdate: (msg: MessageItem) => void;
      onDelete: (messageId: string) => void;
    }
  ): () => void {
    if (!isSupabaseConfigured) return () => {};

    const supabase = getSupabaseClient();
    const channel = supabase
      .channel(`dm:${conversationId}:${++dmSubSeq}`)
      .on(
        'postgres_changes',
        {
          event: 'INSERT',
          schema: 'public',
          table: 'messages',
          filter: `conversation_id=eq.${conversationId}`,
        },
        (payload) => {
          handlers.onInsert(payload.new as MessageItem);
        }
      )
      .on(
        'postgres_changes',
        {
          event: 'UPDATE',
          schema: 'public',
          table: 'messages',
          filter: `conversation_id=eq.${conversationId}`,
        },
        (payload) => {
          handlers.onUpdate(payload.new as MessageItem);
        }
      )
      .on(
        'postgres_changes',
        {
          event: 'DELETE',
          schema: 'public',
          table: 'messages',
          filter: `conversation_id=eq.${conversationId}`,
        },
        (payload) => {
          const oldRow = payload.old as { id?: string } | undefined;
          if (oldRow?.id) {
            handlers.onDelete(oldRow.id);
          }
        }
      )
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  },

  subscribeToReactions(
    conversationId: string,
    handlers: {
      onUpsert: (reaction: MessageReaction) => void;
      onDelete: (reactionId: string) => void;
    }
  ): () => void {
    if (!isSupabaseConfigured || reactionsTableMissing) return () => {};

    const supabase = getSupabaseClient();
    const channel = supabase
      .channel(`dm-react:${conversationId}:${++dmSubSeq}`)
      .on(
        'postgres_changes',
        {
          event: 'INSERT',
          schema: 'public',
          table: 'message_reactions',
          filter: `conversation_id=eq.${conversationId}`,
        },
        (payload) => {
          handlers.onUpsert(payload.new as MessageReaction);
        }
      )
      .on(
        'postgres_changes',
        {
          event: 'UPDATE',
          schema: 'public',
          table: 'message_reactions',
          filter: `conversation_id=eq.${conversationId}`,
        },
        (payload) => {
          handlers.onUpsert(payload.new as MessageReaction);
        }
      )
      .on(
        'postgres_changes',
        {
          event: 'DELETE',
          schema: 'public',
          table: 'message_reactions',
          filter: `conversation_id=eq.${conversationId}`,
        },
        (payload) => {
          const oldRow = payload.old as { id?: string } | undefined;
          if (oldRow?.id) {
            handlers.onDelete(oldRow.id);
          }
        }
      )
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  },

  subscribeToUserMessages(
    userId: string,
    onMessageEvent: (msg: MessageItem | null, eventType: string) => void
  ): () => void {
    if (!isSupabaseConfigured) return () => {};

    const supabase = getSupabaseClient();
    const channel = supabase
      .channel(`dm-user:${userId}:${++dmSubSeq}`)
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'messages',
        },
        (payload) => {
          if (payload.eventType === 'DELETE') {
            onMessageEvent(null, 'DELETE');
          } else {
            onMessageEvent(payload.new as MessageItem, payload.eventType);
          }
        }
      )
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'conversations',
        },
        () => {
          onMessageEvent(null, 'CONVERSATION');
        }
      )
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  },
};
