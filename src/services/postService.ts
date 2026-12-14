import type {
  CommentItem,
  CommentReaction,
  FeedItem,
  Post,
  PostImage,
  Profile,
  TrendingTag,
} from '../types';
import { resolveBannerId } from '../utils/bannerPresets';
import { extractHashtags } from '../utils/textHelpers';
import { restrictionService } from './restrictionService';
import { storageService } from './storageService';
import { getSupabaseClient, isSupabaseConfigured } from './supabaseClient';

export const PAGE_SIZE = 15;
const LOCAL_COMMENT_REACTIONS_KEY = 'blepnet_comment_reactions_fallback';
let commentReactionsTableMissing = false;
let commentSubSeq = 0;

function isMissingCommentReactionsTable(message: string): boolean {
  const lower = message.toLowerCase();
  return (
    lower.includes('comment_reactions') &&
    (lower.includes('does not exist') ||
      lower.includes('schema cache') ||
      lower.includes('42p01') ||
      lower.includes('pgrst205'))
  );
}

function loadFallbackCommentReactions(postId: string): CommentReaction[] {
  try {
    const raw = localStorage.getItem(LOCAL_COMMENT_REACTIONS_KEY);
    if (!raw) return [];
    const all = JSON.parse(raw) as CommentReaction[];
    return all.filter((r) => r.post_id === postId);
  } catch {
    return [];
  }
}

function toggleFallbackCommentReaction(
  postId: string,
  commentId: string,
  userId: string,
  emoji: string
): { mode: 'added' | 'removed'; reaction: CommentReaction } {
  const fallbackItem: CommentReaction = {
    id: `local-creact-${commentId}-${userId}-${emoji}`,
    post_id: postId,
    comment_id: commentId,
    user_id: userId,
    emoji,
    created_at: new Date().toISOString(),
  };
  try {
    const raw = localStorage.getItem(LOCAL_COMMENT_REACTIONS_KEY);
    const all: CommentReaction[] = raw ? JSON.parse(raw) : [];
    const idx = all.findIndex(
      (r) =>
        r.comment_id === commentId && r.user_id === userId && r.emoji === emoji
    );
    if (idx >= 0) {
      const removed = all[idx];
      all.splice(idx, 1);
      localStorage.setItem(
        LOCAL_COMMENT_REACTIONS_KEY,
        JSON.stringify(all.slice(-500))
      );
      return { mode: 'removed', reaction: removed };
    }
    all.push(fallbackItem);
    localStorage.setItem(
      LOCAL_COMMENT_REACTIONS_KEY,
      JSON.stringify(all.slice(-500))
    );
    return { mode: 'added', reaction: fallbackItem };
  } catch {
    return { mode: 'added', reaction: fallbackItem };
  }
}

export interface FetchFeedParams {
  tab: 'all' | 'following' | 'bookmarks' | 'user' | 'user_reposts';
  viewerId: string | null;
  targetUserId?: string;
  hashtag?: string | null;
  searchQuery?: string;
  page?: number;
  pageSize?: number;
}

export interface FetchFeedResult {
  items: FeedItem[];
  hasMore: boolean;
}

function normalizeProfile(p: Profile): Profile {
  return {
    ...p,
    banner_color: resolveBannerId(p.banner_color),
  };
}

