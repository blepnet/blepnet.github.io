import type {
  Profile,
  StoryGroup,
  StoryItem,
  StoryViewerItem,
  StoryViewersResult,
} from '../types';
import { resolveBannerId } from '../utils/bannerPresets';
import { profileService } from './profileService';
import { restrictionService } from './restrictionService';
import { storageService } from './storageService';
import { getSupabaseClient, isSupabaseConfigured } from './supabaseClient';

const VIEWED_STORIES_KEY_PREFIX = 'blepnet_viewed_stories_v1';
const MAX_LOCAL_VIEWED_STORIES = 400;
const SEVEN_DAYS_MS = 7 * 24 * 60 * 60 * 1000;

let storyLikesTableMissing = false;
let storyViewersRpcMissing = false;

function isMissingStoryLikesTable(message: string): boolean {
  const lower = message.toLowerCase();
  return (
    lower.includes('story_likes') &&
    (lower.includes('does not exist') ||
      lower.includes('schema cache') ||
      lower.includes('42p01') ||
      lower.includes('pgrst205'))
  );
}

function isMissingStoryViewersRpc(message: string): boolean {
  const lower = message.toLowerCase();
  return (
    lower.includes('get_story_viewers') &&
    (lower.includes('does not exist') ||
      lower.includes('could not find the function') ||
      lower.includes('schema cache') ||
      lower.includes('42883') ||
      lower.includes('pgrst202'))
  );
}

function getLocalStorageKey(viewerId?: string | null): string {
  return `${VIEWED_STORIES_KEY_PREFIX}:${viewerId || 'guest'}`;
}

function readLocalViewedIds(viewerId?: string | null): Set<string> {
  if (typeof window === 'undefined') return new Set();
  try {
    const raw = window.localStorage.getItem(getLocalStorageKey(viewerId));
    if (!raw) return new Set();
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return new Set();
    return new Set(parsed.filter((id): id is string => typeof id === 'string'));
  } catch {
    return new Set();
  }
}

function markLocalViewedId(storyId: string, viewerId?: string | null): void {
  if (typeof window === 'undefined' || !storyId) return;
  try {
    const key = getLocalStorageKey(viewerId);
    const current = Array.from(readLocalViewedIds(viewerId));
    if (current.includes(storyId)) return;
    const next = [...current, storyId].slice(-MAX_LOCAL_VIEWED_STORIES);
    window.localStorage.setItem(key, JSON.stringify(next));
  } catch {
    // ignore quota errors
  }
}

async function fetchViewedStoryIds(
  storyIds: string[],
  viewerId?: string | null
): Promise<Set<string>> {
  const viewed = readLocalViewedIds(viewerId);
  if (!isSupabaseConfigured || !viewerId || storyIds.length === 0) {
    return viewed;
  }

  try {
    const supabase = getSupabaseClient();
    const { data, error } = await supabase
      .from('story_views')
      .select('story_id')
      .eq('viewer_id', viewerId)
      .in('story_id', storyIds);

    if (!error && data) {
      for (const row of data) {
        if (typeof row.story_id === 'string') {
          viewed.add(row.story_id);
        }
      }
    }
  } catch {
    // fallback to localStorage cache if story_views table is not deployed yet
  }

  return viewed;
}

async function fetchStoryLikesMeta(
  storyIds: string[],
  viewerId?: string | null
): Promise<{ counts: Map<string, number>; likedIds: Set<string> }> {
  const counts = new Map<string, number>();
  const likedIds = new Set<string>();

  if (!isSupabaseConfigured || storyLikesTableMissing || storyIds.length === 0) {
    return { counts, likedIds };
  }

  try {
    const supabase = getSupabaseClient();
    const { data, error } = await supabase
      .from('story_likes')
      .select('story_id, user_id')
      .in('story_id', storyIds);

    if (error) {
      if (isMissingStoryLikesTable(error.message)) {
        storyLikesTableMissing = true;
      }
      return { counts, likedIds };
    }

    for (const row of data ?? []) {
      const sid = row.story_id as string;
      const uid = row.user_id as string;
      if (!sid) continue;
      counts.set(sid, (counts.get(sid) ?? 0) + 1);
      if (viewerId && uid === viewerId) {
        likedIds.add(sid);
      }
    }
  } catch {
    // ignore fallback when table is not yet created
  }

  return { counts, likedIds };
}

