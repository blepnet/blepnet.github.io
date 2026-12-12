import { BadgeCheck, Ban, Crown, Shield } from 'lucide-react';
import React from 'react';
import type { Profile } from '../types';
import { EmojiText } from './EmojiText';

interface UserIdentityProps {
  profile: Profile;
  onClick?: () => void;
  compact?: boolean;
}

export const UserIdentity: React.FC<UserIdentityProps> = ({
  profile,
  onClick,
  compact = false,
}) => {
  const showOwnerCrown =
    profile.role === 'owner' && profile.show_owner_badge !== false;
  const isBanned = profile.status === 'banned';

  return (
    <span className="flex flex-wrap items-center gap-x-1.5 gap-y-0.5 min-w-0">
      {onClick ? (
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            onClick();
          }}
          className="font-bold text-slate-900 dark:text-slate-100 truncate max-w-[200px] hover:underline cursor-pointer"
        >
          <EmojiText text={profile.display_name} />
        </button>
      ) : (
        <span className="font-bold text-slate-900 dark:text-slate-100 truncate max-w-[200px]">
          <EmojiText text={profile.display_name} />
        </span>
      )}

      {profile.is_verified && (
        <BadgeCheck
          aria-label="Верифікований профіль"
          className="w-4 h-4 text-sky-500 shrink-0"
        />
      )}

      {showOwnerCrown && (
        <span
          title="Власник BlepNet"
          className="inline-flex items-center gap-0.5 text-xs font-semibold text-amber-600 dark:text-amber-400 shrink-0"
        >
          <Crown className="w-3.5 h-3.5" />
          {!compact && <span>Власник</span>}
        </span>
      )}

      {profile.role === 'moderator' && (
        <span
          title="Модератор спільноти"
          aria-label="Модератор спільноти"
          className="inline-flex items-center text-sky-600 dark:text-sky-400 shrink-0"
        >
          <Shield className="w-3.5 h-3.5" />
        </span>
      )}

      {isBanned && (
        <span
          title="Акаунт заблоковано"
          aria-label="Заблокований користувач"
          className="inline-flex items-center text-rose-500 dark:text-rose-400 shrink-0"
        >
          <Ban className="w-3.5 h-3.5" />
        </span>
      )}

      <span className="text-sm text-slate-500 dark:text-slate-400 truncate max-w-[160px]">
        @{profile.username}
      </span>
    </span>
  );
};
