import {
  ArrowLeft,
  Bookmark,
  Check,
  CornerDownRight,
  Heart,
  MessageCircle,
  Repeat2,
  Share2,
  SmilePlus,
  Sticker,
  Trash2,
  X,
} from 'lucide-react';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { postService } from '../services/postService';
import type {
  CommentItem,
  CommentReaction,
  Post,
  Profile,
  StickerSelection,
} from '../types';
import { buildPostShareUrl } from '../utils/router';
import {
  canUserInteract,
  canUserWrite,
  formatExactDateUk,
  formatRelativeTimeUk,
} from '../utils/textHelpers';
import { QUICK_REACTION_OPTIONS } from '../utils/userSettings';
import { Avatar } from './Avatar';
import { ConfirmModal } from './ConfirmModal';
import { EmojiPickerButton } from './EmojiPickerButton';
import { EmojiText } from './EmojiText';
import { LightboxModal } from './LightboxModal';
import { MediaGrid } from './MediaGrid';
import {
  MentionSuggestionsPopup,
  useMentionAutocomplete,
} from './MentionAutocomplete';
import { RichPostText } from './RichPostText';
import { StickerCatalogModal } from './StickerCatalogModal';
import { StickerPickerButton } from './StickerPickerButton';
import { UserIdentity } from './UserIdentity';

interface PostDetailViewProps {
  post: Post;
  currentUser: Profile | null;
  hideSensitiveMedia?: boolean;
  quickReactionEmoji?: string;
  onBack: () => void;
  onOpenProfile: (username: string) => void;
  onSelectHashtag: (tag: string) => void;
  onRequireAuth: () => void;
  onPostUpdated: (updated: Post) => void;
  onPostDeleted: (postId: string) => void;
  onRestrictedAction?: (actionLabel?: string) => void;
}

function updateCommentTreeReactions(
  items: CommentItem[],
  commentId: string,
  updater: (reactions: CommentReaction[]) => CommentReaction[]
): CommentItem[] {
  return items.map((item) => {
    const nextReplies = item.replies
      ? updateCommentTreeReactions(item.replies, commentId, updater)
      : item.replies;
    if (item.id === commentId) {
      return {
        ...item,
        reactions: updater(item.reactions ?? []),
        replies: nextReplies,
      };
    }
    if (nextReplies !== item.replies) {
      return { ...item, replies: nextReplies };
    }
    return item;
  });
}

function removeReactionByIdFromTree(
  items: CommentItem[],
  reactionId: string
): CommentItem[] {
  return items.map((item) => {
    const current = item.reactions ?? [];
    const filtered = current.filter((r) => r.id !== reactionId);
    const nextReplies = item.replies
      ? removeReactionByIdFromTree(item.replies, reactionId)
      : item.replies;
    if (filtered.length !== current.length || nextReplies !== item.replies) {
      return {
        ...item,
        reactions: filtered,
        replies: nextReplies,
      };
    }
    return item;
  });
}

