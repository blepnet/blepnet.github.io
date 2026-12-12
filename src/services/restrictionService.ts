import type { Profile, UserStatus } from '../types';
import { getSupabaseClient, isSupabaseConfigured } from './supabaseClient';

export interface UserRestrictionState {
  status: UserStatus;
  muted_until: string | null;
}

let restrictionsTableMissing = false;
let restrictionSubSeq = 0;

function isMissingRestrictionsTable(message: string): boolean {
  const lower = message.toLowerCase();
  return (
    lower.includes('user_restrictions') &&
    (lower.includes('does not exist') ||
      lower.includes('schema cache') ||
      lower.includes('42p01') ||
      lower.includes('pgrst205'))
  );
}

function normalizeStatus(raw: unknown): UserStatus {
  if (raw === 'banned' || raw === 'muted') return raw;
  return 'active';
}

function normalizeState(
  rawStatus: unknown,
  rawMutedUntil: unknown
): UserRestrictionState {
  const status = normalizeStatus(rawStatus);
  const muted_until =
    status === 'muted' && typeof rawMutedUntil === 'string' && rawMutedUntil
      ? rawMutedUntil
      : null;
  return { status, muted_until };
}

export const restrictionService = {
  isTableAvailable(): boolean {
    return !restrictionsTableMissing;
  },

  async getRestriction(userId: string): Promise<UserRestrictionState | null> {
    if (!isSupabaseConfigured || !userId || restrictionsTableMissing) {
      return null;
    }

    const supabase = getSupabaseClient();
    const { data, error } = await supabase
      .from('user_restrictions')
      .select('user_id, status, muted_until')
      .eq('user_id', userId)
      .maybeSingle();

    if (error) {
      if (isMissingRestrictionsTable(error.message)) {
        restrictionsTableMissing = true;
        return null;
      }
      return null;
    }

    if (!data) {
      return { status: 'active', muted_until: null };
    }

    return normalizeState(data.status, data.muted_until);
  },

  async getRestrictionsMap(
    userIds: string[]
  ): Promise<Map<string, UserRestrictionState> | null> {
    if (!isSupabaseConfigured || restrictionsTableMissing) {
      return null;
    }

    const uniqueIds = Array.from(new Set(userIds.filter(Boolean)));
    const result = new Map<string, UserRestrictionState>();
    if (uniqueIds.length === 0) return result;

    const supabase = getSupabaseClient();
    const { data, error } = await supabase
      .from('user_restrictions')
      .select('user_id, status, muted_until')
      .in('user_id', uniqueIds);

    if (error) {
      if (isMissingRestrictionsTable(error.message)) {
        restrictionsTableMissing = true;
        return null;
      }
      return null;
    }

    for (const row of data ?? []) {
      const uid = row.user_id as string;
      if (!uid) continue;
      result.set(uid, normalizeState(row.status, row.muted_until));
    }
    return result;
  },

  async attachRestrictions(profiles: Profile[]): Promise<Profile[]> {
    if (
      !isSupabaseConfigured ||
      profiles.length === 0 ||
      restrictionsTableMissing
    ) {
      return profiles;
    }

    const map = await this.getRestrictionsMap(profiles.map((p) => p.id));
    if (!map) return profiles;

    return profiles.map((profile) => {
      const rec = map.get(profile.id);
      if (!rec) {
        return {
          ...profile,
          status: 'active',
          muted_until: null,
        };
      }
      return {
        ...profile,
        status: rec.status,
        muted_until: rec.muted_until,
      };
    });
  },

  async attachRestriction(profile: Profile): Promise<Profile> {
    const [hydrated] = await this.attachRestrictions([profile]);
    return hydrated ?? profile;
  },

  async getRestrictedUserIds(): Promise<string[] | null> {
    if (!isSupabaseConfigured || restrictionsTableMissing) {
      return null;
    }

    const supabase = getSupabaseClient();
    const nowIso = new Date().toISOString();
    const { data, error } = await supabase
      .from('user_restrictions')
      .select('user_id')
      .or(
        `status.eq.banned,and(status.eq.muted,muted_until.is.null),and(status.eq.muted,muted_until.gt.${nowIso})`
      )
      .order('updated_at', { ascending: false })
      .limit(200);

    if (error) {
      if (isMissingRestrictionsTable(error.message)) {
        restrictionsTableMissing = true;
        return null;
      }
      throw new Error(error.message);
    }

    return (data ?? []).map((row) => row.user_id as string).filter(Boolean);
  },

  async setUserRestriction(
    targetUserId: string,
    status: UserStatus,
    mutedUntil: string | null
  ): Promise<UserRestrictionState | null> {
    if (!isSupabaseConfigured || restrictionsTableMissing) {
      return null;
    }

    const normalized = normalizeState(status, mutedUntil);
    const supabase = getSupabaseClient();
    const { error } = await supabase.from('user_restrictions').upsert(
      {
        user_id: targetUserId,
        status: normalized.status,
        muted_until: normalized.muted_until,
        updated_at: new Date().toISOString(),
      },
      { onConflict: 'user_id' }
    );

    if (error) {
      if (isMissingRestrictionsTable(error.message)) {
        restrictionsTableMissing = true;
        return null;
      }
      throw new Error(error.message);
    }

    return normalized;
  },

  subscribeToUserRestriction(
    userId: string,
    onChange: (next: UserRestrictionState) => void
  ): () => void {
    if (!isSupabaseConfigured || !userId || restrictionsTableMissing) {
      return () => {};
    }

    const supabase = getSupabaseClient();
    const channel = supabase
      .channel(`user-restrictions:${userId}:${++restrictionSubSeq}`)
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'user_restrictions',
          filter: `user_id=eq.${userId}`,
        },
        (payload) => {
          if (payload.eventType === 'DELETE') {
            onChange({ status: 'active', muted_until: null });
            return;
          }
          const row = payload.new as Record<string, unknown> | null;
          if (!row) return;
          onChange(normalizeState(row.status, row.muted_until));
        }
      )
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  },
};
