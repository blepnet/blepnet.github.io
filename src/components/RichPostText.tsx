import React from 'react';
import { MarkdownContent } from './MarkdownContent';

interface RichPostTextProps {
  content: string;
  onSelectHashtag?: (tag: string) => void;
  onOpenProfile?: (username: string) => void;
  className?: string;
}

export const RichPostText: React.FC<RichPostTextProps> = ({
  content,
  onSelectHashtag,
  onOpenProfile,
  className = '',
}) => {
  return (
    <MarkdownContent
      content={content}
      variant="post"
      onSelectHashtag={onSelectHashtag}
      onOpenProfile={onOpenProfile}
      className={className}
    />
  );
};
