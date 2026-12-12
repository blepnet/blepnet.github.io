import {
  ArrowLeft,
  BadgeCheck,
  Ban,
  Bookmark,
  Cake,
  Calendar,
  Camera,
  Crown,
  ExternalLink,
  FileText,
  Images,
  Lock,
  Mail,
  MoreHorizontal,
  Pencil,
  Plus,
  Repeat2,
  Settings,
  Shield,
  Trash2,
  Users,
  VolumeX,
  X,
} from 'lucide-react';
import React, { useEffect, useRef, useState } from 'react';
import {
  activityService,
  formatActivityStatus,
} from '../services/activityService';
import { dmService } from '../services/dmService';
import { postService } from '../services/postService';
import { profileService } from '../services/profileService';
import { storyService } from '../services/storyService';
import type {
  FeedItem,
  Post,
  Profile,
  ProfileLink,
  StoryItem,
  UserRole,
  UserStatus,
} from '../types';
import {
  getBannerGradientClass,
  INTEREST_OPTIONS,
  resolveBannerId,
} from '../utils/bannerPresets';
import {
  canUserInteract,
  formatBirthdayUk,
  formatExactDateUk,
  formatRelativeTimeUk,
  isProfileBanned,
  isProfileMuted,
} from '../utils/textHelpers';
import type { UserPreferences } from '../utils/userSettings';
import { Avatar } from './Avatar';
import { BannerPicker } from './BannerPicker';
import { BirthdayPicker } from './BirthdayPicker';
import { ConfirmModal } from './ConfirmModal';
import { EmojiText } from './EmojiText';
import { PostCard } from './PostCard';
import { StoryViewerModal } from './StoryViewerModal';
import { UserIdentity } from './UserIdentity';

interface ProfileViewProps {
  username: string;
  currentUser: Profile | null;
  preferences?: UserPreferences | null;
  compactFeed?: boolean;
  hideSensitiveMedia?: boolean;
  onBack: () => void;
  onOpenProfile: (username: string) => void;
  onOpenPost: (post: Post) => void;
  onSelectHashtag: (tag: string) => void;
  onRequireAuth: () => void;
  onStartDm: (otherUserId: string) => void | Promise<void>;
  onOpenSettings?: () => void;
  onCurrentUserUpdated: (updated: Profile) => void;
  onRestrictedAction?: (actionLabel?: string) => void;
}

