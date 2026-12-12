import { getSupabaseClient, isSupabaseConfigured } from './supabaseClient';

export const appealService = {
  async submitAppeal(reason: string): Promise<void> {
    if (!isSupabaseConfigured) {
      throw new Error('Сервіс тимчасово недоступний.');
    }

    const trimmed = reason.trim();
    if (trimmed.length < 5 || trimmed.length > 1000) {
      throw new Error('Опишіть ситуацію (від 5 до 1000 символів).');
    }

    const supabase = getSupabaseClient();
    const { data, error } = await supabase.auth.getSession();
    const accessToken = data.session?.access_token;

    if (error || !accessToken) {
      throw new Error('Потрібна авторизація. Оновіть сторінку та спробуйте знову.');
    }

    const res = await fetch('/api/appeal', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${accessToken}`,
      },
      body: JSON.stringify({ reason: trimmed }),
    });

    const payload = (await res.json().catch(() => ({}))) as {
      ok?: boolean;
      error?: string;
    };

    if (!res.ok || !payload.ok) {
      throw new Error(
        payload.error || 'Не вдалося надіслати апеляцію. Спробуйте пізніше.'
      );
    }
  },
};
