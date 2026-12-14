import {
  Cat,
  Clock,
  Coffee,
  Hand,
  Heart,
  Search,
  Smile,
  X,
} from 'lucide-react';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { EmojiText } from './EmojiText';

interface EmojiPickerButtonProps {
  targetRef: React.RefObject<HTMLTextAreaElement | HTMLInputElement | null>;
  value: string;
  onChange: (nextValue: string) => void;
  maxLength?: number;
  disabled?: boolean;
  placement?: 'auto' | 'top' | 'bottom';
  className?: string;
}

type EmojiCategoryId =
  | 'recent'
  | 'faces'
  | 'animals'
  | 'gestures'
  | 'hearts'
  | 'objects';

interface EmojiEntry {
  char: string;
  keywords: string;
}

interface EmojiCategory {
  id: EmojiCategoryId;
  label: string;
  entries: EmojiEntry[];
}

const RECENT_STORAGE_KEY = 'blepnet_recent_emojis_v1';
const MAX_RECENT = 24;
const DEFAULT_RECENT = [
  '🦊',
  '🐺',
  '🐾',
  '❤️',
  '😂',
  '🥰',
  '✨',
  '🔥',
  '👍',
  '😭',
  '🥺',
  '😍',
  '🤣',
  '😊',
  '🎉',
  '🫶',
];

