import {
  BadgeCheck,
  Ban,
  Check,
  MoreHorizontal,
  Search,
  Shield,
  ShieldAlert,
  Users,
  VolumeX,
} from 'lucide-react';
import React, { useEffect, useRef, useState } from 'react';
import { profileService } from '../services/profileService';
import type { Profile, UserRole, UserStatus } from '../types';
import {
  formatExactDateUk,
  getRoleLabelUk,
  isProfileBanned,
  isProfileMuted,
} from '../utils/textHelpers';
import { Avatar } from './Avatar';
import { ConfirmModal } from './ConfirmModal';
import { UserIdentity } from './UserIdentity';

interface ModerationPanelProps {
  currentUser: Profile;
  onOpenProfile: (username: string) => void;
}

type ModFilter = 'all' | 'restricted' | 'staff';

const FILTER_TABS: {
  id: ModFilter;
  label: string;
  icon: React.ReactNode;
}[] = [
  { id: 'all', label: 'Усі', icon: <Users className="w-3.5 h-3.5" /> },
  {
    id: 'restricted',
    label: 'Порушники',
    icon: <ShieldAlert className="w-3.5 h-3.5" />,
  },
  { id: 'staff', label: 'Команда', icon: <Shield className="w-3.5 h-3.5" /> },
];

