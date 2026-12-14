import React, { useEffect, useState } from 'react';
import type { Profile } from '../types';

interface AvatarProps {
  profile?: Pick<Profile, 'display_name' | 'username' | 'avatar_url'> | null;
  size?: 'xs' | 'sm' | 'md' | 'lg' | 'xl' | 'full';
  className?: string;
}

const SIZE_CLASSES: Record<NonNullable<AvatarProps['size']>, string> = {
  xs: 'w-7 h-7 text-xs',
  sm: 'w-9 h-9 text-xs',
  md: 'w-11 h-11 text-sm',
  lg: 'w-16 h-16 text-lg',
  xl: 'w-24 h-24 text-2xl',
  full: 'w-full h-full text-sm',
};

export const Avatar: React.FC<AvatarProps> = ({
  profile,
  size = 'md',
  className = '',
}) => {
  const [imgError, setImgError] = useState(false);

  useEffect(() => {
    setImgError(false);
  }, [profile?.avatar_url]);

  const label = profile?.display_name || profile?.username || 'Blep';
  const initials = label.slice(0, 2).toUpperCase();

  if (profile?.avatar_url && !imgError) {
    return (
      <img
        src={profile.avatar_url}
        alt={`Аватар ${label}`}
        referrerPolicy="no-referrer"
        onError={() => setImgError(true)}
        className={`${SIZE_CLASSES[size]} rounded-full object-cover shrink-0 bg-slate-100 dark:bg-slate-800 border border-slate-200/80 dark:border-slate-700/80 ${className}`}
      />
    );
  }

  return (
    <span
      aria-label={`Аватар ${label}`}
      className={`${SIZE_CLASSES[size]} rounded-full shrink-0 flex items-center justify-center font-bold bg-sky-100 text-sky-700 dark:bg-sky-950 dark:text-sky-300 border border-sky-200 dark:border-sky-800/70 select-none ${className}`}
    >
      {initials}
    </span>
  );
};
