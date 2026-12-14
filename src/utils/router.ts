import type { SettingsSection } from '../components/SettingsView';

export type AppRoute =
  | { type: 'feed' }
  | { type: 'explore' }
  | { type: 'notifications' }
  | { type: 'messages'; conversationId?: string | null }
  | { type: 'profile'; username: string }
  | { type: 'post'; postId: string }
  | { type: 'settings'; section?: SettingsSection | null }
  | { type: 'moderation' }
  | { type: 'addstickers'; slug: string };

const VALID_SETTINGS_SECTIONS = new Set<SettingsSection>([
  'account',
  'privacy',
  'appearance',
  'rules',
]);

export function getBasePrefix(): string {
  const raw = import.meta.env.BASE_URL || '/';
  if (raw === '/' || raw === './' || raw === '.') return '';
  return raw.endsWith('/') ? raw.slice(0, -1) : raw;
}

export function stripBasePrefix(pathname: string): string {
  const prefix = getBasePrefix();
  if (prefix && pathname.startsWith(prefix)) {
    const rest = pathname.slice(prefix.length);
    return rest.startsWith('/') ? rest : `/${rest}`;
  }
  return pathname.startsWith('/') ? pathname : `/${pathname}`;
}

export function parsePathnameToRoute(pathname: string): AppRoute {
  const rel = stripBasePrefix(pathname).replace(/\/+$/, '') || '/';
  const segments = rel.split('/').filter(Boolean);

  if (segments.length === 0) {
    return { type: 'feed' };
  }

  const first = segments[0].toLowerCase();

  if (first === 'addstickers' && segments[1]) {
    const rawSlug = decodeURIComponent(segments[1]).trim().toLowerCase();
    if (rawSlug) {
      return { type: 'addstickers', slug: rawSlug };
    }
  }

  if (first === 'settings') {
    const sub = segments[1]?.toLowerCase() as SettingsSection | undefined;
    return {
      type: 'settings',
      section: sub && VALID_SETTINGS_SECTIONS.has(sub) ? sub : null,
    };
  }

  if (first === 'profile' && segments[1]) {
    const rawUser = decodeURIComponent(segments[1]);
    const cleanUsername = rawUser.replace(/^@/, '').trim().toLowerCase();
    if (cleanUsername) {
      return { type: 'profile', username: cleanUsername };
    }
  }

  if (first === 'post' && segments[1]) {
    const postId = decodeURIComponent(segments[1]).trim();
    if (postId) {
      return { type: 'post', postId };
    }
  }

  if (first === 'explore') {
    return { type: 'explore' };
  }

  if (first === 'notifications') {
    return { type: 'notifications' };
  }

  if (first === 'messages') {
    const convId = segments[1] ? decodeURIComponent(segments[1]) : null;
    return { type: 'messages', conversationId: convId };
  }

  if (first === 'moderation') {
    return { type: 'moderation' };
  }

  // Підтримка прямого шляху /@username
  if (segments[0].startsWith('@') && segments[0].length > 1) {
    const cleanUsername = decodeURIComponent(segments[0])
      .replace(/^@/, '')
      .trim()
      .toLowerCase();
    if (cleanUsername) {
      return { type: 'profile', username: cleanUsername };
    }
  }

  return { type: 'feed' };
}

export function routeToUrlPath(route: AppRoute): string {
  const prefix = getBasePrefix();
  switch (route.type) {
    case 'feed':
      return `${prefix}/`;
    case 'explore':
      return `${prefix}/explore`;
    case 'notifications':
      return `${prefix}/notifications`;
    case 'messages':
      return route.conversationId
        ? `${prefix}/messages/${encodeURIComponent(route.conversationId)}`
        : `${prefix}/messages`;
    case 'profile':
      return `${prefix}/profile/@${encodeURIComponent(
        route.username.replace(/^@/, '').toLowerCase()
      )}`;
    case 'post':
      return `${prefix}/post/${encodeURIComponent(route.postId)}`;
    case 'settings':
      return route.section
        ? `${prefix}/settings/${route.section}`
        : `${prefix}/settings`;
    case 'moderation':
      return `${prefix}/moderation`;
    case 'addstickers':
      return `${prefix}/addstickers/${encodeURIComponent(
        route.slug.trim().toLowerCase()
      )}`;
  }
}

export function buildPostShareUrl(postId: string): string {
  const path = routeToUrlPath({ type: 'post', postId });
  if (typeof window === 'undefined') return path;
  return `${window.location.origin}${path}`;
}

export function buildStickerPackShareUrl(slug: string): string {
  const path = routeToUrlPath({ type: 'addstickers', slug });
  if (typeof window === 'undefined') return path;
  return `${window.location.origin}${path}`;
}

export function isSameRoute(a: AppRoute, b: AppRoute): boolean {
  if (a.type !== b.type) return false;
  switch (a.type) {
    case 'profile':
      return b.type === 'profile' && a.username === b.username;
    case 'post':
      return b.type === 'post' && a.postId === b.postId;
    case 'settings':
      return (
        b.type === 'settings' && (a.section ?? null) === (b.section ?? null)
      );
    case 'messages':
      return (
        b.type === 'messages' &&
        (a.conversationId ?? null) === (b.conversationId ?? null)
      );
    case 'addstickers':
      return b.type === 'addstickers' && a.slug === b.slug;
    default:
      return true;
  }
}
