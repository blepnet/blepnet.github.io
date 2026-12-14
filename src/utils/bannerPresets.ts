export type BannerGroupId = 'gradients' | 'pride' | 'themed';

export interface BannerPreset {
  id: number;
  group: BannerGroupId;
  label: string;
  gradientClass: string;
  swatchHex: string;
}

export const BANNER_GROUPS: { id: BannerGroupId; label: string }[] = [
  { id: 'gradients', label: 'Класичні та градієнти' },
  { id: 'pride', label: 'Прапори та ЛГБТ+' },
  { id: 'themed', label: 'Тематичні та фуррі-вайб' },
];

export const DEFAULT_BANNER_ID = 1;

export const BANNER_PRESETS: BannerPreset[] = [
  // Група 1: Класичні та градієнти (1..10) — #1 є обов'язковим дефолтним блакитним банером
  {
    id: 1,
    group: 'gradients',
    label: 'Небесний світанок',
    gradientClass: 'bg-gradient-to-r from-sky-500 via-cyan-500 to-blue-600',
    swatchHex: '#0EA5E9',
  },
  {
    id: 2,
    group: 'gradients',
    label: 'Карпатський ліс',
    gradientClass: 'bg-gradient-to-r from-emerald-600 via-teal-500 to-sky-600',
    swatchHex: '#059669',
  },
  {
    id: 3,
    group: 'gradients',
    label: 'Золотий захід',
    gradientClass: 'bg-gradient-to-r from-amber-500 via-orange-500 to-rose-500',
    swatchHex: '#F59E0B',
  },
  {
    id: 4,
    group: 'gradients',
    label: 'Нічне небо',
    gradientClass: 'bg-gradient-to-r from-slate-800 via-indigo-700 to-sky-700',
    swatchHex: '#4338CA',
  },
  {
    id: 5,
    group: 'gradients',
    label: 'Ягідний мікс',
    gradientClass: 'bg-gradient-to-r from-rose-500 via-pink-500 to-violet-600',
    swatchHex: '#EC4899',
  },
  {
    id: 6,
    group: 'gradients',
    label: 'Лавандовий туман',
    gradientClass: 'bg-gradient-to-r from-violet-500 via-purple-500 to-indigo-500',
    swatchHex: '#8B5CF6',
  },
  {
    id: 7,
    group: 'gradients',
    label: 'Пшеничне поле',
    gradientClass: 'bg-gradient-to-r from-sky-500 via-sky-400 to-amber-400',
    swatchHex: '#38BDF8',
  },
  {
    id: 8,
    group: 'gradients',
    label: 'Графітовий мінімал',
    gradientClass: 'bg-gradient-to-r from-slate-700 via-slate-800 to-slate-900',
    swatchHex: '#334155',
  },
  {
    id: 9,
    group: 'gradients',
    label: 'Персиковий нектар',
    gradientClass: 'bg-gradient-to-r from-orange-400 via-rose-400 to-pink-400',
    swatchHex: '#FB923C',
  },
  {
    id: 10,
    group: 'gradients',
    label: 'М’ятна прохолода',
    gradientClass: 'bg-gradient-to-r from-teal-400 via-emerald-400 to-lime-400',
    swatchHex: '#2DD4BF',
  },

  // Група 2: Прапори та ЛГБТ+ (11..18) — горизонтальні впізнавані смуги з м'якими переходами
  {
    id: 11,
    group: 'pride',
    label: 'Веселковий прапор (Pride)',
    gradientClass:
      'bg-[linear-gradient(180deg,#E40303_0%,#E40303_13%,#FF8C00_19%,#FF8C00_30%,#FFED00_36%,#FFED00_47%,#008026_53%,#008026_64%,#24408E_70%,#24408E_81%,#732982_87%,#732982_100%)]',
    swatchHex: '#E40303',
  },
  {
    id: 12,
    group: 'pride',
    label: 'Трансгендерний прапор',
    gradientClass:
      'bg-[linear-gradient(180deg,#5BCEFA_0%,#5BCEFA_16%,#F5A9B8_22%,#F5A9B8_36%,#FFFFFF_43%,#FFFFFF_57%,#F5A9B8_64%,#F5A9B8_78%,#5BCEFA_84%,#5BCEFA_100%)]',
    swatchHex: '#5BCEFA',
  },
  {
    id: 13,
    group: 'pride',
    label: 'Бісексуальний прапор',
    gradientClass:
      'bg-[linear-gradient(180deg,#D60270_0%,#D60270_35%,#9B4F96_43%,#9B4F96_57%,#0038A8_65%,#0038A8_100%)]',
    swatchHex: '#D60270',
  },
  {
    id: 14,
    group: 'pride',
    label: 'Небінарний прапор',
    gradientClass:
      'bg-[linear-gradient(180deg,#FCF434_0%,#FCF434_21%,#FFFFFF_28%,#FFFFFF_47%,#9C59D1_53%,#9C59D1_72%,#2C2C2C_79%,#2C2C2C_100%)]',
    swatchHex: '#9C59D1',
  },
  {
    id: 15,
    group: 'pride',
    label: 'Пансексуальний прапор',
    gradientClass:
      'bg-[linear-gradient(180deg,#FF218C_0%,#FF218C_29%,#FFD800_37%,#FFD800_63%,#21B1FF_71%,#21B1FF_100%)]',
    swatchHex: '#FF218C',
  },
  {
    id: 16,
    group: 'pride',
    label: 'Лесбійський прапор',
    gradientClass:
      'bg-[linear-gradient(180deg,#D52D00_0%,#D52D00_16%,#FF9A56_22%,#FF9A56_36%,#FFFFFF_43%,#FFFFFF_57%,#D362A4_64%,#D362A4_78%,#A30262_84%,#A30262_100%)]',
    swatchHex: '#D362A4',
  },
  {
    id: 17,
    group: 'pride',
    label: 'Асексуальний прапор',
    gradientClass:
      'bg-[linear-gradient(180deg,#1F1F1F_0%,#1F1F1F_21%,#A3A3A3_28%,#A3A3A3_47%,#FFFFFF_53%,#FFFFFF_72%,#800080_79%,#800080_100%)]',
    swatchHex: '#800080',
  },
  {
    id: 18,
    group: 'pride',
    label: 'Прапор MLM (Oceanic)',
    gradientClass:
      'bg-[linear-gradient(180deg,#078D70_0%,#078D70_16%,#98E8C1_22%,#98E8C1_36%,#FFFFFF_43%,#FFFFFF_57%,#7BADE2_64%,#7BADE2_78%,#3D1A78_84%,#3D1A78_100%)]',
    swatchHex: '#078D70',
  },

  // Група 3: Тематичні та фуррі-вайб (19..24)
  {
    id: 19,
    group: 'themed',
    label: 'Прапор України',
    gradientClass:
      'bg-[linear-gradient(180deg,#0057B7_0%,#0057B7_50%,#FFD700_50%,#FFD700_100%)]',
    swatchHex: '#0057B7',
  },
  {
    id: 20,
    group: 'themed',
    label: 'Руда лисичка',
    gradientClass: 'bg-gradient-to-r from-orange-600 via-amber-500 to-amber-100',
    swatchHex: '#EA580C',
  },
  {
    id: 21,
    group: 'themed',
    label: 'Північне сяйво',
    gradientClass: 'bg-gradient-to-r from-slate-900 via-emerald-500 to-violet-600',
    swatchHex: '#10B981',
  },
  {
    id: 22,
    group: 'themed',
    label: 'Сакура й неон',
    gradientClass: 'bg-gradient-to-r from-pink-400 via-fuchsia-500 to-cyan-400',
    swatchHex: '#F472B6',
  },
  {
    id: 23,
    group: 'themed',
    label: 'Вовча зграя',
    gradientClass: 'bg-gradient-to-r from-zinc-900 via-slate-600 to-sky-900',
    swatchHex: '#475569',
  },
  {
    id: 24,
    group: 'themed',
    label: 'Космічний блеп',
    gradientClass: 'bg-gradient-to-r from-indigo-950 via-purple-800 to-pink-600',
    swatchHex: '#6D28D9',
  },
];

