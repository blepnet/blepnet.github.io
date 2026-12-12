import { ChevronLeft, ChevronRight, X } from 'lucide-react';
import React, { useEffect, useState } from 'react';
import type { PostImage } from '../types';

interface LightboxModalProps {
  images: PostImage[];
  initialIndex: number;
  onClose: () => void;
}

export const LightboxModal: React.FC<LightboxModalProps> = ({
  images,
  initialIndex,
  onClose,
}) => {
  const [index, setIndex] = useState(initialIndex);

  useEffect(() => {
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
      if (e.key === 'ArrowRight') setIndex((prev) => (prev + 1) % images.length);
      if (e.key === 'ArrowLeft')
        setIndex((prev) => (prev - 1 + images.length) % images.length);
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [images.length, onClose]);

  const current = images[index];
  if (!current) return null;

  return (
    <div
      className="animate-modal-backdrop fixed inset-0 z-50 bg-slate-950/95 backdrop-blur-sm flex items-center justify-center p-4"
      onClick={onClose}
    >
      <div className="absolute top-4 left-4 right-4 flex items-center justify-between text-white">
        <span className="text-sm font-mono tabular-nums text-slate-300">
          {index + 1} / {images.length}
        </span>
        <button
          type="button"
          onClick={onClose}
          aria-label="Закрити перегляд"
          className="min-h-[44px] min-w-[44px] rounded-full bg-white/10 hover:bg-white/20 active:scale-90 flex items-center justify-center transition-all duration-150 cursor-pointer"
        >
          <X className="w-5 h-5" />
        </button>
      </div>

      {images.length > 1 && (
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            setIndex((prev) => (prev - 1 + images.length) % images.length);
          }}
          aria-label="Попереднє фото"
          className="absolute left-3 sm:left-6 min-h-[44px] min-w-[44px] rounded-full bg-white/10 hover:bg-white/20 active:scale-90 text-white flex items-center justify-center transition-all duration-150 cursor-pointer"
        >
          <ChevronLeft className="w-6 h-6" />
        </button>
      )}

      <img
        key={current.id}
        src={current.image_url}
        alt={`Зображення ${index + 1}`}
        referrerPolicy="no-referrer"
        onClick={(e) => e.stopPropagation()}
        className="animate-modal-enter max-h-[85vh] max-w-[90vw] object-contain rounded-xl shadow-2xl"
      />

      {images.length > 1 && (
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            setIndex((prev) => (prev + 1) % images.length);
          }}
          aria-label="Наступне фото"
          className="absolute right-3 sm:right-6 min-h-[44px] min-w-[44px] rounded-full bg-white/10 hover:bg-white/20 active:scale-90 text-white flex items-center justify-center transition-all duration-150 cursor-pointer"
        >
          <ChevronRight className="w-6 h-6" />
        </button>
      )}
    </div>
  );
};