const EMOJI_CATEGORIES: EmojiCategory[] = [
  {
    id: 'faces',
    label: 'Емоції',
    entries: [
      { char: '😀', keywords: 'усмішка радість smile happy' },
      { char: '😄', keywords: 'сміх весело laugh' },
      { char: '😁', keywords: 'усмішка зуби grin' },
      { char: '😅', keywords: 'піт ніяково sweat' },
      { char: '😂', keywords: 'сльози сміху lol' },
      { char: '🤣', keywords: 'ржу сміх rofl' },
      { char: '😊', keywords: 'мило сором усмішка blush' },
      { char: '😇', keywords: 'янгол святий angel' },
      { char: '🙂', keywords: 'легка усмішка slight' },
      { char: '😉', keywords: 'підморгнув wink' },
      { char: '😌', keywords: 'спокій полегшення relieved' },
      { char: '😍', keywords: 'закоханий сердечка love' },
      { char: '🥰', keywords: 'любов милота hearts' },
      { char: '😘', keywords: 'поцілунок kiss' },
      { char: '😋', keywords: 'смачно язик blep yummy' },
      { char: '😛', keywords: 'язик блеп blep tongue' },
      { char: '😜', keywords: 'прикол язик wink tongue' },
      { char: '🤪', keywords: 'шалений crazy' },
      { char: '🤗', keywords: 'обійми hugs' },
      { char: '🤭', keywords: 'хіхі ой oops' },
      { char: '🤔', keywords: 'думаю think' },
      { char: '🤫', keywords: 'тихо секрет shh' },
      { char: '😐', keywords: 'покерфейс neutral' },
      { char: '😏', keywords: 'ухмилка smirk' },
      { char: '😒', keywords: 'невдоволений unamused' },
      { char: '🙄', keywords: 'закотив очі eyeroll' },
      { char: '😴', keywords: 'сон спати sleep' },
      { char: '😔', keywords: 'сумно pensive' },
      { char: '🥺', keywords: 'благаю милота please' },
      { char: '😢', keywords: 'сльоза сум cry' },
      { char: '😭', keywords: 'ридаю плач sob' },
      { char: '😤', keywords: 'злий пар angry' },
      { char: '😠', keywords: 'злість angry' },
      { char: '🤯', keywords: 'шок вибух мозку mindblown' },
      { char: '😳', keywords: 'почервонів шок flushed' },
      { char: '😱', keywords: 'жах страх scream' },
      { char: '😎', keywords: 'крутий окуляри cool' },
      { char: '🤓', keywords: 'розумник окуляри nerd' },
      { char: '🥳', keywords: 'свято вечірка party' },
      { char: '🥹', keywords: 'розчулений сльози щастя' },
    ],
  },
  {
    id: 'animals',
    label: 'Лапки і звірі',
    entries: [
      { char: '🦊', keywords: 'лис лисиця fox furry' },
      { char: '🐺', keywords: 'вовк wolf furry' },
      { char: '🐱', keywords: 'кіт киця cat' },
      { char: '🐶', keywords: 'пес собака dog' },
      { char: '🐾', keywords: 'лапки сліди paw furry' },
      { char: '🦁', keywords: 'лев lion' },
      { char: '🐯', keywords: 'тигр tiger' },
      { char: '🦝', keywords: 'єнот raccoon' },
      { char: '🐻', keywords: 'ведмідь bear' },
      { char: '🐻‍❄️', keywords: 'білий ведмідь polar bear' },
      { char: '🐼', keywords: 'панда panda' },
      { char: '🐨', keywords: 'коала koala' },
      { char: '🐰', keywords: 'кролик заєць bunny rabbit' },
      { char: '🐹', keywords: 'хом’як hamster' },
      { char: '🐭', keywords: 'мишка mouse' },
      { char: '🦡', keywords: 'борсук badger' },
      { char: '🦌', keywords: 'олень deer' },
      { char: '🐴', keywords: 'кінь horse' },
      { char: '🦄', keywords: 'єдиноріг unicorn' },
      { char: '🐉', keywords: 'дракон dragon' },
      { char: '🐲', keywords: 'голова дракона dragon' },
      { char: '🦎', keywords: 'ящірка lizard' },
      { char: '🐍', keywords: 'змія snake' },
      { char: '🐸', keywords: 'жаба frog' },
      { char: '🦉', keywords: 'сова owl' },
      { char: '🦅', keywords: 'орел eagle' },
      { char: '🐦', keywords: 'птах bird' },
      { char: '🐧', keywords: 'пінгвін penguin' },
      { char: '🦆', keywords: 'качка duck' },
      { char: '🦈', keywords: 'акула shark' },
      { char: '🦋', keywords: 'метелик butterfly' },
      { char: '🐝', keywords: 'бджола bee' },
      { char: '🌸', keywords: 'сакура квітка flower' },
      { char: '🌿', keywords: 'листя трава leaf' },
      { char: '🌲', keywords: 'ялинка ліс pine' },
      { char: '🌙', keywords: 'місяць ніч moon' },
    ],
  },
  {
    id: 'gestures',
    label: 'Жести',
    entries: [
      { char: '👍', keywords: 'лайк добре ок thumbs up' },
      { char: '👎', keywords: 'дизлайк погано down' },
      { char: '👏', keywords: 'оплески браво clap' },
      { char: '🙌', keywords: 'ура руки вгору' },
      { char: '🫶', keywords: 'серце руками love hands' },
      { char: '🤝', keywords: 'рукостискання угода handshake' },
      { char: '🙏', keywords: 'будь ласка дякую pray' },
      { char: '👋', keywords: 'привіт папа wave' },
      { char: '✌️', keywords: 'мир перемога peace' },
      { char: '🤞', keywords: 'удачі схрещені пальці' },
      { char: '🤟', keywords: 'любов рок love you' },
      { char: '🤘', keywords: 'рок метал rock' },
      { char: '👌', keywords: 'ок чудово ok' },
      { char: '🤌', keywords: 'італійський жест шедевр' },
      { char: '💪', keywords: 'сила м’язи strong' },
      { char: '👀', keywords: 'очі дивлюсь eyes' },
      { char: '🫂', keywords: 'обійми люди hug' },
      { char: '💅', keywords: 'нігті стиль nails' },
      { char: '🫡', keywords: 'честь салют salute' },
      { char: '🤷', keywords: 'не знаю знизати плечима' },
      { char: '🤦', keywords: 'фейспалм facepalm' },
      { char: '✍️', keywords: 'писати малювати write' },
      { char: '👆', keywords: 'вгору up' },
      { char: '👇', keywords: 'вниз down' },
    ],
  },
  {
    id: 'hearts',
    label: 'Серця й іскри',
    entries: [
      { char: '❤️', keywords: 'червоне серце любов heart' },
      { char: '🧡', keywords: 'помаранчеве серце orange' },
      { char: '💛', keywords: 'жовте серце yellow' },
      { char: '💚', keywords: 'зелене серце green' },
      { char: '🩵', keywords: 'блакитне серце light blue' },
      { char: '💙', keywords: 'синє серце blue' },
      { char: '💜', keywords: 'фіолетове серце purple' },
      { char: '🩷', keywords: 'рожеве серце pink' },
      { char: '🖤', keywords: 'чорне серце black' },
      { char: '🤍', keywords: 'біле серце white' },
      { char: '💖', keywords: 'сяюче серце sparkle heart' },
      { char: '💘', keywords: 'стріла купідон heart' },
      { char: '💝', keywords: 'подарунок серце' },
      { char: '❤️‍🔥', keywords: 'палаюче серце fire heart' },
      { char: '💔', keywords: 'розбите серце broken' },
      { char: '✨', keywords: 'іскри блиск магія sparkles' },
      { char: '🔥', keywords: 'вогонь топ круто fire' },
      { char: '⭐', keywords: 'зірка star' },
      { char: '🌟', keywords: 'яскрава зірка glow' },
      { char: '💫', keywords: 'комета зірочка dizzy' },
      { char: '⚡', keywords: 'блискавка енергія zap' },
      { char: '💥', keywords: 'вибух бум boom' },
      { char: '💯', keywords: 'сто балів 100' },
      { char: '🌈', keywords: 'веселка rainbow' },
    ],
  },
  {
    id: 'objects',
    label: 'Їжа, арт і події',
    entries: [
      { char: '☕', keywords: 'кава чай coffee' },
      { char: '🍵', keywords: 'чай матча tea' },
      { char: '🧋', keywords: 'бабл ті boba' },
      { char: '🍕', keywords: 'піца pizza' },
      { char: '🍔', keywords: 'бургер burger' },
      { char: '🍟', keywords: 'картопля фрі fries' },
      { char: '🍣', keywords: 'суші роли sushi' },
      { char: '🍰', keywords: 'торт тістечко cake' },
      { char: '🍪', keywords: 'печиво cookie' },
      { char: '🍓', keywords: 'полуниця strawberry' },
      { char: '🍉', keywords: 'кавун watermelon' },
      { char: '🎨', keywords: 'арт палітра малювання art' },
      { char: '🖌️', keywords: 'пензель арт brush' },
      { char: '✏️', keywords: 'олівець скетч pencil' },
      { char: '📷', keywords: 'фото камера photo' },
      { char: '🎵', keywords: 'музика нота music' },
      { char: '🎧', keywords: 'навушники музика headphones' },
      { char: '🎮', keywords: 'ігри геймпад game' },
      { char: '🎲', keywords: 'кубик гра dice' },
      { char: '🎉', keywords: 'свято конфетті party' },
      { char: '🎁', keywords: 'подарунок gift' },
      { char: '🏆', keywords: 'кубок перемога trophy' },
      { char: '📌', keywords: 'закріпити пін pin' },
      { char: '💡', keywords: 'ідея лампочка idea' },
    ],
  },
];

