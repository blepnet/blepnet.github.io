import {
  ArrowLeft,
  Bookmark,
  BookOpen,
  Camera,
  Check,
  ChevronRight,
  Crown,
  EyeOff,
  FileCode2,
  FolderOpen,
  Globe,
  KeyRound,
  Loader2,
  Lock,
  LogIn,
  LogOut,
  MessageSquare,
  MessageSquareOff,
  Palette,
  Plus,
  Search,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Trash2,
  Type,
  Upload,
  UserCheck,
  UserCog,
  UserX,
  Volume2,
  X,
} from 'lucide-react';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { authService } from '../services/authService';
import { communityThemeService } from '../services/communityThemeService';
import { profileService } from '../services/profileService';
import { isSupabaseConfigured } from '../services/supabaseClient';
import type {
  CommunityTheme,
  LocalCssTheme,
  Profile,
  ThemeCategory,
} from '../types';
import { resolveBannerId } from '../utils/bannerPresets';
import { COMMUNITY_RULES } from '../utils/communityRules';
import {
  clearSavedLocalFont,
  loadLocalFontMeta,
  saveAndActivateLocalFont,
  type LocalFontMeta,
} from '../utils/localFontStorage';
import { playNotificationSound } from '../utils/notificationSound';
import {
  formatExactDateUk,
  isProfileBanned,
  isProfileMuted,
} from '../utils/textHelpers';
import {
  addLocalTheme,
  BUILTIN_THEMES,
  getDefaultPreviewPalette,
  getModeLabelUk,
  removeLocalTheme,
  type BuiltinThemeItem,
} from '../utils/themeEngine';
import {
  EXTRA_REACTION_SUGGESTIONS,
  FONT_OPTIONS,
  QUICK_REACTION_OPTIONS,
  sanitizeQuickReactionEmoji,
  type BackgroundPresetId,
  type TextColorPresetId,
  type ThemePreference,
  type UserPreferences,
} from '../utils/userSettings';
import { AccountDeletionModal } from './AccountDeletionModal';
import { Avatar } from './Avatar';
import { BannerPicker } from './BannerPicker';
import { BirthdayPicker } from './BirthdayPicker';
import { ConfirmModal } from './ConfirmModal';
import { EmojiText } from './EmojiText';
import { ThemeGuideModal } from './ThemeGuideModal';
import { ThemeImportModal } from './ThemeImportModal';
import { ThemeMiniPreview } from './ThemeMiniPreview';
import { UserIdentity } from './UserIdentity';

export type SettingsSection = 'account' | 'privacy' | 'appearance' | 'rules';

export interface ThemeSelectionCandidate {
  category: ThemeCategory;
  id: string;
  name: string;
  theme: ThemePreference;
  backgroundPreset: BackgroundPresetId;
  customBackgroundColor?: string;
  textColorPreset: TextColorPresetId;
  customTextColor?: string;
  css: string | null;
}

interface SettingsViewProps {
  currentUser: Profile | null;
  preferences: UserPreferences;
  activeLocalThemeId: string | null;
  localThemes: LocalCssTheme[];
  localFontMeta?: LocalFontMeta | null;
  trialThemeKey: string | null;
  initialSection?: SettingsSection | null;
  onSelectSection?: (section: SettingsSection | null) => void;
  onPreviewPreferences?: (draft: UserPreferences | null) => void;
  onApplyThemeCandidate: (candidate: ThemeSelectionCandidate) => void;
  onLocalThemesChange: (next: LocalCssTheme[]) => void;
  onLocalFontChange?: (meta: LocalFontMeta | null) => void;
  onClearLocalThemeSelection?: () => void;
  onBack: () => void;
  onUpdatePreferences: (next: Partial<UserPreferences>) => void;
  onCurrentUserUpdated: (updated: Profile) => void;
  onOpenProfile: (username: string) => void;
  onRequireAuth: () => void;
  onSignOut: () => void;
}

const SECTION_TITLES: Record<SettingsSection, string> = {
  account: 'Акаунт',
  privacy: 'Конфіденційність і безпека',
  appearance: 'Вигляд і стрічка',
  rules: 'Правила спільноти',
};

interface SwitchRowProps {
  title: string;
  description: string;
  checked: boolean;
  disabled?: boolean;
  onChange: (next: boolean) => void;
}

const SwitchRow: React.FC<SwitchRowProps> = ({
  title,
  description,
  checked,
  disabled = false,
  onChange,
}) => (
  <button
    type="button"
    role="switch"
    aria-checked={checked}
    disabled={disabled}
    onClick={() => onChange(!checked)}
    className="w-full p-4 flex items-center justify-between gap-4 text-left hover:bg-slate-50 dark:hover:bg-slate-900/50 transition-colors disabled:opacity-50 cursor-pointer"
  >
    <span className="min-w-0 block">
      <span className="block text-sm font-semibold text-slate-900 dark:text-slate-100">
        {title}
      </span>
      <span className="block text-xs text-slate-500 dark:text-slate-400 mt-0.5 leading-relaxed">
        {description}
      </span>
    </span>
    <span
      className={`relative inline-flex h-6 w-11 shrink-0 rounded-full border-2 border-transparent transition-colors duration-200 ${
        checked ? 'bg-sky-500' : 'bg-slate-300 dark:bg-slate-700'
      }`}
    >
      <span
        className={`pointer-events-none inline-block h-5 w-5 rounded-full bg-white shadow transition-transform duration-200 ease-out ${
          checked ? 'translate-x-5' : 'translate-x-0'
        }`}
      />
    </span>
  </button>
);

const THEME_SUBPAGE_TITLES: Record<ThemeCategory, string> = {
  builtin: 'Вбудовані теми',
  community: 'Теми спільноти',
  local: 'Мої локальні теми',
};

