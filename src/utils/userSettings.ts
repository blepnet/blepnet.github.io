import { parse } from '@twemoji/parser';
import { isLocalFontLoaded } from './localFontStorage';
import { applyCustomThemeCss } from './themeEngine';

export type ThemePreference = 'light' | 'dark' | 'system';
export type FontPreference =
  | 'manrope'
  | 'rubik'
  | 'comfortaa'
  | 'lora'
  | 'mono'
  | 'system'
  | 'theme'
  | 'custom';
export type BackgroundPresetId =
  | 'default'
  | 'paper'
  | 'sky'
  | 'mint'
  | 'lavender'
  | 'midnight'
  | 'forest'
  | 'custom';
export type TextColorPresetId =
  | 'default'
  | 'slate'
  | 'sky'
  | 'emerald'
  | 'violet'
  | 'amber'
  | 'rose'
  | 'custom';

export const QUICK_REACTION_OPTIONS = [
  '❤️',
  '👍',
  '🔥',
  '😂',
  '😮',
  '😢',
  '🐾',
  '🫶',
] as const;

export const EXTRA_REACTION_SUGGESTIONS = [
  '🦊',
  '🐺',
  '🐱',
  '✨',
  '🎉',
  '💜',
  '🥺',
  '🤝',
  '🌟',
  '🥳',
] as const;

export function sanitizeQuickReactionEmoji(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;

  const entities = parse(trimmed, { assetType: 'svg' });
  if (entities.length > 0) {
    const candidate = entities[0].text;
    if (candidate.length >= 1 && candidate.length <= 16) {
      return candidate;
    }
  }

  // Підтримка нових Unicode-емоджі (наприклад, 🩷 / 🫨), яких ще немає в таблиці twemoji
  if (
    trimmed.length <= 16 &&
    !/\s/.test(trimmed) &&
    /^\p{Extended_Pictographic}(?:\uFE0F|\u200D\p{Extended_Pictographic})*$/u.test(
      trimmed
    )
  ) {
    return trimmed;
  }

  return null;
}

export type DmPrivacyMode = 'all' | 'none';

export type ActiveThemeSource = 'builtin' | 'community';

export interface UserPreferences {
  theme: ThemePreference;
  fontFamily: FontPreference;
  backgroundPreset: BackgroundPresetId;
  customBackgroundColor: string;
  textColorPreset: TextColorPresetId;
  customTextColor: string;
  activeThemeSource: ActiveThemeSource;
  activeThemeId: string;
  activeThemeName: string | null;
  activeThemeCss: string | null;
  hideSensitiveMedia: boolean;
  compactFeed: boolean;
  showStoriesInFeed: boolean;
  defaultFeedTab: 'all' | 'following';
  notificationSound: boolean;
  animationsEnabled: boolean;
  dmQuickReaction: string;
  dmPrivacyMode: DmPrivacyMode;
  dmAllowlist: string[];
  dmBlocklist: string[];
}

