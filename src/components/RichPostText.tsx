import React from 'react';
import { EmojiText } from './EmojiText';

interface RichPostTextProps {
  content: string;
  onSelectHashtag?: (tag: string) => void;
  className?: string;
}

const TOKEN_REGEX = /(#[a-zA-Zа-яА-ЯіїєґІЇЄҐ0-9_]{2,40})/g;

export const RichPostText: React.FC<RichPostTextProps> = ({
  content,
  onSelectHashtag,
  className = '',
}) => {
  const parts = (content ?? '').split(TOKEN_REGEX);

  return (
    <p
      className={`whitespace-pre-wrap break-words text-[15px] leading-relaxed text-slate-900 dark:text-slate-100 ${className}`}
    >
      {parts.map((part, index) => {
        if (part.startsWith('#') && part.length > 2) {
          const cleanTag = part.slice(1).toLowerCase();
          return (
            <button
              key={`${cleanTag}-${index}`}
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onSelectHashtag?.(cleanTag);
              }}
              className="text-sky-600 dark:text-sky-400 hover:underline font-medium cursor-pointer"
            >
              {part}
            </button>
          );
        }
        return (
          <React.Fragment key={index}>
            <EmojiText text={part} />
          </React.Fragment>
        );
      })}
    </p>
  );
};
