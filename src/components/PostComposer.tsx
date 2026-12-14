import { EyeOff, ImagePlus, Info, X } from 'lucide-react';
import React, { useRef, useState } from 'react';
import { postService } from '../services/postService';
import type { Post, Profile } from '../types';
import {
  canUserWrite,
  extractHashtags,
  isProfileBanned,
  isProfileMuted,
} from '../utils/textHelpers';
import { Avatar } from './Avatar';
import { EmojiPickerButton } from './EmojiPickerButton';
import { MarkdownContent } from './MarkdownContent';
import {
  MentionSuggestionsPopup,
  useMentionAutocomplete,
} from './MentionAutocomplete';

interface PostComposerProps {
  currentUser: Profile | null;
  onRequireAuth: () => void;
  onPostCreated: (post: Post) => void;
  placeholder?: string;
}

const MAX_CHARS = 500;
const MAX_IMAGES = 5;

const MARKDOWN_EXAMPLES: { syntax: string; sample: string }[] = [
  { syntax: '**жирний текст**', sample: '**жирний текст**' },
  { syntax: '*курсив*', sample: '*курсив*' },
  { syntax: '~~закреслений~~', sample: '~~закреслений~~' },
  { syntax: '`код у рядку`', sample: '`код у рядку`' },
  { syntax: '# Заголовок', sample: '# Заголовок' },
  { syntax: '> Цитата думки', sample: '> Цитата думки' },
  { syntax: '- Пункт списку', sample: '- Пункт списку' },
  { syntax: '1. Нумерований', sample: '1. Нумерований' },
  {
    syntax: '[назва](https://blepnet.app)',
    sample: '[посилання](https://blepnet.app)',
  },
  { syntax: '```css\n--blep-accent: #0ea5e9;\n```', sample: '```css\n--blep-accent: #0ea5e9;\n```' },
];

