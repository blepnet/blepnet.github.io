import {
  ArrowLeft,
  ArrowUp,
  Ban,
  Bell,
  Feather,
  Hash,
  Home,
  Loader2,
  LogIn,
  Mail,
  Moon,
  Search,
  Settings,
  Shield,
  Sun,
  User as UserIcon,
  VolumeX,
  X,
} from 'lucide-react';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { AuthFormContent, AuthModal } from './components/AuthModal';
import { Avatar } from './components/Avatar';
import { EmojiText } from './components/EmojiText';
import { MessagesView } from './components/MessagesView';
import { ModerationPanel } from './components/ModerationPanel';
import { NotificationsView } from './components/NotificationsView';
import { OnboardingModal } from './components/OnboardingModal';
import { PostCard } from './components/PostCard';
import { PostComposer } from './components/PostComposer';
import { PostDetailView } from './components/PostDetailView';
import { ProfileView } from './components/ProfileView';
import { RestrictionAppealModal } from './components/RestrictionAppealModal';
import {
  SettingsView,
  type ThemeSelectionCandidate,
} from './components/SettingsView';
import { SiteLogo } from './components/SiteLogo';
import { StickerPackLinkModal } from './components/StickerPackLinkModal';
import { StoriesBar } from './components/StoriesBar';
import { ThemeConfirmationBar } from './components/ThemeConfirmationBar';
import { UserIdentity } from './components/UserIdentity';
import { activityService } from './services/activityService';
import { authService } from './services/authService';
import { communityThemeService } from './services/communityThemeService';
import { dmService } from './services/dmService';
import { notificationService } from './services/notificationService';
import { PAGE_SIZE, postService } from './services/postService';
import { profileService } from './services/profileService';
import { restrictionService } from './services/restrictionService';
import { settingsService } from './services/settingsService';
import { isSupabaseConfigured } from './services/supabaseClient';
import type {
  FeedItem,
  LocalCssTheme,
  Post,
  Profile,
  TrendingTag,
} from './types';
import {
  restoreSavedLocalFont,
  type LocalFontMeta,
} from './utils/localFontStorage';
import { playNotificationSound } from './utils/notificationSound';
import {
  isSameRoute,
  parsePathnameToRoute,
  routeToUrlPath,
  type AppRoute,
} from './utils/router';
import {
  canUserWrite,
  isProfileBanned,
  isProfileMuted,
} from './utils/textHelpers';
import {
  loadActiveLocalThemeId,
  loadLocalThemes,
  saveActiveLocalThemeId,
} from './utils/themeEngine';
import {
  applyUserAppearance,
  loadUserPreferences,
  resolveIsDarkTheme,
  saveUserPreferences,
  type UserPreferences,
} from './utils/userSettings';

const FEED_SCROLL_STORAGE_KEY = 'blepnet_feed_scroll_v1';

interface SavedFeedScroll {
  y: number;
  feedTab: 'all' | 'following';
  hashtag: string | null;
  search: string;
  savedAt: number;
}

function readSavedFeedScroll(): SavedFeedScroll | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = sessionStorage.getItem(FEED_SCROLL_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<SavedFeedScroll>;
    if (
      typeof parsed.y === 'number' &&
      (parsed.feedTab === 'all' || parsed.feedTab === 'following') &&
      typeof parsed.savedAt === 'number' &&
      Date.now() - parsed.savedAt < 24 * 60 * 60 * 1000
    ) {
      return {
        y: Math.max(0, parsed.y),
        feedTab: parsed.feedTab,
        hashtag: typeof parsed.hashtag === 'string' ? parsed.hashtag : null,
        search: typeof parsed.search === 'string' ? parsed.search : '',
        savedAt: parsed.savedAt,
      };
    }
  } catch {
    // ignore storage errors
  }
  return null;
}

function writeSavedFeedScroll(state: SavedFeedScroll): void {
  if (typeof window === 'undefined') return;
  try {
    sessionStorage.setItem(FEED_SCROLL_STORAGE_KEY, JSON.stringify(state));
  } catch {
    // ignore storage errors
  }
}