export const storyService = {
  async getActiveStoryGroups(params?: {
    viewerId?: string | null;
    onlyFollowing?: boolean;
  }): Promise<StoryGroup[]> {
    if (!isSupabaseConfigured) return [];
    const nowIso = new Date().toISOString();
    const supabase = getSupabaseClient();

    let allowedAuthorIds: string[] | null = null;
    if (params?.onlyFollowing && params.viewerId) {
      const { data: followRows, error: followErr } = await supabase
        .from('follows')
        .select('following_id')
        .eq('follower_id', params.viewerId);
      if (followErr) throw new Error(followErr.message);
      allowedAuthorIds = [
        ...(followRows ?? []).map((f) => f.following_id as string),
        params.viewerId,
      ];
    }

    let query = supabase
      .from('stories')
      .select('*, author:profiles!stories_author_id_fkey(*)')
      .gt('expires_at', nowIso)
      .order('created_at', { ascending: true });

    if (allowedAuthorIds) {
      query = query.in('author_id', allowedAuthorIds);
    }

    const { data, error } = await query;
    if (error) throw new Error(error.message);

    const storyIds = (data ?? [])
      .map((r) => r.id as string)
      .filter(Boolean);

    const [viewedSet, likesMeta] = await Promise.all([
      fetchViewedStoryIds(storyIds, params?.viewerId),
      fetchStoryLikesMeta(storyIds, params?.viewerId),
    ]);

    const groupsMap = new Map<string, StoryGroup>();
    for (const row of data ?? []) {
      const authorRaw = (
        Array.isArray(row.author) ? row.author[0] : row.author
      ) as Profile;
      if (!authorRaw) continue;
      const author: Profile = {
        ...authorRaw,
        banner_color: resolveBannerId(authorRaw.banner_color),
      };
      const sid = row.id as string;
      const item: StoryItem = {
        id: sid,
        author_id: row.author_id as string,
        image_url: row.image_url as string,
        storage_path: row.storage_path as string | null,
        caption: (row.caption as string) ?? '',
        created_at: row.created_at as string,
        expires_at: row.expires_at as string,
        is_viewed: viewedSet.has(sid),
        likes_count: likesMeta.counts.get(sid) ?? 0,
        is_liked: likesMeta.likedIds.has(sid),
      };
      const existing = groupsMap.get(author.id);
      if (existing) {
        existing.stories.push(item);
        existing.has_unviewed = existing.stories.some((s) => !s.is_viewed);
      } else {
        groupsMap.set(author.id, {
          author,
          stories: [item],
          has_unviewed: !item.is_viewed,
        });
      }
    }

    const groups = Array.from(groupsMap.values());
    const hydratedAuthors = await restrictionService.attachRestrictions(
      groups.map((g) => g.author)
    );
    const authorMap = new Map(hydratedAuthors.map((a) => [a.id, a]));
    for (const group of groups) {
      group.author = authorMap.get(group.author.id) ?? group.author;
    }

    groups.sort((a, b) => {
      const aUnviewed = a.has_unviewed ? 1 : 0;
      const bUnviewed = b.has_unviewed ? 1 : 0;
      return bUnviewed - aUnviewed;
    });
    return groups;
  },

  async getUserStories(
    authorId: string,
    viewerId?: string | null
  ): Promise<StoryItem[]> {
    if (!isSupabaseConfigured) return [];
    const supabase = getSupabaseClient();
    const { data, error } = await supabase
      .from('stories')
      .select('*')
      .eq('author_id', authorId)
      .order('created_at', { ascending: false });

    if (error) throw new Error(error.message);
    const rows = data ?? [];
    const storyIds = rows.map((r) => r.id as string).filter(Boolean);

    const [viewedSet, likesMeta] = await Promise.all([
      fetchViewedStoryIds(storyIds, viewerId),
      fetchStoryLikesMeta(storyIds, viewerId),
    ]);

    return rows.map((row) => {
      const sid = row.id as string;
      return {
        id: sid,
        author_id: row.author_id as string,
        image_url: row.image_url as string,
        storage_path: row.storage_path as string | null,
        caption: (row.caption as string) ?? '',
        created_at: row.created_at as string,
        expires_at: row.expires_at as string,
        is_viewed: viewedSet.has(sid),
        likes_count: likesMeta.counts.get(sid) ?? 0,
        is_liked: likesMeta.likedIds.has(sid),
      };
    });
  },

  async markStoryViewed(
    storyId: string,
    viewerId?: string | null
  ): Promise<void> {
    if (!storyId) return;
    markLocalViewedId(storyId, viewerId);

    if (!isSupabaseConfigured || !viewerId) return;
    try {
      const supabase = getSupabaseClient();
      await supabase.from('story_views').upsert(
        {
          story_id: storyId,
          viewer_id: viewerId,
          viewed_at: new Date().toISOString(),
        },
        { onConflict: 'story_id,viewer_id', ignoreDuplicates: true }
      );
    } catch {
      // localStorage already recorded the view reliably
    }
  },

  async toggleStoryLike(
    storyId: string,
    userId: string,
    currentlyLiked: boolean
  ): Promise<boolean> {
    if (!isSupabaseConfigured || !userId || !storyId) return currentlyLiked;
    if (storyLikesTableMissing) {
      throw new Error('Лайки історій ще не активовані в базі даних.');
    }

    const supabase = getSupabaseClient();
    if (currentlyLiked) {
      const { error } = await supabase
        .from('story_likes')
        .delete()
        .eq('story_id', storyId)
        .eq('user_id', userId);
      if (error) {
        if (isMissingStoryLikesTable(error.message)) {
          storyLikesTableMissing = true;
          throw new Error('Лайки історій ще не активовані в базі даних.');
        }
        throw new Error(error.message);
      }
      return false;
    }

    const { error } = await supabase.from('story_likes').upsert(
      {
        story_id: storyId,
        user_id: userId,
      },
      { onConflict: 'story_id,user_id', ignoreDuplicates: true }
    );
    if (error) {
      if (isMissingStoryLikesTable(error.message)) {
        storyLikesTableMissing = true;
        throw new Error('Лайки історій ще не активовані в базі даних.');
      }
      throw new Error(error.message);
    }
    return true;
  },

  async getStoryViewers(
    storyId: string,
    authorId: string
  ): Promise<StoryViewersResult> {
    if (!isSupabaseConfigured || !storyId || !authorId) {
      return { totalCount: 0, filteredByFollows: false, viewers: [] };
    }

    const supabase = getSupabaseClient();

    if (!storyViewersRpcMissing) {
      try {
        const { data: rpcData, error: rpcError } = await supabase.rpc(
          'get_story_viewers',
          { target_story_id: storyId }
        );

        if (!rpcError && rpcData && typeof rpcData === 'object') {
          const payload = rpcData as {
            total_count?: number;
            filtered_by_follows?: boolean;
            viewers?: Array<{
              viewed_at?: string;
              viewer?: Profile | null;
            }>;
          };

          const mapped: StoryViewerItem[] = [];
          for (const item of payload.viewers ?? []) {
            if (!item?.viewer || !item.viewed_at) continue;
            mapped.push({
              viewer: {
                ...item.viewer,
                banner_color: resolveBannerId(item.viewer.banner_color),
              },
              viewed_at: item.viewed_at,
            });
          }

          const rawProfiles = mapped.map((item) => item.viewer);
          const hydratedProfiles =
            await restrictionService.attachRestrictions(rawProfiles);
          const profileMap = new Map(hydratedProfiles.map((p) => [p.id, p]));
          const hydratedMapped = mapped.map((item) => ({
            ...item,
            viewer: profileMap.get(item.viewer.id) ?? item.viewer,
          }));

          return {
            totalCount:
              typeof payload.total_count === 'number'
                ? payload.total_count
                : hydratedMapped.length,
            filteredByFollows: Boolean(payload.filtered_by_follows),
            viewers: hydratedMapped,
          };
        }

        if (rpcError) {
          if (isMissingStoryViewersRpc(rpcError.message)) {
            storyViewersRpcMissing = true;
          } else {
            throw new Error(rpcError.message);
          }
        }
      } catch (err) {
        if (
          err instanceof Error &&
          !isMissingStoryViewersRpc(err.message)
        ) {
          throw err;
        }
        storyViewersRpcMissing = true;
      }
    }

    const cutoffIso = new Date(Date.now() - SEVEN_DAYS_MS).toISOString();

    const { data: viewRows, error } = await supabase
      .from('story_views')
      .select('viewer_id, viewed_at')
      .eq('story_id', storyId)
      .neq('viewer_id', authorId)
      .gte('viewed_at', cutoffIso)
      .order('viewed_at', { ascending: false })
      .limit(2000);

    if (error) {
      throw new Error(error.message);
    }

    const rows = viewRows ?? [];
    if (rows.length === 0) {
      return { totalCount: 0, filteredByFollows: false, viewers: [] };
    }

    const viewerIds = Array.from(
      new Set(
        rows
          .map((r) => r.viewer_id as string)
          .filter((id) => Boolean(id) && id !== authorId)
      )
    );

    const profiles = await profileService.getProfilesByIds(viewerIds);
    const profileMap = new Map<string, Profile>(
      profiles.map((p) => [p.id, p])
    );

    const allViewers: StoryViewerItem[] = [];
    for (const row of rows) {
      const uid = row.viewer_id as string;
      const viewerProfile = profileMap.get(uid);
      if (!viewerProfile) continue;
      allViewers.push({
        viewer: viewerProfile,
        viewed_at: row.viewed_at as string,
      });
    }

    const totalCount = allViewers.length;
    if (totalCount <= 100) {
      return {
        totalCount,
        filteredByFollows: false,
        viewers: allViewers,
      };
    }

    const { data: followRows, error: followErr } = await supabase
      .from('follows')
      .select('follower_id, following_id')
      .or(`follower_id.eq.${authorId},following_id.eq.${authorId}`);

    if (followErr) {
      throw new Error(followErr.message);
    }

    const connectedIds = new Set<string>();
    for (const row of followRows ?? []) {
      const followerId = row.follower_id as string;
      const followingId = row.following_id as string;
      if (followerId === authorId && followingId) {
        connectedIds.add(followingId);
      }
      if (followingId === authorId && followerId) {
        connectedIds.add(followerId);
      }
    }

    return {
      totalCount,
      filteredByFollows: true,
      viewers: allViewers.filter((item) => connectedIds.has(item.viewer.id)),
    };
  },

  async createStory(params: {
    authorId: string;
    imageFile: File;
    caption: string;
  }): Promise<StoryItem> {
    const caption = params.caption.trim().slice(0, 140);
    const uploaded = await storageService.uploadImage(
      'stories',
      params.authorId,
      params.imageFile,
      1600
    );

    const supabase = getSupabaseClient();
    const { data, error } = await supabase
      .from('stories')
      .insert({
        author_id: params.authorId,
        image_url: uploaded.url,
        storage_path: uploaded.path,
        caption,
      })
      .select('*')
      .single();

    if (error) {
      await storageService.deleteImage('stories', uploaded.path);
      throw new Error(error.message);
    }

    return data as StoryItem;
  },

  async deleteStory(
    storyId: string,
    storagePath?: string | null,
    imageUrl?: string | null
  ): Promise<void> {
    if (!isSupabaseConfigured) return;
    const supabase = getSupabaseClient();

    const { data: storyRow } = await supabase
      .from('stories')
      .select('storage_path, image_url')
      .eq('id', storyId)
      .maybeSingle();

    const rawCandidates = [
      storyRow?.storage_path as string | null | undefined,
      storagePath,
      storageService.extractStoragePath(
        'stories',
        storyRow?.image_url as string | null | undefined
      ),
      storageService.extractStoragePath('stories', imageUrl),
    ];

    const normalizedPaths = Array.from(
      new Set(
        rawCandidates
          .filter((p): p is string => Boolean(p && p.trim()))
          .map((p) => p.trim().replace(/^\/+/, '').replace(/^stories\//, ''))
          .filter(Boolean)
      )
    );

    for (const path of normalizedPaths) {
      await storageService.deleteImage('stories', path);
    }

    const { error } = await supabase.from('stories').delete().eq('id', storyId);
    if (error) throw new Error(error.message);
  },
};
