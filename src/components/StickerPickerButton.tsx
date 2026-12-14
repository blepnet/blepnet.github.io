import { Loader2, Sticker } from 'lucide-react';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { stickerService } from '../services/stickerService';
import type { StickerPack, StickerSelection } from '../types';

interface StickerPickerButtonProps {
  currentUserId: string | null;
  disabled?: boolean;
  placement?: 'auto' | 'top' | 'bottom';
  refreshToken?: number;
  className?: string;
  onSelectSticker: (sticker: StickerSelection) => void;
  onOpenCatalog: () => void;
}

export const StickerPickerButton: React.FC<StickerPickerButtonProps> = ({
  currentUserId,
  disabled = false,
  placement = 'auto',
  refreshToken = 0,
  className = '',
  onSelectSticker,
  onOpenCatalog,
}) => {
  const [open, setOpen] = useState(false);
  const [packs, setPacks] = useState<StickerPack[]>([]);
  const [activePackId, setActivePackId] = useState<string>('');
  const [loading, setLoading] = useState(false);
  const [coords, setCoords] = useState<{
    top: number;
    left: number;
    openUpward: boolean;
  } | null>(null);

  const buttonRef = useRef<HTMLButtonElement | null>(null);
  const popoverRef = useRef<HTMLDivElement | null>(null);

  const loadPickerPacks = useCallback(async () => {
    setLoading(true);
    try {
      const res = await stickerService.getPickerPacks(currentUserId);
      setPacks(res.packs);
      setActivePackId((prev) =>
        res.packs.some((p) => p.id === prev) ? prev : res.packs[0]?.id ?? ''
      );
    } catch {
      setPacks([]);
      setActivePackId('');
    } finally {
      setLoading(false);
    }
  }, [currentUserId]);

  useEffect(() => {
    if (open) {
      loadPickerPacks();
    }
  }, [open, refreshToken, loadPickerPacks]);

  const updatePopoverPosition = () => {
    const btn = buttonRef.current;
    if (!btn) return;
    const rect = btn.getBoundingClientRect();
    const pickerWidth = Math.min(340, window.innerWidth - 20);
    const pickerHeight = 340;

    const spaceAbove = rect.top - 12;
    const spaceBelow = window.innerHeight - rect.bottom - 12;

    let openUpward = false;
    if (placement === 'top') {
      openUpward = spaceAbove >= 220 || spaceAbove >= spaceBelow;
    } else if (placement === 'bottom') {
      openUpward = spaceBelow < pickerHeight && spaceAbove > spaceBelow;
    } else {
      openUpward = spaceBelow < pickerHeight && spaceAbove > spaceBelow;
    }

    const idealLeft = rect.right - pickerWidth;
    const left = Math.max(
      10,
      Math.min(idealLeft, window.innerWidth - pickerWidth - 10)
    );
    const top = openUpward
      ? Math.max(10, rect.top - 8)
      : Math.min(window.innerHeight - 10, rect.bottom + 8);

    setCoords((prev) =>
      prev &&
      prev.top === top &&
      prev.left === left &&
      prev.openUpward === openUpward
        ? prev
        : { top, left, openUpward }
    );
  };

  useEffect(() => {
    if (!open) return;
    updatePopoverPosition();

    const handleResize = () => updatePopoverPosition();
    const handleOutside = (e: MouseEvent | TouchEvent) => {
      const target = e.target as Node | null;
      if (!target) return;
      if (
        buttonRef.current?.contains(target) ||
        popoverRef.current?.contains(target)
      ) {
        return;
      }
      setOpen(false);
    };
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };

    window.addEventListener('resize', handleResize);
    window.addEventListener('scroll', handleResize, true);
    document.addEventListener('mousedown', handleOutside);
    document.addEventListener('touchstart', handleOutside);
    document.addEventListener('keydown', handleKey);

    return () => {
      window.removeEventListener('resize', handleResize);
      window.removeEventListener('scroll', handleResize, true);
      document.removeEventListener('mousedown', handleOutside);
      document.removeEventListener('touchstart', handleOutside);
      document.removeEventListener('keydown', handleKey);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, placement]);

  const activePack =
    packs.find((p) => p.id === activePackId) ?? packs[0] ?? null;

  return (
    <>
      <button
        ref={buttonRef}
        type="button"
        disabled={disabled}
        onClick={() => {
          if (!disabled) setOpen((prev) => !prev);
        }}
        aria-label="Стікери"
        aria-expanded={open}
        title="Надіслати стікер"
        className={`min-h-[40px] min-w-[40px] rounded-lg flex items-center justify-center transition-colors disabled:opacity-40 cursor-pointer ${
          open
            ? 'text-sky-600 dark:text-sky-400 bg-sky-50 dark:bg-sky-950/50'
            : 'text-slate-500 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800/70 hover:text-sky-600 dark:hover:text-sky-400'
        } ${className}`}
      >
        <Sticker className="w-[18px] h-[18px] shrink-0" />
      </button>

      {open &&
        coords &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            ref={popoverRef}
            onClick={(e) => e.stopPropagation()}
            style={{
              position: 'fixed',
              top: coords.top,
              left: coords.left,
              width: 'min(340px, calc(100vw - 20px))',
              transform: coords.openUpward ? 'translateY(-100%)' : 'none',
            }}
            className="z-[70] rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-2xl overflow-hidden animate-dropdown-enter"
          >
            {/* Верхня панель вибору пака + кнопка каталогу «Стікери» */}
            <div className="px-2.5 py-2 border-b border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/60 flex items-center justify-between gap-2">
              <div className="flex items-center gap-1 overflow-x-auto no-scrollbar min-w-0">
                {packs.map((pack) => {
                  const active = activePack?.id === pack.id;
                  return (
                    <button
                      key={pack.id}
                      type="button"
                      onClick={() => setActivePackId(pack.id)}
                      title={pack.name}
                      aria-label={pack.name}
                      className={`w-9 h-9 rounded-xl p-1 flex items-center justify-center shrink-0 transition-colors cursor-pointer ${
                        active
                          ? 'bg-white dark:bg-slate-800 ring-1 ring-sky-500 shadow-xs'
                          : 'hover:bg-slate-200/70 dark:hover:bg-slate-800/80 opacity-80 hover:opacity-100'
                      }`}
                    >
                      {pack.cover_url ? (
                        <img
                          src={pack.cover_url}
                          alt={pack.name}
                          className="w-7 h-7 object-contain"
                        />
                      ) : (
                        <Sticker className="w-4 h-4 text-slate-400" />
                      )}
                    </button>
                  );
                })}
              </div>

              <button
                type="button"
                onClick={() => {
                  setOpen(false);
                  onOpenCatalog();
                }}
                className="min-h-[34px] px-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-100 dark:hover:bg-slate-800 text-xs font-semibold text-sky-600 dark:text-sky-400 whitespace-nowrap shrink-0 cursor-pointer"
              >
                Стікери
              </button>
            </div>

            {/* Назва обраного пака */}
            <div className="px-3 pt-2 pb-1 flex items-center justify-between gap-2">
              <span className="text-[11px] font-semibold text-slate-500 dark:text-slate-400 truncate">
                {activePack?.name ?? 'Стікери'}
              </span>
              {loading && (
                <Loader2 className="w-3 h-3 animate-spin text-sky-500 shrink-0" />
              )}
            </div>

            {/* Сітка стікерів */}
            <div className="h-[224px] overflow-y-auto px-2.5 pb-2.5">
              {loading && packs.length === 0 ? (
                <div className="h-full flex items-center justify-center">
                  <Loader2 className="w-5 h-5 animate-spin text-sky-500" />
                </div>
              ) : !activePack || activePack.stickers.length === 0 ? (
                <div className="h-full flex flex-col items-center justify-center gap-2.5 text-center px-4">
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    {packs.length === 0
                      ? 'У вас ще немає стікерпаків. Додайте паки у каталозі.'
                      : 'У цьому паку поки немає стікерів.'}
                  </p>
                  <button
                    type="button"
                    onClick={() => {
                      setOpen(false);
                      onOpenCatalog();
                    }}
                    className="min-h-[34px] px-3 rounded-xl bg-sky-500 hover:bg-sky-600 text-white text-xs font-semibold cursor-pointer"
                  >
                    Відкрити каталог
                  </button>
                </div>
              ) : (
                <div className="grid grid-cols-4 gap-1.5">
                  {activePack.stickers.map((stk) => (
                    <button
                      key={stk.id}
                      type="button"
                      onClick={() => {
                        setOpen(false);
                        onSelectSticker({
                          id: stk.id,
                          url: stk.image_url,
                          packId: activePack.id,
                          isAnimated: stk.is_animated,
                        });
                      }}
                      className="aspect-square rounded-xl p-1.5 hover:bg-slate-100 dark:hover:bg-slate-800 active:scale-95 transition-transform flex items-center justify-center cursor-pointer"
                    >
                      <img
                        src={stk.image_url}
                        alt=""
                        loading="lazy"
                        className="w-full h-full object-contain"
                      />
                    </button>
                  ))}
                </div>
              )}
            </div>
          </div>,
          document.body
        )}
    </>
  );
};
