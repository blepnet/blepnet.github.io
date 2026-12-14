import { Check, Copy, Loader2, Plus, Sparkles, X } from 'lucide-react';
import React, { useCallback, useEffect, useState } from 'react';
import { stickerService } from '../services/stickerService';
import type { Profile, StickerPack } from '../types';
import { buildStickerPackShareUrl } from '../utils/router';

interface StickerPackLinkModalProps {
  slug: string | null;
  currentUser: Profile | null;
  onClose: () => void;
  onRequireAuth: () => void;
  onCollectionChanged?: () => void;
}

export const StickerPackLinkModal: React.FC<StickerPackLinkModalProps> = ({
  slug,
  currentUser,
  onClose,
  onRequireAuth,
  onCollectionChanged,
}) => {
  const [pack, setPack] = useState<StickerPack | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [toggling, setToggling] = useState(false);
  const [copied, setCopied] = useState(false);

  const loadPack = useCallback(async () => {
    if (!slug) {
      setPack(null);
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const res = await stickerService.getPackBySlug(
        slug,
        currentUser?.id ?? null
      );
      setPack(res.pack);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Не вдалося завантажити стікерпак.'
      );
    } finally {
      setLoading(false);
    }
  }, [slug, currentUser?.id]);

  useEffect(() => {
    if (slug) {
      loadPack();
    } else {
      setPack(null);
    }
  }, [slug, loadPack]);

  useEffect(() => {
    if (!slug) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !toggling) onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [slug, toggling, onClose]);

  if (!slug) return null;

  const handleToggle = async () => {
    if (!pack) return;
    if (!currentUser) {
      onRequireAuth();
      return;
    }
    if (pack.is_builtin || !pack.is_published || toggling) return;
    setToggling(true);
    setError(null);
    try {
      if (pack.is_added) {
        await stickerService.removePackFromCollection(currentUser.id, pack.id);
      } else {
        await stickerService.addPackToCollection(currentUser.id, pack.id);
      }
      setPack((prev) =>
        prev ? { ...prev, is_added: !prev.is_added } : prev
      );
      onCollectionChanged?.();
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Не вдалося оновити колекцію.'
      );
    } finally {
      setToggling(false);
    }
  };

  const handleCopy = async () => {
    if (!slug) return;
    const url = buildStickerPackShareUrl(slug);
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      setError(`Скопіюйте посилання: ${url}`);
    }
  };

  return (
    <div
      className="animate-modal-backdrop fixed inset-0 z-[80] bg-slate-950/70 backdrop-blur-sm flex items-center justify-center p-3 sm:p-4"
      onClick={() => {
        if (!toggling) onClose();
      }}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="animate-modal-enter w-full max-w-lg max-h-[86vh] flex flex-col bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl shadow-2xl overflow-hidden"
      >
        {/* Шапка з назвою стікерпака */}
        <div className="px-4 sm:px-5 py-3.5 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 flex items-center justify-center overflow-hidden shrink-0">
              {pack?.cover_url ? (
                <img
                  src={pack.cover_url}
                  alt={pack.name}
                  className="w-8 h-8 object-contain"
                />
              ) : (
                <Sparkles className="w-4 h-4 text-sky-500" />
              )}
            </div>
            <div className="min-w-0">
              <h2 className="text-base font-bold text-slate-900 dark:text-slate-100 truncate">
                {loading ? 'Завантаження пака...' : pack?.name || 'Стікерпак'}
              </h2>
              {pack && (
                <p className="text-xs text-slate-500 dark:text-slate-400 truncate tabular-nums">
                  {pack.stickers.length} стікерів
                  {pack.is_builtin ? ' · Вбудований' : ''}
                  {!pack.is_published ? ' · Чернетка' : ''}
                </p>
              )}
            </div>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={handleCopy}
              title="Скопіювати посилання"
              aria-label="Скопіювати посилання на стікерпак"
              className="min-h-[36px] min-w-[36px] rounded-full hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center justify-center text-slate-500 cursor-pointer"
            >
              {copied ? (
                <Check className="w-4 h-4 text-emerald-500" />
              ) : (
                <Copy className="w-4 h-4" />
              )}
            </button>
            <button
              type="button"
              disabled={toggling}
              onClick={onClose}
              aria-label="Закрити"
              className="min-h-[36px] min-w-[36px] rounded-full hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center justify-center text-slate-500 cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Тіло: сітка 5 стікерів горизонтально */}
        <div className="flex-1 min-h-0 overflow-y-auto p-4 sm:p-5 space-y-4">
          {error && (
            <div className="px-3.5 py-2.5 rounded-xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-900 text-xs text-rose-700 dark:text-rose-300">
              {error}
            </div>
          )}

          {loading ? (
            <div className="py-12 flex items-center justify-center">
              <Loader2 className="w-6 h-6 animate-spin text-sky-500" />
            </div>
          ) : !pack ? (
            <div className="py-8 text-center space-y-2">
              <p className="text-sm font-semibold text-slate-800 dark:text-slate-200">
                Стікерпак не знайдено
              </p>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Можливо, посилання невірне або пак ще не опубліковано.
              </p>
            </div>
          ) : pack.stickers.length === 0 ? (
            <div className="py-8 text-center text-xs text-slate-500 dark:text-slate-400">
              У цьому паку поки немає стікерів.
            </div>
          ) : (
            <div className="grid grid-cols-5 gap-2 sm:gap-2.5">
              {pack.stickers.map((stk) => (
                <div
                  key={stk.id}
                  className="aspect-square rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200/80 dark:border-slate-800 p-1.5 flex items-center justify-center overflow-hidden"
                >
                  <img
                    src={stk.image_url}
                    alt=""
                    loading="lazy"
                    className="w-full h-full object-contain"
                  />
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Футер */}
        <div className="px-4 sm:px-5 py-3.5 border-t border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/50 flex items-center justify-between gap-2 shrink-0">
          <button
            type="button"
            disabled={toggling}
            onClick={onClose}
            className="min-h-[40px] px-4 rounded-xl border border-slate-300 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 text-xs font-semibold text-slate-700 dark:text-slate-200 cursor-pointer"
          >
            Закрити
          </button>

          {pack && !loading && (
            !pack.is_published ? (
              <span className="text-xs font-medium text-amber-600 dark:text-amber-400">
                Приватна чернетка
              </span>
            ) : pack.is_builtin ? (
              <span className="text-xs font-semibold text-sky-600 dark:text-sky-400">
                Вбудований · завжди у пікері
              </span>
            ) : !currentUser ? (
              <button
                type="button"
                onClick={onRequireAuth}
                className="min-h-[40px] px-4 rounded-xl bg-sky-500 hover:bg-sky-600 text-white text-xs font-semibold cursor-pointer"
              >
                Увійти, щоб додати
              </button>
            ) : (
              <button
                type="button"
                disabled={toggling}
                onClick={handleToggle}
                className={`min-h-[40px] px-4 rounded-xl text-xs font-semibold flex items-center gap-1.5 cursor-pointer disabled:opacity-50 ${
                  pack.is_added
                    ? 'border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:border-rose-300 hover:text-rose-600'
                    : 'bg-sky-500 hover:bg-sky-600 text-white'
                }`}
              >
                {toggling ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : pack.is_added ? (
                  <>
                    <Check className="w-3.5 h-3.5 text-emerald-500" />
                    <span>Прибрати з колекції</span>
                  </>
                ) : (
                  <>
                    <Plus className="w-3.5 h-3.5" />
                    <span>Додати стікерпак</span>
                  </>
                )}
              </button>
            )
          )}
        </div>
      </div>
    </div>
  );
};
