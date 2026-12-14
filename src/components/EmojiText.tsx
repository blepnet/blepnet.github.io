import { parse, type EmojiEntity } from '@twemoji/parser';
import React, { useEffect, useState } from 'react';
import { isValidUsername, normalizeUsername } from '../utils/textHelpers';

const EmojiGlyph: React.FC<{ entity: EmojiEntity }> = ({ entity }) => {
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    setFailed(false);
  }, [entity.url]);

  if (failed || !entity.url) {
    return <span className="font-emoji">{entity.text}</span>;
  }

  return (
    <img
      src={entity.url}
      alt={entity.text}
      draggable={false}
      loading="lazy"
      decoding="async"
      onError={() => setFailed(true)}
      className="inline-block w-[1.18em] h-[1.18em] align-[-0.2em] mx-[0.04em] select-text"
    />
  );
};

interface EmojiTextProps {
  text: string;
  onMentionClick?: (username: string) => void;
  mentionClassName?: string;
}

const MENTION_SPLIT_REGEX =
  /((?:^|(?<=[\s(\[{"'«,:;]))@[a-zA-Z0-9._-]{3,20}(?<![.]))/g;

function renderEmojiOnly(segment: string, keyPrefix: string): React.ReactNode {
  if (!segment) return null;
  const entities = parse(segment, { assetType: 'svg' });
  if (entities.length === 0) {
    return <>{segment}</>;
  }

  const nodes: React.ReactNode[] = [];
  let cursor = 0;

  entities.forEach((entity, idx) => {
    const [start, end] = entity.indices;
    if (start > cursor) {
      nodes.push(
        <React.Fragment key={`${keyPrefix}-t-${idx}-${cursor}`}>
          {segment.slice(cursor, start)}
        </React.Fragment>
      );
    }
    nodes.push(
      <EmojiGlyph key={`${keyPrefix}-e-${idx}-${start}`} entity={entity} />
    );
    cursor = end;
  });

  if (cursor < segment.length) {
    nodes.push(
      <React.Fragment key={`${keyPrefix}-t-end-${cursor}`}>
        {segment.slice(cursor)}
      </React.Fragment>
    );
  }

  return <>{nodes}</>;
}

export const EmojiText: React.FC<EmojiTextProps> = ({
  text,
  onMentionClick,
  mentionClassName,
}) => {
  if (!text) return null;

  if (!onMentionClick || !text.includes('@')) {
    return renderEmojiOnly(text, 'root');
  }

  const parts = text.split(MENTION_SPLIT_REGEX);
  return (
    <>
      {parts.map((part, idx) => {
        if (!part) return null;
        if (part.startsWith('@') && isValidUsername(part)) {
          const clean = normalizeUsername(part);
          return (
            <button
              key={`m-${idx}-${clean}`}
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onMentionClick(clean);
              }}
              className={
                mentionClassName ||
                'text-sky-600 dark:text-sky-400 hover:underline font-medium cursor-pointer'
              }
            >
              {part}
            </button>
          );
        }
        return (
          <React.Fragment key={`seg-${idx}`}>
            {renderEmojiOnly(part, `seg-${idx}`)}
          </React.Fragment>
        );
      })}
    </>
  );
};
