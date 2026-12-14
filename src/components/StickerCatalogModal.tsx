import {
  ArrowLeft,
  Check,
  Copy,
  EyeOff,
  FileArchive,
  Globe,
  ImagePlus,
  Link2,
  Loader2,
  Lock,
  Pencil,
  Plus,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  isValidStickerSlug,
  normalizeStickerSlug,
  slugifyStickerPackName,
  stickerService,
} from '../services/stickerService';
import type { Profile, StickerItem, StickerPack } from '../types';
import { buildStickerPackShareUrl } from '../utils/router';
import {
  extractStickersFromFiles,
  revokeParsedStickerPreviews,
  type ParsedStickerFile,
} from '../utils/stickerUpload';
import { ConfirmModal } from './ConfirmModal';

interface StickerCatalogModalProps {
  open: boolean;
  currentUser: Profile | null;
  onClose: () => void;
  onRequireAuth: () => void;
  onCollectionChanged?: () => void;
}

type ModalMode =
  | { type: 'browse' }
  | { type: 'create' }
  | { type: 'edit'; pack: StickerPack }
  | { type: 'publish'; pack: StickerPack };

type BrowseTab = 'published' | 'private';

export const StickerCatalogModal: React.FC<StickerCatalogModalProps> = ({
  open,
  currentUser,
  onClose,
  onRequireAuth,
  onCollectionChanged,
}) => {
  const [mode, setMode] = useState<ModalMode>({ type: 'browse' });
  const [browseTab, setBrowseTab] = useState<BrowseTab>('published');
  const [catalogPacks, setCatalogPacks] = useState<StickerPack[]>([]);
  const [loading, setLoading] = useState(false);
  const [schemaMissing, setSchemaMissing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [statusNote, setStatusNote] = useState<string | null>(null);
  const [copiedPackId, setCopiedPackId] = useState<string | null>(null);
  const [togglingPackId, setTogglingPackId] = useState<string | null>(null);
  const [confirmDeletePack, setConfirmDeletePack] =
    useState<StickerPack | null>(null);
  const [deletingPack, setDeletingPack] = useState(false);

  // Стан форми створення / редагування / публікації пака (тільки для власника)
  const [packName, setPackName] = useState('');
  const [packSlug, setPackSlug] = useState('');
  const [slugTouched, setSlugTouched] = useState(false);
  const [isBuiltin, setIsBuiltin] = useState(false);
  const [coverFile, setCoverFile] = useState<File | null>(null);
  const [coverPreviewUrl, setCoverPreviewUrl] = useState<string | null>(null);
  const [removeExistingCover, setRemoveExistingCover] = useState(false);
  const [pendingStickers, setPendingStickers] = useState<ParsedStickerFile[]>(
    []
  );
  const [extractingFiles, setExtractingFiles] = useState(false);
  const [batchNote, setBatchNote] = useState<string | null>(null);
  const [savingPack, setSavingPack] = useState(false);
  const [deletingStickerId, setDeletingStickerId] = useState<string | null>(
    null
  );

  const pendingStickersRef = useRef<ParsedStickerFile[]>([]);
  pendingStickersRef.current = pendingStickers;

  const isOwner = currentUser?.role === 'owner';

  const publishedPacks = useMemo(
    () => catalogPacks.filter((p) => p.is_published),
    [catalogPacks]
  );
  const privatePacks = useMemo(
    () => catalogPacks.filter((p) => !p.is_published),
    [catalogPacks]
  );

  const shareOriginPreview = useMemo(() => {
    const sample = buildStickerPackShareUrl('slug');
    return sample.replace(/slug$/, '');
  }, []);

  const resetFormState = useCallback(() => {
    setPackName('');
    setPackSlug('');
    setSlugTouched(false);
    setIsBuiltin(false);
    setCoverFile(null);
    setCoverPreviewUrl((prev) => {
      if (prev && prev.startsWith('blob:')) {
        URL.revokeObjectURL(prev);
      }
      return null;
    });
    setRemoveExistingCover(false);
    setPendingStickers((prev) => {
      revokeParsedStickerPreviews(prev);
      return [];
    });
    setBatchNote(null);
    setError(null);
  }, []);

  const loadCatalog = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await stickerService.listCatalogPacks(
        currentUser?.id ?? null
      );
      setCatalogPacks(res.packs);
      setSchemaMissing(res.schemaMissing);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Не вдалося завантажити каталог стікерів.'
      );
    } finally {
      setLoading(false);
    }
  }, [currentUser?.id]);

  useEffect(() => {
    if (!open) return;
    setMode({ type: 'browse' });
    setBrowseTab('published');
    setStatusNote(null);
    resetFormState();
    loadCatalog();
  }, [open, loadCatalog, resetFormState]);

  useEffect(() => {
    return () => {
      revokeParsedStickerPreviews(pendingStickersRef.current);
    };
  }, []);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !savingPack && !deletingPack) {
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, savingPack, deletingPack, onClose]);

  if (!open) return null;

  const handleCopyPackLink = async (packId: string, slug: string) => {
    const url = buildStickerPackShareUrl(slug);
    try {
      await navigator.clipboard.writeText(url);
      setCopiedPackId(packId);
      setTimeout(() => {
        setCopiedPackId((prev) => (prev === packId ? null : prev));
      }, 2200);
    } catch {
      setError(`Скопіюйте посилання вручну: ${url}`);
    }
  };

  const handleToggleCollection = async (pack: StickerPack) => {
    if (!currentUser) {
      onRequireAuth();
      return;
    }
    if (togglingPackId || pack.is_builtin || !pack.is_published) return;
    setTogglingPackId(pack.id);
    setError(null);
    try {
      if (pack.is_added) {
        await stickerService.removePackFromCollection(currentUser.id, pack.id);
      } else {
        await stickerService.addPackToCollection(currentUser.id, pack.id);
      }
      setCatalogPacks((prev) =>
        prev.map((p) =>
          p.id === pack.id ? { ...p, is_added: !pack.is_added } : p
        )
      );
      onCollectionChanged?.();
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Не вдалося змінити колекцію.'
      );
    } finally {
      setTogglingPackId(null);
    }
  };

  const handleCoverSelected = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setError(null);
    setRemoveExistingCover(false);
    setCoverFile(file);
    setCoverPreviewUrl((prev) => {
      if (prev && prev.startsWith('blob:')) URL.revokeObjectURL(prev);
      return URL.createObjectURL(file);
    });
  };

  const handleStickersFilesSelected = async (
    e: React.ChangeEvent<HTMLInputElement>
  ) => {
    const files = Array.from(e.target.files ?? []);
    e.target.value = '';
    if (files.length === 0) return;

    setExtractingFiles(true);
    setError(null);
    setBatchNote(null);
    try {
      const result = await extractStickersFromFiles(files);
      if (result.items.length === 0) {
        setError('Не знайдено жодного коректного стікера (.png, .webp, .gif).');
        return;
      }
      setPendingStickers((prev) => [...prev, ...result.items]);
      if (result.skippedCount > 0) {
        setBatchNote(
          `Додано ${result.items.length} файлів, пропущено ${result.skippedCount} (непідтримуваний формат або перевищений ліміт 5 МБ).`
        );
      }
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Не вдалося обробити вибрані файли.'
      );
    } finally {
      setExtractingFiles(false);
    }
  };

  const handleRemovePendingSticker = (id: string) => {
    setPendingStickers((prev) => {
      const target = prev.find((p) => p.id === id);
      if (target) revokeParsedStickerPreviews([target]);
      return prev.filter((p) => p.id !== id);
    });
  };

  const openCreateMode = () => {
    resetFormState();
    setStatusNote(null);
    setMode({ type: 'create' });
  };

  const openEditMode = (pack: StickerPack) => {
    resetFormState();
    setStatusNote(null);
    setPackName(pack.name);
    setPackSlug(pack.slug ?? '');
    setSlugTouched(Boolean(pack.slug));
    setIsBuiltin(pack.is_builtin);
    setCoverPreviewUrl(pack.cover_url);
    setMode({ type: 'edit', pack });
  };

  const openPublishMode = (pack: StickerPack) => {
    resetFormState();
    setStatusNote(null);
    setPackName(pack.name);
    const suggested = pack.slug || slugifyStickerPackName(pack.name);
    setPackSlug(suggested);
    setSlugTouched(Boolean(pack.slug));
    setIsBuiltin(pack.is_builtin);
    setMode({ type: 'publish', pack });
  };

  const handleUnpublishPack = async (pack: StickerPack) => {
    if (!isOwner || savingPack) return;
    setSavingPack(true);
    setError(null);
    setStatusNote(null);
    try {
      await stickerService.updatePack({
        pack,
        name: pack.name,
        isPublished: false,
      });
      await loadCatalog();
      setBrowseTab('private');
      setStatusNote(`Пак «${pack.name}» перенесено до приватних чернеток.`);
      onCollectionChanged?.();
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Не вдалося приховати пак.'
      );
    } finally {
      setSavingPack(false);
    }
  };

  const handleSavePack = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!currentUser || !isOwner || savingPack) return;

    setSavingPack(true);
    setError(null);
    setStatusNote(null);
    try {
      if (mode.type === 'create') {
        const created = await stickerService.createPack({
          userId: currentUser.id,
          name: packName,
          slug: packSlug || null,
          isBuiltin,
          isPublished: false,
          coverFile,
          stickerFiles: pendingStickers,
        });
        resetFormState();
        setMode({ type: 'browse' });
        setBrowseTab('private');
        setStatusNote(
          `Чернетку «${created.name}» збережено у приватній області. Доопрацюйте її або натисніть «Опублікувати».`
        );
        await loadCatalog();
        onCollectionChanged?.();
      } else if (mode.type === 'edit') {
        await stickerService.updatePack({
          pack: mode.pack,
          name: packName,
          slug: packSlug || null,
          isBuiltin,
          isPublished: mode.pack.is_published,
          coverFile,
          removeCover: removeExistingCover,
        });
        if (pendingStickers.length > 0) {
          const maxSort = mode.pack.stickers.reduce(
            (acc, s) => Math.max(acc, s.sort_order),
            -1
          );
          await stickerService.addStickersToPack({
            packId: mode.pack.id,
            startSortOrder: maxSort + 1,
            stickerFiles: pendingStickers,
          });
        }
        const wasPublished = mode.pack.is_published;
        resetFormState();
        setMode({ type: 'browse' });
        setBrowseTab(wasPublished ? 'published' : 'private');
        setStatusNote('Зміни у стікерпаку збережено.');
        await loadCatalog();
        onCollectionChanged?.();
      } else if (mode.type === 'publish') {
        if (mode.pack.stickers.length === 0) {
          throw new Error('Додайте хоча б один стікер перед публікацією пака.');
        }
        const normalized = normalizeStickerSlug(packSlug);
        if (!normalized || !isValidStickerSlug(normalized)) {
          throw new Error(
            'Вкажіть коректне посилання (від 2 до 60 латинських літер, цифр, «_» або «-»).'
          );
        }
        await stickerService.updatePack({
          pack: mode.pack,
          name: packName,
          slug: normalized,
          isBuiltin,
          isPublished: true,
        });
        const shareUrl = buildStickerPackShareUrl(normalized);
        resetFormState();
        setMode({ type: 'browse' });
        setBrowseTab('published');
        setStatusNote(`Пак опубліковано! Посилання: ${shareUrl}`);
        await loadCatalog();
        onCollectionChanged?.();
      }
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Не вдалося зберегти стікерпак.'
      );
    } finally {
      setSavingPack(false);
    }
  };

  const handleDeleteExistingSticker = async (
    pack: StickerPack,
    sticker: StickerItem
  ) => {
    if (!isOwner || deletingStickerId) return;
    setDeletingStickerId(sticker.id);
    setError(null);
    try {
      await stickerService.deleteSticker(sticker);
      const updatedStickers = pack.stickers.filter((s) => s.id !== sticker.id);
      const updatedPack: StickerPack = {
        ...pack,
        stickers: updatedStickers,
      };
      setCatalogPacks((prev) =>
        prev.map((p) => (p.id === pack.id ? updatedPack : p))
      );
      if (mode.type === 'edit' && mode.pack.id === pack.id) {
        setMode({ type: 'edit', pack: updatedPack });
      }
      onCollectionChanged?.();
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Не вдалося видалити стікер.'
      );
    } finally {
      setDeletingStickerId(null);
    }
  };

  const handleConfirmDeletePack = async () => {
    if (!confirmDeletePack || !isOwner || deletingPack) return;
    setDeletingPack(true);
    setError(null);
    try {
      await stickerService.deletePack(confirmDeletePack);
      setCatalogPacks((prev) =>
        prev.filter((p) => p.id !== confirmDeletePack.id)
      );
      setConfirmDeletePack(null);
      if (
        (mode.type === 'edit' || mode.type === 'publish') &&
        mode.pack.id === confirmDeletePack.id
      ) {
        resetFormState();
        setMode({ type: 'browse' });
      }
      onCollectionChanged?.();
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Не вдалося видалити стікерпак.'
      );
      setConfirmDeletePack(null);
    } finally {
      setDeletingPack(false);
    }
  };

  const visiblePacks =
    isOwner && browseTab === 'private' ? privatePacks : publishedPacks;

  return (
    <>
      <div
        className="animate-modal-backdrop fixed inset-0 z-[75] bg-slate-950/65 backdrop-blur-sm flex items-center justify-center p-3 sm:p-4"
        onClick={() => {
          if (!savingPack && !deletingPack) onClose();
        }}
      >
        <div
          onClick={(e) => e.stopPropagation()}
          className="animate-modal-enter w-full max-w-2xl max-h-[88vh] flex flex-col bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl shadow-2xl overflow-hidden"
        >
          {/* Шапка */}
          <div className="px-4 sm:px-5 py-3.5 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-3 shrink-0">
            <div className="flex items-center gap-2.5 min-w-0">
              {mode.type !== 'browse' && (
                <button
                  type="button"
                  disabled={savingPack}
                  onClick={() => {
                    resetFormState();
                    setMode({ type: 'browse' });
                  }}
                  aria-label="Назад до каталогу"
                  className="min-h-[36px] min-w-[36px] rounded-full hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center justify-center text-slate-600 dark:text-slate-300 cursor-pointer shrink-0"
                >
                  <ArrowLeft className="w-4 h-4" />
                </button>
              )}
              <div className="min-w-0">
                <h2 className="text-base font-bold text-slate-900 dark:text-slate-100 truncate">
                  {mode.type === 'browse'
                    ? 'Стікери'
                    : mode.type === 'create'
                    ? 'Новий стікерпак (приватна чернетка)'
                    : mode.type === 'publish'
                    ? `Публікація: ${mode.pack.name}`
                    : `Редагування: ${mode.pack.name}`}
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400 truncate">
                  {mode.type === 'browse'
                    ? isOwner
                      ? 'Керуйте опублікованими та приватними стікерпаками'
                      : 'Додавайте паки спільноти до своєї колекції або прибирайте зайві'
                    : mode.type === 'publish'
                    ? 'Вкажіть назву й коротке посилання виду /addstickers/назва'
                    : 'Підтримка статичних (.png, .webp) й анімованих (.gif, .webp) стікерів та .zip'}
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              {mode.type === 'browse' && isOwner && !schemaMissing && (
                <button
                  type="button"
                  onClick={openCreateMode}
                  className="min-h-[38px] px-3 rounded-xl bg-sky-500 hover:bg-sky-600 text-white text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
                >
                  <Plus className="w-4 h-4" />
                  <span>Створити пак</span>
                </button>
              )}
              <button
                type="button"
                disabled={savingPack}
                onClick={onClose}
                aria-label="Закрити"
                className="min-h-[36px] min-w-[36px] rounded-full hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center justify-center text-slate-500 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>

          {/* Тіло */}
          <div className="flex-1 min-h-0 overflow-y-auto p-4 sm:p-5 space-y-4">
            {error && (
              <div className="px-3.5 py-2.5 rounded-xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-900 text-xs text-rose-700 dark:text-rose-300">
                {error}
              </div>
            )}

            {statusNote && mode.type === 'browse' && (
              <div className="px-3.5 py-2.5 rounded-xl bg-emerald-50 dark:bg-emerald-950/35 border border-emerald-200 dark:border-emerald-900 text-xs text-emerald-800 dark:text-emerald-200 break-all">
                {statusNote}
              </div>
            )}

            {mode.type === 'browse' ? (
              <>
                {schemaMissing && (
                  <div className="px-4 py-3 rounded-xl border border-amber-200 dark:border-amber-900 bg-amber-50 dark:bg-amber-950/30 text-xs text-amber-800 dark:text-amber-200">
                    Каталог стікерпаків стане доступним після виконання
                    оновленого SQL-скрипта у Supabase SQL Editor.
                  </div>
                )}

                {/* Перемикач для власника: Опубліковані / Приватні */}
                {isOwner && !schemaMissing && (
                  <div className="inline-flex items-center gap-1 p-1 rounded-xl bg-slate-100 dark:bg-slate-800/80 border border-slate-200/80 dark:border-slate-700/80">
                    <button
                      type="button"
                      onClick={() => setBrowseTab('published')}
                      className={`min-h-[34px] px-3 rounded-lg text-xs font-semibold flex items-center gap-1.5 transition-colors cursor-pointer ${
                        browseTab === 'published'
                          ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-xs'
                          : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                      }`}
                    >
                      <Globe className="w-3.5 h-3.5 text-sky-500" />
                      <span>Опубліковані ({publishedPacks.length})</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setBrowseTab('private')}
                      className={`min-h-[34px] px-3 rounded-lg text-xs font-semibold flex items-center gap-1.5 transition-colors cursor-pointer ${
                        browseTab === 'private'
                          ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-xs'
                          : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                      }`}
                    >
                      <Lock className="w-3.5 h-3.5 text-amber-500" />
                      <span>Приватні ({privatePacks.length})</span>
                    </button>
                  </div>
                )}

                <section className="space-y-3">
                  {loading ? (
                    <div className="py-10 flex items-center justify-center">
                      <Loader2 className="w-6 h-6 animate-spin text-sky-500" />
                    </div>
                  ) : visiblePacks.length === 0 ? (
                    <div className="rounded-2xl border border-slate-200 dark:border-slate-800 p-6 text-center space-y-2">
                      <p className="text-sm font-semibold text-slate-800 dark:text-slate-200">
                        {isOwner && browseTab === 'private'
                          ? 'У приватній області поки немає чернеток'
                          : 'Опублікованих стікерпаків поки немає'}
                      </p>
                      <p className="text-xs text-slate-500 dark:text-slate-400">
                        {isOwner
                          ? browseTab === 'private'
                            ? 'Нові створені паки спершу потрапляють сюди, щоб ви могли їх перевірити перед публікацією.'
                            : 'Створіть пак та опублікуйте його з приватної області.'
                          : 'Коли автор опублікує стікерпаки, вони з’являться у цьому каталозі.'}
                      </p>
                    </div>
                  ) : (
                    <div className="space-y-3">
                      {visiblePacks.map((pack) => {
                        const busy = togglingPackId === pack.id;
                        const copied = copiedPackId === pack.id;
                        return (
                          <div
                            key={pack.id}
                            className="rounded-2xl border border-slate-200 dark:border-slate-800 p-3.5 sm:p-4 space-y-3 bg-slate-50/50 dark:bg-slate-950/40"
                          >
                            <div className="flex flex-wrap items-center justify-between gap-3">
                              <div className="flex items-center gap-3 min-w-0 flex-1">
                                <div className="w-12 h-12 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 flex items-center justify-center overflow-hidden shrink-0">
                                  {pack.cover_url ? (
                                    <img
                                      src={pack.cover_url}
                                      alt={pack.name}
                                      className="w-10 h-10 object-contain"
                                    />
                                  ) : (
                                    <Sparkles className="w-5 h-5 text-slate-400" />
                                  )}
                                </div>
                                <div className="min-w-0">
                                  <h4 className="text-sm font-bold text-slate-900 dark:text-slate-100 truncate">
                                    {pack.name}
                                  </h4>
                                  <p className="text-xs text-slate-500 dark:text-slate-400 tabular-nums truncate">
                                    {pack.stickers.length} стікерів
                                    {pack.is_builtin
                                      ? ' · Вбудований'
                                      : ''}
                                    {!pack.is_published
                                      ? ' · Приватний (лише вам)'
                                      : ''}
                                    {pack.slug
                                      ? ` · /addstickers/${pack.slug}`
                                      : ''}
                                  </p>
                                </div>
                              </div>

                              <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                                {pack.is_published && pack.slug && (
                                  <button
                                    type="button"
                                    onClick={() =>
                                      handleCopyPackLink(pack.id, pack.slug!)
                                    }
                                    title="Скопіювати посилання на стікерпак"
                                    aria-label={`Скопіювати посилання ${pack.name}`}
                                    className="min-h-[36px] min-w-[36px] px-2.5 rounded-xl border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center justify-center gap-1 text-xs font-medium text-slate-600 dark:text-slate-300 cursor-pointer"
                                  >
                                    {copied ? (
                                      <Check className="w-3.5 h-3.5 text-emerald-500" />
                                    ) : (
                                      <Copy className="w-3.5 h-3.5" />
                                    )}
                                  </button>
                                )}

                                {isOwner && (
                                  <>
                                    {pack.is_published ? (
                                      <button
                                        type="button"
                                        disabled={savingPack}
                                        onClick={() => handleUnpublishPack(pack)}
                                        title="Приховати назад у приватні"
                                        aria-label={`Приховати ${pack.name}`}
                                        className="min-h-[36px] min-w-[36px] rounded-xl border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center justify-center text-slate-600 dark:text-slate-300 cursor-pointer"
                                      >
                                        <EyeOff className="w-3.5 h-3.5" />
                                      </button>
                                    ) : (
                                      <button
                                        type="button"
                                        onClick={() => openPublishMode(pack)}
                                        className="min-h-[36px] px-3 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
                                      >
                                        <Globe className="w-3.5 h-3.5" />
                                        <span>Опублікувати</span>
                                      </button>
                                    )}
                                    <button
                                      type="button"
                                      onClick={() => openEditMode(pack)}
                                      title="Редагувати пак"
                                      aria-label={`Редагувати ${pack.name}`}
                                      className="min-h-[36px] min-w-[36px] rounded-xl border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center justify-center text-slate-600 dark:text-slate-300 cursor-pointer"
                                    >
                                      <Pencil className="w-3.5 h-3.5" />
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => setConfirmDeletePack(pack)}
                                      title="Видалити пак"
                                      aria-label={`Видалити ${pack.name}`}
                                      className="min-h-[36px] min-w-[36px] rounded-xl border border-slate-200 dark:border-slate-700 hover:bg-rose-50 dark:hover:bg-rose-950/40 hover:text-rose-600 flex items-center justify-center text-slate-500 cursor-pointer"
                                    >
                                      <Trash2 className="w-3.5 h-3.5" />
                                    </button>
                                  </>
                                )}

                                {pack.is_published &&
                                  (pack.is_builtin ? (
                                    <span className="text-xs font-semibold text-sky-600 dark:text-sky-400 px-2">
                                      Завжди у пікері
                                    </span>
                                  ) : (
                                    <button
                                      type="button"
                                      disabled={busy}
                                      onClick={() =>
                                        handleToggleCollection(pack)
                                      }
                                      className={`min-h-[36px] px-3.5 rounded-xl text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap transition-colors cursor-pointer disabled:opacity-50 ${
                                        pack.is_added
                                          ? 'border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:border-rose-300 hover:text-rose-600 dark:hover:text-rose-400'
                                          : 'bg-sky-500 hover:bg-sky-600 text-white'
                                      }`}
                                    >
                                      {busy ? (
                                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                                      ) : pack.is_added ? (
                                        <>
                                          <Check className="w-3.5 h-3.5 text-emerald-500" />
                                          <span>Прибрати</span>
                                        </>
                                      ) : (
                                        <>
                                          <Plus className="w-3.5 h-3.5" />
                                          <span>Додати</span>
                                        </>
                                      )}
                                    </button>
                                  ))}
                              </div>
                            </div>

                            {pack.stickers.length > 0 && (
                              <div className="grid grid-cols-5 gap-2 pt-1">
                                {pack.stickers.slice(0, 10).map((stk) => (
                                  <div
                                    key={stk.id}
                                    className="aspect-square rounded-xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 p-1.5 flex items-center justify-center overflow-hidden"
                                  >
                                    <img
                                      src={stk.image_url}
                                      alt=""
                                      loading="lazy"
                                      className="w-full h-full object-contain"
                                    />
                                  </div>
                                ))}
                              </div>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  )}
                </section>
              </>
            ) : mode.type === 'publish' ? (
              /* Форма публікації приватного пака */
              <form onSubmit={handleSavePack} className="space-y-4">
                <div className="space-y-1.5">
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                    Публічна назва стікерпака
                  </label>
                  <input
                    type="text"
                    required
                    maxLength={60}
                    disabled={savingPack}
                    value={packName}
                    onChange={(e) => {
                      const val = e.target.value;
                      setPackName(val);
                      if (!slugTouched) {
                        setPackSlug(slugifyStickerPackName(val));
                      }
                    }}
                    placeholder="Наприклад: Веселі котики"
                    className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:border-sky-500"
                  />
                </div>

                <div className="space-y-1.5">
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                    Коротке посилання для додавання
                  </label>
                  <div className="flex items-center rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 overflow-hidden focus-within:border-sky-500">
                    <span className="pl-3 pr-1 text-xs font-mono text-slate-500 dark:text-slate-400 shrink-0 flex items-center gap-1">
                      <Link2 className="w-3.5 h-3.5 text-sky-500" />
                      <span>/addstickers/</span>
                    </span>
                    <input
                      type="text"
                      required
                      maxLength={60}
                      disabled={savingPack}
                      value={packSlug}
                      onChange={(e) => {
                        setSlugTouched(true);
                        setPackSlug(
                          e.target.value
                            .toLowerCase()
                            .replace(/[^a-z0-9_-]/g, '')
                        );
                      }}
                      placeholder="veseli_kotyky"
                      className="w-full pr-3.5 py-2.5 bg-transparent text-sm font-mono text-slate-900 dark:text-slate-100 focus:outline-none"
                    />
                  </div>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400 break-all">
                    Повне посилання:{' '}
                    <span className="font-mono text-slate-700 dark:text-slate-300">
                      {shareOriginPreview}
                      {normalizeStickerSlug(packSlug) || 'назва'}
                    </span>
                  </p>
                </div>

                <label className="flex items-start gap-2.5 p-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/40 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={isBuiltin}
                    disabled={savingPack}
                    onChange={(e) => setIsBuiltin(e.target.checked)}
                    className="mt-0.5 w-4 h-4 rounded accent-sky-500 cursor-pointer"
                  />
                  <div className="min-w-0">
                    <span className="block text-xs font-semibold text-slate-800 dark:text-slate-200">
                      Зробити вбудованим паком
                    </span>
                    <span className="block text-[11px] text-slate-500 dark:text-slate-400">
                      Якщо увімкнено, пак одразу з’явиться у пікері стікерів для
                      усіх користувачів автоматично.
                    </span>
                  </div>
                </label>

                <div className="space-y-2">
                  <p className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                    Попередній перегляд ({mode.pack.stickers.length} стікерів)
                  </p>
                  <div className="grid grid-cols-5 gap-2 max-h-56 overflow-y-auto p-1">
                    {mode.pack.stickers.map((stk) => (
                      <div
                        key={stk.id}
                        className="aspect-square rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 p-1.5 flex items-center justify-center"
                      >
                        <img
                          src={stk.image_url}
                          alt=""
                          className="w-full h-full object-contain"
                        />
                      </div>
                    ))}
                  </div>
                </div>

                <div className="pt-2 border-t border-slate-200 dark:border-slate-800 flex items-center justify-end gap-2">
                  <button
                    type="button"
                    disabled={savingPack}
                    onClick={() => {
                      resetFormState();
                      setMode({ type: 'browse' });
                    }}
                    className="min-h-[40px] px-4 rounded-xl border border-slate-300 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 text-xs font-semibold text-slate-700 dark:text-slate-200 cursor-pointer"
                  >
                    Скасувати
                  </button>
                  <button
                    type="submit"
                    disabled={
                      savingPack ||
                      !packName.trim() ||
                      !isValidStickerSlug(normalizeStickerSlug(packSlug))
                    }
                    className="min-h-[40px] px-4 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold flex items-center gap-1.5 disabled:opacity-50 cursor-pointer"
                  >
                    {savingPack && (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    )}
                    <span>
                      {savingPack ? 'Публікація...' : 'Опублікувати пак'}
                    </span>
                  </button>
                </div>
              </form>
            ) : (
              /* Форма створення або редагування пака (тільки власник) */
              <form onSubmit={handleSavePack} className="space-y-5">
                <div className="space-y-1.5">
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                    Назва стікерпака
                  </label>
                  <input
                    type="text"
                    required
                    maxLength={60}
                    disabled={savingPack}
                    value={packName}
                    onChange={(e) => {
                      const val = e.target.value;
                      setPackName(val);
                      if (!slugTouched) {
                        setPackSlug(slugifyStickerPackName(val));
                      }
                    }}
                    placeholder="Наприклад: Веселі лисички"
                    className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:border-sky-500"
                  />
                </div>

                <div className="space-y-1.5">
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                    Посилання{' '}
                    {mode.type === 'create'
                      ? '(можна вказати пізніше при публікації)'
                      : ''}
                  </label>
                  <div className="flex items-center rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 overflow-hidden focus-within:border-sky-500">
                    <span className="pl-3 pr-1 text-xs font-mono text-slate-500 dark:text-slate-400 shrink-0">
                      /addstickers/
                    </span>
                    <input
                      type="text"
                      maxLength={60}
                      disabled={savingPack}
                      value={packSlug}
                      onChange={(e) => {
                        setSlugTouched(true);
                        setPackSlug(
                          e.target.value
                            .toLowerCase()
                            .replace(/[^a-z0-9_-]/g, '')
                        );
                      }}
                      placeholder="veseli_lysytsi"
                      className="w-full pr-3.5 py-2.5 bg-transparent text-sm font-mono text-slate-900 dark:text-slate-100 focus:outline-none"
                    />
                  </div>
                </div>

                <label className="flex items-start gap-2.5 p-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/40 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={isBuiltin}
                    disabled={savingPack}
                    onChange={(e) => setIsBuiltin(e.target.checked)}
                    className="mt-0.5 w-4 h-4 rounded accent-sky-500 cursor-pointer"
                  />
                  <div className="min-w-0">
                    <span className="block text-xs font-semibold text-slate-800 dark:text-slate-200">
                      Вбудований пак
                    </span>
                    <span className="block text-[11px] text-slate-500 dark:text-slate-400">
                      Після публікації буде автоматично доступний усім
                      користувачам у пікері.
                    </span>
                  </div>
                </label>

                {/* Обкладинка пака */}
                <div className="space-y-2">
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                    Обкладинка пака (необов’язково)
                  </label>
                  <div className="flex items-center gap-3">
                    <div className="w-16 h-16 rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 flex items-center justify-center overflow-hidden shrink-0">
                      {coverPreviewUrl && !removeExistingCover ? (
                        <img
                          src={coverPreviewUrl}
                          alt="Обкладинка"
                          className="w-14 h-14 object-contain"
                        />
                      ) : (
                        <ImagePlus className="w-5 h-5 text-slate-400" />
                      )}
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      <label className="min-h-[38px] px-3.5 py-2 rounded-xl border border-slate-300 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 text-xs font-semibold text-slate-700 dark:text-slate-200 cursor-pointer inline-flex items-center gap-1.5">
                        <ImagePlus className="w-4 h-4 text-sky-500" />
                        <span>Обрати обкладинку</span>
                        <input
                          type="file"
                          accept=".png,.webp,.gif,image/png,image/webp,image/gif"
                          disabled={savingPack}
                          onChange={handleCoverSelected}
                          className="hidden"
                        />
                      </label>
                      {(coverPreviewUrl ||
                        (mode.type === 'edit' &&
                          mode.pack.cover_storage_path)) &&
                        !removeExistingCover && (
                          <button
                            type="button"
                            disabled={savingPack}
                            onClick={() => {
                              setCoverFile(null);
                              setCoverPreviewUrl((prev) => {
                                if (prev && prev.startsWith('blob:')) {
                                  URL.revokeObjectURL(prev);
                                }
                                return null;
                              });
                              setRemoveExistingCover(true);
                            }}
                            className="min-h-[38px] px-3 rounded-xl text-xs font-semibold text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/30 cursor-pointer"
                          >
                            Прибрати обкладинку
                          </button>
                        )}
                    </div>
                  </div>
                </div>

                {/* Наявні стікери (у режимі редагування) */}
                {mode.type === 'edit' && (
                  <div className="space-y-2">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                        Стікери у паку ({mode.pack.stickers.length})
                      </span>
                    </div>
                    {mode.pack.stickers.length === 0 ? (
                      <p className="text-xs text-slate-500">
                        У цьому паку поки немає стікерів. Завантажте їх нижче.
                      </p>
                    ) : (
                      <div className="grid grid-cols-5 gap-2.5">
                        {mode.pack.stickers.map((stk) => {
                          const removing = deletingStickerId === stk.id;
                          return (
                            <div
                              key={stk.id}
                              className="relative group aspect-square rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 p-1.5 flex items-center justify-center"
                            >
                              <img
                                src={stk.image_url}
                                alt=""
                                className="w-full h-full object-contain"
                              />
                              <button
                                type="button"
                                disabled={removing || savingPack}
                                onClick={() =>
                                  handleDeleteExistingSticker(mode.pack, stk)
                                }
                                aria-label="Видалити стікер"
                                title="Видалити стікер"
                                className="absolute -top-1.5 -right-1.5 w-6 h-6 rounded-full bg-rose-600 text-white shadow flex items-center justify-center opacity-90 sm:opacity-0 sm:group-hover:opacity-100 focus:opacity-100 transition-opacity cursor-pointer disabled:opacity-50"
                              >
                                {removing ? (
                                  <Loader2 className="w-3 h-3 animate-spin" />
                                ) : (
                                  <X className="w-3.5 h-3.5" />
                                )}
                              </button>
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>
                )}

                {/* Завантаження нових стікерів (поштучно або .zip) */}
                <div className="space-y-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                      {mode.type === 'edit'
                        ? 'Додати нові стікери'
                        : 'Завантажити стікери'}
                    </span>
                    <label className="min-h-[38px] px-3.5 py-2 rounded-xl border border-sky-300 dark:border-sky-800 bg-sky-50/70 dark:bg-sky-950/30 hover:bg-sky-100/80 dark:hover:bg-sky-950/50 text-xs font-semibold text-sky-700 dark:text-sky-300 cursor-pointer inline-flex items-center gap-1.5">
                      {extractingFiles ? (
                        <Loader2 className="w-4 h-4 animate-spin" />
                      ) : (
                        <FileArchive className="w-4 h-4" />
                      )}
                      <span>Обрати .png / .webp / .gif або .zip</span>
                      <input
                        type="file"
                        multiple
                        accept=".png,.webp,.gif,.zip,image/png,image/webp,image/gif,application/zip"
                        disabled={savingPack || extractingFiles}
                        onChange={handleStickersFilesSelected}
                        className="hidden"
                      />
                    </label>
                  </div>

                  {batchNote && (
                    <p className="text-xs text-amber-700 dark:text-amber-300">
                      {batchNote}
                    </p>
                  )}

                  {pendingStickers.length > 0 && (
                    <div className="space-y-2">
                      <p className="text-xs text-slate-500 dark:text-slate-400">
                        Готові до завантаження ({pendingStickers.length}):
                      </p>
                      <div className="grid grid-cols-5 gap-2.5 max-h-56 overflow-y-auto p-1">
                        {pendingStickers.map((stk) => (
                          <div
                            key={stk.id}
                            className="relative group aspect-square rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 p-1.5 flex items-center justify-center"
                          >
                            <img
                              src={stk.previewUrl}
                              alt={stk.fileName}
                              className="w-full h-full object-contain"
                            />
                            {stk.isAnimated && (
                              <span className="absolute bottom-1 left-1 text-[9px] font-bold uppercase text-sky-600 dark:text-sky-400">
                                anim
                              </span>
                            )}
                            <button
                              type="button"
                              disabled={savingPack}
                              onClick={() => handleRemovePendingSticker(stk.id)}
                              aria-label={`Прибрати ${stk.fileName}`}
                              className="absolute -top-1.5 -right-1.5 w-6 h-6 rounded-full bg-slate-800 dark:bg-slate-700 text-white shadow flex items-center justify-center cursor-pointer"
                            >
                              <X className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                </div>

                <div className="pt-2 border-t border-slate-200 dark:border-slate-800 flex items-center justify-end gap-2">
                  <button
                    type="button"
                    disabled={savingPack}
                    onClick={() => {
                      resetFormState();
                      setMode({ type: 'browse' });
                    }}
                    className="min-h-[40px] px-4 rounded-xl border border-slate-300 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 text-xs font-semibold text-slate-700 dark:text-slate-200 cursor-pointer"
                  >
                    Скасувати
                  </button>
                  <button
                    type="submit"
                    disabled={
                      savingPack ||
                      !packName.trim() ||
                      (mode.type === 'create' && pendingStickers.length === 0)
                    }
                    className="min-h-[40px] px-4 rounded-xl bg-sky-500 hover:bg-sky-600 text-white text-xs font-semibold flex items-center gap-1.5 disabled:opacity-50 cursor-pointer"
                  >
                    {savingPack && (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    )}
                    <span>
                      {savingPack
                        ? 'Збереження...'
                        : mode.type === 'create'
                        ? 'Зберегти у приватні'
                        : 'Зберегти зміни'}
                    </span>
                  </button>
                </div>
              </form>
            )}
          </div>
        </div>
      </div>

      <ConfirmModal
        open={Boolean(confirmDeletePack)}
        title={`Видалити пак «${confirmDeletePack?.name ?? ''}»?`}
        description="Стікерпак і всі його стікери буде видалено без можливості відновлення."
        confirmLabel="Видалити"
        tone="danger"
        busy={deletingPack}
        onCancel={() => setConfirmDeletePack(null)}
        onConfirm={handleConfirmDeletePack}
      />
    </>
  );
};