export const postService = {
  async getFeed(params: FetchFeedParams): Promise<FetchFeedResult> {
    if (!isSupabaseConfigured) {
      return { items: [], hasMore: false };
    }

    const page = params.page ?? 0;
    const pageSize = params.pageSize ?? PAGE_SIZE;
    const supabase = getSupabaseClient();
    const from = page * pageSize;
    const to = from + pageSize - 1;

    // 1. Обране (приватний розділ)
    if (params.tab === 'bookmarks') {
      if (!params.viewerId) return { items: [], hasMore: false };
      const { data: bRows, error: bErr } = await supabase
        .from('bookmarks')
        .select('post_id, created_at')
        .eq('user_id', params.viewerId)
        .order('created_at', { ascending: false })
        .range(from, to + 1);

      if (bErr) throw new Error(bErr.message);
      const rows = bRows ?? [];
      const hasMore = rows.length > pageSize;
      const sliced = rows.slice(0, pageSize);
      const postIds = sliced.map((r) => r.post_id as string);
      if (postIds.length === 0) return { items: [], hasMore: false };

      const hydrated = await hydrateSupabasePostsByIds(postIds, params.viewerId);
      const postMap = new Map(hydrated.map((p) => [p.id, p]));
      const items: FeedItem[] = sliced
        .map((r): FeedItem | null => {
          const post = postMap.get(r.post_id as string);
          if (!post) return null;
          return {
            feed_key: `bm-${post.id}`,
            post,
            reposted_by: null,
            activity_at: r.created_at as string,
          };
        })
        .filter((x): x is FeedItem => x !== null);
      return { items, hasMore };
    }

    // 1.5 Репости конкретного користувача для профілю
    if (params.tab === 'user_reposts') {
      if (!params.targetUserId) return { items: [], hasMore: false };
      const { data: rRows, error: rErr } = await supabase
        .from('reposts')
        .select('id, post_id, user_id, created_at')
        .eq('user_id', params.targetUserId)
        .order('created_at', { ascending: false })
        .range(from, to + 1);

      if (rErr) throw new Error(rErr.message);
      const rows = rRows ?? [];
      const hasMore = rows.length > pageSize;
      const sliced = rows.slice(0, pageSize);
      const postIds = Array.from(new Set(sliced.map((r) => r.post_id as string)));
      if (postIds.length === 0) return { items: [], hasMore: false };

      const [hydrated, { data: reposterRow }] = await Promise.all([
        hydrateSupabasePostsByIds(postIds, params.viewerId),
        supabase
          .from('profiles')
          .select('*')
          .eq('id', params.targetUserId)
          .maybeSingle(),
      ]);

      const reposter = reposterRow
        ? await restrictionService.attachRestriction(
            normalizeProfile(reposterRow as Profile)
          )
        : null;
      const postMap = new Map(hydrated.map((p) => [p.id, p]));
      const items: FeedItem[] = sliced
        .map((r): FeedItem | null => {
          const post = postMap.get(r.post_id as string);
          if (!post) return null;
          return {
            feed_key: `profile-repost-${r.id}`,
            post,
            reposted_by: reposter,
            activity_at: r.created_at as string,
          };
        })
        .filter((x): x is FeedItem => x !== null);
      return { items, hasMore };
    }

    // 2. Стрічка «Підписки» (пости + бусти/репости підписок)
    if (params.tab === 'following') {
      if (!params.viewerId) return { items: [], hasMore: false };
      const { data: followRows, error: fErr } = await supabase
        .from('follows')
        .select('following_id')
        .eq('follower_id', params.viewerId);
      if (fErr) throw new Error(fErr.message);

      const followingIds = (followRows ?? []).map((f) => f.following_id as string);
      followingIds.push(params.viewerId);

      const [{ data: postsData, error: pErr }, { data: repostsData, error: rErr }] =
        await Promise.all([
          supabase
            .from('posts')
            .select('id, created_at')
            .in('author_id', followingIds)
            .order('created_at', { ascending: false })
            .limit((page + 1) * pageSize + 5),
          supabase
            .from('reposts')
            .select('id, post_id, user_id, created_at')
            .in('user_id', followingIds)
            .order('created_at', { ascending: false })
            .limit((page + 1) * pageSize + 5),
        ]);

      if (pErr) throw new Error(pErr.message);
      if (rErr) throw new Error(rErr.message);

      const reposterIds = Array.from(
        new Set((repostsData ?? []).map((r) => r.user_id as string))
      );
      const reposterMap = new Map<string, Profile>();
      if (reposterIds.length > 0) {
        const { data: repProfiles } = await supabase
          .from('profiles')
          .select('*')
          .in('id', reposterIds);
        const hydratedRep = await restrictionService.attachRestrictions(
          ((repProfiles ?? []) as Profile[]).map(normalizeProfile)
        );
        for (const prof of hydratedRep) {
          reposterMap.set(prof.id, prof);
        }
      }

      const timelineEntries: {
        feed_key: string;
        post_id: string;
        reposted_by: Profile | null;
        activity_at: string;
      }[] = [
        ...(postsData ?? []).map((p) => ({
          feed_key: `post-${p.id}`,
          post_id: p.id as string,
          reposted_by: null,
          activity_at: p.created_at as string,
        })),
        ...(repostsData ?? []).map((r) => ({
          feed_key: `repost-${r.id}`,
          post_id: r.post_id as string,
          reposted_by: reposterMap.get(r.user_id as string) ?? null,
          activity_at: r.created_at as string,
        })),
      ].sort((a, b) => b.activity_at.localeCompare(a.activity_at));

      const slice = timelineEntries.slice(from, from + pageSize + 1);
      const hasMore = slice.length > pageSize;
      const pageEntries = slice.slice(0, pageSize);
      const postIds = Array.from(new Set(pageEntries.map((e) => e.post_id)));
      const hydrated = await hydrateSupabasePostsByIds(postIds, params.viewerId);
      const postMap = new Map(hydrated.map((p) => [p.id, p]));

      const items: FeedItem[] = pageEntries
        .map((entry): FeedItem | null => {
          const post = postMap.get(entry.post_id);
          if (!post) return null;
          return {
            feed_key: entry.feed_key,
            post,
            reposted_by: entry.reposted_by,
            activity_at: entry.activity_at,
          };
        })
        .filter((x): x is FeedItem => x !== null);

      return { items, hasMore };
    }

    // 3. Загальна стрічка / Профіль / Хештег / Пошук
    let query = supabase
      .from('posts')
      .select('id, created_at')
      .order('created_at', { ascending: false });

    if (params.tab === 'user' && params.targetUserId) {
      query = query.eq('author_id', params.targetUserId);
    }
    if (params.hashtag) {
      query = query.contains('hashtags', [params.hashtag.toLowerCase()]);
    }
    if (params.searchQuery && params.searchQuery.trim()) {
      const escaped = params.searchQuery.trim().replace(/[\\%_]/g, '\\$&');
      query = query.ilike('content', `%${escaped}%`);
    }

    const { data: postIdsRows, error } = await query.range(from, to + 1);
    if (error) throw new Error(error.message);

    const rows = postIdsRows ?? [];
    const hasMore = rows.length > pageSize;
    const sliced = rows.slice(0, pageSize);
    const postIds = sliced.map((r) => r.id as string);

    if (postIds.length === 0) return { items: [], hasMore: false };

    const hydrated = await hydrateSupabasePostsByIds(postIds, params.viewerId);
    const postMap = new Map(hydrated.map((p) => [p.id, p]));

    const items: FeedItem[] = sliced
      .map((r): FeedItem | null => {
        const post = postMap.get(r.id as string);
        if (!post) return null;
        return {
          feed_key: `post-${post.id}`,
          post,
          reposted_by: null,
          activity_at: post.created_at,
        };
      })
      .filter((x): x is FeedItem => x !== null);

    return { items, hasMore };
  },

  async getPostById(postId: string, viewerId: string | null): Promise<Post | null> {
    if (!isSupabaseConfigured) return null;
    if (
      !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(
        postId.trim()
      )
    ) {
      return null;
    }
    const hydrated = await hydrateSupabasePostsByIds([postId], viewerId);
    return hydrated[0] ?? null;
  },

  async createPost(params: {
    authorId: string;
    content: string;
    images: File[];
    isSensitive: boolean;
  }): Promise<Post> {
    const trimmed = params.content.trim();
    if (!trimmed && params.images.length === 0) {
      throw new Error('Додайте текст або хоча б одне зображення.');
    }
    if (trimmed.length > 500) {
      throw new Error('Максимальна довжина поста — 500 символів.');
    }
    if (params.images.length > 5) {
      throw new Error('Можна прикріпити до 5 зображень.');
    }

    const hashtags = extractHashtags(trimmed);
    const uploadedImages: { url: string; path: string }[] = [];

    for (const file of params.images) {
      const uploaded = await storageService.uploadImage(
        'post-images',
        params.authorId,
        file,
        1600
      );
      uploadedImages.push(uploaded);
    }

    const supabase = getSupabaseClient();
    const { data: postRow, error: postErr } = await supabase
      .from('posts')
      .insert({
        author_id: params.authorId,
        content: trimmed,
        hashtags,
        is_sensitive: params.isSensitive,
      })
      .select('id')
      .single();

    if (postErr) {
      await Promise.all(
        uploadedImages.map((img) =>
          storageService.deleteImage('post-images', img.path)
        )
      );
      throw new Error(postErr.message);
    }

    if (uploadedImages.length > 0) {
      const { error: imgErr } = await supabase.from('post_images').insert(
        uploadedImages.map((img, idx) => ({
          post_id: postRow.id,
          image_url: img.url,
          storage_path: img.path,
          position: idx,
        }))
      );
      if (imgErr) throw new Error(imgErr.message);
    }

    const created = await this.getPostById(postRow.id as string, params.authorId);
    if (!created) throw new Error('Не вдалося завантажити створений пост.');
    return created;
  },

  async deletePost(postId: string): Promise<void> {
    if (!isSupabaseConfigured) return;
    const supabase = getSupabaseClient();
    const { data: images } = await supabase
      .from('post_images')
      .select('storage_path')
      .eq('post_id', postId);

    const { error } = await supabase.from('posts').delete().eq('id', postId);
    if (error) throw new Error(error.message);

    if (images && images.length > 0) {
      await Promise.all(
        images
          .map((i) => i.storage_path as string | null)
          .filter((p): p is string => Boolean(p))
          .map((p) => storageService.deleteImage('post-images', p))
      );
    }
  },

  async toggleLike(
    postId: string,
    userId: string,
    currentlyLiked: boolean
  ): Promise<boolean> {
    const supabase = getSupabaseClient();
    if (currentlyLiked) {
      const { error } = await supabase
        .from('likes')
        .delete()
        .eq('post_id', postId)
        .eq('user_id', userId);
      if (error) throw new Error(error.message);
      return false;
    } else {
      const { error } = await supabase
        .from('likes')
        .insert({ post_id: postId, user_id: userId });
      if (error) throw new Error(error.message);
      return true;
    }
  },

  async toggleRepost(
    postId: string,
    userId: string,
    currentlyReposted: boolean
  ): Promise<boolean> {
    const supabase = getSupabaseClient();
    if (currentlyReposted) {
      const { error } = await supabase
        .from('reposts')
        .delete()
        .eq('post_id', postId)
        .eq('user_id', userId);
      if (error) throw new Error(error.message);
      return false;
    } else {
      const { error } = await supabase
        .from('reposts')
        .insert({ post_id: postId, user_id: userId });
      if (error) throw new Error(error.message);
      return true;
    }
  },

  async toggleBookmark(
    postId: string,
    userId: string,
    currentlyBookmarked: boolean
  ): Promise<boolean> {
    const supabase = getSupabaseClient();
    if (currentlyBookmarked) {
      const { error } = await supabase
        .from('bookmarks')
        .delete()
        .eq('post_id', postId)
        .eq('user_id', userId);
      if (error) throw new Error(error.message);
      return false;
    } else {
      const { error } = await supabase
        .from('bookmarks')
        .insert({ post_id: postId, user_id: userId });
      if (error) throw new Error(error.message);
      return true;
    }
  },

  async getComments(postId: string): Promise<CommentItem[]> {
    if (!isSupabaseConfigured) return [];
    const supabase = getSupabaseClient();
    const [commentsRes, reactionsRes] = await Promise.all([
      supabase
        .from('comments')
        .select('*, author:profiles!comments_author_id_fkey(*)')
        .eq('post_id', postId)
        .order('created_at', { ascending: true }),
      commentReactionsTableMissing
        ? Promise.resolve({
            data: loadFallbackCommentReactions(postId),
            error: null,
          })
        : supabase
            .from('comment_reactions')
            .select('*')
            .eq('post_id', postId)
            .order('created_at', { ascending: true }),
    ]);

    if (commentsRes.error) throw new Error(commentsRes.error.message);

    let reactionRows: CommentReaction[] = [];
    if (reactionsRes.error) {
      if (isMissingCommentReactionsTable(reactionsRes.error.message)) {
        commentReactionsTableMissing = true;
        reactionRows = loadFallbackCommentReactions(postId);
      }
    } else {
      reactionRows = (reactionsRes.data ?? []) as CommentReaction[];
    }

    const reactionsByComment = new Map<string, CommentReaction[]>();
    for (const r of reactionRows) {
      const list = reactionsByComment.get(r.comment_id);
      if (list) list.push(r);
      else reactionsByComment.set(r.comment_id, [r]);
    }

    const rawComments = (commentsRes.data ?? []).map((row) => ({
      id: row.id as string,
      post_id: row.post_id as string,
      author_id: row.author_id as string,
      parent_id: (row.parent_id as string | null) ?? null,
      content: (row.content as string) ?? '',
      sticker_id: (row.sticker_id as string | null) ?? null,
      sticker_url: (row.sticker_url as string | null) ?? null,
      created_at: row.created_at as string,
      author: normalizeProfile(
        (Array.isArray(row.author) ? row.author[0] : row.author) as Profile
      ),
      reactions: reactionsByComment.get(row.id as string) ?? [],
    }));
    const hydratedAuthors = await restrictionService.attachRestrictions(
      rawComments.map((c) => c.author).filter((a): a is Profile => Boolean(a))
    );
    const authorMap = new Map(hydratedAuthors.map((a) => [a.id, a]));
    const flat: CommentItem[] = rawComments.map((c) => ({
      ...c,
      author: c.author ? authorMap.get(c.author.id) ?? c.author : c.author,
    }));
    return buildCommentTree(flat);
  },

  async createComment(params: {
    postId: string;
    authorId: string;
    content: string;
    parentId?: string | null;
    sticker?: { id: string; url: string } | null;
  }): Promise<CommentItem> {
    const trimmed = params.content.trim();
    const hasSticker = Boolean(params.sticker?.id && params.sticker?.url);

    if (!trimmed && !hasSticker) {
      throw new Error('Напишіть коментар або оберіть стікер.');
    }
    if (trimmed.length > 500) {
      throw new Error('Коментар може містити до 500 символів.');
    }

    const supabase = getSupabaseClient();
    const insertPayload: Record<string, unknown> = {
      post_id: params.postId,
      author_id: params.authorId,
      parent_id: params.parentId ?? null,
      content: trimmed,
    };
    if (hasSticker && params.sticker) {
      insertPayload.sticker_id = params.sticker.id;
      insertPayload.sticker_url = params.sticker.url;
    }

    const { data, error } = await supabase
      .from('comments')
      .insert(insertPayload)
      .select('*, author:profiles!comments_author_id_fkey(*)')
      .single();

    if (error) {
      if (hasSticker && /sticker_id|sticker_url/i.test(error.message)) {
        throw new Error(
          'Стікери у коментарях стануть доступними після оновлення бази даних (supabase/schema.sql).'
        );
      }
      throw new Error(error.message);
    }

    const rawAuthor = normalizeProfile(
      (Array.isArray(data.author) ? data.author[0] : data.author) as Profile
    );
    const author = rawAuthor
      ? await restrictionService.attachRestriction(rawAuthor)
      : rawAuthor;
    return {
      id: data.id as string,
      post_id: data.post_id as string,
      author_id: data.author_id as string,
      parent_id: (data.parent_id as string | null) ?? null,
      content: (data.content as string) ?? '',
      sticker_id: (data.sticker_id as string | null) ?? null,
      sticker_url: (data.sticker_url as string | null) ?? null,
      created_at: data.created_at as string,
      author,
      reactions: [],
    };
  },

  async toggleCommentReaction(
    postId: string,
    commentId: string,
    userId: string,
    emoji: string
  ): Promise<{ mode: 'added' | 'removed'; reaction: CommentReaction }> {
    if (!isSupabaseConfigured || commentReactionsTableMissing) {
      return toggleFallbackCommentReaction(postId, commentId, userId, emoji);
    }

    const supabase = getSupabaseClient();
    const { data: existing, error: fetchErr } = await supabase
      .from('comment_reactions')
      .select('*')
      .eq('comment_id', commentId)
      .eq('user_id', userId)
      .eq('emoji', emoji)
      .maybeSingle();

    if (fetchErr) {
      if (isMissingCommentReactionsTable(fetchErr.message)) {
        commentReactionsTableMissing = true;
        return toggleFallbackCommentReaction(postId, commentId, userId, emoji);
      }
      throw new Error(fetchErr.message);
    }

    if (existing) {
      const { error: delErr } = await supabase
        .from('comment_reactions')
        .delete()
        .eq('id', existing.id)
        .eq('user_id', userId);
      if (delErr) throw new Error(delErr.message);
      return { mode: 'removed', reaction: existing as CommentReaction };
    }

    const { data: inserted, error: insErr } = await supabase
      .from('comment_reactions')
      .insert({
        post_id: postId,
        comment_id: commentId,
        user_id: userId,
        emoji,
      })
      .select('*')
      .single();

    if (insErr) throw new Error(insErr.message);
    return { mode: 'added', reaction: inserted as CommentReaction };
  },

  subscribeToCommentReactions(
    postId: string,
    handlers: {
      onInsert: (reaction: CommentReaction) => void;
      onDelete: (reactionId: string) => void;
    }
  ): () => void {
    if (!isSupabaseConfigured || commentReactionsTableMissing) return () => {};

    const supabase = getSupabaseClient();
    const channel = supabase
      .channel(`comment-react:${postId}:${++commentSubSeq}`)
      .on(
        'postgres_changes',
        {
          event: 'INSERT',
          schema: 'public',
          table: 'comment_reactions',
          filter: `post_id=eq.${postId}`,
        },
        (payload) => {
          handlers.onInsert(payload.new as CommentReaction);
        }
      )
      .on(
        'postgres_changes',
        {
          event: 'DELETE',
          schema: 'public',
          table: 'comment_reactions',
          filter: `post_id=eq.${postId}`,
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

  async deleteComment(commentId: string): Promise<void> {
    if (!isSupabaseConfigured) return;
    const supabase = getSupabaseClient();
    const { error } = await supabase.from('comments').delete().eq('id', commentId);
    if (error) throw new Error(error.message);
  },

  async getTrendingTags(limit = 8): Promise<TrendingTag[]> {
    if (!isSupabaseConfigured) return [];
    const supabase = getSupabaseClient();
    const { data, error } = await supabase.rpc('get_trending_hashtags', {
      limit_count: limit,
    });
    if (error) {
      return [];
    }
    return ((data ?? []) as { tag: string; post_count: number }[]).map((r) => ({
      tag: r.tag,
      post_count: Number(r.post_count),
    }));
  },
};

function buildCommentTree(flat: CommentItem[]): CommentItem[] {
  const map = new Map<string, CommentItem>();
  const roots: CommentItem[] = [];

  for (const item of flat) {
    map.set(item.id, { ...item, replies: [] });
  }
  for (const item of map.values()) {
    if (item.parent_id && map.has(item.parent_id)) {
      map.get(item.parent_id)!.replies!.push(item);
    } else {
      roots.push(item);
    }
  }
  return roots;
}

export async function hydrateSupabasePostsByIds(
  postIds: string[],
  viewerId: string | null
): Promise<Post[]> {
  if (postIds.length === 0) return [];
  const supabase = getSupabaseClient();

  const [
    { data: postsData, error: postsErr },
    { data: imagesData },
    { data: likesData },
    { data: repostsData },
    { data: commentsData },
    { data: bookmarksData },
  ] = await Promise.all([
    supabase
      .from('posts')
      .select('*, author:profiles!posts_author_id_fkey(*)')
      .in('id', postIds),
    supabase
      .from('post_images')
      .select('*')
      .in('post_id', postIds)
      .order('position', { ascending: true }),
    supabase.from('likes').select('post_id, user_id').in('post_id', postIds),
    supabase.from('reposts').select('post_id, user_id').in('post_id', postIds),
    supabase.from('comments').select('post_id').in('post_id', postIds),
    viewerId
      ? supabase
          .from('bookmarks')
          .select('post_id')
          .eq('user_id', viewerId)
          .in('post_id', postIds)
      : Promise.resolve({ data: [] }),
  ]);

  if (postsErr) throw new Error(postsErr.message);

  const imagesByPost = new Map<string, PostImage[]>();
  for (const img of imagesData ?? []) {
    const pid = img.post_id as string;
    const list = imagesByPost.get(pid) ?? [];
    list.push({
      id: img.id as string,
      post_id: pid,
      image_url: img.image_url as string,
      storage_path: img.storage_path as string | null,
      position: img.position as number,
    });
    imagesByPost.set(pid, list);
  }

  const likesCount = new Map<string, number>();
  const viewerLiked = new Set<string>();
  for (const l of likesData ?? []) {
    const pid = l.post_id as string;
    likesCount.set(pid, (likesCount.get(pid) ?? 0) + 1);
    if (viewerId && l.user_id === viewerId) viewerLiked.add(pid);
  }

  const repostsCount = new Map<string, number>();
  const viewerReposted = new Set<string>();
  for (const r of repostsData ?? []) {
    const pid = r.post_id as string;
    repostsCount.set(pid, (repostsCount.get(pid) ?? 0) + 1);
    if (viewerId && r.user_id === viewerId) viewerReposted.add(pid);
  }

  const commentsCount = new Map<string, number>();
  for (const c of commentsData ?? []) {
    const pid = c.post_id as string;
    commentsCount.set(pid, (commentsCount.get(pid) ?? 0) + 1);
  }

  const viewerBookmarked = new Set<string>(
    (bookmarksData ?? []).map((b) => b.post_id as string)
  );

  const rawAuthors = (postsData ?? [])
    .map((row) =>
      normalizeProfile(
        (Array.isArray(row.author) ? row.author[0] : row.author) as Profile
      )
    )
    .filter((a): a is Profile => Boolean(a));
  const hydratedAuthors = await restrictionService.attachRestrictions(rawAuthors);
  const authorMap = new Map(hydratedAuthors.map((a) => [a.id, a]));

  return (postsData ?? []).map((row) => {
    const id = row.id as string;
    const rawAuthor = normalizeProfile(
      (Array.isArray(row.author) ? row.author[0] : row.author) as Profile
    );
    const author = rawAuthor ? authorMap.get(rawAuthor.id) ?? rawAuthor : rawAuthor;
    return {
      id,
      author_id: row.author_id as string,
      content: row.content as string,
      hashtags: (row.hashtags as string[]) ?? [],
      is_sensitive: Boolean(row.is_sensitive),
      created_at: row.created_at as string,
      author,
      images: imagesByPost.get(id) ?? [],
      likes_count: likesCount.get(id) ?? 0,
      reposts_count: repostsCount.get(id) ?? 0,
      comments_count: commentsCount.get(id) ?? 0,
      is_liked: viewerLiked.has(id),
      is_reposted: viewerReposted.has(id),
      is_bookmarked: viewerBookmarked.has(id),
    };
  });
}
