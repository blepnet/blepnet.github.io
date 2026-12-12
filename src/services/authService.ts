import type { Profile, ProfileLink } from '../types';
import { resolveBannerId } from '../utils/bannerPresets';
import {
  DISPLAY_NAME_MAX_LENGTH,
  isValidUsername,
  normalizeUsername,
  sanitizeExternalUrl,
} from '../utils/textHelpers';
import { restrictionService } from './restrictionService';
import { storageService } from './storageService';
import { getSupabaseClient, isSupabaseConfigured } from './supabaseClient';

export interface AuthSessionResult {
  userId: string | null;
  profile: Profile | null;
}

export interface OnboardingPayload {
  username: string;
  display_name: string;
  avatarFile?: File | null;
  banner_color: number | string;
  bio: string;
  links: ProfileLink[];
  birthday: string | null;
  interests: string[];
}

function getAuthRedirectUrl(): string {
  const base = import.meta.env.BASE_URL || '/';
  const normalized = base.startsWith('/') ? base : '/';
  return `${window.location.origin}${normalized}`;
}

function normalizeProfile(row: Profile | null): Profile | null {
  if (!row) return null;
  return {
    ...row,
    banner_color: resolveBannerId(row.banner_color),
  };
}

export const authService = {
  async getCurrentSession(): Promise<AuthSessionResult> {
    if (!isSupabaseConfigured) {
      return { userId: null, profile: null };
    }

    const supabase = getSupabaseClient();
    const { data, error } = await supabase.auth.getSession();
    if (error || !data.session?.user) {
      return { userId: null, profile: null };
    }
    const userId = data.session.user.id;
    const profile = await this.fetchProfileById(userId);
    return { userId, profile };
  },

  async fetchProfileById(userId: string): Promise<Profile | null> {
    if (!isSupabaseConfigured) return null;

    const supabase = getSupabaseClient();
    const { data, error } = await supabase
      .from('profiles')
      .select('*')
      .eq('id', userId)
      .maybeSingle();

    if (error) {
      throw new Error(error.message);
    }
    const normalized = normalizeProfile(data as Profile | null);
    if (!normalized) return null;
    return restrictionService.attachRestriction(normalized);
  },

  onAuthStateChange(callback: (session: AuthSessionResult) => void): () => void {
    if (!isSupabaseConfigured) {
      return () => {};
    }

    const supabase = getSupabaseClient();
    const { data } = supabase.auth.onAuthStateChange(async (_event, session) => {
      if (!session?.user) {
        callback({ userId: null, profile: null });
        return;
      }
      try {
        const profile = await authService.fetchProfileById(session.user.id);
        callback({ userId: session.user.id, profile });
      } catch {
        callback({ userId: session.user.id, profile: null });
      }
    });

    return () => {
      data.subscription.unsubscribe();
    };
  },

  async signInWithEmail(
    email: string,
    password: string,
    captchaToken?: string
  ): Promise<AuthSessionResult> {
    if (!isSupabaseConfigured) {
      throw new Error('Сервіс авторизації тимчасово недоступний.');
    }

    const supabase = getSupabaseClient();
    const { data, error } = await supabase.auth.signInWithPassword({
      email: email.trim(),
      password,
      options: captchaToken ? { captchaToken } : undefined,
    });
    if (error) {
      throw new Error(translateAuthError(error.message));
    }
    const profile = data.user ? await this.fetchProfileById(data.user.id) : null;
    return { userId: data.user?.id ?? null, profile };
  },

  async signUpWithEmail(params: {
    email: string;
    password: string;
    captchaToken?: string;
  }): Promise<{ needsEmailConfirmation: boolean; session: AuthSessionResult }> {
    if (!isSupabaseConfigured) {
      throw new Error('Сервіс реєстрації тимчасово недоступний.');
    }

    const supabase = getSupabaseClient();
    const { data, error } = await supabase.auth.signUp({
      email: params.email.trim(),
      password: params.password,
      options: {
        emailRedirectTo: getAuthRedirectUrl(),
        ...(params.captchaToken ? { captchaToken: params.captchaToken } : {}),
      },
    });
    if (error) {
      throw new Error(translateAuthError(error.message));
    }

    if (!data.session) {
      return {
        needsEmailConfirmation: true,
        session: { userId: null, profile: null },
      };
    }

    // Чекаємо трохи, поки тригер handle_new_user створить запис у profiles
    let profile = await this.fetchProfileById(data.session.user.id);
    if (!profile) {
      await new Promise((r) => setTimeout(r, 350));
      profile = await this.fetchProfileById(data.session.user.id);
    }

    return {
      needsEmailConfirmation: false,
      session: { userId: data.session.user.id, profile },
    };
  },

  async signInWithGoogle(): Promise<void> {
    if (!isSupabaseConfigured) {
      throw new Error('Сервіс авторизації тимчасово недоступний.');
    }

    const supabase = getSupabaseClient();
    const { error } = await supabase.auth.signInWithOAuth({
      provider: 'google',
      options: {
        redirectTo: getAuthRedirectUrl(),
      },
    });
    if (error) {
      throw new Error(translateAuthError(error.message));
    }
  },

  async completeOnboarding(
    userId: string,
    payload: OnboardingPayload
  ): Promise<Profile> {
    const cleanUsername = normalizeUsername(payload.username);
    if (!isValidUsername(cleanUsername)) {
      throw new Error(
        'Нікнейм має містити 3–20 символів: латинські літери (a-z, A-Z), цифри, «-», «_» або «.».'
      );
    }

    const cleanDisplay = payload.display_name.trim();
    if (!cleanDisplay || cleanDisplay.length > DISPLAY_NAME_MAX_LENGTH) {
      throw new Error(
        `Вкажіть коректне відображуване ім’я (1–${DISPLAY_NAME_MAX_LENGTH} символів).`
      );
    }

    const cleanBio = payload.bio.trim().slice(0, 200);
    const cleanLinks = payload.links
      .map((l) => {
        const safeUrl = sanitizeExternalUrl(l.url);
        const label = l.label.trim().slice(0, 30);
        if (!safeUrl || !label) return null;
        return { label, url: safeUrl };
      })
      .filter((x): x is ProfileLink => x !== null)
      .slice(0, 5);

    const cleanInterests = Array.from(
      new Set(
        payload.interests
          .map((i) => i.trim().toLowerCase().replace(/^#/, ''))
          .filter(Boolean)
      )
    ).slice(0, 12);

    const supabase = getSupabaseClient();

    const { data: existing } = await supabase
      .from('profiles')
      .select('id')
      .eq('username', cleanUsername)
      .neq('id', userId)
      .maybeSingle();

    if (existing) {
      throw new Error('Цей нікнейм уже зайнятий.');
    }

    let uploadedAvatarUrl: string | undefined;
    if (payload.avatarFile) {
      const uploaded = await storageService.uploadImage(
        'avatars',
        userId,
        payload.avatarFile,
        512
      );
      uploadedAvatarUrl = uploaded.url;
    }

    const numericBannerId = resolveBannerId(payload.banner_color);
    const updateData: Record<string, unknown> = {
      username: cleanUsername,
      display_name: cleanDisplay,
      banner_color: numericBannerId,
      bio: cleanBio,
      links: cleanLinks,
      birthday: payload.birthday ? payload.birthday : null,
      interests: cleanInterests,
      onboarding_completed: true,
    };

    if (uploadedAvatarUrl) {
      updateData.avatar_url = uploadedAvatarUrl;
    }

    let { data, error } = await supabase
      .from('profiles')
      .update(updateData)
      .eq('id', userId)
      .select('*')
      .single();

    if (
      error &&
      typeof payload.birthday === 'string' &&
      payload.birthday.startsWith('--') &&
      /date|invalid input syntax/i.test(error.message)
    ) {
      const retryData = {
        ...updateData,
        birthday: payload.birthday.replace(/^--/, '0004-'),
      };
      const retry = await supabase
        .from('profiles')
        .update(retryData)
        .eq('id', userId)
        .select('*')
        .single();
      data = retry.data;
      error = retry.error;
    }

    if (error) {
      if (/operator does not exist.*text\s*<\s*integer/i.test(error.message)) {
        throw new Error(
          'База даних потребує оновлення схеми (profiles.banner_color). Виконайте оновлений SQL-скрипт supabase/schema.sql у Supabase SQL Editor.'
        );
      }
      throw new Error(error.message);
    }
    return restrictionService.attachRestriction(normalizeProfile(data as Profile)!);
  },

  async getCurrentAuthEmail(): Promise<string | null> {
    if (!isSupabaseConfigured) return null;
    const supabase = getSupabaseClient();
    const { data } = await supabase.auth.getUser();
    return data.user?.email ?? null;
  },

  async updatePassword(newPassword: string): Promise<void> {
    if (!isSupabaseConfigured) {
      throw new Error('Сервіс авторизації тимчасово недоступний.');
    }
    if (newPassword.length < 6) {
      throw new Error('Пароль має містити щонайменше 6 символів.');
    }
    const supabase = getSupabaseClient();
    const { error } = await supabase.auth.updateUser({
      password: newPassword,
    });
    if (error) {
      throw new Error(translateAuthError(error.message));
    }
  },

  async signOut(): Promise<void> {
    if (!isSupabaseConfigured) return;

    const supabase = getSupabaseClient();
    const { error } = await supabase.auth.signOut();
    if (error) {
      await supabase.auth.signOut({ scope: 'local' }).catch(() => {});
    }
  },
};

function translateAuthError(message: string): string {
  const lower = message.toLowerCase();
  if (lower.includes('captcha')) {
    return 'Помилка перевірки hCaptcha. Пройдіть каптчу ще раз.';
  }
  if (lower.includes('invalid login credentials')) {
    return 'Невірний email або пароль.';
  }
  if (lower.includes('already registered')) {
    return 'Користувач із таким email уже зареєстрований.';
  }
  if (lower.includes('password should be at least')) {
    return 'Пароль має містити щонайменше 6 символів.';
  }
  if (lower.includes('email not confirmed')) {
    return 'Підтвердіть email через лист у вашій пошті.';
  }
  return message;
}