export const SettingsView: React.FC<SettingsViewProps> = ({
  currentUser,
  preferences,
  activeLocalThemeId,
  localThemes,
  localFontMeta,
  trialThemeKey,
  initialSection = null,
  onSelectSection,
  onPreviewPreferences,
  onApplyThemeCandidate,
  onLocalThemesChange,
  onLocalFontChange,
  onClearLocalThemeSelection,
  onBack,
  onUpdatePreferences,
  onCurrentUserUpdated,
  onOpenProfile,
  onRequireAuth,
  onSignOut,
}) => {
  const [section, setSection] = useState<SettingsSection | null>(initialSection);
  const [appearanceSubpage, setAppearanceSubpage] =
    useState<ThemeCategory | null>(null);
  const [confirmSignOut, setConfirmSignOut] = useState(false);
  const [confirmPasswordChange, setConfirmPasswordChange] = useState(false);

  // Account subpage state
  const [authEmail, setAuthEmail] = useState<string | null>(null);
  const [displayName, setDisplayName] = useState(currentUser?.display_name ?? '');
  const [bio, setBio] = useState(currentUser?.bio ?? '');
  const [birthday, setBirthday] = useState<string | null>(
    currentUser?.birthday ?? null
  );
  const [avatarFile, setAvatarFile] = useState<File | null>(null);
  const [avatarPreview, setAvatarPreview] = useState<string | null>(
    currentUser?.avatar_url ?? null
  );
  const [profileSaving, setProfileSaving] = useState(false);
  const [profileMsg, setProfileMsg] = useState<{
    type: 'ok' | 'err';
    text: string;
  } | null>(null);

  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [passwordSaving, setPasswordSaving] = useState(false);
  const [passwordMsg, setPasswordMsg] = useState<{
    type: 'ok' | 'err';
    text: string;
  } | null>(null);
  const [showDeletionModal, setShowDeletionModal] = useState(false);

  // Buffered drafts for Privacy & Appearance (explicit Save button)
  const [draftPrefs, setDraftPrefs] = useState<UserPreferences>(preferences);
  const [draftBannerId, setDraftBannerId] = useState<number>(
    resolveBannerId(currentUser?.banner_color)
  );
  const [draftShowOwnerBadge, setDraftShowOwnerBadge] = useState<boolean>(
    currentUser?.show_owner_badge !== false
  );
  const [sectionSaving, setSectionSaving] = useState(false);
  const [sectionSavedMsg, setSectionSavedMsg] = useState<{
    section: SettingsSection;
    type: 'ok' | 'err';
    text: string;
  } | null>(null);
  const [showCustomReactionPicker, setShowCustomReactionPicker] =
    useState(false);
  const [customReactionInput, setCustomReactionInput] = useState('');
  const [customReactionError, setCustomReactionError] = useState<string | null>(
    null
  );

  // DM privacy exception users lookup & search
  const [exceptionProfiles, setExceptionProfiles] = useState<
    Record<string, Profile>
  >({});
  const [dmExceptionQuery, setDmExceptionQuery] = useState('');
  const [dmExceptionResults, setDmExceptionResults] = useState<Profile[]>([]);
  const [dmExceptionSearching, setDmExceptionSearching] = useState(false);

  // Теми спільноти та локальні теми
  const [communityThemes, setCommunityThemes] = useState<CommunityTheme[]>([]);
  const [communityCssMap, setCommunityCssMap] = useState<Record<string, string>>({});
  const [communityLoading, setCommunityLoading] = useState(false);
  const [communityError, setCommunityError] = useState<string | null>(null);
  const [communitySchemaMissing, setCommunitySchemaMissing] = useState(false);
  const [applyingThemeKey, setApplyingThemeKey] = useState<string | null>(null);
  const [themeActionError, setThemeActionError] = useState<string | null>(null);
  const [importModalTarget, setImportModalTarget] = useState<
    'local' | 'community' | null
  >(null);
  const [importBusy, setImportBusy] = useState(false);
  const [importError, setImportError] = useState<string | null>(null);
  const [themeToDelete, setThemeToDelete] = useState<
    | { type: 'local'; item: LocalCssTheme }
    | { type: 'community'; item: CommunityTheme }
    | null
  >(null);
  const [deletingThemeBusy, setDeletingThemeBusy] = useState(false);
  const [manualBgHex, setManualBgHex] = useState(
    preferences.customBackgroundColor || '#F8FAFC'
  );
  const [manualFgHex, setManualFgHex] = useState(
    preferences.customTextColor || '#0F172A'
  );
  const [guideOpen, setGuideOpen] = useState(false);
  const [localFontState, setLocalFontState] = useState<LocalFontMeta | null>(
    () => localFontMeta ?? loadLocalFontMeta()
  );
  const [fontUploadBusy, setFontUploadBusy] = useState(false);
  const [fontUploadError, setFontUploadError] = useState<string | null>(null);
  const fontInputRef = useRef<HTMLInputElement | null>(null);

  const blobUrlRef = useRef<string | null>(null);
  const onPreviewRef = useRef(onPreviewPreferences);
  onPreviewRef.current = onPreviewPreferences;

  useEffect(() => {
    if (localFontMeta !== undefined) {
      setLocalFontState(localFontMeta);
    }
  }, [localFontMeta]);

  useEffect(() => {
    setSection(initialSection);
    if (initialSection !== 'appearance') {
      setAppearanceSubpage(null);
    }
  }, [initialSection]);

  useEffect(() => {
    return () => {
      if (blobUrlRef.current) {
        URL.revokeObjectURL(blobUrlRef.current);
      }
      onPreviewRef.current?.(null);
    };
  }, []);

  useEffect(() => {
    setDraftPrefs(preferences);
    setManualBgHex(preferences.customBackgroundColor || '#F8FAFC');
    setManualFgHex(preferences.customTextColor || '#0F172A');
  }, [preferences]);

  useEffect(() => {
    if (currentUser) {
      setDisplayName(currentUser.display_name);
      setBio(currentUser.bio);
      setBirthday(currentUser.birthday ?? null);
      setDraftBannerId(resolveBannerId(currentUser.banner_color));
      setDraftShowOwnerBadge(currentUser.show_owner_badge !== false);
      if (!avatarFile) {
        setAvatarPreview(currentUser.avatar_url);
      }
    }
  }, [currentUser, avatarFile]);

  useEffect(() => {
    if (currentUser && section === 'account') {
      authService
        .getCurrentAuthEmail()
        .then((email) => setAuthEmail(email))
        .catch(() => setAuthEmail(null));
    }
  }, [currentUser, section]);

  // Live preview для вибору шрифту у розділі вигляду
  useEffect(() => {
    if (
      section === 'appearance' &&
      draftPrefs.fontFamily !== preferences.fontFamily
    ) {
      onPreviewRef.current?.({
        ...preferences,
        fontFamily: draftPrefs.fontFamily,
      });
    } else {
      onPreviewRef.current?.(null);
    }
  }, [section, draftPrefs.fontFamily, preferences]);

  const loadCommunityThemes = useCallback(async () => {
    if (!isSupabaseConfigured) {
      setCommunityThemes([]);
      setCommunityError(null);
      return;
    }
    setCommunityLoading(true);
    setCommunityError(null);
    try {
      const res = await communityThemeService.listThemes();
      setCommunityThemes(res.themes);
      setCommunitySchemaMissing(res.schemaMissing);
    } catch (err) {
      setCommunityError(
        err instanceof Error
          ? err.message
          : 'Не вдалося завантажити теми спільноти.'
      );
    } finally {
      setCommunityLoading(false);
    }
  }, []);

  useEffect(() => {
    if (section === 'appearance' && appearanceSubpage === 'community') {
      loadCommunityThemes();
    }
  }, [section, appearanceSubpage, loadCommunityThemes]);

  const prefetchedThemeIdsRef = useRef<Set<string>>(new Set());

  // Фонове підвантаження CSS тем спільноти для реалістичних міні-прев'ю
  useEffect(() => {
    if (
      section !== 'appearance' ||
      appearanceSubpage !== 'community' ||
      communityThemes.length === 0
    ) {
      return;
    }

    let cancelled = false;
    const missing = communityThemes.filter(
      (t) => !communityCssMap[t.id] && !prefetchedThemeIdsRef.current.has(t.id)
    );
    if (missing.length === 0) return;

    missing.forEach((item) => {
      prefetchedThemeIdsRef.current.add(item.id);
      communityThemeService
        .fetchThemeCss(item)
        .then((css) => {
          if (cancelled || !css) return;
          setCommunityCssMap((prev) =>
            prev[item.id] === css ? prev : { ...prev, [item.id]: css }
          );
        })
        .catch(() => {
          // Фолбек-палітра вже відображається, помилки прев'ю не блокують список
        })
        .finally(() => {
          if (cancelled) {
            prefetchedThemeIdsRef.current.delete(item.id);
          }
        });
    });

    return () => {
      cancelled = true;
    };
  }, [section, appearanceSubpage, communityThemes, communityCssMap]);

  useEffect(() => {
    if (!sectionSavedMsg) return;
    const t = window.setTimeout(() => setSectionSavedMsg(null), 2600);
    return () => window.clearTimeout(t);
  }, [sectionSavedMsg]);

  // Завантаження профілів зі списків винятків ЛС
  useEffect(() => {
    if (section !== 'privacy' || !currentUser) return;
    const allIds = Array.from(
      new Set([...draftPrefs.dmAllowlist, ...draftPrefs.dmBlocklist])
    );
    const missingIds = allIds.filter((id) => !exceptionProfiles[id]);
    if (missingIds.length === 0) return;

    let cancelled = false;
    profileService
      .getProfilesByIds(missingIds)
      .then((loaded) => {
        if (cancelled || loaded.length === 0) return;
        setExceptionProfiles((prev) => {
          const next = { ...prev };
          for (const p of loaded) next[p.id] = p;
          return next;
        });
      })
      .catch(() => {});

    return () => {
      cancelled = true;
    };
  }, [
    section,
    currentUser,
    draftPrefs.dmAllowlist,
    draftPrefs.dmBlocklist,
    exceptionProfiles,
  ]);

  // Живий пошук користувачів для додавання до білого/чорного списку ЛС
  useEffect(() => {
    if (section !== 'privacy' || !currentUser) return;
    const trimmed = dmExceptionQuery.trim();
    if (!trimmed) {
      setDmExceptionResults([]);
      setDmExceptionSearching(false);
      return;
    }

    let cancelled = false;
    setDmExceptionSearching(true);
    const timer = window.setTimeout(() => {
      profileService
        .searchProfiles(trimmed, 8)
        .then((found) => {
          if (cancelled) return;
          setDmExceptionResults(found.filter((p) => p.id !== currentUser.id));
        })
        .catch(() => {
          if (!cancelled) setDmExceptionResults([]);
        })
        .finally(() => {
          if (!cancelled) setDmExceptionSearching(false);
        });
    }, 200);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [section, currentUser, dmExceptionQuery]);

  const navigateSection = (next: SettingsSection | null) => {
    if (next !== section) {
      // Revert uncommitted drafts when leaving a section
      setDraftPrefs(preferences);
      setDraftBannerId(resolveBannerId(currentUser?.banner_color));
      setDraftShowOwnerBadge(currentUser?.show_owner_badge !== false);
      setSectionSavedMsg(null);
      setShowCustomReactionPicker(false);
      setCustomReactionInput('');
      setCustomReactionError(null);
      setDmExceptionQuery('');
      setDmExceptionResults([]);
      setAppearanceSubpage(null);
      setThemeActionError(null);
      onPreviewRef.current?.(null);
    }
    setSection(next);
    onSelectSection?.(next);
  };

  const isBanned = isProfileBanned(currentUser);
  const isMuted = isProfileMuted(currentUser);

  const handleLocalFontFileChange = async (
    e: React.ChangeEvent<HTMLInputElement>
  ) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    setFontUploadBusy(true);
    setFontUploadError(null);
    try {
      const meta = await saveAndActivateLocalFont(file);
      setLocalFontState(meta);
      onLocalFontChange?.(meta);
      setDraftPrefs((prev) => ({
        ...prev,
        fontFamily: 'custom',
      }));
    } catch (err) {
      setFontUploadError(
        err instanceof Error
          ? err.message
          : 'Не вдалося завантажити файл шрифту.'
      );
    } finally {
      setFontUploadBusy(false);
    }
  };

  const handleClearLocalFont = async () => {
    setFontUploadBusy(true);
    setFontUploadError(null);
    try {
      await clearSavedLocalFont();
      setLocalFontState(null);
      onLocalFontChange?.(null);
      if (draftPrefs.fontFamily === 'custom') {
        setDraftPrefs((prev) => ({
          ...prev,
          fontFamily: 'manrope',
        }));
      }
      if (preferences.fontFamily === 'custom') {
        onUpdatePreferences({ fontFamily: 'manrope' });
      }
    } catch {
      setFontUploadError('Не вдалося видалити збережений файл шрифту.');
    } finally {
      setFontUploadBusy(false);
    }
  };

  const handleSaveAccountProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!currentUser || isBanned) return;
    setProfileSaving(true);
    setProfileMsg(null);
    try {
      const updated = await profileService.updateMyProfile(currentUser.id, {
        display_name: displayName,
        bio,
        links: currentUser.links ?? [],
        banner_color: resolveBannerId(currentUser.banner_color),
        birthday,
        interests: currentUser.interests ?? [],
        avatarFile,
      });
      setAvatarFile(null);
      onCurrentUserUpdated(updated);
      setProfileMsg({ type: 'ok', text: 'Зміни профілю збережено.' });
    } catch (err) {
      setProfileMsg({
        type: 'err',
        text:
          err instanceof Error ? err.message : 'Не вдалося зберегти профіль.',
      });
    } finally {
      setProfileSaving(false);
    }
  };

  const handleRequestPasswordChange = (e: React.FormEvent) => {
    e.preventDefault();
    if (!currentUser) return;
    if (newPassword.length < 6) {
      setPasswordMsg({
        type: 'err',
        text: 'Новий пароль має містити щонайменше 6 символів.',
      });
      return;
    }
    if (newPassword !== confirmPassword) {
      setPasswordMsg({ type: 'err', text: 'Паролі не збігаються.' });
      return;
    }
    setPasswordMsg(null);
    setConfirmPasswordChange(true);
  };

  const handleConfirmPasswordChange = async () => {
    if (!currentUser) return;
    setPasswordSaving(true);
    setPasswordMsg(null);
    try {
      await authService.updatePassword(newPassword);
      setNewPassword('');
      setConfirmPassword('');
      setConfirmPasswordChange(false);
      setPasswordMsg({ type: 'ok', text: 'Пароль успішно оновлено.' });
    } catch (err) {
      setConfirmPasswordChange(false);
      setPasswordMsg({
        type: 'err',
        text:
          err instanceof Error ? err.message : 'Не вдалося оновити пароль.',
      });
    } finally {
      setPasswordSaving(false);
    }
  };

  const privacyDirty =
    draftPrefs.hideSensitiveMedia !== preferences.hideSensitiveMedia ||
    draftPrefs.notificationSound !== preferences.notificationSound ||
    draftPrefs.dmPrivacyMode !== preferences.dmPrivacyMode ||
    JSON.stringify(draftPrefs.dmAllowlist) !==
      JSON.stringify(preferences.dmAllowlist) ||
    JSON.stringify(draftPrefs.dmBlocklist) !==
      JSON.stringify(preferences.dmBlocklist) ||
    (currentUser?.role === 'owner' &&
      draftShowOwnerBadge !== (currentUser.show_owner_badge !== false));

  const appearanceDirty =
    draftPrefs.fontFamily !== preferences.fontFamily ||
    draftPrefs.showStoriesInFeed !== preferences.showStoriesInFeed ||
    draftPrefs.compactFeed !== preferences.compactFeed ||
    draftPrefs.defaultFeedTab !== preferences.defaultFeedTab ||
    draftPrefs.animationsEnabled !== preferences.animationsEnabled ||
    draftPrefs.dmQuickReaction !== preferences.dmQuickReaction ||
    Boolean(
      currentUser &&
        !isBanned &&
        draftBannerId !== resolveBannerId(currentUser.banner_color)
    );

  const handleSavePrivacy = async () => {
    if (sectionSaving) return;
    setSectionSaving(true);
    setSectionSavedMsg(null);
    try {
      onUpdatePreferences({
        hideSensitiveMedia: draftPrefs.hideSensitiveMedia,
        notificationSound: draftPrefs.notificationSound,
        dmPrivacyMode: draftPrefs.dmPrivacyMode,
        dmAllowlist: draftPrefs.dmAllowlist,
        dmBlocklist: draftPrefs.dmBlocklist,
      });

      if (
        currentUser?.role === 'owner' &&
        draftShowOwnerBadge !== (currentUser.show_owner_badge !== false)
      ) {
        const updated = await profileService.updateMyProfile(currentUser.id, {
          display_name: currentUser.display_name,
          bio: currentUser.bio,
          links: currentUser.links ?? [],
          banner_color: resolveBannerId(currentUser.banner_color),
          birthday: currentUser.birthday,
          interests: currentUser.interests ?? [],
          show_owner_badge: draftShowOwnerBadge,
        });
        onCurrentUserUpdated(updated);
      }

      setSectionSavedMsg({
        section: 'privacy',
        type: 'ok',
        text: 'Налаштування конфіденційності збережено.',
      });
    } catch (err) {
      setSectionSavedMsg({
        section: 'privacy',
        type: 'err',
        text:
          err instanceof Error ? err.message : 'Не вдалося зберегти зміни.',
      });
    } finally {
      setSectionSaving(false);
    }
  };

  const handleSaveAppearance = async () => {
    if (sectionSaving) return;
    setSectionSaving(true);
    setSectionSavedMsg(null);
    try {
      onUpdatePreferences({
        fontFamily: draftPrefs.fontFamily,
        showStoriesInFeed: draftPrefs.showStoriesInFeed,
        compactFeed: draftPrefs.compactFeed,
        defaultFeedTab: draftPrefs.defaultFeedTab,
        animationsEnabled: draftPrefs.animationsEnabled,
        dmQuickReaction: draftPrefs.dmQuickReaction,
      });

      if (
        currentUser &&
        !isBanned &&
        draftBannerId !== resolveBannerId(currentUser.banner_color)
      ) {
        const updated = await profileService.updateMyProfile(currentUser.id, {
          display_name: currentUser.display_name,
          bio: currentUser.bio,
          links: currentUser.links ?? [],
          banner_color: draftBannerId,
          birthday: currentUser.birthday,
          interests: currentUser.interests ?? [],
        });
        onCurrentUserUpdated(updated);
      }

      onPreviewRef.current?.(null);
      setSectionSavedMsg({
        section: 'appearance',
        type: 'ok',
        text: 'Налаштування вигляду і стрічки збережено.',
      });
    } catch (err) {
      setSectionSavedMsg({
        section: 'appearance',
        type: 'err',
        text:
          err instanceof Error ? err.message : 'Не вдалося зберегти зміни.',
      });
    } finally {
      setSectionSaving(false);
    }
  };

  const handleCancelDrafts = () => {
    setDraftPrefs(preferences);
    setDraftBannerId(resolveBannerId(currentUser?.banner_color));
    setDraftShowOwnerBadge(currentUser?.show_owner_badge !== false);
    setSectionSavedMsg(null);
    setShowCustomReactionPicker(false);
    setCustomReactionInput('');
    setCustomReactionError(null);
    setDmExceptionQuery('');
    setDmExceptionResults([]);
    onPreviewRef.current?.(null);
  };

  const activeDmExceptionField =
    draftPrefs.dmPrivacyMode === 'none' ? 'dmAllowlist' : 'dmBlocklist';
  const activeDmExceptionIds = draftPrefs[activeDmExceptionField];

  const handleAddDmException = (user: Profile) => {
    if (!currentUser || user.id === currentUser.id) return;
    setExceptionProfiles((prev) => ({ ...prev, [user.id]: user }));
    setDraftPrefs((prev) => {
      const field =
        prev.dmPrivacyMode === 'none' ? 'dmAllowlist' : 'dmBlocklist';
      const current = prev[field];
      if (current.includes(user.id) || current.length >= 200) return prev;
      return { ...prev, [field]: [...current, user.id] };
    });
    setDmExceptionQuery('');
    setDmExceptionResults([]);
  };

  const handleRemoveDmException = (userId: string) => {
    setDraftPrefs((prev) => {
      const field =
        prev.dmPrivacyMode === 'none' ? 'dmAllowlist' : 'dmBlocklist';
      return {
        ...prev,
        [field]: prev[field].filter((id) => id !== userId),
      };
    });
  };

  const handleApplyCustomReaction = () => {
    const valid = sanitizeQuickReactionEmoji(customReactionInput);
    if (!valid) {
      setCustomReactionError(
        'Введіть або вставте коректний емоджі (наприклад, 🦊 чи ✨).'
      );
      return;
    }
    setDraftPrefs((prev) => ({
      ...prev,
      dmQuickReaction: valid,
    }));
    setCustomReactionError(null);
    setCustomReactionInput('');
    setShowCustomReactionPicker(false);
  };

  const handleApplyBuiltinTheme = (item: BuiltinThemeItem) => {
    setThemeActionError(null);
    onApplyThemeCandidate({
      category: 'builtin',
      id: item.id,
      name: item.name,
      theme: item.theme,
      backgroundPreset: item.backgroundPreset,
      textColorPreset: item.textColorPreset,
      css: null,
    });
  };

  const handleApplyManualColors = () => {
    setThemeActionError(null);
    const clean = manualBgHex.replace('#', '');
    const r = Number.parseInt(clean.slice(0, 2), 16);
    const g = Number.parseInt(clean.slice(2, 4), 16);
    const b = Number.parseInt(clean.slice(4, 6), 16);
    const isDarkBg = (0.299 * r + 0.587 * g + 0.114 * b) / 255 < 0.5;
    onApplyThemeCandidate({
      category: 'builtin',
      id: 'builtin-custom',
      name: 'Власні кольори',
      theme: isDarkBg ? 'dark' : 'light',
      backgroundPreset: 'custom',
      customBackgroundColor: manualBgHex,
      textColorPreset: 'custom',
      customTextColor: manualFgHex,
      css: null,
    });
  };

  const handleApplyCommunityTheme = async (item: CommunityTheme) => {
    const key = `community:${item.id}`;
    setApplyingThemeKey(key);
    setThemeActionError(null);
    try {
      const css = await communityThemeService.fetchThemeCss(item);
      onApplyThemeCandidate({
        category: 'community',
        id: item.id,
        name: item.name,
        theme: item.base_mode,
        backgroundPreset: 'default',
        textColorPreset: 'default',
        css,
      });
    } catch (err) {
      setThemeActionError(
        err instanceof Error ? err.message : 'Не вдалося застосувати тему.'
      );
    } finally {
      setApplyingThemeKey(null);
    }
  };

  const handleApplyLocalTheme = (item: LocalCssTheme) => {
    setThemeActionError(null);
    onApplyThemeCandidate({
      category: 'local',
      id: item.id,
      name: item.name,
      theme: item.base_mode,
      backgroundPreset: 'default',
      textColorPreset: 'default',
      css: item.css,
    });
  };

  const handleImportSubmit = async (data: {
    name: string;
    description: string;
    authorName: string;
    baseMode: 'light' | 'dark' | 'system';
    accentColor: string;
    rawCss: string;
  }) => {
    if (importBusy) return;
    setImportBusy(true);
    setImportError(null);
    try {
      if (importModalTarget === 'community') {
        if (!currentUser || currentUser.role !== 'owner') {
          throw new Error('Додавати теми спільноти може лише власник проєкту.');
        }
        const created = await communityThemeService.uploadTheme({
          userId: currentUser.id,
          name: data.name,
          description: data.description,
          authorName: data.authorName,
          baseMode: data.baseMode,
          accentColor: data.accentColor,
          rawCss: data.rawCss,
        });
        setCommunityCssMap((prev) => ({ ...prev, [created.id]: data.rawCss }));
        setCommunityThemes((prev) => [created, ...prev]);
        setImportModalTarget(null);
      } else {
        const added = addLocalTheme({
          name: data.name,
          description: data.description,
          author_name: data.authorName,
          base_mode: data.baseMode,
          accent_color: data.accentColor,
          css: data.rawCss,
        });
        const nextList = [
          added,
          ...localThemes.filter((t) => t.id !== added.id),
        ];
        onLocalThemesChange(nextList);
        setImportModalTarget(null);
        setAppearanceSubpage('local');
      }
    } catch (err) {
      setImportError(
        err instanceof Error ? err.message : 'Не вдалося імпортувати тему.'
      );
    } finally {
      setImportBusy(false);
    }
  };

  const handleConfirmDeleteTheme = async () => {
    if (!themeToDelete || deletingThemeBusy) return;
    setDeletingThemeBusy(true);
    setThemeActionError(null);
    try {
      if (themeToDelete.type === 'local') {
        const wasActive = activeLocalThemeId === themeToDelete.item.id;
        const updated = removeLocalTheme(themeToDelete.item.id);
        onLocalThemesChange(updated);
        if (wasActive) {
          onClearLocalThemeSelection?.();
        }
      } else {
        if (!currentUser || currentUser.role !== 'owner') {
          throw new Error('Видаляти теми спільноти може лише власник.');
        }
        await communityThemeService.deleteTheme(themeToDelete.item);
        setCommunityThemes((prev) =>
          prev.filter((t) => t.id !== themeToDelete.item.id)
        );
        if (
          preferences.activeThemeSource === 'community' &&
          preferences.activeThemeId === themeToDelete.item.id
        ) {
          onUpdatePreferences({
            activeThemeSource: 'builtin',
            activeThemeId: 'builtin-light',
            activeThemeName: null,
            activeThemeCss: null,
            theme: 'light',
            backgroundPreset: 'default',
            textColorPreset: 'default',
          });
        }
      }
      setThemeToDelete(null);
    } catch (err) {
      setThemeActionError(
        err instanceof Error ? err.message : 'Не вдалося видалити тему.'
      );
      setThemeToDelete(null);
    } finally {
      setDeletingThemeBusy(false);
    }
  };

  const activeLocalTheme = activeLocalThemeId
    ? localThemes.find((t) => t.id === activeLocalThemeId) ?? null
    : null;

  const committedThemeKey = activeLocalTheme
    ? `local:${activeLocalTheme.id}`
    : preferences.activeThemeSource === 'community'
    ? `community:${preferences.activeThemeId}`
    : `builtin:${preferences.activeThemeId}`;

  const activeThemeSummary = activeLocalTheme
    ? `${activeLocalTheme.name} · Мої локальні теми`
    : preferences.activeThemeSource === 'community' &&
      preferences.activeThemeName
    ? `${preferences.activeThemeName} · Спільнота`
    : `${
        BUILTIN_THEMES.find((b) => b.id === preferences.activeThemeId)?.name ??
        (preferences.backgroundPreset === 'custom'
          ? 'Власні кольори'
          : preferences.theme === 'dark'
          ? 'Класична темна'
          : preferences.theme === 'system'
          ? 'Системна'
          : 'Класична світла')
      } · Вбудовані`;

  const isOwner = currentUser?.role === 'owner';

  const headerTitle =
    section === 'appearance' && appearanceSubpage
      ? THEME_SUBPAGE_TITLES[appearanceSubpage]
      : section
      ? SECTION_TITLES[section]
      : 'Налаштування';

  const headerSubtitle =
    section === 'appearance' && appearanceSubpage
      ? 'Вигляд і стрічка · Теми оформлення'
      : section
      ? 'Налаштування BlepNet'
      : null;

  return (
    <div>
      {/* Верхня панель налаштувань */}
      <div className="sticky top-[52px] lg:top-0 z-20 blep-sticky-bar bg-white/90 dark:bg-slate-950/90 backdrop-blur-md border-b border-slate-200 dark:border-slate-800 px-4 py-3 flex items-center gap-3">
        <button
          type="button"
          onClick={() => {
            if (section === 'appearance' && appearanceSubpage) {
              setAppearanceSubpage(null);
              setThemeActionError(null);
            } else if (section) {
              navigateSection(null);
            } else {
              handleCancelDrafts();
              onBack();
            }
          }}
          aria-label={
            section === 'appearance' && appearanceSubpage
              ? 'Назад до розділу вигляду'
              : section
              ? 'Назад до розділів налаштувань'
              : 'Назад'
          }
          className="min-h-[40px] min-w-[40px] rounded-full hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center justify-center text-slate-700 dark:text-slate-200 cursor-pointer"
        >
          <ArrowLeft className="w-5 h-5" />
        </button>
        <div className="min-w-0">
          <h1 className="text-lg font-bold text-slate-900 dark:text-slate-100 truncate">
            {headerTitle}
          </h1>
          {headerSubtitle && (
            <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
              {headerSubtitle}
            </p>
          )}
        </div>
      </div>

      <div
        key={`${section ?? 'root'}:${appearanceSubpage ?? 'main'}`}
        className="animate-tab-enter"
      >
        {/* ГОЛОВНЕ МЕНЮ ЗМІСТІВ НАЛАШТУВАНЬ */}
        {section === null && (
          <div className="p-4 space-y-4">
          {currentUser && (
            <div className="rounded-2xl border border-slate-200 dark:border-slate-800 p-4 flex items-center justify-between gap-3">
              <button
                type="button"
                onClick={() => navigateSection('account')}
                className="flex items-center gap-3 min-w-0 text-left flex-1 cursor-pointer"
              >
                <Avatar profile={currentUser} size="lg" />
                <span className="min-w-0 block">
                  <span className="block text-sm font-bold text-slate-900 dark:text-slate-100 truncate">
                    <EmojiText text={currentUser.display_name} />
                  </span>
                  <span className="block text-xs text-slate-500 truncate">
                    @{currentUser.username}
                  </span>
                </span>
              </button>
              <button
                type="button"
                onClick={() => onOpenProfile(currentUser.username)}
                className="px-3 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 text-xs font-semibold text-slate-700 dark:text-slate-200 shrink-0 cursor-pointer"
              >
                Профіль
              </button>
            </div>
          )}

          <div className="rounded-2xl border border-slate-200 dark:border-slate-800 divide-y divide-slate-200 dark:divide-slate-800 overflow-hidden">
            <button
              type="button"
              onClick={() => navigateSection('account')}
              className="w-full p-4 flex items-center gap-3.5 text-left hover:bg-slate-50 dark:hover:bg-slate-900/50 transition-colors cursor-pointer"
            >
              <span className="w-10 h-10 rounded-xl bg-sky-50 dark:bg-sky-950/50 text-sky-600 dark:text-sky-400 flex items-center justify-center shrink-0">
                <UserCog className="w-5 h-5" />
              </span>
              <span className="flex-1 min-w-0">
                <span className="block text-sm font-semibold text-slate-900 dark:text-slate-100">
                  Акаунт
                </span>
                <span className="block text-xs text-slate-500 dark:text-slate-400 truncate mt-0.5">
                  {currentUser
                    ? 'Профіль, дата народження, email та пароль'
                    : 'Увійдіть, щоб керувати даними акаунту'}
                </span>
              </span>
              <ChevronRight className="w-4 h-4 text-slate-400 shrink-0" />
            </button>

            <button
              type="button"
              onClick={() => navigateSection('privacy')}
              className="w-full p-4 flex items-center gap-3.5 text-left hover:bg-slate-50 dark:hover:bg-slate-900/50 transition-colors cursor-pointer"
            >
              <span className="w-10 h-10 rounded-xl bg-emerald-50 dark:bg-emerald-950/50 text-emerald-600 dark:text-emerald-400 flex items-center justify-center shrink-0">
                <Lock className="w-5 h-5" />
              </span>
              <span className="flex-1 min-w-0">
                <span className="block text-sm font-semibold text-slate-900 dark:text-slate-100">
                  Конфіденційність і безпека
                </span>
                <span className="block text-xs text-slate-500 dark:text-slate-400 truncate mt-0.5">
                  Приватність ЛС, чутливий контент, звуки та статус
                </span>
              </span>
              <ChevronRight className="w-4 h-4 text-slate-400 shrink-0" />
            </button>

            <button
              type="button"
              onClick={() => navigateSection('appearance')}
              className="w-full p-4 flex items-center gap-3.5 text-left hover:bg-slate-50 dark:hover:bg-slate-900/50 transition-colors cursor-pointer"
            >
              <span className="w-10 h-10 rounded-xl bg-violet-50 dark:bg-violet-950/50 text-violet-600 dark:text-violet-400 flex items-center justify-center shrink-0">
                <Palette className="w-5 h-5" />
              </span>
              <span className="flex-1 min-w-0">
                <span className="block text-sm font-semibold text-slate-900 dark:text-slate-100">
                  Вигляд і стрічка
                </span>
                <span className="block text-xs text-slate-500 dark:text-slate-400 truncate mt-0.5">
                  Тема, шрифти, кольори, анімації, банер профілю
                </span>
              </span>
              <ChevronRight className="w-4 h-4 text-slate-400 shrink-0" />
            </button>

            <button
              type="button"
              onClick={() => navigateSection('rules')}
              className="w-full p-4 flex items-center gap-3.5 text-left hover:bg-slate-50 dark:hover:bg-slate-900/50 transition-colors cursor-pointer"
            >
              <span className="w-10 h-10 rounded-xl bg-amber-50 dark:bg-amber-950/50 text-amber-600 dark:text-amber-400 flex items-center justify-center shrink-0">
                <ShieldCheck className="w-5 h-5" />
              </span>
              <span className="flex-1 min-w-0">
                <span className="block text-sm font-semibold text-slate-900 dark:text-slate-100">
                  Правила спільноти
                </span>
                <span className="block text-xs text-slate-500 dark:text-slate-400 truncate mt-0.5">
                  {COMMUNITY_RULES.length} правил BlepNet, заборона NSFW / 18+
                </span>
              </span>
              <ChevronRight className="w-4 h-4 text-slate-400 shrink-0" />
            </button>
          </div>

          {/* Вихід з акаунту або Вхід */}
          {currentUser ? (
            <div className="rounded-2xl border border-slate-200 dark:border-slate-800 overflow-hidden">
              <button
                type="button"
                onClick={() => setConfirmSignOut(true)}
                className="w-full p-4 flex items-center justify-center gap-2 text-sm font-semibold text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/30 transition-colors cursor-pointer"
              >
                <LogOut className="w-4 h-4" />
                <span>Вийти з акаунту</span>
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={onRequireAuth}
              className="w-full py-3 px-4 rounded-2xl bg-sky-500 hover:bg-sky-600 text-white text-sm font-semibold flex items-center justify-center gap-2 transition-colors cursor-pointer"
            >
              <LogIn className="w-4 h-4" />
              <span>Увійти або зареєструватися</span>
            </button>
          )}
        </div>
      )}

      {/* ПІДРОЗДІЛ 1: АКАУНТ */}
      {section === 'account' && (
        <div className="p-4 space-y-5">
          {!currentUser ? (
            <div className="rounded-2xl border border-slate-200 dark:border-slate-800 p-6 text-center space-y-3">
              <p className="text-sm font-semibold text-slate-800 dark:text-slate-200">
                Ви ще не ввійшли в акаунт
              </p>
              <p className="text-xs text-slate-500">
                Увійдіть або зареєструйтеся, щоб редагувати профіль та керувати
                акаунтом.
              </p>
              <button
                type="button"
                onClick={onRequireAuth}
                className="px-4 py-2 rounded-xl bg-sky-500 hover:bg-sky-600 text-white text-sm font-semibold cursor-pointer"
              >
                Увійти
              </button>
            </div>
          ) : (
            <>
              {/* Дані облікового запису */}
              <div className="rounded-2xl border border-slate-200 dark:border-slate-800 p-4 space-y-2.5">
                <h2 className="text-xs font-bold uppercase tracking-wider text-slate-400">
                  Дані входу
                </h2>
                <div className="flex items-center justify-between text-sm">
                  <span className="text-slate-500">Нікнейм</span>
                  <span className="font-semibold text-slate-900 dark:text-slate-100">
                    @{currentUser.username}
                  </span>
                </div>
                {authEmail && (
                  <div className="flex items-center justify-between text-sm gap-3">
                    <span className="text-slate-500 shrink-0">Email</span>
                    <span className="font-medium text-slate-900 dark:text-slate-100 truncate">
                      {authEmail}
                    </span>
                  </div>
                )}
              </div>

              {/* Редагування профілю + дата народження */}
              <form
                onSubmit={handleSaveAccountProfile}
                className="rounded-2xl border border-slate-200 dark:border-slate-800 p-4 space-y-4"
              >
                <div className="flex items-center justify-between gap-2">
                  <h2 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                    Дані профілю та день народження
                  </h2>
                  <button
                    type="button"
                    onClick={() => onOpenProfile(currentUser.username)}
                    className="text-xs font-semibold text-sky-600 dark:text-sky-400 hover:underline cursor-pointer"
                  >
                    Відкрити профіль →
                  </button>
                </div>

                <div className="flex items-center gap-4">
                  <Avatar
                    profile={{
                      display_name: displayName || currentUser.display_name,
                      username: currentUser.username,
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
                      disabled={isBanned}
                      onChange={(e) => {
                        const file = e.target.files?.[0];
                        if (!file) return;
                        if (blobUrlRef.current) {
                          URL.revokeObjectURL(blobUrlRef.current);
                        }
                        const url = URL.createObjectURL(file);
                        blobUrlRef.current = url;
                        setAvatarFile(file);
                        setAvatarPreview(url);
                      }}
                      className="hidden"
                    />
                  </label>
                </div>

                <div>
                  <div className="flex items-center justify-between mb-1">
                    <label className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                      Відображуване ім’я
                    </label>
                    <span className="text-xs font-mono tabular-nums text-slate-400">
                      {displayName.length}/20
                    </span>
                  </div>
                  <input
                    type="text"
                    required
                    maxLength={20}
                    disabled={isBanned}
                    value={displayName}
                    onChange={(e) => setDisplayName(e.target.value.slice(0, 20))}
                    className="w-full px-3 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:border-sky-500 disabled:opacity-50"
                  />
                </div>

                <div>
                  <div className="flex items-center justify-between mb-1">
                    <label className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                      Про себе
                    </label>
                    <span className="text-xs font-mono tabular-nums text-slate-400">
                      {bio.length}/200
                    </span>
                  </div>
                  <textarea
                    rows={3}
                    maxLength={200}
                    disabled={isBanned}
                    value={bio}
                    onChange={(e) => setBio(e.target.value)}
                    placeholder="Розкажіть про себе або вашу фурсону..."
                    className="w-full px-3 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:border-sky-500 resize-none disabled:opacity-50"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    День народження
                  </label>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400 mb-2">
                    Можна вказати лише день і місяць, залишивши рік порожнім.
                  </p>
                  <BirthdayPicker
                    value={birthday}
                    disabled={isBanned}
                    onChange={setBirthday}
                  />
                </div>

                {profileMsg && (
                  <p
                    className={`text-xs font-medium ${
                      profileMsg.type === 'ok'
                        ? 'text-emerald-600 dark:text-emerald-400'
                        : 'text-rose-600 dark:text-rose-400'
                    }`}
                  >
                    {profileMsg.text}
                  </p>
                )}

                <button
                  type="submit"
                  disabled={profileSaving || isBanned}
                  className="px-5 py-2 rounded-xl bg-sky-500 hover:bg-sky-600 text-white text-sm font-semibold transition-colors disabled:opacity-50 cursor-pointer"
                >
                  {profileSaving ? 'Збереження...' : 'Зберегти'}
                </button>
              </form>

              {/* Зміна пароля */}
              <form
                onSubmit={handleRequestPasswordChange}
                className="rounded-2xl border border-slate-200 dark:border-slate-800 p-4 space-y-3"
              >
                <div className="flex items-center gap-2">
                  <KeyRound className="w-4 h-4 text-sky-500" />
                  <h2 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                    Зміна пароля
                  </h2>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <input
                    type="password"
                    minLength={6}
                    value={newPassword}
                    onChange={(e) => setNewPassword(e.target.value)}
                    placeholder="Новий пароль (мін. 6)"
                    className="px-3 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:border-sky-500"
                  />
                  <input
                    type="password"
                    minLength={6}
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    placeholder="Повторіть новий пароль"
                    className="px-3 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:border-sky-500"
                  />
                </div>

                {passwordMsg && (
                  <p
                    className={`text-xs font-medium ${
                      passwordMsg.type === 'ok'
                        ? 'text-emerald-600 dark:text-emerald-400'
                        : 'text-rose-600 dark:text-rose-400'
                    }`}
                  >
                    {passwordMsg.text}
                  </p>
                )}

                <button
                  type="submit"
                  disabled={passwordSaving || !newPassword}
                  className="px-4 py-2 rounded-xl border border-slate-300 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 text-xs font-semibold text-slate-800 dark:text-slate-200 transition-colors disabled:opacity-50 cursor-pointer"
                >
                  {passwordSaving ? 'Оновлення...' : 'Оновити пароль'}
                </button>
              </form>

              {/* Миттєве видалення акаунта */}
              <div className="rounded-2xl border border-rose-200 dark:border-rose-900/60 bg-rose-50/40 dark:bg-rose-950/15 p-4 space-y-3">
                <div className="flex items-center gap-2">
                  <Trash2 className="w-4 h-4 text-rose-600 dark:text-rose-400" />
                  <h2 className="text-sm font-bold text-rose-700 dark:text-rose-300">
                    Видалення акаунта
                  </h2>
                </div>

                {currentUser.role === 'owner' ? (
                  <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                    Акаунт власника платформи захищено від видалення, щоб
                    уникнути випадкової втрати адміністрування.
                  </p>
                ) : (
                  <>
                    <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                      Щоб уникнути випадкового натискання, знадобиться пройти 3
                      послідовні підтвердження. Після 3-го підтвердження акаунт,
                      профіль та пов’язані медіафайли буде одразу видалено
                      назавжди.
                    </p>
                    <button
                      type="button"
                      onClick={() => setShowDeletionModal(true)}
                      className="px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-semibold transition-colors cursor-pointer"
                    >
                      Видалити акаунт
                    </button>
                  </>
                )}
              </div>
            </>
          )}
        </div>
      )}

      {/* ПІДРОЗДІЛ 2: КОНФІДЕНЦІЙНІСТЬ І БЕЗПЕКА */}
      {section === 'privacy' && (
        <div className="p-4 space-y-4">
          <div className="rounded-2xl border border-slate-200 dark:border-slate-800 divide-y divide-slate-200 dark:divide-slate-800 overflow-hidden">
            <SwitchRow
              title="Розмивати чутливий контент і спойлери"
              description="Приховує фото з позначкою спойлера або чутливих матеріалів до натискання."
              checked={draftPrefs.hideSensitiveMedia}
              onChange={(val) =>
                setDraftPrefs((prev) => ({ ...prev, hideSensitiveMedia: val }))
              }
            />

            <SwitchRow
              title="Звук сповіщень"
              description="Програвати м’який звуковий сигнал при отриманні нових сповіщень або повідомлень."
              checked={draftPrefs.notificationSound}
              onChange={(val) => {
                setDraftPrefs((prev) => ({ ...prev, notificationSound: val }));
                if (val) playNotificationSound();
              }}
            />

            {currentUser?.role === 'owner' && (
              <SwitchRow
                title="Показувати значок власника (корону)"
                description="Якщо вимкнено, корона приховується біля вашого імені, але права модерації зберігаються."
                checked={draftShowOwnerBadge}
                disabled={sectionSaving}
                onChange={(val) => setDraftShowOwnerBadge(val)}
              />
            )}
          </div>

          <div className="flex justify-end">
            <button
              type="button"
              onClick={playNotificationSound}
              className="px-3.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 text-xs font-semibold text-slate-700 dark:text-slate-200 flex items-center gap-1.5 cursor-pointer"
            >
              <Volume2 className="w-4 h-4 text-sky-500" />
              <span>Перевірити звук сповіщення</span>
            </button>
          </div>

          {/* Налаштування приватності особистих повідомлень (ЛС) */}
          {currentUser && (
            <div className="rounded-2xl border border-slate-200 dark:border-slate-800 p-4 space-y-4">
              <div className="space-y-1">
                <div className="flex items-center gap-2">
                  {draftPrefs.dmPrivacyMode === 'none' ? (
                    <MessageSquareOff className="w-4 h-4 text-amber-500 shrink-0" />
                  ) : (
                    <MessageSquare className="w-4 h-4 text-sky-500 shrink-0" />
                  )}
                  <h2 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                    Особисті повідомлення (ЛС)
                  </h2>
                </div>
                <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
                  {draftPrefs.dmPrivacyMode === 'none'
                    ? 'Заборонено всім: писати не можуть вам і ви не можете писати іншим, окрім учасників із білого списку.'
                    : 'Дозволено всім: писати можуть усі учасники, окрім тих, кого додано до чорного списку.'}
                </p>
              </div>

              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setDmExceptionQuery('');
                    setDmExceptionResults([]);
                    setDraftPrefs((prev) => ({
                      ...prev,
                      dmPrivacyMode: 'all',
                    }));
                  }}
                  className={`py-2.5 px-3 rounded-xl border text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors cursor-pointer ${
                    draftPrefs.dmPrivacyMode === 'all'
                      ? 'border-sky-500 bg-sky-50 dark:bg-sky-950/40 text-sky-600 dark:text-sky-400'
                      : 'border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-900'
                  }`}
                >
                  <MessageSquare className="w-3.5 h-3.5 shrink-0" />
                  <span>Дозволити всім</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setDmExceptionQuery('');
                    setDmExceptionResults([]);
                    setDraftPrefs((prev) => ({
                      ...prev,
                      dmPrivacyMode: 'none',
                    }));
                  }}
                  className={`py-2.5 px-3 rounded-xl border text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors cursor-pointer ${
                    draftPrefs.dmPrivacyMode === 'none'
                      ? 'border-amber-500 bg-amber-50 dark:bg-amber-950/40 text-amber-700 dark:text-amber-300'
                      : 'border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-900'
                  }`}
                >
                  <MessageSquareOff className="w-3.5 h-3.5 shrink-0" />
                  <span>Заборонити всім</span>
                </button>
              </div>

              {/* Система винятків під обраний режим */}
              <div className="pt-2 border-t border-slate-100 dark:border-slate-800 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5">
                    {draftPrefs.dmPrivacyMode === 'none' ? (
                      <UserCheck className="w-4 h-4 text-emerald-500 shrink-0" />
                    ) : (
                      <UserX className="w-4 h-4 text-rose-500 shrink-0" />
                    )}
                    <span className="text-xs font-bold text-slate-800 dark:text-slate-200">
                      {draftPrefs.dmPrivacyMode === 'none'
                        ? 'Білий список (кому дозволено писати)'
                        : 'Чорний список (кому заборонено писати)'}
                    </span>
                  </div>
                  <span className="text-[11px] font-mono tabular-nums text-slate-400">
                    {activeDmExceptionIds.length}/200
                  </span>
                </div>

                <div className="relative">
                  <div className="flex items-center gap-2 px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 focus-within:border-sky-500">
                    <Search className="w-4 h-4 text-slate-400 shrink-0" />
                    <input
                      type="text"
                      value={dmExceptionQuery}
                      onChange={(e) => setDmExceptionQuery(e.target.value)}
                      placeholder="Додати користувача за @нікнеймом або ім’ям..."
                      className="w-full bg-transparent text-xs sm:text-sm text-slate-900 dark:text-slate-100 focus:outline-none"
                    />
                    {dmExceptionQuery && (
                      <button
                        type="button"
                        onClick={() => {
                          setDmExceptionQuery('');
                          setDmExceptionResults([]);
                        }}
                        aria-label="Очистити пошук"
                        className="text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 cursor-pointer"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>

                  {dmExceptionQuery.trim().length > 0 && (
                    <div className="mt-1.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 divide-y divide-slate-100 dark:divide-slate-800 max-h-48 overflow-y-auto shadow-sm">
                      {dmExceptionSearching ? (
                        <p className="p-3 text-xs text-slate-500 text-center">
                          Пошук учасників...
                        </p>
                      ) : dmExceptionResults.length === 0 ? (
                        <p className="p-3 text-xs text-slate-500 text-center">
                          Учасників не знайдено
                        </p>
                      ) : (
                        dmExceptionResults.map((u) => {
                          const alreadyAdded = activeDmExceptionIds.includes(
                            u.id
                          );
                          return (
                            <button
                              key={u.id}
                              type="button"
                              disabled={alreadyAdded}
                              onClick={() => handleAddDmException(u)}
                              className="w-full p-2.5 flex items-center justify-between gap-2 text-left hover:bg-slate-50 dark:hover:bg-slate-800/70 disabled:opacity-55 cursor-pointer disabled:cursor-default"
                            >
                              <span className="flex items-center gap-2 min-w-0">
                                <Avatar profile={u} size="sm" />
                                <UserIdentity profile={u} compact />
                              </span>
                              <span
                                className={`text-[11px] font-semibold shrink-0 px-2 py-1 rounded-lg ${
                                  alreadyAdded
                                    ? 'text-slate-400 bg-slate-100 dark:bg-slate-800'
                                    : draftPrefs.dmPrivacyMode === 'none'
                                    ? 'text-emerald-600 dark:text-emerald-400 bg-emerald-50 dark:bg-emerald-950/40'
                                    : 'text-rose-600 dark:text-rose-400 bg-rose-50 dark:bg-rose-950/40'
                                }`}
                              >
                                {alreadyAdded ? 'У списку' : 'Додати'}
                              </span>
                            </button>
                          );
                        })
                      )}
                    </div>
                  )}
                </div>

                {activeDmExceptionIds.length === 0 ? (
                  <p className="text-xs text-slate-400 dark:text-slate-500 py-1">
                    {draftPrefs.dmPrivacyMode === 'none'
                      ? 'Білий список порожній — зараз ніхто не може писати в ЛС.'
                      : 'Чорний список порожній — винятків немає.'}
                  </p>
                ) : (
                  <div className="space-y-1.5 max-h-56 overflow-y-auto pr-0.5">
                    {activeDmExceptionIds.map((uid) => {
                      const prof = exceptionProfiles[uid];
                      return (
                        <div
                          key={uid}
                          className="flex items-center justify-between gap-2 px-2.5 py-2 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/50"
                        >
                          {prof ? (
                            <button
                              type="button"
                              onClick={() => onOpenProfile(prof.username)}
                              className="flex items-center gap-2 min-w-0 text-left flex-1 cursor-pointer"
                            >
                              <Avatar profile={prof} size="sm" />
                              <UserIdentity profile={prof} compact />
                            </button>
                          ) : (
                            <span className="text-xs text-slate-500 truncate">
                              Користувач {uid.slice(0, 8)}…
                            </span>
                          )}
                          <button
                            type="button"
                            onClick={() => handleRemoveDmException(uid)}
                            aria-label="Видалити зі списку"
                            title="Видалити зі списку"
                            className="min-h-[28px] min-w-[28px] rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40 flex items-center justify-center shrink-0 cursor-pointer"
                          >
                            <X className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>
          )}

          <div className="rounded-2xl border border-slate-200 dark:border-slate-800 p-4 flex items-start gap-3">
            <Bookmark className="w-5 h-5 text-sky-500 shrink-0 mt-0.5" />
            <div>
              <p className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                Приватне «Обране»
              </p>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 leading-relaxed">
                Усі збережені вами пости знаходяться у вкладці «Обране» на
                вашій сторінці профілю та видимі лише вам.
              </p>
            </div>
          </div>

          {currentUser && (
            <div className="rounded-2xl border border-slate-200 dark:border-slate-800 p-4 flex items-start gap-3">
              {isBanned || isMuted ? (
                <ShieldAlert className="w-5 h-5 text-amber-500 shrink-0 mt-0.5" />
              ) : (
                <EyeOff className="w-5 h-5 text-emerald-500 shrink-0 mt-0.5" />
              )}
              <div>
                <p className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                  Статус безпеки акаунту
                </p>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 leading-relaxed">
                  {isBanned
                    ? 'Ваш акаунт обмежено режимом «тільки читання».'
                    : isMuted
                    ? `Акаунт тимчасово у муті${
                        currentUser.muted_until
                          ? ` до ${formatExactDateUk(currentUser.muted_until)}`
                          : ''
                      }.`
                    : 'Обмежень немає — ваш акаунт має повний доступ до публікацій, історій і повідомлень.'}
                </p>
              </div>
            </div>
          )}

          {/* Панель збереження конфіденційності */}
          <div className="rounded-2xl border border-slate-200 dark:border-slate-800 p-4 flex flex-wrap items-center justify-between gap-3">
            <div className="min-w-0 text-xs">
              {sectionSavedMsg?.section === 'privacy' ? (
                <span
                  className={`font-semibold flex items-center gap-1.5 ${
                    sectionSavedMsg.type === 'ok'
                      ? 'text-emerald-600 dark:text-emerald-400'
                      : 'text-rose-600 dark:text-rose-400'
                  }`}
                >
                  {sectionSavedMsg.type === 'ok' && (
                    <Check className="w-4 h-4 shrink-0" />
                  )}
                  {sectionSavedMsg.text}
                </span>
              ) : privacyDirty ? (
                <span className="font-medium text-amber-600 dark:text-amber-400">
                  Є незбережені зміни
                </span>
              ) : (
                <span className="text-slate-500 dark:text-slate-400">
                  Усі налаштування збережено
                </span>
              )}
            </div>

            <div className="flex items-center gap-2">
              {privacyDirty && (
                <button
                  type="button"
                  disabled={sectionSaving}
                  onClick={handleCancelDrafts}
                  className="px-3.5 py-2 rounded-xl border border-slate-300 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                >
                  Скасувати
                </button>
              )}
              <button
                type="button"
                disabled={!privacyDirty || sectionSaving}
                onClick={handleSavePrivacy}
                className="px-5 py-2 rounded-xl bg-sky-500 hover:bg-sky-600 text-white text-xs font-semibold transition-colors disabled:opacity-45 disabled:cursor-not-allowed cursor-pointer"
              >
                {sectionSaving ? 'Збереження...' : 'Зберегти'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ПІДРОЗДІЛ 3: ВИГЛЯД І СТРІЧКА */}
      {section === 'appearance' && appearanceSubpage === null && (
        <div className="p-4 space-y-5">
          {/* Категорії тем оформлення (без громіздких міні-прев'ю) */}
          <div className="rounded-2xl border border-slate-200 dark:border-slate-800 overflow-hidden">
            <div className="px-4 py-3.5 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2.5">
              <div className="min-w-0">
                <h2 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                  Теми оформлення
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400 truncate mt-0.5">
                  Активна: {activeThemeSummary}
                </p>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => setGuideOpen(true)}
                  title="Інструкція зі створення CSS-тем"
                  className="min-h-[38px] px-3 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 text-xs font-semibold text-slate-700 dark:text-slate-200 flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <BookOpen className="w-3.5 h-3.5 text-slate-500 dark:text-slate-400 shrink-0" />
                  <span>Інструкція</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setImportError(null);
                    setImportModalTarget('local');
                  }}
                  className="min-h-[38px] px-3 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 text-xs font-semibold text-slate-700 dark:text-slate-200 flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <Upload className="w-3.5 h-3.5 text-sky-500 shrink-0" />
                  <span>Імпортувати .css</span>
                </button>
              </div>
            </div>

            <div className="divide-y divide-slate-200 dark:divide-slate-800">
              <button
                type="button"
                onClick={() => {
                  setThemeActionError(null);
                  setAppearanceSubpage('builtin');
                }}
                className="w-full p-4 flex items-center gap-3.5 text-left hover:bg-slate-50 dark:hover:bg-slate-900/50 transition-colors cursor-pointer"
              >
                <span className="w-10 h-10 rounded-xl bg-sky-50 dark:bg-sky-950/50 text-sky-600 dark:text-sky-400 flex items-center justify-center shrink-0">
                  <Sparkles className="w-5 h-5" />
                </span>
                <span className="flex-1 min-w-0">
                  <span className="block text-sm font-semibold text-slate-900 dark:text-slate-100">
                    Вбудовані
                  </span>
                  <span className="block text-xs text-slate-500 dark:text-slate-400 truncate mt-0.5">
                    Світла, темна, системна та {BUILTIN_THEMES.length - 3} палітр BlepNet
                  </span>
                </span>
                <ChevronRight className="w-4 h-4 text-slate-400 shrink-0" />
              </button>

              <button
                type="button"
                onClick={() => {
                  setThemeActionError(null);
                  setAppearanceSubpage('community');
                }}
                className="w-full p-4 flex items-center gap-3.5 text-left hover:bg-slate-50 dark:hover:bg-slate-900/50 transition-colors cursor-pointer"
              >
                <span className="w-10 h-10 rounded-xl bg-violet-50 dark:bg-violet-950/50 text-violet-600 dark:text-violet-400 flex items-center justify-center shrink-0">
                  <Globe className="w-5 h-5" />
                </span>
                <span className="flex-1 min-w-0">
                  <span className="block text-sm font-semibold text-slate-900 dark:text-slate-100">
                    Спільнота
                  </span>
                  <span className="block text-xs text-slate-500 dark:text-slate-400 truncate mt-0.5">
                    CSS-теми з каталогу спільноти BlepNet
                  </span>
                </span>
                <ChevronRight className="w-4 h-4 text-slate-400 shrink-0" />
              </button>

              {localThemes.length > 0 && (
                <button
                  type="button"
                  onClick={() => {
                    setThemeActionError(null);
                    setAppearanceSubpage('local');
                  }}
                  className="w-full p-4 flex items-center gap-3.5 text-left hover:bg-slate-50 dark:hover:bg-slate-900/50 transition-colors cursor-pointer"
                >
                  <span className="w-10 h-10 rounded-xl bg-emerald-50 dark:bg-emerald-950/50 text-emerald-600 dark:text-emerald-400 flex items-center justify-center shrink-0">
                    <FolderOpen className="w-5 h-5" />
                  </span>
                  <span className="flex-1 min-w-0">
                    <span className="block text-sm font-semibold text-slate-900 dark:text-slate-100">
                      Мої локальні теми
                    </span>
                    <span className="block text-xs text-slate-500 dark:text-slate-400 truncate mt-0.5">
                      Збережено на пристрої · {localThemes.length}
                    </span>
                  </span>
                  <ChevronRight className="w-4 h-4 text-slate-400 shrink-0" />
                </button>
              )}
            </div>
          </div>

          {/* Шрифт інтерфейсу */}
          <div className="rounded-2xl border border-slate-200 dark:border-slate-800 p-4 space-y-3">
            <div className="flex items-center gap-2">
              <Type className="w-4 h-4 text-sky-500" />
              <h2 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                Шрифт інтерфейсу
              </h2>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              {FONT_OPTIONS.map((font) => {
                const active = draftPrefs.fontFamily === font.id;
                return (
                  <button
                    key={font.id}
                    type="button"
                    onClick={() =>
                      setDraftPrefs((prev) => ({
                        ...prev,
                        fontFamily: font.id,
                      }))
                    }
                    className={`p-3 rounded-xl border text-left transition-colors cursor-pointer ${
                      active
                        ? 'border-sky-500 bg-sky-50/80 dark:bg-sky-950/40'
                        : 'border-slate-200 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-900/50'
                    }`}
                  >
                    <span className="block text-sm font-bold text-slate-900 dark:text-slate-100">
                      {font.label}
                    </span>
                    <span className="block text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                      {font.description}
                    </span>
                  </button>
                );
              })}
            </div>

            <div className="pt-3 border-t border-slate-100 dark:border-slate-800 space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2.5">
                <div className="min-w-0">
                  <p className="text-xs font-bold text-slate-800 dark:text-slate-200">
                    Локальний файл шрифту
                  </p>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                    Формати .woff2, .woff, .ttf або .otf (до 2 МБ) · зберігається на пристрої
                  </p>
                </div>

                <input
                  ref={fontInputRef}
                  type="file"
                  accept=".woff2,.woff,.ttf,.otf,font/woff2,font/woff,font/ttf,font/otf"
                  disabled={fontUploadBusy}
                  onChange={handleLocalFontFileChange}
                  className="hidden"
                />

                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    disabled={fontUploadBusy}
                    onClick={() => fontInputRef.current?.click()}
                    className="min-h-[38px] px-3 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 text-xs font-semibold text-slate-700 dark:text-slate-200 flex items-center gap-1.5 whitespace-nowrap disabled:opacity-50 cursor-pointer"
                  >
                    <Upload className="w-3.5 h-3.5 text-sky-500 shrink-0" />
                    <span>
                      {fontUploadBusy
                        ? 'Завантаження...'
                        : localFontState
                        ? 'Замінити файл'
                        : 'Завантажити шрифт'}
                    </span>
                  </button>

                  {localFontState && (
                    <button
                      type="button"
                      disabled={fontUploadBusy}
                      onClick={handleClearLocalFont}
                      aria-label="Видалити локальний шрифт"
                      title="Видалити локальний шрифт"
                      className="min-h-[38px] min-w-[38px] rounded-xl border border-slate-200 dark:border-slate-700 text-slate-400 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40 flex items-center justify-center shrink-0 cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              </div>

              {localFontState ? (
                <p className="text-xs text-emerald-600 dark:text-emerald-400 font-medium truncate">
                  Завантажено: {localFontState.fileName} (
                  {Math.max(1, Math.round(localFontState.sizeBytes / 1024))} КБ)
                </p>
              ) : draftPrefs.fontFamily === 'custom' ? (
                <p className="text-xs text-amber-600 dark:text-amber-400 leading-relaxed">
                  На цьому пристрої локальний файл шрифту ще не завантажено — тимчасово використовується резервний шрифт.
                </p>
              ) : null}

              {fontUploadError && (
                <p className="text-xs font-medium text-rose-600 dark:text-rose-400">
                  {fontUploadError}
                </p>
              )}
            </div>
          </div>

          {/* Банер профілю */}
          {currentUser && !isBanned && (
            <div className="rounded-2xl border border-slate-200 dark:border-slate-800 p-4 space-y-3">
              <h2 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                Банер профілю
              </h2>
              <BannerPicker
                value={draftBannerId}
                disabled={sectionSaving}
                onChange={setDraftBannerId}
              />
            </div>
          )}

          {/* Налаштування стрічки та анімацій */}
          <div className="rounded-2xl border border-slate-200 dark:border-slate-800 divide-y divide-slate-200 dark:divide-slate-800 overflow-hidden">
            <SwitchRow
              title="Плавні анімації інтерфейсу"
              description="Анімації відкриття вікон, меню та переходів між сторінками."
              checked={draftPrefs.animationsEnabled}
              onChange={(val) =>
                setDraftPrefs((prev) => ({ ...prev, animationsEnabled: val }))
              }
            />

            <SwitchRow
              title="Показувати історії у стрічці"
              description="Відображає рядок активних 24-годинних історій над постами."
              checked={draftPrefs.showStoriesInFeed}
              onChange={(val) =>
                setDraftPrefs((prev) => ({ ...prev, showStoriesInFeed: val }))
              }
            />

            <SwitchRow
              title="Компактна стрічка"
              description="Зменшує відступи між постами, щоб на екрані вміщувалось більше публікацій."
              checked={draftPrefs.compactFeed}
              onChange={(val) =>
                setDraftPrefs((prev) => ({ ...prev, compactFeed: val }))
              }
            />

            <div className="p-4 space-y-2.5">
              <p className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                Стрічка за замовчуванням
              </p>
              <div className="grid grid-cols-2 gap-2">
                {(
                  [
                    { id: 'all', label: 'Усі пости' },
                    { id: 'following', label: 'Підписки' },
                  ] as const
                ).map((tab) => {
                  const active = draftPrefs.defaultFeedTab === tab.id;
                  return (
                    <button
                      key={tab.id}
                      type="button"
                      onClick={() =>
                        setDraftPrefs((prev) => ({
                          ...prev,
                          defaultFeedTab: tab.id,
                        }))
                      }
                      className={`py-2 px-3 rounded-xl border text-xs font-semibold transition-colors cursor-pointer ${
                        active
                          ? 'border-sky-500 bg-sky-50 dark:bg-sky-950/40 text-sky-600 dark:text-sky-400'
                          : 'border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-900'
                      }`}
                    >
                      {tab.label}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="p-4 space-y-2.5">
              <div>
                <p className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                  Швидка реакція в переписках
                </p>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  Спрацьовує при подвійному натисканні (дабл-тапі) на повідомлення.
                </p>
              </div>
              <div className="flex flex-wrap gap-2">
                {QUICK_REACTION_OPTIONS.map((emoji) => {
                  const active = draftPrefs.dmQuickReaction === emoji;
                  return (
                    <button
                      key={emoji}
                      type="button"
                      onClick={() => {
                        setDraftPrefs((prev) => ({
                          ...prev,
                          dmQuickReaction: emoji,
                        }));
                        setCustomReactionError(null);
                      }}
                      aria-label={`Швидка реакція ${emoji}`}
                      className={`min-h-[42px] min-w-[44px] px-3 rounded-xl border text-lg flex items-center justify-center transition-all cursor-pointer ${
                        active
                          ? 'border-sky-500 bg-sky-50 dark:bg-sky-950/50 ring-1 ring-sky-500 scale-105'
                          : 'border-slate-200 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-900'
                      }`}
                    >
                      <EmojiText text={emoji} />
                    </button>
                  );
                })}

                {!(QUICK_REACTION_OPTIONS as readonly string[]).includes(
                  draftPrefs.dmQuickReaction
                ) && (
                  <button
                    type="button"
                    aria-label={`Кастомна швидка реакція ${draftPrefs.dmQuickReaction}`}
                    title="Обраний кастомний емоджі"
                    onClick={() => setShowCustomReactionPicker((prev) => !prev)}
                    className="min-h-[42px] min-w-[44px] px-3 rounded-xl border border-sky-500 bg-sky-50 dark:bg-sky-950/50 ring-1 ring-sky-500 scale-105 text-lg flex items-center justify-center transition-all cursor-pointer"
                  >
                    <EmojiText text={draftPrefs.dmQuickReaction} />
                  </button>
                )}

                <button
                  type="button"
                  onClick={() => {
                    setShowCustomReactionPicker((prev) => !prev);
                    setCustomReactionError(null);
                  }}
                  aria-expanded={showCustomReactionPicker}
                  className={`min-h-[42px] px-3 rounded-xl border text-xs font-semibold flex items-center gap-1.5 transition-colors cursor-pointer ${
                    showCustomReactionPicker
                      ? 'border-sky-500 bg-sky-50 dark:bg-sky-950/40 text-sky-600 dark:text-sky-400'
                      : 'border-dashed border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-900'
                  }`}
                >
                  <Plus className="w-4 h-4 shrink-0" />
                  <span>Додати своє емоджі</span>
                </button>
              </div>

              {showCustomReactionPicker && (
                <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/80 dark:bg-slate-900/60 p-3 space-y-2.5 animate-dropdown-enter">
                  <div className="flex flex-wrap items-center gap-2">
                    <input
                      type="text"
                      maxLength={16}
                      value={customReactionInput}
                      onChange={(e) => {
                        setCustomReactionInput(e.target.value);
                        if (customReactionError) setCustomReactionError(null);
                      }}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                          e.preventDefault();
                          handleApplyCustomReaction();
                        }
                      }}
                      placeholder="Вставте емоджі з клавіатури (напр. 🦊)"
                      className="flex-1 min-w-[180px] px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:border-sky-500"
                    />
                    <button
                      type="button"
                      onClick={handleApplyCustomReaction}
                      className="min-h-[38px] px-3.5 py-2 rounded-xl bg-sky-500 hover:bg-sky-600 text-white text-xs font-semibold transition-colors cursor-pointer"
                    >
                      Застосувати
                    </button>
                  </div>

                  <div className="space-y-1.5">
                    <p className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                      Або оберіть із додаткових:
                    </p>
                    <div className="flex flex-wrap gap-1.5">
                      {EXTRA_REACTION_SUGGESTIONS.map((emoji) => {
                        const active = draftPrefs.dmQuickReaction === emoji;
                        return (
                          <button
                            key={emoji}
                            type="button"
                            onClick={() => {
                              setDraftPrefs((prev) => ({
                                ...prev,
                                dmQuickReaction: emoji,
                              }));
                              setCustomReactionError(null);
                              setCustomReactionInput('');
                              setShowCustomReactionPicker(false);
                            }}
                            aria-label={`Обрати ${emoji}`}
                            className={`min-h-[38px] min-w-[40px] px-2.5 rounded-lg border text-base flex items-center justify-center transition-colors cursor-pointer ${
                              active
                                ? 'border-sky-500 bg-sky-50 dark:bg-sky-950/50 ring-1 ring-sky-500'
                                : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950 hover:bg-slate-100 dark:hover:bg-slate-800'
                            }`}
                          >
                            <EmojiText text={emoji} />
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {customReactionError && (
                    <p className="text-xs font-medium text-rose-600 dark:text-rose-400">
                      {customReactionError}
                    </p>
                  )}
                </div>
              )}
            </div>
          </div>

          {/* Панель збереження вигляду */}
          <div className="sticky bottom-16 lg:bottom-4 z-10 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white/95 dark:bg-slate-900/95 backdrop-blur-md p-4 shadow-lg flex flex-wrap items-center justify-between gap-3">
            <div className="min-w-0 text-xs">
              {sectionSavedMsg?.section === 'appearance' ? (
                <span
                  className={`font-semibold flex items-center gap-1.5 ${
                    sectionSavedMsg.type === 'ok'
                      ? 'text-emerald-600 dark:text-emerald-400'
                      : 'text-rose-600 dark:text-rose-400'
                  }`}
                >
                  {sectionSavedMsg.type === 'ok' && (
                    <Check className="w-4 h-4 shrink-0" />
                  )}
                  {sectionSavedMsg.text}
                </span>
              ) : appearanceDirty ? (
                <span className="font-medium text-amber-600 dark:text-amber-400">
                  Попередній перегляд · натисніть «Зберегти»
                </span>
              ) : (
                <span className="text-slate-500 dark:text-slate-400">
                  Усі зміни вигляду збережено
                </span>
              )}
            </div>

            <div className="flex items-center gap-2">
              {appearanceDirty && (
                <button
                  type="button"
                  disabled={sectionSaving}
                  onClick={handleCancelDrafts}
                  className="px-3.5 py-2 rounded-xl border border-slate-300 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                >
                  Скасувати
                </button>
              )}
              <button
                type="button"
                disabled={!appearanceDirty || sectionSaving}
                onClick={handleSaveAppearance}
                className="px-5 py-2 rounded-xl bg-sky-500 hover:bg-sky-600 text-white text-xs font-semibold transition-colors disabled:opacity-45 disabled:cursor-not-allowed cursor-pointer"
              >
                {sectionSaving ? 'Збереження...' : 'Зберегти'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ВКЛАДЕНА ПІДВКЛАДКА ТЕМ: ВБУДОВАНІ */}
      {section === 'appearance' && appearanceSubpage === 'builtin' && (
        <div className="p-4 space-y-4">
          <div className="rounded-2xl border border-slate-200 dark:border-slate-800 divide-y divide-slate-200 dark:divide-slate-800 overflow-hidden">
            {BUILTIN_THEMES.map((item) => {
              const itemKey = `builtin:${item.id}`;
              const isCommitted = committedThemeKey === itemKey;
              const isTrial = trialThemeKey === itemKey;
              return (
                <div
                  key={item.id}
                  className="p-3.5 sm:p-4 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3"
                >
                  <div className="flex items-start sm:items-center gap-3 min-w-0 flex-1">
                    <ThemeMiniPreview
                      scopeId={item.id}
                      mode={item.theme}
                      palette={item.previewPalette}
                      darkPalette={item.darkPreviewPalette}
                    />
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center flex-wrap gap-x-1.5 gap-y-0.5 text-sm font-semibold text-slate-900 dark:text-slate-100">
                        <span className="truncate max-w-full">{item.name}</span>
                        <span className="text-slate-400" aria-hidden="true">
                          ·
                        </span>
                        <span className="text-xs font-medium text-slate-500 dark:text-slate-400 whitespace-nowrap shrink-0">
                          {item.modeLabel}
                        </span>
                      </div>
                      <p className="text-xs text-slate-500 dark:text-slate-400 line-clamp-2 sm:truncate mt-0.5">
                        {item.description}
                      </p>
                    </div>
                  </div>

                  <div className="flex items-center justify-end gap-2 pl-[76px] sm:pl-0 shrink-0">
                    {isTrial ? (
                      <span className="text-xs font-semibold text-amber-600 dark:text-amber-400 whitespace-nowrap shrink-0">
                        Приміряється
                      </span>
                    ) : isCommitted && !trialThemeKey ? (
                      <span className="text-xs font-semibold text-emerald-600 dark:text-emerald-400 flex items-center gap-1 whitespace-nowrap shrink-0">
                        <Check className="w-3.5 h-3.5 shrink-0" />
                        <span>Активна</span>
                      </span>
                    ) : (
                      <button
                        type="button"
                        onClick={() => handleApplyBuiltinTheme(item)}
                        className="min-h-[40px] px-3.5 py-2 rounded-xl bg-sky-500 hover:bg-sky-600 text-white text-xs font-semibold whitespace-nowrap shrink-0 transition-colors cursor-pointer"
                      >
                        Застосувати
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>

          {/* Ручний вибір власного кольору фону та тексту */}
          <div className="rounded-2xl border border-slate-200 dark:border-slate-800 p-4 space-y-3">
            <div className="flex items-center justify-between gap-3">
              <div className="min-w-0">
                <h2 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                  Власні кольори вручну
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  Підберіть свій колір фону та тексту й приміряйте його на інтерфейс.
                </p>
              </div>
              {(() => {
                const clean = manualBgHex.replace('#', '');
                const r = Number.parseInt(clean.slice(0, 2), 16) || 0;
                const g = Number.parseInt(clean.slice(2, 4), 16) || 0;
                const b = Number.parseInt(clean.slice(4, 6), 16) || 0;
                const darkManual = (0.299 * r + 0.587 * g + 0.114 * b) / 255 < 0.5;
                const baseManual = getDefaultPreviewPalette(
                  darkManual ? 'dark' : 'light'
                );
                return (
                  <ThemeMiniPreview
                    scopeId="builtin-manual-preview"
                    mode={darkManual ? 'dark' : 'light'}
                    palette={{
                      ...baseManual,
                      bg: manualBgHex,
                      surface: `color-mix(in srgb, ${manualBgHex} 92%, ${manualFgHex})`,
                      surfaceSubtle: `color-mix(in srgb, ${manualBgHex} 88%, ${manualFgHex})`,
                      fg: manualFgHex,
                      fgMuted: `color-mix(in srgb, ${manualFgHex} 65%, transparent)`,
                      border: `color-mix(in srgb, ${manualFgHex} 18%, transparent)`,
                    }}
                  />
                );
              })()}
            </div>
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-3">
                <label className="min-h-[40px] flex items-center gap-2 px-3 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-200 cursor-pointer">
                  <input
                    type="color"
                    value={manualBgHex}
                    onChange={(e) => setManualBgHex(e.target.value.toUpperCase())}
                    className="w-5 h-5 rounded border-0 bg-transparent p-0 cursor-pointer"
                  />
                  <span>Фон</span>
                </label>
                <label className="min-h-[40px] flex items-center gap-2 px-3 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-200 cursor-pointer">
                  <input
                    type="color"
                    value={manualFgHex}
                    onChange={(e) => setManualFgHex(e.target.value.toUpperCase())}
                    className="w-5 h-5 rounded border-0 bg-transparent p-0 cursor-pointer"
                  />
                  <span>Текст</span>
                </label>
              </div>
              <button
                type="button"
                onClick={handleApplyManualColors}
                className="min-h-[40px] px-3.5 py-2 rounded-xl border border-slate-300 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 text-xs font-semibold text-slate-800 dark:text-slate-100 whitespace-nowrap shrink-0 cursor-pointer"
              >
                Застосувати
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ВКЛАДЕНА ПІДВКЛАДКА ТЕМ: СПІЛЬНОТА */}
      {section === 'appearance' && appearanceSubpage === 'community' && (
        <div className="p-4 space-y-4">
          {isOwner && (
            <div className="flex items-center justify-between gap-3 rounded-2xl border border-slate-200 dark:border-slate-800 p-4">
              <div className="min-w-0">
                <p className="text-sm font-bold text-slate-900 dark:text-slate-100">
                  Публікація теми спільноти
                </p>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  Доступно лише вам як власнику проєкту
                </p>
              </div>
              <button
                type="button"
                onClick={() => {
                  setImportError(null);
                  setImportModalTarget('community');
                }}
                className="min-h-[40px] px-3.5 py-2 rounded-xl bg-sky-500 hover:bg-sky-600 text-white text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Plus className="w-4 h-4 shrink-0" />
                <span>Додати тему</span>
              </button>
            </div>
          )}

          {themeActionError && (
            <p className="text-xs font-medium text-rose-600 dark:text-rose-400 px-1">
              {themeActionError}
            </p>
          )}

          {communitySchemaMissing ? (
            <div className="rounded-2xl border border-amber-200 dark:border-amber-900/60 bg-amber-50/50 dark:bg-amber-950/20 p-4 text-xs text-amber-800 dark:text-amber-200 leading-relaxed">
              Таблиця <code>community_themes</code> або бакет <code>themes</code> ще не створені у Supabase. Виконайте оновлений <code>supabase/schema.sql</code> у Supabase SQL Editor.
            </div>
          ) : communityLoading ? (
            <div className="p-10 flex items-center justify-center">
              <Loader2 className="w-6 h-6 animate-spin text-sky-500" />
            </div>
          ) : communityError ? (
            <div className="rounded-2xl border border-slate-200 dark:border-slate-800 p-6 text-center space-y-3">
              <p className="text-xs text-rose-600 dark:text-rose-400">
                {communityError}
              </p>
              <button
                type="button"
                onClick={loadCommunityThemes}
                className="min-h-[38px] px-4 py-1.5 rounded-xl border border-slate-300 dark:border-slate-700 text-xs font-semibold cursor-pointer"
              >
                Спробувати ще раз
              </button>
            </div>
          ) : communityThemes.length === 0 ? (
            <div className="rounded-2xl border border-slate-200 dark:border-slate-800 p-8 text-center space-y-1.5">
              <p className="text-sm font-semibold text-slate-800 dark:text-slate-200">
                Тем спільноти поки немає
              </p>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Коли власник додасть перші CSS-теми, вони з’являться тут.
              </p>
            </div>
          ) : (
            <div className="rounded-2xl border border-slate-200 dark:border-slate-800 divide-y divide-slate-200 dark:divide-slate-800 overflow-hidden">
              {communityThemes.map((item) => {
                const itemKey = `community:${item.id}`;
                const isCommitted = committedThemeKey === itemKey;
                const isTrial = trialThemeKey === itemKey;
                const isApplying = applyingThemeKey === itemKey;

                return (
                  <div
                    key={item.id}
                    className="p-3.5 sm:p-4 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3"
                  >
                    <div className="flex items-start sm:items-center gap-3 min-w-0 flex-1">
                      <ThemeMiniPreview
                        scopeId={`community-${item.id}`}
                        mode={item.base_mode}
                        accentColor={item.accent_color}
                        customCss={communityCssMap[item.id] ?? null}
                      />
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center flex-wrap gap-x-1.5 gap-y-0.5 text-sm font-semibold text-slate-900 dark:text-slate-100">
                          <span className="truncate max-w-full">{item.name}</span>
                          <span className="text-slate-400" aria-hidden="true">
                            ·
                          </span>
                          <span className="text-xs font-medium text-slate-500 dark:text-slate-400 whitespace-nowrap shrink-0">
                            {getModeLabelUk(item.base_mode)}
                          </span>
                          <span className="text-slate-400" aria-hidden="true">
                            ·
                          </span>
                          <span className="text-xs font-normal text-slate-500 dark:text-slate-400 truncate">
                            {item.author_name}
                          </span>
                        </div>
                        {item.description && (
                          <p className="text-xs text-slate-500 dark:text-slate-400 line-clamp-2 sm:truncate mt-0.5">
                            {item.description}
                          </p>
                        )}
                      </div>
                    </div>

                    <div className="flex items-center justify-end gap-2 pl-[76px] sm:pl-0 shrink-0">
                      {isTrial ? (
                        <span className="text-xs font-semibold text-amber-600 dark:text-amber-400 whitespace-nowrap">
                          Приміряється
                        </span>
                      ) : isCommitted && !trialThemeKey ? (
                        <span className="text-xs font-semibold text-emerald-600 dark:text-emerald-400 flex items-center gap-1 whitespace-nowrap">
                          <Check className="w-3.5 h-3.5 shrink-0" />
                          <span>Активна</span>
                        </span>
                      ) : (
                        <button
                          type="button"
                          disabled={isApplying}
                          onClick={() => handleApplyCommunityTheme(item)}
                          className="min-h-[40px] px-3.5 py-2 rounded-xl bg-sky-500 hover:bg-sky-600 text-white text-xs font-semibold whitespace-nowrap shrink-0 disabled:opacity-50 transition-colors cursor-pointer"
                        >
                          {isApplying ? 'Завантаження...' : 'Застосувати'}
                        </button>
                      )}

                      {isOwner && (
                        <button
                          type="button"
                          onClick={() =>
                            setThemeToDelete({ type: 'community', item })
                          }
                          aria-label={`Видалити тему ${item.name}`}
                          title="Видалити тему"
                          className="min-h-[40px] min-w-[40px] rounded-xl text-slate-400 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40 flex items-center justify-center shrink-0 cursor-pointer"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* ВКЛАДЕНА ПІДВКЛАДКА ТЕМ: МОЇ ЛОКАЛЬНІ ТЕМИ */}
      {section === 'appearance' && appearanceSubpage === 'local' && (
        <div className="p-4 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200 dark:border-slate-800 p-4">
            <div className="min-w-0">
              <p className="text-sm font-bold text-slate-900 dark:text-slate-100">
                Локальні CSS-теми
              </p>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                Зберігаються лише на цьому пристрої
              </p>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => setGuideOpen(true)}
                className="min-h-[40px] px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 text-xs font-semibold text-slate-700 dark:text-slate-200 flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
              >
                <BookOpen className="w-3.5 h-3.5 text-slate-500 dark:text-slate-400 shrink-0" />
                <span>Інструкція</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setImportError(null);
                  setImportModalTarget('local');
                }}
                className="min-h-[40px] px-3.5 py-2 rounded-xl bg-sky-500 hover:bg-sky-600 text-white text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Upload className="w-3.5 h-3.5 shrink-0" />
                <span>Імпортувати .css</span>
              </button>
            </div>
          </div>

          {localThemes.length === 0 ? (
            <div className="rounded-2xl border border-slate-200 dark:border-slate-800 p-8 text-center space-y-1.5">
              <FileCode2 className="w-6 h-6 text-slate-400 mx-auto" />
              <p className="text-sm font-semibold text-slate-800 dark:text-slate-200">
                Локальних тем поки немає
              </p>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Імпортуйте власний .css файл, щоб додати тему на цей пристрій.
              </p>
            </div>
          ) : (
            <div className="rounded-2xl border border-slate-200 dark:border-slate-800 divide-y divide-slate-200 dark:divide-slate-800 overflow-hidden">
              {localThemes.map((item) => {
                const itemKey = `local:${item.id}`;
                const isCommitted = committedThemeKey === itemKey;
                const isTrial = trialThemeKey === itemKey;

                return (
                  <div
                    key={item.id}
                    className="p-3.5 sm:p-4 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3"
                  >
                    <div className="flex items-start sm:items-center gap-3 min-w-0 flex-1">
                      <ThemeMiniPreview
                        scopeId={`local-${item.id}`}
                        mode={item.base_mode}
                        accentColor={item.accent_color}
                        customCss={item.css}
                      />
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center flex-wrap gap-x-1.5 gap-y-0.5 text-sm font-semibold text-slate-900 dark:text-slate-100">
                          <span className="truncate max-w-full">{item.name}</span>
                          <span className="text-slate-400" aria-hidden="true">
                            ·
                          </span>
                          <span className="text-xs font-medium text-slate-500 dark:text-slate-400 whitespace-nowrap shrink-0">
                            {getModeLabelUk(item.base_mode)}
                          </span>
                        </div>
                        {item.description && (
                          <p className="text-xs text-slate-500 dark:text-slate-400 line-clamp-2 sm:truncate mt-0.5">
                            {item.description}
                          </p>
                        )}
                      </div>
                    </div>

                    <div className="flex items-center justify-end gap-2 pl-[76px] sm:pl-0 shrink-0">
                      {isTrial ? (
                        <span className="text-xs font-semibold text-amber-600 dark:text-amber-400 whitespace-nowrap">
                          Приміряється
                        </span>
                      ) : isCommitted && !trialThemeKey ? (
                        <span className="text-xs font-semibold text-emerald-600 dark:text-emerald-400 flex items-center gap-1 whitespace-nowrap">
                          <Check className="w-3.5 h-3.5 shrink-0" />
                          <span>Активна</span>
                        </span>
                      ) : (
                        <button
                          type="button"
                          onClick={() => handleApplyLocalTheme(item)}
                          className="min-h-[40px] px-3.5 py-2 rounded-xl bg-sky-500 hover:bg-sky-600 text-white text-xs font-semibold whitespace-nowrap shrink-0 transition-colors cursor-pointer"
                        >
                          Застосувати
                        </button>
                      )}

                      <button
                        type="button"
                        onClick={() =>
                          setThemeToDelete({ type: 'local', item })
                        }
                        aria-label={`Видалити локальну тему ${item.name}`}
                        title="Видалити тему"
                        className="min-h-[40px] min-w-[40px] rounded-xl text-slate-400 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40 flex items-center justify-center shrink-0 cursor-pointer"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* ПІДРОЗДІЛ 4: ПРАВИЛА СПІЛЬНОТИ */}
      {section === 'rules' && (
        <div className="p-4 space-y-3">
          <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed px-1">
            Дотримання цих правил допомагає зберігати BlepNet затишним,
            дружнім і безпечним простором для української фуррі-спільноти.
          </p>

          <div className="rounded-2xl border border-slate-200 dark:border-slate-800 divide-y divide-slate-200 dark:divide-slate-800 overflow-hidden">
            {COMMUNITY_RULES.map((rule) => (
              <div key={rule.id} className="p-4">
                <p className="text-sm font-bold text-slate-900 dark:text-slate-100">
                  {rule.id}. {rule.title}
                </p>
                <p className="text-xs text-slate-600 dark:text-slate-400 mt-1 leading-relaxed">
                  {rule.description}
                </p>
              </div>
            ))}
          </div>

          <div className="rounded-2xl border border-slate-200 dark:border-slate-800 p-4 flex items-start gap-2.5 text-xs text-slate-500 dark:text-slate-400">
            <Crown className="w-4 h-4 text-amber-500 shrink-0 mt-0.5" />
            <span>
              Модератори та власник спільноти реагують на порушення правил
              відповідно до ситуації (попередження, мут або блокування).
            </span>
          </div>
        </div>
      )}
      </div>

      <ConfirmModal
        open={confirmSignOut}
        title="Вийти з акаунту?"
        description={
          currentUser
            ? `Ви вийдете з акаунту @${currentUser.username} на цьому пристрої.`
            : undefined
        }
        confirmLabel="Вийти"
        tone="danger"
        onCancel={() => setConfirmSignOut(false)}
        onConfirm={() => {
          setConfirmSignOut(false);
          onSignOut();
        }}
      />

      <ConfirmModal
        open={confirmPasswordChange}
        title="Оновити пароль?"
        description="Поточний пароль буде замінено на новий для вашого акаунту."
        confirmLabel="Оновити"
        tone="primary"
        busy={passwordSaving}
        onCancel={() => setConfirmPasswordChange(false)}
        onConfirm={handleConfirmPasswordChange}
      />

      {currentUser && (
        <AccountDeletionModal
          open={showDeletionModal}
          currentUser={currentUser}
          onClose={() => setShowDeletionModal(false)}
          onDeleted={onSignOut}
        />
      )}

      <ThemeImportModal
        open={importModalTarget !== null}
        target={importModalTarget ?? 'local'}
        defaultAuthor={
          currentUser ? `@${currentUser.username}` : 'Користувач'
        }
        busy={importBusy}
        error={importError}
        onClose={() => {
          if (!importBusy) {
            setImportModalTarget(null);
            setImportError(null);
          }
        }}
        onOpenGuide={() => setGuideOpen(true)}
        onSubmit={handleImportSubmit}
      />

      <ThemeGuideModal
        open={guideOpen}
        onClose={() => setGuideOpen(false)}
      />

      <ConfirmModal
        open={themeToDelete !== null}
        title={
          themeToDelete
            ? `Видалити тему «${themeToDelete.item.name}»?`
            : 'Видалити тему?'
        }
        description={
          themeToDelete?.type === 'community'
            ? 'Тему буде видалено з каталогу спільноти та Storage.'
            : 'Локальну тему буде видалено з цього пристрою.'
        }
        confirmLabel="Видалити"
        tone="danger"
        busy={deletingThemeBusy}
        onCancel={() => {
          if (!deletingThemeBusy) setThemeToDelete(null);
        }}
        onConfirm={handleConfirmDeleteTheme}
      />
    </div>
  );
};
