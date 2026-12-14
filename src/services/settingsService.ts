import {
  sanitizeUserPreferences,
  type UserPreferences,
} from '../utils/userSettings';
import { getSupabaseClient, isSupabaseConfigured } from './supabaseClient';

let settingsTableMissing = false;
let settingsSubSeq = 0;
const DM_SEEN_LOCAL_PREFIX = 'blepnet_dm_last_seen:';

function isMissingSettingsTable(message: string): boolean {
  const lower = message.toLowerCase();
  return (
    lower.includes('user_settings') &&
    (lower.includes('does not exist') ||
      lower.includes('schema cache') ||
      lower.includes('42p01') ||
      lower.includes('pgrst205'))
  );
}

function readLocalDmSeen(userId: string): string | null {
  try {
    return localStorage.getItem(`${DM_SEEN_LOCAL_PREFIX}${userId}`);
  } catch {
    return null;
  }
}

function writeLocalDmSeen(userId: string, iso: string): void {
  try {
    localStorage.setItem(`${DM_SEEN_LOCAL_PREFIX}${userId}`, iso);
  } catch {
    // ignore storage errors
  }
}

export interface RemoteUserSettings {
  preferences: UserPreferences | null;
  dmLastSeenAt: string | null;
  existsInDb: boolean;
}

export const settingsService = {
  async getUserSettings(userId: string): Promise<RemoteUserSettings> {
    const localSeen = readLocalDmSeen(userId);
    if (!isSupabaseConfigured || settingsTableMissing) {
      return { preferences: null, dmLastSeenAt: localSeen, existsInDb: false };
    }

    const supabase = getSupabaseClient();
    const { data, error } = await supabase
      .from('user_settings')
      .select('preferences, dm_last_seen_at')
      .eq('user_id', userId)
      .maybeSingle();

    if (error) {
      if (isMissingSettingsTable(error.message)) {
        settingsTableMissing = true;
      }
      return { preferences: null, dmLastSeenAt: localSeen, existsInDb: false };
    }

    if (!data) {
      return { preferences: null, dmLastSeenAt: localSeen, existsInDb: false };
    }

    const rawPrefs = data.preferences as Record<string, unknown> | null;
    const hasPrefs =
      Boolean(rawPrefs) &&
      typeof rawPrefs === 'object' &&
      Object.keys(rawPrefs!).length > 0;

    const dmLastSeenAt =
      (data.dm_last_seen_at as string | null) ?? localSeen ?? null;
    if (dmLastSeenAt) {
      writeLocalDmSeen(userId, dmLastSeenAt);
    }

    return {
      preferences: hasPrefs ? sanitizeUserPreferences(rawPrefs) : null,
      dmLastSeenAt,
      existsInDb: true,
    };
  },

  async saveUserPreferences(
    userId: string,
    prefs: UserPreferences
  ): Promise<void> {
    if (!isSupabaseConfigured || settingsTableMissing) return;

    const supabase = getSupabaseClient();
    const { error } = await supabase.from('user_settings').upsert(
      {
        user_id: userId,
        preferences: prefs,
        updated_at: new Date().toISOString(),
      },
      { onConflict: 'user_id' }
    );

    if (error && isMissingSettingsTable(error.message)) {
      settingsTableMissing = true;
    }
  },

  async markDmTabSeen(userId: string): Promise<string> {
    const nowIso = new Date().toISOString();
    writeLocalDmSeen(userId, nowIso);

    if (!isSupabaseConfigured || settingsTableMissing) {
      return nowIso;
    }

    const supabase = getSupabaseClient();
    const { error } = await supabase.from('user_settings').upsert(
      {
        user_id: userId,
        dm_last_seen_at: nowIso,
        updated_at: nowIso,
      },
      { onConflict: 'user_id' }
    );

    if (error && isMissingSettingsTable(error.message)) {
      settingsTableMissing = true;
    }
    return nowIso;
  },

  subscribeToUserSettings(
    userId: string,
    onUpdate: (next: {
      preferences?: UserPreferences;
      dmLastSeenAt?: string;
    }) => void
  ): () => void {
    if (!isSupabaseConfigured || settingsTableMissing) return () => {};
    const supabase = getSupabaseClient();

    const channel = supabase
      .channel(`user-settings:${userId}:${++settingsSubSeq}`)
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'user_settings',
          filter: `user_id=eq.${userId}`,
        },
        (payload) => {
          const row = payload.new as {
            preferences?: Record<string, unknown>;
            dm_last_seen_at?: string;
          };
          if (!row) return;
          const hasPrefs =
            Boolean(row.preferences) &&
            typeof row.preferences === 'object' &&
            Object.keys(row.preferences!).length > 0;
          if (row.dm_last_seen_at) {
            writeLocalDmSeen(userId, row.dm_last_seen_at);
          }
          onUpdate({
            preferences: hasPrefs
              ? sanitizeUserPreferences(row.preferences)
              : undefined,
            dmLastSeenAt: row.dm_last_seen_at,
          });
        }
      )
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  },
};
