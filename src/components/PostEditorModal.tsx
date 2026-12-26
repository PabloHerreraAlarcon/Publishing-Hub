import { useEffect, useRef, useState } from 'react';
import {
  X,
  Upload,
  Image as ImageIcon,
  Loader2,
  Trash2,
  Plus,
  ChevronLeft,
  ChevronRight,
  Layers,
  Feather,
  SlidersHorizontal,
  RefreshCw,
} from 'lucide-react';
import type { AiConfigStatus, ClientItem, Platform, PostFormat, PostItem, PostStatus } from '../types';
import { api } from '../lib/api';
import { MediaRenderer, isVideoUrl } from './MediaRenderer';
import { PlatformMultiSelect } from './PlatformMultiSelect';

interface PostEditorModalProps {
  clientId: string;
  client?: ClientItem;
  clientName?: string;
  initialPost?: PostItem | null;
  defaultDate?: string;
  initialFiles?: File[];
  onClose: () => void;
  onSaved: (post: PostItem, isNew: boolean) => void;
  onOpenAiSettings?: () => void;
  aiConfigVersion?: number;
  onToast: (type: 'success' | 'info' | 'error', text: string) => void;
}

const PILLAR_SUGGESTIONS = [
  'Lanzamiento',
  'Educativo',
  'Confianza',
  'Promoción',
  'Comunidad',
  'Testimonio',
  'Marca',
];

const MAX_SLIDES = 10;