export const PostComposer: React.FC<PostComposerProps> = ({
  currentUser,
  onRequireAuth,
  onPostCreated,
  placeholder = 'Що нового у лапках? Підтримується Markdown і #теги... #фурріарт',
}) => {
  const [content, setContent] = useState('');
  const [files, setFiles] = useState<{ file: File; previewUrl: string }[]>([]);
  const [isSensitive, setIsSensitive] = useState(false);
  const [showMarkdownHelp, setShowMarkdownHelp] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);

  const banned = isProfileBanned(currentUser);
  const muted = isProfileMuted(currentUser);
  const writable = canUserWrite(currentUser);
  const detectedTags = extractHashtags(content);
  const charsLeft = MAX_CHARS - content.length;

  const mention = useMentionAutocomplete({
    value: content,
    targetRef: textareaRef,
    disabled: submitting || !writable,
    maxLength: MAX_CHARS,
    onChange: setContent,
  });

  const handleFilesSelected = (e: React.ChangeEvent<HTMLInputElement>) => {
    const selected = Array.from(e.target.files ?? []);
    if (selected.length === 0) return;

    const remainingSlots = MAX_IMAGES - files.length;
    const toAdd = selected.slice(0, remainingSlots).map((file) => ({
      file,
      previewUrl: URL.createObjectURL(file),
    }));

    setFiles((prev) => [...prev, ...toAdd]);
    if (selected.length > remainingSlots) {
      setError(`Максимум ${MAX_IMAGES} зображень в одному пості.`);
    } else {
      setError(null);
    }
    e.target.value = '';
  };

  const removeFile = (index: number) => {
    setFiles((prev) => {
      const target = prev[index];
      if (target) URL.revokeObjectURL(target.previewUrl);
      return prev.filter((_, i) => i !== index);
    });
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!currentUser) {
      onRequireAuth();
      return;
    }
    if (!writable) return;
    if (!content.trim() && files.length === 0) {
      setError('Напишіть текст або додайте зображення.');
      return;
    }

    setSubmitting(true);
    setError(null);
    try {
      const created = await postService.createPost({
        authorId: currentUser.id,
        content,
        images: files.map((f) => f.file),
        isSensitive,
      });

      files.forEach((f) => URL.revokeObjectURL(f.previewUrl));
      setContent('');
      setFiles([]);
      setIsSensitive(false);
      onPostCreated(created);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Не вдалося опублікувати пост.'
      );
    } finally {
      setSubmitting(false);
    }
  };

  if (!currentUser) {
    return (
      <div className="p-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-4">
        <p className="text-sm text-slate-600 dark:text-slate-400">
          Увійдіть або створіть акаунт, щоб публікувати пости та спілкуватися у
          спільноті.
        </p>
        <button
          type="button"
          onClick={onRequireAuth}
          className="px-4 py-2 rounded-xl bg-sky-500 hover:bg-sky-600 text-white text-sm font-semibold whitespace-nowrap shrink-0 transition-colors cursor-pointer"
        >
          Увійти
        </button>
      </div>
    );
  }

  if (banned || muted) {
    return null;
  }

  return (
    <>
      <form
        onSubmit={handleSubmit}
        className="p-4 border-b border-slate-200 dark:border-slate-800"
      >
        <div className="flex gap-3">
          <Avatar profile={currentUser} size="md" />
          <div className="flex-1 min-w-0">
            <textarea
              ref={textareaRef}
              value={content}
              onChange={(e) => setContent(e.target.value.slice(0, MAX_CHARS))}
              onClick={mention.syncMentionFromTarget}
              onKeyUp={mention.syncMentionFromTarget}
              onKeyDown={(e) => {
                mention.handleMentionKeyDown(e);
              }}
              placeholder={placeholder}
              rows={3}
              className="w-full resize-none bg-transparent text-[15px] leading-relaxed text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:outline-none"
            />
            <MentionSuggestionsPopup
              open={mention.isOpen}
              items={mention.items}
              loading={mention.loading}
              activeIndex={mention.activeIndex}
              targetRef={textareaRef}
              placement="auto"
              onHoverIndex={mention.setActiveIndex}
              onSelect={mention.selectMention}
              onClose={mention.closeMentions}
            />

            {detectedTags.length > 0 && (
              <div className="flex flex-wrap items-center gap-2 text-xs text-sky-600 dark:text-sky-400 mb-2">
                <span className="text-slate-400">Теги:</span>
                {detectedTags.map((tag, i) => (
                  <React.Fragment key={tag}>
                    {i > 0 && (
                      <span className="text-slate-300 dark:text-slate-700">
                        ·
                      </span>
                    )}
                    <span>#{tag}</span>
                  </React.Fragment>
                ))}
              </div>
            )}

            {files.length > 0 && (
              <div className="grid grid-cols-3 sm:grid-cols-5 gap-2 mt-2 mb-3">
                {files.map((item, idx) => (
                  <div
                    key={item.previewUrl}
                    className="relative aspect-square rounded-xl overflow-hidden border border-slate-200 dark:border-slate-800 bg-slate-100 dark:bg-slate-900"
                  >
                    <img
                      src={item.previewUrl}
                      alt={`Прев’ю ${idx + 1}`}
                      className={`w-full h-full object-cover ${
                        isSensitive ? 'blur-md' : ''
                      }`}
                    />
                    <button
                      type="button"
                      onClick={() => removeFile(idx)}
                      aria-label="Видалити зображення"
                      className="absolute top-1 right-1 w-6 h-6 rounded-full bg-slate-950/75 text-white flex items-center justify-center hover:bg-slate-950 cursor-pointer"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            )}

            {error && (
              <p className="text-xs font-medium text-rose-600 dark:text-rose-400 mb-2">
                {error}
              </p>
            )}

            <div className="flex flex-wrap items-center justify-between gap-2 pt-2.5 border-t border-slate-100 dark:border-slate-800/80">
              <div className="flex flex-wrap items-center gap-1.5 sm:gap-2">
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="image/jpeg,image/png,image/webp,image/gif"
                  multiple
                  onChange={handleFilesSelected}
                  className="hidden"
                />
                <button
                  type="button"
                  disabled={files.length >= MAX_IMAGES || submitting}
                  onClick={() => fileInputRef.current?.click()}
                  className="min-h-[40px] px-2.5 rounded-lg text-sky-600 dark:text-sky-400 hover:bg-sky-50 dark:hover:bg-sky-950/50 text-xs font-semibold flex items-center gap-1.5 transition-colors disabled:opacity-40 cursor-pointer"
                >
                  <ImagePlus className="w-4 h-4" />
                  <span>Фото ({files.length}/{MAX_IMAGES})</span>
                </button>

                <label className="min-h-[40px] px-2 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800/60 flex items-center gap-1.5 text-xs font-medium text-slate-600 dark:text-slate-400 cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={isSensitive}
                    onChange={(e) => setIsSensitive(e.target.checked)}
                    className="rounded border-slate-300 text-sky-500 focus:ring-sky-500"
                  />
                  <EyeOff className="w-3.5 h-3.5" />
                  <span>Спойлер</span>
                </label>

                <button
                  type="button"
                  onClick={() => setShowMarkdownHelp(true)}
                  aria-label="Підказка з Markdown-форматування"
                  title="Форматування тексту (Markdown)"
                  className="min-h-[40px] min-w-[40px] px-2 rounded-lg text-slate-500 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800/60 hover:text-sky-600 dark:hover:text-sky-400 flex items-center justify-center gap-1 text-xs font-medium transition-colors cursor-pointer"
                >
                  <Info className="w-4 h-4 shrink-0" />
                  <span className="hidden sm:inline">Markdown</span>
                </button>

                <EmojiPickerButton
                  targetRef={textareaRef}
                  value={content}
                  maxLength={MAX_CHARS}
                  disabled={submitting}
                  onChange={setContent}
                  placement="auto"
                />
              </div>

              <div className="flex items-center gap-3 ml-auto">
                <span
                  className={`text-xs font-mono tabular-nums ${
                    charsLeft <= 40
                      ? 'text-amber-600 dark:text-amber-400 font-semibold'
                      : 'text-slate-400'
                  }`}
                >
                  {content.length}/{MAX_CHARS}
                </span>

                <button
                  type="submit"
                  disabled={
                    submitting || (!content.trim() && files.length === 0)
                  }
                  className="px-4 py-2 rounded-xl bg-sky-500 hover:bg-sky-600 text-white text-sm font-semibold transition-colors disabled:opacity-50 whitespace-nowrap cursor-pointer"
                >
                  {submitting ? 'Стиснення та публікація...' : 'Опублікувати'}
                </button>
              </div>
            </div>
          </div>
        </div>
      </form>

      {showMarkdownHelp && (
        <div
          className="fixed inset-0 z-[60] bg-slate-950/60 backdrop-blur-sm flex items-center justify-center p-4 animate-modal-backdrop"
          onClick={() => setShowMarkdownHelp(false)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-lg max-h-[85vh] flex flex-col rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-xl overflow-hidden animate-modal-enter"
          >
            <div className="px-4 py-3 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-3 shrink-0">
              <div className="flex items-center gap-2 min-w-0">
                <Info className="w-4 h-4 text-sky-500 shrink-0" />
                <h2 className="text-sm font-bold text-slate-900 dark:text-slate-100 truncate">
                  Форматування постів (Markdown)
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setShowMarkdownHelp(false)}
                aria-label="Закрити підказку"
                className="min-h-[36px] min-w-[36px] rounded-full hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center justify-center text-slate-500 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="flex-1 min-h-0 overflow-y-auto p-4 space-y-3">
              <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
                У текстах постів підтримується базовий Markdown разом із
                #хештегами та емоджі. Перенос рядка зберігається автоматично.
              </p>

              <div className="rounded-xl border border-slate-200 dark:border-slate-800 divide-y divide-slate-200 dark:divide-slate-800 overflow-hidden">
                {MARKDOWN_EXAMPLES.map((item) => (
                  <div
                    key={item.syntax}
                    className="p-3 grid grid-cols-1 sm:grid-cols-2 gap-2 items-center bg-white dark:bg-slate-950/30"
                  >
                    <pre className="text-xs font-mono text-slate-600 dark:text-slate-300 bg-slate-50 dark:bg-slate-900 rounded-lg px-2.5 py-1.5 overflow-x-auto border border-slate-200/70 dark:border-slate-800">
                      <code>{item.syntax}</code>
                    </pre>
                    <div className="min-w-0 text-sm">
                      <MarkdownContent
                        content={item.sample}
                        variant="post"
                        className="text-sm"
                      />
                    </div>
                  </div>
                ))}
              </div>
            </div>

            <div className="px-4 py-3 border-t border-slate-200 dark:border-slate-800 flex justify-end shrink-0">
              <button
                type="button"
                onClick={() => setShowMarkdownHelp(false)}
                className="min-h-[38px] px-4 py-1.5 rounded-xl bg-sky-500 hover:bg-sky-600 text-white text-xs font-semibold cursor-pointer"
              >
                Зрозуміло
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
};