export const PostDetailView: React.FC<PostDetailViewProps> = ({
  post,
  currentUser,
  hideSensitiveMedia = true,
  quickReactionEmoji = '❤️',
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
  const [selectedSticker, setSelectedSticker] =
    useState<StickerSelection | null>(null);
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

  const [openReactionMenuCommentId, setOpenReactionMenuCommentId] = useState<
    string | null
  >(null);
  const [showStickerCatalog, setShowStickerCatalog] = useState(false);
  const [stickerPickerRefresh, setStickerPickerRefresh] = useState(0);

  const commentInputRef = useRef<HTMLTextAreaElement | null>(null);
  const touchTapRef = useRef<{
    commentId: string;
    startX: number;
    startY: number;
    maxDist: number;
  } | null>(null);
  const lastTapRef = useRef<{ commentId: string; time: number } | null>(null);
  const lastTouchDoubleTapAtRef = useRef(0);
  const pointerDownPosRef = useRef<{ x: number; y: number } | null>(null);

  const isBanned = currentUser?.status === 'banned';
  const writable = canUserWrite(currentUser);

  const commentMention = useMentionAutocomplete({
    value: replyText,
    targetRef: commentInputRef,
    disabled: submitting || !writable,
    maxLength: 500,
    onChange: setReplyText,
  });

  useEffect(() => {
    if (!copiedShare) return;
    const t = window.setTimeout(() => setCopiedShare(false), 2000);
    return () => window.clearTimeout(t);
  }, [copiedShare]);

  useEffect(() => {
    if (!openReactionMenuCommentId) return;
    const closeMenu = () => setOpenReactionMenuCommentId(null);
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') closeMenu();
    };
    document.addEventListener('click', closeMenu);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('click', closeMenu);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [openReactionMenuCommentId]);

  const loadComments = useCallback(async () => {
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
  }, [post.id]);

  useEffect(() => {
    loadComments();
    const unsubReactions = postService.subscribeToCommentReactions(post.id, {
      onInsert: (reaction) => {
        setComments((prev) =>
          updateCommentTreeReactions(prev, reaction.comment_id, (list) => {
            const exists = list.some(
              (r) =>
                r.id === reaction.id ||
                (r.user_id === reaction.user_id && r.emoji === reaction.emoji)
            );
            return exists
              ? list.map((r) =>
                  r.user_id === reaction.user_id && r.emoji === reaction.emoji
                    ? reaction
                    : r
                )
              : [...list, reaction];
          })
        );
      },
      onDelete: (reactionId) => {
        setComments((prev) => removeReactionByIdFromTree(prev, reactionId));
      },
    });

    return () => {
      unsubReactions();
    };
  }, [post.id, loadComments]);

  const handleSubmitComment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!currentUser) {
      onRequireAuth();
      return;
    }
    if (!writable || (!replyText.trim() && !selectedSticker)) return;

    setSubmitting(true);
    setError(null);
    try {
      await postService.createComment({
        postId: post.id,
        authorId: currentUser.id,
        content: replyText,
        parentId: replyTo?.id ?? null,
        sticker: selectedSticker
          ? { id: selectedSticker.id, url: selectedSticker.url }
          : null,
      });
      setReplyText('');
      setSelectedSticker(null);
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

  const handleToggleCommentReaction = async (
    comment: CommentItem,
    emoji: string
  ) => {
    if (!currentUser) {
      onRequireAuth();
      return;
    }
    if (!canUserInteract(currentUser)) {
      onRestrictedAction?.('реакції на коментарі');
      return;
    }

    const prevSnapshot = comments;
    const currentList = comment.reactions ?? [];
    const existing = currentList.find(
      (r) => r.user_id === currentUser.id && r.emoji === emoji
    );

    if (existing) {
      setComments((prev) =>
        updateCommentTreeReactions(prev, comment.id, (list) =>
          list.filter(
            (r) => !(r.user_id === currentUser.id && r.emoji === emoji)
          )
        )
      );
    } else {
      const optimistic: CommentReaction = {
        id: `temp-creact-${comment.id}-${currentUser.id}-${emoji}`,
        post_id: post.id,
        comment_id: comment.id,
        user_id: currentUser.id,
        emoji,
        created_at: new Date().toISOString(),
      };
      setComments((prev) =>
        updateCommentTreeReactions(prev, comment.id, (list) => [
          ...list,
          optimistic,
        ])
      );
    }

    try {
      const res = await postService.toggleCommentReaction(
        post.id,
        comment.id,
        currentUser.id,
        emoji
      );
      setComments((prev) =>
        updateCommentTreeReactions(prev, comment.id, (list) => {
          const cleaned = list.filter(
            (r) => !(r.user_id === currentUser.id && r.emoji === emoji)
          );
          return res.mode === 'removed' ? cleaned : [...cleaned, res.reaction];
        })
      );
    } catch {
      setComments(prevSnapshot);
    }
  };

  const handleCommentTouchStart = (
    comment: CommentItem,
    e: React.TouchEvent<HTMLDivElement>
  ) => {
    if (e.touches.length !== 1) return;
    const target = e.target as HTMLElement | null;
    if (target?.closest('button, a, input, textarea')) return;

    const touch = e.touches[0];
    touchTapRef.current = {
      commentId: comment.id,
      startX: touch.clientX,
      startY: touch.clientY,
      maxDist: 0,
    };
  };

  const handleCommentTouchMove = (e: React.TouchEvent<HTMLDivElement>) => {
    const g = touchTapRef.current;
    if (!g || e.touches.length !== 1) return;
    const touch = e.touches[0];
    const dist = Math.hypot(
      touch.clientX - g.startX,
      touch.clientY - g.startY
    );
    if (dist > g.maxDist) g.maxDist = dist;
  };

  const handleCommentTouchEnd = (
    comment: CommentItem,
    e: React.TouchEvent<HTMLDivElement>
  ) => {
    const g = touchTapRef.current;
    touchTapRef.current = null;
    if (!g || g.commentId !== comment.id || g.maxDist > 8) return;

    const target = e.target as HTMLElement | null;
    if (target?.closest('button, a, input, textarea')) return;

    const now = Date.now();
    const prev = lastTapRef.current;
    if (prev && prev.commentId === comment.id && now - prev.time < 300) {
      lastTapRef.current = null;
      lastTouchDoubleTapAtRef.current = now;
      window.getSelection()?.removeAllRanges();
      handleToggleCommentReaction(comment, quickReactionEmoji);
    } else {
      lastTapRef.current = { commentId: comment.id, time: now };
    }
  };

  const handleCommentDoubleClick = (
    comment: CommentItem,
    e: React.MouseEvent<HTMLDivElement>
  ) => {
    if (Date.now() - lastTouchDoubleTapAtRef.current < 450) return;
    const target = e.target as HTMLElement | null;
    if (target?.closest('button, a, input, textarea')) return;

    if (pointerDownPosRef.current) {
      const dragDist = Math.hypot(
        e.clientX - pointerDownPosRef.current.x,
        e.clientY - pointerDownPosRef.current.y
      );
      if (dragDist > 8) return;
    }

    window.getSelection()?.removeAllRanges();
    handleToggleCommentReaction(comment, quickReactionEmoji);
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

  const reactionChoices = (QUICK_REACTION_OPTIONS as readonly string[]).includes(
    quickReactionEmoji
  )
    ? [...QUICK_REACTION_OPTIONS]
    : [
        quickReactionEmoji,
        ...QUICK_REACTION_OPTIONS.filter((e) => e !== quickReactionEmoji).slice(
          0,
          7
        ),
      ];

  const renderComment = (comment: CommentItem, depth = 0) => {
    const canDelete =
      Boolean(currentUser) &&
      ((currentUser!.id === comment.author_id && !isBanned) ||
        currentUser!.role === 'owner' ||
        currentUser!.role === 'moderator');

    const groupedMap = new Map<
      string,
      { emoji: string; count: number; reactedByMe: boolean }
    >();
    for (const r of comment.reactions ?? []) {
      const existing = groupedMap.get(r.emoji);
      if (existing) {
        existing.count += 1;
        if (currentUser && r.user_id === currentUser.id) {
          existing.reactedByMe = true;
        }
      } else {
        groupedMap.set(r.emoji, {
          emoji: r.emoji,
          count: 1,
          reactedByMe: Boolean(currentUser && r.user_id === currentUser.id),
        });
      }
    }
    const groupedReactions = Array.from(groupedMap.values());
    const reactionMenuOpen = openReactionMenuCommentId === comment.id;

    return (
      <div
        key={comment.id}
        className={`${
          depth > 0
            ? 'ml-8 sm:ml-11 pl-3 border-l border-slate-200 dark:border-slate-800'
            : 'border-b border-slate-200 dark:border-slate-800'
        } py-3.5 px-4`}
      >
        <div
          onMouseDown={(e) => {
            pointerDownPosRef.current = { x: e.clientX, y: e.clientY };
          }}
          onDoubleClick={(e) => handleCommentDoubleClick(comment, e)}
          onTouchStart={(e) => handleCommentTouchStart(comment, e)}
          onTouchMove={handleCommentTouchMove}
          onTouchEnd={(e) => handleCommentTouchEnd(comment, e)}
          className="flex gap-3 touch-pan-y select-text"
        >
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

            {Boolean(comment.content.trim()) && (
              <RichPostText
                content={comment.content}
                onSelectHashtag={onSelectHashtag}
                onOpenProfile={onOpenProfile}
                className="mt-1 text-sm"
              />
            )}

            {comment.sticker_url && (
              <div className="mt-1.5">
                <img
                  src={comment.sticker_url}
                  alt="Стікер"
                  loading="lazy"
                  className="w-24 h-24 sm:w-28 sm:h-28 object-contain select-none pointer-events-none"
                />
              </div>
            )}

            {/* Реакції та кнопка відповіді */}
            <div className="mt-2 flex flex-wrap items-center gap-1.5 relative">
              {groupedReactions.map((r) => (
                <button
                  key={r.emoji}
                  type="button"
                  disabled={isBanned}
                  onClick={(e) => {
                    e.stopPropagation();
                    handleToggleCommentReaction(comment, r.emoji);
                  }}
                  className={`animate-pop inline-flex items-center gap-1 min-h-[28px] px-2 py-0.5 rounded-lg text-xs font-semibold tabular-nums border transition-transform active:scale-95 cursor-pointer ${
                    r.reactedByMe
                      ? 'bg-sky-50 dark:bg-sky-950/60 border-sky-300 dark:border-sky-700 text-sky-700 dark:text-sky-300'
                      : 'bg-slate-50 dark:bg-slate-900 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
                  }`}
                >
                  <EmojiText text={r.emoji} />
                  <span>{r.count}</span>
                </button>
              ))}

              {!isBanned && (
                <div className="relative">
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      if (!currentUser) {
                        onRequireAuth();
                        return;
                      }
                      if (!canUserInteract(currentUser)) {
                        onRestrictedAction?.('реакції на коментарі');
                        return;
                      }
                      setOpenReactionMenuCommentId((cur) =>
                        cur === comment.id ? null : comment.id
                      );
                    }}
                    aria-label="Додати реакцію"
                    title="Додати реакцію (або подвійний клік/тап)"
                    className={`min-h-[28px] px-2 rounded-lg border text-xs inline-flex items-center gap-1 transition-colors cursor-pointer ${
                      reactionMenuOpen
                        ? 'border-sky-300 dark:border-sky-700 bg-sky-50 dark:bg-sky-950/40 text-sky-600 dark:text-sky-400'
                        : 'border-slate-200 dark:border-slate-800 text-slate-500 hover:text-sky-600 dark:hover:text-sky-400 hover:bg-slate-100 dark:hover:bg-slate-800'
                    }`}
                  >
                    <SmilePlus className="w-3.5 h-3.5" />
                  </button>

                  {reactionMenuOpen && (
                    <div
                      onClick={(e) => e.stopPropagation()}
                      className="animate-dropdown-enter absolute left-0 bottom-full mb-1.5 z-30 p-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 shadow-xl flex items-center gap-0.5"
                    >
                      {reactionChoices.map((emoji) => {
                        const mine = groupedReactions.some(
                          (g) => g.emoji === emoji && g.reactedByMe
                        );
                        return (
                          <button
                            key={emoji}
                            type="button"
                            onClick={() => {
                              setOpenReactionMenuCommentId(null);
                              handleToggleCommentReaction(comment, emoji);
                            }}
                            aria-label={`Реакція ${emoji}`}
                            className={`w-8 h-8 rounded-lg text-base flex items-center justify-center transition-transform hover:scale-110 cursor-pointer ${
                              mine
                                ? 'bg-sky-100 dark:bg-sky-900/60 ring-1 ring-sky-500'
                                : 'hover:bg-slate-100 dark:hover:bg-slate-800'
                            }`}
                          >
                            <EmojiText text={emoji} />
                          </button>
                        );
                      })}
                    </div>
                  )}
                </div>
              )}

              {writable && depth < 2 && (
                <button
                  type="button"
                  onClick={() => {
                    setReplyTo(comment);
                    commentInputRef.current?.focus();
                  }}
                  className="min-h-[28px] px-1.5 text-xs font-semibold text-slate-500 hover:text-sky-600 dark:hover:text-sky-400 inline-flex items-center gap-1 cursor-pointer"
                >
                  <CornerDownRight className="w-3.5 h-3.5" />
                  Відповісти
                </button>
              )}
            </div>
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
            onOpenProfile={onOpenProfile}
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
            <div className="flex-1 min-w-0">
              <textarea
                ref={commentInputRef}
                rows={2}
                maxLength={500}
                value={replyText}
                onChange={(e) => setReplyText(e.target.value)}
                onClick={commentMention.syncMentionFromTarget}
                onKeyUp={commentMention.syncMentionFromTarget}
                onKeyDown={(e) => {
                  commentMention.handleMentionKeyDown(e);
                }}
                placeholder="Напишіть вашу відповідь..."
                className="w-full resize-none bg-transparent text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none"
              />
              <MentionSuggestionsPopup
                open={commentMention.isOpen}
                items={commentMention.items}
                loading={commentMention.loading}
                activeIndex={commentMention.activeIndex}
                targetRef={commentInputRef}
                placement="auto"
                onHoverIndex={commentMention.setActiveIndex}
                onSelect={commentMention.selectMention}
                onClose={commentMention.closeMentions}
              />

              {selectedSticker && (
                <div className="mt-1 mb-2 inline-flex items-start gap-1.5 p-1.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900">
                  <img
                    src={selectedSticker.url}
                    alt="Обраний стікер"
                    className="w-16 h-16 object-contain"
                  />
                  <button
                    type="button"
                    onClick={() => setSelectedSticker(null)}
                    aria-label="Прибрати стікер"
                    className="w-6 h-6 rounded-full hover:bg-slate-200 dark:hover:bg-slate-800 text-slate-500 flex items-center justify-center cursor-pointer"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>
              )}

              {error && (
                <p className="text-xs text-rose-600 dark:text-rose-400 mb-2">
                  {error}
                </p>
              )}

              <div className="flex items-center justify-between gap-2 pt-2">
                <div className="flex items-center gap-1.5">
                  <EmojiPickerButton
                    targetRef={commentInputRef}
                    value={replyText}
                    maxLength={500}
                    disabled={submitting}
                    onChange={setReplyText}
                    placement="auto"
                  />
                  <StickerPickerButton
                    currentUserId={currentUser.id}
                    disabled={submitting}
                    placement="auto"
                    refreshToken={stickerPickerRefresh}
                    onSelectSticker={(stk) => setSelectedSticker(stk)}
                    onOpenCatalog={() => setShowStickerCatalog(true)}
                  />
                  <button
                    type="button"
                    disabled={submitting}
                    onClick={() => setShowStickerCatalog(true)}
                    className="min-h-[36px] px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 text-xs font-semibold text-slate-600 dark:text-slate-300 inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer disabled:opacity-50"
                  >
                    <Sticker className="w-3.5 h-3.5 text-sky-500 shrink-0" />
                    <span className="hidden sm:inline">Стікери</span>
                  </button>
                  <span className="text-xs font-mono tabular-nums text-slate-400 ml-1">
                    {replyText.length}/500
                  </span>
                </div>
                <button
                  type="submit"
                  disabled={submitting || (!replyText.trim() && !selectedSticker)}
                  className="px-4 py-2 rounded-xl bg-sky-500 hover:bg-sky-600 text-white text-xs font-semibold transition-colors disabled:opacity-50 whitespace-nowrap cursor-pointer"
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

      <StickerCatalogModal
        open={showStickerCatalog}
        currentUser={currentUser}
        onClose={() => setShowStickerCatalog(false)}
        onRequireAuth={onRequireAuth}
        onCollectionChanged={() => setStickerPickerRefresh((n) => n + 1)}
      />
    </div>
  );
};
