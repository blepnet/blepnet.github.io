import {
  Bookmark,
  Check,
  Heart,
  MessageCircle,
  Repeat2,
  Share2,
  Trash2,
} from 'lucide-react';
import React, { useEffect, useState } from 'react';
import { postService } from '../services/postService';
import type { FeedItem, Post, Profile } from '../types';
import { buildPostShareUrl } from '../utils/router';
import {
  canUserInteract,
  formatExactDateUk,
  formatRelativeTimeUk,
} from '../utils/textHelpers';
import { Avatar } from './Avatar';
import { ConfirmModal } from './ConfirmModal';
import { LightboxModal } from './LightboxModal';
import { MediaGrid } from './MediaGrid';
import { RichPostText } from './RichPostText';
import { UserIdentity } from './UserIdentity';

interface PostCardProps {
  item: FeedItem;
  currentUser: Profile | null;
  compact?: boolean;
  hideSensitiveMedia?: boolean;
  onOpenProfile: (username: string) => void;
  onOpenPost: (post: Post) => void;
  onSelectHashtag: (tag: string) => void;
  onRequireAuth: () => void;
  onPostUpdated: (updated: Post) => void;
  onPostDeleted: (postId: string) => void;
  onRestrictedAction?: (actionLabel?: string) => void;
}