export const FONT_OPTIONS: {
  id: FontPreference;
  label: string;
  description: string;
  stack: string;
}[] = [
  {
    id: 'manrope',
    label: 'Manrope',
    description: 'Стандартний чистий гротеск',
    stack:
      '"Manrope", -apple-system, BlinkMacSystemFont, "Segoe UI", "Noto Color Emoji", "Apple Color Emoji", "Segoe UI Emoji", sans-serif',
  },
  {
    id: 'rubik',
    label: 'Rubik',
    description: 'М’який геометричний шрифт',
    stack:
      '"Rubik", "Manrope", "Noto Color Emoji", "Apple Color Emoji", "Segoe UI Emoji", sans-serif',
  },
  {
    id: 'comfortaa',
    label: 'Comfortaa',
    description: 'Закруглений затишний стиль',
    stack:
      '"Comfortaa", "Manrope", "Noto Color Emoji", "Apple Color Emoji", "Segoe UI Emoji", sans-serif',
  },
  {
    id: 'lora',
    label: 'Lora',
    description: 'Журнальна антиква із засічками',
    stack:
      '"Lora", Georgia, "Noto Color Emoji", "Apple Color Emoji", "Segoe UI Emoji", serif',
  },
  {
    id: 'mono',
    label: 'JetBrains Mono',
    description: 'Моноширинний техно-стиль',
    stack:
      '"JetBrains Mono", ui-monospace, SFMono-Regular, "Noto Color Emoji", "Apple Color Emoji", monospace',
  },
  {
    id: 'system',
    label: 'Системний',
    description: 'Стандартний шрифт вашої ОС',
    stack:
      'system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, "Helvetica Neue", Arial, "Noto Color Emoji", "Apple Color Emoji", "Segoe UI Emoji", sans-serif',
  },
  {
    id: 'theme',
    label: 'Шрифт теми',
    description: 'Бере шрифт із активної CSS-теми',
    stack: '',
  },
  {
    id: 'custom',
    label: 'Власний файл',
    description: 'Завантажений файл із цього пристрою',
    stack:
      '"BlepNetLocalFont", "Manrope", "Noto Color Emoji", "Apple Color Emoji", "Segoe UI Emoji", sans-serif',
  },
];

export const BACKGROUND_PRESETS: {
  id: Exclude<BackgroundPresetId, 'custom'>;
  label: string;
  hex: string | null;
  swatchClass: string;
  isDark?: boolean;
}[] = [
  {
    id: 'default',
    label: 'За темою',
    hex: null,
    swatchClass: 'bg-gradient-to-br from-white via-slate-200 to-slate-900',
  },
  {
    id: 'paper',
    label: 'Теплий папір',
    hex: '#FBF9F5',
    swatchClass: 'bg-[#FBF9F5]',
  },
  {
    id: 'sky',
    label: 'Небесний серпанок',
    hex: '#F0F9FF',
    swatchClass: 'bg-[#F0F9FF]',
  },
  {
    id: 'mint',
    label: 'М’ята',
    hex: '#ECFDF5',
    swatchClass: 'bg-[#ECFDF5]',
  },
  {
    id: 'lavender',
    label: 'Лаванда',
    hex: '#F5F3FF',
    swatchClass: 'bg-[#F5F3FF]',
  },
  {
    id: 'midnight',
    label: 'Глибока ніч',
    hex: '#0B1120',
    swatchClass: 'bg-[#0B1120]',
    isDark: true,
  },
  {
    id: 'forest',
    label: 'Нічний ліс',
    hex: '#071B17',
    swatchClass: 'bg-[#071B17]',
    isDark: true,
  },
];

export const TEXT_COLOR_PRESETS: {
  id: Exclude<TextColorPresetId, 'custom'>;
  label: string;
  hex: string | null;
  swatchClass: string;
}[] = [
  {
    id: 'default',
    label: 'Стандарт',
    hex: null,
    swatchClass: 'bg-gradient-to-br from-slate-900 to-slate-200',
  },
  {
    id: 'slate',
    label: 'Графіт',
    hex: '#0F172A',
    swatchClass: 'bg-[#0F172A]',
  },
  {
    id: 'sky',
    label: 'Морський',
    hex: '#0369A1',
    swatchClass: 'bg-[#0369A1]',
  },
  {
    id: 'emerald',
    label: 'Смарагд',
    hex: '#047857',
    swatchClass: 'bg-[#047857]',
  },
  {
    id: 'violet',
    label: 'Слива',
    hex: '#6D28D9',
    swatchClass: 'bg-[#6D28D9]',
  },
  {
    id: 'amber',
    label: 'Бурштин',
    hex: '#B45309',
    swatchClass: 'bg-[#B45309]',
  },
  {
    id: 'rose',
    label: 'Ягода',
    hex: '#BE123C',
    swatchClass: 'bg-[#BE123C]',
  },
];

const SETTINGS_STORAGE_KEY = 'blepnet_settings';
const LEGACY_THEME_KEY = 'blepnet_theme';

