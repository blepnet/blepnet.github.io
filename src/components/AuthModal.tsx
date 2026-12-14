import { ShieldCheck, X } from 'lucide-react';
import React, { useState } from 'react';
import { authService } from '../services/authService';
import type { Profile } from '../types';
import { HCaptchaWidget } from './HCaptchaWidget';
import { RulesModal } from './RulesModal';
import { SiteLogo } from './SiteLogo';

interface AuthPanelProps {
  onSuccess: (profile: Profile | null) => void;
  onClose?: () => void;
  embedded?: boolean;
}

export const AuthFormContent: React.FC<AuthPanelProps> = ({
  onSuccess,
  onClose,
  embedded = false,
}) => {
  const [mode, setMode] = useState<'login' | 'register'>('login');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [infoMessage, setInfoMessage] = useState<string | null>(null);

  const [captchaToken, setCaptchaToken] = useState<string | null>(null);
  const [captchaError, setCaptchaError] = useState<string | null>(null);
  const [captchaResetSignal, setCaptchaResetSignal] = useState(0);
  const [showRules, setShowRules] = useState(false);

  const resetCaptcha = () => {
    setCaptchaResetSignal((s) => s + 1);
    setCaptchaToken(null);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setInfoMessage(null);

    if (!captchaToken) {
      setCaptchaError('Пройдіть перевірку hCaptcha перед входом або реєстрацією.');
      return;
    }

    setCaptchaError(null);
    setLoading(true);
    try {
      if (mode === 'login') {
        const res = await authService.signInWithEmail(
          email,
          password,
          captchaToken
        );
        onSuccess(res.profile);
        onClose?.();
      } else {
        const res = await authService.signUpWithEmail({
          email,
          password,
          captchaToken,
        });
        if (res.needsEmailConfirmation) {
          setInfoMessage(
            'Акаунт створено! Перевірте пошту та підтвердіть email, щоб увійти і завершити налаштування профілю.'
          );
          resetCaptcha();
        } else {
          onSuccess(res.session.profile);
          onClose?.();
        }
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Сталася помилка входу.');
      resetCaptcha();
    } finally {
      setLoading(false);
    }
  };

  const handleGoogle = async () => {
    setError(null);
    if (!captchaToken) {
      setCaptchaError(
        'Спочатку пройдіть перевірку hCaptcha нижче, а потім натисніть вхід через Google.'
      );
      return;
    }
    setCaptchaError(null);
    setLoading(true);
    try {
      await authService.signInWithGoogle();
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Не вдалося увійти через Google.'
      );
      resetCaptcha();
      setLoading(false);
    }
  };

  return (
    <>
      <div
        className={
          embedded
            ? 'w-full max-w-md bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-6 shadow-sm'
            : 'w-full'
        }
      >
        <div className="flex items-center justify-between mb-5">
          <div className="flex items-center gap-2.5">
            <SiteLogo size="md" />
            <div>
              <h2 className="text-xl font-bold text-slate-900 dark:text-slate-100">
                {mode === 'login' ? 'Вхід у BlepNet' : 'Реєстрація у BlepNet'}
              </h2>
              <p className="text-sm text-slate-500 dark:text-slate-400 mt-0.5">
                Українська фуррі-спільнота
              </p>
            </div>
          </div>
          {onClose && (
            <button
              type="button"
              onClick={onClose}
              aria-label="Закрити"
              className="min-h-[40px] min-w-[40px] rounded-full hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center justify-center text-slate-500 cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>
          )}
        </div>

        {/* Перемикач Вхід / Реєстрація */}
        <div className="grid grid-cols-2 gap-1 p-1 bg-slate-100 dark:bg-slate-800/80 rounded-xl mb-5">
          <button
            type="button"
            onClick={() => {
              setMode('login');
              setError(null);
              setInfoMessage(null);
              setCaptchaError(null);
              resetCaptcha();
            }}
            className={`py-2 text-sm font-semibold rounded-lg transition-colors cursor-pointer ${
              mode === 'login'
                ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-sm'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
            }`}
          >
            Увійти
          </button>
          <button
            type="button"
            onClick={() => {
              setMode('register');
              setError(null);
              setInfoMessage(null);
              setCaptchaError(null);
              resetCaptcha();
            }}
            className={`py-2 text-sm font-semibold rounded-lg transition-colors cursor-pointer ${
              mode === 'register'
                ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-sm'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
            }`}
          >
            Створити акаунт
          </button>
        </div>

        <button
          type="button"
          onClick={handleGoogle}
          disabled={loading}
          className="w-full py-2.5 px-4 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 hover:bg-slate-50 dark:hover:bg-slate-700/70 text-sm font-semibold text-slate-800 dark:text-slate-100 flex items-center justify-center gap-2.5 transition-colors cursor-pointer disabled:opacity-50"
        >
          <svg className="w-4 h-4" viewBox="0 0 24 24" aria-hidden="true">
            <path
              fill="#4285F4"
              d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.665-5.17 3.665-9.17Z"
            />
            <path
              fill="#34A853"
              d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.88-3.05c-1.08.72-2.45 1.16-4.05 1.16-3.12 0-5.77-2.11-6.72-4.96H1.29v3.14C3.26 21.3 7.31 24 12 24Z"
            />
            <path
              fill="#FBBC05"
              d="M5.28 14.24c-.24-.72-.38-1.49-.38-2.24s.14-1.52.38-2.24V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.99-3.14Z"
            />
            <path
              fill="#EA4335"
              d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.99 3.14c.95-2.85 3.6-4.96 6.72-4.96Z"
            />
          </svg>
          Продовжити через Google
        </button>

        <div className="relative my-5">
          <div className="absolute inset-0 flex items-center">
            <div className="w-full border-t border-slate-200 dark:border-slate-800" />
          </div>
          <div className="relative flex justify-center text-xs">
            <span className="bg-white dark:bg-slate-900 px-3 text-slate-400">
              або через Email
            </span>
          </div>
        </div>

        <form onSubmit={handleSubmit} className="space-y-3.5">
          <div>
            <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
              Електронна пошта
            </label>
            <input
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="name@example.com"
              className="w-full py-2.5 px-3 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:border-sky-500"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
              Пароль
            </label>
            <input
              type="password"
              required
              minLength={6}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="Щонайменше 6 символів"
              className="w-full py-2.5 px-3 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:border-sky-500"
            />
          </div>

          <HCaptchaWidget
            onTokenChange={(token) => {
              setCaptchaToken(token);
              if (token) setCaptchaError(null);
            }}
            resetSignal={captchaResetSignal}
            errorMessage={captchaError}
          />

          {mode === 'register' && (
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Після реєстрації ви оберете унікальний @нікнейм, аватар, колір
              банеру та інтереси.
            </p>
          )}

          {error && (
            <p className="text-xs font-medium text-rose-600 dark:text-rose-400 bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-900/60 rounded-xl px-3 py-2">
              {error}
            </p>
          )}

          {infoMessage && (
            <p className="text-xs font-medium text-sky-700 dark:text-sky-300 bg-sky-50 dark:bg-sky-950/40 border border-sky-200 dark:border-sky-900/60 rounded-xl px-3 py-2">
              {infoMessage}
            </p>
          )}

          <button
            type="submit"
            disabled={loading}
            className="w-full py-2.5 px-4 rounded-xl bg-sky-500 hover:bg-sky-600 text-white text-sm font-semibold transition-colors cursor-pointer disabled:opacity-50"
          >
            {loading
              ? 'Завантаження...'
              : mode === 'login'
              ? 'Увійти'
              : 'Зареєструватися'}
          </button>
        </form>

        <div className="mt-4 pt-3 border-t border-slate-200 dark:border-slate-800 flex items-center justify-center">
          <button
            type="button"
            onClick={() => setShowRules(true)}
            className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-500 hover:text-sky-600 dark:text-slate-400 dark:hover:text-sky-400 transition-colors cursor-pointer"
          >
            <ShieldCheck className="w-3.5 h-3.5" />
            <span>Правила спільноти BlepNet</span>
          </button>
        </div>
      </div>

      {showRules && <RulesModal onClose={() => setShowRules(false)} />}
    </>
  );
};

interface AuthModalProps {
  onClose: () => void;
  onSuccess: (profile: Profile | null) => void;
}

export const AuthModal: React.FC<AuthModalProps> = ({ onClose, onSuccess }) => {
  return (
    <div
      className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-sm flex items-center justify-center p-4 animate-modal-backdrop"
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-md bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-6 shadow-xl max-h-[90vh] overflow-y-auto animate-modal-enter"
      >
        <AuthFormContent onSuccess={onSuccess} onClose={onClose} />
      </div>
    </div>
  );
};
