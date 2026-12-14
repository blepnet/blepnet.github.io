import { BookOpen, FileCode2, Upload, X } from 'lucide-react';
import React, { useEffect, useState } from 'react';
import type { ThemeBaseMode } from '../types';
import {
  parseThemeCssMetadata,
  sanitizeThemeCss,
  THEMES_TUTOR_URL,
} from '../utils/themeEngine';

interface ThemeImportModalProps {
  open: boolean;
  target: 'local' | 'community';
  defaultAuthor?: string;
  busy?: boolean;
  error?: string | null;
  onClose: () => void;
  onOpenGuide?: () => void;
  onSubmit: (data: {
    name: string;
    description: string;
    authorName: string;
    baseMode: ThemeBaseMode;
    accentColor: string;
    rawCss: string;
  }) => Promise<void> | void;
}

export const ThemeImportModal: React.FC<ThemeImportModalProps> = ({
  open,
  target,
  defaultAuthor = 'Користувач',
  busy = false,
  error = null,
  onClose,
  onOpenGuide,
  onSubmit,
}) => {
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [authorName, setAuthorName] = useState(defaultAuthor);
  const [baseMode, setBaseMode] = useState<ThemeBaseMode>('light');
  const [accentColor, setAccentColor] = useState('#0EA5E9');
  const [rawCss, setRawCss] = useState('');
  const [fileName, setFileName] = useState<string | null>(null);
  const [localError, setLocalError] = useState<string | null>(null);
  const [safetyNotice, setSafetyNotice] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setName('');
    setDescription('');
    setAuthorName(defaultAuthor);
    setBaseMode('light');
    setAccentColor('#0EA5E9');
    setRawCss('');
    setFileName(null);
    setLocalError(null);
    setSafetyNotice(null);
  }, [open, defaultAuthor]);

  if (!open) return null;

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    if (!file.name.toLowerCase().endsWith('.css') && file.type !== 'text/css') {
      setLocalError('Оберіть файл із розширенням .css');
      return;
    }

    if (file.size > 512 * 1024) {
      setLocalError('Розмір CSS-файлу не може перевищувати 512 КБ.');
      return;
    }

    try {
      const text = await file.text();
      const sanitized = sanitizeThemeCss(text);
      if (sanitized.isEmpty) {
        setLocalError('Файл порожній або не містить коректних CSS-правил.');
        return;
      }

      const meta = parseThemeCssMetadata(text, file.name);
      setFileName(file.name);
      setRawCss(text);
      setName(meta.name);
      setDescription(meta.description);
      setAuthorName(
        meta.author_name !== 'Користувач' ? meta.author_name : defaultAuthor
      );
      setBaseMode(meta.base_mode);
      setAccentColor(meta.accent_color);
      setLocalError(null);
      setSafetyNotice(
        sanitized.removedUnsafe
          ? 'З міркувань безпеки зовнішні @import та сторонні url(...) буде автоматично вилучено (вбудовані шрифти data:font/... підтримуються).'
          : null
      );
    } catch {
      setLocalError('Не вдалося прочитати .css файл.');
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLocalError(null);

    const sanitized = sanitizeThemeCss(rawCss);
    if (sanitized.isEmpty) {
      setLocalError('Оберіть .css файл із коректними стилями.');
      return;
    }

    if (!name.trim()) {
      setLocalError('Введіть назву теми.');
      return;
    }

    await onSubmit({
      name: name.trim(),
      description: description.trim(),
      authorName: authorName.trim() || defaultAuthor,
      baseMode,
      accentColor,
      rawCss,
    });
  };

  const displayError = localError || error;

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-sm flex items-center justify-center p-4 animate-modal-backdrop"
      onClick={() => !busy && onClose()}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-md rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-xl overflow-hidden animate-modal-enter"
      >
        <div className="px-4 py-3 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2 min-w-0">
            <FileCode2 className="w-4 h-4 text-sky-500 shrink-0" />
            <h2 className="text-sm font-bold text-slate-900 dark:text-slate-100 truncate">
              {target === 'community'
                ? 'Додати тему спільноти (.css)'
                : 'Імпортувати локальну .css тему'}
            </h2>
          </div>
          <button
            type="button"
            disabled={busy}
            onClick={onClose}
            aria-label="Закрити"
            className="min-h-[36px] min-w-[36px] rounded-full hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center justify-center text-slate-500 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-4 space-y-4">
          <label className="block rounded-xl border border-dashed border-slate-300 dark:border-slate-700 hover:border-sky-500 dark:hover:border-sky-500 bg-slate-50 dark:bg-slate-950/60 p-4 text-center transition-colors cursor-pointer">
            <input
              type="file"
              accept=".css,text/css"
              disabled={busy}
              onChange={handleFileChange}
              className="hidden"
            />
            <Upload className="w-5 h-5 text-sky-500 mx-auto mb-1.5" />
            <p className="text-xs font-semibold text-slate-800 dark:text-slate-200">
              {fileName ? `Обрано: ${fileName}` : 'Натисніть, щоб обрати .css файл'}
            </p>
            <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
              До 512 КБ · метадані з коментаря підтягнуться автоматично
            </p>
          </label>

          <div className="flex items-center justify-end">
            {onOpenGuide ? (
              <button
                type="button"
                onClick={onOpenGuide}
                className="inline-flex items-center gap-1.5 text-xs font-medium text-sky-600 dark:text-sky-400 hover:underline cursor-pointer"
              >
                <BookOpen className="w-3.5 h-3.5 shrink-0" />
                <span>Інструкція зі створення CSS-тем (.md)</span>
              </button>
            ) : (
              <a
                href={THEMES_TUTOR_URL}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 text-xs font-medium text-sky-600 dark:text-sky-400 hover:underline"
              >
                <BookOpen className="w-3.5 h-3.5 shrink-0" />
                <span>Інструкція зі створення CSS-тем (.md)</span>
              </a>
            )}
          </div>

          <div className="space-y-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                Назва теми
              </label>
              <input
                type="text"
                required
                maxLength={60}
                disabled={busy}
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Наприклад, Опівнічний ліс"
                className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:border-sky-500"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                Короткий опис
              </label>
              <input
                type="text"
                maxLength={160}
                disabled={busy}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="М’яка темна палітра з бірюзовим акцентом"
                className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:border-sky-500"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  Базовий режим
                </label>
                <select
                  disabled={busy}
                  value={baseMode}
                  onChange={(e) => setBaseMode(e.target.value as ThemeBaseMode)}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:border-sky-500"
                >
                  <option value="light">Світла</option>
                  <option value="dark">Темна</option>
                  <option value="system">Системна</option>
                </select>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  Колір мітки
                </label>
                <div className="flex items-center gap-2 px-3 py-1.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950">
                  <input
                    type="color"
                    disabled={busy}
                    value={accentColor}
                    onChange={(e) => setAccentColor(e.target.value.toUpperCase())}
                    className="w-6 h-6 rounded border-0 bg-transparent p-0 cursor-pointer"
                  />
                  <span className="text-xs font-mono tabular-nums text-slate-700 dark:text-slate-300">
                    {accentColor}
                  </span>
                </div>
              </div>
            </div>

            {target === 'community' && (
              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  Автор теми
                </label>
                <input
                  type="text"
                  maxLength={40}
                  disabled={busy}
                  value={authorName}
                  onChange={(e) => setAuthorName(e.target.value)}
                  placeholder="@giefn"
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:border-sky-500"
                />
              </div>
            )}
          </div>

          {safetyNotice && (
            <p className="text-xs text-amber-600 dark:text-amber-400 leading-relaxed">
              {safetyNotice}
            </p>
          )}

          {displayError && (
            <p className="text-xs font-medium text-rose-600 dark:text-rose-400">
              {displayError}
            </p>
          )}

          <div className="flex items-center justify-end gap-2 pt-1">
            <button
              type="button"
              disabled={busy}
              onClick={onClose}
              className="min-h-[40px] px-4 py-2 rounded-xl border border-slate-300 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 text-xs font-semibold text-slate-700 dark:text-slate-300 cursor-pointer"
            >
              Скасувати
            </button>
            <button
              type="submit"
              disabled={busy || !rawCss}
              className="min-h-[40px] px-4 py-2 rounded-xl bg-sky-500 hover:bg-sky-600 text-white text-xs font-semibold transition-colors disabled:opacity-45 cursor-pointer"
            >
              {busy
                ? 'Завантаження...'
                : target === 'community'
                ? 'Опублікувати в Спільноту'
                : 'Імпортувати'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
