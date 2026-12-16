import { useMemo, useState } from 'react';
import {
  Check,
  MessageCircle,
  ArrowUpRight,
  Layers,
  Calendar,
  Trash2,
  X,
  Loader2,
} from 'lucide-react';
import type { PostItem } from '../types';
import {
  FORMAT_LABELS,
  PLATFORM_CONFIG,
  formatEditorialDate,
  formatUserIdentity,
} from '../lib/format';
import { PlatformIcon, StatusPill } from './Badges';
import { MediaRenderer } from './MediaRenderer';

interface EditorialTableProps {
  posts: PostItem[];
  onSelectPost: (post: PostItem) => void;
  onQuickApprove?: (post: PostItem) => void;
  onBulkApprove?: (postIds: string[]) => Promise<void>;
  onBulkReschedule?: (postIds: string[], targetDate: string) => Promise<void>;
  onBulkDelete?: (postIds: string[]) => Promise<void>;
}

export function EditorialTable({
  posts,
  onSelectPost,
  onQuickApprove,
  onBulkApprove,
  onBulkReschedule,
  onBulkDelete,
}: EditorialTableProps) {
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [bulkDate, setBulkDate] = useState('');
  const [showBulkDate, setShowBulkDate] = useState(false);
  const [bulkBusy, setBulkBusy] = useState(false);

  const canBulkSelect = Boolean(onBulkApprove || onBulkReschedule || onBulkDelete);

  const visiblePosts = useMemo(() => {
    return posts.filter((p) => {
      if (dateFrom && p.scheduled_date < dateFrom) return false;
      if (dateTo && p.scheduled_date > dateTo) return false;
      return true;
    });
  }, [posts, dateFrom, dateTo]);

  const visibleIds = useMemo(() => visiblePosts.map((p) => p.id), [visiblePosts]);
  const activeSelectedIds = useMemo(
    () => selectedIds.filter((id) => visibleIds.includes(id)),
    [selectedIds, visibleIds]
  );
  const allVisibleSelected =
    visibleIds.length > 0 && activeSelectedIds.length === visibleIds.length;

  const toggleAll = () => {
    setSelectedIds(allVisibleSelected ? [] : visibleIds);
  };

  const toggleOne = (id: string) => {
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  };

  const runBulk = async (fn: () => Promise<void>) => {
    setBulkBusy(true);
    try {
      await fn();
      setSelectedIds([]);
      setShowBulkDate(false);
      setBulkDate('');
    } finally {
      setBulkBusy(false);
    }
  };

  if (posts.length === 0) {
    return (
      <div className="rounded-3xl border border-dashed border-zinc-300/90 bg-white/70 py-16 text-center dark:border-zinc-800 dark:bg-zinc-900/40">
        <p className="text-sm font-medium text-zinc-500 dark:text-zinc-400">
          No hay publicaciones en esta vista.
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-3">
      {/* Compact Date Range Filter Bar */}
      <div className="flex flex-wrap items-center justify-between gap-2 px-1">
        <span className="text-xs font-medium text-zinc-500 dark:text-zinc-400">
          Mostrando <strong className="text-zinc-800 dark:text-zinc-200">{visiblePosts.length}</strong>{' '}
          de {posts.length} publicaci{posts.length === 1 ? 'ón' : 'ones'}
        </span>

        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex items-center gap-1.5 rounded-xl border border-zinc-200/90 bg-white px-2.5 py-1.5 text-xs dark:border-zinc-800 dark:bg-zinc-900">
            <Calendar className="h-3.5 w-3.5 text-zinc-400" />
            <input
              type="date"
              value={dateFrom}
              onChange={(e) => setDateFrom(e.target.value)}
              aria-label="Desde fecha"
              className="bg-transparent font-mono-num text-[11px] text-zinc-700 outline-none dark:text-zinc-200"
            />
            <span className="text-zinc-300 dark:text-zinc-600">—</span>
            <input
              type="date"
              value={dateTo}
              onChange={(e) => setDateTo(e.target.value)}
              aria-label="Hasta fecha"
              className="bg-transparent font-mono-num text-[11px] text-zinc-700 outline-none dark:text-zinc-200"
            />
          </div>
          {(dateFrom || dateTo) && (
            <button
              type="button"
              onClick={() => {
                setDateFrom('');
                setDateTo('');
              }}
              className="rounded-lg px-2 py-1 text-[11px] font-semibold text-zinc-500 hover:bg-zinc-100 hover:text-zinc-900 dark:hover:bg-zinc-800 dark:hover:text-zinc-200"
            >
              Limpiar fechas
            </button>
          )}
        </div>
      </div>

      {/* Table Surface */}
      <div className="surface-card overflow-hidden rounded-3xl">
        <div className="overflow-x-auto">
          <table className="w-full min-w-[840px] border-collapse text-left">
            <thead>
              <tr className="border-b border-zinc-200/75 bg-zinc-50/75 text-[10.5px] font-semibold uppercase tracking-[0.11em] text-zinc-400 dark:border-zinc-800/80 dark:bg-zinc-900/50 dark:text-zinc-500">
                {canBulkSelect && (
                  <th className="w-10 py-3.5 pr-2 pl-5">
                    <input
                      type="checkbox"
                      checked={allVisibleSelected}
                      onChange={toggleAll}
                      aria-label="Seleccionar todas"
                      className="h-4 w-4 cursor-pointer rounded border-zinc-300 accent-zinc-900 dark:accent-white"
                    />
                  </th>
                )}
                <th className={canBulkSelect ? 'px-3 py-3.5' : 'px-5 py-3.5'}>Fecha</th>
                <th className="px-4 py-3.5">Pieza</th>
                <th className="px-4 py-3.5">Contenido &amp; Copy</th>
                <th className="px-4 py-3.5">Canales</th>
                <th className="px-4 py-3.5">Estado</th>
                <th className="px-4 py-3.5">Notas</th>
                <th className="px-5 py-3.5 text-right">Acciones</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-zinc-100 dark:divide-zinc-800/70">
              {visiblePosts.map((post) => {
                const latestComment = post.comments[post.comments.length - 1];
                const unresolvedCount = post.comments.filter((c) => !c.resolved).length;
                const postPlatforms =
                  post.platforms && post.platforms.length > 0 ? post.platforms : [post.platform];
                const slideCount = post.media_urls?.length ?? 0;
                const platformNames = postPlatforms
                  .map((pl) => PLATFORM_CONFIG[pl]?.label ?? pl)
                  .join(', ');
                const isSelected = activeSelectedIds.includes(post.id);

                return (
                  <tr
                    key={post.id}
                    onClick={() => onSelectPost(post)}
                    className={`group cursor-pointer transition-colors ${
                      isSelected
                        ? 'bg-zinc-100/80 dark:bg-zinc-800/50'
                        : 'hover:bg-zinc-50/85 dark:hover:bg-zinc-900/50'
                    }`}
                  >
                    {canBulkSelect && (
                      <td
                        className="py-3.5 pr-2 pl-5 align-middle"
                        onClick={(e) => e.stopPropagation()}
                      >
                        <input
                          type="checkbox"
                          checked={isSelected}
                          onChange={() => toggleOne(post.id)}
                          aria-label={`Seleccionar ${post.title}`}
                          className="h-4 w-4 cursor-pointer rounded border-zinc-300 accent-zinc-900 dark:accent-white"
                        />
                      </td>
                    )}

                    <td
                      className={`${canBulkSelect ? 'px-3' : 'px-5'} py-3.5 align-middle whitespace-nowrap`}
                    >
                      <div className="text-xs font-semibold text-zinc-900 dark:text-zinc-100">
                        {formatEditorialDate(post.scheduled_date)}
                      </div>
                      <div className="mt-0.5 font-mono-num text-[11px] text-zinc-400">
                        {post.scheduled_time} hrs
                      </div>
                    </td>

                    <td className="px-4 py-3.5 align-middle">
                      <div className="relative h-14 w-12 overflow-hidden rounded-xl border border-zinc-200/80 bg-zinc-100 dark:border-zinc-800 dark:bg-zinc-900">
                        {post.image_url ? (
                          <MediaRenderer
                            src={post.image_url}
                            alt={post.title}
                            className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-105"
                          />
                        ) : (
                          <div className="flex h-full items-center justify-center text-[10px] text-zinc-400">
                            —
                          </div>
                        )}
                        {slideCount > 1 && (
                          <span className="absolute right-0.5 bottom-0.5 inline-flex items-center gap-0.5 rounded bg-black/75 px-1 font-mono-num text-[9px] font-bold text-white">
                            <Layers className="h-2 w-2" />
                            {slideCount}
                          </span>
                        )}
                      </div>
                    </td>

                    <td className="max-w-md px-4 py-3.5 align-middle">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-display text-[13.5px] font-bold tracking-tight text-zinc-900 dark:text-zinc-100">
                          {post.title}
                        </span>
                        {post.pillar && (
                          <span className="rounded-md bg-zinc-100 px-1.5 py-0.5 text-[10px] font-medium text-zinc-500 dark:bg-zinc-800 dark:text-zinc-400">
                            {post.pillar}
                          </span>
                        )}
                      </div>
                      {post.copy?.trim() ? (
                        <p className="mt-1 line-clamp-2 text-xs leading-relaxed text-zinc-500 dark:text-zinc-400">
                          {post.copy}
                        </p>
                      ) : (
                        <p className="mt-1 text-xs italic text-zinc-400 dark:text-zinc-500">
                          Sin copy redactado aún
                        </p>
                      )}
                    </td>

                    <td className="px-4 py-3.5 align-middle whitespace-nowrap">
                      <div className="flex flex-col items-start gap-1.5">
                        <div className="flex items-center gap-1.5" title={platformNames}>
                          <span className="flex items-center -space-x-1">
                            {postPlatforms.map((pl) => (
                              <PlatformIcon
                                key={pl}
                                platform={pl}
                                className="h-4.5 w-4.5 rounded-full ring-2 ring-white dark:ring-zinc-900"
                              />
                            ))}
                          </span>
                          {postPlatforms.length === 1 && (
                            <span className="text-xs font-medium text-zinc-700 dark:text-zinc-300">
                              {PLATFORM_CONFIG[postPlatforms[0]]?.label}
                            </span>
                          )}
                        </div>
                        <span className="text-[11px] text-zinc-400 dark:text-zinc-500">
                          {FORMAT_LABELS[post.format]}
                          {slideCount > 1 ? ` · ${slideCount} láminas` : ''}
                        </span>
                      </div>
                    </td>

                    <td className="px-4 py-3.5 align-middle whitespace-nowrap">
                      <div className="flex flex-col items-start gap-1">
                        <StatusPill status={post.status} />
                        {post.status_updated_by && (
                          <span className="text-[10.5px] text-zinc-400 dark:text-zinc-500">
                            por {formatUserIdentity(post.status_updated_by).displayName}
                          </span>
                        )}
                      </div>
                    </td>

                    <td className="max-w-[200px] px-4 py-3.5 align-middle">
                      {latestComment ? (
                        <div className="space-y-0.5">
                          <div className="flex items-center gap-1.5 text-xs">
                            <MessageCircle
                              className={`h-3.5 w-3.5 ${
                                unresolvedCount > 0 ? 'text-rose-500' : 'text-zinc-400'
                              }`}
                            />
                            <span
                              className={
                                unresolvedCount > 0
                                  ? 'font-semibold text-rose-600 dark:text-rose-400'
                                  : 'font-medium text-zinc-700 dark:text-zinc-300'
                              }
                            >
                              {post.comments.length} nota{post.comments.length > 1 ? 's' : ''}
                            </span>
                          </div>
                          <p className="line-clamp-1 text-[11.5px] text-zinc-500 dark:text-zinc-400">
                            “{latestComment.body}”
                          </p>
                        </div>
                      ) : (
                        <span className="text-xs text-zinc-400">—</span>
                      )}
                    </td>

                    <td
                      className="px-5 py-3.5 text-right align-middle whitespace-nowrap"
                      onClick={(e) => e.stopPropagation()}
                    >
                      <div className="inline-flex items-center gap-1.5">
                        {onQuickApprove && post.status !== 'approved' && post.status !== 'published' && (
                          <button
                            type="button"
                            onClick={() => onQuickApprove(post)}
                            title="Aprobar publicación en 1 clic"
                            className="btn-tactile inline-flex items-center gap-1 rounded-xl border border-emerald-200/90 bg-emerald-50/80 px-2.5 py-1.5 text-xs font-semibold text-emerald-700 transition hover:bg-emerald-100 dark:border-emerald-500/30 dark:bg-emerald-500/15 dark:text-emerald-300 dark:hover:bg-emerald-500/25"
                          >
                            <Check className="h-3.5 w-3.5" />
                            Aprobar
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => onSelectPost(post)}
                          className="btn-tactile inline-flex items-center gap-1 rounded-xl border border-zinc-200/90 bg-white px-2.5 py-1.5 text-xs font-semibold text-zinc-700 shadow-2xs transition hover:border-zinc-300 hover:bg-zinc-50 hover:text-zinc-950 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-200 dark:hover:bg-zinc-800"
                        >
                          Abrir
                          <ArrowUpRight className="h-3.5 w-3.5 text-zinc-400" />
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      {/* Floating Executive Bulk Action Bar */}
      {canBulkSelect && activeSelectedIds.length > 0 && (
        <div className="fixed bottom-5 left-1/2 z-40 flex -translate-x-1/2 flex-wrap items-center gap-2 rounded-2xl border border-zinc-800 bg-zinc-950/95 px-4 py-2.5 text-xs text-white shadow-2xl backdrop-blur-md">
          <span className="font-mono-num font-bold">
            {activeSelectedIds.length} seleccionada{activeSelectedIds.length === 1 ? '' : 's'}
          </span>

          <span className="h-4 w-px bg-zinc-700" />

          {onBulkApprove && (
            <button
              type="button"
              disabled={bulkBusy}
              onClick={() => runBulk(() => onBulkApprove(activeSelectedIds))}
              className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-3 py-1.5 font-semibold text-white transition hover:bg-emerald-500 disabled:opacity-50"
            >
              {bulkBusy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Check className="h-3.5 w-3.5" />}
              Aprobar
            </button>
          )}

          {onBulkReschedule && (
            showBulkDate ? (
              <div className="inline-flex items-center gap-1.5 rounded-xl bg-zinc-900 px-2 py-1">
                <input
                  type="date"
                  value={bulkDate}
                  onChange={(e) => setBulkDate(e.target.value)}
                  className="bg-transparent font-mono-num text-[11px] text-white outline-none"
                />
                <button
                  type="button"
                  disabled={bulkBusy || !bulkDate}
                  onClick={() => runBulk(() => onBulkReschedule(activeSelectedIds, bulkDate))}
                  className="rounded-lg bg-white px-2 py-1 text-[11px] font-bold text-zinc-900 disabled:opacity-40"
                >
                  Mover
                </button>
              </div>
            ) : (
              <button
                type="button"
                disabled={bulkBusy}
                onClick={() => setShowBulkDate(true)}
                className="inline-flex items-center gap-1.5 rounded-xl bg-zinc-800 px-3 py-1.5 font-semibold text-zinc-100 transition hover:bg-zinc-700 disabled:opacity-50"
              >
                <Calendar className="h-3.5 w-3.5" />
                Mover fecha
              </button>
            )
          )}

          {onBulkDelete && (
            <button
              type="button"
              disabled={bulkBusy}
              onClick={() => {
                if (
                  window.confirm(
                    `¿Eliminar ${activeSelectedIds.length} publicación(es) seleccionada(s)? Esta acción no se puede deshacer.`
                  )
                ) {
                  runBulk(() => onBulkDelete(activeSelectedIds));
                }
              }}
              className="inline-flex items-center gap-1.5 rounded-xl bg-rose-600/90 px-3 py-1.5 font-semibold text-white transition hover:bg-rose-500 disabled:opacity-50"
            >
              <Trash2 className="h-3.5 w-3.5" />
              Eliminar
            </button>
          )}

          <button
            type="button"
            onClick={() => {
              setSelectedIds([]);
              setShowBulkDate(false);
            }}
            aria-label="Limpiar selección"
            className="ml-1 rounded-lg p-1 text-zinc-400 hover:bg-zinc-800 hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      )}
    </div>
  );
}