export default function App() {
  const [preferences, setPreferences] = useState<UserPreferences>(() =>
    loadUserPreferences()
  );

  const [previewPreferences, setPreviewPreferences] =
    useState<UserPreferences | null>(null);

  const [localThemes, setLocalThemes] = useState<LocalCssTheme[]>(() =>
    loadLocalThemes()
  );
  const [activeLocalThemeId, setActiveLocalThemeId] = useState<string | null>(
    () => loadActiveLocalThemeId()
  );
  const [themeTrial, setThemeTrial] = useState<{
    candidate: ThemeSelectionCandidate;
    secondsLeft: number;
  } | null>(null);
  const [localFontMeta, setLocalFontMeta] = useState<LocalFontMeta | null>(null);
  const [localFontTick, setLocalFontTick] = useState(0);

  useEffect(() => {
    let active = true;
    restoreSavedLocalFont()
      .then((meta) => {
        if (!active) return;
        setLocalFontMeta(meta);
        setLocalFontTick((t) => t + 1);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, []);

  const [sessionUserId, setSessionUserId] = useState<string | null>(null);
  const [currentUser, setCurrentUser] = useState<Profile | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [showAuthModal, setShowAuthModal] = useState(false);
  const [showComposeModal, setShowComposeModal] = useState(false);
  const [restrictionModal, setRestrictionModal] = useState<{
    open: boolean;
    actionLabel?: string | null;
  }>({ open: false, actionLabel: null });

  const openRestrictionModal = useCallback((actionLabel?: string | null) => {
    setRestrictionModal({ open: true, actionLabel: actionLabel ?? null });
  }, []);

  const [route, setRoute] = useState<AppRoute>(() =>
    typeof window !== 'undefined'
      ? parsePathnameToRoute(window.location.pathname)
      : { type: 'feed' }
  );
  const [activePost, setActivePost] = useState<Post | null>(null);
  const [postLoading, setPostLoading] = useState(false);
  const [postError, setPostError] = useState<string | null>(null);

  const [feedTab, setFeedTab] = useState<'all' | 'following'>(
    () => preferences.defaultFeedTab
  );
  const [activeHashtag, setActiveHashtag] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [appliedSearch, setAppliedSearch] = useState('');

  const [feedItems, setFeedItems] = useState<FeedItem[]>([]);
  const [feedMatchedUsers, setFeedMatchedUsers] = useState<Profile[]>([]);
  const [feedPage, setFeedPage] = useState(0);
  const [hasMore, setHasMore] = useState(false);
  const [feedLoading, setFeedLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [feedError, setFeedError] = useState<string | null>(null);

  const [trendingTags, setTrendingTags] = useState<TrendingTag[]>([]);
  const [suggestedProfiles, setSuggestedProfiles] = useState<Profile[]>([]);
  const [exploreUsers, setExploreUsers] = useState<Profile[] | null>(null);
  const [exploreUsersLoading, setExploreUsersLoading] = useState(false);
  const [showScrollTop, setShowScrollTop] = useState(false);

  const [unreadNotificationsCount, setUnreadNotificationsCount] = useState(0);
  const [unreadMessagesCount, setUnreadMessagesCount] = useState(0);
  const [dmLastSeenAt, setDmLastSeenAt] = useState<string | null>(null);

  const prefsRef = useRef(preferences);
  prefsRef.current = preferences;
  const currentUserIdRef = useRef<string | null>(currentUser?.id ?? null);
  currentUserIdRef.current = currentUser?.id ?? null;
  const routeTypeRef = useRef(route.type);
  routeTypeRef.current = route.type;
  const feedLoadingRef = useRef(feedLoading);
  feedLoadingRef.current = feedLoading;
  const feedContextRef = useRef({
    feedTab,
    hashtag: activeHashtag,
    search: appliedSearch,
  });
  feedContextRef.current = {
    feedTab,
    hashtag: activeHashtag,
    search: appliedSearch,
  };
  const pendingFeedScrollRef = useRef<number | null>(
    (() => {
      if (typeof window === 'undefined') return null;
      const initialRoute = parsePathnameToRoute(window.location.pathname);
      if (initialRoute.type !== 'feed') return null;
      const saved = readSavedFeedScroll();
      if (
        saved &&
        saved.y > 40 &&
        saved.feedTab === preferences.defaultFeedTab &&
        !saved.hashtag &&
        !saved.search
      ) {
        return saved.y;
      }
      return null;
    })()
  );
  const feedScrollSaveTimerRef = useRef<number | null>(null);
  const dmLastSeenAtRef = useRef<string | null>(dmLastSeenAt);
  dmLastSeenAtRef.current = dmLastSeenAt;
  const lastSoundAtRef = useRef(0);
  const playedMessageIdsRef = useRef<Set<string>>(new Set());
  const playedNotifIdsRef = useRef<Set<string>>(new Set());

  const persistCurrentFeedScroll = useCallback((overrideY?: number) => {
    if (typeof window === 'undefined') return;
    if (routeTypeRef.current !== 'feed') return;
    const ctx = feedContextRef.current;
    writeSavedFeedScroll({
      y: Math.max(0, Math.round(overrideY ?? window.scrollY)),
      feedTab: ctx.feedTab,
      hashtag: ctx.hashtag,
      search: ctx.search,
      savedAt: Date.now(),
    });
  }, []);

  const navigate = useCallback(
    (
      nextRoute: AppRoute,
      options?: { replace?: boolean; postData?: Post | null }
    ) => {
      const prevRouteType = routeTypeRef.current;

      if (prevRouteType === 'feed' && nextRoute.type !== 'feed') {
        persistCurrentFeedScroll();
      }

      if (options?.postData) {
        setActivePost(options.postData);
        setPostError(null);
        setPostLoading(false);
      } else if (nextRoute.type !== 'post') {
        setPostError(null);
      }

      if (nextRoute.type !== 'settings') {
        setPreviewPreferences(null);
      }

      setRoute((prev) => (isSameRoute(prev, nextRoute) ? prev : nextRoute));

      if (typeof window !== 'undefined') {
        const targetUrl = routeToUrlPath(nextRoute);
        const currentPath = `${window.location.pathname}${window.location.search}`;
        if (currentPath !== targetUrl) {
          if (options?.replace) {
            window.history.replaceState(null, '', targetUrl);
          } else {
            window.history.pushState(null, '', targetUrl);
          }
        }
        if (nextRoute.type === 'feed' && prevRouteType !== 'feed') {
          const saved = readSavedFeedScroll();
          const ctx = feedContextRef.current;
          if (
            saved &&
            saved.y > 40 &&
            saved.feedTab === ctx.feedTab &&
            saved.hashtag === ctx.hashtag &&
            saved.search === ctx.search
          ) {
            window.requestAnimationFrame(() => {
              window.scrollTo({ top: saved.y, behavior: 'auto' });
            });
          } else {
            window.scrollTo({ top: 0, behavior: 'auto' });
          }
        } else if (nextRoute.type !== 'messages' || prevRouteType !== 'messages') {
          window.scrollTo({ top: 0, behavior: 'auto' });
        }
      }
    },
    [persistCurrentFeedScroll]
  );

  // Обробка кнопок Назад / Вперед у браузері
  useEffect(() => {
    const handlePopState = () => {
      const parsed = parsePathnameToRoute(window.location.pathname);
      if (parsed.type !== 'settings') {
        setPreviewPreferences(null);
      }
      setRoute(parsed);
      if (parsed.type === 'feed') {
        const saved = readSavedFeedScroll();
        const ctx = feedContextRef.current;
        if (
          saved &&
          saved.y > 40 &&
          saved.feedTab === ctx.feedTab &&
          saved.hashtag === ctx.hashtag &&
          saved.search === ctx.search
        ) {
          window.requestAnimationFrame(() => {
            window.scrollTo({ top: saved.y, behavior: 'auto' });
          });
        }
      }
    };
    window.addEventListener('popstate', handlePopState);
    return () => window.removeEventListener('popstate', handlePopState);
  }, []);

  // Завантаження окремого поста при прямому переході за посиланням /post/:uuid
  const routePostId = route.type === 'post' ? route.postId : null;
  useEffect(() => {
    if (!routePostId || !authReady) return;
    if (!isSupabaseConfigured) {
      setPostError('База даних не налаштована.');
      setPostLoading(false);
      return;
    }
    if (activePost?.id === routePostId) {
      setPostLoading(false);
      setPostError(null);
      return;
    }

    let cancelled = false;
    setPostLoading(true);
    setPostError(null);

    postService
      .getPostById(routePostId, currentUser?.id ?? null)
      .then((loaded) => {
        if (cancelled) return;
        if (!loaded) {
          setActivePost(null);
          setPostError('Пост не знайдено або його було видалено.');
        } else {
          setActivePost(loaded);
        }
      })
      .catch((err) => {
        if (cancelled) return;
        setActivePost(null);
        setPostError(
          err instanceof Error ? err.message : 'Не вдалося завантажити пост.'
        );
      })
      .finally(() => {
        if (!cancelled) setPostLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [routePostId, authReady, currentUser?.id, activePost?.id]);

  const triggerSoundIfEnabled = useCallback(() => {
    if (!prefsRef.current.notificationSound) return;
    const now = Date.now();
    if (now - lastSoundAtRef.current < 1200) return;
    lastSoundAtRef.current = now;
    playNotificationSound();
  }, []);

  const updatePreferences = useCallback((next: Partial<UserPreferences>) => {
    setPreferences((prev) => {
      const merged = { ...prev, ...next };
      saveUserPreferences(merged);
      if (currentUserIdRef.current) {
        settingsService
          .saveUserPreferences(currentUserIdRef.current, merged)
          .catch(() => {});
      }
      return merged;
    });
  }, []);

  // Синхронізація реальної висоти вікна браузера (для мобільної клавіатури в чатах)
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const updateViewportHeight = () => {
      const vh = window.visualViewport?.height ?? window.innerHeight;
      document.documentElement.style.setProperty(
        '--blep-vvh',
        `${Math.round(vh)}px`
      );
    };
    updateViewportHeight();
    window.visualViewport?.addEventListener('resize', updateViewportHeight);
    window.visualViewport?.addEventListener('scroll', updateViewportHeight);
    window.addEventListener('resize', updateViewportHeight);
    return () => {
      window.visualViewport?.removeEventListener('resize', updateViewportHeight);
      window.visualViewport?.removeEventListener('scroll', updateViewportHeight);
      window.removeEventListener('resize', updateViewportHeight);
    };
  }, []);

  const activeLocalTheme = activeLocalThemeId
    ? localThemes.find((t) => t.id === activeLocalThemeId) ?? null
    : null;

  useEffect(() => {
    if (activeLocalThemeId && !activeLocalTheme) {
      saveActiveLocalThemeId(null);
      setActiveLocalThemeId(null);
    }
  }, [activeLocalThemeId, activeLocalTheme]);

  const baseAppearance = previewPreferences ?? preferences;
  const effectiveAppearance: UserPreferences = themeTrial
    ? {
        ...baseAppearance,
        theme: themeTrial.candidate.theme,
        backgroundPreset: themeTrial.candidate.backgroundPreset,
        customBackgroundColor:
          themeTrial.candidate.customBackgroundColor ??
          baseAppearance.customBackgroundColor,
        textColorPreset: themeTrial.candidate.textColorPreset,
        customTextColor:
          themeTrial.candidate.customTextColor ??
          baseAppearance.customTextColor,
      }
    : activeLocalTheme
    ? {
        ...baseAppearance,
        theme: activeLocalTheme.base_mode,
      }
    : baseAppearance;

  const effectiveCustomCss: string | null = themeTrial
    ? themeTrial.candidate.category === 'builtin'
      ? null
      : themeTrial.candidate.css
    : activeLocalTheme
    ? activeLocalTheme.css
    : baseAppearance.activeThemeSource === 'community'
    ? baseAppearance.activeThemeCss
    : null;

  const isDarkTheme = resolveIsDarkTheme(effectiveAppearance.theme);

  // Застосування теми, шрифту, анімацій та кольорів вигляду до <html>
  useEffect(() => {
    const apply = () =>
      applyUserAppearance(effectiveAppearance, effectiveCustomCss);
    apply();

    if (effectiveAppearance.theme !== 'system' || !window.matchMedia) return;
    const mq = window.matchMedia('(prefers-color-scheme: dark)');
    mq.addEventListener('change', apply);
    return () => mq.removeEventListener('change', apply);
  }, [effectiveAppearance, effectiveCustomCss, localFontTick]);

  // Підвантаження CSS активної теми спільноти, якщо в налаштуваннях є ID без кешованого CSS
  useEffect(() => {
    if (
      !isSupabaseConfigured ||
      preferences.activeThemeSource !== 'community' ||
      !preferences.activeThemeId ||
      preferences.activeThemeCss
    ) {
      return;
    }

    let cancelled = false;
    communityThemeService
      .fetchThemeCssById(preferences.activeThemeId)
      .then((res) => {
        if (cancelled) return;
        if (res?.css) {
          setPreferences((prev) => {
            if (
              prev.activeThemeSource !== 'community' ||
              prev.activeThemeId !== res.theme.id
            ) {
              return prev;
            }
            const nextPrefs: UserPreferences = {
              ...prev,
              activeThemeName: res.theme.name,
              activeThemeCss: res.css,
            };
            saveUserPreferences(nextPrefs);
            return nextPrefs;
          });
        }
      })
      .catch(() => {
        // ignore transient errors; CSS can be fetched later
      });

    return () => {
      cancelled = true;
    };
  }, [
    preferences.activeThemeSource,
    preferences.activeThemeId,
    preferences.activeThemeCss,
  ]);

  const themeTrialRef = useRef(themeTrial);
  themeTrialRef.current = themeTrial;

  const handleApplyThemeCandidate = useCallback(
    (candidate: ThemeSelectionCandidate) => {
      setThemeTrial({
        candidate,
        secondsLeft: 15,
      });
    },
    []
  );

  const handleConfirmThemeTrial = useCallback(() => {
    const current = themeTrialRef.current;
    if (!current) return;
    const { candidate } = current;
    if (candidate.category === 'local') {
      saveActiveLocalThemeId(candidate.id);
      setActiveLocalThemeId(candidate.id);
    } else {
      saveActiveLocalThemeId(null);
      setActiveLocalThemeId(null);
      updatePreferences({
        theme: candidate.theme,
        backgroundPreset: candidate.backgroundPreset,
        customBackgroundColor:
          candidate.customBackgroundColor ??
          prefsRef.current.customBackgroundColor,
        textColorPreset: candidate.textColorPreset,
        customTextColor:
          candidate.customTextColor ?? prefsRef.current.customTextColor,
        activeThemeSource: candidate.category,
        activeThemeId: candidate.id,
        activeThemeName: candidate.name,
        activeThemeCss:
          candidate.category === 'community' ? candidate.css : null,
      });
    }
    setThemeTrial(null);
  }, [updatePreferences]);

  const handleRevertThemeTrial = useCallback(() => {
    setThemeTrial(null);
  }, []);

  const handleClearLocalThemeSelection = useCallback(() => {
    saveActiveLocalThemeId(null);
    setActiveLocalThemeId(null);
  }, []);

  const hasActiveThemeTrial = themeTrial !== null;
  useEffect(() => {
    if (!hasActiveThemeTrial) return;
    const timer = window.setInterval(() => {
      setThemeTrial((prev) => {
        if (!prev) return null;
        if (prev.secondsLeft <= 1) return null;
        return { ...prev, secondsLeft: prev.secondsLeft - 1 };
      });
    }, 1000);
    return () => window.clearInterval(timer);
  }, [hasActiveThemeTrial]);

  // Ініціалізація сесії Supabase Auth
  useEffect(() => {
    let mounted = true;
    authService
      .getCurrentSession()
      .then((session) => {
        if (mounted) {
          setSessionUserId(session.userId);
          setCurrentUser(session.profile);
          setAuthReady(true);
        }
      })
      .catch(() => {
        if (mounted) setAuthReady(true);
      });

    const unsub = authService.onAuthStateChange((session) => {
      if (mounted) {
        setSessionUserId(session.userId);
        setCurrentUser(session.profile);
      }
    });

    return () => {
      mounted = false;
      unsub();
    };
  }, []);

  // Повторна спроба завантажити профіль, якщо тригер створення профілю в БД ще завершується
  useEffect(() => {
    if (!authReady || !sessionUserId || currentUser || !isSupabaseConfigured) {
      return;
    }
    let cancelled = false;
    const timer = window.setTimeout(async () => {
      try {
        const p = await authService.fetchProfileById(sessionUserId);
        if (!cancelled && p) {
          setCurrentUser(p);
        }
      } catch {
        // user can retry manually
      }
    }, 800);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [authReady, sessionUserId, currentUser]);

  // Синхронізація налаштувань користувача з базою даних (між пристроями/сесіями)
  useEffect(() => {
    if (!currentUser || !isSupabaseConfigured) {
      setDmLastSeenAt(null);
      return;
    }

    let cancelled = false;
    settingsService
      .getUserSettings(currentUser.id)
      .then((remote) => {
        if (cancelled) return;
        if (remote.preferences) {
          saveUserPreferences(remote.preferences);
          setPreferences(remote.preferences);
        } else if (!remote.existsInDb) {
          settingsService
            .saveUserPreferences(currentUser.id, prefsRef.current)
            .catch(() => {});
        }
        if (remote.dmLastSeenAt) {
          setDmLastSeenAt(remote.dmLastSeenAt);
          dmLastSeenAtRef.current = remote.dmLastSeenAt;
        }
      })
      .catch(() => {});

    const unsubSettings = settingsService.subscribeToUserSettings(
      currentUser.id,
      (next) => {
        if (cancelled) return;
        if (next.preferences) {
          saveUserPreferences(next.preferences);
          setPreferences(next.preferences);
        }
        if (next.dmLastSeenAt) {
          setDmLastSeenAt(next.dmLastSeenAt);
          dmLastSeenAtRef.current = next.dmLastSeenAt;
        }
      }
    );

    return () => {
      cancelled = true;
      unsubSettings();
    };
  }, [currentUser?.id]);

  // Миттєва синхронізація мутів і банів через Realtime на таблиці user_restrictions
  useEffect(() => {
    const userId = currentUser?.id;
    if (!userId || !isSupabaseConfigured) return;

    let cancelled = false;

    const applyRestrictionState = (next: {
      status: Profile['status'];
      muted_until: string | null;
    }) => {
      if (cancelled) return;
      setCurrentUser((prev) => {
        if (!prev || prev.id !== userId) return prev;
        if (
          prev.status === next.status &&
          (prev.muted_until ?? null) === (next.muted_until ?? null)
        ) {
          return prev;
        }
        return {
          ...prev,
          status: next.status,
          muted_until: next.muted_until,
        };
      });
      if (next.status === 'active') {
        setRestrictionModal({ open: false, actionLabel: null });
      }
    };

    restrictionService
      .getRestriction(userId)
      .then((res) => {
        if (res) applyRestrictionState(res);
      })
      .catch(() => {});

    const unsubRestrictions = restrictionService.subscribeToUserRestriction(
      userId,
      applyRestrictionState
    );

    return () => {
      cancelled = true;
      unsubRestrictions();
    };
  }, [currentUser?.id]);

  // Автоматичне зняття інтерфейсного стану муту після закінчення терміну дії
  useEffect(() => {
    if (
      !currentUser ||
      currentUser.status !== 'muted' ||
      !currentUser.muted_until
    ) {
      return;
    }

    const expiresAtMs = new Date(currentUser.muted_until).getTime();
    if (Number.isNaN(expiresAtMs)) return;

    const remainingMs = expiresAtMs - Date.now();
    if (remainingMs <= 0) {
      setCurrentUser((prev) =>
        prev && prev.id === currentUser.id
          ? { ...prev, status: 'active', muted_until: null }
          : prev
      );
      setRestrictionModal({ open: false, actionLabel: null });
      return;
    }

    const maxDelay = 2_147_483_647;
    const delay = Math.min(remainingMs + 500, maxDelay);
    const timer = window.setTimeout(() => {
      if (Date.now() >= expiresAtMs) {
        setCurrentUser((prev) =>
          prev && prev.id === currentUser.id
            ? { ...prev, status: 'active', muted_until: null }
            : prev
        );
        setRestrictionModal({ open: false, actionLabel: null });
      }
    }, delay);

    return () => window.clearTimeout(timer);
  }, [currentUser?.id, currentUser?.status, currentUser?.muted_until]);

  // Підтримання статусу активності («у мережі»)
  useEffect(() => {
    if (!currentUser || !isSupabaseConfigured) return;

    const ping = (force = false) => {
      if (document.visibilityState === 'visible') {
        activityService.touchActivity(currentUser.id, force).catch(() => {});
      }
    };

    ping(true);
    const interval = window.setInterval(() => ping(false), 60_000);
    const onVisible = () => ping(false);
    document.addEventListener('visibilitychange', onVisible);
    window.addEventListener('focus', onVisible);

    return () => {
      window.clearInterval(interval);
      document.removeEventListener('visibilitychange', onVisible);
      window.removeEventListener('focus', onVisible);
    };
  }, [currentUser?.id]);

  // Скидання індикатора нових повідомлень при переході на вкладку «Повідомлення»
  useEffect(() => {
    if (
      route.type !== 'messages' ||
      !currentUser ||
      !currentUser.onboarding_completed ||
      !isSupabaseConfigured
    ) {
      return;
    }

    let cancelled = false;
    setUnreadMessagesCount(0);

    settingsService
      .markDmTabSeen(currentUser.id)
      .then((iso) => {
        if (!cancelled) {
          setDmLastSeenAt(iso);
          dmLastSeenAtRef.current = iso;
        }
      })
      .catch(() => {});

    notificationService
      .markMessageNotificationsRead(currentUser.id)
      .then(() => notificationService.getUnreadCount(currentUser.id))
      .then((count) => {
        if (!cancelled) setUnreadNotificationsCount(count);
      })
      .catch(() => {});

    return () => {
      cancelled = true;
    };
  }, [route.type, currentUser?.id, currentUser?.onboarding_completed]);

  // Підписка на сповіщення та непрочитані DM у реальному часі
  useEffect(() => {
    if (!currentUser || !currentUser.onboarding_completed || !isSupabaseConfigured) {
      setUnreadNotificationsCount(0);
      setUnreadMessagesCount(0);
      return;
    }

    let cancelled = false;
    (async () => {
      const [notifCount, remoteSettings] = await Promise.all([
        notificationService.getUnreadCount(currentUser.id).catch(() => 0),
        settingsService
          .getUserSettings(currentUser.id)
          .catch(() => ({ preferences: null, dmLastSeenAt: null, existsInDb: false })),
      ]);
      if (cancelled) return;
      setUnreadNotificationsCount(notifCount);

      const seenAt = remoteSettings.dmLastSeenAt ?? dmLastSeenAtRef.current;
      if (seenAt) {
        dmLastSeenAtRef.current = seenAt;
      }

      if (routeTypeRef.current === 'messages') {
        setUnreadMessagesCount(0);
      } else {
        const dmCount = await dmService
          .getTotalUnreadCount(currentUser.id, seenAt)
          .catch(() => 0);
        if (!cancelled) setUnreadMessagesCount(dmCount);
      }
    })();

    const unsubNotifs = notificationService.subscribeToNotifications(
      currentUser.id,
      (incoming) => {
        if (incoming.type === 'message' && routeTypeRef.current === 'messages') {
          notificationService
            .markOneRead(incoming.id, currentUser.id)
            .catch(() => {});
          return;
        }

        setUnreadNotificationsCount((c) => c + 1);
        if (
          incoming.type !== 'message' &&
          !playedNotifIdsRef.current.has(incoming.id)
        ) {
          playedNotifIdsRef.current.add(incoming.id);
          triggerSoundIfEnabled();
        }
      },
      () => {
        notificationService
          .getUnreadCount(currentUser.id)
          .then((count) => {
            if (!cancelled) setUnreadNotificationsCount(count);
          })
          .catch(() => {});
      }
    );

    const unsubDm = dmService.subscribeToUserMessages(
      currentUser.id,
      (msg, eventType) => {
        if (routeTypeRef.current === 'messages') {
          setUnreadMessagesCount(0);
          if (
            eventType === 'INSERT' &&
            msg &&
            msg.sender_id !== currentUser.id
          ) {
            settingsService
              .markDmTabSeen(currentUser.id)
              .then((iso) => {
                if (!cancelled) {
                  setDmLastSeenAt(iso);
                  dmLastSeenAtRef.current = iso;
                }
              })
              .catch(() => {});
            notificationService
              .markMessageNotificationsRead(currentUser.id)
              .catch(() => {});
          }
          return;
        }

        dmService
          .getTotalUnreadCount(currentUser.id, dmLastSeenAtRef.current)
          .then((count) => {
            if (!cancelled) setUnreadMessagesCount(count);
          })
          .catch(() => {});

        if (
          eventType === 'INSERT' &&
          msg &&
          msg.sender_id !== currentUser.id &&
          !playedMessageIdsRef.current.has(msg.id)
        ) {
          playedMessageIdsRef.current.add(msg.id);
          triggerSoundIfEnabled();
        }
      }
    );

    return () => {
      cancelled = true;
      unsubNotifs();
      unsubDm();
    };
  }, [currentUser, triggerSoundIfEnabled]);

  const loadSidebarWidgets = useCallback(async () => {
    if (!isSupabaseConfigured) return;
    try {
      const [tags, profiles] = await Promise.all([
        postService.getTrendingTags(8),
        profileService.searchProfiles('', 5),
      ]);
      setTrendingTags(tags);
      setSuggestedProfiles(profiles);
    } catch {
      // ignore widget failure
    }
  }, []);

  useEffect(() => {
    if (isSupabaseConfigured && currentUser?.onboarding_completed !== false) {
      loadSidebarWidgets();
    }
  }, [loadSidebarWidgets, currentUser?.onboarding_completed]);

  const loadFeed = useCallback(
    async (pageToLoad: number, append: boolean) => {
      if (!isSupabaseConfigured) {
        setFeedLoading(false);
        return;
      }
      if (append) setLoadingMore(true);
      else setFeedLoading(true);
      setFeedError(null);
      try {
        const trimmedSearch = appliedSearch.trim();
        const [res, matchedUsers] = await Promise.all([
          postService.getFeed({
            tab: feedTab,
            viewerId: currentUser?.id ?? null,
            hashtag: activeHashtag,
            searchQuery: appliedSearch,
            page: pageToLoad,
            pageSize: PAGE_SIZE,
          }),
          !append && trimmedSearch
            ? profileService
                .searchProfiles(trimmedSearch, 8)
                .catch(() => [] as Profile[])
            : Promise.resolve(null),
        ]);
        setFeedItems((prev) => (append ? [...prev, ...res.items] : res.items));
        if (matchedUsers !== null) {
          setFeedMatchedUsers(matchedUsers);
        } else if (!append) {
          setFeedMatchedUsers([]);
        }
        setHasMore(res.hasMore);
        setFeedPage(pageToLoad);
      } catch (err) {
        if (!append) {
          setFeedItems([]);
          setFeedMatchedUsers([]);
        }
        const rawMsg = err instanceof Error ? err.message : '';
        if (
          rawMsg.includes('schema cache') ||
          rawMsg.includes('permission denied')
        ) {
          setFeedError(
            'База даних ще не налаштована або бракує прав доступу (GRANTS) у Supabase.'
          );
        } else {
          setFeedError(rawMsg || 'Не вдалося завантажити стрічку.');
        }
      } finally {
        setFeedLoading(false);
        setLoadingMore(false);
      }
    },
    [feedTab, currentUser?.id, activeHashtag, appliedSearch]
  );

  useEffect(() => {
    if (authReady && !currentUser && feedTab === 'following') {
      setFeedTab('all');
    }
  }, [authReady, currentUser, feedTab]);

  useEffect(() => {
    if (authReady && isSupabaseConfigured) {
      loadFeed(0, false);
    }
  }, [authReady, loadFeed]);

  // Живий пошук користувачів на вкладці «Огляд та теги» (за @нікнеймом та дисплей-неймом)
  useEffect(() => {
    if (route.type !== 'explore') return;
    const trimmed = searchQuery.trim();
    if (!trimmed) {
      setExploreUsers(null);
      setExploreUsersLoading(false);
      return;
    }

    let cancelled = false;
    setExploreUsersLoading(true);
    const timer = window.setTimeout(() => {
      profileService
        .searchProfiles(trimmed, 15)
        .then((list) => {
          if (!cancelled) setExploreUsers(list);
        })
        .catch(() => {
          if (!cancelled) setExploreUsers([]);
        })
        .finally(() => {
          if (!cancelled) setExploreUsersLoading(false);
        });
    }, 240);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [route.type, searchQuery]);

  // Збереження позиції скролу стрічки при випадковому перезавантаженні + показ кнопки «Вгору»
  useEffect(() => {
    if (typeof window === 'undefined') return;

    const handleScroll = () => {
      const y = window.scrollY || 0;
      const isFeed = routeTypeRef.current === 'feed';
      setShowScrollTop(isFeed && y > 420);

      if (isFeed && !feedLoadingRef.current && pendingFeedScrollRef.current === null) {
        if (feedScrollSaveTimerRef.current) {
          window.clearTimeout(feedScrollSaveTimerRef.current);
        }
        feedScrollSaveTimerRef.current = window.setTimeout(() => {
          persistCurrentFeedScroll(window.scrollY);
        }, 120);
      }
    };

    const handleUnloadSave = () => {
      if (
        routeTypeRef.current === 'feed' &&
        !feedLoadingRef.current &&
        pendingFeedScrollRef.current === null
      ) {
        persistCurrentFeedScroll(window.scrollY);
      }
    };

    handleScroll();
    window.addEventListener('scroll', handleScroll, { passive: true });
    window.addEventListener('pagehide', handleUnloadSave);
    window.addEventListener('beforeunload', handleUnloadSave);
    return () => {
      if (feedScrollSaveTimerRef.current) {
        window.clearTimeout(feedScrollSaveTimerRef.current);
      }
      window.removeEventListener('scroll', handleScroll);
      window.removeEventListener('pagehide', handleUnloadSave);
      window.removeEventListener('beforeunload', handleUnloadSave);
    };
  }, [persistCurrentFeedScroll]);

  useEffect(() => {
    if (route.type !== 'feed' && route.type !== 'addstickers') {
      setShowScrollTop(false);
      return;
    }
    setShowScrollTop(window.scrollY > 420);
  }, [route.type]);

  // Одноразове відновлення позиції скролу після завантаження стрічки при оновленні сторінки
  useEffect(() => {
    if (
      (route.type !== 'feed' && route.type !== 'addstickers') ||
      feedLoading
    ) {
      return;
    }
    const targetY = pendingFeedScrollRef.current;
    if (targetY === null) return;
    pendingFeedScrollRef.current = null;

    if (targetY > 0) {
      window.requestAnimationFrame(() => {
        window.scrollTo({ top: targetY, behavior: 'auto' });
        setShowScrollTop(window.scrollY > 420);
      });
    }
  }, [route.type, feedLoading]);

  const resetFeedScrollToTop = useCallback(
    (nextCtx?: Partial<SavedFeedScroll>) => {
      pendingFeedScrollRef.current = null;
      const ctx = feedContextRef.current;
      writeSavedFeedScroll({
        y: 0,
        feedTab: nextCtx?.feedTab ?? ctx.feedTab,
        hashtag:
          nextCtx && 'hashtag' in nextCtx ? (nextCtx.hashtag ?? null) : ctx.hashtag,
        search: nextCtx?.search ?? ctx.search,
        savedAt: Date.now(),
      });
      if (typeof window !== 'undefined') {
        window.scrollTo({ top: 0, behavior: 'auto' });
      }
    },
    []
  );

  const handleSelectHashtag = (tag: string) => {
    setActiveHashtag(tag);
    setAppliedSearch('');
    setSearchQuery('');
    setFeedTab('all');
    resetFeedScrollToTop({ feedTab: 'all', hashtag: tag, search: '' });
    navigate({ type: 'feed' });
  };

  const handleSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = searchQuery.trim();
    setAppliedSearch(trimmed);
    setActiveHashtag(null);
    setFeedTab('all');
    resetFeedScrollToTop({ feedTab: 'all', hashtag: null, search: trimmed });
    navigate({ type: 'feed' });
  };

  const handleStartDm = async (
    otherUserId: string,
    throwOnError = false
  ) => {
    if (!currentUser) {
      setShowAuthModal(true);
      return;
    }
    try {
      const convId = await dmService.getOrCreateConversation(
        currentUser.id,
        otherUserId,
        prefsRef.current
      );
      navigate({ type: 'messages', conversationId: convId });
    } catch (err) {
      if (throwOnError) throw err;
      navigate({ type: 'messages', conversationId: null });
    }
  };

  const handleSelectConversation = useCallback(
    (convId: string | null) => {
      navigate({ type: 'messages', conversationId: convId });
    },
    [navigate]
  );

  const handleMessagesRead = useCallback(() => {
    setUnreadMessagesCount(0);
    const uid = currentUserIdRef.current;
    if (uid) {
      settingsService
        .markDmTabSeen(uid)
        .then((iso) => {
          setDmLastSeenAt(iso);
          dmLastSeenAtRef.current = iso;
        })
        .catch(() => {});
      notificationService
        .markMessageNotificationsRead(uid)
        .then(() => notificationService.getUnreadCount(uid))
        .then(setUnreadNotificationsCount)
        .catch(() => {});
    }
  }, []);

  const handlePostUpdated = (updated: Post) => {
    setFeedItems((prev) =>
      prev.map((item) =>
        item.post.id === updated.id ? { ...item, post: updated } : item
      )
    );
    setActivePost((prev) => (prev?.id === updated.id ? updated : prev));
  };

  const handlePostDeleted = (postId: string) => {
    setFeedItems((prev) => prev.filter((item) => item.post.id !== postId));
    setActivePost((prev) => (prev?.id === postId ? null : prev));
    loadSidebarWidgets();
  };

  const handleSignOut = async () => {
    await authService.signOut();
    setSessionUserId(null);
    setCurrentUser(null);
    setActivePost(null);
    navigate({ type: 'feed' });
  };

  if (!isSupabaseConfigured) {
    return (
      <div className="min-h-screen blep-app-canvas bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100 flex flex-col items-center justify-center p-4">
        <div className="absolute top-4 right-4">
          <button
            type="button"
            onClick={() =>
              updatePreferences({ theme: isDarkTheme ? 'light' : 'dark' })
            }
            aria-label="Перемкнути тему"
            className="min-h-[40px] min-w-[40px] rounded-full border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 flex items-center justify-center text-slate-600 dark:text-slate-300 cursor-pointer"
          >
            {isDarkTheme ? (
              <Sun className="w-4 h-4 text-amber-400" />
            ) : (
              <Moon className="w-4 h-4" />
            )}
          </button>
        </div>

        <AuthFormContent
          embedded
          onSuccess={(profile) => setCurrentUser(profile)}
        />
      </div>
    );
  }

  if (!authReady) {
    return (
      <div className="min-h-screen bg-white dark:bg-slate-950 flex items-center justify-center">
        <Loader2 className="w-7 h-7 animate-spin text-sky-500" />
      </div>
    );
  }

  if (sessionUserId && !currentUser) {
    return (
      <div className="min-h-screen bg-slate-50 dark:bg-slate-950 flex flex-col items-center justify-center p-4 text-center space-y-4">
        <Loader2 className="w-7 h-7 animate-spin text-sky-500" />
        <p className="text-sm text-slate-600 dark:text-slate-400">
          Підготовка вашого профілю BlepNet...
        </p>
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={async () => {
              const p = await authService.fetchProfileById(sessionUserId);
              if (p) setCurrentUser(p);
            }}
            className="px-4 py-2 rounded-xl bg-sky-500 text-white text-xs font-semibold cursor-pointer"
          >
            Оновити
          </button>
          <button
            type="button"
            onClick={handleSignOut}
            className="px-4 py-2 rounded-xl border border-slate-300 dark:border-slate-700 text-xs font-semibold cursor-pointer"
          >
            Вийти
          </button>
        </div>
      </div>
    );
  }

  if (currentUser && !currentUser.onboarding_completed) {
    return (
      <OnboardingModal
        profile={currentUser}
        onComplete={(updated) => {
          setCurrentUser(updated);
          loadSidebarWidgets();
        }}
        onSignOut={handleSignOut}
      />
    );
  }

  const banned = isProfileBanned(currentUser);
  const muted = isProfileMuted(currentUser);
  const isModOrOwner =
    currentUser?.role === 'owner' || currentUser?.role === 'moderator';

  const navButtonClass = (active: boolean) =>
    `w-full px-3.5 py-2.5 rounded-xl flex items-center justify-between gap-3 text-[15px] transition-all duration-150 active:scale-[0.98] whitespace-nowrap cursor-pointer ${
      active
        ? 'font-bold text-sky-600 dark:text-sky-400 bg-sky-50 dark:bg-sky-950/40'
        : 'font-medium text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-900'
    }`;

  const isFeedOrStickerRoute =
    route.type === 'feed' || route.type === 'addstickers';
  const activeStickerSlug =
    route.type === 'addstickers' ? route.slug : null;

  const viewKey =
    route.type === 'profile'
      ? `profile:${route.username}`
      : route.type === 'post'
      ? `post:${route.postId}`
      : isFeedOrStickerRoute
      ? 'feed'
      : route.type;

  const isMessagesRoute = route.type === 'messages';

  const renderMobileNav = (pinnedInFlow: boolean) => (
    <nav
      className={`lg:hidden z-30 h-16 blep-sticky-bar bg-white/95 dark:bg-slate-950/95 backdrop-blur-md border-t border-slate-200 dark:border-slate-800 grid grid-cols-5 items-center ${
        pinnedInFlow ? 'shrink-0 w-full' : 'fixed bottom-0 left-0 right-0'
      }`}
    >
      <button
        type="button"
        onClick={() => navigate({ type: 'feed' })}
        className={`min-h-[44px] flex flex-col items-center justify-center gap-0.5 transition-all duration-150 active:scale-90 cursor-pointer ${
          isFeedOrStickerRoute
            ? 'text-sky-500'
            : 'text-slate-500 dark:text-slate-400'
        }`}
      >
        <Home className="w-5 h-5" />
        <span className="text-[10px] font-medium">Стрічка</span>
      </button>

      <button
        type="button"
        onClick={() => navigate({ type: 'explore' })}
        className={`min-h-[44px] flex flex-col items-center justify-center gap-0.5 transition-all duration-150 active:scale-90 cursor-pointer ${
          route.type === 'explore'
            ? 'text-sky-500'
            : 'text-slate-500 dark:text-slate-400'
        }`}
      >
        <Search className="w-5 h-5" />
        <span className="text-[10px] font-medium">Пошук</span>
      </button>

      <button
        type="button"
        onClick={() => {
          if (!currentUser) return setShowAuthModal(true);
          if (!canUserWrite(currentUser)) {
            openRestrictionModal('створення поста');
            return;
          }
          setShowComposeModal(true);
        }}
        className="min-h-[44px] flex flex-col items-center justify-center gap-0.5 text-sky-500 transition-transform duration-150 active:scale-90 cursor-pointer"
      >
        <Feather className="w-5 h-5" />
        <span className="text-[10px] font-semibold">Пост</span>
      </button>

      <button
        type="button"
        onClick={() => navigate({ type: 'messages', conversationId: null })}
        className={`relative min-h-[44px] flex flex-col items-center justify-center gap-0.5 transition-all duration-150 active:scale-90 cursor-pointer ${
          route.type === 'messages'
            ? 'text-sky-500'
            : 'text-slate-500 dark:text-slate-400'
        }`}
      >
        <span className="relative">
          <Mail className="w-5 h-5" />
          {unreadMessagesCount > 0 && (
            <span className="animate-pop absolute -top-1 -right-2 min-w-[14px] h-[14px] px-1 rounded-full bg-sky-500 text-white text-[9px] font-bold tabular-nums flex items-center justify-center">
              {unreadMessagesCount > 9 ? '9+' : unreadMessagesCount}
            </span>
          )}
        </span>
        <span className="text-[10px] font-medium">Чати</span>
      </button>

      <button
        type="button"
        onClick={() => {
          if (!currentUser) return setShowAuthModal(true);
          navigate({ type: 'profile', username: currentUser.username });
        }}
        className={`min-h-[44px] flex flex-col items-center justify-center gap-0.5 transition-all duration-150 active:scale-90 cursor-pointer ${
          route.type === 'profile'
            ? 'text-sky-500'
            : 'text-slate-500 dark:text-slate-400'
        }`}
      >
        <UserIcon className="w-5 h-5" />
        <span className="text-[10px] font-medium">Профіль</span>
      </button>
    </nav>
  );

  return (
    <div
      className={`${
        isMessagesRoute ? 'blep-viewport-h overflow-hidden' : 'min-h-screen'
      } blep-app-canvas bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100`}
    >
      <div
        className={`max-w-7xl mx-auto flex justify-center ${
          isMessagesRoute ? 'h-full overflow-hidden' : ''
        }`}
      >
        {/* ЛІВА КОЛОНКА НАВІГАЦІЇ (Desktop) */}
        <aside className="hidden lg:flex flex-col justify-between w-64 shrink-0 sticky top-0 h-screen px-4 py-5">
          <div className="space-y-6">
            <button
              type="button"
              onClick={() => {
                setActiveHashtag(null);
                setAppliedSearch('');
                setSearchQuery('');
                resetFeedScrollToTop({ hashtag: null, search: '' });
                navigate({ type: 'feed' });
              }}
              className="flex items-center gap-2.5 px-3 py-1.5 text-left cursor-pointer"
            >
              <SiteLogo size="md" />
              <span className="text-xl font-extrabold tracking-tight text-slate-900 dark:text-white whitespace-nowrap">
                BlepNet
              </span>
            </button>

            <nav className="space-y-1">
              <button
                type="button"
                onClick={() => {
                  if (route.type === 'feed') {
                    window.scrollTo({
                      top: 0,
                      behavior: preferences.animationsEnabled ? 'smooth' : 'auto',
                    });
                  } else {
                    navigate({ type: 'feed' });
                  }
                }}
                className={navButtonClass(isFeedOrStickerRoute)}
              >
                <span className="flex items-center gap-3">
                  <Home className="w-5 h-5 shrink-0" />
                  <span>Стрічка</span>
                </span>
              </button>

              <button
                type="button"
                onClick={() => navigate({ type: 'explore' })}
                className={navButtonClass(route.type === 'explore')}
              >
                <span className="flex items-center gap-3">
                  <Hash className="w-5 h-5 shrink-0" />
                  <span>Огляд та теги</span>
                </span>
              </button>

              <button
                type="button"
                onClick={() => navigate({ type: 'notifications' })}
                className={navButtonClass(route.type === 'notifications')}
              >
                <span className="flex items-center gap-3">
                  <Bell className="w-5 h-5 shrink-0" />
                  <span>Сповіщення</span>
                </span>
                {unreadNotificationsCount > 0 && (
                  <span className="min-w-[20px] h-5 px-1.5 rounded-full bg-sky-500 text-white text-[11px] font-bold tabular-nums flex items-center justify-center">
                    {unreadNotificationsCount > 99
                      ? '99+'
                      : unreadNotificationsCount}
                  </span>
                )}
              </button>

              <button
                type="button"
                onClick={() =>
                  navigate({ type: 'messages', conversationId: null })
                }
                className={navButtonClass(route.type === 'messages')}
              >
                <span className="flex items-center gap-3">
                  <Mail className="w-5 h-5 shrink-0" />
                  <span>Повідомлення</span>
                </span>
                {unreadMessagesCount > 0 && (
                  <span className="min-w-[20px] h-5 px-1.5 rounded-full bg-sky-500 text-white text-[11px] font-bold tabular-nums flex items-center justify-center">
                    {unreadMessagesCount > 99 ? '99+' : unreadMessagesCount}
                  </span>
                )}
              </button>

              <button
                type="button"
                onClick={() => {
                  if (!currentUser) return setShowAuthModal(true);
                  navigate({ type: 'profile', username: currentUser.username });
                }}
                className={navButtonClass(
                  route.type === 'profile' &&
                    route.username === currentUser?.username
                )}
              >
                <span className="flex items-center gap-3">
                  <UserIcon className="w-5 h-5 shrink-0" />
                  <span>Профіль</span>
                </span>
              </button>

              <button
                type="button"
                onClick={() => navigate({ type: 'settings', section: null })}
                className={navButtonClass(route.type === 'settings')}
              >
                <span className="flex items-center gap-3">
                  <Settings className="w-5 h-5 shrink-0" />
                  <span>Налаштування</span>
                </span>
              </button>

              {isModOrOwner && (
                <button
                  type="button"
                  onClick={() => navigate({ type: 'moderation' })}
                  className={navButtonClass(route.type === 'moderation')}
                >
                  <span className="flex items-center gap-3">
                    <Shield className="w-5 h-5 shrink-0" />
                    <span>Модерація</span>
                  </span>
                </button>
              )}
            </nav>

            {currentUser && (
              <button
                type="button"
                onClick={() => {
                  if (!canUserWrite(currentUser)) {
                    openRestrictionModal('створення поста');
                    return;
                  }
                  setShowComposeModal(true);
                }}
                className={`w-full py-3 px-4 rounded-xl text-white text-sm font-bold flex items-center justify-center gap-2 transition-all duration-150 cursor-pointer ${
                  canUserWrite(currentUser)
                    ? 'bg-sky-500 hover:bg-sky-600 active:scale-[0.98]'
                    : 'bg-slate-400 dark:bg-slate-700 hover:bg-slate-500 dark:hover:bg-slate-600'
                }`}
              >
                <Feather className="w-4 h-4" />
                <span>Опублікувати</span>
              </button>
            )}
          </div>

          <div>
            {currentUser && (banned || muted) && (
              <button
                type="button"
                onClick={() => openRestrictionModal()}
                className={`mb-2.5 w-full px-3 py-2 rounded-xl border text-left flex items-center justify-between gap-2 transition-colors cursor-pointer ${
                  banned
                    ? 'border-rose-200 dark:border-rose-900/70 bg-rose-50/80 dark:bg-rose-950/30 text-rose-700 dark:text-rose-300 hover:bg-rose-100/80 dark:hover:bg-rose-950/50'
                    : 'border-amber-200 dark:border-amber-900/70 bg-amber-50/80 dark:bg-amber-950/30 text-amber-800 dark:text-amber-200 hover:bg-amber-100/80 dark:hover:bg-amber-950/50'
                }`}
              >
                <span className="flex items-center gap-2 min-w-0">
                  {banned ? (
                    <Ban className="w-4 h-4 shrink-0 text-rose-500" />
                  ) : (
                    <VolumeX className="w-4 h-4 shrink-0 text-amber-500" />
                  )}
                  <span className="text-xs font-semibold truncate">
                    {banned ? 'Акаунт у бані' : 'Тимчасовий мут'}
                  </span>
                </span>
                <span className="text-[11px] font-bold underline shrink-0">
                  Апеляція
                </span>
              </button>
            )}

            {currentUser ? (
              <button
                type="button"
                onClick={() =>
                  navigate({ type: 'profile', username: currentUser.username })
                }
                className="w-full p-2.5 rounded-xl border border-slate-200 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-900 flex items-center gap-2.5 text-left transition-colors cursor-pointer"
              >
                <Avatar profile={currentUser} size="sm" />
                <span className="min-w-0 flex-1 block">
                  <span className="block text-xs font-bold text-slate-900 dark:text-slate-100 truncate">
                    <EmojiText text={currentUser.display_name} />
                  </span>
                  <span className="block text-[11px] text-slate-500 truncate">
                    @{currentUser.username}
                  </span>
                </span>
              </button>
            ) : (
              <button
                type="button"
                onClick={() => setShowAuthModal(true)}
                className="w-full py-2.5 px-4 rounded-xl bg-slate-900 dark:bg-white text-white dark:text-slate-900 text-sm font-semibold flex items-center justify-center gap-2 hover:opacity-90 transition-opacity cursor-pointer"
              >
                <LogIn className="w-4 h-4" />
                <span>Увійти</span>
              </button>
            )}
          </div>
        </aside>

        {/* ЦЕНТРАЛЬНА КОЛОНКА */}
        <main
          className={`w-full max-w-[640px] sm:border-x border-slate-200 dark:border-slate-800 ${
            isMessagesRoute
              ? 'h-full overflow-hidden flex flex-col'
              : 'min-h-screen pb-20 lg:pb-6'
          }`}
        >
          {/* Мобільна компактна шапка (<= 52px) */}
          <header
            className={`lg:hidden z-30 h-[52px] px-4 blep-sticky-bar bg-white/90 dark:bg-slate-950/90 backdrop-blur-md border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-4 ${
              isMessagesRoute ? 'shrink-0' : 'sticky top-0'
            }`}
          >
            <button
              type="button"
              onClick={() => navigate({ type: 'feed' })}
              className="flex items-center gap-2 cursor-pointer"
            >
              <SiteLogo size="sm" />
              <span className="text-base font-extrabold tracking-tight">
                BlepNet
              </span>
            </button>

            <div className="flex items-center gap-1">
              {(banned || muted) && (
                <button
                  type="button"
                  onClick={() => openRestrictionModal()}
                  aria-label={
                    banned
                      ? 'Статус блокування та апеляція'
                      : 'Статус муту та апеляція'
                  }
                  className={`px-2.5 py-1 rounded-full text-[11px] font-bold flex items-center gap-1 cursor-pointer transition-colors ${
                    banned
                      ? 'bg-rose-100 dark:bg-rose-950/60 text-rose-700 dark:text-rose-300'
                      : 'bg-amber-100 dark:bg-amber-950/60 text-amber-800 dark:text-amber-200'
                  }`}
                >
                  {banned ? (
                    <>
                      <Ban className="w-3.5 h-3.5 shrink-0" />
                      <span>Бан</span>
                    </>
                  ) : (
                    <>
                      <VolumeX className="w-3.5 h-3.5 shrink-0" />
                      <span>Мут</span>
                    </>
                  )}
                </button>
              )}

              <button
                type="button"
                onClick={() => navigate({ type: 'notifications' })}
                aria-label="Сповіщення"
                className={`relative min-h-[40px] min-w-[40px] rounded-full hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center justify-center cursor-pointer ${
                  route.type === 'notifications'
                    ? 'text-sky-500'
                    : 'text-slate-600 dark:text-slate-300'
                }`}
              >
                <Bell className="w-4 h-4" />
                {unreadNotificationsCount > 0 && (
                  <span className="absolute top-1.5 right-1.5 min-w-[14px] h-[14px] px-1 rounded-full bg-sky-500 text-white text-[9px] font-bold tabular-nums flex items-center justify-center">
                    {unreadNotificationsCount > 9
                      ? '9+'
                      : unreadNotificationsCount}
                  </span>
                )}
              </button>

              {isModOrOwner && (
                <button
                  type="button"
                  onClick={() => navigate({ type: 'moderation' })}
                  aria-label="Модерація"
                  className="min-h-[40px] min-w-[40px] rounded-full hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center justify-center text-sky-500 cursor-pointer"
                >
                  <Shield className="w-4 h-4" />
                </button>
              )}

              <button
                type="button"
                onClick={() => navigate({ type: 'settings', section: null })}
                aria-label="Налаштування"
                className="min-h-[40px] min-w-[40px] rounded-full hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center justify-center text-slate-600 dark:text-slate-300 cursor-pointer"
              >
                <Settings className="w-4 h-4" />
              </button>

              {!currentUser && (
                <button
                  type="button"
                  onClick={() => setShowAuthModal(true)}
                  className="ml-1 px-3 py-1.5 rounded-lg bg-sky-500 text-white text-xs font-semibold cursor-pointer"
                >
                  Увійти
                </button>
              )}
            </div>
          </header>

          <div
            key={viewKey}
            className={
              isMessagesRoute
                ? 'flex-1 min-h-0 flex flex-col overflow-hidden'
                : 'animate-view-enter'
            }
          >
            {/* ГОЛОВНА СТРІЧКА */}
            {isFeedOrStickerRoute && (
              <>
                <div className="sticky top-[52px] lg:top-0 z-20 blep-sticky-bar bg-white/90 dark:bg-slate-950/90 backdrop-blur-md border-b border-slate-200 dark:border-slate-800">
                  <div className="grid grid-cols-2">
                    <button
                      type="button"
                      onClick={() => {
                        setFeedTab('all');
                        resetFeedScrollToTop({ feedTab: 'all' });
                      }}
                      className={`py-3.5 text-sm font-semibold text-center relative transition-colors cursor-pointer ${
                        feedTab === 'all'
                          ? 'text-slate-900 dark:text-white'
                          : 'text-slate-500 hover:text-slate-800 dark:hover:text-slate-200'
                      }`}
                    >
                      <span>Усі пости</span>
                      {feedTab === 'all' && (
                        <span className="absolute bottom-0 left-1/2 -translate-x-1/2 w-16 h-0.5 bg-sky-500 rounded-full" />
                      )}
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        if (!currentUser) return setShowAuthModal(true);
                        setFeedTab('following');
                        resetFeedScrollToTop({ feedTab: 'following' });
                      }}
                      className={`py-3.5 text-sm font-semibold text-center relative transition-colors cursor-pointer ${
                        feedTab === 'following'
                          ? 'text-slate-900 dark:text-white'
                          : 'text-slate-500 hover:text-slate-800 dark:hover:text-slate-200'
                      }`}
                    >
                      <span>Підписки</span>
                      {feedTab === 'following' && (
                        <span className="absolute bottom-0 left-1/2 -translate-x-1/2 w-16 h-0.5 bg-sky-500 rounded-full" />
                      )}
                    </button>
                  </div>

                  {(activeHashtag || appliedSearch) && (
                    <div className="px-4 py-2 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between text-xs bg-sky-50/70 dark:bg-sky-950/30">
                      <span className="font-medium text-sky-800 dark:text-sky-200">
                        {activeHashtag
                          ? `Фільтр за тегом: #${activeHashtag}`
                          : `Результати пошуку: «${appliedSearch}»`}
                      </span>
                      <button
                        type="button"
                        onClick={() => {
                          setActiveHashtag(null);
                          setAppliedSearch('');
                          setSearchQuery('');
                          setFeedMatchedUsers([]);
                          resetFeedScrollToTop({ hashtag: null, search: '' });
                        }}
                        className="font-semibold text-sky-600 dark:text-sky-400 hover:underline cursor-pointer"
                      >
                        Скинути
                      </button>
                    </div>
                  )}
                </div>

                {/* Історії (24 год у стрічці, постійно у профілі) */}
                {preferences.showStoriesInFeed && (
                  <StoriesBar
                    currentUser={currentUser}
                    filterMode={feedTab}
                    onRequireAuth={() => setShowAuthModal(true)}
                    onOpenProfile={(uname) =>
                      navigate({ type: 'profile', username: uname })
                    }
                    onRestrictedAction={openRestrictionModal}
                  />
                )}

                {/* Композер поста */}
                <PostComposer
                  currentUser={currentUser}
                  onRequireAuth={() => setShowAuthModal(true)}
                  onPostCreated={(created) => {
                    setFeedItems((prev) => [
                      {
                        feed_key: `post-${created.id}`,
                        post: created,
                        reposted_by: null,
                        activity_at: created.created_at,
                      },
                      ...prev,
                    ]);
                    loadSidebarWidgets();
                  }}
                />

                {/* Знайдені користувачі під час пошуку */}
                {appliedSearch && !feedLoading && feedMatchedUsers.length > 0 && (
                  <div className="border-b border-slate-200 dark:border-slate-800 px-4 py-3 bg-slate-50/60 dark:bg-slate-900/30">
                    <h2 className="text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-2">
                      Користувачі
                    </h2>
                    <div className="divide-y divide-slate-200/70 dark:divide-slate-800/70">
                      {feedMatchedUsers.map((u) => (
                        <button
                          key={u.id}
                          type="button"
                          onClick={() =>
                            navigate({ type: 'profile', username: u.username })
                          }
                          className="w-full py-2.5 flex items-center gap-3 text-left hover:bg-slate-100/70 dark:hover:bg-slate-800/40 px-2 -mx-2 rounded-xl transition-colors cursor-pointer"
                        >
                          <Avatar profile={u} size="sm" />
                          <span className="min-w-0 flex-1 block">
                            <UserIdentity profile={u} compact />
                            {u.bio && (
                              <span className="block text-xs text-slate-500 dark:text-slate-400 truncate mt-0.5">
                                <EmojiText text={u.bio} />
                              </span>
                            )}
                          </span>
                        </button>
                      ))}
                    </div>
                  </div>
                )}

                {/* Список постів */}
                <div key={feedTab} className="animate-tab-enter">
                  {feedLoading ? (
                    <div className="divide-y divide-slate-200 dark:divide-slate-800">
                      {[0, 1, 2].map((i) => (
                        <div key={i} className="p-4 flex gap-3 animate-pulse">
                          <div className="w-11 h-11 rounded-full bg-slate-200 dark:bg-slate-800 shrink-0" />
                          <div className="flex-1 space-y-2.5">
                            <div className="w-40 h-3.5 rounded bg-slate-200 dark:bg-slate-800" />
                            <div className="w-full h-3 rounded bg-slate-200 dark:bg-slate-800" />
                            <div className="w-2/3 h-3 rounded bg-slate-200 dark:bg-slate-800" />
                          </div>
                        </div>
                      ))}
                    </div>
                  ) : feedError ? (
                    <div className="p-10 text-center space-y-3">
                      <p className="text-sm font-semibold text-rose-600 dark:text-rose-400">
                        {feedError}
                      </p>
                      <button
                        type="button"
                        onClick={() => loadFeed(0, false)}
                        className="px-4 py-2 rounded-xl bg-sky-500 hover:bg-sky-600 text-white text-xs font-semibold transition-colors cursor-pointer"
                      >
                        Спробувати ще раз
                      </button>
                    </div>
                  ) : feedItems.length === 0 ? (
                    appliedSearch && feedMatchedUsers.length > 0 ? (
                      <div className="p-8 text-center text-xs text-slate-500">
                        Постів із текстом «{appliedSearch}» не знайдено.
                      </div>
                    ) : (
                      <div className="p-12 text-center space-y-2">
                        <p className="text-base font-semibold text-slate-800 dark:text-slate-200">
                          {appliedSearch
                            ? 'Нічого не знайдено'
                            : feedTab === 'following'
                            ? 'У стрічці підписок поки порожньо'
                            : 'Поки немає публікацій'}
                        </p>
                        <p className="text-xs text-slate-500">
                          {appliedSearch
                            ? 'Спробуйте інше слово, дисплей-нейм або @нікнейм.'
                            : feedTab === 'following'
                            ? 'Підпишіться на цікавих авторів або перейдіть у вкладку «Усі пости».'
                            : 'Створіть перший пост у спільноті!'}
                        </p>
                      </div>
                    )
                  ) : (
                    <>
                      {feedItems.map((item) => (
                        <PostCard
                          key={item.feed_key}
                          item={item}
                          currentUser={currentUser}
                          compact={preferences.compactFeed}
                          hideSensitiveMedia={preferences.hideSensitiveMedia}
                          onOpenProfile={(uname) =>
                            navigate({ type: 'profile', username: uname })
                          }
                          onOpenPost={(p) =>
                            navigate(
                              { type: 'post', postId: p.id },
                              { postData: p }
                            )
                          }
                          onSelectHashtag={handleSelectHashtag}
                          onRequireAuth={() => setShowAuthModal(true)}
                          onPostUpdated={handlePostUpdated}
                          onPostDeleted={handlePostDeleted}
                          onRestrictedAction={openRestrictionModal}
                        />
                      ))}

                      {hasMore && (
                        <div className="p-4 text-center">
                          <button
                            type="button"
                            disabled={loadingMore}
                            onClick={() => loadFeed(feedPage + 1, true)}
                            className="px-5 py-2.5 rounded-xl border border-slate-200 dark:border-slate-800 hover:bg-slate-100 dark:hover:bg-slate-900 text-sm font-semibold text-sky-600 dark:text-sky-400 transition-colors disabled:opacity-50 cursor-pointer"
                          >
                            {loadingMore ? 'Завантаження...' : 'Завантажити ще'}
                          </button>
                        </div>
                      )}
                    </>
                  )}
                </div>
              </>
            )}

            {/* ОГЛЯД ТА ПОШУК */}
            {route.type === 'explore' && (
              <div>
                <div className="p-4 border-b border-slate-200 dark:border-slate-800">
                  <h1 className="text-lg font-bold mb-3">Огляд спільноти</h1>
                  <form
                    onSubmit={handleSearchSubmit}
                    className="flex items-center gap-2 px-3.5 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 focus-within:border-sky-500"
                  >
                    <Search className="w-4 h-4 text-slate-400 shrink-0" />
                    <input
                      type="text"
                      value={searchQuery}
                      onChange={(e) => setSearchQuery(e.target.value)}
                      placeholder="Пошук людей (@нік, ім’я) або постів..."
                      className="w-full bg-transparent text-sm focus:outline-none"
                    />
                    {searchQuery.trim() && (
                      <button
                        type="submit"
                        className="px-2.5 py-1 rounded-lg bg-sky-500 hover:bg-sky-600 text-white text-xs font-semibold shrink-0 cursor-pointer"
                      >
                        Пости
                      </button>
                    )}
                  </form>
                </div>

                {searchQuery.trim() ? (
                  <div className="p-4 border-b border-slate-200 dark:border-slate-800">
                    <div className="flex items-center justify-between mb-3">
                      <h2 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                        Знайдені користувачі
                      </h2>
                      {exploreUsersLoading && (
                        <Loader2 className="w-4 h-4 animate-spin text-sky-500" />
                      )}
                    </div>
                    {exploreUsers && exploreUsers.length > 0 ? (
                      <div className="divide-y divide-slate-100 dark:divide-slate-800/80">
                        {exploreUsers.map((p) => (
                          <button
                            key={p.id}
                            type="button"
                            onClick={() =>
                              navigate({ type: 'profile', username: p.username })
                            }
                            className="w-full py-3 flex items-center gap-3 text-left hover:bg-slate-50 dark:hover:bg-slate-900/50 px-2 rounded-lg transition-colors cursor-pointer"
                          >
                            <Avatar profile={p} size="md" />
                            <span className="min-w-0 flex-1 block">
                              <UserIdentity profile={p} />
                              {p.bio && (
                                <span className="block text-xs text-slate-500 dark:text-slate-400 truncate mt-0.5">
                                  <EmojiText text={p.bio} />
                                </span>
                              )}
                            </span>
                          </button>
                        ))}
                      </div>
                    ) : !exploreUsersLoading ? (
                      <p className="text-xs text-slate-500">
                        Користувачів за запитом «{searchQuery.trim()}» не знайдено.
                      </p>
                    ) : null}
                  </div>
                ) : null}

                <div className="p-4 border-b border-slate-200 dark:border-slate-800">
                  <h2 className="text-sm font-bold text-slate-900 dark:text-slate-100 mb-3">
                    Популярні теги
                  </h2>
                  {trendingTags.length === 0 ? (
                    <p className="text-xs text-slate-500">
                      Теги з’являться після перших публікацій із #хештегами.
                    </p>
                  ) : (
                    <div className="divide-y divide-slate-100 dark:divide-slate-800/80">
                      {trendingTags.map((t) => (
                        <button
                          key={t.tag}
                          type="button"
                          onClick={() => handleSelectHashtag(t.tag)}
                          className="w-full py-2.5 flex items-center justify-between text-left hover:bg-slate-50 dark:hover:bg-slate-900/50 px-2 rounded-lg transition-colors cursor-pointer"
                        >
                          <span className="text-sm font-semibold text-sky-600 dark:text-sky-400">
                            #{t.tag}
                          </span>
                          <span className="text-xs text-slate-500 tabular-nums">
                            {t.post_count} постів
                          </span>
                        </button>
                      ))}
                    </div>
                  )}
                </div>

                {!searchQuery.trim() && (
                  <div className="p-4">
                    <h2 className="text-sm font-bold text-slate-900 dark:text-slate-100 mb-3">
                      Учасники BlepNet
                    </h2>
                    {suggestedProfiles.length === 0 ? (
                      <p className="text-xs text-slate-500">
                        Поки немає зареєстрованих учасників.
                      </p>
                    ) : (
                      <div className="divide-y divide-slate-100 dark:divide-slate-800/80">
                        {suggestedProfiles.map((p) => (
                          <button
                            key={p.id}
                            type="button"
                            onClick={() =>
                              navigate({ type: 'profile', username: p.username })
                            }
                            className="w-full py-3 flex items-center gap-3 text-left hover:bg-slate-50 dark:hover:bg-slate-900/50 px-2 rounded-lg transition-colors cursor-pointer"
                          >
                            <Avatar profile={p} size="md" />
                            <span className="min-w-0 flex-1 block">
                              <UserIdentity profile={p} />
                              {p.bio && (
                                <span className="block text-xs text-slate-500 dark:text-slate-400 truncate mt-0.5">
                                  <EmojiText text={p.bio} />
                                </span>
                              )}
                            </span>
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                )}
              </div>
            )}

            {/* СПОВІЩЕННЯ */}
            {route.type === 'notifications' && (
              <NotificationsView
                currentUser={currentUser}
                soundEnabled={preferences.notificationSound}
                onToggleSound={(next) =>
                  updatePreferences({ notificationSound: next })
                }
                onRequireAuth={() => setShowAuthModal(true)}
                onOpenProfile={(uname) =>
                  navigate({ type: 'profile', username: uname })
                }
                onOpenPost={(p) =>
                  navigate({ type: 'post', postId: p.id }, { postData: p })
                }
                onStartDm={handleStartDm}
                onUnreadCountChange={setUnreadNotificationsCount}
              />
            )}

            {/* ПОВІДОМЛЕННЯ (DM) */}
            {route.type === 'messages' && (
              <MessagesView
                currentUser={currentUser}
                initialConversationId={route.conversationId}
                quickReactionEmoji={preferences.dmQuickReaction}
                myPreferences={preferences}
                onSelectConversation={handleSelectConversation}
                onRequireAuth={() => setShowAuthModal(true)}
                onOpenProfile={(uname) =>
                  navigate({ type: 'profile', username: uname })
                }
                onMessagesRead={handleMessagesRead}
                onRestrictedAction={openRestrictionModal}
              />
            )}

            {/* ПРОФІЛЬ */}
            {route.type === 'profile' && (
              <ProfileView
                username={route.username}
                currentUser={currentUser}
                preferences={preferences}
                compactFeed={preferences.compactFeed}
                hideSensitiveMedia={preferences.hideSensitiveMedia}
                onBack={() => navigate({ type: 'feed' })}
                onOpenProfile={(uname) =>
                  navigate({ type: 'profile', username: uname })
                }
                onOpenPost={(p) =>
                  navigate({ type: 'post', postId: p.id }, { postData: p })
                }
                onSelectHashtag={handleSelectHashtag}
                onRequireAuth={() => setShowAuthModal(true)}
                onStartDm={(otherId) => handleStartDm(otherId, true)}
                onOpenSettings={() =>
                  navigate({ type: 'settings', section: null })
                }
                onCurrentUserUpdated={(updated) => setCurrentUser(updated)}
                onRestrictedAction={openRestrictionModal}
              />
            )}

            {/* НАЛАШТУВАННЯ */}
            {route.type === 'settings' && (
              <SettingsView
                currentUser={currentUser}
                preferences={preferences}
                activeLocalThemeId={activeLocalThemeId}
                localThemes={localThemes}
                localFontMeta={localFontMeta}
                trialThemeKey={
                  themeTrial
                    ? `${themeTrial.candidate.category}:${themeTrial.candidate.id}`
                    : null
                }
                initialSection={route.section ?? null}
                onSelectSection={(sec) =>
                  navigate({ type: 'settings', section: sec })
                }
                onPreviewPreferences={setPreviewPreferences}
                onApplyThemeCandidate={handleApplyThemeCandidate}
                onLocalThemesChange={setLocalThemes}
                onLocalFontChange={(meta) => {
                  setLocalFontMeta(meta);
                  setLocalFontTick((t) => t + 1);
                }}
                onClearLocalThemeSelection={handleClearLocalThemeSelection}
                onBack={() => {
                  setPreviewPreferences(null);
                  navigate({ type: 'feed' });
                }}
                onUpdatePreferences={updatePreferences}
                onCurrentUserUpdated={(updated) => setCurrentUser(updated)}
                onOpenProfile={(uname) =>
                  navigate({ type: 'profile', username: uname })
                }
                onRequireAuth={() => setShowAuthModal(true)}
                onSignOut={handleSignOut}
              />
            )}

            {/* СТОРІНКА ПОСТА */}
            {route.type === 'post' &&
              (postLoading ? (
                <div className="p-12 flex items-center justify-center">
                  <Loader2 className="w-6 h-6 animate-spin text-sky-500" />
                </div>
              ) : activePost && activePost.id === route.postId ? (
                <PostDetailView
                  post={activePost}
                  currentUser={currentUser}
                  hideSensitiveMedia={preferences.hideSensitiveMedia}
                  quickReactionEmoji={preferences.dmQuickReaction}
                  onBack={() => navigate({ type: 'feed' })}
                  onOpenProfile={(uname) =>
                    navigate({ type: 'profile', username: uname })
                  }
                  onSelectHashtag={handleSelectHashtag}
                  onRequireAuth={() => setShowAuthModal(true)}
                  onPostUpdated={handlePostUpdated}
                  onPostDeleted={handlePostDeleted}
                  onRestrictedAction={openRestrictionModal}
                />
              ) : (
                <div>
                  <div className="sticky top-[52px] lg:top-0 z-20 blep-sticky-bar bg-white/90 dark:bg-slate-950/90 backdrop-blur-md border-b border-slate-200 dark:border-slate-800 px-4 py-3 flex items-center gap-3">
                    <button
                      type="button"
                      onClick={() => navigate({ type: 'feed' })}
                      className="min-h-[38px] min-w-[38px] rounded-full hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center justify-center cursor-pointer"
                    >
                      <ArrowLeft className="w-5 h-5" />
                    </button>
                    <h1 className="text-base font-bold">Пост</h1>
                  </div>
                  <div className="p-12 text-center space-y-3">
                    <p className="text-sm font-semibold text-slate-800 dark:text-slate-200">
                      {postError || 'Пост не знайдено'}
                    </p>
                    <button
                      type="button"
                      onClick={() => navigate({ type: 'feed' })}
                      className="px-4 py-2 rounded-xl bg-sky-500 hover:bg-sky-600 text-white text-xs font-semibold transition-colors cursor-pointer"
                    >
                      До стрічки
                    </button>
                  </div>
                </div>
              ))}

            {/* ПАНЕЛЬ МОДЕРАЦІЇ */}
            {route.type === 'moderation' &&
              (currentUser && isModOrOwner ? (
                <ModerationPanel
                  currentUser={currentUser}
                  onOpenProfile={(uname) =>
                    navigate({ type: 'profile', username: uname })
                  }
                />
              ) : (
                <div className="p-12 text-center space-y-3">
                  <p className="text-sm font-semibold text-slate-800 dark:text-slate-200">
                    Цей розділ доступний лише модераторам і власнику спільноти.
                  </p>
                  <button
                    type="button"
                    onClick={() => navigate({ type: 'feed' })}
                    className="px-4 py-2 rounded-xl bg-sky-500 hover:bg-sky-600 text-white text-xs font-semibold transition-colors cursor-pointer"
                  >
                    Повернутись до стрічки
                  </button>
                </div>
              ))}
          </div>
          {isMessagesRoute && renderMobileNav(true)}
        </main>

        {/* ПРАВА КОЛОНКА (Пошук та тренди) */}
        <aside className="hidden xl:block w-80 shrink-0 pl-6 py-4 space-y-5 sticky top-0 h-screen overflow-y-auto overscroll-contain">
          <form
            onSubmit={handleSearchSubmit}
            className="flex items-center gap-2 px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900 focus-within:border-sky-500"
          >
            <Search className="w-4 h-4 text-slate-400 shrink-0" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Пошук постів, @нікнейму, імені..."
              className="w-full bg-transparent text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none"
            />
          </form>

          {currentUser && currentUser.interests.length > 0 && (
            <section className="rounded-2xl border border-slate-200 dark:border-slate-800 p-4">
              <h2 className="text-sm font-bold text-slate-900 dark:text-slate-100 mb-2.5">
                Ваші інтереси
              </h2>
              <div className="flex flex-wrap gap-2">
                {currentUser.interests.map((tag) => (
                  <button
                    key={tag}
                    type="button"
                    onClick={() => handleSelectHashtag(tag)}
                    className="text-xs font-semibold text-sky-600 dark:text-sky-400 hover:underline cursor-pointer"
                  >
                    #{tag}
                  </button>
                ))}
              </div>
            </section>
          )}

          <section className="rounded-2xl border border-slate-200 dark:border-slate-800 p-4">
            <h2 className="text-sm font-bold text-slate-900 dark:text-slate-100 mb-3">
              Популярні теги
            </h2>
            {trendingTags.length === 0 ? (
              <p className="text-xs text-slate-500">
                Поки немає активних тегів.
              </p>
            ) : (
              <div className="space-y-2.5">
                {trendingTags.map((t) => (
                  <button
                    key={t.tag}
                    type="button"
                    onClick={() => handleSelectHashtag(t.tag)}
                    className="w-full flex items-center justify-between text-left group cursor-pointer"
                  >
                    <span className="text-sm font-semibold text-slate-800 dark:text-slate-200 group-hover:text-sky-600 dark:group-hover:text-sky-400 transition-colors">
                      #{t.tag}
                    </span>
                    <span className="text-xs text-slate-400 tabular-nums">
                      {t.post_count} постів
                    </span>
                  </button>
                ))}
              </div>
            )}
          </section>

          <section className="rounded-2xl border border-slate-200 dark:border-slate-800 p-4">
            <h2 className="text-sm font-bold text-slate-900 dark:text-slate-100 mb-3">
              Учасники спільноти
            </h2>
            {suggestedProfiles.length === 0 ? (
              <p className="text-xs text-slate-500">
                Поки немає активних профілів.
              </p>
            ) : (
              <div className="space-y-3">
                {suggestedProfiles.map((p) => (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() =>
                      navigate({ type: 'profile', username: p.username })
                    }
                    className="w-full flex items-center gap-2.5 text-left hover:opacity-85 transition-opacity cursor-pointer"
                  >
                    <Avatar profile={p} size="sm" />
                    <span className="min-w-0 flex-1 block">
                      <UserIdentity profile={p} compact />
                    </span>
                  </button>
                ))}
              </div>
            )}
          </section>
        </aside>
      </div>

      {/* НИЖНЯ МОБІЛЬНА НАВІГАЦІЯ (на інших вкладках, крім закріпленого чату) */}
      {!isMessagesRoute && renderMobileNav(false)}

      {/* Модалка швидкого створення поста */}
      {showComposeModal && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-sm flex items-start sm:items-center justify-center p-4 pt-14 animate-modal-backdrop"
          onClick={() => setShowComposeModal(false)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl shadow-xl overflow-hidden animate-modal-enter"
          >
            <div className="px-4 py-3 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
              <h2 className="text-sm font-bold">Новий пост</h2>
              <button
                type="button"
                onClick={() => setShowComposeModal(false)}
                className="min-h-[36px] min-w-[36px] rounded-full hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center justify-center cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <PostComposer
              currentUser={currentUser}
              onRequireAuth={() => setShowAuthModal(true)}
              onPostCreated={(created) => {
                setFeedItems((prev) => [
                  {
                    feed_key: `post-${created.id}`,
                    post: created,
                    reposted_by: null,
                    activity_at: created.created_at,
                  },
                  ...prev,
                ]);
                loadSidebarWidgets();
                setShowComposeModal(false);
                navigate({ type: 'feed' });
              }}
            />
          </div>
        </div>
      )}

      {showAuthModal && (
        <AuthModal
          onClose={() => setShowAuthModal(false)}
          onSuccess={(profile) => {
            setCurrentUser(profile);
          }}
        />
      )}

      {/* Плаваюча кнопка «Вгору» у стрічці */}
      {route.type === 'feed' && showScrollTop && (
        <button
          type="button"
          onClick={() =>
            window.scrollTo({
              top: 0,
              behavior: preferences.animationsEnabled ? 'smooth' : 'auto',
            })
          }
          aria-label="Повернутися вгору"
          title="Вгору"
          className="fixed bottom-20 right-4 lg:bottom-6 lg:right-6 z-30 h-11 px-3.5 rounded-full bg-sky-500 hover:bg-sky-600 text-white shadow-lg shadow-sky-500/25 flex items-center gap-1.5 text-xs font-bold active:scale-95 transition-all duration-150 animate-pop cursor-pointer"
        >
          <ArrowUp className="w-4 h-4" />
          <span className="hidden sm:inline">Вгору</span>
        </button>
      )}

      <RestrictionAppealModal
        open={restrictionModal.open}
        profile={currentUser}
        actionLabel={restrictionModal.actionLabel}
        onClose={() => setRestrictionModal({ open: false, actionLabel: null })}
      />

      <StickerPackLinkModal
        slug={activeStickerSlug}
        currentUser={currentUser}
        onClose={() => navigate({ type: 'feed' }, { replace: true })}
        onRequireAuth={() => setShowAuthModal(true)}
      />

      {themeTrial && (
        <ThemeConfirmationBar
          themeName={themeTrial.candidate.name}
          secondsLeft={themeTrial.secondsLeft}
          onSave={handleConfirmThemeTrial}
          onRevert={handleRevertThemeTrial}
        />
      )}
    </div>
  );
}
