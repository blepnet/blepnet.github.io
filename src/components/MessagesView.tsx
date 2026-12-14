import {
  ArrowLeft,
  Ban,
  Check,
  CheckCheck,
  ChevronDown,
  Copy,
  Lock,
  MessageSquarePlus,
  Pencil,
  Reply,
  Search,
  Send,
  Sticker,
  Trash2,
  VolumeX,
  X,
} from 'lucide-react';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { formatActivityStatus } from '../services/activityService';
import { dmService } from '../services/dmService';
import { profileService } from '../services/profileService';
import type {
  ConversationItem,
  MessageItem,
  MessageReaction,
  Profile,
  StickerSelection,
} from '../types';
import {
  canUserWrite,
  formatExactDateUk,
  formatRelativeTimeUk,
  isProfileBanned,
  isProfileMuted,
} from '../utils/textHelpers';
import {
  QUICK_REACTION_OPTIONS,
  type UserPreferences,
} from '../utils/userSettings';
import { Avatar } from './Avatar';
import { ConfirmModal } from './ConfirmModal';
import { EmojiPickerButton } from './EmojiPickerButton';
import { EmojiText } from './EmojiText';
import {
  MentionSuggestionsPopup,
  useMentionAutocomplete,
} from './MentionAutocomplete';
import { StickerCatalogModal } from './StickerCatalogModal';
import { StickerPickerButton } from './StickerPickerButton';
import { UserIdentity } from './UserIdentity';

interface MessagesViewProps {
  currentUser: Profile | null;
  initialConversationId?: string | null;
  quickReactionEmoji?: string;
  myPreferences?: UserPreferences | null;
  onSelectConversation?: (convId: string | null) => void;
  onRequireAuth: () => void;
  onOpenProfile: (username: string) => void;
  onMessagesRead?: () => void;
  onRestrictedAction?: (actionLabel?: string) => void;
}

interface SavedScrollState {
  scrollTop: number;
  wasAtBottom: boolean;
}

interface TouchGestureState {
  msg: MessageItem;
  startX: number;
  startY: number;
  axis: 'pending' | 'horizontal' | 'vertical';
  longPressTimer: number | null;
  longPressed: boolean;
  maxDist: number;
}

const SCROLL_STORAGE_PREFIX = 'blepnet_dm_scroll:';
const AT_BOTTOM_THRESHOLD = 72;

function readSavedScroll(convId: string): SavedScrollState | null {
  try {
    const raw = sessionStorage.getItem(`${SCROLL_STORAGE_PREFIX}${convId}`);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<SavedScrollState>;
    if (
      typeof parsed.scrollTop === 'number' &&
      typeof parsed.wasAtBottom === 'boolean'
    ) {
      return {
        scrollTop: Math.max(0, parsed.scrollTop),
        wasAtBottom: parsed.wasAtBottom,
      };
    }
  } catch {
    // ignore storage errors
  }
  return null;
}

function writeSavedScroll(convId: string, state: SavedScrollState): void {
  try {
    sessionStorage.setItem(
      `${SCROLL_STORAGE_PREFIX}${convId}`,
      JSON.stringify(state)
    );
  } catch {
    // ignore storage errors
  }
}

