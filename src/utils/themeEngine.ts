import type { LocalCssTheme, ThemeBaseMode } from '../types';
import type {
  BackgroundPresetId,
  TextColorPresetId,
  ThemePreference,
} from './userSettings';

export const THEMES_TUTOR_URL = `${import.meta.env.BASE_URL || '/'}tutor/themes.md`;

export interface ThemePreviewPalette {
  bg: string;
  surface: string;
  surfaceSubtle: string;
  fg: string;
  fgMuted: string;
  border: string;
  accent: string;
  accentFg: string;
  accentSoft: string;
}

export interface BuiltinThemeItem {
  id: string;
  name: string;
  description: string;
  theme: ThemePreference;
  backgroundPreset: BackgroundPresetId;
  textColorPreset: TextColorPresetId;
  swatchHex: string;
  swatchClass: string;
  modeLabel: string;
  previewPalette: ThemePreviewPalette;
  darkPreviewPalette?: ThemePreviewPalette;
}

function isHexColorDark(hex: string): boolean {
  const clean = hex.replace('#', '');
  if (clean.length !== 6) return false;
  const r = Number.parseInt(clean.slice(0, 2), 16);
  const g = Number.parseInt(clean.slice(2, 4), 16);
  const b = Number.parseInt(clean.slice(4, 6), 16);
  return (0.299 * r + 0.587 * g + 0.114 * b) / 255 < 0.55;
}

export function getDefaultPreviewPalette(
  mode: 'light' | 'dark',
  accentHex?: string | null
): ThemePreviewPalette {
  const validAccent =
    typeof accentHex === 'string' && /^#[0-9a-fA-F]{6}$/.test(accentHex.trim())
      ? accentHex.trim().toUpperCase()
      : mode === 'dark'
      ? '#38BDF8'
      : '#0EA5E9';
  const accentFg = isHexColorDark(validAccent) ? '#FFFFFF' : '#0F172A';

  if (mode === 'dark') {
    return {
      bg: '#020617',
      surface: '#0F172A',
      surfaceSubtle: '#1E293B',
      fg: '#F1F5F9',
      fgMuted: '#94A3B8',
      border: '#1E293B',
      accent: validAccent,
      accentFg,
      accentSoft: `color-mix(in srgb, ${validAccent} 18%, transparent)`,
    };
  }

  return {
    bg: '#FFFFFF',
    surface: '#FFFFFF',
    surfaceSubtle: '#F8FAFC',
    fg: '#0F172A',
    fgMuted: '#64748B',
    border: '#E2E8F0',
    accent: validAccent,
    accentFg,
    accentSoft: `color-mix(in srgb, ${validAccent} 14%, transparent)`,
  };
}

