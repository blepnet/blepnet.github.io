import { EyeOff, ImagePlus, X } from 'lucide-react';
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

interface PostComposerProps {
  currentUser: Profile | null;
  onRequireAuth: () => void;
  onPostCreated: (post: Post) => void;
  placeholder?: string;
}

const MAX_CHARS = 500;
const MAX_IMAGES = 5;

export const PostComposer: React.FC<PostComposerProps> = ({
  currentUser,
  onRequireAuth,
  onPostCreated,
  placeholder = 'Що нового у лапках? Поділіться думками або артом... #фурріарт',
}) => {
  const [content, setContent] = useState('');
  const [files, setFiles] = useState<{ file: File; previewUrl: string }[]>([]);
  const [isSensitive, setIsSensitive] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const banned = isProfileBanned(currentUser);
  const muted = isProfileMuted(currentUser);
  const writable = canUserWrite(currentUser);
  const detectedTags = extractHashtags(content);
  const charsLeft = MAX_CHARS - content.length;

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
    <form
      onSubmit={handleSubmit}
      className="p-4 border-b border-slate-200 dark:border-slate-800"
    >
      <div className="flex gap-3">
        <Avatar profile={currentUser} size="md" />
        <div className="flex-1 min-w-0">
          <textarea
            value={content}
            onChange={(e) => setContent(e.target.value.slice(0, MAX_CHARS))}
            placeholder={placeholder}
            rows={3}
            className="w-full resize-none bg-transparent text-[15px] leading-relaxed text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:outline-none"
          />

          {detectedTags.length > 0 && (
            <div className="flex flex-wrap items-center gap-2 text-xs text-sky-600 dark:text-sky-400 mb-2">
              <span className="text-slate-400">Теги:</span>
              {detectedTags.map((tag, i) => (
                <React.Fragment key={tag}>
                  {i > 0 && <span className="text-slate-300 dark:text-slate-700">·</span>}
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
            <div className="flex items-center gap-3">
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
                <span>Чутливий контент / Спойлер</span>
              </label>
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
  );
};
