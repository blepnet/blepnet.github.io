import { Eye, EyeOff, ImageOff } from 'lucide-react';
import React, { useState } from 'react';
import type { PostImage } from '../types';

interface MediaGridProps {
  images: PostImage[];
  isSensitive: boolean;
  hideSensitiveMedia?: boolean;
  onOpenLightbox: (index: number) => void;
}

export const MediaGrid: React.FC<MediaGridProps> = ({
  images,
  isSensitive,
  hideSensitiveMedia = true,
  onOpenLightbox,
}) => {
  const [revealed, setRevealed] = useState(false);
  const [failedIds, setFailedIds] = useState<Set<string>>(new Set());

  if (!images || images.length === 0) return null;

  const sorted = [...images].sort((a, b) => a.position - b.position).slice(0, 5);
  const count = sorted.length;
  const shouldBlur = isSensitive && hideSensitiveMedia && !revealed;

  const markFailed = (id: string) => {
    setFailedIds((prev) => new Set(prev).add(id));
  };

  const renderTile = (img: PostImage, idx: number, extraClass = '') => {
    const failed = failedIds.has(img.id);
    return (
      <button
        key={img.id}
        type="button"
        onClick={(e) => {
          e.stopPropagation();
          if (shouldBlur) {
            setRevealed(true);
            return;
          }
          onOpenLightbox(idx);
        }}
        className={`relative overflow-hidden bg-slate-100 dark:bg-slate-900 group focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-500 ${extraClass}`}
      >
        {failed ? (
          <span className="w-full h-full min-h-[140px] flex flex-col items-center justify-center gap-2 text-slate-400 dark:text-slate-600 p-4">
            <ImageOff className="w-6 h-6" />
            <span className="text-xs">Зображення недоступне</span>
          </span>
        ) : (
          <img
            src={img.image_url}
            alt={`Медіа ${idx + 1} з ${count}`}
            referrerPolicy="no-referrer"
            onError={() => markFailed(img.id)}
            className={`w-full h-full object-cover transition-transform duration-300 ${
              shouldBlur
                ? 'blur-2xl scale-110 brightness-75'
                : 'group-hover:scale-[1.02]'
            }`}
          />
        )}
      </button>
    );
  };

  return (
    <div className="relative mt-3 rounded-2xl overflow-hidden border border-slate-200 dark:border-slate-800">
      {count === 1 && (
        <div className="max-h-[460px] w-full grid grid-cols-1">
          {renderTile(sorted[0], 0, 'aspect-[16/10] max-h-[460px] w-full')}
        </div>
      )}

      {count === 2 && (
        <div className="grid grid-cols-2 gap-0.5 h-[280px]">
          {sorted.map((img, i) => renderTile(img, i, 'h-full'))}
        </div>
      )}

      {count === 3 && (
        <div className="grid grid-cols-2 gap-0.5 h-[300px]">
          {renderTile(sorted[0], 0, 'h-full row-span-2')}
          <div className="grid grid-rows-2 gap-0.5 h-full">
            {renderTile(sorted[1], 1, 'h-full')}
            {renderTile(sorted[2], 2, 'h-full')}
          </div>
        </div>
      )}

      {count === 4 && (
        <div className="grid grid-cols-2 grid-rows-2 gap-0.5 h-[320px]">
          {sorted.map((img, i) => renderTile(img, i, 'h-full'))}
        </div>
      )}

      {count === 5 && (
        <div className="grid grid-rows-2 gap-0.5 h-[340px]">
          <div className="grid grid-cols-2 gap-0.5 h-full">
            {renderTile(sorted[0], 0, 'h-full')}
            {renderTile(sorted[1], 1, 'h-full')}
          </div>
          <div className="grid grid-cols-3 gap-0.5 h-full">
            {renderTile(sorted[2], 2, 'h-full')}
            {renderTile(sorted[3], 3, 'h-full')}
            {renderTile(sorted[4], 4, 'h-full')}
          </div>
        </div>
      )}

      {shouldBlur && (
        <div
          onClick={(e) => {
            e.stopPropagation();
            setRevealed(true);
          }}
          className="absolute inset-0 bg-slate-950/55 backdrop-blur-sm flex flex-col items-center justify-center gap-3 p-4 text-center cursor-pointer"
        >
          <EyeOff className="w-7 h-7 text-white" />
          <div className="space-y-1">
            <p className="text-sm font-semibold text-white">
              Чутливий контент або спойлер
            </p>
            <p className="text-xs text-slate-200 max-w-xs">
              Натисніть, щоб переглянути зображення
            </p>
          </div>
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              setRevealed(true);
            }}
            className="px-4 py-2 rounded-lg bg-white text-slate-900 text-xs font-semibold hover:bg-slate-100 transition-colors cursor-pointer"
          >
            Показати контент
          </button>
        </div>
      )}

      {isSensitive && revealed && (
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            setRevealed(false);
          }}
          title="Приховати чутливий контент"
          className="absolute top-2.5 right-2.5 px-2.5 py-1.5 rounded-lg bg-slate-950/75 text-white text-xs font-medium flex items-center gap-1.5 hover:bg-slate-950 transition-colors cursor-pointer"
        >
          <Eye className="w-3.5 h-3.5" />
          Сховати
        </button>
      )}
    </div>
  );
};