export const BUILTIN_THEMES: BuiltinThemeItem[] = [
  {
    id: 'builtin-light',
    name: 'Класична світла',
    description: 'Чистий білий фон із фірмовим небесним акцентом',
    theme: 'light',
    backgroundPreset: 'default',
    textColorPreset: 'default',
    swatchHex: '#FFFFFF',
    swatchClass: 'bg-white',
    modeLabel: 'Світла',
    previewPalette: getDefaultPreviewPalette('light', '#0EA5E9'),
  },
  {
    id: 'builtin-dark',
    name: 'Класична темна',
    description: 'Глибокий нічний сланцевий інтерфейс для очей',
    theme: 'dark',
    backgroundPreset: 'default',
    textColorPreset: 'default',
    swatchHex: '#020617',
    swatchClass: 'bg-slate-950',
    modeLabel: 'Темна',
    previewPalette: getDefaultPreviewPalette('dark', '#38BDF8'),
  },
  {
    id: 'builtin-system',
    name: 'Системна',
    description: 'Автоматично підлаштовується під тему вашого пристрою',
    theme: 'system',
    backgroundPreset: 'default',
    textColorPreset: 'default',
    swatchHex: '#64748B',
    swatchClass: 'bg-gradient-to-br from-white via-slate-300 to-slate-900',
    modeLabel: 'Авто',
    previewPalette: getDefaultPreviewPalette('light', '#0EA5E9'),
    darkPreviewPalette: getDefaultPreviewPalette('dark', '#38BDF8'),
  },
  {
    id: 'builtin-paper',
    name: 'Теплий папір',
    description: 'М’який кремовий відтінок для комфортного читання',
    theme: 'light',
    backgroundPreset: 'paper',
    textColorPreset: 'default',
    swatchHex: '#FBF9F5',
    swatchClass: 'bg-[#FBF9F5]',
    modeLabel: 'Світла',
    previewPalette: {
      bg: '#FBF9F5',
      surface: '#FFFDF9',
      surfaceSubtle: '#F3EFE6',
      fg: '#292524',
      fgMuted: '#78716C',
      border: '#E7E0D3',
      accent: '#0EA5E9',
      accentFg: '#FFFFFF',
      accentSoft: 'rgba(14, 165, 233, 0.14)',
    },
  },
  {
    id: 'builtin-sky',
    name: 'Небесний серпанок',
    description: 'Легкий блакитний фон у стилі ранкового неба',
    theme: 'light',
    backgroundPreset: 'sky',
    textColorPreset: 'default',
    swatchHex: '#F0F9FF',
    swatchClass: 'bg-[#F0F9FF]',
    modeLabel: 'Світла',
    previewPalette: {
      bg: '#F0F9FF',
      surface: '#FFFFFF',
      surfaceSubtle: '#E0F2FE',
      fg: '#0C4A6E',
      fgMuted: '#0284C7',
      border: '#BAE6FD',
      accent: '#0284C7',
      accentFg: '#FFFFFF',
      accentSoft: 'rgba(2, 132, 199, 0.14)',
    },
  },
  {
    id: 'builtin-mint',
    name: 'М’ятний ранок',
    description: 'Свіжа пастельна палітра зі спокійним контрастом',
    theme: 'light',
    backgroundPreset: 'mint',
    textColorPreset: 'default',
    swatchHex: '#ECFDF5',
    swatchClass: 'bg-[#ECFDF5]',
    modeLabel: 'Світла',
    previewPalette: {
      bg: '#ECFDF5',
      surface: '#FFFFFF',
      surfaceSubtle: '#D1FAE5',
      fg: '#064E3B',
      fgMuted: '#047857',
      border: '#A7F3D0',
      accent: '#059669',
      accentFg: '#FFFFFF',
      accentSoft: 'rgba(5, 150, 105, 0.14)',
    },
  },
  {
    id: 'builtin-lavender',
    name: 'Лавандовий вечір',
    description: 'Делікатний фіалковий фон для затишної стрічки',
    theme: 'light',
    backgroundPreset: 'lavender',
    textColorPreset: 'default',
    swatchHex: '#F5F3FF',
    swatchClass: 'bg-[#F5F3FF]',
    modeLabel: 'Світла',
    previewPalette: {
      bg: '#F5F3FF',
      surface: '#FFFFFF',
      surfaceSubtle: '#EDE9FE',
      fg: '#3B0764',
      fgMuted: '#6D28D9',
      border: '#DDD6FE',
      accent: '#7C3AED',
      accentFg: '#FFFFFF',
      accentSoft: 'rgba(124, 58, 237, 0.14)',
    },
  },
  {
    id: 'builtin-midnight',
    name: 'Глибока ніч',
    description: 'Насичена темно-синя палітра з м’яким контрастом',
    theme: 'dark',
    backgroundPreset: 'midnight',
    textColorPreset: 'default',
    swatchHex: '#0B1120',
    swatchClass: 'bg-[#0B1120]',
    modeLabel: 'Темна',
    previewPalette: {
      bg: '#0B1120',
      surface: '#111C33',
      surfaceSubtle: '#182644',
      fg: '#E2E8F0',
      fgMuted: '#94A3B8',
      border: '#1E293B',
      accent: '#38BDF8',
      accentFg: '#082F49',
      accentSoft: 'rgba(56, 189, 248, 0.18)',
    },
  },
  {
    id: 'builtin-forest',
    name: 'Нічний ліс',
    description: 'Темно-смарагдова палітра у лісовій атмосфері',
    theme: 'dark',
    backgroundPreset: 'forest',
    textColorPreset: 'default',
    swatchHex: '#071B17',
    swatchClass: 'bg-[#071B17]',
    modeLabel: 'Темна',
    previewPalette: {
      bg: '#071B17',
      surface: '#0C2923',
      surfaceSubtle: '#123830',
      fg: '#ECFDF5',
      fgMuted: '#6EE7B7',
      border: '#18443A',
      accent: '#10B981',
      accentFg: '#052E22',
      accentSoft: 'rgba(16, 185, 129, 0.18)',
    },
  },
];

