import {
  Bell,
  CheckCheck,
  Heart,
  Mail,
  MessageCircle,
  Repeat2,
  UserPlus,
  Volume2,
  VolumeX,
} from 'lucide-react';
import React, { useEffect, useState } from 'react';
import { notificationService } from '../services/notificationService';
import type { NotificationItem, Post, Profile } from '../types';
import { playNotificationSound } from '../utils/notificationSound';
import { formatRelativeTimeUk } from '../utils/textHelpers';
import { Avatar } from './Avatar';
import { EmojiText } from './EmojiText';

interface NotificationsViewProps {
  currentUser: Profile | null;
  soundEnabled: boolean;
  onToggleSound: (next: boolean) => void;
  onRequireAuth: () => void;
  onOpenProfile: (username: string) => void;
  onOpenPost: (post: Post) => void;
  onStartDm: (otherUserId: string) => void;
  onUnreadCountChange: (count: number) => void;
}

export const NotificationsView: React.FC<NotificationsViewProps> = ({
  currentUser,
  soundEnabled,
  onToggleSound,
  onRequireAuth,
  onOpenProfile,
  onOpenPost,
  onStartDm,
  onUnreadCountChange,
}) => {
  const [items, setItems] = useState<NotificationItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [markingAll, setMarkingAll] = useState(false);

  useEffect(() => {
    if (!currentUser) {
      setItems([]);
      setLoading(false);
      onUnreadCountChange(0);
      return;
    }

    let cancelled = false;
    setLoading(true);

    notificationService
      .getNotifications(currentUser.id, 50)
      .then((list) => {
        if (cancelled) return;
        setItems(list);
        onUnreadCountChange(list.filter((n) => !n.is_read).length);
      })
      .catch(() => {
        if (!cancelled) setItems([]);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    const unsub = notificationService.subscribeToNotifications(
      currentUser.id,
      (incoming) => {
        setItems((prev) => {
          if (prev.some((x) => x.id === incoming.id)) return prev;
          const next = [incoming, ...prev];
          onUnreadCountChange(next.filter((n) => !n.is_read).length);
          return next;
        });
      },
      (updated) => {
        setItems((prev) => {
          const next = prev.map((x) =>
            x.id === updated.id ? { ...x, is_read: Boolean(updated.is_read) } : x
          );
          onUnreadCountChange(next.filter((n) => !n.is_read).length);
          return next;
        });
      }
    );

    return () => {
      cancelled = true;
      unsub();
    };
  }, [currentUser, onUnreadCountChange]);

  if (!currentUser) {
    return (
      <div className="p-10 text-center space-y-4">
        <div className="w-12 h-12 rounded-2xl bg-sky-50 dark:bg-sky-950/50 text-sky-500 flex items-center justify-center mx-auto">
          <Bell className="w-6 h-6" />
        </div>
        <h1 className="text-xl font-bold text-slate-900 dark:text-slate-100">
          Сповіщення
        </h1>
        <p className="text-sm text-slate-500 dark:text-slate-400 max-w-sm mx-auto">
          Увійдіть в акаунт, щоб бачити лайки, репости, коментарі, підписки та
          нові повідомлення.
        </p>
        <button
          type="button"
          onClick={onRequireAuth}
          className="px-5 py-2.5 rounded-xl bg-sky-500 hover:bg-sky-600 text-white text-sm font-semibold cursor-pointer"
        >
          Увійти
        </button>
      </div>
    );
  }

  const unreadCount = items.filter((n) => !n.is_read).length;

  const handleMarkAllRead = async () => {
    if (unreadCount === 0 || markingAll) return;
    setMarkingAll(true);
    try {
      await notificationService.markAllRead(
        currentUser.id,
        items.map((n) => n.id)
      );
      setItems((prev) => prev.map((n) => ({ ...n, is_read: true })));
      onUnreadCountChange(0);
    } finally {
      setMarkingAll(false);
    }
  };

  const handleItemClick = (item: NotificationItem) => {
    if (!item.is_read) {
      notificationService.markOneRead(item.id, currentUser.id).catch(() => {});
      setItems((prev) => {
        const next = prev.map((n) =>
          n.id === item.id ? { ...n, is_read: true } : n
        );
        onUnreadCountChange(next.filter((n) => !n.is_read).length);
        return next;
      });
    }

    if (item.type === 'message' && item.actor_id) {
      onStartDm(item.actor_id);
      return;
    }
    if (item.post) {
      onOpenPost(item.post);
      return;
    }
    if (item.actor?.username) {
      onOpenProfile(item.actor.username);
    }
  };

  const getTypeVisual = (type: NotificationItem['type']) => {
    switch (type) {
      case 'like':
        return {
          icon: <Heart className="w-4 h-4 text-rose-500 fill-current" />,
          bg: 'bg-rose-50 dark:bg-rose-950/40',
          verb: 'вподобав(ла) ваш пост',
        };
      case 'repost':
        return {
          icon: <Repeat2 className="w-4 h-4 text-emerald-500" />,
          bg: 'bg-emerald-50 dark:bg-emerald-950/40',
          verb: 'репостнув(ла) ваш пост',
        };
      case 'comment':
        return {
          icon: <MessageCircle className="w-4 h-4 text-sky-500" />,
          bg: 'bg-sky-50 dark:bg-sky-950/40',
          verb: 'прокоментував(ла) ваш пост',
        };
      case 'follow':
        return {
          icon: <UserPlus className="w-4 h-4 text-violet-500" />,
          bg: 'bg-violet-50 dark:bg-violet-950/40',
          verb: 'підписався(лася) на вас',
        };
      case 'message':
        return {
          icon: <Mail className="w-4 h-4 text-sky-600 dark:text-sky-400" />,
          bg: 'bg-sky-50 dark:bg-sky-950/40',
          verb: 'надіслав(ла) повідомлення',
        };
    }
  };

  return (
    <div>
      <div className="sticky top-[52px] lg:top-0 z-20 blep-sticky-bar bg-white/90 dark:bg-slate-950/90 backdrop-blur-md border-b border-slate-200 dark:border-slate-800 px-4 py-3 flex items-center justify-between gap-2">
        <div className="min-w-0">
          <h1 className="text-lg font-bold text-slate-900 dark:text-slate-100 truncate">
            Сповіщення
          </h1>
          <p className="text-xs text-slate-500 tabular-nums">
            {unreadCount > 0 ? `${unreadCount} непрочитаних` : 'Усі прочитані'}
          </p>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => {
              const next = !soundEnabled;
              onToggleSound(next);
              if (next) playNotificationSound();
            }}
            title={
              soundEnabled
                ? 'Вимкнути звук сповіщень'
                : 'Увімкнути звук сповіщень'
            }
            className={`min-h-[38px] px-3 rounded-xl border text-xs font-semibold flex items-center gap-1.5 transition-colors cursor-pointer ${
              soundEnabled
                ? 'border-sky-200 dark:border-sky-800 bg-sky-50/70 dark:bg-sky-950/30 text-sky-700 dark:text-sky-300'
                : 'border-slate-200 dark:border-slate-700 text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800'
            }`}
          >
            {soundEnabled ? (
              <Volume2 className="w-4 h-4" />
            ) : (
              <VolumeX className="w-4 h-4" />
            )}
            <span className="hidden sm:inline">
              {soundEnabled ? 'Звук увімк.' : 'Без звуку'}
            </span>
          </button>

          {unreadCount > 0 && (
            <button
              type="button"
              disabled={markingAll}
              onClick={handleMarkAllRead}
              className="min-h-[38px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 text-xs font-semibold text-slate-700 dark:text-slate-200 flex items-center gap-1.5 transition-colors disabled:opacity-50 cursor-pointer"
            >
              <CheckCheck className="w-4 h-4 text-sky-500" />
              <span className="hidden sm:inline">Прочитати всі</span>
            </button>
          )}
        </div>
      </div>

      {loading ? (
        <div className="divide-y divide-slate-200 dark:divide-slate-800">
          {[0, 1, 2, 3, 4].map((i) => (
            <div key={i} className="p-4 flex items-start gap-3 animate-pulse">
              <div className="w-10 h-10 rounded-full bg-slate-200 dark:bg-slate-800 shrink-0" />
              <div className="flex-1 space-y-2">
                <div className="w-56 h-3.5 rounded bg-slate-200 dark:bg-slate-800" />
                <div className="w-3/4 h-3 rounded bg-slate-200 dark:bg-slate-800" />
              </div>
            </div>
          ))}
        </div>
      ) : items.length === 0 ? (
        <div className="p-12 text-center space-y-2">
          <Bell className="w-8 h-8 text-slate-300 dark:text-slate-700 mx-auto" />
          <p className="text-sm font-semibold text-slate-700 dark:text-slate-300">
            Сповіщень поки немає
          </p>
          <p className="text-xs text-slate-500 max-w-xs mx-auto">
            Тут з’являться реакції, репости, коментарі, нові підписники та
            повідомлення.
          </p>
        </div>
      ) : (
        <div className="divide-y divide-slate-200 dark:divide-slate-800">
          {items.map((item) => {
            const visual = getTypeVisual(item.type);
            const actorName =
              item.actor?.display_name ??
              (item.actor?.username ? `@${item.actor.username}` : 'Учасник');

            return (
              <button
                key={item.id}
                type="button"
                onClick={() => handleItemClick(item)}
                className={`w-full p-4 flex items-start gap-3 text-left transition-colors cursor-pointer ${
                  item.is_read
                    ? 'hover:bg-slate-50 dark:hover:bg-slate-900/40'
                    : 'bg-sky-50/60 dark:bg-sky-950/25 hover:bg-sky-50 dark:hover:bg-sky-950/35'
                }`}
              >
                <span
                  className={`w-9 h-9 rounded-xl ${visual.bg} flex items-center justify-center shrink-0 mt-0.5`}
                >
                  {visual.icon}
                </span>

                {item.actor && (
                  <span className="shrink-0">
                    <Avatar profile={item.actor} size="sm" />
                  </span>
                )}

                <span className="flex-1 min-w-0 block">
                  <span className="flex items-baseline justify-between gap-2">
                    <span className="text-sm text-slate-800 dark:text-slate-200 leading-snug">
                      <strong className="font-bold text-slate-900 dark:text-slate-100">
                        <EmojiText text={actorName} />
                      </strong>{' '}
                      <span>{visual.verb}</span>
                    </span>
                    <span className="text-[11px] text-slate-400 tabular-nums shrink-0">
                      {formatRelativeTimeUk(item.created_at)}
                    </span>
                  </span>

                  {(item.message_preview || item.post?.content) && (
                    <span className="block text-xs text-slate-500 dark:text-slate-400 mt-1 line-clamp-2">
                      <EmojiText
                        text={item.message_preview || item.post?.content || ''}
                      />
                    </span>
                  )}
                </span>

                {!item.is_read && (
                  <span
                    aria-label="Непрочитане"
                    className="w-2 h-2 rounded-full bg-sky-500 shrink-0 mt-2"
                  />
                )}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
};