export const PostCard: React.FC<PostCardProps> = ({
  item,
  currentUser,
  compact = false,
  hideSensitiveMedia = true,
  onOpenProfile,
  onOpenPost,
  onSelectHashtag,
  onRequireAuth,
  onPostUpdated,
  onPostDeleted,
  onRestrictedAction,
}) => {
  const { post, reposted_by } = item;
  const [lightboxIdx, setLightboxIdx] = useState<number | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [confirmDeleteOpen, setConfirmDeleteOpen] = useState(false);
  const [copiedShare, setCopiedShare] = useState(false);

  useEffect(() => {
    if (!copiedShare) return;
    const t = window.setTimeout(() => setCopiedShare(false), 2000);
    return () => window.clearTimeout(t);
  }, [copiedShare]);

  const isBanned = currentUser?.status === 'banned';
  const canDelete =
    Boolean(currentUser) &&
    ((currentUser!.id === post.author_id && !isBanned) ||
      currentUser!.role === 'owner' ||
      currentUser!.role === 'moderator');

  const handleLike = async (e: React.MouseEvent) => {
    e.stopPropagation();
    if (!currentUser) {
      onRequireAuth();
      return;
    }
    if (!canUserInteract(currentUser)) {
      onRestrictedAction?.('вподобання поста');
      return;
    }

    const nextLiked = !post.is_liked;
    onPostUpdated({
      ...post,
      is_liked: nextLiked,
      likes_count: Math.max(0, post.likes_count + (nextLiked ? 1 : -1)),
    });

    try {
      await postService.toggleLike(post.id, currentUser.id, post.is_liked);
    } catch {
      onPostUpdated(post);
    }
  };

  const handleRepost = async (e: React.MouseEvent) => {
    e.stopPropagation();
    if (!currentUser) {
      onRequireAuth();
      return;
    }
    if (!canUserInteract(currentUser)) {
      onRestrictedAction?.('репост поста');
      return;
    }

    const nextReposted = !post.is_reposted;
    onPostUpdated({
      ...post,
      is_reposted: nextReposted,
      reposts_count: Math.max(
        0,
        post.reposts_count + (nextReposted ? 1 : -1)
      ),
    });

    try {
      await postService.toggleRepost(post.id, currentUser.id, post.is_reposted);
    } catch {
      onPostUpdated(post);
    }
  };

  const handleBookmark = async (e: React.MouseEvent) => {
    e.stopPropagation();
    if (!currentUser) {
      onRequireAuth();
      return;
    }
    if (!canUserInteract(currentUser)) {
      onRestrictedAction?.('збереження в закладки');
      return;
    }

    const nextBookmarked = !post.is_bookmarked;
    onPostUpdated({
      ...post,
      is_bookmarked: nextBookmarked,
    });

    try {
      await postService.toggleBookmark(
        post.id,
        currentUser.id,
        post.is_bookmarked
      );
    } catch {
      onPostUpdated(post);
    }
  };

  const handleDelete = async () => {
    if (!canDelete || deleting) return;
    setDeleting(true);
    try {
      await postService.deletePost(post.id);
      setConfirmDeleteOpen(false);
      onPostDeleted(post.id);
    } catch {
      setDeleting(false);
      setConfirmDeleteOpen(false);
    }
  };

  const handleShare = async (e: React.MouseEvent) => {
    e.stopPropagation();
    const url = buildPostShareUrl(post.id);
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(url);
      } else {
        const area = document.createElement('textarea');
        area.value = url;
        area.style.position = 'fixed';
        area.style.opacity = '0';
        document.body.appendChild(area);
        area.select();
        document.execCommand('copy');
        document.body.removeChild(area);
      }
      setCopiedShare(true);
    } catch {
      // ignore clipboard errors silently
    }
  };

  return (
    <>
      <article
        className={`px-4 ${
          compact ? 'py-2.5' : 'py-4'
        } border-b border-slate-200 dark:border-slate-800 hover:bg-slate-50/50 dark:hover:bg-slate-900/30 transition-colors select-text`}
      >
        {reposted_by && (
          <div className="flex items-center gap-2 text-xs font-medium text-slate-500 dark:text-slate-400 mb-2 pl-9">
            <Repeat2 className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onOpenProfile(reposted_by.username);
              }}
              className="hover:underline cursor-pointer"
            >
              Репостнув @{reposted_by.username}
            </button>
          </div>
        )}

        <div className="flex gap-3">
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onOpenProfile(post.author.username);
            }}
            className="shrink-0 self-start cursor-pointer"
          >
            <Avatar profile={post.author} size="md" />
          </button>

          <div className="flex-1 min-w-0">
            <div className="flex items-start justify-between gap-2">
              <div className="flex flex-wrap items-center gap-x-1.5 gap-y-0.5 min-w-0">
                <UserIdentity
                  profile={post.author}
                  onClick={() => onOpenProfile(post.author.username)}
                  compact
                />
                <span className="text-slate-400 dark:text-slate-600" aria-hidden="true">
                  ·
                </span>
                <time
                  dateTime={post.created_at}
                  title={formatExactDateUk(post.created_at)}
                  className="text-xs text-slate-500 dark:text-slate-400 tabular-nums whitespace-nowrap"
                >
                  {formatRelativeTimeUk(post.created_at)}
                </time>
              </div>

              {canDelete && (
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    setConfirmDeleteOpen(true);
                  }}
                  disabled={deleting}
                  title="Видалити пост"
                  aria-label="Видалити пост"
                  className="min-h-[36px] min-w-[36px] -mr-1.5 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/50 flex items-center justify-center transition-colors cursor-pointer"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              )}
            </div>

            {post.content && (
              <RichPostText
                content={post.content}
                onSelectHashtag={onSelectHashtag}
                onOpenProfile={onOpenProfile}
                className="mt-1.5"
              />
            )}

            <MediaGrid
              images={post.images}
              isSensitive={post.is_sensitive}
              hideSensitiveMedia={hideSensitiveMedia}
              onOpenLightbox={(idx) => setLightboxIdx(idx)}
            />

            {/* Панель взаємодій */}
            <div className="flex items-center justify-between max-w-md mt-3 -ml-2">
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  onOpenPost(post);
                }}
                title="Відкрити коментарі"
                aria-label="Коментарі"
                className="min-h-[40px] px-2.5 rounded-lg flex items-center gap-1.5 text-slate-500 dark:text-slate-400 hover:text-sky-600 dark:hover:text-sky-400 hover:bg-sky-50 dark:hover:bg-sky-950/40 active:scale-90 transition-all duration-150 text-xs font-medium tabular-nums cursor-pointer"
              >
                <MessageCircle className="w-4 h-4" />
                <span>{post.comments_count}</span>
              </button>

              <button
                type="button"
                onClick={handleRepost}
                aria-label="Репост"
                className={`min-h-[40px] px-2.5 rounded-lg flex items-center gap-1.5 active:scale-90 transition-all duration-150 text-xs font-medium tabular-nums cursor-pointer ${
                  isBanned ? 'opacity-50' : ''
                } ${
                  post.is_reposted
                    ? 'text-emerald-600 dark:text-emerald-400'
                    : 'text-slate-500 dark:text-slate-400 hover:text-emerald-600 dark:hover:text-emerald-400 hover:bg-emerald-50 dark:hover:bg-emerald-950/40'
                }`}
              >
                <Repeat2
                  className={`w-4 h-4 transition-transform duration-150 ${
                    post.is_reposted ? 'scale-110' : ''
                  }`}
                />
                <span>{post.reposts_count}</span>
              </button>

              <button
                type="button"
                onClick={handleLike}
                aria-label="Вподобати"
                className={`min-h-[40px] px-2.5 rounded-lg flex items-center gap-1.5 active:scale-90 transition-all duration-150 text-xs font-medium tabular-nums cursor-pointer ${
                  isBanned ? 'opacity-50' : ''
                } ${
                  post.is_liked
                    ? 'text-rose-600 dark:text-rose-400'
                    : 'text-slate-500 dark:text-slate-400 hover:text-rose-600 dark:hover:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/40'
                }`}
              >
                <Heart
                  className={`w-4 h-4 transition-transform duration-150 ${
                    post.is_liked ? 'fill-current scale-110' : ''
                  }`}
                />
                <span>{post.likes_count}</span>
              </button>

              <button
                type="button"
                onClick={handleBookmark}
                aria-label="Зберегти в закладки"
                className={`min-h-[40px] px-2.5 rounded-lg flex items-center gap-1.5 active:scale-90 transition-all duration-150 text-xs font-medium cursor-pointer ${
                  isBanned ? 'opacity-50' : ''
                } ${
                  post.is_bookmarked
                    ? 'text-sky-600 dark:text-sky-400'
                    : 'text-slate-500 dark:text-slate-400 hover:text-sky-600 dark:hover:text-sky-400 hover:bg-sky-50 dark:hover:bg-sky-950/40'
                }`}
              >
                <Bookmark
                  className={`w-4 h-4 transition-transform duration-150 ${
                    post.is_bookmarked ? 'fill-current scale-110' : ''
                  }`}
                />
              </button>

              <button
                type="button"
                onClick={handleShare}
                title="Поділитись посиланням"
                aria-label="Поділитись"
                className={`min-h-[40px] px-2.5 rounded-lg flex items-center gap-1.5 active:scale-90 transition-all duration-150 text-xs font-medium cursor-pointer ${
                  copiedShare
                    ? 'text-emerald-600 dark:text-emerald-400 bg-emerald-50 dark:bg-emerald-950/30'
                    : 'text-slate-500 dark:text-slate-400 hover:text-sky-600 dark:hover:text-sky-400 hover:bg-sky-50 dark:hover:bg-sky-950/40'
                }`}
              >
                {copiedShare ? (
                  <>
                    <Check className="w-4 h-4 animate-pop" />
                    <span className="hidden sm:inline">Скопійовано</span>
                  </>
                ) : (
                  <Share2 className="w-4 h-4" />
                )}
              </button>
            </div>
          </div>
        </div>
      </article>

      {lightboxIdx !== null && (
        <LightboxModal
          images={post.images}
          initialIndex={lightboxIdx}
          onClose={() => setLightboxIdx(null)}
        />
      )}

      <ConfirmModal
        open={confirmDeleteOpen}
        title="Видалити цей пост?"
        description="Публікацію та всі її коментарі буде видалено назавжди."
        confirmLabel="Видалити"
        tone="danger"
        busy={deleting}
        onCancel={() => setConfirmDeleteOpen(false)}
        onConfirm={handleDelete}
      />
    </>
  );
};
