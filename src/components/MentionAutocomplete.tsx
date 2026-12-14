import { Loader2 } from 'lucide-react';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { profileService } from '../services/profileService';
import type { Profile } from '../types';
import { Avatar } from './Avatar';
import { EmojiText } from './EmojiText';

interface ActiveMentionMatch {
  query: string;
  startIndex: number;
  endIndex: number;
}

interface UseMentionAutocompleteOptions {
  value: string;
  targetRef: React.RefObject<HTMLTextAreaElement | HTMLInputElement | null>;
  disabled?: boolean;
  maxLength?: number;
  onChange: (nextValue: string) => void;
}

function findActiveMention(
  text: string,
  caretPos: number
): ActiveMentionMatch | null {
  const safeCaret = Math.max(0, Math.min(caretPos, text.length));
  const beforeCaret = text.slice(0, safeCaret);
  const match = /(?:^|[\s(\[{"'«,:;>])@([a-zA-Z0-9._-]{0,20})$/.exec(
    beforeCaret
  );
  if (!match) return null;

  const query = match[1] ?? '';
  const atIndex = safeCaret - query.length - 1;
  if (atIndex < 0 || text[atIndex] !== '@') return null;

  return {
    query: query.toLowerCase(),
    startIndex: atIndex,
    endIndex: safeCaret,
  };
}

export function useMentionAutocomplete({
  value,
  targetRef,
  disabled = false,
  maxLength,
  onChange,
}: UseMentionAutocompleteOptions) {
  const [activeMention, setActiveMention] = useState<ActiveMentionMatch | null>(
    null
  );
  const [items, setItems] = useState<Profile[]>([]);
  const [loading, setLoading] = useState(false);
  const [activeIndex, setActiveIndex] = useState(0);
  const [dismissedAt, setDismissedAt] = useState<number | null>(null);

  const cacheRef = useRef<Map<string, Profile[]>>(new Map());
  const reqIdRef = useRef(0);

  const syncMentionFromTarget = useCallback(() => {
    if (disabled) {
      setActiveMention(null);
      return;
    }
    const el = targetRef.current;
    if (!el) {
      setActiveMention(null);
      return;
    }
    const caret = el.selectionStart ?? value.length;
    const found = findActiveMention(el.value, caret);
    if (!found) {
      setActiveMention(null);
      setDismissedAt(null);
      return;
    }
    if (dismissedAt !== null && dismissedAt === found.startIndex) {
      setActiveMention(null);
      return;
    }
    if (dismissedAt !== null && dismissedAt !== found.startIndex) {
      setDismissedAt(null);
    }
    setActiveMention(found);
  }, [disabled, targetRef, value.length, dismissedAt]);

  // Синхронізація при зовнішній зміні значення (наприклад, вставка емодзі або очищення)
  useEffect(() => {
    if (disabled) {
      setActiveMention(null);
      return;
    }
    const el = targetRef.current;
    if (!el || document.activeElement !== el) {
      return;
    }
    const caret = el.selectionStart ?? value.length;
    const found = findActiveMention(value, caret);
    if (!found) {
      setActiveMention(null);
      setDismissedAt(null);
      return;
    }
    if (dismissedAt !== null && dismissedAt === found.startIndex) {
      return;
    }
    setActiveMention(found);
  }, [value, disabled, targetRef, dismissedAt]);

  useEffect(() => {
    if (!activeMention || disabled) {
      setItems([]);
      setLoading(false);
      return;
    }

    const q = activeMention.query;
    const cached = cacheRef.current.get(q);
    if (cached) {
      setItems(cached);
      setActiveIndex(0);
      setLoading(false);
      return;
    }

    const currentReq = ++reqIdRef.current;
    setLoading(true);
    const timer = window.setTimeout(() => {
      profileService
        .searchProfiles(q ? `@${q}` : '', 6)
        .then((res) => {
          if (reqIdRef.current !== currentReq) return;
          cacheRef.current.set(q, res);
          setItems(res);
          setActiveIndex(0);
        })
        .catch(() => {
          if (reqIdRef.current !== currentReq) return;
          setItems([]);
        })
        .finally(() => {
          if (reqIdRef.current === currentReq) {
            setLoading(false);
          }
        });
    }, 130);

    return () => {
      window.clearTimeout(timer);
    };
  }, [activeMention, disabled]);

  const selectMention = useCallback(
    (profile: Profile) => {
      if (!activeMention) return;
      const before = value.slice(0, activeMention.startIndex);
      const after = value.slice(activeMention.endIndex);
      const needsTrailingSpace = !after.startsWith(' ');
      const inserted = `@${profile.username}${needsTrailingSpace ? ' ' : ''}`;
      let next = `${before}${inserted}${after}`;
      if (typeof maxLength === 'number') {
        next = next.slice(0, maxLength);
      }

      const nextCaret = Math.min(
        before.length + inserted.length,
        next.length
      );
      setActiveMention(null);
      setDismissedAt(null);
      onChange(next);

      requestAnimationFrame(() => {
        const el = targetRef.current;
        if (el) {
          el.focus();
          el.setSelectionRange(nextCaret, nextCaret);
        }
      });
    },
    [activeMention, value, maxLength, onChange, targetRef]
  );

  const closeMentions = useCallback(() => {
    if (activeMention) {
      setDismissedAt(activeMention.startIndex);
    }
    setActiveMention(null);
  }, [activeMention]);

  const isOpen = Boolean(activeMention) && !disabled && (loading || items.length > 0);

  const handleMentionKeyDown = useCallback(
    (e: React.KeyboardEvent<HTMLTextAreaElement | HTMLInputElement>): boolean => {
      if (!activeMention || disabled) return false;
      if (!loading && items.length === 0) return false;

      if (e.key === 'Escape') {
        e.preventDefault();
        closeMentions();
        return true;
      }

      if (items.length === 0) return false;

      if (e.key === 'ArrowDown') {
        e.preventDefault();
        setActiveIndex((prev) => (prev + 1) % items.length);
        return true;
      }

      if (e.key === 'ArrowUp') {
        e.preventDefault();
        setActiveIndex((prev) => (prev - 1 + items.length) % items.length);
        return true;
      }

      if (e.key === 'Enter' || e.key === 'Tab') {
        const chosen = items[activeIndex] ?? items[0];
        if (chosen) {
          e.preventDefault();
          selectMention(chosen);
          return true;
        }
      }

      return false;
    },
    [
      activeMention,
      disabled,
      loading,
      items,
      activeIndex,
      closeMentions,
      selectMention,
    ]
  );

  return {
    isOpen,
    items,
    loading,
    activeIndex,
    setActiveIndex,
    syncMentionFromTarget,
    selectMention,
    closeMentions,
    handleMentionKeyDown,
  };
}

interface MentionSuggestionsPopupProps {
  open: boolean;
  items: Profile[];
  loading: boolean;
  activeIndex: number;
  targetRef: React.RefObject<HTMLTextAreaElement | HTMLInputElement | null>;
  placement?: 'auto' | 'top' | 'bottom';
  onHoverIndex: (index: number) => void;
  onSelect: (profile: Profile) => void;
  onClose: () => void;
}

export const MentionSuggestionsPopup: React.FC<
  MentionSuggestionsPopupProps
> = ({
  open,
  items,
  loading,
  activeIndex,
  targetRef,
  placement = 'auto',
  onHoverIndex,
  onSelect,
  onClose,
}) => {
  const popupRef = useRef<HTMLDivElement | null>(null);
  const [coords, setCoords] = useState<{
    top: number;
    left: number;
    width: number;
    openUpward: boolean;
  } | null>(null);

  const updatePosition = useCallback(() => {
    const el = targetRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const popupWidth = Math.min(Math.max(rect.width, 250), 340, window.innerWidth - 20);
    const spaceAbove = rect.top - 12;
    const spaceBelow = window.innerHeight - rect.bottom - 12;

    let openUpward = false;
    if (placement === 'top') {
      openUpward = spaceAbove >= 160 || spaceAbove >= spaceBelow;
    } else if (placement === 'bottom') {
      openUpward = spaceBelow < 210 && spaceAbove > spaceBelow;
    } else {
      openUpward = spaceBelow < 220 && spaceAbove > spaceBelow;
    }

    const left = Math.max(
      10,
      Math.min(rect.left, window.innerWidth - popupWidth - 10)
    );
    const top = openUpward
      ? Math.max(10, rect.top - 6)
      : Math.min(window.innerHeight - 10, rect.bottom + 6);

    setCoords({ top, left, width: popupWidth, openUpward });
  }, [targetRef, placement]);

  useEffect(() => {
    if (!open) return;
    updatePosition();

    const onResize = () => updatePosition();
    const onOutside = (e: MouseEvent | TouchEvent) => {
      const t = e.target as Node | null;
      if (!t) return;
      if (targetRef.current?.contains(t) || popupRef.current?.contains(t)) {
        return;
      }
      onClose();
    };

    window.addEventListener('resize', onResize);
    window.addEventListener('scroll', onResize, true);
    document.addEventListener('mousedown', onOutside);
    document.addEventListener('touchstart', onOutside);
    return () => {
      window.removeEventListener('resize', onResize);
      window.removeEventListener('scroll', onResize, true);
      document.removeEventListener('mousedown', onOutside);
      document.removeEventListener('touchstart', onOutside);
    };
  }, [open, updatePosition, targetRef, onClose]);

  if (!open || !coords || typeof document === 'undefined') {
    return null;
  }

  return createPortal(
    <div
      ref={popupRef}
      onMouseDown={(e) => e.preventDefault()}
      style={{
        position: 'fixed',
        top: coords.top,
        left: coords.left,
        width: coords.width,
        transform: coords.openUpward ? 'translateY(-100%)' : 'none',
      }}
      className="z-[78] rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-2xl overflow-hidden animate-dropdown-enter"
    >
      <div className="px-3 py-1.5 border-b border-slate-100 dark:border-slate-800/80 flex items-center justify-between text-[11px] font-semibold text-slate-500 dark:text-slate-400">
        <span>Згадати учасника</span>
        {loading && <Loader2 className="w-3 h-3 animate-spin text-sky-500" />}
      </div>

      <div className="max-h-56 overflow-y-auto divide-y divide-slate-100 dark:divide-slate-800/60">
        {items.length === 0 && loading ? (
          <div className="py-4 text-center text-xs text-slate-400">
            Пошук...
          </div>
        ) : (
          items.map((p, idx) => {
            const active = idx === activeIndex;
            return (
              <button
                key={p.id}
                type="button"
                onMouseEnter={() => onHoverIndex(idx)}
                onClick={() => onSelect(p)}
                className={`w-full px-3 py-2 flex items-center gap-2.5 text-left transition-colors cursor-pointer ${
                  active
                    ? 'bg-sky-50 dark:bg-sky-950/50'
                    : 'hover:bg-slate-50 dark:hover:bg-slate-800/60'
                }`}
              >
                <Avatar profile={p} size="xs" />
                <div className="min-w-0 flex-1">
                  <p className="text-xs font-semibold text-slate-900 dark:text-slate-100 truncate">
                    <EmojiText text={p.display_name} />
                  </p>
                  <p className="text-[11px] text-sky-600 dark:text-sky-400 truncate">
                    @{p.username}
                  </p>
                </div>
              </button>
            );
          })
        )}
      </div>
    </div>,
    document.body
  );
};
