import { ImagePlus, Plus, X } from 'lucide-react';
import React, { useCallback, useEffect, useState } from 'react';
import { storyService } from '../services/storyService';
import type { Profile, StoryGroup } from '../types';
import { canUserWrite } from '../utils/textHelpers';
import { Avatar } from './Avatar';
import { StoryViewerModal } from './StoryViewerModal';

interface StoriesBarProps {
  currentUser: Profile | null;
  filterMode?: 'all' | 'following';
  onRequireAuth: () => void;
  onOpenProfile: (username: string) => void;
  onRestrictedAction?: (actionLabel?: string) => void;
}

export const StoriesBar: React.FC<StoriesBarProps> = ({
  currentUser,
  filterMode = 'all',
  onRequireAuth,
  onOpenProfile,
  onRestrictedAction,
}) => {
  const [groups, setGroups] = useState<StoryGroup[]>([]);
  const [loading, setLoading] = useState(true);
  const [activeViewer, setActiveViewer] = useState<{
    groupIdx: number;
    storyIdx: number;
  } | null>(null);

  // Add story modal state
  const [showAddModal, setShowAddModal] = useState(false);
  const [storyFile, setStoryFile] = useState<File | null>(null);
  const [storyPreview, setStoryPreview] = useState<string | null>(null);
  const [storyCaption, setStoryCaption] = useState('');
  const [uploading, setUploading] = useState(false);
  const [uploadError, setUploadError] = useState<string | null>(null);

  const loadStories = useCallback(async () => {
    setLoading(true);
    try {
      const data = await storyService.getActiveStoryGroups({
        viewerId: currentUser?.id ?? null,
        onlyFollowing: filterMode === 'following',
      });
      setGroups(data);
    } catch {
      setGroups([]);
    } finally {
      setLoading(false);
    }
  }, [currentUser?.id, filterMode]);

  useEffect(() => {
    loadStories();
  }, [loadStories]);

  useEffect(() => {
    return () => {
      if (storyPreview) {
        URL.revokeObjectURL(storyPreview);
      }
    };
  }, [storyPreview]);

  const handleOpenAdd = () => {
    if (!currentUser) {
      onRequireAuth();
      return;
    }
    if (!canUserWrite(currentUser)) {
      onRestrictedAction?.('додавання історії');
      return;
    }
    setShowAddModal(true);
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (storyPreview) URL.revokeObjectURL(storyPreview);
    setStoryFile(file);
    setStoryPreview(URL.createObjectURL(file));
    setUploadError(null);
  };

  const handlePublishStory = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!currentUser || !storyFile) return;
    setUploading(true);
    setUploadError(null);
    try {
      await storyService.createStory({
        authorId: currentUser.id,
        imageFile: storyFile,
        caption: storyCaption,
      });
      if (storyPreview) URL.revokeObjectURL(storyPreview);
      setStoryFile(null);
      setStoryPreview(null);
      setStoryCaption('');
      setShowAddModal(false);
      await loadStories();
    } catch (err) {
      setUploadError(
        err instanceof Error ? err.message : 'Не вдалося додати історію.'
      );
    } finally {
      setUploading(false);
    }
  };

  const writable = !currentUser || canUserWrite(currentUser);

  return (
    <>
      <div className="px-4 py-3 border-b border-slate-200 dark:border-slate-800 flex items-center gap-3.5 overflow-x-auto no-scrollbar">
        {/* Кнопка додавання історії */}
        <button
          type="button"
          onClick={handleOpenAdd}
          className={`flex flex-col items-center gap-1.5 shrink-0 group cursor-pointer ${
            writable ? '' : 'opacity-70'
          }`}
        >
          <span className="relative w-14 h-14 rounded-full p-0.5 border-2 border-dashed border-sky-400 dark:border-sky-600 flex items-center justify-center bg-sky-50/70 dark:bg-sky-950/30 group-hover:bg-sky-100 dark:group-hover:bg-sky-950/60 transition-colors">
            {currentUser ? (
              <Avatar profile={currentUser} size="full" />
            ) : (
              <Plus className="w-5 h-5 text-sky-600 dark:text-sky-400" />
            )}
            <span className="absolute -bottom-0.5 -right-0.5 w-5 h-5 rounded-full bg-sky-500 text-white flex items-center justify-center border-2 border-white dark:border-slate-950">
              <Plus className="w-3 h-3" />
            </span>
          </span>
          <span className="text-[11px] font-medium text-slate-600 dark:text-slate-400 max-w-[64px] truncate">
            Ваша історія
          </span>
        </button>

        {loading &&
          [0, 1, 2].map((i) => (
            <div key={i} className="flex flex-col items-center gap-1.5 shrink-0">
              <div className="w-14 h-14 rounded-full bg-slate-200 dark:bg-slate-800 animate-pulse" />
              <div className="w-10 h-2.5 rounded bg-slate-200 dark:bg-slate-800 animate-pulse" />
            </div>
          ))}

        {!loading &&
          groups.map((group, idx) => {
            const hasUnviewed =
              group.has_unviewed ?? group.stories.some((s) => !s.is_viewed);
            return (
              <button
                key={group.author.id}
                type="button"
                onClick={() => {
                  const firstUnviewedIdx = group.stories.findIndex(
                    (s) => !s.is_viewed
                  );
                  setActiveViewer({
                    groupIdx: idx,
                    storyIdx: firstUnviewedIdx >= 0 ? firstUnviewedIdx : 0,
                  });
                }}
                className="flex flex-col items-center gap-1.5 shrink-0 group cursor-pointer"
              >
                <span
                  className={`block w-14 h-14 rounded-full p-[2.5px] transition-all duration-300 group-hover:scale-105 ${
                    hasUnviewed
                      ? 'bg-gradient-to-tr from-sky-500 via-cyan-400 to-teal-400 shadow-sm shadow-sky-500/20'
                      : 'bg-slate-300 dark:bg-slate-700'
                  }`}
                >
                  <span className="block w-full h-full rounded-full p-[2px] bg-white dark:bg-slate-950">
                    <Avatar
                      profile={group.author}
                      size="full"
                      className="border-0"
                    />
                  </span>
                </span>
                <span
                  className={`text-[11px] max-w-[66px] truncate transition-colors ${
                    hasUnviewed
                      ? 'font-semibold text-slate-900 dark:text-slate-100'
                      : 'font-medium text-slate-500 dark:text-slate-400'
                  }`}
                >
                  @{group.author.username}
                </span>
              </button>
            );
          })}

        {!loading && groups.length === 0 && (
          <span className="text-xs text-slate-400 dark:text-slate-500">
            {filterMode === 'following'
              ? 'Немає активних історій від підписок за останні 24 години'
              : 'Поки немає активних історій за останні 24 години'}
          </span>
        )}
      </div>

      {activeViewer !== null && groups[activeViewer.groupIdx] && (
        <StoryViewerModal
          groups={groups}
          initialGroupIndex={activeViewer.groupIdx}
          initialStoryIndex={activeViewer.storyIdx}
          currentUser={currentUser}
          onClose={() => {
            setActiveViewer(null);
            setGroups((prev) =>
              [...prev].sort((a, b) => {
                const aUnviewed =
                  a.has_unviewed ?? a.stories.some((s) => !s.is_viewed);
                const bUnviewed =
                  b.has_unviewed ?? b.stories.some((s) => !s.is_viewed);
                return (bUnviewed ? 1 : 0) - (aUnviewed ? 1 : 0);
              })
            );
          }}
          onOpenProfile={onOpenProfile}
          onRequireAuth={onRequireAuth}
          onRestrictedAction={onRestrictedAction}
          onStoryLiked={(storyId, liked, likesCount) => {
            setGroups((prev) =>
              prev.map((g) => ({
                ...g,
                stories: g.stories.map((s) =>
                  s.id === storyId
                    ? { ...s, is_liked: liked, likes_count: likesCount }
                    : s
                ),
              }))
            );
          }}
          onStoryViewed={(viewedId) => {
            setGroups((prev) =>
              prev.map((g) => {
                if (!g.stories.some((s) => s.id === viewedId)) return g;
                const nextStories = g.stories.map((s) =>
                  s.id === viewedId ? { ...s, is_viewed: true } : s
                );
                return {
                  ...g,
                  stories: nextStories,
                  has_unviewed: nextStories.some((s) => !s.is_viewed),
                };
              })
            );
          }}
          onStoryDeleted={() => {
            setActiveViewer(null);
            loadStories();
          }}
        />
      )}

      {/* Модалка додавання історії */}
      {showAddModal && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-sm flex items-center justify-center p-4 animate-modal-backdrop"
          onClick={() => setShowAddModal(false)}
        >
          <form
            onClick={(e) => e.stopPropagation()}
            onSubmit={handlePublishStory}
            className="w-full max-w-md bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-6 shadow-xl animate-modal-enter"
          >
            <div className="flex items-center justify-between mb-4">
              <h3 className="text-lg font-bold text-slate-900 dark:text-slate-100">
                Нова історія (24 год у стрічці)
              </h3>
              <button
                type="button"
                onClick={() => setShowAddModal(false)}
                className="min-h-[40px] min-w-[40px] rounded-full hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center justify-center text-slate-500 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <label className="block border-2 border-dashed border-slate-300 dark:border-slate-700 rounded-2xl p-4 text-center cursor-pointer hover:border-sky-500 transition-colors mb-4">
              <input
                type="file"
                accept="image/jpeg,image/png,image/webp"
                onChange={handleFileChange}
                className="hidden"
              />
              {storyPreview ? (
                <img
                  src={storyPreview}
                  alt="Прев’ю історії"
                  className="max-h-72 mx-auto rounded-xl object-contain"
                />
              ) : (
                <div className="py-10 flex flex-col items-center gap-2 text-slate-500 dark:text-slate-400">
                  <ImagePlus className="w-8 h-8 text-sky-500" />
                  <span className="text-sm font-medium">
                    Натисніть, щоб обрати фото для історії
                  </span>
                  <span className="text-xs text-slate-400">
                    Збережеться у профілі та буде в стрічці 24 години
                  </span>
                </div>
              )}
            </label>

            <div className="mb-4">
              <div className="flex items-center justify-between mb-1">
                <label className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                  Короткий підпис
                </label>
                <span className="text-xs font-mono tabular-nums text-slate-400">
                  {storyCaption.length}/140
                </span>
              </div>
              <input
                type="text"
                maxLength={140}
                value={storyCaption}
                onChange={(e) => setStoryCaption(e.target.value)}
                placeholder="Що відбувається зараз?"
                className="w-full px-3 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:border-sky-500"
              />
            </div>

            {uploadError && (
              <p className="text-xs text-rose-600 dark:text-rose-400 mb-3">
                {uploadError}
              </p>
            )}

            <button
              type="submit"
              disabled={!storyFile || uploading}
              className="w-full py-2.5 px-4 rounded-xl bg-sky-500 hover:bg-sky-600 text-white text-sm font-semibold transition-colors disabled:opacity-50 cursor-pointer"
            >
              {uploading ? 'Публікація...' : 'Опублікувати історію'}
            </button>
          </form>
        </div>
      )}
    </>
  );
};
