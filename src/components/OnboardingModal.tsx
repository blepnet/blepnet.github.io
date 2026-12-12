import {
  ArrowLeft,
  ArrowRight,
  Camera,
  Check,
  CheckCircle2,
  Loader2,
  LogOut,
  Plus,
  ShieldCheck,
  Trash2,
  XCircle,
} from 'lucide-react';
import React, { useEffect, useRef, useState } from 'react';
import { authService } from '../services/authService';
import { profileService } from '../services/profileService';
import type { Profile, ProfileLink } from '../types';
import {
  getBannerGradientClass,
  INTEREST_OPTIONS,
  resolveBannerId,
} from '../utils/bannerPresets';
import { COMMUNITY_RULES } from '../utils/communityRules';
import {
  DISPLAY_NAME_MAX_LENGTH,
  isValidUsername,
  normalizeUsername,
  sanitizeUsernameInput,
  USERNAME_MAX_LENGTH,
} from '../utils/textHelpers';
import { Avatar } from './Avatar';
import { BannerPicker } from './BannerPicker';
import { BirthdayPicker } from './BirthdayPicker';
import { ConfirmModal } from './ConfirmModal';
import { EmojiText } from './EmojiText';
import { SiteLogo } from './SiteLogo';

interface OnboardingModalProps {
  profile: Profile;
  onComplete: (updated: Profile) => void;
  onSignOut: () => void;
}

const TOTAL_STEPS = 5;

const STEP_TITLES = [
  'Нікнейм',
  'Зовнішній вигляд',
  'Про себе',
  'Інтереси',
  'Правила спільноти',
];

const STEP_WIDTH_CLASSES = ['w-1/5', 'w-2/5', 'w-3/5', 'w-4/5', 'w-full'];