const LEGACY_SLUG_MAP: Record<string, number> = {
  sky: 1,
  carpathian: 2,
  sunset: 3,
  indigo: 4,
  berry: 5,
  lavender: 6,
  wheat: 7,
  graphite: 8,
};

export const INTEREST_OPTIONS: { tag: string; label: string }[] = [
  { tag: 'фурріарт', label: 'Фуррі-арт' },
  { tag: 'фурсьют', label: 'Фурсьюти' },
  { tag: 'скетчі', label: 'Скетчі' },
  { tag: 'фурріміт', label: 'Фуріміти' },
  { tag: 'комішни', label: 'Комішни' },
  { tag: 'традишка', label: 'Традиційний арт' },
  { tag: 'адопти', label: 'Адопти та дизайн' },
  { tag: 'меми', label: 'Меми спільноти' },
  { tag: 'ігри', label: 'Ігри та стріми' },
  { tag: 'музика', label: 'Музика' },
  { tag: 'фотографія', label: 'Фотографія' },
  { tag: 'література', label: 'Лор і тексти' },
];

export function resolveBannerId(bannerColor?: number | string | null): number {
  if (typeof bannerColor === 'number' && Number.isInteger(bannerColor)) {
    const exists = BANNER_PRESETS.some((p) => p.id === bannerColor);
    return exists ? bannerColor : DEFAULT_BANNER_ID;
  }
  if (typeof bannerColor === 'string') {
    const trimmed = bannerColor.trim().toLowerCase();
    if (trimmed in LEGACY_SLUG_MAP) {
      return LEGACY_SLUG_MAP[trimmed];
    }
    if (/^\d+$/.test(trimmed)) {
      const parsed = Number.parseInt(trimmed, 10);
      if (BANNER_PRESETS.some((p) => p.id === parsed)) {
        return parsed;
      }
    }
  }
  return DEFAULT_BANNER_ID;
}

export function getBannerPreset(bannerColor?: number | string | null): BannerPreset {
  const id = resolveBannerId(bannerColor);
  return BANNER_PRESETS.find((p) => p.id === id) ?? BANNER_PRESETS[0];
}

export function getBannerGradientClass(bannerColor?: number | string | null): string {
  return getBannerPreset(bannerColor).gradientClass;
}
