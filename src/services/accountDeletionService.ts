import { getSupabaseClient, isSupabaseConfigured } from './supabaseClient';

export const accountDeletionService = {
  async deleteAccount(confirmUsername: string): Promise<void> {
    if (!isSupabaseConfigured) {
      throw new Error('Supabase не налаштовано.');
    }

    const supabase = getSupabaseClient();
    const { data: sessionData } = await supabase.auth.getSession();
    const token = sessionData?.session?.access_token;
    if (!token) {
      throw new Error('Потрібно увійти в акаунт, щоб видалити його.');
    }

    const response = await fetch('/api/account/delete', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({
        confirmedSteps: 3,
        confirmUsername,
      }),
    });

    const data = (await response.json().catch(() => ({}))) as {
      ok?: boolean;
      error?: string;
    };

    if (!response.ok || !data.ok) {
      throw new Error(data.error || 'Не вдалося видалити акаунт.');
    }

    await supabase.auth.signOut({ scope: 'local' }).catch(() => {});
  },
};