const LOCAL_THEMES_STORAGE_KEY = 'blepnet_local_themes_v1';
const ACTIVE_LOCAL_THEME_KEY = 'blepnet_active_local_theme_v1';
const CUSTOM_THEME_STYLE_ID = 'blepnet-custom-theme-style';
const MAX_CSS_LENGTH = 450_000;
const MAX_LOCAL_THEMES = 40;

const ALLOWED_PREVIEW_PROPERTIES = new Set([
  'background',
  'background-color',
  'background-image',
  'background-size',
  'background-position',
  'background-repeat',
  'color',
  'border',
  'border-top',
  'border-right',
  'border-bottom',
  'border-left',
  'border-color',
  'border-top-color',
  'border-right-color',
  'border-bottom-color',
  'border-left-color',
  'border-style',
  'border-radius',
  'box-shadow',
  'text-shadow',
  'opacity',
  'filter',
  'backdrop-filter',
  'font-family',
  'letter-spacing',
  'animation',
  'animation-name',
  'animation-duration',
  'animation-timing-function',
  'animation-delay',
  'animation-iteration-count',
  'animation-direction',
  'animation-fill-mode',
  'transform',
]);

function filterPreviewDeclarations(decls: string): string {
  const parts: string[] = [];
  let cur = '';
  let quote: '"' | "'" | null = null;
  let parenDepth = 0;

  for (let i = 0; i < decls.length; i += 1) {
    const ch = decls[i];
    if (quote) {
      cur += ch;
      if (ch === quote && decls[i - 1] !== '\\') quote = null;
      continue;
    }
    if (ch === '"' || ch === "'") {
      quote = ch;
      cur += ch;
      continue;
    }
    if (ch === '(') {
      parenDepth += 1;
      cur += ch;
      continue;
    }
    if (ch === ')' && parenDepth > 0) {
      parenDepth -= 1;
      cur += ch;
      continue;
    }
    if (ch === ';' && parenDepth === 0) {
      if (cur.trim()) parts.push(cur.trim());
      cur = '';
      continue;
    }
    cur += ch;
  }
  if (cur.trim()) parts.push(cur.trim());

  const kept: string[] = [];
  for (const item of parts) {
    const colonIdx = item.indexOf(':');
    if (colonIdx <= 0) continue;
    const prop = item.slice(0, colonIdx).trim().toLowerCase();
    const val = item.slice(colonIdx + 1).trim();
    if (!val) continue;
    if (prop.startsWith('--') || ALLOWED_PREVIEW_PROPERTIES.has(prop)) {
      kept.push(`${prop}: ${val}`);
    }
  }
  return kept.join('; ');
}

