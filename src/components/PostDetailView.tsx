import {
  ArrowLeft,
  Bookmark,
  Check,
  CornerDownRight,
  Heart,
  MessageCircle,
  Repeat2,
  Share2,
  Trash2,
} from 'lucide-react';
import React, { useEffect, useState } from 'react';
import { postService } from '../services/postService';
import type { CommentItem, Post, Profile } from '../types';
import { buildPostShareUrl } from '../utils/router';
import {
  canUserInteract,
  canUserWrite,
  formatExactDateUk,
  formatRelativeTimeUk,
} from '../utils/textHelpers';
import { Avatar } from './Avatar';
import { ConfirmModal } from './ConfirmModal';
import { LightboxModal } from './LightboxModal';
import { MediaGrid } from './MediaGrid';
import { RichPostText } from './RichPostText';
import { UserIdentity } from './UserIdentity';

interface PostDetailViewProps {
  post: Post;
  currentUser: Profile | null;
  hideSensitiveMedia?: boolean;
  onBack: () => void;
  onOpenProfile: (username: string) => void;
  onSelectHashtag: (tag: string) => void;
  onRequireAuth: () => void;
  onPostUpdated: (updated: Post) => void;
  onPostDeleted: (postId: string) => void;
  onRestrictedAction?: (actionLabel?: string) => void;
}