export const DEFAULT_USER_PREFERENCES: UserPreferences = {
  theme: 'light',
  fontFamily: 'manrope',
  backgroundPreset: 'default',
  customBackgroundColor: '#F8FAFC',
  textColorPreset: 'default',
  customTextColor: '#0F172A',
  activeThemeSource: 'builtin',
  activeThemeId: 'builtin-light',
  activeThemeName: null,
  activeThemeCss: null,
  hideSensitiveMedia: true,
  compactFeed: false,
  showStoriesInFeed: true,
  defaultFeedTab: 'all',
  notificationSound: true,
  animationsEnabled: true,
  dmQuickReaction: '❤️',
  dmPrivacyMode: 'all',
  dmAllowlist: [],
  dmBlocklist: [],
};

function sanitizeUserIdList(raw: unknown): string[] {
  if (!Array.isArray(raw)) return [];
  const uuidLike = /^[0-9a-fA-F-]{8,64}$/;
  return Array.from(
    new Set(
      raw
        .filter((x): x is string => typeof x === 'string')
        .map((x) => x.trim())
        .filter((x) => uuidLike.test(x))
    )
  ).slice(0, 200);
}

function sanitizeHex(hex: unknown, fallback: string): string {
  if (typeof hex === 'string' && /^#[0-9a-fA-F]{6}$/.test(hex.trim())) {
    return hex.trim();
  }
  return fallback;
}

function isHexDark(hex: string): boolean {
  const clean = hex.replace('#', '');
  const r = Number.parseInt(clean.slice(0, 2), 16);
  const g = Number.parseInt(clean.slice(2, 4), 16);
  const b = Number.parseInt(clean.slice(4, 6), 16);
  const luminance = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
  return luminance < 0.5;
}

function inferBuiltinThemeId(
  theme: ThemePreference,
  bgPreset: BackgroundPresetId
): string {
  if (bgPreset === 'paper') return 'builtin-paper';
  if (bgPreset === 'sky') return 'builtin-sky';
  if (bgPreset === 'mint') return 'builtin-mint';
  if (bgPreset === 'lavender') return 'builtin-lavender';
  if (bgPreset === 'midnight') return 'builtin-midnight';
  if (bgPreset === 'forest') return 'builtin-forest';
  if (bgPreset === 'custom') return 'builtin-custom';
  if (theme === 'dark') return 'builtin-dark';
  if (theme === 'system') return 'builtin-system';
  return 'builtin-light';
}

