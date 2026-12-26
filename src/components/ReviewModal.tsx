import { useEffect, useRef, useState } from 'react';
import {
  X,
  CheckCircle2,
  MessageSquareWarning,
  MessageSquare,
  Copy,
  Check,
  Send,
  Calendar,
  Clock,
  Smartphone,
  Maximize2,
  Pencil,
  CopyPlus,
  Trash2,
  CheckCheck,
  ChevronLeft,
  ChevronRight,
  Layers,
  Film,
  Image as ImageIcon,
  RotateCcw,
  ExternalLink,
  Loader2,
  RefreshCw,
  AlertCircle,
  Radio,
  Eye,
  EyeOff,
} from 'lucide-react';
import type { AuthUser, AuthorRole, ClientItem, Platform, PostItem, PostStatus } from '../types';
import {
  FORMAT_LABELS,
  PLATFORM_CONFIG,
  formatEditorialDate,
  formatRelativeTime,
  formatUserIdentity,
} from '../lib/format';
import { PlatformIcon, StatusPill } from './Badges';
import { MediaRenderer, isVideoUrl } from './MediaRenderer';
import { ClientLogo } from './ClientLogo';
import { SocialMockupPreview } from './SocialMockupPreview';

interface ReviewModalProps {
  post: PostItem;
  client: ClientItem;
  currentUser: AuthUser;
  mode: AuthorRole; // 'client' | 'manager'
  currentIndex?: number;
  totalCount?: number;
  onPrevPost?: () => void;
  onNextPost?: () => void;
  onClose: () => void;
  onStatusChange: (postId: string, status: PostStatus, comment?: string) => Promise<void>;
  onAddComment: (postId: string, body: string) => Promise<void>;
  onEditComment?: (commentId: string, body: string) => Promise<void>;
  onDeleteComment?: (commentId: string) => Promise<void>;
  onToggleResolveComment?: (commentId: string, resolved: boolean) => Promise<void>;
  onEditPost?: (post: PostItem) => void;
  onDuplicatePost?: (post: PostItem) => void;
  onDeletePost?: (post: PostItem) => void;
  onPublishNow?: (postId: string, platforms?: Platform[]) => Promise<void>;
  onResetPublication?: (postId: string, platform: Platform) => Promise<void>;
  onToggleHidden?: (post: PostItem, hidden: boolean) => Promise<void>;
}