function splitSelectorsOutsideParens(prelude: string): string[] {
  const result: string[] = [];
  let cur = '';
  let depth = 0;
  let quote: '"' | "'" | null = null;

  for (let i = 0; i < prelude.length; i += 1) {
    const ch = prelude[i];
    if (quote) {
      cur += ch;
      if (ch === quote && prelude[i - 1] !== '\\') quote = null;
      continue;
    }
    if (ch === '"' || ch === "'") {
      quote = ch;
      cur += ch;
      continue;
    }
    if (ch === '(' || ch === '[') depth += 1;
    else if ((ch === ')' || ch === ']') && depth > 0) depth -= 1;
    if (ch === ',' && depth === 0) {
      if (cur.trim()) result.push(cur.trim());
      cur = '';
      continue;
    }
    cur += ch;
  }
  if (cur.trim()) result.push(cur.trim());
  return result;
}

function rewritePreviewSelector(rawSelector: string): string | null {
  let s = rawSelector.trim().replace(/\s+/g, ' ');
  if (!s) return null;

  let isDark = false;

  // Нормалізуємо html / :root / [data-custom-theme="true"] / .dark на початку селектора
  const rootPrefixRegex =
    /^(?:html|:root)(?:\[data-custom-theme="true"\])?(?:\.dark)?(?:\[data-custom-theme="true"\])?(?=\s|$|>|,|:)/i;
  if (rootPrefixRegex.test(s)) {
    const match = s.match(rootPrefixRegex)![0];
    if (/\.dark\b/i.test(match)) isDark = true;
    s = s.slice(match.length).trim();
    if (s.startsWith('>')) s = s.slice(1).trim();
  } else if (/^\.dark(?=\s|$|>|,|:)/i.test(s)) {
    isDark = true;
    s = s.slice(5).trim();
    if (s.startsWith('>')) s = s.slice(1).trim();
  }

  // Перетворюємо `body` (включно з `html[data-custom-theme="true"] body`) на корінь прев'ю
  const bodyRegex = /^body(?:\.dark)?(?=\s|$|>|,|:)/i;
  if (bodyRegex.test(s)) {
    const match = s.match(bodyRegex)![0];
    if (/\.dark\b/i.test(match)) isDark = true;
    s = s.slice(match.length).trim();
    if (s.startsWith('>')) s = s.slice(1).trim();
  }

  // Перетворюємо `.blep-app-canvas` (включно з `html[data-custom-theme="true"] .blep-app-canvas`) на корінь прев'ю
  const canvasRegex = /^(?:div)?\.blep-app-canvas(?:\.dark)?(?=\s|$|>|,|:)/i;
  if (canvasRegex.test(s)) {
    const match = s.match(canvasRegex)![0];
    if (/\.dark\b/i.test(match)) isDark = true;
    s = s.slice(match.length).trim();
    if (s.startsWith('>')) s = s.slice(1).trim();
  }

  const faceRoot = isDark ? '.blep-mini-face.dark' : '.blep-mini-face';
  if (!s) return faceRoot;
  if (s.startsWith(':')) return `${faceRoot}${s}`;
  return `${faceRoot} ${s}`;
}