export function sanitizeUserPreferences(raw: unknown): UserPreferences {
  if (!raw || typeof raw !== 'object') {
    return { ...DEFAULT_USER_PREFERENCES };
  }
  const parsed = raw as Partial<UserPreferences>;
  const validFonts: FontPreference[] = [
    'manrope',
    'rubik',
    'comfortaa',
    'lora',
    'mono',
    'system',
    'theme',
    'custom',
  ];
  const validBgs: BackgroundPresetId[] = [
    'default',
    'paper',
    'sky',
    'mint',
    'lavender',
    'midnight',
    'forest',
    'custom',
  ];
  const validTextColors: TextColorPresetId[] = [
    'default',
    'slate',
    'sky',
    'emerald',
    'violet',
    'amber',
    'rose',
    'custom',
  ];

  const theme: ThemePreference =
    parsed.theme === 'dark' ||
    parsed.theme === 'light' ||
    parsed.theme === 'system'
      ? parsed.theme
      : DEFAULT_USER_PREFERENCES.theme;

  const backgroundPreset: BackgroundPresetId = validBgs.includes(
    parsed.backgroundPreset as BackgroundPresetId
  )
    ? (parsed.backgroundPreset as BackgroundPresetId)
    : DEFAULT_USER_PREFERENCES.backgroundPreset;

  const activeThemeSource: ActiveThemeSource =
    parsed.activeThemeSource === 'community' ? 'community' : 'builtin';

  const activeThemeId =
    typeof parsed.activeThemeId === 'string' && parsed.activeThemeId.trim()
      ? parsed.activeThemeId.trim().slice(0, 100)
      : inferBuiltinThemeId(theme, backgroundPreset);

  return {
    theme,
    fontFamily: validFonts.includes(parsed.fontFamily as FontPreference)
      ? (parsed.fontFamily as FontPreference)
      : DEFAULT_USER_PREFERENCES.fontFamily,
    backgroundPreset,
    customBackgroundColor: sanitizeHex(
      parsed.customBackgroundColor,
      DEFAULT_USER_PREFERENCES.customBackgroundColor
    ),
    textColorPreset: validTextColors.includes(
      parsed.textColorPreset as TextColorPresetId
    )
      ? (parsed.textColorPreset as TextColorPresetId)
      : DEFAULT_USER_PREFERENCES.textColorPreset,
    customTextColor: sanitizeHex(
      parsed.customTextColor,
      DEFAULT_USER_PREFERENCES.customTextColor
    ),
    activeThemeSource,
    activeThemeId,
    activeThemeName:
      typeof parsed.activeThemeName === 'string' && parsed.activeThemeName.trim()
        ? parsed.activeThemeName.trim().slice(0, 60)
        : null,
    activeThemeCss:
      activeThemeSource === 'community' &&
      typeof parsed.activeThemeCss === 'string' &&
      parsed.activeThemeCss.trim()
        ? parsed.activeThemeCss.slice(0, 450_000)
        : null,
    hideSensitiveMedia:
      typeof parsed.hideSensitiveMedia === 'boolean'
        ? parsed.hideSensitiveMedia
        : DEFAULT_USER_PREFERENCES.hideSensitiveMedia,
    compactFeed:
      typeof parsed.compactFeed === 'boolean'
        ? parsed.compactFeed
        : DEFAULT_USER_PREFERENCES.compactFeed,
    showStoriesInFeed:
      typeof parsed.showStoriesInFeed === 'boolean'
        ? parsed.showStoriesInFeed
        : DEFAULT_USER_PREFERENCES.showStoriesInFeed,
    defaultFeedTab: parsed.defaultFeedTab === 'following' ? 'following' : 'all',
    notificationSound:
      typeof parsed.notificationSound === 'boolean'
        ? parsed.notificationSound
        : DEFAULT_USER_PREFERENCES.notificationSound,
    animationsEnabled:
      typeof parsed.animationsEnabled === 'boolean'
        ? parsed.animationsEnabled
        : DEFAULT_USER_PREFERENCES.animationsEnabled,
    dmQuickReaction:
      sanitizeQuickReactionEmoji(parsed.dmQuickReaction) ??
      DEFAULT_USER_PREFERENCES.dmQuickReaction,
    dmPrivacyMode: parsed.dmPrivacyMode === 'none' ? 'none' : 'all',
    dmAllowlist: sanitizeUserIdList(parsed.dmAllowlist),
    dmBlocklist: sanitizeUserIdList(parsed.dmBlocklist),
  };
}

export function loadUserPreferences(): UserPreferences {
  try {
    const raw = localStorage.getItem(SETTINGS_STORAGE_KEY);
    if (raw) {
      return sanitizeUserPreferences(JSON.parse(raw));
    }

    const legacyTheme = localStorage.getItem(LEGACY_THEME_KEY);
    if (legacyTheme === 'dark' || legacyTheme === 'light') {
      return {
        ...DEFAULT_USER_PREFERENCES,
        theme: legacyTheme,
        activeThemeId: legacyTheme === 'dark' ? 'builtin-dark' : 'builtin-light',
      };
    }
  } catch {
    // ignore storage errors
  }
  return { ...DEFAULT_USER_PREFERENCES };
}

export function saveUserPreferences(prefs: UserPreferences): void {
  try {
    localStorage.setItem(SETTINGS_STORAGE_KEY, JSON.stringify(prefs));
    if (prefs.theme === 'dark' || prefs.theme === 'light') {
      localStorage.setItem(LEGACY_THEME_KEY, prefs.theme);
    } else {
      localStorage.removeItem(LEGACY_THEME_KEY);
    }
  } catch {
    // ignore storage errors
  }
}

