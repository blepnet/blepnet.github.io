import {
  ChevronLeft,
  ChevronRight,
  Eye,
  Heart,
  Pause,
  Play,
  Trash2,
  X,
} from 'lucide-react';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { storyService } from '../services/storyService';
import type { Profile, StoryGroup, StoryViewersResult } from '../types';
import {
  canUserInteract,
  formatExactDateUk,
  formatRelativeTimeUk,
} from '../utils/textHelpers';
import { Avatar } from './Avatar';
import { ConfirmModal } from './ConfirmModal';
import { EmojiText } from './EmojiText';
import { UserIdentity } from './UserIdentity';

interface StoryViewerModalProps {
  groups: StoryGroup[];
  initialGroupIndex: number;
  initialStoryIndex?: number;
  currentUser: Profile | null;
  onClose: () => void;
  onOpenProfile: (username: string) => void;
  onStoryDeleted?: (storyId: string) => void;
  onStoryViewed?: (storyId: string) => void;
  onStoryLiked?: (storyId: string, liked: boolean, likesCount: number) => void;
  onRequireAuth?: () => void;
  onRestrictedAction?: (actionLabel?: string) => void;
}

const STORY_DURATION_MS = 5000;

export const StoryViewerModal: React.FC<StoryViewerModalProps> = ({
  groups,
  initialGroupIndex,
  initialStoryIndex = 0,
  currentUser,
  onClose,
  onOpenProfile,
  onStoryDeleted,
  onStoryViewed,
  onStoryLiked,
  onRequireAuth,
  onRestrictedAction,
}) => {
  const [groupIdx, setGroupIdx] = useState(initialGroupIndex);
  const [storyIdx, setStoryIdx] = useState(initialStoryIndex);
  const [paused, setPaused] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const [progress, setProgress] = useState(0);

  // Лайки історій (кількість видно всім)
  const [likeOverrides, setLikeOverrides] = useState<
    Record<string, { count: number; liked: boolean }>
  >({});
  const [likeBusy, setLikeBusy] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);

  // Перегляди історії (видно лише власнику історії)
  const [showViewers, setShowViewers] = useState(false);
  const [viewersMap, setViewersMap] = useState<
    Record<string, StoryViewersResult>
  >({});
  const [viewersLoading, setViewersLoading] = useState(false);
  const [viewersError, setViewersError] = useState<string | null>(null);

  const progressRef = useRef(0);
  const reportedViewIdsRef = useRef<Set<string>>(new Set());
  const onStoryViewedRef = useRef(onStoryViewed);
  const viewersReqSeqRef = useRef(0);

  useEffect(() => {
    onStoryViewedRef.current = onStoryViewed;
  }, [onStoryViewed]);

  useEffect(() => {
    progressRef.current = progress;
  }, [progress]);

  const activeGroup = groups[groupIdx] ?? null;
  const activeStory = activeGroup?.stories[storyIdx] ?? null;
  const currentUserId = currentUser?.id ?? null;
  const isStoryOwner = Boolean(
    currentUserId && activeStory && currentUserId === activeStory.author_id
  );

  // Позначка перегляду
  useEffect(() => {
    const storyId = activeStory?.id;
    if (!storyId) return;
    setActionError(null);
    if (!reportedViewIdsRef.current.has(storyId)) {
      reportedViewIdsRef.current.add(storyId);
      storyService.markStoryViewed(storyId, currentUserId).catch(() => {});
      onStoryViewedRef.current?.(storyId);
    }
  }, [activeStory?.id, currentUserId]);

  const loadViewers = useCallback(
    async (storyId: string, ownerId: string) => {
      const seq = ++viewersReqSeqRef.current;
      setViewersLoading(true);
      setViewersError(null);
      try {
        const res = await storyService.getStoryViewers(storyId, ownerId);
        if (viewersReqSeqRef.current !== seq) return;
        setViewersMap((prev) => ({ ...prev, [storyId]: res }));
      } catch (err) {
        if (viewersReqSeqRef.current !== seq) return;
        setViewersError(
          err instanceof Error
            ? err.message
            : 'Не вдалося завантажити перегляди.'
        );
      } finally {
        if (viewersReqSeqRef.current === seq) {
          setViewersLoading(false);
        }
      }
    },
    []
  );

  // Завантаження переглядів лише для автора/власника історії
  useEffect(() => {
    if (!activeStory?.id || !isStoryOwner || !currentUserId) return;
    loadViewers(activeStory.id, currentUserId);
  }, [activeStory?.id, isStoryOwner, currentUserId, loadViewers]);

  const advanceStory = () => {
    if (!activeGroup) {
      onClose();
      return;
    }
    setShowViewers(false);
    if (storyIdx < activeGroup.stories.length - 1) {
      setStoryIdx((i) => i + 1);
      setProgress(0);
    } else if (groupIdx < groups.length - 1) {
      setGroupIdx((g) => g + 1);
      setStoryIdx(0);
      setProgress(0);
    } else {
      onClose();
    }
  };

  const prevStory = () => {
    setShowViewers(false);
    if (storyIdx > 0) {
      setStoryIdx((i) => i - 1);
      setProgress(0);
    } else if (groupIdx > 0) {
      const prevGroup = groups[groupIdx - 1];
      setGroupIdx(groupIdx - 1);
      setStoryIdx(Math.max(0, prevGroup.stories.length - 1));
      setProgress(0);
    } else {
      setProgress(0);
    }
  };

  useEffect(() => {
    if (
      !activeGroup ||
      !activeStory ||
      paused ||
      confirmDelete ||
      showViewers
    ) {
      return;
    }

    const startTime =
      Date.now() - (progressRef.current / 100) * STORY_DURATION_MS;
    const interval = window.setInterval(() => {
      const elapsed = Date.now() - startTime;
      const pct = Math.min(100, (elapsed / STORY_DURATION_MS) * 100);
      setProgress(pct);
      if (pct >= 100) {
        window.clearInterval(interval);
        advanceStory();
      }
    }, 50);

    return () => window.clearInterval(interval);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [groupIdx, storyIdx, paused, confirmDelete, showViewers, groups]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (showViewers) {
          setShowViewers(false);
          return;
        }
        onClose();
      }
      if (showViewers) return;
      if (e.key === 'ArrowRight') advanceStory();
      if (e.key === 'ArrowLeft') prevStory();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [groupIdx, storyIdx, groups, showViewers]);

  if (!activeGroup || !activeStory) return null;

  const canDeleteActiveStory =
    Boolean(currentUser) &&
    ((currentUser!.id === activeStory.author_id &&
      currentUser!.status !== 'banned') ||
      currentUser!.role === 'owner' ||
      currentUser!.role === 'moderator');

  const likeState = likeOverrides[activeStory.id] ?? {
    count: activeStory.likes_count ?? 0,
    liked: Boolean(activeStory.is_liked),
  };

  const activeViewers = viewersMap[activeStory.id];

  const handleToggleLike = async (e: React.MouseEvent) => {
    e.stopPropagation();
    if (!currentUser) {
      if (onRequireAuth) {
        onClose();
        onRequireAuth();
      } else {
        setActionError('Увійдіть, щоб вподобати історію.');
      }
      return;
    }
    if (!canUserInteract(currentUser)) {
      onRestrictedAction?.('вподобання історії');
      return;
    }
    if (likeBusy) return;

    const prevLiked = likeState.liked;
    const prevCount = likeState.count;
    const nextLiked = !prevLiked;
    const nextCount = Math.max(0, prevCount + (nextLiked ? 1 : -1));

    setActionError(null);
    setLikeOverrides((prev) => ({
      ...prev,
      [activeStory.id]: { count: nextCount, liked: nextLiked },
    }));
    setLikeBusy(true);

    try {
      const serverLiked = await storyService.toggleStoryLike(
        activeStory.id,
        currentUser.id,
        prevLiked
      );
      const finalCount = Math.max(
        0,
        prevCount + (serverLiked === prevLiked ? 0 : serverLiked ? 1 : -1)
      );
      setLikeOverrides((prev) => ({
        ...prev,
        [activeStory.id]: { count: finalCount, liked: serverLiked },
      }));
      onStoryLiked?.(activeStory.id, serverLiked, finalCount);
    } catch (err) {
      setLikeOverrides((prev) => ({
        ...prev,
        [activeStory.id]: { count: prevCount, liked: prevLiked },
      }));
      setActionError(
        err instanceof Error ? err.message : 'Не вдалося оновити вподобання.'
      );
    } finally {
      setLikeBusy(false);
    }
  };

  const handleOpenViewers = (e: React.MouseEvent) => {
    e.stopPropagation();
    if (!isStoryOwner || !activeStory || !currentUserId) return;
    setShowViewers(true);
    loadViewers(activeStory.id, currentUserId);
  };

  const handleDeleteCurrentStory = async () => {
    setDeleting(true);
    setDeleteError(null);
    try {
      await storyService.deleteStory(
        activeStory.id,
        activeStory.storage_path,
        activeStory.image_url
      );
      setConfirmDelete(false);
      setDeleting(false);
      onStoryDeleted?.(activeStory.id);
      onClose();
    } catch (err) {
      setDeleteError(
        err instanceof Error ? err.message : 'Не вдалося видалити історію.'
      );
      setConfirmDelete(false);
      setDeleting(false);
    }
  };

  return (
    <div
      className="animate-modal-backdrop fixed inset-0 z-50 bg-slate-950/95 flex items-center justify-center p-0 sm:p-4"
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="animate-modal-enter relative w-full max-w-md h-full sm:h-[85vh] sm:max-h-[760px] bg-slate-900 sm:rounded-2xl overflow-hidden flex flex-col justify-between shadow-2xl"
      >
        {/* Верхній прогрес-бар + автор */}
        <div className="relative z-20 p-3.5 bg-gradient-to-b from-black/75 via-black/40 to-transparent">
          <div className="flex gap-1 mb-3">
            {activeGroup.stories.map((s, idx) => {
              let widthPct = 0;
              if (idx < storyIdx) widthPct = 100;
              else if (idx === storyIdx) widthPct = progress;
              return (
                <div
                  key={s.id}
                  className="flex-1 h-1 bg-white/25 rounded-full overflow-hidden"
                >
                  <div
                    className="h-full bg-white transition-[width] duration-75"
                    style={{ width: `${widthPct}%` }}
                  />
                </div>
              );
            })}
          </div>

          <div className="flex items-center justify-between gap-2 text-white">
            <button
              type="button"
              onClick={() => {
                onClose();
                onOpenProfile(activeGroup.author.username);
              }}
              className="flex items-center gap-2.5 min-w-0 cursor-pointer transition-opacity hover:opacity-90"
            >
              <Avatar profile={activeGroup.author} size="sm" />
              <span className="text-left min-w-0 block">
                <span className="block text-sm font-semibold truncate">
                  <EmojiText text={activeGroup.author.display_name} />
                </span>
                <span
                  title={formatExactDateUk(activeStory.created_at)}
                  className="block text-[11px] text-slate-300 tabular-nums"
                >
                  @{activeGroup.author.username} ·{' '}
                  {formatRelativeTimeUk(activeStory.created_at)}
                </span>
              </span>
            </button>

            <div className="flex items-center gap-1 shrink-0">
              <button
                type="button"
                onClick={() => setPaused((p) => !p)}
                aria-label={paused ? 'Продовжити' : 'Пауза'}
                className="min-h-[40px] min-w-[40px] rounded-full hover:bg-white/15 active:scale-90 flex items-center justify-center transition-all duration-150 cursor-pointer"
              >
                {paused ? (
                  <Play className="w-4 h-4" />
                ) : (
                  <Pause className="w-4 h-4" />
                )}
              </button>

              {canDeleteActiveStory && (
                <button
                  type="button"
                  onClick={() => {
                    setDeleteError(null);
                    setConfirmDelete(true);
                  }}
                  aria-label="Видалити історію"
                  className="min-h-[40px] min-w-[40px] rounded-full hover:bg-rose-500/30 active:scale-90 text-rose-300 flex items-center justify-center transition-all duration-150 cursor-pointer"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              )}

              <button
                type="button"
                onClick={onClose}
                aria-label="Закрити історію"
                className="min-h-[40px] min-w-[40px] rounded-full hover:bg-white/15 active:scale-90 flex items-center justify-center transition-all duration-150 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
          </div>

          {(deleteError || actionError) && (
            <div className="mt-2 px-3 py-1.5 rounded-xl bg-rose-500/90 text-white text-xs font-medium text-center animate-slide-up">
              {deleteError || actionError}
            </div>
          )}
        </div>

        {/* Зображення історії + зони перемикання */}
        <img
          key={activeStory.id}
          src={activeStory.image_url}
          alt={activeStory.caption || 'Історія BlepNet'}
          referrerPolicy="no-referrer"
          className="animate-story-enter absolute inset-0 w-full h-full object-cover"
        />

        <div className="absolute inset-0 z-10 flex">
          <button
            type="button"
            aria-label="Попередня історія"
            onClick={prevStory}
            className="w-1/3 h-full focus:outline-none cursor-pointer"
          />
          <button
            type="button"
            aria-label="Пауза або продовження"
            onClick={() => setPaused((p) => !p)}
            className="w-1/3 h-full focus:outline-none cursor-pointer"
          />
          <button
            type="button"
            aria-label="Наступна історія"
            onClick={advanceStory}
            className="w-1/3 h-full focus:outline-none cursor-pointer"
          />
        </div>

        {/* Кнопки навігації по боках на десктопі */}
        <button
          type="button"
          onClick={prevStory}
          aria-label="Назад"
          className="hidden sm:flex absolute left-2 top-1/2 -translate-y-1/2 z-20 w-9 h-9 rounded-full bg-black/40 hover:bg-black/65 active:scale-90 text-white items-center justify-center transition-all duration-150 cursor-pointer"
        >
          <ChevronLeft className="w-5 h-5" />
        </button>
        <button
          type="button"
          onClick={advanceStory}
          aria-label="Вперед"
          className="hidden sm:flex absolute right-2 top-1/2 -translate-y-1/2 z-20 w-9 h-9 rounded-full bg-black/40 hover:bg-black/65 active:scale-90 text-white items-center justify-center transition-all duration-150 cursor-pointer"
        >
          <ChevronRight className="w-5 h-5" />
        </button>

        {/* Нижня панель: підпис, перегляди (лише для власника) та лайки (для всіх) */}
        <div
          key={`${activeStory.id}-bottom`}
          onClick={(e) => e.stopPropagation()}
          className="relative z-20 px-4 pb-4 pt-10 bg-gradient-to-t from-black/85 via-black/45 to-transparent text-white space-y-3"
        >
          {activeStory.caption && (
            <p className="animate-slide-up text-sm leading-relaxed text-center select-text">
              <EmojiText text={activeStory.caption} />
            </p>
          )}

          <div className="flex items-center justify-between gap-3">
            <div>
              {isStoryOwner && (
                <button
                  type="button"
                  onClick={handleOpenViewers}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-black/45 hover:bg-black/65 border border-white/15 text-xs font-semibold text-white transition-colors cursor-pointer"
                >
                  <Eye className="w-4 h-4 text-sky-300" />
                  <span className="tabular-nums">
                    {activeViewers
                      ? activeViewers.totalCount
                      : viewersError
                      ? '!'
                      : '…'}
                  </span>
                  <span className="text-white/80">Перегляди</span>
                </button>
              )}
            </div>

            <button
              type="button"
              onClick={handleToggleLike}
              disabled={likeBusy}
              aria-label={
                likeState.liked ? 'Прибрати вподобання' : 'Вподобати історію'
              }
              className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full border text-xs font-semibold transition-all active:scale-95 cursor-pointer ${
                likeState.liked
                  ? 'bg-rose-500/90 border-rose-400 text-white shadow-sm'
                  : 'bg-black/45 hover:bg-black/65 border-white/15 text-white'
              }`}
            >
              <Heart
                className={`w-4 h-4 transition-transform ${
                  likeState.liked ? 'fill-current scale-110' : ''
                }`}
              />
              <span className="tabular-nums">{likeState.count}</span>
            </button>
          </div>
        </div>

        {/* Список глядачів історії (доступно виключно власнику історії) */}
        {showViewers && isStoryOwner && (
          <div
            onClick={() => setShowViewers(false)}
            className="animate-modal-backdrop absolute inset-0 z-30 bg-black/60 backdrop-blur-[2px] flex flex-col justify-end"
          >
            <div
              onClick={(e) => e.stopPropagation()}
              className="animate-slide-up bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 rounded-t-2xl max-h-[68%] flex flex-col shadow-2xl border-t border-slate-200 dark:border-slate-800"
            >
              <div className="px-4 py-3 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-2 shrink-0">
                <div className="min-w-0">
                  <h3 className="text-sm font-bold flex items-center gap-1.5">
                    <Eye className="w-4 h-4 text-sky-500 shrink-0" />
                    <span>
                      Перегляди{' '}
                      {activeViewers ? `(${activeViewers.totalCount})` : ''}
                    </span>
                  </h3>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400">
                    Кожен перегляд зберігається у списку 7 днів
                  </p>
                </div>

                <button
                  type="button"
                  onClick={() => setShowViewers(false)}
                  aria-label="Закрити список переглядів"
                  className="min-h-[34px] min-w-[34px] rounded-full hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center justify-center cursor-pointer shrink-0"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              {activeViewers?.filteredByFollows && (
                <div className="px-4 py-2 bg-sky-50 dark:bg-sky-950/40 border-b border-sky-100 dark:border-sky-900/50 text-[11px] font-medium text-sky-700 dark:text-sky-300 shrink-0">
                  Переглядів понад 100 — у списку показано лише ваші підписки та
                  підписників.
                </div>
              )}

              <div className="min-h-0 flex-auto overflow-y-auto overscroll-contain divide-y divide-slate-100 dark:divide-slate-800/80">
                {viewersLoading && !activeViewers ? (
                  <div className="p-4 space-y-3">
                    {[0, 1, 2].map((i) => (
                      <div
                        key={i}
                        className="flex items-center gap-3 animate-pulse"
                      >
                        <div className="w-9 h-9 rounded-full bg-slate-200 dark:bg-slate-800 shrink-0" />
                        <div className="flex-1 space-y-1.5">
                          <div className="w-28 h-3 rounded bg-slate-200 dark:bg-slate-800" />
                          <div className="w-20 h-2.5 rounded bg-slate-200 dark:bg-slate-800" />
                        </div>
                      </div>
                    ))}
                  </div>
                ) : viewersError && !activeViewers ? (
                  <div className="p-5 text-center space-y-2">
                    <p className="text-xs text-rose-600 dark:text-rose-400">
                      {viewersError}
                    </p>
                    {currentUserId && (
                      <button
                        type="button"
                        onClick={() =>
                          loadViewers(activeStory.id, currentUserId)
                        }
                        className="px-3 py-1.5 rounded-lg bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 cursor-pointer"
                      >
                        Спробувати ще раз
                      </button>
                    )}
                  </div>
                ) : !activeViewers || activeViewers.viewers.length === 0 ? (
                  <p className="p-6 text-center text-xs text-slate-500 dark:text-slate-400">
                    {activeViewers?.filteredByFollows
                      ? 'Серед ваших підписок і підписників поки немає переглядів за останні 7 днів.'
                      : 'Поки що ніхто не переглядав цю історію за останні 7 днів.'}
                  </p>
                ) : (
                  activeViewers.viewers.map((item) => (
                    <button
                      key={item.viewer.id}
                      type="button"
                      onClick={() => {
                        setShowViewers(false);
                        onClose();
                        onOpenProfile(item.viewer.username);
                      }}
                      className="w-full px-4 py-2.5 flex items-center justify-between gap-3 hover:bg-slate-50 dark:hover:bg-slate-800/60 text-left transition-colors cursor-pointer"
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <Avatar profile={item.viewer} size="sm" />
                        <div className="min-w-0">
                          <UserIdentity profile={item.viewer} compact />
                        </div>
                      </div>
                      <span
                        title={formatExactDateUk(item.viewed_at)}
                        className="text-[11px] text-slate-400 dark:text-slate-500 tabular-nums shrink-0"
                      >
                        {formatRelativeTimeUk(item.viewed_at)}
                      </span>
                    </button>
                  ))
                )}
              </div>
            </div>
          </div>
        )}
      </div>

      <ConfirmModal
        open={confirmDelete}
        title="Видалити цю історію?"
        description="Історію та її зображення буде назавжди видалено зі стрічки, профілю та сховища."
        confirmLabel="Видалити"
        tone="danger"
        busy={deleting}
        onCancel={() => {
          if (!deleting) setConfirmDelete(false);
        }}
        onConfirm={handleDeleteCurrentStory}
      />
    </div>
  );
};