export const ModerationPanel: React.FC<ModerationPanelProps> = ({
  currentUser,
  onOpenProfile,
}) => {
  const [filter, setFilter] = useState<ModFilter>('all');
  const [query, setQuery] = useState('');
  const [users, setUsers] = useState<Profile[]>([]);
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [openMenuId, setOpenMenuId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pendingConfirm, setPendingConfirm] = useState<{
    target: Profile;
    title: string;
    description: string;
    confirmLabel: string;
    tone: 'primary' | 'danger';
    updates: {
      role?: UserRole;
      is_verified?: boolean;
      status?: UserStatus;
      muted_until?: string | null;
    };
  } | null>(null);

  const loadSeqRef = useRef(0);
  const isOwner = currentUser.role === 'owner';

  useEffect(() => {
    if (!openMenuId) return;
    const handleOutside = (e: MouseEvent) => {
      const target = e.target as HTMLElement | null;
      if (!target?.closest('[data-mod-menu-root="true"]')) {
        setOpenMenuId(null);
      }
    };
    const handleEscape = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpenMenuId(null);
    };
    document.addEventListener('mousedown', handleOutside);
    document.addEventListener('keydown', handleEscape);
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      document.removeEventListener('keydown', handleEscape);
    };
  }, [openMenuId]);

  useEffect(() => {
    const seq = ++loadSeqRef.current;
    const timer = window.setTimeout(async () => {
      setLoading(true);
      setError(null);
      try {
        const list = await profileService.getProfilesForModeration({
          filter,
          query,
          limit: 40,
        });
        if (loadSeqRef.current !== seq) return;
        setUsers(list);
      } catch (err) {
        if (loadSeqRef.current !== seq) return;
        setUsers([]);
        setError(
          err instanceof Error
            ? err.message
            : 'Не вдалося завантажити учасників.'
        );
      } finally {
        if (loadSeqRef.current === seq) {
          setLoading(false);
        }
      }
    }, 180);

    return () => window.clearTimeout(timer);
  }, [filter, query]);

  const handleAction = async (
    target: Profile,
    updates: {
      role?: UserRole;
      is_verified?: boolean;
      status?: UserStatus;
      muted_until?: string | null;
    }
  ) => {
    setBusyId(target.id);
    setOpenMenuId(null);
    setError(null);
    try {
      const updated = await profileService.moderateUser(
        currentUser,
        target,
        updates
      );
      setUsers((prev) => {
        const mapped = prev.map((u) => (u.id === updated.id ? updated : u));
        if (filter === 'restricted') {
          return mapped.filter(
            (u) => isProfileBanned(u) || isProfileMuted(u)
          );
        }
        if (filter === 'staff') {
          return mapped.filter(
            (u) =>
              u.role === 'owner' || u.role === 'moderator' || u.is_verified
          );
        }
        return mapped;
      });
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Не вдалося виконати дію.'
      );
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div>
      <div className="sticky top-[52px] lg:top-0 z-20 blep-sticky-bar bg-white/90 dark:bg-slate-950/90 backdrop-blur-md border-b border-slate-200 dark:border-slate-800 px-4 py-3">
        <h1 className="text-lg font-bold text-slate-900 dark:text-slate-100">
          Модерація
        </h1>
        <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
          {getRoleLabelUk(currentUser.role)} ·{' '}
          {isOwner
            ? 'ролі, верифікація, мути та бани'
            : 'мути учасників і видалення порушень'}
        </p>
      </div>

      <div className="p-4 border-b border-slate-200 dark:border-slate-800 space-y-3">
        <div className="flex items-center gap-2.5 px-3.5 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-900">
          <Search className="w-4 h-4 text-slate-400 shrink-0" />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Пошук за @username або ім’ям..."
            className="w-full bg-transparent text-sm text-slate-900 dark:text-slate-100 focus:outline-none"
          />
        </div>

        <div className="grid grid-cols-3 gap-1.5">
          {FILTER_TABS.map((tab) => {
            const active = filter === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setFilter(tab.id)}
                className={`py-2 px-2.5 rounded-xl border text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors cursor-pointer ${
                  active
                    ? 'border-sky-500 bg-sky-50 dark:bg-sky-950/40 text-sky-600 dark:text-sky-400'
                    : 'border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-900'
                }`}
              >
                {tab.icon}
                <span>{tab.label}</span>
              </button>
            );
          })}
        </div>

        {error && (
          <p className="text-xs font-medium text-rose-600 dark:text-rose-400">
            {error}
          </p>
        )}
      </div>

      {loading ? (
        <div className="divide-y divide-slate-200 dark:divide-slate-800">
          {[0, 1, 2, 3].map((i) => (
            <div key={i} className="p-4 flex items-center gap-3 animate-pulse">
              <div className="w-10 h-10 rounded-full bg-slate-200 dark:bg-slate-800 shrink-0" />
              <div className="flex-1 space-y-2">
                <div className="w-36 h-3.5 rounded bg-slate-200 dark:bg-slate-800" />
                <div className="w-24 h-3 rounded bg-slate-200 dark:bg-slate-800" />
              </div>
              <div className="w-20 h-8 rounded-lg bg-slate-200 dark:bg-slate-800 shrink-0" />
            </div>
          ))}
        </div>
      ) : users.length === 0 ? (
        <div className="p-10 text-center text-sm text-slate-500 dark:text-slate-400">
          {filter === 'restricted'
            ? 'Немає користувачів із мутом чи баном.'
            : 'Користувачів не знайдено.'}
        </div>
      ) : (
        <div className="divide-y divide-slate-200 dark:divide-slate-800">
          {users.map((u) => {
            const muted = isProfileMuted(u);
            const banned = isProfileBanned(u);
            const canAct =
              u.id !== currentUser.id &&
              u.role !== 'owner' &&
              (isOwner || u.role === 'user');
            const isBusy = busyId === u.id;
            const menuOpen = openMenuId === u.id;

            return (
              <div
                key={u.id}
                className="px-4 py-3 flex items-center justify-between gap-3 hover:bg-slate-50/60 dark:hover:bg-slate-900/30 transition-colors"
              >
                <button
                  type="button"
                  onClick={() => onOpenProfile(u.username)}
                  className="flex items-center gap-3 text-left min-w-0 flex-1 cursor-pointer"
                >
                  <Avatar profile={u} size="sm" />
                  <span className="min-w-0 block">
                    <UserIdentity profile={u} compact />
                    <span className="block text-[11px] text-slate-500 dark:text-slate-400 mt-0.5 truncate">
                      {banned ? (
                        <span className="text-rose-600 dark:text-rose-400 font-semibold">
                          Заблоковано
                        </span>
                      ) : muted ? (
                        <span className="text-amber-600 dark:text-amber-400 font-semibold">
                          Мут
                          {u.muted_until
                            ? ` до ${formatExactDateUk(u.muted_until)}`
                            : ''}
                        </span>
                      ) : (
                        <span className="text-emerald-600 dark:text-emerald-400">
                          Активний
                        </span>
                      )}
                    </span>
                  </span>
                </button>

                {canAct && (
                  <div
                    className="flex items-center gap-1.5 shrink-0 relative"
                    data-mod-menu-root="true"
                  >
                    {muted && !banned && (
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() =>
                          handleAction(u, {
                            status: 'active',
                            muted_until: null,
                          })
                        }
                        className="px-2.5 py-1.5 rounded-lg border border-emerald-300 dark:border-emerald-800 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-50 dark:hover:bg-emerald-950/40 text-xs font-semibold flex items-center gap-1 cursor-pointer disabled:opacity-50"
                      >
                        <Check className="w-3.5 h-3.5" />
                        <span className="hidden sm:inline">Зняти мут</span>
                      </button>
                    )}

                    {banned && isOwner && (
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() =>
                          setPendingConfirm({
                            target: u,
                            title: `Розблокувати @${u.username}?`,
                            description:
                              'Користувач знову зможе публікувати пости та писати в чат.',
                            confirmLabel: 'Розблокувати',
                            tone: 'primary',
                            updates: { status: 'active', muted_until: null },
                          })
                        }
                        className="px-2.5 py-1.5 rounded-lg border border-emerald-300 dark:border-emerald-800 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-50 dark:hover:bg-emerald-950/40 text-xs font-semibold cursor-pointer disabled:opacity-50"
                      >
                        Розблокувати
                      </button>
                    )}

                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() =>
                        setOpenMenuId(menuOpen ? null : u.id)
                      }
                      aria-label={`Дії для @${u.username}`}
                      aria-expanded={menuOpen}
                      className="min-h-[34px] px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 text-xs font-semibold text-slate-700 dark:text-slate-200 flex items-center gap-1 cursor-pointer disabled:opacity-50"
                    >
                      <MoreHorizontal className="w-4 h-4" />
                      <span className="hidden sm:inline">Дії</span>
                    </button>

                    {menuOpen && (
                      <div className="animate-dropdown-enter absolute right-0 top-full mt-1.5 w-56 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-xl py-1.5 z-30">
                        {isOwner && (
                          <>
                            <button
                              type="button"
                              onClick={() =>
                                handleAction(u, { is_verified: !u.is_verified })
                              }
                              className="w-full px-3 py-2 text-left text-xs font-semibold text-slate-800 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center gap-2 cursor-pointer"
                            >
                              <BadgeCheck className="w-4 h-4 text-sky-500 shrink-0" />
                              <span>
                                {u.is_verified
                                  ? 'Забрати верифікацію'
                                  : 'Верифікувати'}
                              </span>
                            </button>

                            <button
                              type="button"
                              onClick={() => {
                                setOpenMenuId(null);
                                const nextRole: UserRole =
                                  u.role === 'moderator' ? 'user' : 'moderator';
                                setPendingConfirm({
                                  target: u,
                                  title:
                                    nextRole === 'moderator'
                                      ? `Призначити @${u.username} модератором?`
                                      : `Зняти модератора з @${u.username}?`,
                                  description:
                                    nextRole === 'moderator'
                                      ? 'Користувач отримає права модератора спільноти.'
                                      : 'Користувач втратить права модератора.',
                                  confirmLabel:
                                    nextRole === 'moderator'
                                      ? 'Призначити'
                                      : 'Зняти роль',
                                  tone:
                                    nextRole === 'moderator'
                                      ? 'primary'
                                      : 'danger',
                                  updates: { role: nextRole },
                                });
                              }}
                              className="w-full px-3 py-2 text-left text-xs font-semibold text-slate-800 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center gap-2 cursor-pointer"
                            >
                              <Shield className="w-4 h-4 text-sky-500 shrink-0" />
                              <span>
                                {u.role === 'moderator'
                                  ? 'Зняти модератора'
                                  : 'Призначити модератором'}
                              </span>
                            </button>
                          </>
                        )}

                        {!banned && (
                          <>
                            {muted ? (
                              <button
                                type="button"
                                onClick={() =>
                                  handleAction(u, {
                                    status: 'active',
                                    muted_until: null,
                                  })
                                }
                                className="w-full px-3 py-2 text-left text-xs font-semibold text-emerald-700 dark:text-emerald-400 hover:bg-emerald-50 dark:hover:bg-emerald-950/30 flex items-center gap-2 cursor-pointer"
                              >
                                <VolumeX className="w-4 h-4 shrink-0" />
                                <span>Зняти мут</span>
                              </button>
                            ) : (
                              <>
                                <button
                                  type="button"
                                  onClick={() =>
                                    handleAction(u, {
                                      status: 'muted',
                                      muted_until: new Date(
                                        Date.now() + 3600_000
                                      ).toISOString(),
                                    })
                                  }
                                  className="w-full px-3 py-2 text-left text-xs font-semibold text-amber-700 dark:text-amber-300 hover:bg-amber-50 dark:hover:bg-amber-950/30 flex items-center gap-2 cursor-pointer"
                                >
                                  <VolumeX className="w-4 h-4 shrink-0" />
                                  <span>Мут 1 год</span>
                                </button>
                                <button
                                  type="button"
                                  onClick={() =>
                                    handleAction(u, {
                                      status: 'muted',
                                      muted_until: new Date(
                                        Date.now() + 24 * 3600_000
                                      ).toISOString(),
                                    })
                                  }
                                  className="w-full px-3 py-2 text-left text-xs font-semibold text-amber-700 dark:text-amber-300 hover:bg-amber-50 dark:hover:bg-amber-950/30 flex items-center gap-2 cursor-pointer"
                                >
                                  <VolumeX className="w-4 h-4 shrink-0" />
                                  <span>Мут 24 год</span>
                                </button>
                                <button
                                  type="button"
                                  onClick={() =>
                                    handleAction(u, {
                                      status: 'muted',
                                      muted_until: new Date(
                                        Date.now() + 7 * 24 * 3600_000
                                      ).toISOString(),
                                    })
                                  }
                                  className="w-full px-3 py-2 text-left text-xs font-semibold text-amber-700 dark:text-amber-300 hover:bg-amber-50 dark:hover:bg-amber-950/30 flex items-center gap-2 cursor-pointer"
                                >
                                  <VolumeX className="w-4 h-4 shrink-0" />
                                  <span>Мут 7 днів</span>
                                </button>
                              </>
                            )}
                          </>
                        )}

                        {isOwner && (
                          <button
                            type="button"
                            onClick={() => {
                              setOpenMenuId(null);
                              setPendingConfirm({
                                target: u,
                                title: banned
                                  ? `Розблокувати @${u.username}?`
                                  : `Заблокувати @${u.username}?`,
                                description: banned
                                  ? 'Користувач знову зможе створювати пости, коментарі та повідомлення.'
                                  : 'Користувач буде переведений у режим «лише читання».',
                                confirmLabel: banned
                                  ? 'Розблокувати'
                                  : 'Забанити',
                                tone: banned ? 'primary' : 'danger',
                                updates: {
                                  status: banned ? 'active' : 'banned',
                                  muted_until: null,
                                },
                              });
                            }}
                            className={`w-full px-3 py-2 text-left text-xs font-semibold flex items-center gap-2 cursor-pointer border-t border-slate-100 dark:border-slate-800 mt-1 pt-2 ${
                              banned
                                ? 'text-emerald-700 dark:text-emerald-400 hover:bg-emerald-50 dark:hover:bg-emerald-950/30'
                                : 'text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/30'
                            }`}
                          >
                            <Ban className="w-4 h-4 shrink-0" />
                            <span>
                              {banned ? 'Розблокувати' : 'Забанити акаунт'}
                            </span>
                          </button>
                        )}
                      </div>
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      <ConfirmModal
        open={Boolean(pendingConfirm)}
        title={pendingConfirm?.title ?? ''}
        description={pendingConfirm?.description}
        confirmLabel={pendingConfirm?.confirmLabel}
        tone={pendingConfirm?.tone ?? 'danger'}
        busy={Boolean(pendingConfirm && busyId === pendingConfirm.target.id)}
        onCancel={() => setPendingConfirm(null)}
        onConfirm={async () => {
          if (!pendingConfirm) return;
          const { target, updates } = pendingConfirm;
          setPendingConfirm(null);
          await handleAction(target, updates);
        }}
      />
    </div>
  );
};
