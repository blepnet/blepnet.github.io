import { parse, type EmojiEntity } from '@twemoji/parser';
import React, { useEffect, useState } from 'react';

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
}

export const EmojiText: React.FC<EmojiTextProps> = ({ text }) => {
  if (!text) return null;

  const entities = parse(text, { assetType: 'svg' });
  if (entities.length === 0) {
    return <>{text}</>;
  }

  const nodes: React.ReactNode[] = [];
  let cursor = 0;

  entities.forEach((entity, idx) => {
    const [start, end] = entity.indices;
    if (start > cursor) {
      nodes.push(
        <React.Fragment key={`t-${idx}-${cursor}`}>
          {text.slice(cursor, start)}
        </React.Fragment>
      );
    }
    nodes.push(<EmojiGlyph key={`e-${idx}-${start}`} entity={entity} />);
    cursor = end;
  });

  if (cursor < text.length) {
    nodes.push(
      <React.Fragment key={`t-end-${cursor}`}>
        {text.slice(cursor)}
      </React.Fragment>
    );
  }

  return <>{nodes}</>;
};
