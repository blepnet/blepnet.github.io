import { getSupabaseClient, isSupabaseConfigured } from './supabaseClient';

let activityTableMissing = false;
const lastPingAtByUser = new Map<string, number>();

function isMissingActivityTable(message: string): boolean {
  const lower = message.toLowerCase();
  return (
    lower.includes('user_activity') &&
    (lower.includes('does not exist') ||
      lower.includes('schema cache') ||
      lower.includes('42p01') ||
      lower.includes('pgrst205'))
  );
}

export type ActivityLabel =
  | 'у мережі'
  | 'був нещодавно'
  | 'упродовж місяця'
  | 'давно'
  | string;

export interface ActivityStatusInfo {
  label: ActivityLabel;
  isOnline: boolean;
}

export function formatActivityStatus(
  lastActiveAt: string | null | undefined,
  isMutual = false
): ActivityStatusInfo | null {
  if (!lastActiveAt) return null;
  const ts = new Date(lastActiveAt).getTime();
  if (!Number.isFinite(ts)) return null;

  const diffMs = Math.max(0, Date.now() - ts);
  const THREE_MINUTES = 3 * 60 * 1000;
  const SEVEN_DAYS = 7 * 24 * 60 * 60 * 1000;
  const THIRTY_DAYS = 30 * 24 * 60 * 60 * 1000;

  if (diffMs <= THREE_MINUTES) {
    return { label: 'у мережі', isOnline: true };
  }

  if (isMutual) {
    const diffSec = Math.floor(diffMs / 1000);
    const diffMin = Math.floor(diffSec / 60);
    const diffHours = Math.floor(diffMin / 60);
    const diffDays = Math.floor(diffHours / 24);

    if (diffSec < 60) {
      return { label: 'був(ла) щойно', isOnline: false };
    }
    if (diffMin < 60) {
      return { label: `був(ла) ${diffMin} хв тому`, isOnline: false };
    }
    if (diffHours < 24) {
      return { label: `був(ла) ${diffHours} год тому`, isOnline: false };
    }
    if (diffDays < 7) {
      return { label: `був(ла) ${diffDays} дн тому`, isOnline: false };
    }

    const d = new Date(ts);
    const nowYear = new Date().getFullYear();
    const dateStr = d.toLocaleDateString('uk-UA', {
      day: 'numeric',
      month: 'short',
      ...(d.getFullYear() !== nowYear ? { year: 'numeric' } : {}),
    });
    return { label: `був(ла) ${dateStr}`, isOnline: false };
  }

  if (diffMs <= SEVEN_DAYS) {
    return { label: 'був нещодавно', isOnline: false };
  }
  if (diffMs <= THIRTY_DAYS) {
    return { label: 'упродовж місяця', isOnline: false };
  }
  return { label: 'давно', isOnline: false };
}

export const activityService = {
  async touchActivity(userId: string, force = false): Promise<void> {
    if (!isSupabaseConfigured || activityTableMissing || !userId) return;

    const now = Date.now();
    const prev = lastPingAtByUser.get(userId) ?? 0;
    if (!force && now - prev < 30_000) return;
    lastPingAtByUser.set(userId, now);

    const supabase = getSupabaseClient();
    const { error } = await supabase.from('user_activity').upsert(
      {
        user_id: userId,
        last_active_at: new Date(now).toISOString(),
      },
      { onConflict: 'user_id' }
    );

    if (error && isMissingActivityTable(error.message)) {
      activityTableMissing = true;
    }
  },

  async getActivityMap(
    userIds: string[],
    viewerId: string | null
  ): Promise<Map<string, string>> {
    const result = new Map<string, string>();
    if (!isSupabaseConfigured || activityTableMissing || !viewerId) {
      return result;
    }

    const uniqueIds = Array.from(new Set(userIds.filter(Boolean)));
    if (uniqueIds.length === 0) return result;

    const supabase = getSupabaseClient();
    const { data, error } = await supabase
      .from('user_activity')
      .select('user_id, last_active_at')
      .in('user_id', uniqueIds);

    if (error) {
      if (isMissingActivityTable(error.message)) {
        activityTableMissing = true;
      }
      return result;
    }

    for (const row of data ?? []) {
      if (row.user_id && row.last_active_at) {
        result.set(row.user_id as string, row.last_active_at as string);
      }
    }
    return result;
  },

  async getMutualFollowIds(
    viewerId: string | null,
    targetIds: string[]
  ): Promise<Set<string>> {
    const mutual = new Set<string>();
    if (!isSupabaseConfigured || !viewerId) return mutual;

    const uniqueIds = Array.from(
      new Set(targetIds.filter((id) => Boolean(id) && id !== viewerId))
    );
    if (uniqueIds.length === 0) return mutual;

    const supabase = getSupabaseClient();
    const [followingRes, followersRes] = await Promise.all([
      supabase
        .from('follows')
        .select('following_id')
        .eq('follower_id', viewerId)
        .in('following_id', uniqueIds),
      supabase
        .from('follows')
        .select('follower_id')
        .eq('following_id', viewerId)
        .in('follower_id', uniqueIds),
    ]);

    if (followingRes.error || followersRes.error) {
      return mutual;
    }

    const followingSet = new Set(
      (followingRes.data ?? []).map((r) => r.following_id as string)
    );
    for (const r of followersRes.data ?? []) {
      const fid = r.follower_id as string;
      if (fid && followingSet.has(fid)) {
        mutual.add(fid);
      }
    }
    return mutual;
  },
};