export const PostDetailView: React.FC<PostDetailViewProps> = ({
  post,
  currentUser,
  hideSensitiveMedia = true,
  onBack,
  onOpenProfile,
  onSelectHashtag,
  onRequireAuth,
  onPostUpdated,
  onPostDeleted,
  onRestrictedAction,
}) => {
  const [comments, setComments] = useState<CommentItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [replyText, setReplyText] = useState('');
  const [replyTo, setReplyTo] = useState<CommentItem | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [lightboxIdx, setLightboxIdx] = useState<number | null>(null);
  const [copiedShare, setCopiedShare] = useState(false);
  const [confirmDeletePost, setConfirmDeletePost] = useState(false);
  const [deletingPost, setDeletingPost] = useState(false);
  const [confirmDeleteCommentId, setConfirmDeleteCommentId] = useState<
    string | null
  >(null);
  const [deletingComment, setDeletingComment] = useState(false);

  const isBanned = currentUser?.status === 'banned';
  const writable = canUserWrite(currentUser);

  useEffect(() => {
    if (!copiedShare) return;
    const t = window.setTimeout(() => setCopiedShare(false), 2000);
    return () => window.clearTimeout(t);
  }, [copiedShare]);

  const loadComments = async () => {
    setLoading(true);
    setError(null);
    try {
      const tree = await postService.getComments(post.id);
      setComments(tree);
    } catch (err) {
      setComments([]);
      setError(
        err instanceof Error ? err.message : 'Не вдалося завантажити коментарі.'
      );
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadComments();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [post.id]);

  const handleSubmitComment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!currentUser) {
      onRequireAuth();
      return;
    }
    if (!writable || !replyText.trim()) return;

    setSubmitting(true);
    setError(null);
    try {
      await postService.createComment({
        postId: post.id,
        authorId: currentUser.id,
        content: replyText,
        parentId: replyTo?.id ?? null,
      });
      setReplyText('');
      setReplyTo(null);
      await loadComments();
      onPostUpdated({
        ...post,
        comments_count: post.comments_count + 1,
      });
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Не вдалося надіслати коментар.'
      );
    } finally {
      setSubmitting(false);
    }
  };

  const handleDeleteComment = async (commentId: string) => {
    setDeletingComment(true);
    try {
      await postService.deleteComment(commentId);
      setConfirmDeleteCommentId(null);
      await loadComments();
      onPostUpdated({
        ...post,
        comments_count: Math.max(0, post.comments_count - 1),
      });
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Не вдалося видалити коментар.'
      );
      setConfirmDeleteCommentId(null);
    } finally {
      setDeletingComment(false);
    }
  };

  const handleShare = async () => {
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
      // ignore clipboard errors
    }
  };

  const renderComment = (comment: CommentItem, depth = 0) => {
    const canDelete =
      Boolean(currentUser) &&
      ((currentUser!.id === comment.author_id && !isBanned) ||
        currentUser!.role === 'owner' ||
        currentUser!.role === 'moderator');

    return (
      <div
        key={comment.id}
        className={`${
          depth > 0
            ? 'ml-8 sm:ml-11 pl-3 border-l border-slate-200 dark:border-slate-800'
            : 'border-b border-slate-200 dark:border-slate-800'
        } py-3.5 px-4`}
      >
        <div className="flex gap-3">
          <button
            type="button"
            onClick={() => onOpenProfile(comment.author.username)}
            className="shrink-0 self-start cursor-pointer"
          >
            <Avatar profile={comment.author} size="sm" />
          </button>

          <div className="flex-1 min-w-0">
            <div className="flex items-start justify-between gap-2">
              <div className="flex flex-wrap items-center gap-x-1.5 gap-y-0.5 min-w-0">
                <UserIdentity
                  profile={comment.author}
                  onClick={() => onOpenProfile(comment.author.username)}
                  compact
                />
                <span className="text-slate-400">·</span>
                <time className="text-xs text-slate-500 tabular-nums">
                  {formatRelativeTimeUk(comment.created_at)}
                </time>
              </div>

              {canDelete && (
                <button
                  type="button"
                  onClick={() => setConfirmDeleteCommentId(comment.id)}
                  aria-label="Видалити коментар"
                  className="min-h-[32px] min-w-[32px] rounded-lg text-slate-400 hover:text-rose-600 flex items-center justify-center cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              )}
            </div>

            <RichPostText
              content={comment.content}
              onSelectHashtag={onSelectHashtag}
              className="mt-1 text-sm"
            />

            {writable && depth < 2 && (
              <button
                type="button"
                onClick={() => setReplyTo(comment)}
                className="mt-1.5 text-xs font-semibold text-slate-500 hover:text-sky-600 dark:hover:text-sky-400 inline-flex items-center gap-1 cursor-pointer"
              >
                <CornerDownRight className="w-3.5 h-3.5" />
                Відповісти
              </button>
            )}
          </div>
        </div>

        {comment.replies && comment.replies.length > 0 && (
          <div className="mt-2">
            {comment.replies.map((reply) => renderComment(reply, depth + 1))}
          </div>
        )}
      </div>
    );
  };

  const canDeletePost =
    Boolean(currentUser) &&
    ((currentUser!.id === post.author_id && !isBanned) ||
      currentUser!.role === 'owner' ||
      currentUser!.role === 'moderator');

  return (
    <div>
      {/* Заголовок сторінки поста */}
      <div className="sticky top-[52px] lg:top-0 z-20 bg-white/90 dark:bg-slate-950/90 backdrop-blur-md border-b border-slate-200 dark:border-slate-800 px-4 py-3 flex items-center gap-3">
        <button
          type="button"
          onClick={onBack}
          aria-label="Назад до стрічки"
          className="min-h-[40px] min-w-[40px] rounded-full hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center justify-center text-slate-700 dark:text-slate-200 cursor-pointer"
        >
          <ArrowLeft className="w-5 h-5" />
        </button>
        <h1 className="text-lg font-bold text-slate-900 dark:text-slate-100">
          Пост та обговорення
        </h1>
      </div>

      {/* Основний пост */}
      <div className="p-4 border-b border-slate-200 dark:border-slate-800">
        <div className="flex items-start justify-between gap-3">
          <button
            type="button"
            onClick={() => onOpenProfile(post.author.username)}
            className="flex items-center gap-3 text-left cursor-pointer"
          >
            <Avatar profile={post.author} size="md" />
            <div>
              <UserIdentity profile={post.author} />
            </div>
          </button>

          {canDeletePost && (
            <button
              type="button"
              onClick={() => setConfirmDeletePost(true)}
              aria-label="Видалити пост"
              className="min-h-[40px] min-w-[40px] rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40 flex items-center justify-center cursor-pointer"
            >
              <Trash2 className="w-4 h-4" />
            </button>
          )}
        </div>

        {post.content && (
          <RichPostText
            content={post.content}
            onSelectHashtag={onSelectHashtag}
            className="mt-3 text-base"
          />
        )}

        <MediaGrid
          images={post.images}
          isSensitive={post.is_sensitive}
          hideSensitiveMedia={hideSensitiveMedia}
          onOpenLightbox={(idx) => setLightboxIdx(idx)}
        />

        <p className="mt-3 text-xs text-slate-500 dark:text-slate-400 tabular-nums">
          {formatExactDateUk(post.created_at)}
        </p>

        <div className="mt-3 pt-3 border-t border-slate-100 dark:border-slate-800 flex items-center gap-6 text-sm text-slate-600 dark:text-slate-400 tabular-nums">
          <span>
            <strong className="text-slate-900 dark:text-slate-100">
              {post.reposts_count}
            </strong>{' '}
            репостів
          </span>
          <span>
            <strong className="text-slate-900 dark:text-slate-100">
              {post.likes_count}
            </strong>{' '}
            вподобань
          </span>
          <span>
            <strong className="text-slate-900 dark:text-slate-100">
              {post.comments_count}
            </strong>{' '}
            коментарів
          </span>
        </div>

        <div className="mt-3 pt-2 border-t border-slate-100 dark:border-slate-800 flex items-center justify-around">
          <button
            type="button"
            onClick={async () => {
              if (!currentUser) return onRequireAuth();
              if (!canUserInteract(currentUser)) {
                onRestrictedAction?.('репост поста');
                return;
              }
              const next = !post.is_reposted;
              onPostUpdated({
                ...post,
                is_reposted: next,
                reposts_count: Math.max(0, post.reposts_count + (next ? 1 : -1)),
              });
              try {
                await postService.toggleRepost(
                  post.id,
                  currentUser.id,
                  post.is_reposted
                );
              } catch {
                onPostUpdated(post);
              }
            }}
            className={`min-h-[44px] px-4 rounded-xl flex items-center gap-2 text-sm font-medium active:scale-90 transition-all duration-150 cursor-pointer ${
              isBanned ? 'opacity-50' : ''
            } ${
              post.is_reposted
                ? 'text-emerald-600 dark:text-emerald-400'
                : 'text-slate-500 hover:text-emerald-600'
            }`}
          >
            <Repeat2
              className={`w-5 h-5 transition-transform duration-150 ${
                post.is_reposted ? 'scale-110' : ''
              }`}
            />
          </button>

          <button
            type="button"
            onClick={async () => {
              if (!currentUser) return onRequireAuth();
              if (!canUserInteract(currentUser)) {
                onRestrictedAction?.('вподобання поста');
                return;
              }
              const next = !post.is_liked;
              onPostUpdated({
                ...post,
                is_liked: next,
                likes_count: Math.max(0, post.likes_count + (next ? 1 : -1)),
              });
              try {
                await postService.toggleLike(
                  post.id,
                  currentUser.id,
                  post.is_liked
                );
              } catch {
                onPostUpdated(post);
              }
            }}
            className={`min-h-[44px] px-4 rounded-xl flex items-center gap-2 text-sm font-medium active:scale-90 transition-all duration-150 cursor-pointer ${
              isBanned ? 'opacity-50' : ''
            } ${
              post.is_liked
                ? 'text-rose-600 dark:text-rose-400'
                : 'text-slate-500 hover:text-rose-600'
            }`}
          >
            <Heart
              className={`w-5 h-5 transition-transform duration-150 ${
                post.is_liked ? 'fill-current scale-110' : ''
              }`}
            />
          </button>

          <button
            type="button"
            onClick={async () => {
              if (!currentUser) return onRequireAuth();
              if (!canUserInteract(currentUser)) {
                onRestrictedAction?.('збереження в закладки');
                return;
              }
              const next = !post.is_bookmarked;
              onPostUpdated({ ...post, is_bookmarked: next });
              try {
                await postService.toggleBookmark(
                  post.id,
                  currentUser.id,
                  post.is_bookmarked
                );
              } catch {
                onPostUpdated(post);
              }
            }}
            aria-label="Зберегти в закладки"
            className={`min-h-[44px] px-4 rounded-xl flex items-center gap-2 text-sm font-medium active:scale-90 transition-all duration-150 cursor-pointer ${
              isBanned ? 'opacity-50' : ''
            } ${
              post.is_bookmarked
                ? 'text-sky-600 dark:text-sky-400'
                : 'text-slate-500 hover:text-sky-600'
            }`}
          >
            <Bookmark
              className={`w-5 h-5 transition-transform duration-150 ${
                post.is_bookmarked ? 'fill-current scale-110' : ''
              }`}
            />
          </button>

          <button
            type="button"
            onClick={handleShare}
            title="Поділитись посиланням"
            aria-label="Поділитись"
            className={`min-h-[44px] px-4 rounded-xl flex items-center gap-1.5 text-xs font-semibold active:scale-90 transition-all duration-150 cursor-pointer ${
              copiedShare
                ? 'text-emerald-600 dark:text-emerald-400 bg-emerald-50 dark:bg-emerald-950/30'
                : 'text-slate-500 hover:text-sky-600'
            }`}
          >
            {copiedShare ? (
              <>
                <Check className="w-5 h-5 animate-pop" />
                <span>Скопійовано</span>
              </>
            ) : (
              <>
                <Share2 className="w-5 h-5" />
                <span className="hidden sm:inline">Поділитись</span>
              </>
            )}
          </button>
        </div>
      </div>

      {/* Форма коментаря */}
      {currentUser && writable ? (
        <form
          onSubmit={handleSubmitComment}
          className="p-4 border-b border-slate-200 dark:border-slate-800"
        >
          {replyTo && (
            <div className="animate-slide-up flex items-center justify-between text-xs text-sky-600 dark:text-sky-400 mb-2">
              <span>Відповідь користувачу @{replyTo.author.username}</span>
              <button
                type="button"
                onClick={() => setReplyTo(null)}
                className="underline cursor-pointer"
              >
                Скасувати
              </button>
            </div>
          )}

          <div className="flex gap-3">
            <Avatar profile={currentUser} size="sm" />
            <div className="flex-1">
              <textarea
                rows={2}
                maxLength={500}
                value={replyText}
                onChange={(e) => setReplyText(e.target.value)}
                placeholder="Напишіть вашу відповідь..."
                className="w-full resize-none bg-transparent text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none"
              />
              {error && (
                <p className="text-xs text-rose-600 dark:text-rose-400 mb-2">
                  {error}
                </p>
              )}
              <div className="flex items-center justify-between pt-2">
                <span className="text-xs font-mono tabular-nums text-slate-400">
                  {replyText.length}/500
                </span>
                <button
                  type="submit"
                  disabled={submitting || !replyText.trim()}
                  className="px-4 py-2 rounded-xl bg-sky-500 hover:bg-sky-600 text-white text-xs font-semibold transition-colors disabled:opacity-50 cursor-pointer"
                >
                  {submitting ? 'Надсилання...' : 'Відповісти'}
                </button>
              </div>
            </div>
          </div>
        </form>
      ) : !currentUser ? (
        <div className="p-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
          <span className="text-sm text-slate-500">
            Увійдіть, щоб залишити коментар
          </span>
          <button
            type="button"
            onClick={onRequireAuth}
            className="px-4 py-2 rounded-xl bg-sky-500 text-white text-xs font-semibold cursor-pointer"
          >
            Увійти
          </button>
        </div>
      ) : (
        <div className="px-4 py-3 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-3">
          <span className="text-xs text-slate-500 dark:text-slate-400">
            Коментування тимчасово обмежено
          </span>
          <button
            type="button"
            onClick={() => onRestrictedAction?.('коментування поста')}
            className="px-3 py-1.5 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-xs font-semibold text-sky-600 dark:text-sky-400 transition-colors cursor-pointer shrink-0"
          >
            Статус та апеляція
          </button>
        </div>
      )}

      {/* Список коментарів */}
      {loading ? (
        <div className="p-8 text-center text-sm text-slate-400">
          Завантаження коментарів...
        </div>
      ) : comments.length === 0 ? (
        <div className="p-10 text-center text-slate-500 dark:text-slate-400">
          <MessageCircle className="w-7 h-7 mx-auto mb-2 text-slate-300 dark:text-slate-700" />
          <p className="text-sm">Поки немає коментарів. Будьте першим!</p>
        </div>
      ) : (
        <div>{comments.map((c) => renderComment(c, 0))}</div>
      )}

      {lightboxIdx !== null && (
        <LightboxModal
          images={post.images}
          initialIndex={lightboxIdx}
          onClose={() => setLightboxIdx(null)}
        />
      )}

      <ConfirmModal
        open={confirmDeletePost}
        title="Видалити цей пост?"
        description="Публікацію та всі її коментарі буде видалено назавжди."
        confirmLabel="Видалити"
        tone="danger"
        busy={deletingPost}
        onCancel={() => setConfirmDeletePost(false)}
        onConfirm={async () => {
          setDeletingPost(true);
          try {
            await postService.deletePost(post.id);
            setConfirmDeletePost(false);
            onPostDeleted(post.id);
            onBack();
          } catch (err) {
            setError(
              err instanceof Error ? err.message : 'Не вдалося видалити пост.'
            );
            setConfirmDeletePost(false);
            setDeletingPost(false);
          }
        }}
      />

      <ConfirmModal
        open={Boolean(confirmDeleteCommentId)}
        title="Видалити коментар?"
        description="Коментар буде видалено без можливості відновлення."
        confirmLabel="Видалити"
        tone="danger"
        busy={deletingComment}
        onCancel={() => setConfirmDeleteCommentId(null)}
        onConfirm={() => {
          if (confirmDeleteCommentId) {
            handleDeleteComment(confirmDeleteCommentId);
          }
        }}
      />
    </div>
  );
};
