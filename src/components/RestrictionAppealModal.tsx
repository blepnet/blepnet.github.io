import { Ban, CheckCircle2, Loader2, Send, VolumeX, X } from 'lucide-react';
import React, { useEffect, useState } from 'react';
import { appealService } from '../services/appealService';
import type { Profile } from '../types';
import {
  formatExactDateUk,
  isProfileBanned,
  isProfileMuted,
} from '../utils/textHelpers';

interface RestrictionAppealModalProps {
  open: boolean;
  profile: Profile | null;
  actionLabel?: string | null;
  onClose: () => void;
}

export const RestrictionAppealModal: React.FC<RestrictionAppealModalProps> = ({
  open,
  profile,
  actionLabel,
  onClose,
}) => {
  const [reason, setReason] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [sent, setSent] = useState(false);
  const [showForm, setShowForm] = useState(false);

  useEffect(() => {
    if (!open) return;
    setError(null);
    setSent(false);
    setShowForm(false);
  }, [open, actionLabel]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  if (!open || !profile) return null;

  const banned = isProfileBanned(profile);
  const muted = !banned && isProfileMuted(profile);
  if (!banned && !muted) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting) return;
    setError(null);
    setSubmitting(true);
    try {
      await appealService.submitAppeal(reason);
      setSent(true);
      setReason('');
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Не вдалося надіслати апеляцію.'
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-sm flex items-center justify-center p-4 animate-modal-backdrop"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="restriction-modal-title"
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-md bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 shadow-2xl animate-modal-enter"
      >
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <div
              className={`w-10 h-10 rounded-full flex items-center justify-center shrink-0 ${
                banned
                  ? 'bg-rose-100 dark:bg-rose-950/60 text-rose-600 dark:text-rose-400'
                  : 'bg-amber-100 dark:bg-amber-950/60 text-amber-600 dark:text-amber-400'
              }`}
            >
              {banned ? (
                <Ban className="w-5 h-5" />
              ) : (
                <VolumeX className="w-5 h-5" />
              )}
            </div>
            <div className="min-w-0">
              <h2
                id="restriction-modal-title"
                className="text-base font-bold text-slate-900 dark:text-slate-100"
              >
                {banned
                  ? 'Ваш акаунт заблоковано'
                  : 'Ваш акаунт тимчасово у муті'}
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 truncate">
                @{profile.username}
                {muted && profile.muted_until
                  ? ` · до ${formatExactDateUk(profile.muted_until)}`
                  : ''}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Закрити"
            className="min-h-[36px] min-w-[36px] rounded-full hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center justify-center text-slate-500 cursor-pointer shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="mt-4 rounded-xl bg-slate-50 dark:bg-slate-950/70 border border-slate-200/80 dark:border-slate-800 p-3.5 text-xs leading-relaxed text-slate-600 dark:text-slate-300 space-y-1.5">
          {actionLabel && (
            <p className="font-semibold text-slate-800 dark:text-slate-100">
              Дія «{actionLabel}» наразі недоступна.
            </p>
          )}
          <p>
            {banned
              ? 'Ваш акаунт переведено в режим «тільки читання»: ви можете переглядати стрічку, профілі та читати повідомлення, але публікація, лайки, коментарі, історії та надсилання повідомлень вимкнені.'
              : `На час дії муту створення постів, коментарів, історій та надсилання повідомлень обмежено${
                  profile.muted_until
                    ? ` до ${formatExactDateUk(profile.muted_until)}`
                    : ''
                }.`}
          </p>
        </div>

        {sent ? (
          <div className="mt-4 rounded-xl border border-emerald-200 dark:border-emerald-900/70 bg-emerald-50 dark:bg-emerald-950/30 p-3.5 flex items-start gap-2.5 text-xs text-emerald-800 dark:text-emerald-200 animate-pop">
            <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" />
            <div>
              <p className="font-bold">Апеляцію надіслано</p>
              <p className="mt-0.5 text-emerald-700 dark:text-emerald-300">
                Вашу заявку разом із даними профілю передано на розгляд
                адміністрації. Очікуйте на рішення.
              </p>
            </div>
          </div>
        ) : showForm ? (
          <form onSubmit={handleSubmit} className="mt-4 space-y-3 animate-slide-up">
            <div>
              <div className="flex items-center justify-between mb-1">
                <label className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                  Пояснення до апеляції
                </label>
                <span className="text-[11px] font-mono tabular-nums text-slate-400">
                  {reason.length}/1000
                </span>
              </div>
              <textarea
                rows={3}
                maxLength={1000}
                required
                autoFocus
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                placeholder="Коротко опишіть ситуацію або чому обмеження варто зняти..."
                className="w-full px-3 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:border-sky-500 resize-none"
              />
            </div>

            {error && (
              <p className="text-xs font-medium text-rose-600 dark:text-rose-400 bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-900/60 rounded-xl px-3 py-2">
                {error}
              </p>
            )}

            <div className="flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => {
                  setShowForm(false);
                  setError(null);
                }}
                className="px-3.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
              >
                Скасувати
              </button>
              <button
                type="submit"
                disabled={submitting || reason.trim().length < 5}
                className="px-4 py-2 rounded-xl bg-sky-500 hover:bg-sky-600 text-white text-xs font-semibold flex items-center gap-1.5 transition-colors disabled:opacity-50 cursor-pointer"
              >
                {submitting ? (
                  <>
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    <span>Надсилання...</span>
                  </>
                ) : (
                  <>
                    <Send className="w-3.5 h-3.5" />
                    <span>Надіслати апеляцію</span>
                  </>
                )}
              </button>
            </div>
          </form>
        ) : null}

        <div className="mt-4 flex items-center justify-end gap-2">
          {!showForm && !sent && (
            <button
              type="button"
              onClick={() => setShowForm(true)}
              className="flex-1 py-2.5 px-4 rounded-xl bg-sky-500 hover:bg-sky-600 text-white text-xs font-bold transition-colors cursor-pointer"
            >
              Подати апеляцію
            </button>
          )}
          <button
            type="button"
            onClick={onClose}
            className="py-2.5 px-4 rounded-xl border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 text-xs font-semibold text-slate-700 dark:text-slate-300 transition-colors cursor-pointer"
          >
            Закрити
          </button>
        </div>
      </div>
    </div>
  );
};