export const MessagesView: React.FC<MessagesViewProps> = ({
  currentUser,
  initialConversationId,
  quickReactionEmoji = '❤️',
  myPreferences = null,
  onSelectConversation,
  onRequireAuth,
  onOpenProfile,
  onMessagesRead,
  onRestrictedAction,
}) => {
  const [conversations, setConversations] = useState<ConversationItem[]>([]);
  const [selectedConvId, setSelectedConvId] = useState<string | null>(
    initialConversationId ?? null
  );
  const [messages, setMessages] = useState<MessageItem[]>([]);
  const [reactions, setReactions] = useState<MessageReaction[]>([]);
  const [loadingConvs, setLoadingConvs] = useState(true);
  const [loadingMsgs, setLoadingMsgs] = useState(false);
  const [draft, setDraft] = useState('');
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Reply / Edit / Delete state
  const [replyToMsg, setReplyToMsg] = useState<MessageItem | null>(null);
  const [editingMsg, setEditingMsg] = useState<MessageItem | null>(null);
  const [deletingMsgId, setDeletingMsgId] = useState<string | null>(null);
  const [confirmDeleteMsg, setConfirmDeleteMsg] = useState<MessageItem | null>(
    null
  );

  // Скрол та кнопка-стрілка вниз з непрочитаними
  const [showScrollDown, setShowScrollDown] = useState(false);
  const [floatingUnreadCount, setFloatingUnreadCount] = useState(0);

  // Горизонтальний свайп та контекстне меню
  const [swipeState, setSwipeState] = useState<{
    msgId: string;
    offset: number;
  } | null>(null);
  const [contextMenu, setContextMenu] = useState<{
    msg: MessageItem;
    x: number;
    y: number;
  } | null>(null);
  const [copiedMsgId, setCopiedMsgId] = useState<string | null>(null);

  // Пошук користувача для нового чату та приватність ЛС
  const [showNewChat, setShowNewChat] = useState(false);
  const [userQuery, setUserQuery] = useState('');
  const [userResults, setUserResults] = useState<Profile[]>([]);
  const [userResultsAccess, setUserResultsAccess] = useState<
    Record<string, { allowed: boolean; reason: string | null }>
  >({});
  const [newChatError, setNewChatError] = useState<string | null>(null);
  const [showStickerCatalog, setShowStickerCatalog] = useState(false);
  const [stickerPickerRefresh, setStickerPickerRefresh] = useState(0);
  const [activeDmAccess, setActiveDmAccess] = useState<{
    allowed: boolean;
    reason: string | null;
  } | null>(null);

  const scrollContainerRef = useRef<HTMLDivElement | null>(null);
  const messagesEndRef = useRef<HTMLDivElement | null>(null);
  const messageRefs = useRef<Map<string, HTMLDivElement>>(new Map());
  const inputRef = useRef<HTMLInputElement | null>(null);

  const isAtBottomRef = useRef(true);
  const restoringConvRef = useRef<string | null>(null);
  const prevMsgCountRef = useRef(0);
  const scrollSaveTimerRef = useRef<number | null>(null);
  const touchGestureRef = useRef<TouchGestureState | null>(null);
  const lastTapRef = useRef<{ msgId: string; time: number } | null>(null);
  const lastTouchDoubleTapAtRef = useRef(0);

  const currentUserId = currentUser?.id ?? null;
  const onMessagesReadRef = useRef(onMessagesRead);
  onMessagesReadRef.current = onMessagesRead;

  const dmMention = useMentionAutocomplete({
    value: draft,
    targetRef: inputRef,
    disabled: sending,
    maxLength: 2000,
    onChange: setDraft,
  });

  const selectConversation = useCallback(
    (convId: string | null) => {
      setSelectedConvId(convId);
      onSelectConversation?.(convId);
    },
    [onSelectConversation]
  );

  const loadConversations = useCallback(async () => {
    if (!currentUserId) {
      setLoadingConvs(false);
      return;
    }
    try {
      const list = await dmService.getConversations(currentUserId);
      setConversations(list);
    } catch {
      setConversations([]);
    } finally {
      setLoadingConvs(false);
    }
  }, [currentUserId]);

  const loadConversationsRef = useRef(loadConversations);
  loadConversationsRef.current = loadConversations;

  useEffect(() => {
    loadConversations();
  }, [loadConversations]);

  // Realtime оновлення списку діалогів і бейджів
  useEffect(() => {
    if (!currentUserId) return;
    const unsub = dmService.subscribeToUserMessages(currentUserId, () => {
      loadConversationsRef.current();
    });
    return () => unsub();
  }, [currentUserId]);

  useEffect(() => {
    setSelectedConvId(initialConversationId ?? null);
  }, [initialConversationId]);

  useEffect(() => {
    setReplyToMsg(null);
    setEditingMsg(null);
    setDraft('');
    setError(null);
    setContextMenu(null);
    setSwipeState(null);
    setFloatingUnreadCount(0);
    setShowScrollDown(false);
    restoringConvRef.current = selectedConvId;
    prevMsgCountRef.current = 0;
  }, [selectedConvId]);

  const markReadAndClearBadge = useCallback(
    (convId: string) => {
      if (!currentUserId) return;
      dmService.markConversationRead(convId, currentUserId).then(() => {
        loadConversationsRef.current();
        onMessagesReadRef.current?.();
      });
      setConversations((prev) =>
        prev.map((c) => (c.id === convId ? { ...c, unread_count: 0 } : c))
      );
    },
    [currentUserId]
  );

  const markReadRef = useRef(markReadAndClearBadge);
  markReadRef.current = markReadAndClearBadge;

  useEffect(() => {
    if (!selectedConvId || !currentUserId) return;
    let active = true;
    setLoadingMsgs(true);
    setReactions([]);

    const savedScroll = readSavedScroll(selectedConvId);
    const shouldRestoreAbove = Boolean(savedScroll && !savedScroll.wasAtBottom);

    Promise.all([
      dmService.getMessages(selectedConvId),
      dmService.getConversationReactions(selectedConvId),
    ])
      .then(([msgs, rxns]) => {
        if (!active) return;
        setMessages(msgs);
        setReactions(rxns);

        const unreadIncoming = msgs.filter(
          (m) => m.sender_id !== currentUserId && !m.is_read
        ).length;

        if (shouldRestoreAbove) {
          setFloatingUnreadCount(unreadIncoming);
        } else if (unreadIncoming > 0) {
          setFloatingUnreadCount(0);
          markReadRef.current(selectedConvId);
        }
      })
      .catch(() => {
        if (active) {
          setMessages([]);
          setReactions([]);
        }
      })
      .finally(() => {
        if (active) setLoadingMsgs(false);
      });

    const unsubMsgs = dmService.subscribeToConversation(selectedConvId, {
      onInsert: (newMsg) => {
        setMessages((prev) =>
          prev.some((m) => m.id === newMsg.id) ? prev : [...prev, newMsg]
        );
        if (newMsg.sender_id !== currentUserId) {
          if (isAtBottomRef.current) {
            dmService
              .markConversationRead(selectedConvId, currentUserId)
              .then(() => onMessagesReadRef.current?.())
              .catch(() => {});
          } else {
            setFloatingUnreadCount((c) => c + 1);
            setShowScrollDown(true);
          }
        }
        loadConversationsRef.current();
      },
      onUpdate: (updatedMsg) => {
        setMessages((prev) =>
          prev.map((m) => (m.id === updatedMsg.id ? updatedMsg : m))
        );
        loadConversationsRef.current();
      },
      onDelete: (deletedId) => {
        setMessages((prev) => prev.filter((m) => m.id !== deletedId));
        setReactions((prev) => prev.filter((r) => r.message_id !== deletedId));
        setReplyToMsg((prev) => (prev?.id === deletedId ? null : prev));
        setEditingMsg((prev) => (prev?.id === deletedId ? null : prev));
        loadConversationsRef.current();
      },
    });

    const unsubReactions = dmService.subscribeToReactions(selectedConvId, {
      onUpsert: (reaction) => {
        setReactions((prev) => {
          const filtered = prev.filter(
            (r) =>
              r.id !== reaction.id &&
              !(
                r.message_id === reaction.message_id &&
                r.user_id === reaction.user_id
              )
          );
          return [...filtered, reaction];
        });
      },
      onDelete: (reactionId) => {
        setReactions((prev) => prev.filter((r) => r.id !== reactionId));
      },
    });

    return () => {
      active = false;
      unsubMsgs();
      unsubReactions();
    };
  }, [selectedConvId, currentUserId]);

  // Розумне позиціонування скролу при завантаженні діалогу та нових повідомленнях
  useEffect(() => {
    if (loadingMsgs || !selectedConvId) return;
    const container = scrollContainerRef.current;
    if (!container) return;

    const rafId = window.requestAnimationFrame(() => {
      if (restoringConvRef.current === selectedConvId) {
        restoringConvRef.current = null;
        prevMsgCountRef.current = messages.length;

        const saved = readSavedScroll(selectedConvId);
        if (saved && !saved.wasAtBottom) {
          const maxScroll = Math.max(
            0,
            container.scrollHeight - container.clientHeight
          );
          container.scrollTop = Math.min(saved.scrollTop, maxScroll);
          const dist =
            container.scrollHeight -
            container.scrollTop -
            container.clientHeight;
          const atBottom = dist <= AT_BOTTOM_THRESHOLD;
          isAtBottomRef.current = atBottom;
          setShowScrollDown(!atBottom);
          if (atBottom) {
            setFloatingUnreadCount(0);
            markReadRef.current(selectedConvId);
          }
        } else {
          container.scrollTop = container.scrollHeight;
          isAtBottomRef.current = true;
          setShowScrollDown(false);
          setFloatingUnreadCount(0);
          writeSavedScroll(selectedConvId, {
            scrollTop: container.scrollTop,
            wasAtBottom: true,
          });
        }
        return;
      }

      if (messages.length > prevMsgCountRef.current) {
        const lastMsg = messages[messages.length - 1];
        const mine = Boolean(lastMsg && lastMsg.sender_id === currentUserId);
        if (mine || isAtBottomRef.current) {
          container.scrollTo({
            top: container.scrollHeight,
            behavior:
              document.documentElement.dataset.reduceMotion === 'true'
                ? 'auto'
                : 'smooth',
          });
          isAtBottomRef.current = true;
          setShowScrollDown(false);
          setFloatingUnreadCount(0);
          writeSavedScroll(selectedConvId, {
            scrollTop: container.scrollHeight,
            wasAtBottom: true,
          });
        } else {
          setShowScrollDown(true);
        }
      }
      prevMsgCountRef.current = messages.length;
    });

    return () => window.cancelAnimationFrame(rafId);
  }, [loadingMsgs, messages, selectedConvId, currentUserId]);

  // Збереження позиції скролу перед перезавантаженням вкладки
  useEffect(() => {
    const handleBeforeUnload = () => {
      const container = scrollContainerRef.current;
      if (!selectedConvId || !container) return;
      const dist =
        container.scrollHeight - container.scrollTop - container.clientHeight;
      writeSavedScroll(selectedConvId, {
        scrollTop: container.scrollTop,
        wasAtBottom: dist <= AT_BOTTOM_THRESHOLD,
      });
    };
    window.addEventListener('beforeunload', handleBeforeUnload);
    return () => {
      handleBeforeUnload();
      window.removeEventListener('beforeunload', handleBeforeUnload);
    };
  }, [selectedConvId]);

  useEffect(() => {
    if (!contextMenu) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setContextMenu(null);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [contextMenu]);

  useEffect(() => {
    if (!showNewChat || !currentUserId) return;
    let cancelled = false;
    setNewChatError(null);
    const timer = window.setTimeout(async () => {
      try {
        const found = await profileService.searchProfiles(userQuery, 8);
        const filtered = found.filter((p) => p.id !== currentUserId);
        if (cancelled) return;
        setUserResults(filtered);
        const accessMap = await dmService.getDmAccessMap(
          currentUserId,
          filtered.map((u) => u.id),
          myPreferences
        );
        if (cancelled) return;
        const accessRecord: Record<
          string,
          { allowed: boolean; reason: string | null }
        > = {};
        accessMap.forEach((val, key) => {
          accessRecord[key] = val;
        });
        setUserResultsAccess(accessRecord);
      } catch {
        if (!cancelled) {
          setUserResults([]);
          setUserResultsAccess({});
        }
      }
    }, 180);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [
    userQuery,
    showNewChat,
    currentUserId,
    myPreferences?.dmPrivacyMode,
    myPreferences?.dmAllowlist,
    myPreferences?.dmBlocklist,
  ]);

  const activeConvForAccess =
    conversations.find((c) => c.id === selectedConvId) ?? null;
  const activePartnerId = activeConvForAccess?.other_user.id ?? null;

  useEffect(() => {
    if (!currentUserId || !activePartnerId) {
      setActiveDmAccess(null);
      return;
    }
    let cancelled = false;
    dmService
      .checkDmAccess(currentUserId, activePartnerId, myPreferences)
      .then((res) => {
        if (!cancelled) setActiveDmAccess(res);
      })
      .catch(() => {
        if (!cancelled) setActiveDmAccess(null);
      });
    return () => {
      cancelled = true;
    };
  }, [
    currentUserId,
    activePartnerId,
    myPreferences?.dmPrivacyMode,
    myPreferences?.dmAllowlist,
    myPreferences?.dmBlocklist,
  ]);

  if (!currentUser) {
    return (
      <div className="p-10 text-center space-y-4">
        <h1 className="text-xl font-bold text-slate-900 dark:text-slate-100">
          Особисті повідомлення
        </h1>
        <p className="text-sm text-slate-500 dark:text-slate-400 max-w-sm mx-auto">
          Увійдіть в акаунт, щоб переглядати та вести діалоги 1-на-1 з
          учасниками спільноти.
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

  const banned = isProfileBanned(currentUser);
  const muted = isProfileMuted(currentUser);
  const writable = canUserWrite(currentUser);
  const dmAllowed = !activeDmAccess || activeDmAccess.allowed;
  const canCompose = writable && dmAllowed;
  const activeConv =
    conversations.find((c) => c.id === selectedConvId) ?? null;
  const activePartnerActivity = activeConv
    ? formatActivityStatus(
        activeConv.other_user.last_active_at,
        Boolean(activeConv.other_user.is_mutual_follow)
      )
    : null;

  const messageById = new Map<string, MessageItem>(
    messages.map((m) => [m.id, m])
  );

  const reactionsByMessageId = new Map<string, MessageReaction[]>();
  for (const r of reactions) {
    const list = reactionsByMessageId.get(r.message_id);
    if (list) list.push(r);
    else reactionsByMessageId.set(r.message_id, [r]);
  }

  const handleChatScroll = () => {
    const container = scrollContainerRef.current;
    if (!container || !selectedConvId) return;

    const dist =
      container.scrollHeight - container.scrollTop - container.clientHeight;
    const atBottom = dist <= AT_BOTTOM_THRESHOLD;
    isAtBottomRef.current = atBottom;

    if (atBottom) {
      setShowScrollDown(false);
      if (floatingUnreadCount > 0) {
        setFloatingUnreadCount(0);
        markReadAndClearBadge(selectedConvId);
      }
    } else {
      setShowScrollDown(true);
    }

    if (scrollSaveTimerRef.current) {
      window.clearTimeout(scrollSaveTimerRef.current);
    }
    const snapshotTop = container.scrollTop;
    const convSnapshot = selectedConvId;
    scrollSaveTimerRef.current = window.setTimeout(() => {
      writeSavedScroll(convSnapshot, {
        scrollTop: snapshotTop,
        wasAtBottom: atBottom,
      });
    }, 100);
  };

  const scrollToBottomAndRead = () => {
    const container = scrollContainerRef.current;
    if (!container || !selectedConvId) return;
    container.scrollTo({
      top: container.scrollHeight,
      behavior:
        document.documentElement.dataset.reduceMotion === 'true'
          ? 'auto'
          : 'smooth',
    });
    isAtBottomRef.current = true;
    setShowScrollDown(false);
    setFloatingUnreadCount(0);
    writeSavedScroll(selectedConvId, {
      scrollTop: container.scrollHeight,
      wasAtBottom: true,
    });
    markReadAndClearBadge(selectedConvId);
  };

  const handleSendOrEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedConvId || !canCompose || !draft.trim() || sending) return;
    setSending(true);
    setError(null);
    try {
      if (editingMsg) {
        const updated = await dmService.editMessage(
          editingMsg.id,
          currentUser.id,
          draft
        );
        setMessages((prev) =>
          prev.map((m) => (m.id === updated.id ? updated : m))
        );
        setEditingMsg(null);
        setDraft('');
      } else {
        const sent = await dmService.sendMessage(
          selectedConvId,
          currentUser.id,
          draft,
          replyToMsg?.id ?? null
        );
        setMessages((prev) =>
          prev.some((m) => m.id === sent.id) ? prev : [...prev, sent]
        );
        setDraft('');
        setReplyToMsg(null);
      }
      await loadConversations();
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : editingMsg
          ? 'Не вдалося відредагувати повідомлення.'
          : 'Не вдалося надіслати повідомлення.'
      );
    } finally {
      setSending(false);
    }
  };

  const handleSendSticker = async (sticker: StickerSelection) => {
    if (!selectedConvId || !canCompose || sending) return;
    setSending(true);
    setError(null);
    try {
      const sent = await dmService.sendMessage(
        selectedConvId,
        currentUser.id,
        '',
        replyToMsg?.id ?? null,
        { id: sticker.id, url: sticker.url }
      );
      setMessages((prev) =>
        prev.some((m) => m.id === sent.id) ? prev : [...prev, sent]
      );
      setReplyToMsg(null);
      await loadConversations();
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Не вдалося надіслати стікер.'
      );
    } finally {
      setSending(false);
    }
  };

  const handleDeleteMessage = async (msg: MessageItem) => {
    if (banned || msg.sender_id !== currentUser.id || deletingMsgId) return;
    setDeletingMsgId(msg.id);
    setError(null);
    try {
      await dmService.deleteMessage(msg.id, currentUser.id);
      setMessages((prev) => prev.filter((m) => m.id !== msg.id));
      setReactions((prev) => prev.filter((r) => r.message_id !== msg.id));
      if (editingMsg?.id === msg.id) {
        setEditingMsg(null);
        setDraft('');
      }
      if (replyToMsg?.id === msg.id) {
        setReplyToMsg(null);
      }
      await loadConversations();
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Не вдалося видалити повідомлення.'
      );
    } finally {
      setDeletingMsgId(null);
      setConfirmDeleteMsg(null);
    }
  };

  const handleStartEdit = (msg: MessageItem) => {
    if (!canCompose || msg.sender_id !== currentUser.id) return;
    setReplyToMsg(null);
    setEditingMsg(msg);
    setDraft(msg.content);
    inputRef.current?.focus();
  };

  const handleStartReply = (msg: MessageItem) => {
    if (!canCompose) return;
    setEditingMsg(null);
    setReplyToMsg(msg);
    inputRef.current?.focus();
  };

  const handleToggleReaction = async (msg: MessageItem, emoji: string) => {
    if (!selectedConvId || banned) return;
    const existing = reactions.find(
      (r) => r.message_id === msg.id && r.user_id === currentUser.id
    );

    // Оптимістичне оновлення UI
    const snapshot = reactions;
    if (existing) {
      if (existing.emoji === emoji) {
        setReactions((prev) => prev.filter((r) => r.id !== existing.id));
      } else {
        setReactions((prev) =>
          prev.map((r) => (r.id === existing.id ? { ...r, emoji } : r))
        );
      }
    } else {
      const optimistic: MessageReaction = {
        id: `temp-${msg.id}-${currentUser.id}`,
        conversation_id: selectedConvId,
        message_id: msg.id,
        user_id: currentUser.id,
        emoji,
        created_at: new Date().toISOString(),
      };
      setReactions((prev) => [...prev, optimistic]);
    }

    try {
      const res = await dmService.toggleReaction(
        selectedConvId,
        msg.id,
        currentUser.id,
        emoji
      );
      if (res.reaction) {
        setReactions((prev) => {
          const withoutTemp = prev.filter(
            (r) =>
              !(
                r.message_id === msg.id && r.user_id === currentUser.id
              )
          );
          return res.mode === 'removed'
            ? withoutTemp
            : [...withoutTemp, res.reaction!];
        });
      }
    } catch {
      setReactions(snapshot);
    }
  };

  const openContextMenuAt = (msg: MessageItem, clientX: number, clientY: number) => {
    const menuWidth = 256;
    const menuHeight = 260;
    const x = Math.max(
      12,
      Math.min(clientX, window.innerWidth - menuWidth - 12)
    );
    const y = Math.max(
      12,
      Math.min(clientY, window.innerHeight - menuHeight - 12)
    );
    setContextMenu({ msg, x, y });
  };

  const handleCopyMessage = async (msg: MessageItem) => {
    try {
      await navigator.clipboard.writeText(msg.content);
      setCopiedMsgId(msg.id);
      window.setTimeout(() => {
        setCopiedMsgId((cur) => (cur === msg.id ? null : cur));
      }, 1500);
    } catch {
      // ignore clipboard denial
    }
    setContextMenu(null);
  };

  const handleMessageTouchStart = (
    msg: MessageItem,
    e: React.TouchEvent<HTMLDivElement>
  ) => {
    if (e.touches.length !== 1) return;
    const target = e.target as HTMLElement | null;
    if (target?.closest('button')) return;

    const touch = e.touches[0];
    if (touchGestureRef.current?.longPressTimer) {
      window.clearTimeout(touchGestureRef.current.longPressTimer);
    }

    const clientX = touch.clientX;
    const clientY = touch.clientY;
    const timer = window.setTimeout(() => {
      if (!touchGestureRef.current) return;
      touchGestureRef.current.longPressed = true;
      setSwipeState(null);
      window.getSelection()?.removeAllRanges();
      openContextMenuAt(msg, clientX, clientY);
    }, 440);

    touchGestureRef.current = {
      msg,
      startX: clientX,
      startY: clientY,
      axis: 'pending',
      longPressTimer: timer,
      longPressed: false,
      maxDist: 0,
    };
  };

  const handleMessageTouchMove = (e: React.TouchEvent<HTMLDivElement>) => {
    const g = touchGestureRef.current;
    if (!g || e.touches.length !== 1) return;

    const touch = e.touches[0];
    const dx = touch.clientX - g.startX;
    const dy = touch.clientY - g.startY;
    const dist = Math.hypot(dx, dy);
    if (dist > g.maxDist) g.maxDist = dist;

    if (dist > 8 && g.longPressTimer) {
      window.clearTimeout(g.longPressTimer);
      g.longPressTimer = null;
    }

    if (g.longPressed) return;

    if (g.axis === 'pending' && dist > 8) {
      if (Math.abs(dx) > Math.abs(dy) * 1.15 && canCompose) {
        g.axis = 'horizontal';
      } else {
        g.axis = 'vertical';
      }
    }

    if (g.axis === 'horizontal') {
      const clamped = Math.max(-68, Math.min(0, dx * 0.85));
      setSwipeState({ msgId: g.msg.id, offset: clamped });
    }
  };

  const handleMessageTouchEnd = (e: React.TouchEvent<HTMLDivElement>) => {
    const g = touchGestureRef.current;
    touchGestureRef.current = null;
    if (!g) return;

    if (g.longPressTimer) {
      window.clearTimeout(g.longPressTimer);
      g.longPressTimer = null;
    }

    if (g.axis === 'horizontal') {
      const triggered = swipeState?.msgId === g.msg.id && swipeState.offset <= -44;
      setSwipeState(null);
      if (triggered && canCompose) {
        handleStartReply(g.msg);
      }
      return;
    }

    if (g.longPressed || g.maxDist > 8) return;

    const target = e.target as HTMLElement | null;
    if (target?.closest('button')) return;

    const now = Date.now();
    const prev = lastTapRef.current;
    if (prev && prev.msgId === g.msg.id && now - prev.time < 300) {
      lastTapRef.current = null;
      lastTouchDoubleTapAtRef.current = now;
      if (!banned) {
        window.getSelection()?.removeAllRanges();
        handleToggleReaction(g.msg, quickReactionEmoji);
      }
    } else {
      lastTapRef.current = { msgId: g.msg.id, time: now };
    }
  };

  const handleMessageDoubleClick = (
    msg: MessageItem,
    e: React.MouseEvent<HTMLDivElement>
  ) => {
    if (Date.now() - lastTouchDoubleTapAtRef.current < 450) return;
    const target = e.target as HTMLElement | null;
    if (target?.closest('button')) return;
    if (banned) return;
    window.getSelection()?.removeAllRanges();
    handleToggleReaction(msg, quickReactionEmoji);
  };

  const scrollToMessage = (id: string) => {
    const el = messageRefs.current.get(id);
    if (el) {
      el.scrollIntoView({
        behavior:
          document.documentElement.dataset.reduceMotion === 'true'
            ? 'auto'
            : 'smooth',
        block: 'center',
      });
    }
  };

  const handleStartChatWith = async (otherId: string) => {
    setNewChatError(null);
    try {
      const cid = await dmService.getOrCreateConversation(
        currentUser.id,
        otherId,
        myPreferences
      );
      setShowNewChat(false);
      setUserQuery('');
      setNewChatError(null);
      await loadConversations();
      selectConversation(cid);
    } catch (err) {
      const msg =
        err instanceof Error ? err.message : 'Не вдалося відкрити діалог.';
      setNewChatError(msg);
      setError(msg);
    }
  };

  return (
    <div className="flex flex-col flex-1 min-h-0 w-full overflow-hidden">
      {/* Шапка списку діалогів (при відкритому чаті на мобільному ховаємо, щоб не дублювати заголовок) */}
      <div
        className={`${
          selectedConvId ? 'hidden sm:flex' : 'flex'
        } px-4 py-2.5 border-b border-slate-200 dark:border-slate-800 items-center justify-between gap-3 shrink-0`}
      >
        <div className="flex items-center gap-2 min-w-0">
          <h1 className="text-lg font-bold text-slate-900 dark:text-slate-100 truncate">
            Повідомлення
          </h1>
        </div>

        {writable && (
          <button
            type="button"
            onClick={() => {
              setNewChatError(null);
              setShowNewChat((s) => !s);
            }}
            className="px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 text-xs font-semibold flex items-center gap-1.5 cursor-pointer shrink-0"
          >
            <MessageSquarePlus className="w-4 h-4 text-sky-500" />
            <span>Новий чат</span>
          </button>
        )}
      </div>

      {showNewChat && (
        <div className="animate-slide-up p-3 border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900/50 shrink-0">
          <div className="flex items-center gap-2 px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950">
            <Search className="w-4 h-4 text-slate-400" />
            <input
              type="text"
              value={userQuery}
              onChange={(e) => {
                setUserQuery(e.target.value);
                if (newChatError) setNewChatError(null);
              }}
              placeholder="Знайти учасника за @username або ім’ям..."
              className="w-full bg-transparent text-[16px] sm:text-sm focus:outline-none text-slate-900 dark:text-slate-100"
            />
          </div>
          {newChatError && (
            <p className="mt-2 px-2 py-1.5 rounded-lg bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800 text-xs text-amber-800 dark:text-amber-300">
              {newChatError}
            </p>
          )}
          <div className="mt-2 max-h-48 overflow-y-auto overscroll-contain divide-y divide-slate-200 dark:divide-slate-800">
            {userResults.map((u) => {
              const access = userResultsAccess[u.id];
              const restricted = Boolean(access && !access.allowed);
              return (
                <button
                  key={u.id}
                  type="button"
                  onClick={() => handleStartChatWith(u.id)}
                  className="w-full py-2 px-2 flex items-center justify-between gap-2.5 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-lg text-left cursor-pointer"
                >
                  <span className="flex items-center gap-2.5 min-w-0">
                    <Avatar profile={u} size="sm" />
                    <UserIdentity profile={u} compact />
                  </span>
                  {restricted && (
                    <span className="inline-flex items-center gap-1 text-[11px] font-medium text-amber-600 dark:text-amber-400 shrink-0">
                      <Lock className="w-3 h-3" />
                      <span>ЛС обмежено</span>
                    </span>
                  )}
                </button>
              );
            })}
            {userResults.length === 0 && (
              <p className="text-xs text-slate-500 py-2 text-center">
                Нікого не знайдено
              </p>
            )}
          </div>
        </div>
      )}

      {/* Основна двопанельна зона */}
      <div className="flex-1 min-h-0 flex overflow-hidden">
        {/* Список діалогів */}
        <div
          className={`${
            selectedConvId ? 'hidden sm:block sm:w-64' : 'w-full sm:w-64'
          } border-r border-slate-200 dark:border-slate-800 overflow-y-auto overscroll-contain shrink-0 min-h-0`}
        >
          {loadingConvs ? (
            <div className="divide-y divide-slate-100 dark:divide-slate-800/80">
              {[0, 1, 2, 3].map((i) => (
                <div
                  key={i}
                  className="p-3.5 flex items-center gap-2.5 animate-pulse"
                >
                  <div className="w-9 h-9 rounded-full bg-slate-200 dark:bg-slate-800 shrink-0" />
                  <div className="flex-1 space-y-1.5">
                    <div className="w-28 h-3 rounded bg-slate-200 dark:bg-slate-800" />
                    <div className="w-36 h-2.5 rounded bg-slate-200 dark:bg-slate-800" />
                  </div>
                </div>
              ))}
            </div>
          ) : conversations.length === 0 ? (
            <div className="p-6 text-center text-xs text-slate-500">
              Поки немає діалогів. Оберіть «Новий чат», щоб написати учаснику.
            </div>
          ) : (
            conversations.map((conv) => {
              const active = conv.id === selectedConvId;
              const lastIsMine = conv.last_message?.sender_id === currentUser.id;
              const convOnline = formatActivityStatus(
                conv.other_user.last_active_at,
                Boolean(conv.other_user.is_mutual_follow)
              )?.isOnline;
              return (
                <button
                  key={conv.id}
                  type="button"
                  onClick={() => selectConversation(conv.id)}
                  className={`w-full p-3.5 border-b border-slate-100 dark:border-slate-800/80 flex items-start gap-2.5 text-left transition-colors cursor-pointer ${
                    active
                      ? 'bg-sky-50/80 dark:bg-sky-950/40'
                      : 'hover:bg-slate-50 dark:hover:bg-slate-900/50'
                  }`}
                >
                  <span className="relative shrink-0">
                    <Avatar profile={conv.other_user} size="sm" />
                    {convOnline && (
                      <span
                        aria-label="У мережі"
                        className="absolute bottom-0 right-0 w-2.5 h-2.5 rounded-full bg-emerald-500 ring-2 ring-white dark:ring-slate-950"
                      />
                    )}
                  </span>
                  <span className="flex-1 min-w-0 block">
                    <span className="flex items-center justify-between gap-1">
                      <span className="text-sm font-semibold text-slate-900 dark:text-slate-100 truncate">
                        <EmojiText text={conv.other_user.display_name} />
                      </span>
                      <span className="text-[11px] text-slate-400 tabular-nums shrink-0">
                        {formatRelativeTimeUk(conv.last_message_at)}
                      </span>
                    </span>
                    <span className="flex items-center justify-between gap-2 mt-0.5">
                      <span className="text-xs text-slate-500 dark:text-slate-400 truncate flex items-center gap-1 min-w-0">
                        {lastIsMine &&
                          conv.last_message &&
                          (conv.last_message.is_read ? (
                            <CheckCheck className="w-3.5 h-3.5 text-sky-500 shrink-0" />
                          ) : (
                            <Check className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                          ))}
                        <span className="truncate">
                          {conv.last_message?.content ? (
                            <EmojiText text={conv.last_message.content} />
                          ) : conv.last_message?.sticker_url ? (
                            'Стікер'
                          ) : (
                            'Новий діалог'
                          )}
                        </span>
                      </span>
                      {conv.unread_count > 0 && (
                        <span className="min-w-[18px] h-[18px] px-1 rounded-full bg-sky-500 text-white text-[10px] font-bold tabular-nums flex items-center justify-center shrink-0">
                          {conv.unread_count}
                        </span>
                      )}
                    </span>
                  </span>
                </button>
              );
            })
          )}
        </div>

        {/* Вікно чату */}
        <div
          className={`${
            selectedConvId ? 'flex' : 'hidden sm:flex'
          } flex-1 flex-col min-w-0 min-h-0 overflow-hidden`}
        >
          {!activeConv ? (
            <div className="flex-1 flex flex-col items-center justify-center p-6 text-center text-slate-400">
              <p className="text-sm font-medium text-slate-600 dark:text-slate-300">
                Оберіть діалог зліва
              </p>
              <p className="text-xs mt-1">
                Тут з’являться ваші особисті повідомлення 1-на-1.
              </p>
            </div>
          ) : (
            <>
              <div className="px-3 sm:px-4 py-2 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-2 shrink-0 bg-white dark:bg-slate-950">
                <div className="flex items-center gap-2 min-w-0">
                  <button
                    type="button"
                    onClick={() => selectConversation(null)}
                    aria-label="До списку діалогів"
                    className="sm:hidden min-h-[38px] min-w-[38px] -ml-1 rounded-full hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center justify-center shrink-0 cursor-pointer"
                  >
                    <ArrowLeft className="w-5 h-5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => onOpenProfile(activeConv.other_user.username)}
                    className="flex items-center gap-2.5 min-w-0 text-left cursor-pointer"
                  >
                    <Avatar profile={activeConv.other_user} size="sm" />
                    <span className="min-w-0 block">
                      <UserIdentity profile={activeConv.other_user} compact />
                      {activePartnerActivity && (
                        <span className="flex items-center gap-1 text-[11px] leading-tight mt-0.5">
                          <span
                            className={`w-1.5 h-1.5 rounded-full shrink-0 ${
                              activePartnerActivity.isOnline
                                ? 'bg-emerald-500'
                                : 'bg-slate-400 dark:bg-slate-600'
                            }`}
                          />
                          <span
                            className={
                              activePartnerActivity.isOnline
                                ? 'text-emerald-600 dark:text-emerald-400 font-semibold'
                                : 'text-slate-500 dark:text-slate-400'
                            }
                          >
                            {activePartnerActivity.label}
                          </span>
                        </span>
                      )}
                    </span>
                  </button>
                </div>

                {canCompose && (
                  <button
                    type="button"
                    onClick={() => setShowStickerCatalog(true)}
                    className="min-h-[36px] px-2.5 rounded-xl border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 text-xs font-semibold text-slate-700 dark:text-slate-200 flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    <Sticker className="w-3.5 h-3.5 text-sky-500 shrink-0" />
                    <span>Стікери</span>
                  </button>
                )}
              </div>

              <div className="relative flex-1 min-h-0 flex flex-col overflow-hidden">
                <div
                  key={selectedConvId}
                  ref={scrollContainerRef}
                  onScroll={handleChatScroll}
                  className="animate-fade-in flex-1 min-h-0 overflow-y-auto overflow-x-hidden overscroll-contain p-4 space-y-3"
                >
                  {loadingMsgs ? (
                    <div className="space-y-3">
                      <div className="flex justify-start">
                        <div className="w-48 h-11 rounded-2xl bg-slate-200 dark:bg-slate-800 animate-pulse" />
                      </div>
                      <div className="flex justify-end">
                        <div className="w-56 h-12 rounded-2xl bg-sky-200/70 dark:bg-sky-950 animate-pulse" />
                      </div>
                      <div className="flex justify-start">
                        <div className="w-40 h-10 rounded-2xl bg-slate-200 dark:bg-slate-800 animate-pulse" />
                      </div>
                    </div>
                  ) : messages.length === 0 ? (
                    <p className="text-center text-xs text-slate-400 py-8">
                      Напишіть перше повідомлення!
                    </p>
                  ) : (
                    messages.map((msg) => {
                      const isMine = msg.sender_id === currentUser.id;
                      const replied = msg.reply_to_id
                        ? messageById.get(msg.reply_to_id)
                        : undefined;
                      const replyAuthorName = replied
                        ? replied.sender_id === currentUser.id
                          ? 'Ви'
                          : activeConv.other_user.display_name
                        : null;

                      const msgReactions =
                        reactionsByMessageId.get(msg.id) ?? [];
                      const groupedMap = new Map<
                        string,
                        { emoji: string; count: number; reactedByMe: boolean }
                      >();
                      for (const r of msgReactions) {
                        const existing = groupedMap.get(r.emoji);
                        if (existing) {
                          existing.count += 1;
                          if (r.user_id === currentUser.id) {
                            existing.reactedByMe = true;
                          }
                        } else {
                          groupedMap.set(r.emoji, {
                            emoji: r.emoji,
                            count: 1,
                            reactedByMe: r.user_id === currentUser.id,
                          });
                        }
                      }
                      const groupedReactions = Array.from(groupedMap.values());

                      const activeSwipe =
                        swipeState?.msgId === msg.id ? swipeState.offset : 0;
                      const swipeProgress = Math.min(
                        1,
                        Math.abs(activeSwipe) / 44
                      );

                      const isStickerOnly =
                        Boolean(msg.sticker_url) && !msg.content.trim();

                      return (
                        <div
                          key={msg.id}
                          ref={(el) => {
                            if (el) messageRefs.current.set(msg.id, el);
                            else messageRefs.current.delete(msg.id);
                          }}
                          onTouchStart={(e) => handleMessageTouchStart(msg, e)}
                          onTouchMove={handleMessageTouchMove}
                          onTouchEnd={handleMessageTouchEnd}
                          onTouchCancel={() => {
                            if (touchGestureRef.current?.longPressTimer) {
                              window.clearTimeout(
                                touchGestureRef.current.longPressTimer
                              );
                            }
                            touchGestureRef.current = null;
                            setSwipeState(null);
                          }}
                          className="animate-message-enter relative group touch-pan-y"
                        >
                          {/* Іконка швидкої відповіді при свайпі вліво */}
                          {activeSwipe < -4 && (
                            <div
                              aria-hidden="true"
                              style={{
                                opacity: swipeProgress,
                                transform: `translateY(-50%) scale(${
                                  0.7 + swipeProgress * 0.3
                                })`,
                              }}
                              className={`pointer-events-none absolute right-1 top-1/2 w-8 h-8 rounded-full flex items-center justify-center transition-colors ${
                                swipeProgress >= 1
                                  ? 'bg-sky-500 text-white'
                                  : 'bg-slate-200 dark:bg-slate-800 text-slate-600 dark:text-slate-300'
                              }`}
                            >
                              <Reply className="w-4 h-4" />
                            </div>
                          )}

                          <div
                            style={{
                              transform:
                                activeSwipe !== 0
                                  ? `translateX(${activeSwipe}px)`
                                  : undefined,
                            }}
                            className={`flex items-end gap-1.5 ${
                              activeSwipe === 0
                                ? 'transition-transform duration-200'
                                : ''
                            } ${isMine ? 'justify-end' : 'justify-start'}`}
                          >
                            {isMine && !banned && (
                              <div className="hidden sm:flex items-center gap-0.5 opacity-0 group-hover:opacity-100 focus-within:opacity-100 transition-opacity shrink-0">
                                {canCompose && (
                                  <>
                                    <button
                                      type="button"
                                      onClick={() => handleStartReply(msg)}
                                      title="Відповісти"
                                      aria-label="Відповісти"
                                      className="min-h-[28px] min-w-[28px] rounded-lg text-slate-400 hover:text-sky-600 hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center justify-center cursor-pointer"
                                    >
                                      <Reply className="w-3.5 h-3.5" />
                                    </button>
                                    {Boolean(msg.content.trim()) && (
                                      <button
                                        type="button"
                                        onClick={() => handleStartEdit(msg)}
                                        title="Редагувати"
                                        aria-label="Редагувати"
                                        className="min-h-[28px] min-w-[28px] rounded-lg text-slate-400 hover:text-sky-600 hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center justify-center cursor-pointer"
                                      >
                                        <Pencil className="w-3.5 h-3.5" />
                                      </button>
                                    )}
                                  </>
                                )}
                                <button
                                  type="button"
                                  disabled={deletingMsgId === msg.id}
                                  onClick={() => setConfirmDeleteMsg(msg)}
                                  title="Видалити"
                                  aria-label="Видалити"
                                  className="min-h-[28px] min-w-[28px] rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40 flex items-center justify-center cursor-pointer disabled:opacity-50"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              </div>
                            )}

                            <div
                              onDoubleClick={(e) =>
                                handleMessageDoubleClick(msg, e)
                              }
                              onContextMenu={(e) => {
                                e.preventDefault();
                                e.stopPropagation();
                                openContextMenuAt(msg, e.clientX, e.clientY);
                              }}
                              className={`max-w-[78%] rounded-2xl text-sm select-text ${
                                isStickerOnly && !msg.reply_to_id
                                  ? 'px-1 py-1 bg-transparent text-slate-700 dark:text-slate-200'
                                  : isMine
                                  ? 'px-3.5 py-2.5 bg-sky-500 text-white rounded-br-sm'
                                  : 'px-3.5 py-2.5 bg-slate-100 dark:bg-slate-800 text-slate-900 dark:text-slate-100 rounded-bl-sm'
                              }`}
                            >
                              {msg.reply_to_id && (
                                <button
                                  type="button"
                                  onClick={() => {
                                    if (replied) scrollToMessage(replied.id);
                                  }}
                                  className={`w-full mb-1.5 px-2.5 py-1.5 rounded-xl text-left text-xs border transition-colors cursor-pointer ${
                                    isStickerOnly
                                      ? 'bg-slate-100 dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200'
                                      : isMine
                                      ? 'bg-sky-600/60 border-sky-300/40 text-sky-50 hover:bg-sky-600/80'
                                      : 'bg-white/80 dark:bg-slate-900/70 border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-white dark:hover:bg-slate-900'
                                  }`}
                                >
                                  {replied ? (
                                    <>
                                      <span className="block font-bold text-[11px] truncate">
                                        <EmojiText
                                          text={replyAuthorName || ''}
                                        />
                                      </span>
                                      <span className="block truncate opacity-90">
                                        {replied.content ? (
                                          <EmojiText text={replied.content} />
                                        ) : replied.sticker_url ? (
                                          'Стікер'
                                        ) : null}
                                      </span>
                                    </>
                                  ) : (
                                    <span className="italic opacity-75">
                                      Повідомлення видалено
                                    </span>
                                  )}
                                </button>
                              )}

                              {msg.sticker_url && (
                                <div
                                  className={`${
                                    msg.content.trim() ? 'mb-1.5' : ''
                                  } flex ${
                                    isMine ? 'justify-end' : 'justify-start'
                                  }`}
                                >
                                  <img
                                    src={msg.sticker_url}
                                    alt="Стікер"
                                    loading="lazy"
                                    className="w-32 h-32 sm:w-36 sm:h-36 object-contain select-none pointer-events-none"
                                  />
                                </div>
                              )}

                              {Boolean(msg.content.trim()) && (
                                <p className="whitespace-pre-wrap break-words">
                                  <EmojiText
                                    text={msg.content}
                                    onMentionClick={onOpenProfile}
                                    mentionClassName={
                                      isMine && !isStickerOnly
                                        ? 'text-white underline decoration-white/75 font-semibold cursor-pointer'
                                        : 'text-sky-600 dark:text-sky-400 hover:underline font-semibold cursor-pointer'
                                    }
                                  />
                                </p>
                              )}

                              {groupedReactions.length > 0 && (
                                <div
                                  className={`flex flex-wrap gap-1 mt-1.5 ${
                                    isMine ? 'justify-end' : 'justify-start'
                                  }`}
                                >
                                  {groupedReactions.map((r) => (
                                    <button
                                      key={r.emoji}
                                      type="button"
                                      disabled={banned}
                                      onClick={(e) => {
                                        e.stopPropagation();
                                        handleToggleReaction(msg, r.emoji);
                                      }}
                                      className={`animate-pop inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-semibold tabular-nums border transition-transform active:scale-95 cursor-pointer ${
                                        r.reactedByMe
                                          ? isMine && !isStickerOnly
                                            ? 'bg-white/25 border-white/60 text-white'
                                            : 'bg-sky-100 dark:bg-sky-900/60 border-sky-300 dark:border-sky-700 text-sky-700 dark:text-sky-200'
                                          : isMine && !isStickerOnly
                                          ? 'bg-sky-600/50 border-sky-300/30 text-sky-50 hover:bg-sky-600/70'
                                          : 'bg-white/80 dark:bg-slate-900/80 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-white dark:hover:bg-slate-900'
                                      }`}
                                    >
                                      <EmojiText text={r.emoji} />
                                      {r.count > 1 && <span>{r.count}</span>}
                                    </button>
                                  ))}
                                </div>
                              )}

                              <div
                                className={`text-[10px] mt-1 tabular-nums flex items-center gap-1 ${
                                  isStickerOnly
                                    ? isMine
                                      ? 'text-slate-500 dark:text-slate-400 justify-end'
                                      : 'text-slate-400 justify-start'
                                    : isMine
                                    ? 'text-sky-100 justify-end'
                                    : 'text-slate-400 justify-start'
                                }`}
                              >
                                {copiedMsgId === msg.id && (
                                  <span className="font-semibold">
                                    Скопійовано ·
                                  </span>
                                )}
                                {msg.edited_at && (
                                  <span
                                    title={`Відредаговано: ${formatExactDateUk(
                                      msg.edited_at
                                    )}`}
                                  >
                                    ред. ·
                                  </span>
                                )}
                                <span>
                                  {formatRelativeTimeUk(msg.created_at)}
                                </span>
                                {isMine &&
                                  (msg.is_read ? (
                                    <CheckCheck
                                      aria-label="Прочитано"
                                      className={`w-3.5 h-3.5 shrink-0 ${
                                        isStickerOnly
                                          ? 'text-sky-500'
                                          : 'text-white'
                                      }`}
                                    />
                                  ) : (
                                    <Check
                                      aria-label="Надіслано"
                                      className={`w-3.5 h-3.5 shrink-0 ${
                                        isStickerOnly
                                          ? 'text-slate-400'
                                          : 'text-sky-100/85'
                                      }`}
                                    />
                                  ))}
                              </div>
                            </div>

                            {!isMine && canCompose && (
                              <button
                                type="button"
                                onClick={() => handleStartReply(msg)}
                                title="Відповісти"
                                aria-label="Відповісти"
                                className="hidden sm:flex min-h-[28px] min-w-[28px] rounded-lg text-slate-400 hover:text-sky-600 hover:bg-slate-100 dark:hover:bg-slate-800 items-center justify-center opacity-0 group-hover:opacity-100 focus-within:opacity-100 transition-opacity shrink-0 cursor-pointer"
                              >
                                <Reply className="w-3.5 h-3.5" />
                              </button>
                            )}
                          </div>
                        </div>
                      );
                    })
                  )}
                  <div ref={messagesEndRef} />
                </div>

                {/* Кнопка-стрілка вниз з лічильником непрочитаних */}
                {(showScrollDown || floatingUnreadCount > 0) && (
                  <button
                    type="button"
                    onClick={scrollToBottomAndRead}
                    aria-label="До останніх повідомлень"
                    className="absolute bottom-3 right-4 z-20 w-10 h-10 rounded-full bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 shadow-lg hover:bg-slate-50 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 flex items-center justify-center transition-colors cursor-pointer animate-dropdown-enter"
                  >
                    <ChevronDown className="w-5 h-5" />
                    {floatingUnreadCount > 0 && (
                      <span className="absolute -top-2 -right-1 min-w-[20px] h-5 px-1.5 rounded-full bg-sky-500 text-white text-[11px] font-bold tabular-nums flex items-center justify-center shadow">
                        {floatingUnreadCount > 99 ? '99+' : floatingUnreadCount}
                      </span>
                    )}
                  </button>
                )}
              </div>

              {error && (
                <p className="px-4 py-1 text-xs text-rose-600 dark:text-rose-400">
                  {error}
                </p>
              )}

              {/* Індикатор відповіді або редагування */}
              {canCompose && (replyToMsg || editingMsg) && (
                <div className="animate-slide-up px-3 py-2 border-t border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900/70 flex items-center justify-between gap-2 text-xs shrink-0">
                  <div className="flex items-center gap-2 min-w-0">
                    {editingMsg ? (
                      <Pencil className="w-3.5 h-3.5 text-sky-500 shrink-0" />
                    ) : (
                      <Reply className="w-3.5 h-3.5 text-sky-500 shrink-0" />
                    )}
                    <div className="min-w-0">
                      <p className="font-semibold text-sky-600 dark:text-sky-400">
                        {editingMsg
                          ? 'Редагування повідомлення'
                          : `Відповідь для ${
                              replyToMsg?.sender_id === currentUser.id
                                ? 'себе'
                                : activeConv.other_user.display_name
                            }`}
                      </p>
                      <p className="text-slate-500 dark:text-slate-400 truncate">
                        {editingMsg?.content ? (
                          <EmojiText text={editingMsg.content} />
                        ) : replyToMsg?.content ? (
                          <EmojiText text={replyToMsg.content} />
                        ) : replyToMsg?.sticker_url ? (
                          'Стікер'
                        ) : (
                          ''
                        )}
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    aria-label="Скасувати"
                    onClick={() => {
                      if (editingMsg) setDraft('');
                      setEditingMsg(null);
                      setReplyToMsg(null);
                    }}
                    className="min-h-[32px] min-w-[32px] rounded-full hover:bg-slate-200 dark:hover:bg-slate-800 flex items-center justify-center text-slate-500 cursor-pointer"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
              )}

              {canCompose ? (
                <form
                  onSubmit={handleSendOrEdit}
                  className="p-2.5 sm:p-3 border-t border-slate-200 dark:border-slate-800 flex items-center gap-2 shrink-0 bg-white dark:bg-slate-950"
                >
                  <div className="flex-1 min-w-0 flex items-center gap-0.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 focus-within:border-sky-500 pl-3.5 pr-1">
                    <input
                      ref={inputRef}
                      type="text"
                      maxLength={2000}
                      value={draft}
                      onChange={(e) => setDraft(e.target.value)}
                      onClick={dmMention.syncMentionFromTarget}
                      onKeyUp={dmMention.syncMentionFromTarget}
                      onKeyDown={(e) => {
                        dmMention.handleMentionKeyDown(e);
                      }}
                      onFocus={() => {
                        if (isAtBottomRef.current) {
                          window.setTimeout(() => {
                            const c = scrollContainerRef.current;
                            if (c) c.scrollTop = c.scrollHeight;
                          }, 180);
                        }
                      }}
                      placeholder={
                        editingMsg
                          ? 'Відредагуйте повідомлення...'
                          : 'Напишіть повідомлення...'
                      }
                      className="flex-1 min-w-0 py-2.5 bg-transparent text-[16px] sm:text-sm text-slate-900 dark:text-slate-100 focus:outline-none"
                    />
                    <MentionSuggestionsPopup
                      open={dmMention.isOpen}
                      items={dmMention.items}
                      loading={dmMention.loading}
                      activeIndex={dmMention.activeIndex}
                      targetRef={inputRef}
                      placement="top"
                      onHoverIndex={dmMention.setActiveIndex}
                      onSelect={dmMention.selectMention}
                      onClose={dmMention.closeMentions}
                    />
                    {!editingMsg && (
                      <StickerPickerButton
                        currentUserId={currentUser.id}
                        disabled={sending}
                        placement="top"
                        refreshToken={stickerPickerRefresh}
                        className="min-h-[38px] min-w-[38px] shrink-0"
                        onSelectSticker={handleSendSticker}
                        onOpenCatalog={() => setShowStickerCatalog(true)}
                      />
                    )}
                    <EmojiPickerButton
                      targetRef={inputRef}
                      value={draft}
                      maxLength={2000}
                      disabled={sending}
                      onChange={setDraft}
                      placement="top"
                      className="min-h-[38px] min-w-[38px] shrink-0"
                    />
                  </div>
                  <button
                    type="submit"
                    disabled={sending || !draft.trim()}
                    aria-label={editingMsg ? 'Зберегти' : 'Надіслати'}
                    className="min-h-[42px] min-w-[42px] px-3.5 rounded-xl bg-sky-500 hover:bg-sky-600 active:scale-95 text-white flex items-center justify-center transition-all duration-150 disabled:opacity-50 cursor-pointer"
                  >
                    {editingMsg ? (
                      <Check className="w-4 h-4" />
                    ) : (
                      <Send className="w-4 h-4" />
                    )}
                  </button>
                </form>
              ) : !writable ? (
                <div className="p-3 border-t border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900 text-xs text-slate-600 dark:text-slate-400 flex items-center justify-between gap-2 shrink-0">
                  <div className="flex items-center gap-2 min-w-0">
                    {banned ? (
                      <>
                        <Ban className="w-4 h-4 text-rose-500 shrink-0" />
                        <span className="truncate">
                          Акаунт заблоковано (тільки читання).
                        </span>
                      </>
                    ) : muted ? (
                      <>
                        <VolumeX className="w-4 h-4 text-amber-500 shrink-0" />
                        <span className="truncate">
                          Мут
                          {currentUser.muted_until
                            ? ` до ${formatExactDateUk(currentUser.muted_until)}`
                            : ''}
                          .
                        </span>
                      </>
                    ) : null}
                  </div>
                  {onRestrictedAction && (
                    <button
                      type="button"
                      onClick={() =>
                        onRestrictedAction('надсилання повідомлень')
                      }
                      className="px-2.5 py-1.5 rounded-lg bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs font-semibold text-sky-600 dark:text-sky-400 hover:bg-slate-100 dark:hover:bg-slate-700 transition-colors cursor-pointer shrink-0"
                    >
                      Подати апеляцію
                    </button>
                  )}
                </div>
              ) : (
                <div className="p-3 border-t border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900 text-xs text-slate-600 dark:text-slate-400 flex items-center gap-2 shrink-0">
                  <Lock className="w-4 h-4 text-amber-500 shrink-0" />
                  <span className="leading-snug">
                    {activeDmAccess?.reason ||
                      'Особисті повідомлення з цим користувачем обмежено налаштуваннями приватності.'}
                  </span>
                </div>
              )}
            </>
          )}
        </div>
      </div>

      {/* Контекстне меню повідомлення (ПК правий клік / телефон довге натискання) */}
      {contextMenu && (
        <div
          className="fixed inset-0 z-50"
          onClick={() => setContextMenu(null)}
          onContextMenu={(e) => {
            e.preventDefault();
            setContextMenu(null);
          }}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            style={{ left: `${contextMenu.x}px`, top: `${contextMenu.y}px` }}
            className="fixed w-64 rounded-2xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 shadow-2xl p-2 animate-dropdown-enter"
          >
            {!banned && (
              <div className="grid grid-cols-4 gap-1 pb-2 mb-1.5 border-b border-slate-100 dark:border-slate-800">
                {((QUICK_REACTION_OPTIONS as readonly string[]).includes(
                  quickReactionEmoji
                )
                  ? [...QUICK_REACTION_OPTIONS]
                  : [
                      quickReactionEmoji,
                      ...QUICK_REACTION_OPTIONS.filter(
                        (e) => e !== quickReactionEmoji
                      ).slice(0, 7),
                    ]
                ).map((emoji) => {
                  const myReacted = reactions.some(
                    (r) =>
                      r.message_id === contextMenu.msg.id &&
                      r.user_id === currentUser.id &&
                      r.emoji === emoji
                  );
                  return (
                    <button
                      key={emoji}
                      type="button"
                      onClick={() => {
                        const targetMsg = contextMenu.msg;
                        setContextMenu(null);
                        handleToggleReaction(targetMsg, emoji);
                      }}
                      aria-label={`Реакція ${emoji}`}
                      className={`h-9 rounded-xl text-lg flex items-center justify-center transition-transform hover:scale-110 cursor-pointer ${
                        myReacted
                          ? 'bg-sky-100 dark:bg-sky-900/60 ring-1 ring-sky-500'
                          : 'hover:bg-slate-100 dark:hover:bg-slate-800'
                      }`}
                    >
                      <EmojiText text={emoji} />
                    </button>
                  );
                })}
              </div>
            )}

            <div className="space-y-0.5">
              {canCompose && (
                <button
                  type="button"
                  onClick={() => {
                    const targetMsg = contextMenu.msg;
                    setContextMenu(null);
                    handleStartReply(targetMsg);
                  }}
                  className="w-full px-3 py-2 rounded-xl text-left text-xs sm:text-sm font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center gap-2.5 cursor-pointer"
                >
                  <Reply className="w-4 h-4 text-sky-500 shrink-0" />
                  <span>Відповісти</span>
                </button>
              )}

              {Boolean(contextMenu.msg.content.trim()) && (
                <button
                  type="button"
                  onClick={() => handleCopyMessage(contextMenu.msg)}
                  className="w-full px-3 py-2 rounded-xl text-left text-xs sm:text-sm font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center gap-2.5 cursor-pointer"
                >
                  <Copy className="w-4 h-4 text-slate-500 shrink-0" />
                  <span>Копіювати текст</span>
                </button>
              )}

              {contextMenu.msg.sender_id === currentUser.id &&
                canCompose &&
                Boolean(contextMenu.msg.content.trim()) && (
                  <button
                    type="button"
                    onClick={() => {
                      const targetMsg = contextMenu.msg;
                      setContextMenu(null);
                      handleStartEdit(targetMsg);
                    }}
                    className="w-full px-3 py-2 rounded-xl text-left text-xs sm:text-sm font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center gap-2.5 cursor-pointer"
                  >
                    <Pencil className="w-4 h-4 text-slate-500 shrink-0" />
                    <span>Редагувати</span>
                  </button>
                )}

              {contextMenu.msg.sender_id === currentUser.id && !banned && (
                <button
                  type="button"
                  onClick={() => {
                    const targetMsg = contextMenu.msg;
                    setContextMenu(null);
                    setConfirmDeleteMsg(targetMsg);
                  }}
                  className="w-full px-3 py-2 rounded-xl text-left text-xs sm:text-sm font-semibold text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/40 flex items-center gap-2.5 cursor-pointer"
                >
                  <Trash2 className="w-4 h-4 shrink-0" />
                  <span>Видалити</span>
                </button>
              )}
            </div>
          </div>
        </div>
      )}

      <ConfirmModal
        open={Boolean(confirmDeleteMsg)}
        title="Видалити повідомлення?"
        description="Повідомлення буде видалено з цього діалогу назавжди."
        confirmLabel="Видалити"
        tone="danger"
        busy={Boolean(deletingMsgId)}
        onCancel={() => setConfirmDeleteMsg(null)}
        onConfirm={() => {
          if (confirmDeleteMsg) {
            handleDeleteMessage(confirmDeleteMsg);
          }
        }}
      />

      <StickerCatalogModal
        open={showStickerCatalog}
        currentUser={currentUser}
        onClose={() => setShowStickerCatalog(false)}
        onRequireAuth={onRequireAuth}
        onCollectionChanged={() => setStickerPickerRefresh((n) => n + 1)}
      />
    </div>
  );
};
