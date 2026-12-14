import { Check, RotateCcw } from 'lucide-react';
import React from 'react';

interface ThemeConfirmationBarProps {
  themeName: string;
  secondsLeft: number;
  onSave: () => void;
  onRevert: () => void;
}

export const ThemeConfirmationBar: React.FC<ThemeConfirmationBarProps> = ({
  themeName,
  secondsLeft,
  onSave,
  onRevert,
}) => {
  return (
    <div
      role="status"
      aria-live="polite"
      className="fixed bottom-[72px] lg:bottom-5 left-1/2 -translate-x-1/2 z-50 w-[calc(100%-1.5rem)] max-w-lg rounded-2xl border border-slate-200 dark:border-slate-700 bg-white/95 dark:bg-slate-900/95 backdrop-blur-md shadow-xl p-3.5 sm:p-4 animate-slide-up"
    >
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="min-w-0">
          <p className="text-xs sm:text-sm font-bold text-slate-900 dark:text-slate-100 truncate">
            Приміряно тему «{themeName}»
          </p>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 tabular-nums">
            Автоматичне повернення через {secondsLeft} с
          </p>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={onRevert}
            className="min-h-[40px] px-3.5 py-2 rounded-xl border border-slate-300 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 text-xs font-semibold text-slate-700 dark:text-slate-200 flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors cursor-pointer"
          >
            <RotateCcw className="w-3.5 h-3.5 shrink-0" />
            <span>Повернути</span>
          </button>
          <button
            type="button"
            onClick={onSave}
            className="min-h-[40px] px-4 py-2 rounded-xl bg-sky-500 hover:bg-sky-600 text-white text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors cursor-pointer"
          >
            <Check className="w-3.5 h-3.5 shrink-0" />
            <span>Зберегти</span>
          </button>
        </div>
      </div>
    </div>
  );
};