export function PostEditorModal({
  clientId,
  client,
  clientName,
  initialPost,
  defaultDate,
  initialFiles,
  onClose,
  onSaved,
  onOpenAiSettings,
  aiConfigVersion = 0,
  onToast,
}: PostEditorModalProps) {
  const isEditing = Boolean(initialPost);

  const initialSlides =
    initialPost?.media_urls && initialPost.media_urls.length > 0
      ? initialPost.media_urls
      : initialPost?.image_url
        ? [initialPost.image_url]
        : [];

  const initialPlatforms: Platform[] =
    initialPost?.platforms && initialPost.platforms.length > 0
      ? initialPost.platforms
      : initialPost?.platform
        ? [initialPost.platform]
        : ['instagram'];

  const [title, setTitle] = useState(initialPost?.title ?? '');
  const [scheduledDate, setScheduledDate] = useState(
    initialPost?.scheduled_date ?? defaultDate ?? '2026-11-20'
  );
  const [scheduledTime, setScheduledTime] = useState(initialPost?.scheduled_time ?? '18:30');
  const [platforms, setPlatforms] = useState<Platform[]>(initialPlatforms);
  const [format, setFormat] = useState<PostFormat>(initialPost?.format ?? 'post');
  const [pillar, setPillar] = useState(initialPost?.pillar ?? 'Educativo');
  const [status, setStatus] = useState<PostStatus>(initialPost?.status ?? 'pending');
  const [autoPublish, setAutoPublish] = useState<boolean>(initialPost?.auto_publish !== false);
  const [hiddenFromClient, setHiddenFromClient] = useState<boolean>(
    Boolean(initialPost?.hidden_from_client)
  );
  const [copy, setCopy] = useState(initialPost?.copy ?? '');
  const [hashtags, setHashtags] = useState(initialPost?.hashtags ?? '');
  const [mediaUrls, setMediaUrls] = useState<string[]>(initialSlides);
  const [activeSlide, setActiveSlide] = useState(0);

  const [uploading, setUploading] = useState(false);
  const [uploadProgress, setUploadProgress] = useState(0);
  const initialFilesProcessedRef = useRef(false);
  const [saving, setSaving] = useState(false);
  const [dragOver, setDragOver] = useState(false);
  const [draggedSlideIdx, setDraggedSlideIdx] = useState<number | null>(null);
  const [dragOverSlideIdx, setDragOverSlideIdx] = useState<number | null>(null);
  const [generatingCopy, setGeneratingCopy] = useState(false);
  const [copyLength, setCopyLength] = useState<'short' | 'medium' | 'long'>('medium');
  const [extraInstructions, setExtraInstructions] = useState('');
  const [variationCount, setVariationCount] = useState(0);
  const [aiStatus, setAiStatus] = useState<AiConfigStatus | null>(null);
  const [lastEngineNote, setLastEngineNote] = useState('');
  const fileInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    api.getAiConfig().then(setAiStatus).catch(() => {});
  }, [aiConfigVersion]);

  const handleGenerateCopy = async () => {
    setGeneratingCopy(true);
    try {
      const result = await api.generateCopy(clientId, {
        title: title.trim() || `Publicación de ${clientName || 'marca'}`,
        platform: platforms.join(', '),
        format,
        pillar,
        media_urls: mediaUrls,
        length: copyLength,
        extra_instructions: extraInstructions.trim(),
        current_copy: copy.trim(),
        variation: variationCount,
      });
      setCopy(result.copy);
      if (result.hashtags) setHashtags(result.hashtags);
      setVariationCount((v) => v + 1);
      const isVision = result.engine.endsWith('-vision');
      const engineLabel = result.engine.startsWith('gemini')
        ? 'Gemini IA'
        : result.engine.startsWith('groq')
          ? 'Groq Llama 4'
          : result.engine.startsWith('openrouter')
            ? 'OpenRouter IA'
            : 'Motor Editorial local';
      setLastEngineNote(
        isVision
          ? `Redactado con ${engineLabel} leyendo ${result.readImagesCount} imagen${result.readImagesCount > 1 ? 'es' : ''} + Manual de Marca.`
          : result.engine !== 'editorial-local'
            ? `Redactado con ${engineLabel} usando el Manual de Marca.`
            : result.note || 'Redactado con el Motor Editorial local usando el Manual de Marca.'
      );
      onToast(
        'success',
        isVision
          ? `Copy creado por ${engineLabel} leyendo tus imágenes + Manual de Marca.`
          : 'Copy y hashtags generados con el Manual de Marca.'
      );
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'No se pudo generar el copy.');
    } finally {
      setGeneratingCopy(false);
    }
  };

  const handleFiles = async (fileList: FileList | File[]) => {
    const files = Array.from(fileList).filter(
      (f) => f.type.startsWith('image/') || f.type.startsWith('video/')
    );
    if (files.length === 0) {
      onToast('error', 'Selecciona imágenes (PNG, JPG, WebP) o videos (MP4, MOV, WebM).');
      return;
    }

    const remaining = MAX_SLIDES - mediaUrls.length;
    if (remaining <= 0) {
      onToast('info', `Una publicación admite hasta ${MAX_SLIDES} archivos.`);
      return;
    }

    const batch = files.slice(0, remaining);
    const includesVideo = batch.some((f) => f.type.startsWith('video/'));
    setUploading(true);
    setUploadProgress(0);
    try {
      const { urls } =
        batch.length === 1
          ? { urls: [(await api.uploadFile(batch[0], setUploadProgress)).url] }
          : await api.uploadFiles(batch, setUploadProgress);

      setMediaUrls((prev) => {
        const next = [...prev, ...urls];
        if (next.length >= 2 && format === 'post') {
          setFormat('carrusel');
        } else if (next.length === 1 && includesVideo && format === 'post') {
          setFormat('reel');
        }
        setActiveSlide(next.length - 1);
        return next;
      });
      onToast(
        'success',
        urls.length === 1
          ? includesVideo
            ? 'Video subido y listo para reproducirse.'
            : 'Lámina agregada correctamente.'
          : `${urls.length} archivos agregados a la publicación.`
      );
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'No se pudieron subir los archivos.');
    } finally {
      setUploading(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const moveSlide = (index: number, delta: -1 | 1) => {
    const target = index + delta;
    if (target < 0 || target >= mediaUrls.length) return;
    reorderSlide(index, target);
  };

  const reorderSlide = (fromIndex: number, toIndex: number) => {
    if (
      fromIndex === toIndex ||
      fromIndex < 0 ||
      toIndex < 0 ||
      fromIndex >= mediaUrls.length ||
      toIndex >= mediaUrls.length
    ) {
      return;
    }
    setMediaUrls((prev) => {
      const next = [...prev];
      const [item] = next.splice(fromIndex, 1);
      next.splice(toIndex, 0, item);
      return next;
    });
    setActiveSlide((cur) => {
      if (cur === fromIndex) return toIndex;
      if (fromIndex < cur && toIndex >= cur) return cur - 1;
      if (fromIndex > cur && toIndex <= cur) return cur + 1;
      return cur;
    });
  };

  const removeSlide = (index: number) => {
    setMediaUrls((prev) => {
      const next = prev.filter((_, i) => i !== index);
      setActiveSlide((cur) => Math.max(0, Math.min(cur, next.length - 1)));
      return next;
    });
  };

  useEffect(() => {
    if (initialFiles && initialFiles.length > 0 && !initialFilesProcessedRef.current) {
      initialFilesProcessedRef.current = true;
      handleFiles(initialFiles);
    }
  }, [initialFiles]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim() || !scheduledDate) {
      onToast('error', 'Completa el título y la fecha de publicación.');
      return;
    }

    setSaving(true);
    try {
      const payload = {
        title: title.trim(),
        scheduled_date: scheduledDate,
        scheduled_time: scheduledTime,
        platform: platforms[0] ?? 'instagram',
        platforms,
        format,
        pillar: pillar.trim() || 'Contenido',
        status,
        auto_publish: autoPublish,
        hidden_from_client: hiddenFromClient,
        copy,
        hashtags: hashtags.trim(),
        image_url: mediaUrls[0] ?? '',
        media_urls: mediaUrls,
      };

      const saved =
        isEditing && initialPost
          ? await api.updatePost(initialPost.id, payload)
          : await api.createPost(clientId, payload);

      onSaved(saved, !isEditing);
      onClose();
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Error al guardar la publicación.');
    } finally {
      setSaving(false);
    }
  };

  const currentUrl = mediaUrls[activeSlide] ?? '';

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-zinc-950/60 p-3 sm:p-5 backdrop-blur-sm"
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="animate-fade-in flex max-h-[92vh] w-full max-w-4xl flex-col overflow-hidden rounded-3xl border border-zinc-200/80 bg-white shadow-2xl dark:border-zinc-800 dark:bg-[#111318]"
      >
        {/* Header */}
        <div className="flex items-center justify-between border-b border-zinc-200/80 px-6 py-4 dark:border-zinc-800">
          <div>
            <h2 className="font-display text-lg font-bold text-zinc-900 dark:text-zinc-100">
              {isEditing ? 'Editar publicación' : 'Nueva publicación en grilla'}
            </h2>
            <p className="text-xs text-zinc-500 dark:text-zinc-400">
              Sube imágenes, videos (MP4/MOV/WebM hasta 500 MB) o arma un carrusel de hasta {MAX_SLIDES} piezas.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-xl p-2 text-zinc-400 hover:bg-zinc-100 hover:text-zinc-900 dark:hover:bg-zinc-800 dark:hover:text-zinc-100"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Form Body */}
        <form onSubmit={handleSubmit} className="flex flex-1 flex-col overflow-hidden">
          <div className="grid flex-1 grid-cols-1 gap-6 overflow-y-auto p-6 md:grid-cols-12">
            {/* Left column: Single Image / Multi-slide Carousel Manager */}
            <div className="space-y-3 md:col-span-5">
              <div className="flex items-center justify-between">
                <label className="inline-flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-zinc-500 dark:text-zinc-400">
                  <Layers className="h-3.5 w-3.5" />
                  Pieza gráfica / Carrusel
                </label>
                <span className="font-mono-num text-[11px] font-medium text-zinc-500 dark:text-zinc-400">
                  {mediaUrls.length}/{MAX_SLIDES} láminas
                </span>
              </div>

              <input
                ref={fileInputRef}
                type="file"
                accept="image/*,video/*"
                multiple
                className="hidden"
                onChange={(e) => {
                  if (e.target.files && e.target.files.length > 0) {
                    handleFiles(e.target.files);
                  }
                }}
              />

              {/* Main preview / dropzone */}
              <div
                onDragOver={(e) => {
                  if (draggedSlideIdx !== null) return;
                  e.preventDefault();
                  setDragOver(true);
                }}
                onDragLeave={() => setDragOver(false)}
                onDrop={(e) => {
                  if (draggedSlideIdx !== null) return;
                  e.preventDefault();
                  setDragOver(false);
                  if (e.dataTransfer.files?.length) {
                    handleFiles(e.dataTransfer.files);
                  }
                }}
                onClick={() => {
                  if (!currentUrl) fileInputRef.current?.click();
                }}
                className={`group relative flex flex-col items-center justify-center overflow-hidden rounded-2xl border-2 border-dashed transition ${
                  format === 'reel' || format === 'historia' || isVideoUrl(currentUrl)
                    ? 'mx-auto aspect-[9/16] max-h-[470px] w-auto max-w-full'
                    : 'aspect-[4/5] w-full'
                } ${
                  currentUrl ? 'cursor-default border-solid border-zinc-200 dark:border-zinc-800' : 'cursor-pointer'
                } ${
                  dragOver
                    ? 'border-indigo-500 bg-indigo-50/60 dark:bg-indigo-500/10'
                    : 'border-zinc-200 bg-zinc-50 hover:border-zinc-400 dark:border-zinc-800 dark:bg-zinc-900/60 dark:hover:border-zinc-600'
                }`}
              >
                {uploading ? (
                  <div className="flex flex-col items-center gap-2 text-xs font-medium text-zinc-500">
                    <Loader2 className="h-6 w-6 animate-spin text-indigo-500" />
                    <span>
                      {uploadProgress > 0 && uploadProgress < 100
                        ? `Subiendo archivo... ${uploadProgress}%`
                        : 'Subiendo láminas...'}
                    </span>
                  </div>
                ) : currentUrl ? (
                  <>
                    <MediaRenderer
                      src={currentUrl}
                      alt={`Lámina ${activeSlide + 1}`}
                      interactive
                      fit="contain"
                      className={`h-full w-full object-contain ${isVideoUrl(currentUrl) ? 'bg-black' : ''}`}
                    />

                    {/* Slide badge */}
                    <div className="pointer-events-none absolute top-2.5 left-2.5 rounded-full bg-black/65 px-2.5 py-1 font-mono-num text-[11px] font-semibold text-white backdrop-blur-xs">
                      {activeSlide === 0 ? 'Portada · ' : ''}
                      {isVideoUrl(currentUrl) ? 'VIDEO · ' : ''}
                      {activeSlide + 1} / {mediaUrls.length}
                    </div>

                    {/* Top-right remove button */}
                    <button
                      type="button"
                      onClick={() => removeSlide(activeSlide)}
                      title="Eliminar esta lámina"
                      className="absolute top-2.5 right-2.5 rounded-full bg-black/65 p-1.5 text-white backdrop-blur-xs transition hover:bg-rose-600"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>

                    {/* Carousel navigation arrows */}
                    {mediaUrls.length > 1 && (
                      <>
                        {activeSlide > 0 && (
                          <button
                            type="button"
                            onClick={() => setActiveSlide((s) => s - 1)}
                            className="absolute top-1/2 left-2.5 -translate-y-1/2 rounded-full bg-black/60 p-1.5 text-white backdrop-blur-xs transition hover:bg-black/80"
                            aria-label="Lámina anterior"
                          >
                            <ChevronLeft className="h-4 w-4" />
                          </button>
                        )}
                        {activeSlide < mediaUrls.length - 1 && (
                          <button
                            type="button"
                            onClick={() => setActiveSlide((s) => s + 1)}
                            className="absolute top-1/2 right-2.5 -translate-y-1/2 rounded-full bg-black/60 p-1.5 text-white backdrop-blur-xs transition hover:bg-black/80"
                            aria-label="Lámina siguiente"
                          >
                            <ChevronRight className="h-4 w-4" />
                          </button>
                        )}
                      </>
                    )}
                  </>
                ) : (
                  <div className="px-6 text-center">
                    <div className="mx-auto mb-3 flex h-11 w-11 items-center justify-center rounded-2xl bg-white shadow-xs dark:bg-zinc-800">
                      <ImageIcon className="h-5 w-5 text-zinc-500 dark:text-zinc-300" />
                    </div>
                    <p className="text-xs font-semibold text-zinc-800 dark:text-zinc-200">
                      Arrastra imágenes o videos aquí
                    </p>
                    <p className="mt-1 text-[11px] text-zinc-400">
                      PNG, JPG, WebP o MP4/MOV/WebM (hasta 500 MB) · Múltiples archivos para carrusel
                    </p>
                  </div>
                )}
              </div>

              {/* Reorder bar (placed outside video viewport so it never blocks playback controls) */}
              {mediaUrls.length > 1 && (
                <div className="flex items-center justify-between rounded-xl border border-zinc-200/80 bg-zinc-50 px-2.5 py-1.5 text-[11px] font-medium text-zinc-700 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-300">
                  <button
                    type="button"
                    disabled={activeSlide === 0}
                    onClick={() => moveSlide(activeSlide, -1)}
                    className="inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 hover:bg-zinc-200/70 disabled:opacity-35 dark:hover:bg-zinc-800"
                  >
                    <ChevronLeft className="h-3 w-3" />
                    Mover izq.
                  </button>
                  <span className="text-[10.5px] text-zinc-400">
                    Arrastra las miniaturas para ordenar
                  </span>
                  <button
                    type="button"
                    disabled={activeSlide === mediaUrls.length - 1}
                    onClick={() => moveSlide(activeSlide, 1)}
                    className="inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 hover:bg-zinc-200/70 disabled:opacity-35 dark:hover:bg-zinc-800"
                  >
                    Mover der.
                    <ChevronRight className="h-3 w-3" />
                  </button>
                </div>
              )}

              {/* Draggable filmstrip thumbnails + Add more slides button */}
              <div className="flex items-center gap-2 overflow-x-auto py-1">
                {mediaUrls.map((url, idx) => {
                  const isDragging = draggedSlideIdx === idx;
                  const isDropTarget =
                    dragOverSlideIdx === idx &&
                    draggedSlideIdx !== null &&
                    draggedSlideIdx !== idx;

                  return (
                    <button
                      key={`${url}-${idx}`}
                      type="button"
                      draggable={mediaUrls.length > 1}
                      onClick={() => setActiveSlide(idx)}
                      onDragStart={(e) => {
                        setDraggedSlideIdx(idx);
                        e.dataTransfer.effectAllowed = 'move';
                        e.dataTransfer.setData('text/plain', String(idx));
                      }}
                      onDragOver={(e) => {
                        if (draggedSlideIdx === null) return;
                        e.preventDefault();
                        e.dataTransfer.dropEffect = 'move';
                        if (dragOverSlideIdx !== idx) {
                          setDragOverSlideIdx(idx);
                        }
                      }}
                      onDragLeave={() => {
                        if (dragOverSlideIdx === idx) setDragOverSlideIdx(null);
                      }}
                      onDrop={(e) => {
                        if (draggedSlideIdx === null) return;
                        e.preventDefault();
                        e.stopPropagation();
                        reorderSlide(draggedSlideIdx, idx);
                        setDraggedSlideIdx(null);
                        setDragOverSlideIdx(null);
                      }}
                      onDragEnd={() => {
                        setDraggedSlideIdx(null);
                        setDragOverSlideIdx(null);
                      }}
                      title={
                        mediaUrls.length > 1
                          ? `Lámina ${idx + 1} — arrastra para reordenar`
                          : `Lámina ${idx + 1}`
                      }
                      className={`relative h-14 w-12 shrink-0 overflow-hidden rounded-xl border-2 transition-all duration-150 select-none ${
                        mediaUrls.length > 1 ? 'cursor-grab active:cursor-grabbing' : ''
                      } ${
                        isDragging
                          ? 'scale-95 opacity-35 border-dashed border-zinc-400'
                          : isDropTarget
                            ? 'scale-105 border-indigo-500 ring-2 ring-indigo-500/35'
                            : idx === activeSlide
                              ? 'border-zinc-900 ring-2 ring-zinc-900/15 dark:border-white dark:ring-white/20'
                              : 'border-zinc-200 opacity-75 hover:opacity-100 dark:border-zinc-800'
                      }`}
                    >
                      <MediaRenderer
                        src={url}
                        alt={`Slide ${idx + 1}`}
                        showPlayBadge={false}
                        className="pointer-events-none h-full w-full object-cover"
                      />
                      <span className="pointer-events-none absolute right-0.5 bottom-0.5 rounded bg-black/70 px-1 font-mono-num text-[9px] font-bold text-white">
                        {isVideoUrl(url) ? '▶' : idx + 1}
                      </span>
                    </button>
                  );
                })}

                {mediaUrls.length < MAX_SLIDES && (
                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    disabled={uploading}
                    className="flex h-14 min-w-[3.25rem] shrink-0 flex-col items-center justify-center gap-0.5 rounded-xl border border-dashed border-zinc-300 bg-zinc-50 px-2 text-[10px] font-semibold text-zinc-600 transition hover:border-zinc-500 hover:bg-zinc-100 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-300 dark:hover:bg-zinc-800"
                  >
                    {mediaUrls.length === 0 ? (
                      <Upload className="h-3.5 w-3.5" />
                    ) : (
                      <Plus className="h-3.5 w-3.5" />
                    )}
                    <span>{mediaUrls.length === 0 ? 'Subir' : 'Sumar'}</span>
                  </button>
                )}
              </div>
            </div>

            {/* Right column: Fields */}
            <div className="space-y-4 md:col-span-7">
              <div>
                <label className="mb-1.5 block text-xs font-semibold text-zinc-700 dark:text-zinc-300">
                  Título interno / Tema de la pieza *
                </label>
                <input
                  type="text"
                  required
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="Ej: Lanzamiento — Pronto tendremos novedades"
                  className="w-full rounded-xl border border-zinc-200 bg-white px-3.5 py-2.5 text-sm text-zinc-900 outline-none focus:border-zinc-400 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-100"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="mb-1.5 block text-xs font-semibold text-zinc-700 dark:text-zinc-300">
                    Fecha programada *
                  </label>
                  <input
                    type="date"
                    required
                    value={scheduledDate}
                    onChange={(e) => setScheduledDate(e.target.value)}
                    className="w-full rounded-xl border border-zinc-200 bg-white px-3 py-2 text-sm text-zinc-900 outline-none focus:border-zinc-400 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-100"
                  />
                </div>
                <div>
                  <label className="mb-1.5 block text-xs font-semibold text-zinc-700 dark:text-zinc-300">
                    Hora sugerida (Chile)
                  </label>
                  <input
                    type="time"
                    value={scheduledTime}
                    onChange={(e) => setScheduledTime(e.target.value)}
                    className="w-full rounded-xl border border-zinc-200 bg-white px-3 py-2 text-sm text-zinc-900 outline-none focus:border-zinc-400 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-100"
                  />
                </div>
              </div>

              {/* Auto-publish toggle */}
              <label className="flex cursor-pointer items-center justify-between gap-3 rounded-xl border border-zinc-200/80 bg-zinc-50/70 px-3.5 py-2.5 dark:border-zinc-800 dark:bg-zinc-900/50">
                <div className="min-w-0">
                  <p className="text-xs font-semibold text-zinc-800 dark:text-zinc-200">
                    Publicar automáticamente al aprobar
                  </p>
                  <p className="text-[11px] text-zinc-500 dark:text-zinc-400">
                    Si la pieza está aprobada y la red está conectada, saldrá sola en la fecha y hora de Chile.
                  </p>
                </div>
                <input
                  type="checkbox"
                  checked={autoPublish}
                  onChange={(e) => setAutoPublish(e.target.checked)}
                  className="h-4 w-4 shrink-0 accent-zinc-900 dark:accent-white"
                />
              </label>

              {/* Hide from client toggle */}
              <label className="flex cursor-pointer items-center justify-between gap-3 rounded-xl border border-zinc-200/80 bg-zinc-50/70 px-3.5 py-2.5 dark:border-zinc-800 dark:bg-zinc-900/50">
                <div className="min-w-0">
                  <p className="text-xs font-semibold text-zinc-800 dark:text-zinc-200">
                    Ocultar al cliente
                  </p>
                  <p className="text-[11px] text-zinc-500 dark:text-zinc-400">
                    Solo visible para tu equipo. Útil para adelantar trabajo sin mostrarlo aún en el portal del cliente.
                  </p>
                </div>
                <input
                  type="checkbox"
                  checked={hiddenFromClient}
                  onChange={(e) => setHiddenFromClient(e.target.checked)}
                  className="h-4 w-4 shrink-0 accent-zinc-900 dark:accent-white"
                />
              </label>

              <div>
                <label className="mb-1.5 block text-xs font-semibold text-zinc-700 dark:text-zinc-300">
                  Publicar en (cuentas de redes sociales)
                </label>
                <PlatformMultiSelect
                  client={client}
                  selected={platforms}
                  onChange={setPlatforms}
                />

                {/* Whisper-quiet inline hint only when uploaded media conflicts with a selected network */}
                {mediaUrls.length > 0 &&
                  (() => {
                    const hasVideo = mediaUrls.some((u) => {
                      const clean = u.split('?')[0].toLowerCase();
                      return (
                        clean.endsWith('.mp4') ||
                        clean.endsWith('.mov') ||
                        clean.endsWith('.webm')
                      );
                    });
                    const hasSvg = mediaUrls.some((u) =>
                      u.split('?')[0].toLowerCase().endsWith('.svg')
                    );
                    const notes: string[] = [];

                    if (platforms.includes('youtube') && !hasVideo) {
                      notes.push('YouTube requiere video (MP4 o MOV) para publicar.');
                    }
                    if (
                      hasSvg &&
                      (platforms.includes('instagram') ||
                        platforms.includes('facebook') ||
                        platforms.includes('linkedin'))
                    ) {
                      notes.push('Usa PNG, JPG o MP4 para publicar en redes (no SVG).');
                    }

                    if (notes.length === 0) return null;
                    return (
                      <p className="mt-1.5 text-[11px] text-zinc-500 dark:text-zinc-400">
                        {notes.join(' · ')}
                      </p>
                    );
                  })()}
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="mb-1.5 block text-xs font-semibold text-zinc-700 dark:text-zinc-300">
                    Formato
                  </label>
                  <select
                    value={format}
                    onChange={(e) => setFormat(e.target.value as PostFormat)}
                    className="w-full rounded-xl border border-zinc-200 bg-white px-3 py-2 text-xs font-medium text-zinc-900 outline-none dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-100"
                  >
                    <option value="post">Post Estático</option>
                    <option value="carrusel">Carrusel</option>
                    <option value="reel">Reel / Video</option>
                    <option value="historia">Historia</option>
                  </select>
                </div>

                <div>
                  <label className="mb-1.5 block text-xs font-semibold text-zinc-700 dark:text-zinc-300">
                    Estado
                  </label>
                  <select
                    value={status}
                    onChange={(e) => setStatus(e.target.value as PostStatus)}
                    className="w-full rounded-xl border border-zinc-200 bg-white px-3 py-2 text-xs font-medium text-zinc-900 outline-none dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-100"
                  >
                    <option value="pending">Pendiente</option>
                    <option value="changes_requested">Con observaciones</option>
                    <option value="approved">Aprobado</option>
                    <option value="published">Publicado</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="mb-1.5 block text-xs font-semibold text-zinc-700 dark:text-zinc-300">
                  Pilar de contenido
                </label>
                <div className="flex flex-wrap gap-1.5">
                  {PILLAR_SUGGESTIONS.map((item) => (
                    <button
                      key={item}
                      type="button"
                      onClick={() => setPillar(item)}
                      className={`rounded-lg px-2.5 py-1 text-xs font-medium transition ${
                        pillar === item
                          ? 'bg-zinc-900 text-white dark:bg-white dark:text-zinc-900'
                          : 'bg-zinc-100 text-zinc-600 hover:bg-zinc-200 dark:bg-zinc-800 dark:text-zinc-300 dark:hover:bg-zinc-700'
                      }`}
                    >
                      {item}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <div className="mb-1.5 flex items-center justify-between">
                  <label className="text-xs font-semibold text-zinc-700 dark:text-zinc-300">
                    Copy / Descripción de la publicación
                  </label>
                  <span className="font-mono-num text-[11px] text-zinc-400">
                    {copy.length} caracteres
                  </span>
                </div>

                {/* Smart Copy Generator Bar */}
                <div className="mb-2.5 rounded-2xl border border-zinc-200/90 bg-zinc-50/90 p-3 dark:border-zinc-800 dark:bg-zinc-900/70">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <Feather className="h-3.5 w-3.5 text-zinc-700 dark:text-zinc-300" />
                      <span className="text-[11.5px] font-semibold text-zinc-900 dark:text-zinc-100">
                        Redactor Editorial
                      </span>
                      <span className="rounded-full border border-zinc-200/80 bg-white px-2 py-0.5 text-[10px] font-medium text-zinc-600 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-300">
                        {aiStatus?.activeEngine === 'gemini'
                          ? 'Gemini Visión'
                          : aiStatus?.activeEngine === 'groq'
                            ? 'Groq Llama 4 Visión'
                            : aiStatus?.activeEngine === 'openrouter'
                              ? 'OpenRouter Visión'
                              : 'Manual de marca (local)'}
                      </span>
                    </div>

                    <div className="flex items-center gap-1.5">
                      <div className="inline-flex rounded-lg border border-zinc-200/80 bg-white p-0.5 dark:border-zinc-700 dark:bg-zinc-950">
                        {(['short', 'medium', 'long'] as const).map((len) => (
                          <button
                            key={len}
                            type="button"
                            onClick={() => setCopyLength(len)}
                            className={`rounded-md px-2 py-0.5 text-[10.5px] font-semibold transition ${
                              copyLength === len
                                ? 'bg-zinc-900 text-white dark:bg-white dark:text-zinc-900'
                                : 'text-zinc-600 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-zinc-100'
                            }`}
                          >
                            {len === 'short' ? 'Corto' : len === 'medium' ? 'Medio' : 'Largo'}
                          </button>
                        ))}
                      </div>

                      {onOpenAiSettings && (
                        <button
                          type="button"
                          onClick={onOpenAiSettings}
                          title="Configurar motor de redacción y lectura visual"
                          className="rounded-lg border border-zinc-200/80 bg-white p-1.5 text-zinc-600 transition hover:bg-zinc-100 hover:text-zinc-900 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-300 dark:hover:bg-zinc-800"
                        >
                          <SlidersHorizontal className="h-3 w-3" />
                        </button>
                      )}
                    </div>
                  </div>

                  <div className="mt-2 flex items-center gap-2">
                    <input
                      type="text"
                      value={extraInstructions}
                      onChange={(e) => setExtraInstructions(e.target.value)}
                      placeholder="Enfoque opcional (ej: invitar a conocer el local en Av. Santa Herminia 618)"
                      className="flex-1 rounded-xl border border-zinc-200/90 bg-white px-3 py-1.5 text-xs text-zinc-800 outline-none placeholder:text-zinc-400 focus:border-zinc-400 dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-100"
                    />
                    <button
                      type="button"
                      disabled={generatingCopy}
                      onClick={handleGenerateCopy}
                      className="btn-tactile inline-flex shrink-0 items-center gap-1.5 rounded-xl bg-zinc-900 px-3.5 py-1.5 text-xs font-semibold text-white shadow-xs hover:bg-zinc-800 disabled:opacity-50 dark:bg-white dark:text-zinc-900 dark:hover:bg-zinc-200"
                    >
                      {generatingCopy ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      ) : variationCount > 0 ? (
                        <RefreshCw className="h-3.5 w-3.5" />
                      ) : (
                        <Feather className="h-3.5 w-3.5" />
                      )}
                      {generatingCopy
                        ? 'Redactando...'
                        : variationCount > 0
                          ? 'Otra versión'
                          : 'Redactar copy'}
                    </button>
                  </div>

                  {lastEngineNote && (
                    <p className="mt-1.5 text-[10.5px] leading-snug text-zinc-500 dark:text-zinc-400">
                      {lastEngineNote}
                    </p>
                  )}
                </div>

                <textarea
                  rows={6}
                  value={copy}
                  onChange={(e) => setCopy(e.target.value)}
                  placeholder="Escribe el texto completo o usa el botón 'Generar copy' arriba..."
                  className="w-full resize-none rounded-xl border border-zinc-200 bg-white px-3.5 py-2.5 text-sm leading-relaxed text-zinc-900 outline-none focus:border-zinc-400 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-100"
                />
              </div>

              <div>
                <label className="mb-1.5 block text-xs font-semibold text-zinc-700 dark:text-zinc-300">
                  Hashtags (opcional)
                </label>
                <input
                  type="text"
                  value={hashtags}
                  onChange={(e) => setHashtags(e.target.value)}
                  placeholder="#TuMarca #PadreHurtado #ServicioAutomotriz"
                  className="w-full rounded-xl border border-zinc-200 bg-white px-3.5 py-2 text-xs text-indigo-700 outline-none focus:border-zinc-400 dark:border-zinc-700 dark:bg-zinc-900 dark:text-indigo-300"
                />
              </div>
            </div>
          </div>

          {/* Footer */}
          <div className="flex items-center justify-end gap-2.5 border-t border-zinc-200/80 bg-zinc-50/70 px-6 py-4 dark:border-zinc-800 dark:bg-zinc-950/60">
            <button
              type="button"
              onClick={onClose}
              className="rounded-xl border border-zinc-200 bg-white px-4 py-2.5 text-xs font-semibold text-zinc-700 hover:bg-zinc-100 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-300 dark:hover:bg-zinc-800"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={saving || uploading}
              className="inline-flex items-center gap-2 rounded-xl bg-zinc-900 px-5 py-2.5 text-xs font-semibold text-white shadow-sm transition hover:bg-zinc-800 disabled:opacity-50 dark:bg-white dark:text-zinc-900 dark:hover:bg-zinc-200"
            >
              {saving && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
              {isEditing ? 'Guardar cambios' : 'Agregar a la grilla'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
