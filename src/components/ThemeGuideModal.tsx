import { BookOpen, Download, ExternalLink, X } from 'lucide-react';
import React from 'react';
import themeGuideMarkdown from '../../CSS_THEMES_GUIDE.md?raw';
import { THEMES_TUTOR_URL } from '../utils/themeEngine';
import { MarkdownContent } from './MarkdownContent';

interface ThemeGuideModalProps {
  open: boolean;
  onClose: () => void;
}

export const ThemeGuideModal: React.FC<ThemeGuideModalProps> = ({
  open,
  onClose,
}) => {
  if (!open) return null;

  const handleDownloadMd = () => {
    const blob = new Blob([themeGuideMarkdown], {
      type: 'text/markdown;charset=utf-8',
    });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = 'themes.md';
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  return (
    <div
      className="fixed inset-0 z-[60] bg-slate-950/65 backdrop-blur-sm flex items-center justify-center p-3 sm:p-4 animate-modal-backdrop"
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-3xl max-h-[88vh] flex flex-col rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-2xl overflow-hidden animate-modal-enter"
      >
        <div className="px-4 py-3 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2 shrink-0">
          <div className="flex items-center gap-2 min-w-0">
            <BookOpen className="w-4 h-4 text-sky-500 shrink-0" />
            <h2 className="text-sm font-bold text-slate-900 dark:text-slate-100 truncate">
              Інструкція зі створення CSS-тем
            </h2>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={handleDownloadMd}
              className="min-h-[36px] px-3 py-1.5 rounded-xl bg-sky-500 hover:bg-sky-600 text-white text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap cursor-pointer transition-colors"
            >
              <Download className="w-3.5 h-3.5 shrink-0" />
              <span>Завантажити .md</span>
            </button>

            <a
              href={THEMES_TUTOR_URL}
              target="_blank"
              rel="noopener noreferrer"
              title="Відкрити вихідний файл themes.md"
              className="min-h-[36px] px-2.5 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 text-xs font-medium text-slate-600 dark:text-slate-300 hidden sm:flex items-center gap-1 whitespace-nowrap"
            >
              <ExternalLink className="w-3.5 h-3.5 shrink-0" />
              <span>themes.md</span>
            </a>

            <button
              type="button"
              onClick={onClose}
              aria-label="Закрити інструкцію"
              className="min-h-[36px] min-w-[36px] rounded-full hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center justify-center text-slate-500 cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        <div className="flex-1 min-h-0 overflow-y-auto px-4 sm:px-6 py-5">
          <MarkdownContent content={themeGuideMarkdown} variant="doc" />
        </div>
      </div>
    </div>
  );
};