export function buildScopedThemePreviewCss(
  rawCss: string | null | undefined,
  scopeId: string
): string {
  if (!rawCss || typeof rawCss !== 'string') return '';
  const safeId = scopeId.replace(/[^a-zA-Z0-9_-]/g, '');
  if (!safeId) return '';

  const sanitized = sanitizeThemeCss(rawCss);
  if (sanitized.isEmpty) return '';

  const noComments = sanitized.css.replace(/\/\*[\s\S]*?\*\//g, '');

  const processBlock = (cssInput: string): string => {
    const out: string[] = [];
    let i = 0;
    const len = cssInput.length;

    while (i < len) {
      while (i < len && /\s/.test(cssInput[i])) i += 1;
      if (i >= len) break;

      let prelude = '';
      let quote: '"' | "'" | null = null;
      while (i < len) {
        const ch = cssInput[i];
        if (quote) {
          prelude += ch;
          if (ch === quote && cssInput[i - 1] !== '\\') quote = null;
          i += 1;
          continue;
        }
        if (ch === '"' || ch === "'") {
          quote = ch;
          prelude += ch;
          i += 1;
          continue;
        }
        if (ch === '{' || ch === ';') break;
        prelude += ch;
        i += 1;
      }

      if (i >= len) break;
      if (cssInput[i] === ';') {
        i += 1;
        continue;
      }

      // Skip '{' and capture balanced block body
      i += 1;
      let depth = 1;
      const bodyStart = i;
      quote = null;
      while (i < len && depth > 0) {
        const ch = cssInput[i];
        if (quote) {
          if (ch === quote && cssInput[i - 1] !== '\\') quote = null;
          i += 1;
          continue;
        }
        if (ch === '"' || ch === "'") {
          quote = ch;
          i += 1;
          continue;
        }
        if (ch === '{') depth += 1;
        else if (ch === '}') depth -= 1;
        i += 1;
      }
      const body = cssInput.slice(bodyStart, Math.max(bodyStart, i - 1));
      const cleanPrelude = prelude.trim();
      if (!cleanPrelude) continue;

      if (cleanPrelude.startsWith('@')) {
        const lower = cleanPrelude.toLowerCase();
        if (lower.startsWith('@layer') || lower.startsWith('@supports')) {
          out.push(processBlock(body));
        } else if (
          lower.startsWith('@keyframes') ||
          lower.startsWith('@-webkit-keyframes')
        ) {
          // Зберігаємо @keyframes для анімацій та переливів всередині прев'ю
          out.push(`${cleanPrelude} { ${body} }`);
        }
        continue;
      }

      const filteredBody = filterPreviewDeclarations(body);
      if (!filteredBody) continue;

      const rewrittenSelectors = splitSelectorsOutsideParens(cleanPrelude)
        .map((sel) => rewritePreviewSelector(sel))
        .filter((sel): sel is string => Boolean(sel));

      if (rewrittenSelectors.length > 0) {
        out.push(`${rewrittenSelectors.join(', ')} { ${filteredBody}; }`);
      }
    }

    return out.join('\n');
  };

  return processBlock(noComments).replace(/[<>]/g, '');
}

export interface SanitizedCssResult {
  css: string;
  removedUnsafe: boolean;
  isEmpty: boolean;
}

const SAFE_DATA_FONT_URI_REGEX =
  /^data:(?:font\/(?:woff2?|ttf|otf|sfnt)|application\/(?:font-woff2?|x-font-(?:woff|ttf|otf)|vnd\.ms-fontobject));base64,[A-Za-z0-9+/=]+$/i;

export function sanitizeThemeCss(rawCss: string): SanitizedCssResult {
  if (typeof rawCss !== 'string') {
    return { css: '', removedUnsafe: false, isEmpty: true };
  }

  let css = rawCss.slice(0, MAX_CSS_LENGTH);
  let removedUnsafe = rawCss.length > MAX_CSS_LENGTH;

  const stripPattern = (pattern: RegExp, replacement = '') => {
    css = css.replace(pattern, () => {
      removedUnsafe = true;
      return replacement;
    });
  };

  // Блокування HTML-тегів, @import та небезпечних legacy-виразів у CSS
  stripPattern(/<\/?(?:style|script|link|meta|iframe)\b[^>]*>/gi, '');
  stripPattern(/@import\b[^;]*(?:;|$)/gim, '/* blocked @import */');
  stripPattern(/@charset\b[^;]*(?:;|$)/gim, '');
  stripPattern(/expression\s*\([^)]*\)/gi, 'none');
  stripPattern(/(?:javascript|vbscript)\s*:/gi, 'blocked:');
  stripPattern(/(?:-moz-binding|behavior)\s*:[^;]*(?:;|$)/gim, '');

  // Блокування зовнішніх url(...); дозволяємо внутрішні #id та безпечні base64-шрифти для @font-face
  css = css.replace(/url\(\s*(['"]?)(.*?)\1\s*\)/gi, (_full, _q, inner) => {
    const val = String(inner || '').trim();
    if (val.startsWith('#') && /^#[a-zA-Z0-9_-]+$/.test(val)) {
      return `url("${val}")`;
    }
    const compactDataUri = val.replace(/\s+/g, '');
    if (SAFE_DATA_FONT_URI_REGEX.test(compactDataUri)) {
      return `url("${compactDataUri}")`;
    }
    removedUnsafe = true;
    return 'none';
  });

  const trimmed = css.trim();
  return {
    css: trimmed,
    removedUnsafe,
    isEmpty: trimmed.length === 0,
  };
}

export interface ParsedCssThemeMeta {
  name: string;
  description: string;
  author_name: string;
  base_mode: ThemeBaseMode;
  accent_color: string;
}

export function parseThemeCssMetadata(
  rawCss: string,
  fallbackFileName?: string
): ParsedCssThemeMeta {
  const cleanFileName = (fallbackFileName || '')
    .replace(/\.css$/i, '')
    .replace(/[_-]+/g, ' ')
    .trim();

  const meta: ParsedCssThemeMeta = {
    name: cleanFileName.slice(0, 60) || 'Нова тема',
    description: '',
    author_name: 'Користувач',
    base_mode: 'light',
    accent_color: '#0EA5E9',
  };

  const commentMatch = rawCss.match(/\/\*([\s\S]*?)\*\//);
  if (commentMatch) {
    const block = commentMatch[1];
    const readTag = (tag: string): string | null => {
      const m = block.match(new RegExp(`@${tag}\\s*:\\s*([^\\r\\n*]+)`, 'i'));
      return m?.[1]?.trim() ?? null;
    };

    const rawName = readTag('name');
    if (rawName) meta.name = rawName.slice(0, 60);

    const rawDesc = readTag('description');
    if (rawDesc) meta.description = rawDesc.slice(0, 160);

    const rawAuthor = readTag('author');
    if (rawAuthor) meta.author_name = rawAuthor.slice(0, 40);

    const rawMode = readTag('mode')?.toLowerCase();
    if (rawMode === 'dark' || rawMode === 'light' || rawMode === 'system') {
      meta.base_mode = rawMode;
    } else if (rawMode === 'auto') {
      meta.base_mode = 'system';
    }

    const rawAccent = readTag('accent');
    if (rawAccent && /^#[0-9a-fA-F]{6}$/.test(rawAccent)) {
      meta.accent_color = rawAccent.toUpperCase();
    }
  }

  return meta;
}

export function applyCustomThemeCss(css: string | null | undefined): void {
  if (typeof document === 'undefined') return;
  const root = document.documentElement;
  const existing = document.getElementById(
    CUSTOM_THEME_STYLE_ID
  ) as HTMLStyleElement | null;

  const cleaned = css ? sanitizeThemeCss(css) : null;
  if (!cleaned || cleaned.isEmpty) {
    if (existing) existing.remove();
    root.removeAttribute('data-custom-theme');
    return;
  }

  let styleEl = existing;
  if (!styleEl) {
    styleEl = document.createElement('style');
    styleEl.id = CUSTOM_THEME_STYLE_ID;
    document.head.appendChild(styleEl);
  }
  styleEl.textContent = cleaned.css;
  root.setAttribute('data-custom-theme', 'true');
}

function isValidLocalTheme(item: unknown): item is LocalCssTheme {
  if (!item || typeof item !== 'object') return false;
  const t = item as Partial<LocalCssTheme>;
  return (
    typeof t.id === 'string' &&
    t.id.length > 0 &&
    typeof t.name === 'string' &&
    t.name.trim().length > 0 &&
    typeof t.css === 'string' &&
    t.css.trim().length > 0
  );
}

export function loadLocalThemes(): LocalCssTheme[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = localStorage.getItem(LOCAL_THEMES_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter(isValidLocalTheme)
      .slice(0, MAX_LOCAL_THEMES)
      .map((item) => ({
        id: item.id,
        name: item.name.trim().slice(0, 60),
        description:
          typeof item.description === 'string'
            ? item.description.trim().slice(0, 160)
            : '',
        author_name:
          typeof item.author_name === 'string' && item.author_name.trim()
            ? item.author_name.trim().slice(0, 40)
            : 'Локально',
        base_mode:
          item.base_mode === 'dark' ||
          item.base_mode === 'light' ||
          item.base_mode === 'system'
            ? item.base_mode
            : 'light',
        accent_color:
          typeof item.accent_color === 'string' &&
          /^#[0-9a-fA-F]{6}$/.test(item.accent_color)
            ? item.accent_color
            : '#0EA5E9',
        css: sanitizeThemeCss(item.css).css,
        created_at:
          typeof item.created_at === 'string'
            ? item.created_at
            : new Date().toISOString(),
      }))
      .filter((t) => t.css.length > 0);
  } catch {
    return [];
  }
}

export function saveLocalThemes(themes: LocalCssTheme[]): void {
  if (typeof window === 'undefined') return;
  try {
    localStorage.setItem(
      LOCAL_THEMES_STORAGE_KEY,
      JSON.stringify(themes.slice(0, MAX_LOCAL_THEMES))
    );
  } catch {
    // ignore storage quota errors
  }
}

export function addLocalTheme(input: {
  name: string;
  description: string;
  author_name: string;
  base_mode: ThemeBaseMode;
  accent_color: string;
  css: string;
}): LocalCssTheme {
  const sanitized = sanitizeThemeCss(input.css);
  if (sanitized.isEmpty) {
    throw new Error('CSS-файл порожній або не містить коректних стилів.');
  }

  const nextTheme: LocalCssTheme = {
    id: `local-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    name: input.name.trim().slice(0, 60) || 'Моя тема',
    description: input.description.trim().slice(0, 160),
    author_name: input.author_name.trim().slice(0, 40) || 'Локально',
    base_mode: input.base_mode,
    accent_color: /^#[0-9a-fA-F]{6}$/.test(input.accent_color)
      ? input.accent_color
      : '#0EA5E9',
    css: sanitized.css,
    created_at: new Date().toISOString(),
  };

  const existing = loadLocalThemes();
  const updated = [nextTheme, ...existing].slice(0, MAX_LOCAL_THEMES);
  saveLocalThemes(updated);
  return nextTheme;
}

export function removeLocalTheme(id: string): LocalCssTheme[] {
  const updated = loadLocalThemes().filter((t) => t.id !== id);
  saveLocalThemes(updated);
  if (loadActiveLocalThemeId() === id) {
    saveActiveLocalThemeId(null);
  }
  return updated;
}

export function loadActiveLocalThemeId(): string | null {
  if (typeof window === 'undefined') return null;
  try {
    const val = localStorage.getItem(ACTIVE_LOCAL_THEME_KEY);
    return val && val.trim() ? val.trim() : null;
  } catch {
    return null;
  }
}

export function saveActiveLocalThemeId(id: string | null): void {
  if (typeof window === 'undefined') return;
  try {
    if (id) {
      localStorage.setItem(ACTIVE_LOCAL_THEME_KEY, id);
    } else {
      localStorage.removeItem(ACTIVE_LOCAL_THEME_KEY);
    }
  } catch {
    // ignore storage errors
  }
}

export function getModeLabelUk(mode: ThemeBaseMode): string {
  switch (mode) {
    case 'dark':
      return 'Темна';
    case 'system':
      return 'Системна';
    default:
      return 'Світла';
  }
}