export function ReviewModal({
  post,
  client,
  currentUser,
  mode,
  currentIndex,
  totalCount,
  onPrevPost,
  onNextPost,
  onClose,
  onStatusChange,
  onAddComment,
  onEditComment,
  onDeleteComment,
  onToggleResolveComment,
  onEditPost,
  onDuplicatePost,
  onDeletePost,
  onPublishNow,
  onResetPublication,
  onToggleHidden,
}: ReviewModalProps) {
  const slides =
    post.media_urls && post.media_urls.length > 0
      ? post.media_urls
      : post.image_url
        ? [post.image_url]
        : [];
  const hasCarousel = slides.length > 1;
  const postPlatforms: Platform[] =
    post.platforms && post.platforms.length > 0 ? post.platforms : [post.platform];

  const [previewMode, setPreviewMode] = useState<'mockup' | 'clean'>('mockup');
  const [previewPlatform, setPreviewPlatform] = useState<Platform>(postPlatforms[0] ?? 'instagram');
  const [slideIndex, setSlideIndex] = useState(0);
  const [copied, setCopied] = useState(false);
  const [commentText, setCommentText] = useState('');
  const [requestingChanges, setRequestingChanges] = useState(false);
  const [busy, setBusy] = useState(false);
  const [editingCommentId, setEditingCommentId] = useState<string | null>(null);
  const [editingCommentText, setEditingCommentText] = useState('');
  const [confirmDeleteCommentId, setConfirmDeleteCommentId] = useState<string | null>(null);
  const [commentActionBusy, setCommentActionBusy] = useState(false);
  const [publishingNow, setPublishingNow] = useState(false);
  const commentInputRef = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    setSlideIndex(0);
    setEditingCommentId(null);
    setConfirmDeleteCommentId(null);
    setPreviewPlatform(
      post.platforms && post.platforms.length > 0 ? post.platforms[0] : post.platform
    );
  }, [post.id, post.platform, post.platforms]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
        return;
      }
      const el = e.target as HTMLElement | null;
      const targetTag = el?.tagName;
      const isTyping =
        targetTag === 'INPUT' || targetTag === 'TEXTAREA' || Boolean(el?.isContentEditable);
      if (isTyping) return;

      if (e.key === 'ArrowRight' && onNextPost) {
        e.preventDefault();
        onNextPost();
      } else if (e.key === 'ArrowLeft' && onPrevPost) {
        e.preventDefault();
        onPrevPost();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose, onPrevPost, onNextPost]);

  const currentSlideUrl = slides[slideIndex] ?? '';
  const hasCopyOrHashtags = Boolean(post.copy?.trim() || post.hashtags?.trim());
  const currentIdentity = formatUserIdentity(currentUser.name, currentUser.title);

  const FormatIcon =
    post.format === 'carrusel'
      ? Layers
      : post.format === 'reel'
        ? Film
        : post.format === 'historia'
          ? Smartphone
          : ImageIcon;

  const handleCopyCaption = async () => {
    const full = [post.copy, post.hashtags].filter(Boolean).join('\n\n');
    if (!full) return;
    await navigator.clipboard.writeText(full);
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  };

  const handleApprove = async () => {
    setBusy(true);
    try {
      await onStatusChange(post.id, 'approved');
      setRequestingChanges(false);
    } finally {
      setBusy(false);
    }
  };

  const handleSendComment = async (markAsChanges = false) => {
    const clean = commentText.trim();
    if (!clean) {
      commentInputRef.current?.focus();
      return;
    }
    setBusy(true);
    try {
      if (markAsChanges) {
        await onStatusChange(post.id, 'changes_requested', clean);
      } else {
        await onAddComment(post.id, clean);
      }
      setCommentText('');
      setRequestingChanges(false);
    } finally {
      setBusy(false);
    }
  };

  const handleTagCurrentSlide = () => {
    const tag = `[Lámina ${slideIndex + 1}/${slides.length}] `;
    setCommentText((prev) => (prev.startsWith(tag) ? prev : `${tag}${prev}`));
    commentInputRef.current?.focus();
  };

  const updatedByName = post.status_updated_by
    ? formatUserIdentity(post.status_updated_by).displayName
    : '';
  const updatedWhen = post.status_updated_at ? ` · ${formatRelativeTime(post.status_updated_at)}` : '';

  const statusSummary =
    post.status === 'approved'
      ? updatedByName
        ? `Aprobada por ${updatedByName}${updatedWhen}`
        : 'Aprobada y lista para programar'
      : post.status === 'changes_requested'
        ? updatedByName
          ? `Cambios solicitados por ${updatedByName}${updatedWhen}`
          : 'Con ajustes pendientes de revisión'
        : post.status === 'published'
          ? updatedByName
            ? `Publicada por ${updatedByName}${updatedWhen}`
            : 'Publicada en redes sociales'
          : updatedByName
            ? `Movida a pendiente por ${updatedByName}${updatedWhen}`
            : 'Pendiente de confirmación';

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-zinc-950/60 p-0 backdrop-blur-sm sm:items-center sm:p-5 lg:gap-4"
      onClick={onClose}
    >
      {/* Floating Left Navigation Arrow (Desktop) */}
      <div className="hidden w-11 shrink-0 items-center justify-center lg:flex">
        {onPrevPost && (
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onPrevPost();
            }}
            title="Publicación anterior (←)"
            aria-label="Publicación anterior"
            className="flex h-11 w-11 items-center justify-center rounded-full border border-white/20 bg-white/90 text-zinc-700 shadow-lg backdrop-blur-md transition-all duration-150 hover:scale-105 hover:bg-white hover:text-zinc-950 active:scale-95 dark:border-zinc-700/80 dark:bg-zinc-900/90 dark:text-zinc-200 dark:hover:bg-zinc-800 dark:hover:text-white"
          >
            <ChevronLeft className="h-5 w-5" />
          </button>
        )}
      </div>

      <div
        onClick={(e) => e.stopPropagation()}
        className={`animate-fade-in flex h-[94dvh] w-full max-w-[1140px] flex-col overflow-hidden rounded-t-3xl border bg-white shadow-2xl shadow-zinc-950/20 dark:bg-[#111318] sm:h-auto sm:max-h-[92vh] sm:rounded-3xl ${
          mode === 'manager' && post.hidden_from_client
            ? 'border-zinc-900/40 ring-2 ring-zinc-900/15 dark:border-zinc-500/50 dark:ring-zinc-400/20'
            : 'border-zinc-200/85 dark:border-zinc-800'
        }`}
      >
        {mode === 'manager' && post.hidden_from_client && (
          <div className="flex shrink-0 items-center justify-between gap-3 bg-zinc-900 px-5 py-2 text-[11.5px] font-medium text-zinc-200 dark:bg-zinc-800">
            <span className="inline-flex items-center gap-2">
              <EyeOff className="h-3.5 w-3.5 text-zinc-400" />
              <span>
                <strong className="font-semibold text-white">Borrador interno</strong> · Oculta para el cliente
              </span>
            </span>
            {onToggleHidden && (
              <button
                type="button"
                disabled={busy}
                onClick={async () => {
                  setBusy(true);
                  try {
                    await onToggleHidden(post, false);
                  } finally {
                    setBusy(false);
                  }
                }}
                className="rounded-md bg-white/10 px-2.5 py-0.5 text-[11px] font-semibold text-white transition hover:bg-white/20 disabled:opacity-50"
              >
                Mostrar al cliente
              </button>
            )}
          </div>
        )}
        {/* MOBILE-ONLY STICKY HEADER: Status, Stepper, Always-Visible Admin Actions & Clean Close */}
        <div className="flex shrink-0 items-center justify-between gap-2 border-b border-zinc-200/80 bg-white px-4 py-3 dark:border-zinc-800 dark:bg-[#111318] lg:hidden">
          <div className="flex min-w-0 items-center gap-2">
            <StatusPill status={post.status} compact />
            {totalCount !== undefined && currentIndex !== undefined && (
              <div className="inline-flex items-center rounded-lg border border-zinc-200/80 bg-zinc-50 p-0.5 dark:border-zinc-800 dark:bg-zinc-900">
                <button
                  type="button"
                  disabled={!onPrevPost}
                  onClick={onPrevPost}
                  aria-label="Publicación anterior"
                  className="rounded-md p-1 text-zinc-600 disabled:opacity-30 dark:text-zinc-300"
                >
                  <ChevronLeft className="h-3.5 w-3.5" />
                </button>
                <span className="px-1 font-mono-num text-[11px] font-medium text-zinc-500 dark:text-zinc-400">
                  {currentIndex + 1}/{totalCount}
                </span>
                <button
                  type="button"
                  disabled={!onNextPost}
                  onClick={onNextPost}
                  aria-label="Siguiente publicación"
                  className="rounded-md p-1 text-zinc-600 disabled:opacity-30 dark:text-zinc-300"
                >
                  <ChevronRight className="h-3.5 w-3.5" />
                </button>
              </div>
            )}
          </div>

          <div className="flex shrink-0 items-center gap-1.5">
            {mode === 'manager' && (onEditPost || onDuplicatePost || onDeletePost) && (
              <div className="inline-flex items-center rounded-xl border border-zinc-200/80 bg-zinc-50 p-0.5 dark:border-zinc-800 dark:bg-zinc-900">
                {onEditPost && (
                  <button
                    type="button"
                    onClick={() => onEditPost(post)}
                    title="Editar publicación"
                    className="rounded-lg p-1.5 text-zinc-600 active:bg-white dark:text-zinc-300"
                  >
                    <Pencil className="h-3.5 w-3.5" />
                  </button>
                )}
                {onDuplicatePost && (
                  <button
                    type="button"
                    onClick={() => onDuplicatePost(post)}
                    title="Duplicar publicación"
                    className="rounded-lg p-1.5 text-zinc-600 active:bg-white dark:text-zinc-300"
                  >
                    <CopyPlus className="h-3.5 w-3.5" />
                  </button>
                )}
                {onDeletePost && (
                  <button
                    type="button"
                    onClick={() => onDeletePost(post)}
                    title="Eliminar publicación"
                    className="rounded-lg p-1.5 text-rose-500 active:bg-rose-50 dark:text-rose-400"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                )}
              </div>
            )}

            <button
              type="button"
              onClick={onClose}
              className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-zinc-100 text-zinc-700 transition active:bg-zinc-200 dark:bg-zinc-800 dark:text-zinc-200"
              aria-label="Cerrar"
            >
              <X className="h-4.5 w-4.5" />
            </button>
          </div>
        </div>

        {/* UNIFIED MOBILE SCROLL / DESKTOP SPLIT-SCREEN */}
        <div className="flex min-h-0 flex-1 flex-col overflow-y-auto lg:flex-row lg:overflow-hidden">
          {/* LEFT PANE: Visual Studio Preview */}
          <div
            className={`relative flex shrink-0 flex-col transition-colors lg:w-[50%] lg:shrink lg:overflow-hidden lg:border-r lg:border-zinc-200/75 dark:lg:border-zinc-800/80 ${
              mode === 'manager' && post.hidden_from_client
                ? 'bg-zinc-200/75 dark:bg-[#090b10]'
                : 'bg-[#F3F2EE] dark:bg-[#0B0C0F]'
            }`}
          >
            {/* Clean Studio Top Bar */}
            <div className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-b border-zinc-200/65 px-4 py-2.5 dark:border-zinc-800/70 lg:h-14 lg:flex-nowrap lg:px-5 lg:py-0">
              <div className="inline-flex shrink-0 rounded-xl border border-zinc-200/80 bg-white/90 p-0.5 shadow-2xs dark:border-zinc-800 dark:bg-zinc-900">
                <button
                  type="button"
                  onClick={() => setPreviewMode('mockup')}
                  className={`inline-flex items-center gap-1.5 rounded-[10px] px-2.5 py-1.5 text-[11.5px] font-semibold whitespace-nowrap transition lg:px-3 ${previewMode === 'mockup'
                      ? 'bg-zinc-900 text-white shadow-2xs dark:bg-white dark:text-zinc-900'
                      : 'text-zinc-500 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-zinc-100'
                    }`}
                >
                  <Smartphone className="h-3.5 w-3.5 shrink-0" />
                  Vista previa
                </button>
                <button
                  type="button"
                  onClick={() => setPreviewMode('clean')}
                  className={`inline-flex items-center gap-1.5 rounded-[10px] px-2.5 py-1.5 text-[11.5px] font-semibold whitespace-nowrap transition lg:px-3 ${previewMode === 'clean'
                      ? 'bg-zinc-900 text-white shadow-2xs dark:bg-white dark:text-zinc-900'
                      : 'text-zinc-500 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-zinc-100'
                    }`}
                >
                  <Maximize2 className="h-3.5 w-3.5 shrink-0" />
                  Pieza HD
                </button>
              </div>

              <div className="flex items-center gap-1.5">
                {/* Inline Network Preview Switcher (only when mockup & multi-platform) */}
                {previewMode === 'mockup' && postPlatforms.length > 1 && (
                  <div className="inline-flex items-center gap-1 rounded-xl border border-zinc-200/80 bg-white/85 p-0.5 dark:border-zinc-800 dark:bg-zinc-900">
                    {postPlatforms.map((pl) => {
                      const cfg = PLATFORM_CONFIG[pl];
                      const active = previewPlatform === pl;
                      const compactMode = postPlatforms.length > 2;
                      return (
                        <button
                          key={pl}
                          type="button"
                          onClick={() => setPreviewPlatform(pl)}
                          title={`Previsualizar en ${cfg.label}`}
                          className={`inline-flex items-center gap-1.5 rounded-[10px] px-2 py-1 text-[11px] font-semibold whitespace-nowrap transition lg:px-2.5 ${active
                              ? 'bg-zinc-900 text-white shadow-2xs dark:bg-white dark:text-zinc-900'
                              : 'text-zinc-500 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-zinc-100'
                            }`}
                        >
                          <PlatformIcon platform={pl} className="h-3.5 w-3.5" />
                          {(!compactMode || active) && <span>{cfg.label}</span>}
                        </button>
                      );
                    })}
                  </div>
                )}

                {/* Slide indicator only in Clean HD mode (mockup already renders its own X/Y counter) */}
                {previewMode === 'clean' && hasCarousel && (
                  <span className="inline-flex items-center gap-1.5 rounded-xl border border-zinc-200/80 bg-white/90 px-2.5 py-1 font-mono-num text-[11px] font-semibold text-zinc-600 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-300">
                    <Layers className="h-3 w-3 text-zinc-400" />
                    {slideIndex + 1} / {slides.length}
                  </span>
                )}
              </div>
            </div>

            {/* Preview Canvas */}
            <div className="flex flex-1 flex-col items-center justify-center px-4 py-4 lg:overflow-y-auto lg:px-5 lg:py-5">
              {previewMode === 'mockup' ? (
                <SocialMockupPreview
                  platform={previewPlatform}
                  client={client}
                  post={post}
                  slides={slides}
                  slideIndex={slideIndex}
                  onSlideChange={setSlideIndex}
                />
              ) : (
                <div className="relative flex max-h-[64vh] w-full items-center justify-center">
                  {currentSlideUrl ? (
                    <MediaRenderer
                      src={currentSlideUrl}
                      alt={`${post.title} — Lámina ${slideIndex + 1}`}
                      interactive
                      fit="contain"
                      className="max-h-[62vh] max-w-full rounded-2xl border border-zinc-200/80 object-contain shadow-xl dark:border-zinc-800"
                    />
                  ) : (
                    <div className="rounded-2xl border border-dashed border-zinc-300 px-12 py-20 text-sm text-zinc-400 dark:border-zinc-700">
                      No hay pieza gráfica ni video cargado para esta publicación.
                    </div>
                  )}

                  {hasCarousel && (
                    <>
                      {slideIndex > 0 && (
                        <button
                          type="button"
                          onClick={() => setSlideIndex((i) => i - 1)}
                          className="absolute top-1/2 left-2 -translate-y-1/2 rounded-full border border-zinc-200 bg-white/95 p-2 text-zinc-900 shadow-lg transition hover:scale-105 dark:border-zinc-700 dark:bg-zinc-900 dark:text-white"
                          aria-label="Lámina anterior"
                        >
                          <ChevronLeft className="h-5 w-5" />
                        </button>
                      )}
                      {slideIndex < slides.length - 1 && (
                        <button
                          type="button"
                          onClick={() => setSlideIndex((i) => i + 1)}
                          className="absolute top-1/2 right-2 -translate-y-1/2 rounded-full border border-zinc-200 bg-white/95 p-2 text-zinc-900 shadow-lg transition hover:scale-105 dark:border-zinc-700 dark:bg-zinc-900 dark:text-white"
                          aria-label="Lámina siguiente"
                        >
                          <ChevronRight className="h-5 w-5" />
                        </button>
                      )}
                    </>
                  )}
                </div>
              )}

              {/* Carousel Filmstrip Tray */}
              {hasCarousel && (
                <div className="mt-4 flex max-w-full items-center gap-2 overflow-x-auto rounded-2xl border border-zinc-200/80 bg-white/90 p-1.5 shadow-xs backdrop-blur-xs dark:border-zinc-800 dark:bg-zinc-900/80">
                  {slides.map((url, idx) => (
                    <button
                      key={`${url}-${idx}`}
                      type="button"
                      onClick={() => setSlideIndex(idx)}
                      className={`relative h-13 w-10.5 shrink-0 overflow-hidden rounded-lg transition-all ${idx === slideIndex
                          ? 'ring-2 ring-zinc-900 ring-offset-1 dark:ring-white dark:ring-offset-zinc-900'
                          : 'opacity-55 hover:opacity-95'
                        }`}
                    >
                      <MediaRenderer
                        src={url}
                        alt={`Miniatura ${idx + 1}`}
                        showPlayBadge={false}
                        className="h-full w-full object-cover"
                      />
                      <span className="absolute right-0.5 bottom-0.5 rounded bg-black/70 px-1 font-mono-num text-[9px] font-bold text-white">
                        {isVideoUrl(url) ? '▶' : idx + 1}
                      </span>
                    </button>
                  ))}
                </div>
              )}
            </div>
          </div>

          {/* RIGHT PANE: Editorial Inspector, Approval & Feedback */}
          <div className="flex flex-1 flex-col bg-white dark:bg-[#111318] lg:overflow-hidden">
            {/* Dedicated Top Utility Bar (Desktop only — mobile has its own sticky top bar) */}
            <div className="hidden h-14 shrink-0 items-center justify-between gap-3 border-b border-zinc-200/75 px-6 dark:border-zinc-800/80 lg:flex">
              <div className="flex items-center gap-2.5">
                <StatusPill status={post.status} />

                {totalCount !== undefined && currentIndex !== undefined && (
                  <>
                    <span className="hidden h-4 w-px bg-zinc-200/90 dark:bg-zinc-800 sm:inline-block" />
                    <div className="hidden items-center gap-0.5 rounded-lg border border-zinc-200/80 bg-zinc-50/80 p-0.5 dark:border-zinc-800 dark:bg-zinc-900 sm:inline-flex">
                      <button
                        type="button"
                        disabled={!onPrevPost}
                        onClick={onPrevPost}
                        title="Publicación anterior"
                        className="rounded-md p-1 text-zinc-500 transition hover:bg-white hover:text-zinc-900 disabled:opacity-30 dark:text-zinc-400 dark:hover:bg-zinc-800 dark:hover:text-zinc-100"
                      >
                        <ChevronLeft className="h-3.5 w-3.5" />
                      </button>
                      <span className="px-1.5 font-mono-num text-[11px] font-medium text-zinc-500 dark:text-zinc-400">
                        {currentIndex + 1}/{totalCount}
                      </span>
                      <button
                        type="button"
                        disabled={!onNextPost}
                        onClick={onNextPost}
                        title="Siguiente publicación"
                        className="rounded-md p-1 text-zinc-500 transition hover:bg-white hover:text-zinc-900 disabled:opacity-30 dark:text-zinc-400 dark:hover:bg-zinc-800 dark:hover:text-zinc-100"
                      >
                        <ChevronRight className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </>
                )}
              </div>

              <div className="flex items-center gap-1">
                {mode === 'manager' && (onEditPost || onDuplicatePost || onDeletePost) && (
                  <div className="inline-flex items-center rounded-xl border border-zinc-200/80 bg-zinc-50/70 p-0.5 dark:border-zinc-800 dark:bg-zinc-900/70">
                    {onEditPost && (
                      <button
                        type="button"
                        onClick={() => onEditPost(post)}
                        title="Editar publicación"
                        className="rounded-lg p-1.5 text-zinc-500 transition hover:bg-white hover:text-zinc-900 hover:shadow-2xs dark:text-zinc-400 dark:hover:bg-zinc-800 dark:hover:text-zinc-100"
                      >
                        <Pencil className="h-3.5 w-3.5" />
                      </button>
                    )}
                    {onDuplicatePost && (
                      <button
                        type="button"
                        onClick={() => onDuplicatePost(post)}
                        title="Duplicar publicación"
                        className="rounded-lg p-1.5 text-zinc-500 transition hover:bg-white hover:text-zinc-900 hover:shadow-2xs dark:text-zinc-400 dark:hover:bg-zinc-800 dark:hover:text-zinc-100"
                      >
                        <CopyPlus className="h-3.5 w-3.5" />
                      </button>
                    )}
                    {onDeletePost && (
                      <button
                        type="button"
                        onClick={() => onDeletePost(post)}
                        title="Eliminar publicación"
                        className="rounded-lg p-1.5 text-zinc-500 transition hover:bg-rose-50 hover:text-rose-600 dark:text-zinc-400 dark:hover:bg-rose-500/15 dark:hover:text-rose-400"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    )}
                  </div>
                )}

                {mode === 'manager' && (
                  <span className="mx-1 hidden h-4 w-px bg-zinc-200/90 dark:bg-zinc-800 lg:inline-block" />
                )}

                <button
                  type="button"
                  onClick={onClose}
                  className="hidden rounded-xl p-1.5 text-zinc-400 transition hover:bg-zinc-100 hover:text-zinc-900 dark:hover:bg-zinc-800 dark:hover:text-zinc-100 lg:inline-flex"
                  aria-label="Cerrar"
                >
                  <X className="h-4.5 w-4.5" />
                </button>
              </div>
            </div>

            {/* Scrollable Editorial Body */}
            <div className="space-y-5 px-4 py-4 sm:px-6 sm:py-5 lg:flex-1 lg:overflow-y-auto lg:space-y-6">
              {/* Editorial Post Header: Title-first + Calm Metadata Spec Strip */}
              <div>
                <h2 className="font-display text-[19px] font-bold leading-snug tracking-tight text-zinc-950 dark:text-zinc-50">
                  {post.title}
                </h2>

                {/* Structured metadata spec row (no noisy pill soup) */}
                <div className="mt-2.5 flex flex-wrap items-center gap-x-3 gap-y-1.5 text-xs text-zinc-500 dark:text-zinc-400">
                  <span className="inline-flex items-center gap-1.5 font-medium text-zinc-700 dark:text-zinc-300">
                    <Calendar className="h-3.5 w-3.5 text-zinc-400" />
                    {formatEditorialDate(post.scheduled_date)}
                  </span>
                  <span className="text-zinc-300 dark:text-zinc-700">·</span>
                  <span className="inline-flex items-center gap-1 font-mono-num">
                    <Clock className="h-3.5 w-3.5 text-zinc-400" />
                    {post.scheduled_time} hrs
                  </span>
                  <span className="text-zinc-300 dark:text-zinc-700">·</span>
                  <span className="inline-flex items-center gap-1">
                    <FormatIcon className="h-3.5 w-3.5 text-zinc-400" />
                    {FORMAT_LABELS[post.format]}
                    {hasCarousel && (
                      <span className="font-mono-num text-zinc-400">({slides.length})</span>
                    )}
                  </span>
                  {post.pillar && (
                    <>
                      <span className="text-zinc-300 dark:text-zinc-700">·</span>
                      <span className="rounded-md bg-zinc-100/90 px-2 py-0.5 text-[11px] font-medium text-zinc-600 dark:bg-zinc-800/80 dark:text-zinc-300">
                        {post.pillar}
                      </span>
                    </>
                  )}
                </div>

                {/* Clean Channels Row */}
                <div className="mt-3 flex flex-wrap items-center gap-1.5">
                  <span className="mr-1 text-[10.5px] font-semibold uppercase tracking-[0.08em] text-zinc-400 dark:text-zinc-500">
                    Canales
                  </span>
                  {postPlatforms.map((pl) => {
                    const cfg = PLATFORM_CONFIG[pl];
                    return (
                      <span
                        key={pl}
                        className="inline-flex items-center gap-1.5 rounded-full border border-zinc-200/75 bg-zinc-50/70 py-0.5 pr-2.5 pl-1 text-[11.5px] font-medium text-zinc-700 dark:border-zinc-800 dark:bg-zinc-900/70 dark:text-zinc-300"
                      >
                        <PlatformIcon platform={pl} className="h-3.5 w-3.5" />
                        {cfg.label}
                      </span>
                    );
                  })}
                </div>
              </div>

              {/* Decision / Approval Card */}
              <div className="rounded-2xl border border-zinc-200/75 bg-zinc-50/60 p-4 dark:border-zinc-800/80 dark:bg-zinc-900/45">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="text-[11px] font-semibold uppercase tracking-[0.1em] text-zinc-400 dark:text-zinc-500">
                    {mode === 'client' ? 'Tu aprobación' : 'Estado editorial'}
                  </p>
                  <span className="inline-flex items-center gap-1.5 text-[11.5px] font-medium text-zinc-600 dark:text-zinc-300">
                    {updatedByName && (
                      <span className="inline-flex h-4 w-4 items-center justify-center rounded-full bg-zinc-200/90 text-[8.5px] font-bold text-zinc-700 dark:bg-zinc-700 dark:text-zinc-200">
                        {formatUserIdentity(post.status_updated_by ?? '').initials}
                      </span>
                    )}
                    {statusSummary}
                  </span>
                </div>

                <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      disabled={busy || post.status === 'approved'}
                      onClick={handleApprove}
                      className={`btn-tactile inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-semibold transition ${post.status === 'approved'
                          ? 'cursor-default border border-emerald-200/80 bg-emerald-50 text-emerald-700 dark:border-emerald-500/25 dark:bg-emerald-500/15 dark:text-emerald-300'
                          : 'bg-emerald-600 text-white shadow-xs hover:bg-emerald-700'
                        }`}
                    >
                      <CheckCircle2 className="h-3.5 w-3.5" />
                      {post.status === 'approved' ? 'Aprobada' : 'Aprobar pieza'}
                    </button>

                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => {
                        setRequestingChanges(true);
                        setTimeout(() => commentInputRef.current?.focus(), 40);
                      }}
                      className="btn-tactile inline-flex items-center gap-1.5 rounded-xl border border-zinc-200/90 bg-white px-3.5 py-2 text-xs font-semibold text-zinc-700 shadow-2xs transition hover:border-rose-200 hover:bg-rose-50/70 hover:text-rose-700 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-200 dark:hover:border-rose-500/35 dark:hover:bg-rose-500/10 dark:hover:text-rose-300"
                    >
                      <MessageSquareWarning className="h-3.5 w-3.5 text-rose-500" />
                      Solicitar cambios
                    </button>

                    {mode === 'manager' && onToggleHidden && (
                      <button
                        type="button"
                        disabled={busy}
                        onClick={async () => {
                          setBusy(true);
                          try {
                            await onToggleHidden(post, !post.hidden_from_client);
                          } finally {
                            setBusy(false);
                          }
                        }}
                        title={
                          post.hidden_from_client
                            ? 'Hacer visible para el cliente'
                            : 'Ocultar al cliente'
                        }
                        className={`btn-tactile inline-flex items-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-semibold transition ${
                          post.hidden_from_client
                            ? 'border-zinc-900 bg-zinc-900 text-white hover:bg-zinc-800 dark:border-white dark:bg-white dark:text-zinc-900'
                            : 'border-zinc-200/90 bg-white text-zinc-600 hover:bg-zinc-100 hover:text-zinc-900 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-300 dark:hover:bg-zinc-800'
                        }`}
                      >
                        {post.hidden_from_client ? (
                          <>
                            <EyeOff className="h-3.5 w-3.5" />
                            Oculta al cliente
                          </>
                        ) : (
                          <>
                            <Eye className="h-3.5 w-3.5" />
                            Ocultar al cliente
                          </>
                        )}
                      </button>
                    )}

                    {((mode === 'manager' && post.status !== 'pending') ||
                      (mode === 'client' &&
                        (post.status === 'approved' || post.status === 'changes_requested'))) && (
                        <button
                          type="button"
                          disabled={busy}
                          onClick={async () => {
                            setBusy(true);
                            try {
                              await onStatusChange(post.id, 'pending');
                              setRequestingChanges(false);
                            } finally {
                              setBusy(false);
                            }
                          }}
                          title="Volver esta pieza a Pendiente de revisión"
                          className="btn-tactile inline-flex items-center gap-1.5 rounded-xl border border-zinc-200/85 bg-white px-3 py-2 text-xs font-medium text-zinc-600 transition hover:border-amber-300 hover:bg-amber-50/60 hover:text-amber-800 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-300 dark:hover:border-amber-500/35 dark:hover:text-amber-300"
                        >
                          <RotateCcw className="h-3.5 w-3.5" />
                          Volver a pendiente
                        </button>
                      )}
                  </div>

                  {mode === 'manager' && post.status !== 'published' && (
                    <div className="flex flex-wrap items-center gap-1.5">
                      <button
                        type="button"
                        disabled={busy}
                        onClick={async () => {
                          setBusy(true);
                          try {
                            await onStatusChange(post.id, 'published');
                          } finally {
                            setBusy(false);
                          }
                        }}
                        className="btn-tactile inline-flex items-center gap-1.5 rounded-xl border border-zinc-200/85 bg-white px-3 py-2 text-xs font-semibold text-zinc-700 transition hover:border-indigo-300 hover:bg-indigo-50/60 hover:text-indigo-700 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-200 dark:hover:border-indigo-500/35 dark:hover:text-indigo-300"
                      >
                        <Send className="h-3.5 w-3.5 text-indigo-500" />
                        Marcar publicada
                      </button>
                    </div>
                  )}
                </div>

                {/* Direct / Automatic Social Publishing Status & Controls */}
                {(() => {
                  const connectedSet = new Set(client.connected_platforms ?? []);
                  const connectedTargets = postPlatforms.filter((pl) => connectedSet.has(pl));
                  const pubs = post.publications ?? [];
                  const publishedSet = new Set(
                    pubs.filter((p) => p.status === 'published').map((p) => p.platform)
                  );
                  const hasUnpublishedConnected = connectedTargets.some((pl) => !publishedSet.has(pl));
                  const showScheduledCue =
                    post.status === 'approved' &&
                    post.auto_publish !== false &&
                    hasUnpublishedConnected;

                  if (!showScheduledCue && pubs.length === 0 && !(mode === 'manager' && onPublishNow && hasUnpublishedConnected)) {
                    return null;
                  }

                  return (
                    <div className="mt-3.5 space-y-2.5 border-t border-zinc-200/70 pt-3 dark:border-zinc-800">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        {showScheduledCue ? (
                          <span className="inline-flex items-center gap-1.5 text-[11.5px] font-medium text-indigo-700 dark:text-indigo-300">
                            <Radio className="h-3.5 w-3.5 shrink-0" />
                            Programada · Saldrá sola el {formatEditorialDate(post.scheduled_date)} a las{' '}
                            {post.scheduled_time} hrs (Chile)
                          </span>
                        ) : pubs.some((p) => p.status === 'published') ? (
                          <span className="inline-flex items-center gap-1.5 text-[11.5px] font-medium text-emerald-700 dark:text-emerald-300">
                            <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
                            Publicación directa en redes
                          </span>
                        ) : (
                          <span className="text-[11px] font-medium text-zinc-500 dark:text-zinc-400">
                            Redes conectadas listas para publicar
                          </span>
                        )}

                        {mode === 'manager' && onPublishNow && hasUnpublishedConnected && (
                          <button
                            type="button"
                            disabled={publishingNow || busy}
                            onClick={async () => {
                              setPublishingNow(true);
                              try {
                                await onPublishNow(post.id);
                              } finally {
                                setPublishingNow(false);
                              }
                            }}
                            className="btn-tactile inline-flex items-center gap-1.5 rounded-xl bg-zinc-900 px-3.5 py-1.5 text-[11.5px] font-semibold text-white shadow-2xs hover:bg-zinc-800 disabled:opacity-50 dark:bg-white dark:text-zinc-900 dark:hover:bg-zinc-200"
                          >
                            {publishingNow ? (
                              <Loader2 className="h-3.5 w-3.5 animate-spin" />
                            ) : (
                              <Send className="h-3.5 w-3.5" />
                            )}
                            {publishingNow ? 'Publicando...' : 'Publicar ahora en RRSS'}
                          </button>
                        )}
                      </div>

                      {pubs.length > 0 && (
                        <div className="space-y-1.5">
                          {pubs.map((pub) => {
                            const cfg = PLATFORM_CONFIG[pub.platform];
                            return (
                              <div
                                key={pub.id}
                                className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-zinc-200/75 bg-white px-3 py-2 text-xs dark:border-zinc-800 dark:bg-zinc-900/70"
                              >
                                <div className="flex min-w-0 items-center gap-2">
                                  <PlatformIcon platform={pub.platform} className="h-4 w-4" />
                                  <span className="font-semibold text-zinc-800 dark:text-zinc-200">
                                    {cfg?.label ?? pub.platform}
                                  </span>
                                  {pub.status === 'published' && (
                                    <span className="rounded-full bg-emerald-50 px-2 py-0.5 text-[10px] font-semibold text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300">
                                      Publicada
                                    </span>
                                  )}
                                  {pub.status === 'failed' && (
                                    <span className="inline-flex items-center gap-1 rounded-full bg-rose-50 px-2 py-0.5 text-[10px] font-semibold text-rose-700 dark:bg-rose-500/15 dark:text-rose-300">
                                      <AlertCircle className="h-3 w-3" />
                                      Error
                                    </span>
                                  )}
                                </div>

                                <div className="flex items-center gap-2">
                                  {pub.status === 'published' && pub.permalink && (
                                    <a
                                      href={pub.permalink}
                                      target="_blank"
                                      rel="noreferrer"
                                      className="inline-flex items-center gap-1 text-[11px] font-semibold text-indigo-600 hover:underline dark:text-indigo-400"
                                    >
                                      Ver publicación
                                      <ExternalLink className="h-3 w-3" />
                                    </a>
                                  )}
                                  {mode === 'manager' && onResetPublication && (
                                    <button
                                      type="button"
                                      disabled={publishingNow}
                                      onClick={async () => {
                                        setPublishingNow(true);
                                        try {
                                          await onResetPublication(post.id, pub.platform);
                                        } finally {
                                          setPublishingNow(false);
                                        }
                                      }}
                                      title="Limpiar registro para volver a publicar en esta red"
                                      className="inline-flex items-center gap-1 rounded-lg px-1.5 py-1 text-[11px] font-medium text-zinc-400 transition hover:bg-zinc-100 hover:text-rose-600 dark:hover:bg-zinc-800 dark:hover:text-rose-400"
                                    >
                                      <X className="h-3 w-3" />
                                    </button>
                                  )}
                                  {mode === 'manager' && pub.status === 'failed' && onPublishNow && (
                                    <button
                                      type="button"
                                      disabled={publishingNow}
                                      onClick={async () => {
                                        setPublishingNow(true);
                                        try {
                                          await onPublishNow(post.id, [pub.platform]);
                                        } finally {
                                          setPublishingNow(false);
                                        }
                                      }}
                                      className="inline-flex items-center gap-1 rounded-lg bg-zinc-100 px-2 py-1 text-[11px] font-semibold text-zinc-700 hover:bg-zinc-200 dark:bg-zinc-800 dark:text-zinc-200"
                                    >
                                      <RefreshCw className="h-3 w-3" />
                                      Reintentar
                                    </button>
                                  )}
                                </div>

                                {mode === 'manager' && pub.status === 'failed' && pub.error_message && (
                                  <p className="w-full text-[11px] text-rose-600 dark:text-rose-400">
                                    {pub.error_message}
                                  </p>
                                )}
                              </div>
                            );
                          })}
                        </div>
                      )}
                    </div>
                  );
                })()}
              </div>

              {/* Copy Section */}
              <div>
                <div className="mb-2 flex items-center justify-between">
                  <h3 className="text-[11px] font-semibold uppercase tracking-[0.1em] text-zinc-400 dark:text-zinc-500">
                    Copy de la publicación
                  </h3>
                  {hasCopyOrHashtags && (
                    <button
                      type="button"
                      onClick={handleCopyCaption}
                      className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-[11.5px] font-medium text-zinc-500 transition hover:bg-zinc-100 hover:text-zinc-900 dark:text-zinc-400 dark:hover:bg-zinc-800 dark:hover:text-zinc-100"
                    >
                      {copied ? (
                        <>
                          <Check className="h-3.5 w-3.5 text-emerald-500" />
                          <span className="text-emerald-600 dark:text-emerald-400">Copiado</span>
                        </>
                      ) : (
                        <>
                          <Copy className="h-3.5 w-3.5" />
                          Copiar texto
                        </>
                      )}
                    </button>
                  )}
                </div>

                <div className="rounded-2xl border border-zinc-200/75 bg-white p-4 dark:border-zinc-800/80 dark:bg-zinc-900/40">
                  {post.copy?.trim() ? (
                    <p className="whitespace-pre-line text-[13.5px] leading-[1.65] text-zinc-800 dark:text-zinc-200">
                      {post.copy}
                    </p>
                  ) : (
                    <p className="text-[13px] italic text-zinc-400 dark:text-zinc-500">
                      Sin copy redactado aún.
                    </p>
                  )}

                  {post.hashtags?.trim() && (
                    <p className="mt-3 border-t border-zinc-100 pt-2.5 text-xs font-medium leading-relaxed text-indigo-600/90 dark:border-zinc-800/80 dark:text-indigo-400">
                      {post.hashtags}
                    </p>
                  )}
                </div>
              </div>

              {/* Observations Thread */}
              <div>
                <div className="mb-2.5 flex items-center gap-2">
                  <h3 className="text-[11px] font-semibold uppercase tracking-[0.1em] text-zinc-400 dark:text-zinc-500">
                    Observaciones
                  </h3>
                  <span className="font-mono-num inline-flex h-4.5 min-w-4.5 items-center justify-center rounded-full bg-zinc-100 px-1.5 text-[10.5px] font-semibold text-zinc-500 dark:bg-zinc-800 dark:text-zinc-400">
                    {post.comments.length}
                  </span>
                </div>

                {post.comments.length === 0 ? (
                  <div className="flex items-center gap-2.5 rounded-2xl bg-zinc-50/80 px-4 py-3 text-xs text-zinc-500 dark:bg-zinc-900/40 dark:text-zinc-400">
                    <MessageSquare className="h-3.5 w-3.5 shrink-0 text-zinc-400" />
                    <span>
                      Sin observaciones aún. Usa el recuadro inferior para comentar o citar una lámina.
                    </span>
                  </div>
                ) : (
                  <div className="space-y-2.5">
                    {post.comments.map((c) => {
                      const isMgr = c.author_role === 'manager';
                      const authorId = formatUserIdentity(c.author_name, c.author_title);
                      const isOwner = Boolean(c.author_user_id) && c.author_user_id === currentUser.id;
                      const canModify = currentUser.global_role === 'admin' || isOwner;
                      const isEditing = editingCommentId === c.id;
                      const isConfirmingDelete = confirmDeleteCommentId === c.id;

                      return (
                        <div
                          key={c.id}
                          className={`group/comment rounded-2xl border p-3.5 transition ${c.resolved
                              ? 'border-zinc-200/60 bg-zinc-50/50 opacity-70 dark:border-zinc-800/60 dark:bg-zinc-900/30'
                              : isMgr
                                ? 'border-zinc-200/80 bg-zinc-50/70 dark:border-zinc-800 dark:bg-zinc-900/70'
                                : 'border-zinc-200/80 bg-white dark:border-zinc-800 dark:bg-zinc-900/50'
                            }`}
                        >
                          <div className="flex items-center justify-between gap-2">
                            <div className="flex min-w-0 items-center gap-2">
                              {isMgr ? (
                                <span className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-zinc-900 text-[10px] font-bold text-white dark:bg-white dark:text-zinc-900">
                                  {authorId.initials}
                                </span>
                              ) : (
                                <ClientLogo client={client} variant="compact" />
                              )}
                              <span className="truncate text-xs font-semibold text-zinc-900 dark:text-zinc-100">
                                {authorId.displayName}
                              </span>
                              {authorId.displayTitle && (
                                <span className="hidden truncate text-[11px] text-zinc-400 sm:inline">
                                  · {authorId.displayTitle}
                                </span>
                              )}
                              <span className="shrink-0 rounded-md bg-zinc-100 px-1.5 py-0.5 text-[10px] font-medium text-zinc-500 dark:bg-zinc-800 dark:text-zinc-400">
                                {isMgr ? 'Agencia' : 'Cliente'}
                              </span>
                            </div>

                            <div className="flex shrink-0 items-center gap-1.5">
                              <span className="text-[11px] text-zinc-400">
                                {formatRelativeTime(c.created_at)}
                              </span>

                              {canModify && !isEditing && !isConfirmingDelete && (
                                <div className="flex items-center gap-0.5 opacity-80 transition group-hover/comment:opacity-100">
                                  {onEditComment && (
                                    <button
                                      type="button"
                                      title="Editar comentario"
                                      onClick={() => {
                                        setConfirmDeleteCommentId(null);
                                        setEditingCommentId(c.id);
                                        setEditingCommentText(c.body);
                                      }}
                                      className="rounded-lg p-1 text-zinc-400 transition hover:bg-zinc-100 hover:text-zinc-800 dark:hover:bg-zinc-800 dark:hover:text-zinc-100"
                                    >
                                      <Pencil className="h-3 w-3" />
                                    </button>
                                  )}
                                  {onDeleteComment && (
                                    <button
                                      type="button"
                                      title="Eliminar comentario"
                                      onClick={() => {
                                        setEditingCommentId(null);
                                        setConfirmDeleteCommentId(c.id);
                                      }}
                                      className="rounded-lg p-1 text-zinc-400 transition hover:bg-rose-50 hover:text-rose-600 dark:hover:bg-rose-500/15 dark:hover:text-rose-400"
                                    >
                                      <Trash2 className="h-3 w-3" />
                                    </button>
                                  )}
                                </div>
                              )}

                              {isConfirmingDelete && onDeleteComment && (
                                <div className="inline-flex items-center gap-1 rounded-lg border border-rose-200 bg-rose-50 px-2 py-0.5 text-[10.5px] dark:border-rose-500/30 dark:bg-rose-500/15">
                                  <span className="font-medium text-rose-700 dark:text-rose-300">
                                    ¿Eliminar?
                                  </span>
                                  <button
                                    type="button"
                                    disabled={commentActionBusy}
                                    onClick={async () => {
                                      setCommentActionBusy(true);
                                      try {
                                        await onDeleteComment(c.id);
                                        setConfirmDeleteCommentId(null);
                                      } finally {
                                        setCommentActionBusy(false);
                                      }
                                    }}
                                    className="rounded px-1.5 py-0.5 font-bold text-rose-700 hover:bg-rose-200/70 dark:text-rose-200 dark:hover:bg-rose-500/30"
                                  >
                                    Sí
                                  </button>
                                  <button
                                    type="button"
                                    disabled={commentActionBusy}
                                    onClick={() => setConfirmDeleteCommentId(null)}
                                    className="rounded px-1 py-0.5 font-medium text-zinc-500 hover:bg-white/70 dark:text-zinc-300"
                                  >
                                    No
                                  </button>
                                </div>
                              )}

                              {mode === 'manager' && onToggleResolveComment && !isConfirmingDelete && (
                                <button
                                  type="button"
                                  onClick={() => onToggleResolveComment(c.id, !c.resolved)}
                                  className={`inline-flex items-center gap-1 rounded-lg px-2 py-0.5 text-[11px] font-medium transition ${c.resolved
                                      ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-500/20 dark:text-emerald-300'
                                      : 'bg-zinc-100 text-zinc-600 hover:bg-emerald-50 hover:text-emerald-700 dark:bg-zinc-800 dark:text-zinc-300'
                                    }`}
                                >
                                  <CheckCheck className="h-3 w-3" />
                                  {c.resolved ? 'Resuelta' : 'Resolver'}
                                </button>
                              )}
                              {mode === 'client' && c.resolved && !isConfirmingDelete && (
                                <span className="inline-flex items-center gap-1 rounded-lg bg-emerald-50 px-2 py-0.5 text-[10.5px] font-semibold text-emerald-700 dark:bg-emerald-500/20 dark:text-emerald-300">
                                  <CheckCheck className="h-3 w-3" />
                                  Resuelta
                                </span>
                              )}
                            </div>
                          </div>

                          {isEditing && onEditComment ? (
                            <div className="mt-2.5 pl-8">
                              <textarea
                                rows={2}
                                autoFocus
                                value={editingCommentText}
                                onChange={(e) => setEditingCommentText(e.target.value)}
                                onKeyDown={async (e) => {
                                  if (e.key === 'Escape') {
                                    e.stopPropagation();
                                    setEditingCommentId(null);
                                  } else if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) {
                                    e.preventDefault();
                                    const clean = editingCommentText.trim();
                                    if (!clean || commentActionBusy) return;
                                    setCommentActionBusy(true);
                                    try {
                                      await onEditComment(c.id, clean);
                                      setEditingCommentId(null);
                                    } finally {
                                      setCommentActionBusy(false);
                                    }
                                  }
                                }}
                                className="w-full resize-none rounded-xl border border-zinc-300 bg-white px-3 py-2 text-[13px] text-zinc-900 outline-none focus:border-zinc-900 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-100 dark:focus:border-white"
                              />
                              <div className="mt-2 flex items-center justify-end gap-1.5">
                                <button
                                  type="button"
                                  disabled={commentActionBusy}
                                  onClick={() => setEditingCommentId(null)}
                                  className="rounded-lg px-2.5 py-1 text-[11.5px] font-medium text-zinc-500 hover:bg-zinc-100 hover:text-zinc-800 dark:text-zinc-400 dark:hover:bg-zinc-800"
                                >
                                  Cancelar
                                </button>
                                <button
                                  type="button"
                                  disabled={commentActionBusy || !editingCommentText.trim()}
                                  onClick={async () => {
                                    const clean = editingCommentText.trim();
                                    if (!clean) return;
                                    setCommentActionBusy(true);
                                    try {
                                      await onEditComment(c.id, clean);
                                      setEditingCommentId(null);
                                    } finally {
                                      setCommentActionBusy(false);
                                    }
                                  }}
                                  className="rounded-lg bg-zinc-900 px-3 py-1 text-[11.5px] font-semibold text-white transition hover:bg-zinc-800 disabled:opacity-40 dark:bg-white dark:text-zinc-900"
                                >
                                  Guardar
                                </button>
                              </div>
                            </div>
                          ) : (
                            <p className="mt-2 whitespace-pre-line pl-8 text-[13px] leading-relaxed text-zinc-700 dark:text-zinc-300">
                              {c.body}
                            </p>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>

            {/* Unified Sleek Feedback Composer */}
            <div className="shrink-0 border-t border-zinc-200/75 bg-zinc-50/55 px-6 py-3.5 dark:border-zinc-800/80 dark:bg-zinc-950/50">
              {requestingChanges && (
                <div className="mb-2.5 flex items-center justify-between rounded-xl border border-rose-200/70 bg-rose-50/90 px-3 py-2 text-xs font-medium text-rose-700 dark:border-rose-500/25 dark:bg-rose-500/15 dark:text-rose-300">
                  <span>Describe el ajuste y la pieza pasará a “Con observaciones”.</span>
                  <button
                    type="button"
                    onClick={() => setRequestingChanges(false)}
                    className="ml-2 font-semibold text-rose-600 hover:underline dark:text-rose-300"
                  >
                    Cancelar
                  </button>
                </div>
              )}

              <div className="mb-2 flex items-center gap-2 text-[11.5px] text-zinc-500 dark:text-zinc-400">
                <span className="inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-zinc-900 text-[9px] font-bold text-white dark:bg-white dark:text-zinc-900">
                  {currentIdentity.initials}
                </span>
                <span className="truncate font-semibold text-zinc-800 dark:text-zinc-200">
                  {currentIdentity.displayName}
                </span>
                {currentIdentity.displayTitle && (
                  <span className="truncate text-zinc-400">· {currentIdentity.displayTitle}</span>
                )}
              </div>

              <div className="overflow-hidden rounded-2xl border border-zinc-200/90 bg-white shadow-2xs transition focus-within:border-zinc-400 focus-within:ring-2 focus-within:ring-zinc-900/5 dark:border-zinc-800 dark:bg-zinc-900 dark:focus-within:border-zinc-600 dark:focus-within:ring-white/5">
                <textarea
                  ref={commentInputRef}
                  rows={2}
                  value={commentText}
                  onChange={(e) => setCommentText(e.target.value)}
                  placeholder={
                    requestingChanges
                      ? 'Ej: En la lámina 2 cambiar el logo superior por la versión nueva...'
                      : 'Escribe una observación, sugerencia de copy o comentario...'
                  }
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) {
                      e.preventDefault();
                      handleSendComment(requestingChanges);
                    }
                  }}
                  className="w-full resize-none bg-transparent px-3.5 pt-3 pb-1.5 text-[13.5px] text-zinc-900 outline-none placeholder:text-zinc-400 dark:text-zinc-100"
                />

                <div className="flex items-center justify-between gap-2 px-3 pt-1 pb-2.5">
                  <div>
                    {hasCarousel ? (
                      <button
                        type="button"
                        onClick={handleTagCurrentSlide}
                        className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-200/80 bg-zinc-50 px-2.5 py-1 text-[11px] font-medium text-zinc-600 transition hover:border-zinc-300 hover:bg-zinc-100 hover:text-zinc-900 dark:border-zinc-800 dark:bg-zinc-800/70 dark:text-zinc-300 dark:hover:text-white"
                      >
                        <Layers className="h-3 w-3 text-indigo-500" />
                        Citar lámina {slideIndex + 1}/{slides.length}
                      </button>
                    ) : (
                      <span className="text-[10.5px] text-zinc-400">Ctrl + Enter para enviar</span>
                    )}
                  </div>

                  <button
                    type="button"
                    disabled={busy || !commentText.trim()}
                    onClick={() => handleSendComment(requestingChanges)}
                    className={`btn-tactile inline-flex items-center gap-1.5 rounded-xl px-3.5 py-1.5 text-xs font-semibold text-white shadow-2xs transition disabled:opacity-40 ${requestingChanges
                        ? 'bg-rose-600 hover:bg-rose-700'
                        : 'bg-zinc-900 hover:bg-zinc-800 dark:bg-white dark:text-zinc-900 dark:hover:bg-zinc-200'
                      }`}
                  >
                    <Send className="h-3.5 w-3.5" />
                    {requestingChanges ? 'Pedir cambios' : 'Enviar'}
                  </button>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Floating Right Navigation Arrow (Desktop) */}
      <div className="hidden w-11 shrink-0 items-center justify-center lg:flex">
        {onNextPost && (
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onNextPost();
            }}
            title="Siguiente publicación (→)"
            aria-label="Siguiente publicación"
            className="flex h-11 w-11 items-center justify-center rounded-full border border-white/20 bg-white/90 text-zinc-700 shadow-lg backdrop-blur-md transition-all duration-150 hover:scale-105 hover:bg-white hover:text-zinc-950 active:scale-95 dark:border-zinc-700/80 dark:bg-zinc-900/90 dark:text-zinc-200 dark:hover:bg-zinc-800 dark:hover:text-white"
          >
            <ChevronRight className="h-5 w-5" />
          </button>
        )}
      </div>
    </div>
  );
}
