import React, { useState } from 'react';

interface SiteLogoProps {
  size?: 'sm' | 'md' | 'lg';
  className?: string;
}

const SIZE_MAP: Record<NonNullable<SiteLogoProps['size']>, string> = {
  sm: 'w-7 h-7 rounded-lg',
  md: 'w-9 h-9 rounded-xl',
  lg: 'w-10 h-10 rounded-xl',
};

export const SiteLogo: React.FC<SiteLogoProps> = ({
  size = 'md',
  className = '',
}) => {
  const [failed, setFailed] = useState(false);

  if (failed) {
    return (
      <div
        className={`${SIZE_MAP[size]} bg-sky-500 text-white flex items-center justify-center shrink-0 ${className}`}
      >
        <svg
          viewBox="0 0 24 24"
          className="w-5 h-5 fill-current"
          aria-hidden="true"
        >
          <circle cx="7" cy="8" r="2.1" />
          <circle cx="12" cy="6.2" r="2.1" />
          <circle cx="17" cy="8" r="2.1" />
          <path d="M12 10.5c-3.3 0-6 2.5-6 5.4 0 1.8 1.4 3.1 3.2 3.1 1.1 0 1.9-.5 2.8-.5s1.7.5 2.8.5c1.8 0 3.2-1.3 3.2-3.1 0-2.9-2.7-5.4-6-5.4Z" />
        </svg>
      </div>
    );
  }

  return (
    <img
      src={`${import.meta.env.BASE_URL}assets/aistudio/image_11ec88a0.png`}
      alt="BlepNet"
      onError={() => setFailed(true)}
      className={`${SIZE_MAP[size]} object-cover shrink-0 border border-slate-200 dark:border-slate-700 bg-slate-100 dark:bg-slate-800 ${className}`}
    />
  );
};
