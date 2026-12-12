import type { Profile, ProfileLink, UserRole, UserStatus } from '../types';
import { resolveBannerId } from '../utils/bannerPresets';
import {
  DISPLAY_NAME_MAX_LENGTH,
  isValidUsername,
  normalizeUsername,
  sanitizeExternalUrl,
} from '../utils/textHelpers';
import { activityService } from './activityService';
import { restrictionService } from './restrictionService';
import { storageService } from './storageService';
import { getSupabaseClient, isSupabaseConfigured } from './supabaseClient';

function normalizeProfile(row: Profile): Profile {
  return {
    ...row,
    banner_color: resolveBannerId(row.banner_color),
  };
}

function formatProfileSaveError(message: string): string {
  if (/operator does not exist.*text\s*<\s*integer/i.test(message)) {
    return 'База даних потребує оновлення схеми (profiles.banner_color). Виконайте оновлений SQL-скрипт supabase/schema.sql у Supabase SQL Editor.';
  }
  return message;
}

export const profileService = {
  async isUsernameAvailable(
    username: string,
    excludeUserId: string
  ): Promise<boolean> {
    const clean = normalizeUsername(username);
    if (!isValidUsername(clean) || !isSupabaseConfigured) return false;

    const supabase = getSupabaseClient();
    const { data, error } = await supabase
      .from('profiles')
      .select('id')
      .eq('username', clean)
      .neq('id', excludeUserId)
      .maybeSingle();

    if (error) return false;
    return !data;
  },

  async getProfileByUsername(
    username: string,
    viewerId: string | null
  ): Promise<Profile | null> {
    if (!isSupabaseConfigured) return null;
    const clean = normalizeUsername(username);

    const supabase = getSupabaseClient();
    const { data: profile, error } = await supabase
      .from('profiles')
      .select('*')
      .eq('username', clean)
      .maybeSingle();

    if (error) throw new Error(error.message);
    if (!profile) return null;

    const [
      { count: followersCount },
      { count: followingCount },
      followCheck,
      mutualIds,
      activityMap,
      hydratedProfile,
    ] = await Promise.all([
      supabase
        .from('follows')
        .select('*', { count: 'exact', head: true })
        .eq('following_id', profile.id),
      supabase
        .from('follows')
        .select('*', { count: 'exact', head: true })
        .eq('follower_id', profile.id),
      viewerId && viewerId !== profile.id
        ? supabase
            .from('follows')
            .select('follower_id')
            .eq('follower_id', viewerId)
            .eq('following_id', profile.id)
            .maybeSingle()
        : Promise.resolve({ data: null }),
      activityService.getMutualFollowIds(viewerId, [profile.id]),
      activityService.getActivityMap([profile.id], viewerId),
      restrictionService.attachRestriction(normalizeProfile(profile as Profile)),
    ]);

    return {
      ...hydratedProfile,
      followers_count: followersCount ?? 0,
      following_count: followingCount ?? 0,
      is_following: Boolean(followCheck.data),
      is_mutual_follow: mutualIds.has(profile.id),
      last_active_at: activityMap.get(profile.id) ?? null,
    };
  },

  async updateMyProfile(
    userId: string,
    payload: {
      display_name: string;
      bio: string;
      links: ProfileLink[];
      banner_color: number | string | null | undefined;
      birthday: string | null;
      interests: string[];
      show_owner_badge?: boolean;
      avatarFile?: File | null;
    }
  ): Promise<Profile> {
    const cleanDisplay = payload.display_name.trim();
    if (!cleanDisplay || cleanDisplay.length > DISPLAY_NAME_MAX_LENGTH) {
      throw new Error(
        `Ім’я має містити від 1 до ${DISPLAY_NAME_MAX_LENGTH} символів.`
      );
    }
    const cleanBio = payload.bio.trim().slice(0, 200);
    const cleanLinks = payload.links
      .map((l) => {
        const safeUrl = sanitizeExternalUrl(l.url);
        const label = l.label.trim().slice(0, 30);
        if (!safeUrl || !label) return null;
        return { label, url: safeUrl };
      })
      .filter((x): x is ProfileLink => x !== null)
      .slice(0, 5);

    const cleanInterests = Array.from(
      new Set(
        payload.interests
          .map((i) => i.trim().toLowerCase().replace(/^#/, ''))
          .filter(Boolean)
      )
    ).slice(0, 12);

    const supabase = getSupabaseClient();

    let previousAvatarUrl: string | null = null;
    let uploadedAvatarUrl: string | undefined;
    let uploadedAvatarPath: string | undefined;

    if (payload.avatarFile) {
      const { data: prevProfile } = await supabase
        .from('profiles')
        .select('avatar_url')
        .eq('id', userId)
        .maybeSingle();
      previousAvatarUrl = (prevProfile?.avatar_url as string | null) ?? null;

      const uploaded = await storageService.uploadImage(
        'avatars',
        userId,
        payload.avatarFile,
        512
      );
      uploadedAvatarUrl = uploaded.url;
      uploadedAvatarPath = uploaded.path;
    }

    const numericBannerId = resolveBannerId(payload.banner_color);

    const updateData: Record<string, unknown> = {
      display_name: cleanDisplay,
      bio: cleanBio,
      links: cleanLinks,
      banner_color: numericBannerId,
      birthday: payload.birthday ? payload.birthday : null,
      interests: cleanInterests,
    };
    if (uploadedAvatarUrl) {
      updateData.avatar_url = uploadedAvatarUrl;
    }
    if (typeof payload.show_owner_badge === 'boolean') {
      updateData.show_owner_badge = payload.show_owner_badge;
    }

    let { data, error } = await supabase
      .from('profiles')
      .update(updateData)
      .eq('id', userId)
      .select('*')
      .single();

    if (
      error &&
      typeof payload.birthday === 'string' &&
      payload.birthday.startsWith('--') &&
      /date|invalid input syntax/i.test(error.message)
    ) {
      const retryData = {
        ...updateData,
        birthday: payload.birthday.replace(/^--/, '0004-'),
      };
      const retry = await supabase
        .from('profiles')
        .update(retryData)
        .eq('id', userId)
        .select('*')
        .single();
      data = retry.data;
      error = retry.error;
    }

    if (error) {
      if (uploadedAvatarPath) {
        await storageService
          .deleteImage('avatars', uploadedAvatarPath)
          .catch(() => {});
      }
      throw new Error(formatProfileSaveError(error.message));
    }

    if (uploadedAvatarPath && previousAvatarUrl) {
      const oldPath = storageService.extractStoragePath(
        'avatars',
        previousAvatarUrl
      );
      if (oldPath && oldPath !== uploadedAvatarPath) {
        await storageService.deleteImage('avatars', oldPath).catch(() => {});
      }
    }

    return restrictionService.attachRestriction(normalizeProfile(data as Profile));
  },

  async toggleFollow(
    followerId: string,
    targetUserId: string,
    currentlyFollowing: boolean
  ): Promise<boolean> {
    if (followerId === targetUserId || !isSupabaseConfigured) return false;

    const supabase = getSupabaseClient();
    if (currentlyFollowing) {
      const { error } = await supabase
        .from('follows')
        .delete()
        .eq('follower_id', followerId)
        .eq('following_id', targetUserId);
      if (error) throw new Error(error.message);
      return false;
    } else {
      const { error } = await supabase
        .from('follows')
        .insert({ follower_id: followerId, following_id: targetUserId });
      if (error) throw new Error(error.message);
      return true;
    }
  },

  async searchProfiles(query: string, limit = 12): Promise<Profile[]> {
    if (!isSupabaseConfigured) return [];
    const raw = query.trim();
    const isHandleSearch = raw.startsWith('@');
    const q = raw
      .replace(/^@+/, '')
      .toLowerCase()
      .replace(/[,()*%\\]/g, '');

    const supabase = getSupabaseClient();
    let req = supabase
      .from('profiles')
      .select('*')
      .eq('onboarding_completed', true)
      .order('created_at', { ascending: false })
      .limit(limit);

    if (q) {
      if (isHandleSearch) {
        req = req.ilike('username', `%${q}%`);
      } else {
        req = req.or(`username.ilike.%${q}%,display_name.ilike.%${q}%`);
      }
    }

    const { data, error } = await req;
    if (error) throw new Error(error.message);
    return restrictionService.attachRestrictions(
      ((data ?? []) as Profile[]).map(normalizeProfile)
    );
  },

  async getFollowers(userId: string): Promise<Profile[]> {
    if (!isSupabaseConfigured || !userId) return [];
    const supabase = getSupabaseClient();
    const { data: followRows, error: followErr } = await supabase
      .from('follows')
      .select('follower_id, created_at')
      .eq('following_id', userId)
      .order('created_at', { ascending: false })
      .limit(150);

    if (followErr) throw new Error(followErr.message);
    const ids = (followRows ?? []).map((r) => r.follower_id as string);
    if (ids.length === 0) return [];

    const { data: profilesData, error: profErr } = await supabase
      .from('profiles')
      .select('*')
      .in('id', ids);

    if (profErr) throw new Error(profErr.message);
    const hydrated = await restrictionService.attachRestrictions(
      ((profilesData ?? []) as Profile[]).map(normalizeProfile)
    );
    const map = new Map(hydrated.map((p) => [p.id, p]));
    return ids.map((id) => map.get(id)).filter((p): p is Profile => Boolean(p));
  },

  async getFollowing(userId: string): Promise<Profile[]> {
    if (!isSupabaseConfigured || !userId) return [];
    const supabase = getSupabaseClient();
    const { data: followRows, error: followErr } = await supabase
      .from('follows')
      .select('following_id, created_at')
      .eq('follower_id', userId)
      .order('created_at', { ascending: false })
      .limit(150);

    if (followErr) throw new Error(followErr.message);
    const ids = (followRows ?? []).map((r) => r.following_id as string);
    if (ids.length === 0) return [];

    const { data: profilesData, error: profErr } = await supabase
      .from('profiles')
      .select('*')
      .in('id', ids);

    if (profErr) throw new Error(profErr.message);
    const hydrated = await restrictionService.attachRestrictions(
      ((profilesData ?? []) as Profile[]).map(normalizeProfile)
    );
    const map = new Map(hydrated.map((p) => [p.id, p]));
    return ids.map((id) => map.get(id)).filter((p): p is Profile => Boolean(p));
  },

  async getProfilesForModeration(params: {
    filter: 'all' | 'restricted' | 'staff';
    query: string;
    limit?: number;
  }): Promise<Profile[]> {
    if (!isSupabaseConfigured) return [];
    const limit = params.limit ?? 30;
    const q = params.query
      .trim()
      .toLowerCase()
      .replace(/^@/, '')
      .replace(/[,()*%\\]/g, '');

    const supabase = getSupabaseClient();
    let req = supabase
      .from('profiles')
      .select('*')
      .order('created_at', { ascending: false })
      .limit(limit);

    if (params.filter === 'restricted') {
      const restrictedIds = await restrictionService.getRestrictedUserIds();
      if (restrictedIds !== null) {
        if (restrictedIds.length === 0) return [];
        req = req.in('id', restrictedIds);
      } else {
        const nowIso = new Date().toISOString();
        req = req.or(`status.eq.banned,muted_until.gt.${nowIso}`);
      }
    } else if (params.filter === 'staff') {
      req = req.or('role.eq.owner,role.eq.moderator,is_verified.eq.true');
    }

    if (q) {
      req = req.or(`username.ilike.%${q}%,display_name.ilike.%${q}%`);
    }

    const { data, error } = await req;
    if (error) throw new Error(error.message);
    return restrictionService.attachRestrictions(
      ((data ?? []) as Profile[]).map(normalizeProfile)
    );
  },

  async moderateUser(
    actor: Profile,
    target: Profile,
    updates: {
      role?: UserRole;
      is_verified?: boolean;
      status?: UserStatus;
      muted_until?: string | null;
    }
  ): Promise<Profile> {
    if (actor.id === target.id) {
      throw new Error('Неможливо застосувати модерацію до власного акаунту.');
    }
    if (target.role === 'owner') {
      throw new Error('Власника спільноти не можна модерувати.');
    }
    if (updates.role === 'owner') {
      throw new Error('Роль власника неможливо видати.');
    }

    const isOwner = actor.role === 'owner';
    const isMod = actor.role === 'moderator';

    if (!isOwner && !isMod) {
      throw new Error('Недостатньо прав для модерації.');
    }

    if (!isOwner) {
      // Модератор може лише мутити / знімати мут у звичайних користувачів
      if (target.role !== 'user') {
        throw new Error(
          'Модератор може змінювати статус лише звичайних учасників.'
        );
      }
      if (
        updates.role !== undefined ||
        updates.is_verified !== undefined ||
        updates.status === 'banned'
      ) {
        throw new Error(
          'Призначати модераторів, верифікувати чи банити може лише власник.'
        );
      }
    }

    const hasRestrictionUpdate =
      updates.status !== undefined || updates.muted_until !== undefined;
    const profileUpdates: { role?: UserRole; is_verified?: boolean } = {};
    if (updates.role !== undefined) profileUpdates.role = updates.role;
    if (updates.is_verified !== undefined) {
      profileUpdates.is_verified = updates.is_verified;
    }

    const supabase = getSupabaseClient();

    if (hasRestrictionUpdate) {
      const nextStatus = updates.status ?? target.status;
      const nextMutedUntil =
        nextStatus === 'muted'
          ? updates.muted_until !== undefined
            ? updates.muted_until
            : target.muted_until
          : null;

      const applied = await restrictionService.setUserRestriction(
        target.id,
        nextStatus,
        nextMutedUntil
      );
      if (applied === null) {
        const { error: legacyErr } = await supabase
          .from('profiles')
          .update({
            status: nextStatus,
            muted_until: nextMutedUntil,
          })
          .eq('id', target.id);
        if (legacyErr) throw new Error(formatProfileSaveError(legacyErr.message));
      }
    }

    if (Object.keys(profileUpdates).length > 0) {
      const { error: profErr } = await supabase
        .from('profiles')
        .update(profileUpdates)
        .eq('id', target.id);
      if (profErr) throw new Error(formatProfileSaveError(profErr.message));
    }

    const { data: freshProfile, error: fetchErr } = await supabase
      .from('profiles')
      .select('*')
      .eq('id', target.id)
      .single();

    if (fetchErr) throw new Error(fetchErr.message);
    return restrictionService.attachRestriction(
      normalizeProfile(freshProfile as Profile)
    );
  },

  async getProfilesByIds(ids: string[]): Promise<Profile[]> {
    const uniqueIds = Array.from(new Set(ids.filter(Boolean)));
    if (!isSupabaseConfigured || uniqueIds.length === 0) return [];
    const supabase = getSupabaseClient();
    const { data, error } = await supabase
      .from('profiles')
      .select('*')
      .in('id', uniqueIds);
    if (error) return [];
    const hydrated = await restrictionService.attachRestrictions(
      ((data ?? []) as Profile[]).map(normalizeProfile)
    );
    const map = new Map<string, Profile>(hydrated.map((p) => [p.id, p]));
    return uniqueIds
      .map((id) => map.get(id))
      .filter((p): p is Profile => Boolean(p));
  },
};