export function resolveIsDarkTheme(theme: ThemePreference): boolean {
  if (theme === 'dark') return true;
  if (theme === 'light') return false;
  if (typeof window !== 'undefined' && window.matchMedia) {
    return window.matchMedia('(prefers-color-scheme: dark)').matches;
  }
  return false;
}

export function applyUserAppearance(
  prefs: UserPreferences,
  customCssOverride?: string | null
): void {
  if (typeof document === 'undefined') return;
  const root = document.documentElement;
  const isDark = resolveIsDarkTheme(prefs.theme);

  if (isDark) {
    root.classList.add('dark');
  } else {
    root.classList.remove('dark');
  }

  if (prefs.animationsEnabled) {
    root.removeAttribute('data-reduce-motion');
  } else {
    root.setAttribute('data-reduce-motion', 'true');
  }

  if (prefs.fontFamily === 'theme') {
    root.style.removeProperty('--font-sans');
  } else if (prefs.fontFamily === 'custom') {
    if (isLocalFontLoaded()) {
      const customFont =
        FONT_OPTIONS.find((f) => f.id === 'custom') ?? FONT_OPTIONS[0];
      root.style.setProperty('--font-sans', customFont.stack);
    } else {
      root.style.setProperty('--font-sans', FONT_OPTIONS[0].stack);
    }
  } else {
    const font =
      FONT_OPTIONS.find((f) => f.id === prefs.fontFamily) ?? FONT_OPTIONS[0];
    root.style.setProperty('--font-sans', font.stack);
  }

  const effectiveCustomCss =
    customCssOverride !== undefined
      ? customCssOverride
      : prefs.activeThemeSource === 'community'
      ? prefs.activeThemeCss
      : null;

  if (effectiveCustomCss && effectiveCustomCss.trim()) {
    applyCustomThemeCss(effectiveCustomCss);
    root.removeAttribute('data-custom-bg');
    root.removeAttribute('data-custom-bg-dark');
    root.removeAttribute('data-custom-fg');
    root.style.removeProperty('--blep-bg');
    root.style.removeProperty('--blep-fg');
    return;
  }

  applyCustomThemeCss(null);

  // Фон для вбудованих пресетів або ручного вибору
  let bgHex: string | null = null;
  if (prefs.backgroundPreset === 'custom') {
    bgHex = sanitizeHex(
      prefs.customBackgroundColor,
      DEFAULT_USER_PREFERENCES.customBackgroundColor
    );
  } else if (prefs.backgroundPreset !== 'default') {
    const preset = BACKGROUND_PRESETS.find(
      (b) => b.id === prefs.backgroundPreset
    );
    bgHex = preset?.hex ?? null;
  }

  if (bgHex) {
    root.setAttribute('data-custom-bg', 'true');
    root.setAttribute('data-custom-bg-dark', isHexDark(bgHex) ? 'true' : 'false');
    root.style.setProperty('--blep-bg', bgHex);
  } else {
    root.removeAttribute('data-custom-bg');
    root.removeAttribute('data-custom-bg-dark');
    root.style.removeProperty('--blep-bg');
  }

  // Колір тексту
  let fgHex: string | null = null;
  if (prefs.textColorPreset === 'custom') {
    fgHex = sanitizeHex(
      prefs.customTextColor,
      DEFAULT_USER_PREFERENCES.customTextColor
    );
  } else if (prefs.textColorPreset !== 'default') {
    const preset = TEXT_COLOR_PRESETS.find(
      (t) => t.id === prefs.textColorPreset
    );
    fgHex = preset?.hex ?? null;
  } else if (bgHex) {
    fgHex = isHexDark(bgHex) ? '#F1F5F9' : '#0F172A';
  }

  if (fgHex) {
    root.setAttribute('data-custom-fg', 'true');
    root.style.setProperty('--blep-fg', fgHex);
  } else {
    root.removeAttribute('data-custom-fg');
    root.style.removeProperty('--blep-fg');
  }
}
