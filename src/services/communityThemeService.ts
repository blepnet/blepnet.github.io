import type { CommunityTheme, ThemeBaseMode } from '../types';
import { sanitizeThemeCss } from '../utils/themeEngine';
import { getSupabaseClient, isSupabaseConfigured } from './supabaseClient';

const THEME_BUCKET = 'themes';
const cssCache = new Map<string, string>();
let themesTableMissing = false;

function isMissingCommunityThemesSchema(message: string): boolean {
  const lower = message.toLowerCase();
  return (
    (lower.includes('community_themes') || lower.includes('bucket')) &&
    (lower.includes('does not exist') ||
      lower.includes('schema cache') ||
      lower.includes('not found') ||
      lower.includes('42p01') ||
      lower.includes('pgrst205'))
  );
}

function isAllowedCssUrl(rawUrl: string): boolean {
  try {
    const parsed = new URL(rawUrl, window.location.origin);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
      return false;
    }
    const configuredUrl = (import.meta.env.VITE_SUPABASE_URL as string | undefined)?.trim();
    if (configuredUrl) {
      const supaHost = new URL(configuredUrl).host;
      if (parsed.host === supaHost) return true;
    }
    return parsed.origin === window.location.origin;
  } catch {
    return false;
  }
}

export const communityThemeService = {
  isSchemaUnavailable(): boolean {
    return themesTableMissing;
  },

  async listThemes(): Promise<{ themes: CommunityTheme[]; schemaMissing: boolean }> {
    if (!isSupabaseConfigured) {
      return { themes: [], schemaMissing: false };
    }

    const supabase = getSupabaseClient();
    const { data, error } = await supabase
      .from('community_themes')
      .select(
        'id, name, description, author_name, base_mode, accent_color, css_url, storage_path, created_by, created_at, updated_at'
      )
      .order('created_at', { ascending: false });

    if (error) {
      if (isMissingCommunityThemesSchema(error.message)) {
        themesTableMissing = true;
        return { themes: [], schemaMissing: true };
      }
      throw new Error(`Не вдалося завантажити теми спільноти: ${error.message}`);
    }

    themesTableMissing = false;
    return {
      themes: (data ?? []) as CommunityTheme[],
      schemaMissing: false,
    };
  },

  async fetchThemeCss(theme: Pick<CommunityTheme, 'id' | 'css_url' | 'storage_path'>): Promise<string> {
    const cached = cssCache.get(theme.id);
    if (cached) return cached;

    if (!isSupabaseConfigured) {
      throw new Error('База даних Supabase не налаштована.');
    }

    let cssText: string | null = null;
    const supabase = getSupabaseClient();

    if (theme.storage_path) {
      const { data, error } = await supabase.storage
        .from(THEME_BUCKET)
        .download(theme.storage_path);
      if (!error && data) {
        cssText = await data.text();
      }
    }

    if (cssText === null && theme.css_url && isAllowedCssUrl(theme.css_url)) {
      const res = await fetch(theme.css_url, { cache: 'no-cache' });
      if (!res.ok) {
        throw new Error('Не вдалося завантажити CSS-файл теми.');
      }
      cssText = await res.text();
    }

    if (cssText === null) {
      throw new Error('CSS-файл теми недоступний або пошкоджений.');
    }

    const sanitized = sanitizeThemeCss(cssText);
    if (sanitized.isEmpty) {
      throw new Error('Файл теми не містить коректних CSS-стилів.');
    }

    cssCache.set(theme.id, sanitized.css);
    return sanitized.css;
  },

  async fetchThemeCssById(themeId: string): Promise<{ theme: CommunityTheme; css: string } | null> {
    if (!isSupabaseConfigured || themesTableMissing) return null;
    const supabase = getSupabaseClient();
    const { data, error } = await supabase
      .from('community_themes')
      .select(
        'id, name, description, author_name, base_mode, accent_color, css_url, storage_path, created_by, created_at, updated_at'
      )
      .eq('id', themeId)
      .maybeSingle();

    if (error || !data) return null;
    const theme = data as CommunityTheme;
    const css = await this.fetchThemeCss(theme);
    return { theme, css };
  },

  async uploadTheme(params: {
    userId: string;
    name: string;
    description: string;
    authorName: string;
    baseMode: ThemeBaseMode;
    accentColor: string;
    rawCss: string;
  }): Promise<CommunityTheme> {
    if (!isSupabaseConfigured) {
      throw new Error('Supabase не налаштовано.');
    }

    const sanitized = sanitizeThemeCss(params.rawCss);
    if (sanitized.isEmpty) {
      throw new Error('CSS-файл порожній або містить лише заблоковані правила.');
    }

    const cleanName = params.name.trim().slice(0, 60);
    if (!cleanName) {
      throw new Error('Вкажіть назву теми.');
    }

    const cleanDesc = params.description.trim().slice(0, 160);
    const cleanAuthor = params.authorName.trim().slice(0, 40) || 'BlepNet';
    const cleanAccent = /^#[0-9a-fA-F]{6}$/.test(params.accentColor)
      ? params.accentColor.toUpperCase()
      : '#0EA5E9';

    const slug =
      cleanName
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-+|-+$/g, '')
        .slice(0, 32) || 'theme';

    const storagePath = `${params.userId}/${Date.now()}_${slug}.css`;
    const blob = new Blob([sanitized.css], { type: 'text/css;charset=utf-8' });

    const supabase = getSupabaseClient();
    const { error: uploadErr } = await supabase.storage
      .from(THEME_BUCKET)
      .upload(storagePath, blob, {
        contentType: 'text/css',
        cacheControl: '3600',
        upsert: false,
      });

    if (uploadErr) {
      if (isMissingCommunityThemesSchema(uploadErr.message)) {
        themesTableMissing = true;
        throw new Error(
          'У Supabase ще не створено бакет "themes". Виконайте оновлений supabase/schema.sql у SQL Editor.'
        );
      }
      throw new Error(`Помилка завантаження CSS у Storage: ${uploadErr.message}`);
    }

    const { data: pub } = supabase.storage
      .from(THEME_BUCKET)
      .getPublicUrl(storagePath);

    const { data: inserted, error: insertErr } = await supabase
      .from('community_themes')
      .insert({
        name: cleanName,
        description: cleanDesc,
        author_name: cleanAuthor,
        base_mode: params.baseMode,
        accent_color: cleanAccent,
        css_url: pub.publicUrl,
        storage_path: storagePath,
        created_by: params.userId,
      })
      .select(
        'id, name, description, author_name, base_mode, accent_color, css_url, storage_path, created_by, created_at, updated_at'
      )
      .single();

    if (insertErr || !inserted) {
      // Відкочуємо файл зі Storage, якщо запис у таблицю не вдався
      await supabase.storage.from(THEME_BUCKET).remove([storagePath]).catch(() => {});
      if (insertErr && isMissingCommunityThemesSchema(insertErr.message)) {
        themesTableMissing = true;
        throw new Error(
          'У Supabase ще не створено таблицю "community_themes". Виконайте оновлений supabase/schema.sql у SQL Editor.'
        );
      }
      throw new Error(
        `Не вдалося зберегти тему спільноти: ${insertErr?.message || 'невідома помилка'}`
      );
    }

    const created = inserted as CommunityTheme;
    cssCache.set(created.id, sanitized.css);
    return created;
  },

  async deleteTheme(theme: CommunityTheme): Promise<void> {
    if (!isSupabaseConfigured) return;
    const supabase = getSupabaseClient();

    const { error: delErr } = await supabase
      .from('community_themes')
      .delete()
      .eq('id', theme.id);

    if (delErr) {
      throw new Error(`Не вдалося видалити тему: ${delErr.message}`);
    }

    if (theme.storage_path) {
      await supabase.storage
        .from(THEME_BUCKET)
        .remove([theme.storage_path])
        .catch(() => {});
    }
    cssCache.delete(theme.id);
  },
};
