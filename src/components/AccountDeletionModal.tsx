import { AlertTriangle, CheckCircle2, ShieldAlert, Trash2, X } from 'lucide-react';
import React, { useEffect, useState } from 'react';
import { accountDeletionService } from '../services/accountDeletionService';
import type { Profile } from '../types';

interface AccountDeletionModalProps {
  open: boolean;
  currentUser: Profile;
  onClose: () => void;
  onDeleted: () => void;
}

export const AccountDeletionModal: React.FC<AccountDeletionModalProps> = ({
  open,
  currentUser,
  onClose,
  onDeleted,
}) => {
  const [step, setStep] = useState<1 | 2 | 3>(1);
  const [understoodLoss, setUnderstoodLoss] = useState(false);
  const [confirmUsername, setConfirmUsername] = useState('');
  const [deleting, setDeleting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setStep(1);
    setUnderstoodLoss(false);
    setConfirmUsername('');
    setDeleting(false);
    setError(null);
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !deleting) {
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, deleting, onClose]);

  if (!open) return null;

  const cleanEnteredUsername = confirmUsername
    .trim()
    .replace(/^@+/, '')
    .toLowerCase();
  const usernameMatches =
    cleanEnteredUsername === currentUser.username.toLowerCase();

  const handleFinalDelete = async (e: React.FormEvent) => {
    e.preventDefault();
    if (step !== 3 || !usernameMatches || deleting) return;

    setDeleting(true);
    setError(null);
    try {
      await accountDeletionService.deleteAccount(cleanEnteredUsername);
      onClose();
      onDeleted();
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Не вдалося видалити акаунт.'
      );
      setDeleting(false);
    }
  };

  return (
    <div
      className="animate-modal-backdrop fixed inset-0 z-50 bg-slate-950/65 backdrop-blur-sm flex items-center justify-center p-4"
      onClick={() => {
        if (!deleting) onClose();
      }}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="animate-modal-enter w-full max-w-md bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl shadow-2xl overflow-hidden"
      >
        <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-rose-50 dark:bg-rose-950/50 text-rose-600 dark:text-rose-400 flex items-center justify-center shrink-0">
              <Trash2 className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <h2 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                Видалення акаунта
              </h2>
              <p className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                Підтвердження {step} з 3
              </p>
            </div>
          </div>

          <button
            type="button"
            disabled={deleting}
            onClick={onClose}
            aria-label="Закрити"
            className="min-h-[34px] min-w-[34px] rounded-full hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center justify-center text-slate-500 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Індикатор 3 кроків */}
        <div className="px-5 pt-3 flex gap-1.5">
          {[1, 2, 3].map((idx) => (
            <div
              key={idx}
              className={`h-1.5 flex-1 rounded-full transition-colors ${
                idx <= step
                  ? 'bg-rose-500'
                  : 'bg-slate-200 dark:bg-slate-800'
              }`}
            />
          ))}
        </div>

        {/* КРОК 1 */}
        {step === 1 && (
          <div className="p-5 space-y-4">
            <div className="rounded-xl bg-rose-50 dark:bg-rose-950/35 border border-rose-200 dark:border-rose-900/60 p-3.5 flex gap-3">
              <AlertTriangle className="w-5 h-5 text-rose-600 dark:text-rose-400 shrink-0 mt-0.5" />
              <div className="text-xs text-rose-900 dark:text-rose-200 space-y-1.5 leading-relaxed">
                <p className="font-bold">
                  Ви дійсно хочете видалити акаунт @{currentUser.username}?
                </p>
                <p>
                  Буде назавжди видалено ваш профіль, обліковий запис, усі
                  публікації, історії, коментарі, лайки, підписки, повідомлення
                  та медіафайли.
                </p>
              </div>
            </div>

            <div className="flex items-center justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={onClose}
                className="px-4 py-2 rounded-xl border border-slate-300 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 text-xs font-semibold text-slate-700 dark:text-slate-300 cursor-pointer"
              >
                Скасувати
              </button>
              <button
                type="button"
                onClick={() => setStep(2)}
                className="px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-semibold cursor-pointer"
              >
                Так, продовжити (1/3)
              </button>
            </div>
          </div>
        )}

        {/* КРОК 2 */}
        {step === 2 && (
          <div className="p-5 space-y-4">
            <div className="rounded-xl bg-amber-50 dark:bg-amber-950/35 border border-amber-200 dark:border-amber-900/60 p-3.5 flex gap-3">
              <ShieldAlert className="w-5 h-5 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
              <div className="text-xs text-amber-900 dark:text-amber-200 space-y-1 leading-relaxed">
                <p className="font-bold">Дія виконається миттєво</p>
                <p>
                  Одразу після 3-го підтвердження акаунт буде остаточно
                  видалено без можливості відновлення. Перевірки чи затримки не
                  буде.
                </p>
              </div>
            </div>

            <label className="flex items-start gap-2.5 text-xs text-slate-700 dark:text-slate-300 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={understoodLoss}
                onChange={(e) => setUnderstoodLoss(e.target.checked)}
                className="mt-0.5 rounded border-slate-300 text-rose-600 focus:ring-rose-500 cursor-pointer"
              />
              <span>
                Я розумію, що акаунт, усі дані та завантажені медіафайли буде
                миттєво й безповоротно видалено.
              </span>
            </label>

            <div className="flex items-center justify-between gap-2 pt-1">
              <button
                type="button"
                onClick={() => setStep(1)}
                className="px-3.5 py-2 rounded-xl border border-slate-300 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 text-xs font-semibold text-slate-700 dark:text-slate-300 cursor-pointer"
              >
                Назад
              </button>
              <button
                type="button"
                disabled={!understoodLoss}
                onClick={() => setStep(3)}
                className="px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-semibold disabled:opacity-45 disabled:cursor-not-allowed cursor-pointer"
              >
                Підтвердити (2/3)
              </button>
            </div>
          </div>
        )}

        {/* КРОК 3 */}
        {step === 3 && (
          <form onSubmit={handleFinalDelete} className="p-5 space-y-4">
            <div className="space-y-2">
              <p className="text-xs font-semibold text-slate-800 dark:text-slate-200 flex items-center gap-1.5">
                <CheckCircle2 className="w-4 h-4 text-rose-500 shrink-0" />
                <span>Фінальне підтвердження</span>
              </p>
              <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                Щоб миттєво й остаточно видалити акаунт, введіть ваш нікнейм{' '}
                <span className="font-bold text-slate-900 dark:text-slate-100">
                  @{currentUser.username}
                </span>
                :
              </p>
              <input
                type="text"
                autoFocus
                disabled={deleting}
                value={confirmUsername}
                onChange={(e) => {
                  setConfirmUsername(e.target.value);
                  setError(null);
                }}
                placeholder={`@${currentUser.username}`}
                className="w-full px-3 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:border-rose-500"
              />
            </div>

            {error && (
              <p className="text-xs font-medium text-rose-600 dark:text-rose-400">
                {error}
              </p>
            )}

            <div className="flex items-center justify-between gap-2 pt-1">
              <button
                type="button"
                disabled={deleting}
                onClick={() => setStep(2)}
                className="px-3.5 py-2 rounded-xl border border-slate-300 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 text-xs font-semibold text-slate-700 dark:text-slate-300 cursor-pointer"
              >
                Назад
              </button>
              <button
                type="submit"
                disabled={!usernameMatches || deleting}
                className="px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-semibold disabled:opacity-45 disabled:cursor-not-allowed cursor-pointer"
              >
                {deleting
                  ? 'Видалення акаунта...'
                  : 'Видалити назавжди (3/3)'}
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
};