export const OnboardingModal: React.FC<OnboardingModalProps> = ({
  profile,
  onComplete,
  onSignOut,
}) => {
  const [step, setStep] = useState(1);

  // Крок 1
  const [username, setUsername] = useState(
    profile.username.startsWith('blep_') ? '' : profile.username
  );
  const [usernameStatus, setUsernameStatus] = useState<
    'idle' | 'checking' | 'available' | 'taken' | 'invalid'
  >('idle');

  // Крок 2
  const [displayName, setDisplayName] = useState(
    profile.display_name.startsWith('blep_') ? '' : profile.display_name
  );
  const [avatarFile, setAvatarFile] = useState<File | null>(null);
  const [avatarPreview, setAvatarPreview] = useState<string | null>(
    profile.avatar_url
  );
  const [bannerColor, setBannerColor] = useState<number>(() =>
    resolveBannerId(profile.banner_color)
  );

  // Крок 3
  const [bio, setBio] = useState(profile.bio || '');
  const [links, setLinks] = useState<ProfileLink[]>(profile.links ?? []);
  const [birthday, setBirthday] = useState<string | null>(
    profile.birthday || null
  );

  // Крок 4
  const [interests, setInterests] = useState<string[]>(profile.interests ?? []);

  // Крок 5
  const [acceptedRules, setAcceptedRules] = useState(false);

  const [submitting, setSubmitting] = useState(false);
  const [confirmSignOut, setConfirmSignOut] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const blobUrlRef = useRef<string | null>(null);

  useEffect(() => {
    return () => {
      if (blobUrlRef.current) {
        URL.revokeObjectURL(blobUrlRef.current);
      }
    };
  }, []);

  // Перевірка доступності username у базі
  useEffect(() => {
    const clean = normalizeUsername(username);
    if (!clean) {
      setUsernameStatus('idle');
      return;
    }
    if (!isValidUsername(clean)) {
      setUsernameStatus('invalid');
      return;
    }

    setUsernameStatus('checking');
    const timer = window.setTimeout(async () => {
      const available = await profileService.isUsernameAvailable(
        clean,
        profile.id
      );
      setUsernameStatus(available ? 'available' : 'taken');
    }, 300);

    return () => window.clearTimeout(timer);
  }, [username, profile.id]);

  const canProceedStep1 = usernameStatus === 'available';
  const canProceedStep2 =
    displayName.trim().length > 0 &&
    displayName.trim().length <= DISPLAY_NAME_MAX_LENGTH;

  const handleNext = () => {
    setError(null);
    if (step === 1 && !canProceedStep1) {
      setError('Оберіть вільний коректний нікнейм латиницею.');
      return;
    }
    if (step === 2 && !canProceedStep2) {
      setError('Вкажіть відображуване ім’я.');
      return;
    }
    setStep((s) => Math.min(TOTAL_STEPS, s + 1));
  };

  const handleBack = () => {
    setError(null);
    setStep((s) => Math.max(1, s - 1));
  };

  const toggleInterest = (tag: string) => {
    setInterests((prev) =>
      prev.includes(tag) ? prev.filter((t) => t !== tag) : [...prev, tag]
    );
  };

  const handleFinish = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!acceptedRules) {
      setError('Підтвердіть згоду з правилами спільноти BlepNet.');
      return;
    }
    setSubmitting(true);
    setError(null);
    try {
      const updated = await authService.completeOnboarding(profile.id, {
        username,
        display_name: displayName,
        avatarFile,
        banner_color: bannerColor,
        bio,
        links,
        birthday,
        interests,
      });
      onComplete(updated);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Не вдалося зберегти профіль.'
      );
    } finally {
      setSubmitting(false);
    }
  };

  const previewBannerClass = getBannerGradientClass(bannerColor);

  return (
    <div className="min-h-screen bg-slate-50 dark:bg-slate-950 flex flex-col items-center justify-center p-4 sm:p-6">
      <div className="animate-modal-enter w-full max-w-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl shadow-sm overflow-hidden">
        {/* Верхня шапка з прогрес-баром */}
        <div className="px-6 pt-5 pb-4 border-b border-slate-200 dark:border-slate-800">
          <div className="flex items-center justify-between gap-3 mb-3">
            <div className="flex items-center gap-2.5">
              <SiteLogo size="sm" />
              <div>
                <p className="text-xs font-semibold text-sky-600 dark:text-sky-400 tabular-nums">
                  Крок {step} з {TOTAL_STEPS} · {STEP_TITLES[step - 1]}
                </p>
                <h1 className="text-base font-bold text-slate-900 dark:text-slate-100">
                  Налаштування профілю BlepNet
                </h1>
              </div>
            </div>

            <button
              type="button"
              onClick={() => setConfirmSignOut(true)}
              className="px-2.5 py-1.5 rounded-lg text-xs font-medium text-slate-500 hover:text-rose-600 hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center gap-1.5 cursor-pointer"
            >
              <LogOut className="w-3.5 h-3.5" />
              <span>Вийти</span>
            </button>
          </div>

          <div className="w-full h-1.5 bg-slate-100 dark:bg-slate-800 rounded-full overflow-hidden">
            <div
              className={`h-full bg-sky-500 transition-[width] duration-300 ${
                STEP_WIDTH_CLASSES[step - 1] ?? 'w-full'
              }`}
            />
          </div>
        </div>

        <form onSubmit={handleFinish} className="p-6">
          {/* КРОК 1: НІКНЕЙМ */}
          {step === 1 && (
            <div className="space-y-4">
              <div>
                <h2 className="text-lg font-bold text-slate-900 dark:text-slate-100">
                  Оберіть унікальний нікнейм
                </h2>
                <p className="text-sm text-slate-500 dark:text-slate-400 mt-1">
                  Від 3 до 20 символів: латинські літери (a-z, A-Z), цифри та
                  знаки «-», «_», «.». Регістр не впливає на унікальність.
                </p>
              </div>

              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <label className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                    Ваш @username
                  </label>
                  <span className="text-[11px] font-mono tabular-nums text-slate-400">
                    {username.length}/{USERNAME_MAX_LENGTH}
                  </span>
                </div>
                <div className="flex items-center rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 focus-within:border-sky-500 px-3.5">
                  <span className="text-slate-400 text-sm font-medium">@</span>
                  <input
                    type="text"
                    value={username}
                    onChange={(e) =>
                      setUsername(sanitizeUsernameInput(e.target.value))
                    }
                    placeholder="karpaty_fox"
                    maxLength={USERNAME_MAX_LENGTH}
                    autoFocus
                    className="w-full py-3 pl-1 bg-transparent text-sm text-slate-900 dark:text-slate-100 focus:outline-none"
                  />
                </div>

                <div className="mt-2 min-h-[20px] flex items-center gap-1.5 text-xs">
                  {usernameStatus === 'checking' && (
                    <>
                      <Loader2 className="w-3.5 h-3.5 animate-spin text-sky-500" />
                      <span className="text-slate-500">
                        Перевірка доступності...
                      </span>
                    </>
                  )}
                  {usernameStatus === 'available' && (
                    <>
                      <CheckCircle2 className="w-3.5 h-3.5 text-emerald-500" />
                      <span className="text-emerald-600 dark:text-emerald-400 font-medium">
                        Нікнейм @{normalizeUsername(username)} вільний
                      </span>
                    </>
                  )}
                  {usernameStatus === 'taken' && (
                    <>
                      <XCircle className="w-3.5 h-3.5 text-rose-500" />
                      <span className="text-rose-600 dark:text-rose-400 font-medium">
                        Цей нікнейм уже зайнятий
                      </span>
                    </>
                  )}
                  {usernameStatus === 'invalid' && (
                    <span className="text-amber-600 dark:text-amber-400">
                      Від 3 до 20 символів: a-z, A-Z, 0-9, -, _ або .
                    </span>
                  )}
                </div>
              </div>
            </div>
          )}

          {/* КРОК 2: ЗОВНІШНІЙ ВИГЛЯД */}
          {step === 2 && (
            <div className="space-y-5">
              <div>
                <h2 className="text-lg font-bold text-slate-900 dark:text-slate-100">
                  Зовнішній вигляд профілю
                </h2>
                <p className="text-sm text-slate-500 dark:text-slate-400 mt-1">
                  Вкажіть ім’я, завантажте аватар та оберіть стиль банеру.
                </p>
              </div>

              {/* Живе прев'ю міні-картки */}
              <div className="rounded-2xl border border-slate-200 dark:border-slate-800 overflow-hidden bg-white dark:bg-slate-950">
                <div className={`h-20 w-full ${previewBannerClass}`} />
                <div className="px-4 pb-4 -mt-8">
                  <div className="flex items-end justify-between gap-3">
                    <Avatar
                      profile={{
                        display_name: displayName || username || 'Blep',
                        username: username || 'user',
                        avatar_url: avatarPreview,
                      }}
                      size="lg"
                      className="ring-4 ring-white dark:ring-slate-950"
                    />
                    <label className="px-3 py-1.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800 text-xs font-semibold flex items-center gap-1.5 cursor-pointer">
                      <Camera className="w-3.5 h-3.5 text-sky-500" />
                      <span>Завантажити аватар</span>
                      <input
                        type="file"
                        accept="image/jpeg,image/png,image/webp,image/gif"
                        onChange={(e) => {
                          const file = e.target.files?.[0];
                          if (!file) return;
                          if (blobUrlRef.current) {
                            URL.revokeObjectURL(blobUrlRef.current);
                          }
                          const nextUrl = URL.createObjectURL(file);
                          blobUrlRef.current = nextUrl;
                          setAvatarFile(file);
                          setAvatarPreview(nextUrl);
                        }}
                        className="hidden"
                      />
                    </label>
                  </div>
                  <div className="mt-2.5">
                    <p className="font-bold text-slate-900 dark:text-slate-100 truncate">
                      <EmojiText text={displayName.trim() || 'Ваше ім’я'} />
                    </p>
                    <p className="text-xs text-slate-500">
                      @{normalizeUsername(username) || 'username'}
                    </p>
                  </div>
                </div>
              </div>

              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                    Відображуване ім’я
                  </label>
                  <span className="text-xs font-mono tabular-nums text-slate-400">
                    {displayName.length}/{DISPLAY_NAME_MAX_LENGTH}
                  </span>
                </div>
                <input
                  type="text"
                  required
                  maxLength={DISPLAY_NAME_MAX_LENGTH}
                  value={displayName}
                  onChange={(e) =>
                    setDisplayName(
                      e.target.value.slice(0, DISPLAY_NAME_MAX_LENGTH)
                    )
                  }
                  placeholder="Наприклад: Карпатський Лис"
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:border-sky-500"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-2">
                  Банер профілю
                </label>
                <BannerPicker value={bannerColor} onChange={setBannerColor} />
              </div>
            </div>
          )}

          {/* КРОК 3: ПРО СЕБЕ */}
          {step === 3 && (
            <div className="space-y-4">
              <div>
                <h2 className="text-lg font-bold text-slate-900 dark:text-slate-100">
                  Розкажіть про себе
                </h2>
                <p className="text-sm text-slate-500 dark:text-slate-400 mt-1">
                  Усі поля на цьому кроці можна заповнити зараз або пізніше в
                  налаштуваннях профілю.
                </p>
              </div>

              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                    Коротке біо
                  </label>
                  <span className="text-xs font-mono tabular-nums text-slate-400">
                    {bio.length}/200
                  </span>
                </div>
                <textarea
                  rows={3}
                  maxLength={200}
                  value={bio}
                  onChange={(e) => setBio(e.target.value)}
                  placeholder="Малюю скетчі, збираю фурсьюти, шукаю друзів на фуріміти..."
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:border-sky-500 resize-none"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                  День народження (рік не обов’язковий)
                </label>
                <BirthdayPicker value={birthday} onChange={setBirthday} />
              </div>

              <div>
                <div className="flex items-center justify-between mb-2">
                  <label className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                    Соцмережі (Telegram, TikTok тощо)
                  </label>
                  {links.length < 5 && (
                    <button
                      type="button"
                      onClick={() =>
                        setLinks((prev) => [
                          ...prev,
                          { label: 'Telegram', url: '' },
                        ])
                      }
                      className="text-xs font-semibold text-sky-600 dark:text-sky-400 flex items-center gap-1 cursor-pointer"
                    >
                      <Plus className="w-3.5 h-3.5" /> Додати
                    </button>
                  )}
                </div>

                {links.length === 0 ? (
                  <p className="text-xs text-slate-400">
                    Натисніть «Додати», щоб прикріпити посилання на ваш канал чи
                    портфоліо.
                  </p>
                ) : (
                  <div className="space-y-2">
                    {links.map((link, idx) => (
                      <div key={idx} className="flex items-center gap-2">
                        <input
                          type="text"
                          maxLength={30}
                          value={link.label}
                          onChange={(e) => {
                            const next = [...links];
                            next[idx] = { ...next[idx], label: e.target.value };
                            setLinks(next);
                          }}
                          placeholder="Telegram"
                          className="w-1/3 px-2.5 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-xs text-slate-900 dark:text-slate-100 focus:outline-none focus:border-sky-500"
                        />
                        <input
                          type="text"
                          value={link.url}
                          onChange={(e) => {
                            const next = [...links];
                            next[idx] = { ...next[idx], url: e.target.value };
                            setLinks(next);
                          }}
                          placeholder="https://t.me/username"
                          className="flex-1 px-2.5 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-xs text-slate-900 dark:text-slate-100 focus:outline-none focus:border-sky-500"
                        />
                        <button
                          type="button"
                          onClick={() =>
                            setLinks((prev) => prev.filter((_, i) => i !== idx))
                          }
                          aria-label="Видалити посилання"
                          className="min-h-[36px] min-w-[36px] rounded-lg text-slate-400 hover:text-rose-600 flex items-center justify-center cursor-pointer"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}

          {/* КРОК 4: ІНТЕРЕСИ */}
          {step === 4 && (
            <div className="space-y-4">
              <div>
                <h2 className="text-lg font-bold text-slate-900 dark:text-slate-100">
                  Оберіть ваші інтереси
                </h2>
                <p className="text-sm text-slate-500 dark:text-slate-400 mt-1">
                  Вибрані теми відображатимуться у профілі та допоможуть швидше
                  знаходити цікаві пости й однодумців.
                </p>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
                {INTEREST_OPTIONS.map((item) => {
                  const selected = interests.includes(item.tag);
                  return (
                    <button
                      key={item.tag}
                      type="button"
                      onClick={() => toggleInterest(item.tag)}
                      className={`p-3 rounded-xl border text-left transition-colors cursor-pointer ${
                        selected
                          ? 'border-sky-500 bg-sky-50 dark:bg-sky-950/40 text-sky-700 dark:text-sky-300'
                          : 'border-slate-200 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-800/60 text-slate-800 dark:text-slate-200'
                      }`}
                    >
                      <span className="flex items-center justify-between gap-1">
                        <span className="text-xs font-bold text-sky-600 dark:text-sky-400">
                          #{item.tag}
                        </span>
                        {selected && (
                          <Check className="w-3.5 h-3.5 text-sky-500 shrink-0" />
                        )}
                      </span>
                      <span className="block text-xs text-slate-500 dark:text-slate-400 mt-1">
                        {item.label}
                      </span>
                    </button>
                  );
                })}
              </div>

              <p className="text-xs text-slate-400 tabular-nums">
                Обрано тем: {interests.length}
              </p>
            </div>
          )}

          {/* КРОК 5: ПРАВИЛА СПІЛЬНОТИ */}
          {step === 5 && (
            <div className="space-y-4">
              <div className="flex items-center gap-2.5">
                <ShieldCheck className="w-6 h-6 text-sky-500 shrink-0" />
                <div>
                  <h2 className="text-lg font-bold text-slate-900 dark:text-slate-100">
                    Правила спільноти BlepNet
                  </h2>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    Прочитайте та підтвердьте перед входом у стрічку
                  </p>
                </div>
              </div>

              <div className="max-h-[320px] overflow-y-auto space-y-2.5 p-4 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-sm text-slate-700 dark:text-slate-300">
                {COMMUNITY_RULES.map((rule) => (
                  <p key={rule.id}>
                    <strong className="text-slate-900 dark:text-slate-100">
                      {rule.id}. {rule.title}.
                    </strong>{' '}
                    {rule.description}
                  </p>
                ))}
              </div>

              <label className="flex items-start gap-3 p-3.5 rounded-xl border border-slate-200 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-800/40 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={acceptedRules}
                  onChange={(e) => setAcceptedRules(e.target.checked)}
                  className="mt-0.5 rounded border-slate-300 text-sky-500 focus:ring-sky-500"
                />
                <span className="text-sm font-medium text-slate-800 dark:text-slate-200">
                  Я ознайомився(лася) та погоджуюсь дотримуватись правил
                  спільноти BlepNet
                </span>
              </label>
            </div>
          )}

          {error && (
            <p className="mt-4 text-xs font-medium text-rose-600 dark:text-rose-400 bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-900/60 rounded-xl px-3 py-2">
              {error}
            </p>
          )}

          {/* Кнопки навігації по кроках */}
          <div className="mt-6 pt-4 border-t border-slate-200 dark:border-slate-800 flex items-center justify-between gap-3">
            {step > 1 ? (
              <button
                type="button"
                onClick={handleBack}
                disabled={submitting}
                className="px-4 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 text-sm font-semibold flex items-center gap-1.5 cursor-pointer"
              >
                <ArrowLeft className="w-4 h-4" />
                <span>Назад</span>
              </button>
            ) : (
              <div />
            )}

            {step < TOTAL_STEPS ? (
              <button
                type="button"
                onClick={handleNext}
                disabled={
                  (step === 1 && !canProceedStep1) ||
                  (step === 2 && !canProceedStep2)
                }
                className="px-5 py-2.5 rounded-xl bg-sky-500 hover:bg-sky-600 text-white text-sm font-semibold flex items-center gap-1.5 transition-colors disabled:opacity-50 cursor-pointer"
              >
                <span>Далі</span>
                <ArrowRight className="w-4 h-4" />
              </button>
            ) : (
              <button
                type="submit"
                disabled={!acceptedRules || submitting}
                className="px-5 py-2.5 rounded-xl bg-sky-500 hover:bg-sky-600 text-white text-sm font-semibold transition-colors disabled:opacity-50 cursor-pointer"
              >
                {submitting ? 'Збереження...' : 'Завершити реєстрацію'}
              </button>
            )}
          </div>
        </form>
      </div>

      <ConfirmModal
        open={confirmSignOut}
        title="Вийти з акаунту?"
        description="Налаштування профілю ще не завершено. Ви завжди зможете продовжити після повторного входу."
        confirmLabel="Вийти"
        tone="danger"
        onCancel={() => setConfirmSignOut(false)}
        onConfirm={() => {
          setConfirmSignOut(false);
          onSignOut();
        }}
      />
    </div>
  );
};
