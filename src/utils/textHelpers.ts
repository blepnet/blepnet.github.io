import type { Profile } from '../types';

export const DEFAULT_BANNER_URL = `${import.meta.env.BASE_URL}src/assets/images/default_profile_banner_1796853146963.jpg`;

const HASHTAG_REGEX = /#([a-zA-Zа-яА-ЯіїєґІЇЄҐ0-9_]{2,40})/g;
export const USERNAME_MIN_LENGTH = 3;
export const USERNAME_MAX_LENGTH = 20;
export const DISPLAY_NAME_MAX_LENGTH = 20;
const USERNAME_REGEX = /^[a-z0-9._-]{3,20}$/;

const UK_MONTHS_GENITIVE = [
  'січня',
  'лютого',
  'березня',
  'квітня',
  'травня',
  'червня',
  'липня',
  'серпня',
  'вересня',
  'жовтня',
  'листопада',
  'грудня',
];

export function extractHashtags(text: string): string[] {
  const matches = text.matchAll(HASHTAG_REGEX);
  const set = new Set<string>();
  for (const match of matches) {
    if (match[1]) {
      set.add(match[1].toLowerCase());
    }
  }
  return Array.from(set);
}

export function normalizeUsername(raw: string): string {
  return raw.trim().replace(/^@+/, '').toLowerCase();
}

export function sanitizeUsernameInput(raw: string): string {
  return raw.replace(/[^a-zA-Z0-9._-]/g, '').slice(0, USERNAME_MAX_LENGTH);
}

export function isValidUsername(username: string): boolean {
  return USERNAME_REGEX.test(normalizeUsername(username));
}

export function sanitizeExternalUrl(rawUrl: string): string | null {
  const trimmed = rawUrl.trim();
  if (!trimmed) return null;
  const candidate = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
  try {
    const parsed = new URL(candidate);
    if (parsed.protocol === 'http:' || parsed.protocol === 'https:') {
      return parsed.toString();
    }
    return null;
  } catch {
    return null;
  }
}

export function formatBirthdayUk(birthday?: string | null): string {
  if (!birthday) return '';
  const match = /^(\d{4}|--)-(\d{2})-(\d{2})$/.exec(birthday.trim());
  if (!match) return '';

  const [, rawYear, rawMonth, rawDay] = match;
  const monthIdx = Number.parseInt(rawMonth, 10) - 1;
  const day = Number.parseInt(rawDay, 10);
  const monthName = UK_MONTHS_GENITIVE[monthIdx];
  if (!monthName || Number.isNaN(day) || day < 1 || day > 31) return '';

  if (rawYear === '--' || rawYear === '0004') {
    return `${day} ${monthName}`;
  }
  return `${day} ${monthName} ${rawYear} р.`;
}

export function formatRelativeTimeUk(isoDate: string): string {
  const date = new Date(isoDate);
  const diffMs = Date.now() - date.getTime();
  const diffSec = Math.max(0, Math.floor(diffMs / 1000));

  if (diffSec < 45) return 'щойно';
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin} хв`;
  const diffHours = Math.floor(diffMin / 60);
  if (diffHours < 24) return `${diffHours} год`;
  const diffDays = Math.floor(diffHours / 24);
  if (diffDays < 7) return `${diffDays} дн`;

  return date.toLocaleDateString('uk-UA', {
    day: 'numeric',
    month: 'short',
    year: date.getFullYear() !== new Date().getFullYear() ? 'numeric' : undefined,
  });
}

export function formatExactDateUk(isoDate: string): string {
  return new Date(isoDate).toLocaleString('uk-UA', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function isProfileMuted(profile: Profile | null): boolean {
  if (!profile) return false;
  if (profile.status !== 'muted') return false;
  if (!profile.muted_until) return true;
  return new Date(profile.muted_until).getTime() > Date.now();
}

export function isProfileBanned(profile: Profile | null): boolean {
  return profile?.status === 'banned';
}

export function canUserWrite(profile: Profile | null): boolean {
  if (!profile) return false;
  return !isProfileBanned(profile) && !isProfileMuted(profile);
}

export function canUserInteract(profile: Profile | null): boolean {
  if (!profile) return false;
  return !isProfileBanned(profile);
}

export function getRoleLabelUk(role: Profile['role']): string {
  switch (role) {
    case 'owner':
      return 'Власник';
    case 'moderator':
      return 'Модератор';
    default:
      return 'Учасник';
  }
}