const ALL_EMOJI_ENTRIES: EmojiEntry[] = EMOJI_CATEGORIES.flatMap(
  (c) => c.entries
);

function loadRecentEmojis(): string[] {
  if (typeof window === 'undefined') return DEFAULT_RECENT;
  try {
    const raw = localStorage.getItem(RECENT_STORAGE_KEY);
    if (!raw) return DEFAULT_RECENT;
    const parsed = JSON.parse(raw);
    if (Array.isArray(parsed) && parsed.length > 0) {
      return parsed
        .filter((x): x is string => typeof x === 'string' && x.trim().length > 0)
        .slice(0, MAX_RECENT);
    }
  } catch {
    // ignore storage errors
  }
  return DEFAULT_RECENT;
}

function saveRecentEmoji(emoji: string): string[] {
  const current = loadRecentEmojis();
  const next = [emoji, ...current.filter((e) => e !== emoji)].slice(
    0,
    MAX_RECENT
  );
  if (typeof window !== 'undefined') {
    try {
      localStorage.setItem(RECENT_STORAGE_KEY, JSON.stringify(next));
    } catch {
      // ignore storage errors
    }
  }
  return next;
}

export const EmojiPickerButton: React.FC<EmojiPickerButtonProps> = ({
  targetRef,
  value,
  onChange,
  maxLength,
  disabled = false,
  placement = 'auto',
  className = '',
}) => {
  const [open, setOpen] = useState(false);
  const [activeTab, setActiveTab] = useState<EmojiCategoryId>('faces');
  const [search, setSearch] = useState('');
  const [recentEmojis, setRecentEmojis] = useState<string[]>(() =>
    loadRecentEmojis()
  );
  const [coords, setCoords] = useState<{
    top: number;
    left: number;
    openUpward: boolean;
  } | null>(null);

  const buttonRef = useRef<HTMLButtonElement | null>(null);
  const popoverRef = useRef<HTMLDivElement | null>(null);
  const selectionRef = useRef<{ start: number; end: number }>({
    start: value.length,
    end: value.length,
  });

  const syncSelectionFromTarget = () => {
    const el = targetRef.current;
    if (!el) {
      selectionRef.current = { start: value.length, end: value.length };
      return;
    }
    const start =
      typeof el.selectionStart === 'number' ? el.selectionStart : value.length;
    const end =
      typeof el.selectionEnd === 'number' ? el.selectionEnd : start;
    selectionRef.current = { start, end };
  };

  const updatePopoverPosition = () => {
    const btn = buttonRef.current;
    if (!btn) return;
    const rect = btn.getBoundingClientRect();
    const pickerWidth = Math.min(320, window.innerWidth - 20);
    const pickerHeight = 328;

    const spaceAbove = rect.top - 12;
    const spaceBelow = window.innerHeight - rect.bottom - 12;

    let openUpward = false;
    if (placement === 'top') {
      openUpward = spaceAbove >= 220 || spaceAbove >= spaceBelow;
    } else if (placement === 'bottom') {
      openUpward = spaceBelow < pickerHeight && spaceAbove > spaceBelow;
    } else {
      openUpward = spaceBelow < pickerHeight && spaceAbove > spaceBelow;
    }

    const idealLeft = rect.right - pickerWidth;
    const left = Math.max(
      10,
      Math.min(idealLeft, window.innerWidth - pickerWidth - 10)
    );
    const top = openUpward
      ? Math.max(10, rect.top - 8)
      : Math.min(window.innerHeight - 10, rect.bottom + 8);

    setCoords((prev) =>
      prev &&
      prev.top === top &&
      prev.left === left &&
      prev.openUpward === openUpward
        ? prev
        : { top, left, openUpward }
    );
  };

  useEffect(() => {
    if (!open) return;
    updatePopoverPosition();

    const handleResize = () => updatePopoverPosition();
    const handleOutside = (e: MouseEvent | TouchEvent) => {
      const target = e.target as Node | null;
      if (!target) return;
      if (
        buttonRef.current?.contains(target) ||
        popoverRef.current?.contains(target)
      ) {
        return;
      }
      setOpen(false);
    };
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };

    window.addEventListener('resize', handleResize);
    window.addEventListener('scroll', handleResize, true);
    document.addEventListener('mousedown', handleOutside);
    document.addEventListener('touchstart', handleOutside);
    document.addEventListener('keydown', handleKey);

    return () => {
      window.removeEventListener('resize', handleResize);
      window.removeEventListener('scroll', handleResize, true);
      document.removeEventListener('mousedown', handleOutside);
      document.removeEventListener('touchstart', handleOutside);
      document.removeEventListener('keydown', handleKey);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, placement]);

  const handleToggle = () => {
    if (disabled) return;
    if (!open) {
      syncSelectionFromTarget();
      setRecentEmojis(loadRecentEmojis());
      setSearch('');
      setOpen(true);
    } else {
      setOpen(false);
    }
  };

  const handleSelectEmoji = (emoji: string) => {
    const el = targetRef.current;
    const hasLiveSelection =
      el && document.activeElement === el && typeof el.selectionStart === 'number';

    const start = hasLiveSelection
      ? (el.selectionStart as number)
      : Math.min(selectionRef.current.start, value.length);
    const end = hasLiveSelection
      ? (el.selectionEnd as number)
      : Math.min(selectionRef.current.end, value.length);

    const nextValue = value.slice(0, start) + emoji + value.slice(end);
    if (typeof maxLength === 'number' && nextValue.length > maxLength) {
      return;
    }

    onChange(nextValue);
    const nextCursor = start + emoji.length;
    selectionRef.current = { start: nextCursor, end: nextCursor };
    setRecentEmojis(saveRecentEmoji(emoji));

    if (el) {
      window.requestAnimationFrame(() => {
        el.focus();
        try {
          el.setSelectionRange(nextCursor, nextCursor);
        } catch {
          // ignore selection errors on unsupported elements
        }
      });
    }
  };

  const visibleEmojis = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (q) {
      return ALL_EMOJI_ENTRIES.filter((entry) =>
        entry.keywords.toLowerCase().includes(q)
      ).map((entry) => entry.char);
    }
    if (activeTab === 'recent') {
      return recentEmojis;
    }
    return (
      EMOJI_CATEGORIES.find((cat) => cat.id === activeTab)?.entries.map(
        (e) => e.char
      ) ?? []
    );
  }, [search, activeTab, recentEmojis]);

  const tabItems: {
    id: EmojiCategoryId;
    label: string;
    icon: React.ReactNode;
  }[] = [
    { id: 'recent', label: 'Нещодавні', icon: <Clock className="w-4 h-4" /> },
    { id: 'faces', label: 'Емоції', icon: <Smile className="w-4 h-4" /> },
    { id: 'animals', label: 'Лапки і звірі', icon: <Cat className="w-4 h-4" /> },
    { id: 'gestures', label: 'Жести', icon: <Hand className="w-4 h-4" /> },
    { id: 'hearts', label: 'Серця й іскри', icon: <Heart className="w-4 h-4" /> },
    { id: 'objects', label: 'Їжа та речі', icon: <Coffee className="w-4 h-4" /> },
  ];

  const activeCategoryLabel = search.trim()
    ? 'Результати пошуку'
    : tabItems.find((t) => t.id === activeTab)?.label ?? 'Емоджі';

  return (
    <>
      <button
        ref={buttonRef}
        type="button"
        disabled={disabled}
        onMouseDown={() => syncSelectionFromTarget()}
        onClick={handleToggle}
        aria-label="Додати емоджі"
        aria-expanded={open}
        title="Додати емоджі"
        className={`min-h-[40px] min-w-[40px] rounded-lg flex items-center justify-center transition-colors disabled:opacity-40 cursor-pointer ${
          open
            ? 'text-sky-600 dark:text-sky-400 bg-sky-50 dark:bg-sky-950/50'
            : 'text-slate-500 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800/70 hover:text-sky-600 dark:hover:text-sky-400'
        } ${className}`}
      >
        <Smile className="w-[18px] h-[18px] shrink-0" />
      </button>

      {open &&
        coords &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            ref={popoverRef}
            onClick={(e) => e.stopPropagation()}
            style={{
              position: 'fixed',
              top: coords.top,
              left: coords.left,
              width: 'min(320px, calc(100vw - 20px))',
              transform: coords.openUpward ? 'translateY(-100%)' : 'none',
            }}
            className="z-[70] rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-2xl overflow-hidden animate-dropdown-enter"
          >
            {/* Пошук */}
            <div className="p-2 border-b border-slate-200 dark:border-slate-800">
              <div className="flex items-center gap-2 px-2.5 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 focus-within:border-sky-500">
                <Search className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                <input
                  type="text"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Пошук емоджі (напр. лис, серце)..."
                  className="w-full bg-transparent text-xs text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none"
                />
                {search && (
                  <button
                    type="button"
                    onClick={() => setSearch('')}
                    aria-label="Очистити пошук"
                    className="text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 cursor-pointer"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
            </div>

            {/* Вкладки категорій (як у Telegram) */}
            {!search.trim() && (
              <div className="grid grid-cols-6 border-b border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/60">
                {tabItems.map((tab) => {
                  const active = activeTab === tab.id;
                  return (
                    <button
                      key={tab.id}
                      type="button"
                      onMouseDown={(e) => e.preventDefault()}
                      onClick={() => setActiveTab(tab.id)}
                      aria-label={tab.label}
                      title={tab.label}
                      className={`h-9 flex items-center justify-center relative transition-colors cursor-pointer ${
                        active
                          ? 'text-sky-600 dark:text-sky-400 bg-white dark:bg-slate-900'
                          : 'text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200'
                      }`}
                    >
                      {tab.icon}
                      {active && (
                        <span className="absolute bottom-0 left-2 right-2 h-0.5 bg-sky-500 rounded-full" />
                      )}
                    </button>
                  );
                })}
              </div>
            )}

            {/* Назва розділу */}
            <div className="px-3 pt-2 pb-1 text-[11px] font-semibold text-slate-500 dark:text-slate-400">
              {activeCategoryLabel}
            </div>

            {/* Сітка емоджі */}
            <div className="h-[208px] overflow-y-auto px-2 pb-2">
              {visibleEmojis.length === 0 ? (
                <div className="h-full flex items-center justify-center text-xs text-slate-400">
                  Нічого не знайдено
                </div>
              ) : (
                <div className="grid grid-cols-8 gap-0.5">
                  {visibleEmojis.map((emoji, idx) => (
                    <button
                      key={`${emoji}-${idx}`}
                      type="button"
                      onMouseDown={(e) => e.preventDefault()}
                      onClick={() => handleSelectEmoji(emoji)}
                      aria-label={`Вставити ${emoji}`}
                      className="h-9 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 active:scale-90 flex items-center justify-center text-[20px] leading-none transition-transform cursor-pointer"
                    >
                      <EmojiText text={emoji} />
                    </button>
                  ))}
                </div>
              )}
            </div>
          </div>,
          document.body
        )}
    </>
  );
};