export const ProfileView: React.FC<ProfileViewProps> = ({
  username,
  currentUser,
  preferences = null,
  compactFeed = false,
  hideSensitiveMedia = true,
  onBack,
  onOpenProfile,
  onOpenPost,
  onSelectHashtag,
  onRequireAuth,
  onStartDm,
  onOpenSettings,
  onCurrentUserUpdated,
  onRestrictedAction,
}) => {
  const [profile, setProfile] = useState<Profile | null>(null);
  const [posts, setPosts] = useState<FeedItem[]>([]);
  const [reposts, setReposts] = useState<FeedItem[]>([]);
  const [bookmarks, setBookmarks] = useState<FeedItem[]>([]);
  const [stories, setStories] = useState<StoryItem[]>([]);
  const [activeTab, setActiveTab] = useState<
    'posts' | 'reposts' | 'stories' | 'bookmarks'
  >('posts');
  const [activeStoryIdx, setActiveStoryIdx] = useState<number | null>(null);
  const [loading, setLoading] = useState(true);
  const [followBusy, setFollowBusy] = useState(false);

  // Edit profile modal
  const [showEdit, setShowEdit] = useState(false);
  const [editDisplayName, setEditDisplayName] = useState('');
  const [editBio, setEditBio] = useState('');
  const [editLinks, setEditLinks] = useState<ProfileLink[]>([]);
  const [editBannerColor, setEditBannerColor] = useState<number>(1);
  const [editBirthday, setEditBirthday] = useState<string | null>(null);
  const [editInterests, setEditInterests] = useState<string[]>([]);
  const [editShowOwnerBadge, setEditShowOwnerBadge] = useState(true);
  const [avatarFile, setAvatarFile] = useState<File | null>(null);
  const [avatarPreview, setAvatarPreview] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [editError, setEditError] = useState<string | null>(null);

  // Moderation action state
  const [modBusy, setModBusy] = useState(false);
  const [modError, setModError] = useState<string | null>(null);
  const [showModMenu, setShowModMenu] = useState(false);
  const [pendingModConfirm, setPendingModConfirm] = useState<{
    title: string;
    description: string;
    confirmLabel: string;
    tone: 'primary' | 'danger';
    updates: {
      role?: UserRole;
      is_verified?: boolean;
      status?: UserStatus;
      muted_until?: string | null;
    };
  } | null>(null);

  // Followers / Following modal
  const [followModalType, setFollowModalType] = useState<
    'followers' | 'following' | null
  >(null);
  const [followList, setFollowList] = useState<Profile[]>([]);
  const [followListLoading, setFollowListLoading] = useState(false);
  const [followListError, setFollowListError] = useState<string | null>(null);
  const [dmAccess, setDmAccess] = useState<{
    allowed: boolean;
    reason: string | null;
  } | null>(null);
  const [dmNotice, setDmNotice] = useState<string | null>(null);

  const modMenuRef = useRef<HTMLDivElement | null>(null);
  const blobUrlRef = useRef<string | null>(null);
  const loadSeqRef = useRef(0);

  useEffect(() => {
    return () => {
      if (blobUrlRef.current) {
        URL.revokeObjectURL(blobUrlRef.current);
      }
    };
  }, []);

  useEffect(() => {
    if (!showModMenu) return;
    const handleOutside = (e: MouseEvent) => {
      if (
        modMenuRef.current &&
        !modMenuRef.current.contains(e.target as Node)
      ) {
        setShowModMenu(false);
      }
    };
    const handleEscape = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setShowModMenu(false);
    };
    document.addEventListener('mousedown', handleOutside);
    document.addEventListener('keydown', handleEscape);
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      document.removeEventListener('keydown', handleEscape);
    };
  }, [showModMenu]);

  useEffect(() => {
    if (!followModalType) return;
    const handleEscape = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setFollowModalType(null);
    };
    document.addEventListener('keydown', handleEscape);
    return () => document.removeEventListener('keydown', handleEscape);
  }, [followModalType]);

  useEffect(() => {
    if (!currentUser || !profile || currentUser.id === profile.id) {
      setDmAccess(null);
      return;
    }
    let cancelled = false;
    dmService
      .checkDmAccess(currentUser.id, profile.id, preferences)
      .then((res) => {
        if (!cancelled) setDmAccess(res);
      })
      .catch(() => {
        if (!cancelled) setDmAccess(null);
      });
    return () => {
      cancelled = true;
    };
  }, [currentUser, profile, preferences]);

  useEffect(() => {
    const seq = ++loadSeqRef.current;
    setLoading(true);
    setProfile(null);
    setPosts([]);
    setReposts([]);
    setBookmarks([]);
    setStories([]);
    setActiveTab('posts');
    setActiveStoryIdx(null);
    setModError(null);
    setDmNotice(null);
    setDmAccess(null);
    setShowModMenu(false);
    setFollowModalType(null);

    const run = async () => {
      try {
        const p = await profileService.getProfileByUsername(
          username,
          currentUser?.id ?? null
        );
        if (loadSeqRef.current !== seq) return;

        setProfile(p);
        if (p) {
          const viewingOwn = Boolean(currentUser && currentUser.id === p.id);
          const [feed, repostsFeed, bookmarksFeed, userStories] =
            await Promise.all([
              postService.getFeed({
                tab: 'user',
                viewerId: currentUser?.id ?? null,
                targetUserId: p.id,
                page: 0,
                pageSize: 30,
              }),
              postService
                .getFeed({
                  tab: 'user_reposts',
                  viewerId: currentUser?.id ?? null,
                  targetUserId: p.id,
                  page: 0,
                  pageSize: 30,
                })
                .catch(() => ({ items: [], hasMore: false })),
              viewingOwn && currentUser
                ? postService
                    .getFeed({
                      tab: 'bookmarks',
                      viewerId: currentUser.id,
                      page: 0,
                      pageSize: 30,
                    })
                    .catch(() => ({ items: [], hasMore: false }))
                : Promise.resolve({ items: [], hasMore: false }),
              storyService
                .getUserStories(p.id, currentUser?.id ?? null)
                .catch(() => []),
            ]);
          if (loadSeqRef.current !== seq) return;

          setPosts(feed.items);
          setReposts(repostsFeed.items);
          setBookmarks(bookmarksFeed.items);
          setStories(userStories.filter((s) => s.author_id === p.id));
        }
      } catch (err) {
        if (loadSeqRef.current !== seq) return;
        setProfile(null);
        setPosts([]);
        setReposts([]);
        setBookmarks([]);
        setStories([]);
        setModError(
          err instanceof Error ? err.message : 'Не вдалося завантажити профіль.'
        );
      } finally {
        if (loadSeqRef.current === seq) {
          setLoading(false);
        }
      }
    };

    run();
  }, [username, currentUser?.id]);

  const isOwn = Boolean(currentUser && profile && currentUser.id === profile.id);
  const showRepostsTab = reposts.length > 0;

  useEffect(() => {
    if (activeTab === 'reposts' && !showRepostsTab) {
      setActiveTab('posts');
    } else if (activeTab === 'bookmarks' && !isOwn) {
      setActiveTab('posts');
    }
  }, [activeTab, showRepostsTab, isOwn]);

  const isViewerBanned = isProfileBanned(currentUser);
  const canEditOwn = isOwn && !isViewerBanned;
  const isOwner = currentUser?.role === 'owner';
  const isMod = currentUser?.role === 'moderator';
  const canModerateTarget =
    Boolean(currentUser && profile && currentUser.id !== profile.id) &&
    profile?.role !== 'owner' &&
    (isOwner || (isMod && profile?.role === 'user'));

  const handleToggleFollow = async () => {
    if (!currentUser) {
      onRequireAuth();
      return;
    }
    if (!profile || followBusy) return;
    if (!canUserInteract(currentUser)) {
      onRestrictedAction?.('підписка на користувача');
      return;
    }
    setFollowBusy(true);
    try {
      const next = await profileService.toggleFollow(
        currentUser.id,
        profile.id,
        Boolean(profile.is_following)
      );
      const mutualSet = next
        ? await activityService.getMutualFollowIds(currentUser.id, [profile.id])
        : new Set<string>();
      setProfile((prev) =>
        prev
          ? {
              ...prev,
              is_following: next,
              is_mutual_follow: mutualSet.has(profile.id),
              followers_count: Math.max(
                0,
                (prev.followers_count ?? 0) + (next ? 1 : -1)
              ),
            }
          : prev
      );
    } finally {
      setFollowBusy(false);
    }
  };

  const openEditModal = () => {
    if (!profile || !canEditOwn) return;
    setEditDisplayName(profile.display_name);
    setEditBio(profile.bio);
    setEditLinks(profile.links ?? []);
    setEditBannerColor(resolveBannerId(profile.banner_color));
    setEditBirthday(profile.birthday || null);
    setEditInterests(profile.interests ?? []);
    setEditShowOwnerBadge(profile.show_owner_badge !== false);
    setAvatarFile(null);
    setAvatarPreview(profile.avatar_url);
    setEditError(null);
    setShowEdit(true);
  };

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!currentUser || !canEditOwn) return;
    setSaving(true);
    setEditError(null);
    try {
      const updated = await profileService.updateMyProfile(currentUser.id, {
        display_name: editDisplayName,
        bio: editBio,
        links: editLinks,
        banner_color: editBannerColor,
        birthday: editBirthday,
        interests: editInterests,
        show_owner_badge:
          currentUser.role === 'owner' ? editShowOwnerBadge : undefined,
        avatarFile,
      });
      setProfile((prev) => (prev ? { ...prev, ...updated } : updated));
      onCurrentUserUpdated(updated);
      setShowEdit(false);
    } catch (err) {
      setEditError(
        err instanceof Error ? err.message : 'Не вдалося оновити профіль.'
      );
    } finally {
      setSaving(false);
    }
  };

  const runModAction = async (updates: {
    role?: UserRole;
    is_verified?: boolean;
    status?: UserStatus;
    muted_until?: string | null;
  }) => {
    if (!currentUser || !profile || modBusy) return;
    setModBusy(true);
    setModError(null);
    setShowModMenu(false);
    try {
      const updated = await profileService.moderateUser(
        currentUser,
        profile,
        updates
      );
      setProfile((prev) => (prev ? { ...prev, ...updated } : updated));
    } catch (err) {
      setModError(err instanceof Error ? err.message : 'Помилка модерації.');
    } finally {
      setModBusy(false);
    }
  };

  const openFollowModal = async (type: 'followers' | 'following') => {
    if (!profile) return;
    setFollowModalType(type);
    setFollowList([]);
    setFollowListError(null);
    setFollowListLoading(true);
    try {
      const list =
        type === 'followers'
          ? await profileService.getFollowers(profile.id)
          : await profileService.getFollowing(profile.id);
      setFollowList(list);
    } catch (err) {
      setFollowListError(
        err instanceof Error ? err.message : 'Не вдалося завантажити список.'
      );
    } finally {
      setFollowListLoading(false);
    }
  };

  const toggleInterest = (tag: string) => {
    setEditInterests((prev) =>
      prev.includes(tag) ? prev.filter((t) => t !== tag) : [...prev, tag]
    );
  };

  if (loading) {
    return (
      <div className="animate-pulse">
        <div className="px-4 py-3 border-b border-slate-200 dark:border-slate-800 flex items-center gap-3">
          <div className="w-9 h-9 rounded-full bg-slate-200 dark:bg-slate-800" />
          <div className="space-y-1.5">
            <div className="w-32 h-4 rounded bg-slate-200 dark:bg-slate-800" />
            <div className="w-24 h-3 rounded bg-slate-200 dark:bg-slate-800" />
          </div>
        </div>
        <div className="h-40 sm:h-48 w-full bg-slate-200 dark:bg-slate-800" />
        <div className="px-4 pb-5 border-b border-slate-200 dark:border-slate-800">
          <div className="flex items-end justify-between -mt-12 mb-4">
            <div className="w-24 h-24 rounded-full bg-slate-300 dark:bg-slate-700 ring-4 ring-white dark:ring-slate-950" />
            <div className="w-36 h-9 rounded-xl bg-slate-200 dark:bg-slate-800" />
          </div>
          <div className="space-y-2.5">
            <div className="w-44 h-5 rounded bg-slate-200 dark:bg-slate-800" />
            <div className="w-28 h-3.5 rounded bg-slate-200 dark:bg-slate-800" />
            <div className="w-full h-3.5 rounded bg-slate-200 dark:bg-slate-800" />
            <div className="w-2/3 h-3.5 rounded bg-slate-200 dark:bg-slate-800" />
          </div>
        </div>
        <div className="divide-y divide-slate-200 dark:divide-slate-800">
          {[0, 1].map((i) => (
            <div key={i} className="p-4 flex gap-3">
              <div className="w-11 h-11 rounded-full bg-slate-200 dark:bg-slate-800 shrink-0" />
              <div className="flex-1 space-y-2">
                <div className="w-36 h-3.5 rounded bg-slate-200 dark:bg-slate-800" />
                <div className="w-full h-3 rounded bg-slate-200 dark:bg-slate-800" />
                <div className="w-3/4 h-3 rounded bg-slate-200 dark:bg-slate-800" />
              </div>
            </div>
          ))}
        </div>
      </div>
    );
  }

  if (!profile) {
    return (
      <div className="p-8 text-center">
        <p className="text-base font-semibold text-slate-800 dark:text-slate-200 mb-3">
          Користувача @{username} не знайдено
        </p>
        <button
          type="button"
          onClick={onBack}
          className="px-4 py-2 rounded-xl bg-sky-500 text-white text-sm font-semibold cursor-pointer"
        >
          Повернутися назад
        </button>
      </div>
    );
  }

  const targetMuted = isProfileMuted(profile);
  const targetBanned = isProfileBanned(profile);
  const bannerGradient = getBannerGradientClass(profile.banner_color);
  const birthdayFormatted = formatBirthdayUk(profile.birthday);
  const activityStatus = formatActivityStatus(
    profile.last_active_at,
    Boolean(profile.is_mutual_follow)
  );

  const visibleTabsCount = 2 + (showRepostsTab ? 1 : 0) + (isOwn ? 1 : 0);
  const tabGridClass =
    visibleTabsCount === 4
      ? 'grid-cols-4'
      : visibleTabsCount === 3
      ? 'grid-cols-3'
      : 'grid-cols-2';

  const syncPostUpdate = (updated: Post) => {
    setPosts((prev) =>
      prev.map((x) =>
        x.post.id === updated.id ? { ...x, post: updated } : x
      )
    );
    setReposts((prev) => {
      const next = prev.map((x) =>
        x.post.id === updated.id ? { ...x, post: updated } : x
      );
      if (isOwn && !updated.is_reposted) {
        return next.filter((x) => x.post.id !== updated.id);
      }
      if (
        isOwn &&
        updated.is_reposted &&
        !next.some((x) => x.post.id === updated.id)
      ) {
        return [
          {
            feed_key: `profile-repost-local-${updated.id}`,
            post: updated,
            reposted_by: profile,
            activity_at: new Date().toISOString(),
          },
          ...next,
        ];
      }
      return next;
    });
    if (isOwn) {
      setBookmarks((prev) => {
        const next = prev.map((x) =>
          x.post.id === updated.id ? { ...x, post: updated } : x
        );
        if (!updated.is_bookmarked) {
          return next.filter((x) => x.post.id !== updated.id);
        }
        if (!next.some((x) => x.post.id === updated.id)) {
          return [
            {
              feed_key: `bm-${updated.id}`,
              post: updated,
              reposted_by: null,
              activity_at: new Date().toISOString(),
            },
            ...next,
          ];
        }
        return next;
      });
    }
  };

  const syncPostDelete = (postId: string) => {
    setPosts((prev) => prev.filter((x) => x.post.id !== postId));
    setReposts((prev) => prev.filter((x) => x.post.id !== postId));
    setBookmarks((prev) => prev.filter((x) => x.post.id !== postId));
  };

  return (
    <div>
      {/* Шапка профілю */}
      <div className="sticky top-[52px] lg:top-0 z-20 blep-sticky-bar bg-white/90 dark:bg-slate-950/90 backdrop-blur-md border-b border-slate-200 dark:border-slate-800 px-4 py-2.5 flex items-center gap-3">
        <button
          type="button"
          onClick={onBack}
          aria-label="Назад"
          className="min-h-[40px] min-w-[40px] rounded-full hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center justify-center cursor-pointer"
        >
          <ArrowLeft className="w-5 h-5" />
        </button>
        <div className="min-w-0">
          <h1 className="text-base font-bold text-slate-900 dark:text-slate-100 truncate">
            <EmojiText text={profile.display_name} />
          </h1>
          <p className="text-xs text-slate-500 tabular-nums">
            {posts.length} публікацій · {stories.length} історій
          </p>
        </div>
      </div>

      {/* Кольоровий/градієнтний банер */}
      <div className={`h-40 sm:h-48 w-full ${bannerGradient}`} />

      {/* Інформація профілю */}
      <div className="px-4 pb-4 border-b border-slate-200 dark:border-slate-800">
        <div className="flex items-end justify-between -mt-12 mb-3 gap-3">
          <Avatar
            profile={profile}
            size="xl"
            className="ring-4 ring-white dark:ring-slate-950"
          />

          <div className="flex flex-wrap items-center gap-2 pt-14">
            {isOwn ? (
              <>
                <button
                  type="button"
                  disabled={!canEditOwn}
                  onClick={openEditModal}
                  aria-label="Редагувати профіль"
                  title="Редагувати профіль"
                  className="min-h-[38px] min-w-[38px] rounded-xl border border-slate-300 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200 flex items-center justify-center transition-colors disabled:opacity-40 cursor-pointer"
                >
                  <Pencil className="w-4 h-4" />
                </button>
                {onOpenSettings && (
                  <button
                    type="button"
                    onClick={onOpenSettings}
                    aria-label="Налаштування"
                    title="Налаштування"
                    className="min-h-[38px] min-w-[38px] rounded-xl border border-slate-300 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200 flex items-center justify-center transition-colors cursor-pointer"
                  >
                    <Settings className="w-4 h-4" />
                  </button>
                )}
              </>
            ) : (
              <>
                <button
                  type="button"
                  onClick={async () => {
                    if (!currentUser) return onRequireAuth();
                    setDmNotice(null);
                    try {
                      await onStartDm(profile.id);
                    } catch (err) {
                      setDmNotice(
                        err instanceof Error
                          ? err.message
                          : dmAccess?.reason ||
                              'Особисті повідомлення з цим користувачем обмежено.'
                      );
                    }
                  }}
                  title={
                    dmAccess && !dmAccess.allowed
                      ? dmAccess.reason || 'ЛС обмежено'
                      : 'Написати повідомлення'
                  }
                  aria-label="Написати повідомлення"
                  className={`min-h-[40px] px-3 rounded-xl border border-slate-300 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 text-sm font-semibold flex items-center gap-1.5 transition-colors cursor-pointer ${
                    dmAccess && !dmAccess.allowed
                      ? 'text-slate-500 dark:text-slate-400'
                      : 'text-slate-800 dark:text-slate-200'
                  }`}
                >
                  {dmAccess && !dmAccess.allowed ? (
                    <Lock className="w-4 h-4 text-amber-500" />
                  ) : (
                    <Mail className="w-4 h-4" />
                  )}
                  <span className="hidden sm:inline">Написати</span>
                </button>
                <button
                  type="button"
                  disabled={followBusy}
                  onClick={handleToggleFollow}
                  className={`px-4 py-2 rounded-xl text-sm font-semibold transition-colors disabled:opacity-40 cursor-pointer ${
                    isViewerBanned ? 'opacity-60' : ''
                  } ${
                    profile.is_following
                      ? 'border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-slate-100 hover:bg-rose-50 hover:text-rose-600 dark:hover:bg-rose-950/40'
                      : 'bg-sky-500 hover:bg-sky-600 text-white'
                  }`}
                >
                  {profile.is_following ? 'Відписатися' : 'Підписатися'}
                </button>

                {canModerateTarget && (
                  <div className="relative" ref={modMenuRef}>
                    <button
                      type="button"
                      disabled={modBusy}
                      onClick={() => setShowModMenu((s) => !s)}
                      aria-label="Дії модерації"
                      aria-expanded={showModMenu}
                      title="Дії модерації"
                      className="min-h-[38px] min-w-[38px] rounded-xl border border-slate-300 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200 flex items-center justify-center transition-colors disabled:opacity-40 cursor-pointer"
                    >
                      <MoreHorizontal className="w-4 h-4" />
                    </button>

                    {showModMenu && (
                      <div className="animate-dropdown-enter absolute right-0 mt-2 w-60 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-xl py-1.5 z-30">
                        <div className="px-3 py-1.5 text-[11px] font-semibold text-slate-400 uppercase tracking-wider">
                          Модерація
                        </div>

                        {isOwner && (
                          <>
                            <button
                              type="button"
                              disabled={modBusy}
                              onClick={() =>
                                runModAction({ is_verified: !profile.is_verified })
                              }
                              className="w-full px-3 py-2 text-left text-xs font-semibold text-slate-800 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center gap-2.5 cursor-pointer"
                            >
                              <BadgeCheck className="w-4 h-4 text-sky-500 shrink-0" />
                              <span>
                                {profile.is_verified
                                  ? 'Забрати верифікацію'
                                  : 'Видати верифікацію'}
                              </span>
                            </button>

                            <button
                              type="button"
                              disabled={modBusy}
                              onClick={() => {
                                setShowModMenu(false);
                                const nextRole: UserRole =
                                  profile.role === 'moderator'
                                    ? 'user'
                                    : 'moderator';
                                setPendingModConfirm({
                                  title:
                                    nextRole === 'moderator'
                                      ? 'Призначити модератором?'
                                      : 'Зняти права модератора?',
                                  description:
                                    nextRole === 'moderator'
                                      ? `Користувач @${profile.username} зможе видаляти порушення та мутити учасників.`
                                      : `Користувач @${profile.username} втратить права модератора спільноти.`,
                                  confirmLabel:
                                    nextRole === 'moderator'
                                      ? 'Призначити'
                                      : 'Зняти роль',
                                  tone:
                                    nextRole === 'moderator'
                                      ? 'primary'
                                      : 'danger',
                                  updates: { role: nextRole },
                                });
                              }}
                              className="w-full px-3 py-2 text-left text-xs font-semibold text-slate-800 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center gap-2.5 cursor-pointer"
                            >
                              <Shield className="w-4 h-4 text-sky-500 shrink-0" />
                              <span>
                                {profile.role === 'moderator'
                                  ? 'Зняти модератора'
                                  : 'Призначити модератором'}
                              </span>
                            </button>
                          </>
                        )}

                        {!targetBanned && (
                          <>
                            {targetMuted ? (
                              <button
                                type="button"
                                disabled={modBusy}
                                onClick={() =>
                                  runModAction({
                                    status: 'active',
                                    muted_until: null,
                                  })
                                }
                                className="w-full px-3 py-2 text-left text-xs font-semibold text-emerald-700 dark:text-emerald-400 hover:bg-emerald-50 dark:hover:bg-emerald-950/30 flex items-center gap-2.5 cursor-pointer"
                              >
                                <VolumeX className="w-4 h-4 shrink-0" />
                                <span>Зняти мут</span>
                              </button>
                            ) : (
                              <>
                                <button
                                  type="button"
                                  disabled={modBusy}
                                  onClick={() =>
                                    runModAction({
                                      status: 'muted',
                                      muted_until: new Date(
                                        Date.now() + 3600_000
                                      ).toISOString(),
                                    })
                                  }
                                  className="w-full px-3 py-2 text-left text-xs font-semibold text-amber-700 dark:text-amber-300 hover:bg-amber-50 dark:hover:bg-amber-950/30 flex items-center gap-2.5 cursor-pointer"
                                >
                                  <VolumeX className="w-4 h-4 shrink-0" />
                                  <span>Мут на 1 годину</span>
                                </button>
                                <button
                                  type="button"
                                  disabled={modBusy}
                                  onClick={() =>
                                    runModAction({
                                      status: 'muted',
                                      muted_until: new Date(
                                        Date.now() + 24 * 3600_000
                                      ).toISOString(),
                                    })
                                  }
                                  className="w-full px-3 py-2 text-left text-xs font-semibold text-amber-700 dark:text-amber-300 hover:bg-amber-50 dark:hover:bg-amber-950/30 flex items-center gap-2.5 cursor-pointer"
                                >
                                  <VolumeX className="w-4 h-4 shrink-0" />
                                  <span>Мут на 24 години</span>
                                </button>
                              </>
                            )}
                          </>
                        )}

                        {isOwner && (
                          <button
                            type="button"
                            disabled={modBusy}
                            onClick={() => {
                              setShowModMenu(false);
                              setPendingModConfirm({
                                title: targetBanned
                                  ? `Розблокувати @${profile.username}?`
                                  : `Заблокувати @${profile.username}?`,
                                description: targetBanned
                                  ? 'Користувач знову зможе публікувати пости, коментувати та писати в чат.'
                                  : 'Користувач зможе лише читати стрічку та не зможе створювати контент.',
                                confirmLabel: targetBanned
                                  ? 'Розблокувати'
                                  : 'Забанити',
                                tone: targetBanned ? 'primary' : 'danger',
                                updates: {
                                  status: targetBanned ? 'active' : 'banned',
                                  muted_until: null,
                                },
                              });
                            }}
                            className={`w-full px-3 py-2 text-left text-xs font-semibold flex items-center gap-2.5 cursor-pointer border-t border-slate-100 dark:border-slate-800 mt-1 pt-2 ${
                              targetBanned
                                ? 'text-emerald-700 dark:text-emerald-400 hover:bg-emerald-50 dark:hover:bg-emerald-950/30'
                                : 'text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/30'
                            }`}
                          >
                            <Ban className="w-4 h-4 shrink-0" />
                            <span>
                              {targetBanned
                                ? 'Розблокувати акаунт'
                                : 'Заблокувати акаунт'}
                            </span>
                          </button>
                        )}
                      </div>
                    )}
                  </div>
                )}
              </>
            )}
          </div>
        </div>

        <UserIdentity profile={profile} />

        {activityStatus && (
          <p className="mt-1 flex items-center gap-1.5 text-xs font-medium text-slate-500 dark:text-slate-400">
            <span
              className={`w-2 h-2 rounded-full shrink-0 ${
                activityStatus.isOnline
                  ? 'bg-emerald-500'
                  : 'bg-slate-400 dark:bg-slate-600'
              }`}
            />
            <span
              className={
                activityStatus.isOnline
                  ? 'text-emerald-600 dark:text-emerald-400 font-semibold'
                  : undefined
              }
            >
              {activityStatus.label}
            </span>
          </p>
        )}

        {(targetBanned || targetMuted) && (
          <div className="mt-2 text-xs font-semibold text-rose-600 dark:text-rose-400 flex items-center gap-1.5">
            {targetBanned ? (
              <>
                <Ban className="w-3.5 h-3.5" />
                <span>Акаунт заблоковано (лише читання)</span>
              </>
            ) : (
              <>
                <VolumeX className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400" />
                <span className="text-amber-700 dark:text-amber-300">
                  Користувач у муті
                  {profile.muted_until
                    ? ` до ${formatExactDateUk(profile.muted_until)}`
                    : ''}
                </span>
              </>
            )}
          </div>
        )}

        {modError && (
          <p className="mt-2 text-xs font-medium text-rose-600 dark:text-rose-400">
            {modError}
          </p>
        )}

        {dmNotice && (
          <div className="mt-2 px-3 py-2 rounded-xl border border-amber-200 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/40 text-xs text-amber-800 dark:text-amber-300 flex items-center justify-between gap-2">
            <span>{dmNotice}</span>
            <button
              type="button"
              onClick={() => setDmNotice(null)}
              aria-label="Закрити повідомлення"
              className="text-amber-600 dark:text-amber-400 hover:opacity-75 cursor-pointer shrink-0"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        )}

        {profile.bio && (
          <p className="mt-3 text-sm leading-relaxed text-slate-800 dark:text-slate-200 whitespace-pre-wrap">
            <EmojiText text={profile.bio} />
          </p>
        )}

        {profile.links && profile.links.length > 0 && (
          <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1.5">
            {profile.links.map((link, idx) => (
              <a
                key={`${link.url}-${idx}`}
                href={link.url}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 text-xs font-semibold text-sky-600 dark:text-sky-400 hover:underline"
              >
                <ExternalLink className="w-3.5 h-3.5" />
                <span>{link.label}</span>
              </a>
            ))}
          </div>
        )}

        {profile.interests && profile.interests.length > 0 && (
          <div className="mt-3 flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs">
            <span className="text-slate-400">Інтереси:</span>
            {profile.interests.map((tag) => (
              <button
                key={tag}
                type="button"
                onClick={() => onSelectHashtag(tag)}
                className="text-sky-600 dark:text-sky-400 hover:underline font-medium cursor-pointer"
              >
                #{tag}
              </button>
            ))}
          </div>
        )}

        <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-500 dark:text-slate-400 tabular-nums">
          <span className="inline-flex items-center gap-1">
            <Calendar className="w-3.5 h-3.5" />З нами з{' '}
            {new Date(profile.created_at).toLocaleDateString('uk-UA', {
              month: 'long',
              year: 'numeric',
            })}
          </span>
          {birthdayFormatted && (
            <span className="inline-flex items-center gap-1">
              <Cake className="w-3.5 h-3.5" />
              {birthdayFormatted}
            </span>
          )}
          <button
            type="button"
            onClick={() => openFollowModal('following')}
            className="hover:underline hover:text-slate-800 dark:hover:text-slate-200 transition-colors cursor-pointer"
          >
            <strong className="text-slate-900 dark:text-slate-100">
              {profile.following_count ?? 0}
            </strong>{' '}
            підписок
          </button>
          <button
            type="button"
            onClick={() => openFollowModal('followers')}
            className="hover:underline hover:text-slate-800 dark:hover:text-slate-200 transition-colors cursor-pointer"
          >
            <strong className="text-slate-900 dark:text-slate-100">
              {profile.followers_count ?? 0}
            </strong>{' '}
            підписників
          </button>
        </div>
      </div>

      {/* Вкладки профілю: Пости, Репости (лише якщо є), Історії та Обране (лише власнику) */}
      <div
        className={`grid ${tabGridClass} border-b border-slate-200 dark:border-slate-800`}
      >
        <button
          type="button"
          onClick={() => setActiveTab('posts')}
          className={`py-3 px-1.5 text-[11px] sm:text-sm font-semibold flex items-center justify-center gap-1 sm:gap-1.5 relative transition-colors whitespace-nowrap cursor-pointer ${
            activeTab === 'posts'
              ? 'text-slate-900 dark:text-white'
              : 'text-slate-500 hover:text-slate-800 dark:hover:text-slate-200'
          }`}
        >
          <FileText className="w-3.5 h-3.5 sm:w-4 sm:h-4 shrink-0" />
          <span>Пости</span>
          <span className="text-[10px] sm:text-xs font-mono tabular-nums text-slate-400">
            {posts.length}
          </span>
          {activeTab === 'posts' && (
            <span className="absolute bottom-0 left-1/2 -translate-x-1/2 w-12 sm:w-16 h-0.5 bg-sky-500 rounded-full" />
          )}
        </button>

        {showRepostsTab && (
          <button
            type="button"
            onClick={() => setActiveTab('reposts')}
            className={`py-3 px-1.5 text-[11px] sm:text-sm font-semibold flex items-center justify-center gap-1 sm:gap-1.5 relative transition-colors whitespace-nowrap cursor-pointer ${
              activeTab === 'reposts'
                ? 'text-slate-900 dark:text-white'
                : 'text-slate-500 hover:text-slate-800 dark:hover:text-slate-200'
            }`}
          >
            <Repeat2 className="w-3.5 h-3.5 sm:w-4 sm:h-4 shrink-0" />
            <span>Репости</span>
            <span className="text-[10px] sm:text-xs font-mono tabular-nums text-slate-400">
              {reposts.length}
            </span>
            {activeTab === 'reposts' && (
              <span className="absolute bottom-0 left-1/2 -translate-x-1/2 w-12 sm:w-16 h-0.5 bg-sky-500 rounded-full" />
            )}
          </button>
        )}

        <button
          type="button"
          onClick={() => setActiveTab('stories')}
          className={`py-3 px-1.5 text-[11px] sm:text-sm font-semibold flex items-center justify-center gap-1 sm:gap-1.5 relative transition-colors whitespace-nowrap cursor-pointer ${
            activeTab === 'stories'
              ? 'text-slate-900 dark:text-white'
              : 'text-slate-500 hover:text-slate-800 dark:hover:text-slate-200'
          }`}
        >
          <Images className="w-3.5 h-3.5 sm:w-4 sm:h-4 shrink-0" />
          <span>Історії</span>
          <span className="text-[10px] sm:text-xs font-mono tabular-nums text-slate-400">
            {stories.length}
          </span>
          {activeTab === 'stories' && (
            <span className="absolute bottom-0 left-1/2 -translate-x-1/2 w-12 sm:w-16 h-0.5 bg-sky-500 rounded-full" />
          )}
        </button>

        {isOwn && (
          <button
            type="button"
            onClick={() => setActiveTab('bookmarks')}
            className={`py-3 px-1.5 text-[11px] sm:text-sm font-semibold flex items-center justify-center gap-1 sm:gap-1.5 relative transition-colors whitespace-nowrap cursor-pointer ${
              activeTab === 'bookmarks'
                ? 'text-slate-900 dark:text-white'
                : 'text-slate-500 hover:text-slate-800 dark:hover:text-slate-200'
            }`}
          >
            <Bookmark className="w-3.5 h-3.5 sm:w-4 sm:h-4 shrink-0" />
            <span>Обране</span>
            <span className="text-[10px] sm:text-xs font-mono tabular-nums text-slate-400">
              {bookmarks.length}
            </span>
            {activeTab === 'bookmarks' && (
              <span className="absolute bottom-0 left-1/2 -translate-x-1/2 w-12 sm:w-16 h-0.5 bg-sky-500 rounded-full" />
            )}
          </button>
        )}
      </div>

      <div key={activeTab} className="animate-tab-enter">
        {/* Вкладка постів */}
        {activeTab === 'posts' && (
          <>
            {posts.length === 0 ? (
              <div className="p-10 text-center text-sm text-slate-500">
                У цього користувача ще немає постів.
              </div>
            ) : (
              posts.map((item) => (
                <PostCard
                  key={item.feed_key}
                  item={item}
                  currentUser={currentUser}
                  compact={compactFeed}
                  hideSensitiveMedia={hideSensitiveMedia}
                  onOpenProfile={onOpenProfile}
                  onOpenPost={onOpenPost}
                  onSelectHashtag={onSelectHashtag}
                  onRequireAuth={onRequireAuth}
                  onPostUpdated={syncPostUpdate}
                  onPostDeleted={syncPostDelete}
                  onRestrictedAction={onRestrictedAction}
                />
              ))
            )}
          </>
        )}

        {/* Вкладка репостів */}
        {activeTab === 'reposts' && showRepostsTab && (
          <>
            {reposts.map((item) => (
              <PostCard
                key={item.feed_key}
                item={item}
                currentUser={currentUser}
                compact={compactFeed}
                hideSensitiveMedia={hideSensitiveMedia}
                onOpenProfile={onOpenProfile}
                onOpenPost={onOpenPost}
                onSelectHashtag={onSelectHashtag}
                onRequireAuth={onRequireAuth}
                onPostUpdated={syncPostUpdate}
                onPostDeleted={syncPostDelete}
                onRestrictedAction={onRestrictedAction}
              />
            ))}
          </>
        )}

        {/* Вкладка збереженого «Обране» (лише для власника профілю) */}
        {activeTab === 'bookmarks' && isOwn && (
          <>
            <div className="px-4 py-2.5 border-b border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/40 text-xs text-slate-500 dark:text-slate-400">
              Приватне «Обране» — видиме лише вам
            </div>
            {bookmarks.length === 0 ? (
              <div className="p-10 text-center text-sm text-slate-500">
                У вас поки немає збережених постів. Натисніть іконку закладки під
                будь-яким постом, щоб додати його до «Обраного».
              </div>
            ) : (
              bookmarks.map((item) => (
                <PostCard
                  key={item.feed_key}
                  item={item}
                  currentUser={currentUser}
                  compact={compactFeed}
                  hideSensitiveMedia={hideSensitiveMedia}
                  onOpenProfile={onOpenProfile}
                  onOpenPost={onOpenPost}
                  onSelectHashtag={onSelectHashtag}
                  onRequireAuth={onRequireAuth}
                  onPostUpdated={syncPostUpdate}
                  onPostDeleted={syncPostDelete}
                  onRestrictedAction={onRestrictedAction}
                />
              ))
            )}
          </>
        )}

        {/* Вкладка збережених історій (плитка як у Telegram) */}
        {activeTab === 'stories' && (
          <>
            {stories.length === 0 ? (
              <div className="p-10 text-center text-sm text-slate-500">
                У цього користувача ще немає збережених історій.
              </div>
            ) : (
              <div className="grid grid-cols-3 gap-1.5 sm:gap-2 p-2 sm:p-3">
                {stories.map((story, idx) => {
                  const isActiveInFeed =
                    new Date(story.expires_at).getTime() > Date.now();
                  return (
                    <button
                      key={story.id}
                      type="button"
                      onClick={() => setActiveStoryIdx(idx)}
                      title={formatExactDateUk(story.created_at)}
                      className={`relative aspect-[3/4] rounded-xl overflow-hidden bg-slate-100 dark:bg-slate-900 group text-left transition-transform duration-150 active:scale-[0.98] cursor-pointer focus:outline-none focus:ring-2 focus:ring-sky-500 ${
                        isActiveInFeed
                          ? story.is_viewed
                            ? 'ring-2 ring-slate-300 dark:ring-slate-700 ring-offset-1 dark:ring-offset-slate-950'
                            : 'ring-2 ring-sky-500 ring-offset-1 dark:ring-offset-slate-950'
                          : ''
                      }`}
                    >
                      <img
                        src={story.image_url}
                        alt={story.caption || 'Історія профілю'}
                        loading="lazy"
                        referrerPolicy="no-referrer"
                        className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                      />
                      <span className="absolute inset-x-0 bottom-0 p-2 pt-8 bg-gradient-to-t from-black/80 via-black/30 to-transparent flex flex-col justify-end gap-0.5">
                        {story.caption && (
                          <span className="text-[11px] font-medium text-white line-clamp-1">
                            <EmojiText text={story.caption} />
                          </span>
                        )}
                        <span className="text-[10px] text-slate-200 tabular-nums flex items-center justify-between gap-1">
                          <span>{formatRelativeTimeUk(story.created_at)}</span>
                          {isActiveInFeed && (
                            <span
                              className={`font-semibold ${
                                story.is_viewed
                                  ? 'text-slate-300'
                                  : 'text-sky-300'
                              }`}
                            >
                              24г
                            </span>
                          )}
                        </span>
                      </span>
                    </button>
                  );
                })}
              </div>
            )}
          </>
        )}
      </div>

      {activeStoryIdx !== null && stories[activeStoryIdx] && (
        <StoryViewerModal
          groups={[{ author: profile, stories }]}
          initialGroupIndex={0}
          initialStoryIndex={activeStoryIdx}
          currentUser={currentUser}
          onClose={() => setActiveStoryIdx(null)}
          onOpenProfile={onOpenProfile}
          onRequireAuth={onRequireAuth}
          onRestrictedAction={onRestrictedAction}
          onStoryLiked={(storyId, liked, likesCount) => {
            setStories((prev) =>
              prev.map((s) =>
                s.id === storyId
                  ? { ...s, is_liked: liked, likes_count: likesCount }
                  : s
              )
            );
          }}
          onStoryViewed={(viewedId) => {
            setStories((prev) =>
              prev.map((s) =>
                s.id === viewedId ? { ...s, is_viewed: true } : s
              )
            );
          }}
          onStoryDeleted={(deletedId) => {
            setStories((prev) => prev.filter((s) => s.id !== deletedId));
            setActiveStoryIdx(null);
          }}
        />
      )}

      {/* Модалка налаштувань профілю */}
      {showEdit && (
        <div
          className="animate-modal-backdrop fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-sm flex items-center justify-center p-4"
          onClick={() => setShowEdit(false)}
        >
          <form
            onClick={(e) => e.stopPropagation()}
            onSubmit={handleSaveProfile}
            className="animate-modal-enter w-full max-w-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-6 shadow-xl max-h-[90vh] overflow-y-auto"
          >
            <div className="flex items-center justify-between mb-4">
              <h2 className="text-lg font-bold text-slate-900 dark:text-slate-100">
                Налаштування профілю
              </h2>
              <button
                type="button"
                onClick={() => setShowEdit(false)}
                className="min-h-[40px] min-w-[40px] rounded-full hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center justify-center cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {currentUser?.role === 'owner' && (
              <div className="mb-5 p-3.5 rounded-xl border border-amber-200 dark:border-amber-900/60 bg-amber-50/70 dark:bg-amber-950/20">
                <label className="flex items-start gap-3 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={editShowOwnerBadge}
                    onChange={(e) => setEditShowOwnerBadge(e.target.checked)}
                    className="mt-1 rounded border-amber-400 text-sky-500 focus:ring-sky-500"
                  />
                  <div>
                    <span className="text-xs font-bold text-slate-900 dark:text-slate-100 flex items-center gap-1.5">
                      <Crown className="w-3.5 h-3.5 text-amber-500" />
                      Показувати значок власника (корону) в профілі та постах
                    </span>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                      Якщо вимкнено, корона приховується біля вашого імені, але
                      всі права модерації та керування мережею зберігаються.
                    </p>
                  </div>
                </label>
              </div>
            )}

            {/* Аватар */}
            <div className="flex items-center gap-4 mb-5">
              <Avatar
                profile={{
                  display_name: editDisplayName || profile.display_name,
                  username: profile.username,
                  avatar_url: avatarPreview,
                }}
                size="lg"
              />
              <label className="px-3.5 py-2 rounded-xl border border-slate-300 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 text-xs font-semibold flex items-center gap-2 cursor-pointer">
                <Camera className="w-4 h-4 text-sky-500" />
                <span>Змінити аватар</span>
                <input
                  type="file"
                  accept="image/jpeg,image/png,image/webp,image/gif"
                  onChange={(e) => {
                    const file = e.target.files?.[0];
                    if (!file) return;
                    if (blobUrlRef.current) {
                      URL.revokeObjectURL(blobUrlRef.current);
                    }
                    const nextUrl = URL.createObjectURL(file);
                    blobUrlRef.current = nextUrl;
                    setAvatarFile(file);
                    setAvatarPreview(nextUrl);
                  }}
                  className="hidden"
                />
              </label>
            </div>

            <div className="space-y-4">
              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-2">
                  Банер профілю
                </label>
                <BannerPicker
                  value={editBannerColor}
                  onChange={setEditBannerColor}
                />
              </div>

              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                    Відображуване ім’я
                  </label>
                  <span className="text-xs font-mono tabular-nums text-slate-400">
                    {editDisplayName.length}/20
                  </span>
                </div>
                <input
                  type="text"
                  required
                  maxLength={20}
                  value={editDisplayName}
                  onChange={(e) =>
                    setEditDisplayName(e.target.value.slice(0, 20))
                  }
                  className="w-full px-3 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:border-sky-500"
                />
              </div>

              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                    Про себе
                  </label>
                  <span className="text-xs font-mono tabular-nums text-slate-400">
                    {editBio.length}/200
                  </span>
                </div>
                <textarea
                  rows={3}
                  maxLength={200}
                  value={editBio}
                  onChange={(e) => setEditBio(e.target.value)}
                  placeholder="Розкажіть про себе або вашу фурсону..."
                  className="w-full px-3 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:border-sky-500 resize-none"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                  День народження (рік не обов’язковий)
                </label>
                <BirthdayPicker
                  value={editBirthday}
                  onChange={setEditBirthday}
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-2">
                  Інтереси
                </label>
                <div className="flex flex-wrap gap-1.5">
                  {INTEREST_OPTIONS.map((opt) => {
                    const active = editInterests.includes(opt.tag);
                    return (
                      <button
                        key={opt.tag}
                        type="button"
                        onClick={() => toggleInterest(opt.tag)}
                        className={`px-2.5 py-1.5 rounded-lg text-xs font-medium border transition-colors cursor-pointer ${
                          active
                            ? 'bg-sky-500 border-sky-500 text-white'
                            : 'border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
                        }`}
                      >
                        #{opt.tag}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div>
                <div className="flex items-center justify-between mb-2">
                  <label className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                    Посилання на соцмережі
                  </label>
                  {editLinks.length < 5 && (
                    <button
                      type="button"
                      onClick={() =>
                        setEditLinks((prev) => [
                          ...prev,
                          { label: 'Telegram', url: '' },
                        ])
                      }
                      className="text-xs font-semibold text-sky-600 dark:text-sky-400 flex items-center gap-1 cursor-pointer"
                    >
                      <Plus className="w-3.5 h-3.5" /> Додати
                    </button>
                  )}
                </div>

                <div className="space-y-2">
                  {editLinks.map((link, idx) => (
                    <div key={idx} className="flex items-center gap-2">
                      <input
                        type="text"
                        maxLength={30}
                        value={link.label}
                        onChange={(e) => {
                          const next = [...editLinks];
                          next[idx] = { ...next[idx], label: e.target.value };
                          setEditLinks(next);
                        }}
                        placeholder="Telegram / TikTok"
                        className="w-1/3 px-2.5 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-xs text-slate-900 dark:text-slate-100 focus:outline-none focus:border-sky-500"
                      />
                      <input
                        type="text"
                        value={link.url}
                        onChange={(e) => {
                          const next = [...editLinks];
                          next[idx] = { ...next[idx], url: e.target.value };
                          setEditLinks(next);
                        }}
                        placeholder="https://t.me/username"
                        className="flex-1 px-2.5 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-xs text-slate-900 dark:text-slate-100 focus:outline-none focus:border-sky-500"
                      />
                      <button
                        type="button"
                        onClick={() =>
                          setEditLinks((prev) =>
                            prev.filter((_, i) => i !== idx)
                          )
                        }
                        aria-label="Видалити посилання"
                        className="min-h-[36px] min-w-[36px] rounded-lg text-slate-400 hover:text-rose-600 flex items-center justify-center cursor-pointer"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            </div>

            {editError && (
              <p className="mt-3 text-xs text-rose-600 dark:text-rose-400">
                {editError}
              </p>
            )}

            <div className="mt-6 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setShowEdit(false)}
                className="px-4 py-2 rounded-xl border border-slate-300 dark:border-slate-700 text-sm font-semibold cursor-pointer"
              >
                Скасувати
              </button>
              <button
                type="submit"
                disabled={saving}
                className="px-5 py-2 rounded-xl bg-sky-500 hover:bg-sky-600 text-white text-sm font-semibold transition-colors disabled:opacity-50 cursor-pointer"
              >
                {saving ? 'Збереження...' : 'Зберегти'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Модалка підписників / підписок */}
      {followModalType && (
        <div
          className="animate-modal-backdrop fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-sm flex items-center justify-center p-4"
          onClick={() => setFollowModalType(null)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            role="dialog"
            aria-modal="true"
            aria-labelledby="follow-list-title"
            className="animate-modal-enter w-full max-w-md bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl shadow-xl overflow-hidden max-h-[80vh] flex flex-col"
          >
            <div className="px-4 py-3 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-3">
              <div className="flex items-center gap-2 min-w-0">
                <Users className="w-4 h-4 text-sky-500 shrink-0" />
                <h2
                  id="follow-list-title"
                  className="text-base font-bold text-slate-900 dark:text-slate-100 truncate"
                >
                  {followModalType === 'followers' ? 'Підписники' : 'Підписки'} ·{' '}
                  <span className="text-slate-500 font-medium">
                    @{profile.username}
                  </span>
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setFollowModalType(null)}
                aria-label="Закрити список"
                className="min-h-[36px] min-w-[36px] rounded-full hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center justify-center cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="overflow-y-auto flex-1 divide-y divide-slate-100 dark:divide-slate-800">
              {followListLoading ? (
                <div className="p-4 space-y-3">
                  {[0, 1, 2, 3].map((i) => (
                    <div
                      key={i}
                      className="flex items-center gap-3 animate-pulse"
                    >
                      <div className="w-10 h-10 rounded-full bg-slate-200 dark:bg-slate-800 shrink-0" />
                      <div className="flex-1 space-y-1.5">
                        <div className="w-32 h-3.5 rounded bg-slate-200 dark:bg-slate-800" />
                        <div className="w-20 h-3 rounded bg-slate-200 dark:bg-slate-800" />
                      </div>
                    </div>
                  ))}
                </div>
              ) : followListError ? (
                <div className="p-6 text-center text-xs text-rose-600 dark:text-rose-400">
                  {followListError}
                </div>
              ) : followList.length === 0 ? (
                <div className="p-10 text-center text-sm text-slate-500 dark:text-slate-400">
                  {followModalType === 'followers'
                    ? 'Поки немає підписників.'
                    : 'Користувач поки ні на кого не підписаний.'}
                </div>
              ) : (
                followList.map((u) => (
                  <button
                    key={u.id}
                    type="button"
                    onClick={() => {
                      setFollowModalType(null);
                      onOpenProfile(u.username);
                    }}
                    className="w-full px-4 py-3 flex items-center gap-3 hover:bg-slate-50 dark:hover:bg-slate-800/60 text-left transition-colors cursor-pointer"
                  >
                    <Avatar profile={u} size="sm" />
                    <span className="flex-1 min-w-0">
                      <UserIdentity profile={u} compact />
                      {u.bio && (
                        <span className="block text-xs text-slate-500 dark:text-slate-400 truncate mt-0.5">
                          <EmojiText text={u.bio} />
                        </span>
                      )}
                    </span>
                  </button>
                ))
              )}
            </div>
          </div>
        </div>
      )}

      <ConfirmModal
        open={Boolean(pendingModConfirm)}
        title={pendingModConfirm?.title ?? ''}
        description={pendingModConfirm?.description}
        confirmLabel={pendingModConfirm?.confirmLabel}
        tone={pendingModConfirm?.tone ?? 'danger'}
        busy={modBusy}
        onCancel={() => setPendingModConfirm(null)}
        onConfirm={async () => {
          if (!pendingModConfirm) return;
          const updates = pendingModConfirm.updates;
          setPendingModConfirm(null);
          await runModAction(updates);
        }}
      />
    </div>
  );
};
