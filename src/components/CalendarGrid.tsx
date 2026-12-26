import { useEffect, useMemo, useState } from 'react';
import { Plus, MessageCircle, Layers, ChevronRight, EyeOff } from 'lucide-react';
import type { PostItem } from '../types';
import {
  PLATFORM_CONFIG,
  STATUS_CONFIG,
  WEEKDAYS_SHORT_ES,
  formatEditorialDate,
  parseISODate,
} from '../lib/format';
import { MediaRenderer } from './MediaRenderer';
import { PlatformIcon, StatusPill } from './Badges';

interface CalendarGridProps {
  year: number;
  month: number; // 1-12
  posts: PostItem[];
  isManager?: boolean;
  onSelectPost: (post: PostItem) => void;
  onQuickCreateDate?: (isoDate: string) => void;
  onDropFilesDate?: (isoDate: string, files: File[]) => void;
  onMovePostDate?: (post: PostItem, targetIsoDate: string) => Promise<void> | void;
}

export function CalendarGrid({
  year,
  month,
  posts,
  isManager = false,
  onSelectPost,
  onQuickCreateDate,
  onDropFilesDate,
  onMovePostDate,
}: CalendarGridProps) {
  const [selectedMobileDate, setSelectedMobileDate] = useState<string | null>(null);
  const [draggingPostId, setDraggingPostId] = useState<string | null>(null);
  const [dragOverDate, setDragOverDate] = useState<string | null>(null);

  const canDrag = isManager && Boolean(onMovePostDate);
  const canDropFiles = isManager && Boolean(onDropFilesDate);

  useEffect(() => {
    setSelectedMobileDate(null);
  }, [year, month]);

  const firstDay = new Date(year, month - 1, 1);
  const daysInMonth = new Date(year, month, 0).getDate();
  // Monday = 0 ... Sunday = 6
  const startOffset = (firstDay.getDay() + 6) % 7;

  const toISO = (d: Date) =>
    `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  const SHORT_MONTHS = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];

  const cells: Array<{
    day: number;
    isoDate: string;
    isOutsideMonth: boolean;
    outsideMonthLabel?: string;
  }> = [];

  for (let i = startOffset - 1; i >= 0; i--) {
    const d = new Date(year, month - 1, -i);
    cells.push({
      day: d.getDate(),
      isoDate: toISO(d),
      isOutsideMonth: true,
      outsideMonthLabel: SHORT_MONTHS[d.getMonth()],
    });
  }
  for (let d = 1; d <= daysInMonth; d++) {
    const isoDate = `${year}-${String(month).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
    cells.push({ day: d, isoDate, isOutsideMonth: false });
  }
  let nextDay = 1;
  while (cells.length % 7 !== 0) {
    const d = new Date(year, month, nextDay++);
    cells.push({
      day: d.getDate(),
      isoDate: toISO(d),
      isOutsideMonth: true,
      outsideMonthLabel: SHORT_MONTHS[d.getMonth()],
    });
  }

  const postsByDate = useMemo(() => {
    const map = new Map<string, PostItem[]>();
    for (const post of posts) {
      const list = map.get(post.scheduled_date) ?? [];
      list.push(post);
      map.set(post.scheduled_date, list);
    }
    return map;
  }, [posts]);

  const monthPostsSorted = useMemo(() => {
    return posts
      .filter((p) => {
        const { year: py, month: pm } = parseISODate(p.scheduled_date);
        return py === year && pm === month;
      })
      .sort((a, b) =>
        `${a.scheduled_date} ${a.scheduled_time}`.localeCompare(
          `${b.scheduled_date} ${b.scheduled_time}`
        )
      );
  }, [posts, year, month]);

  const mobileAgendaPosts = selectedMobileDate
    ? (postsByDate.get(selectedMobileDate) ?? [])
    : monthPostsSorted;

  const todayISO = new Date().toISOString().slice(0, 10);

  return (
    <>
      {/* ================================================================ */}
      {/* MOBILE COMPACT CALENDAR + AGENDA (< sm ONLY — Desktop untouched) */}
      {/* ================================================================ */}
      <div className="space-y-4 sm:hidden">
        <div className="surface-card overflow-hidden rounded-3xl p-3">
          {/* Compact 7-column weekday header */}
          <div className="mb-1.5 grid grid-cols-7">
            {WEEKDAYS_SHORT_ES.map((dayName) => (
              <div
                key={dayName}
                className="py-1 text-center text-[10px] font-semibold uppercase tracking-wider text-zinc-400 dark:text-zinc-500"
              >
                {dayName.slice(0, 2)}
              </div>
            ))}
          </div>

          {/* Compact 7-column tap grid */}
          <div className="grid grid-cols-7 gap-y-1">
            {cells.map((cell, idx) => {
              if (cell.isOutsideMonth) {
                return <div key={`m-empty-${idx}`} className="h-11" />;
              }
              const dayPosts = postsByDate.get(cell.isoDate) ?? [];
              const isToday = cell.isoDate === todayISO;
              const isSelected = selectedMobileDate === cell.isoDate;

              return (
                <button
                  key={`m-${cell.isoDate}`}
                  type="button"
                  onClick={() =>
                    setSelectedMobileDate((prev) => (prev === cell.isoDate ? null : cell.isoDate!))
                  }
                  className={`flex h-11 flex-col items-center justify-center rounded-xl transition ${
                    isSelected
                      ? 'bg-zinc-900 text-white shadow-xs dark:bg-white dark:text-zinc-900'
                      : isToday
                        ? 'bg-zinc-100 font-bold text-zinc-950 dark:bg-zinc-800 dark:text-white'
                        : 'text-zinc-700 hover:bg-zinc-100/80 dark:text-zinc-300 dark:hover:bg-zinc-800/60'
                  }`}
                >
                  <span className="font-mono-num text-xs font-semibold leading-none">
                    {cell.day}
                  </span>
                  <div className="mt-1.5 flex h-1.5 items-center justify-center gap-0.5">
                    {dayPosts.slice(0, 3).map((p) => (
                      <span
                        key={p.id}
                        className={`h-1.5 w-1.5 rounded-full ${
                          isSelected ? 'ring-1 ring-white/50 dark:ring-zinc-900/50' : ''
                        } ${STATUS_CONFIG[p.status].dot}`}
                      />
                    ))}
                  </div>
                </button>
              );
            })}
          </div>
        </div>

        {/* Selected Date / Month Agenda Header */}
        <div className="flex items-center justify-between gap-2 px-1">
          <div className="flex items-center gap-2 min-w-0">
            <h3 className="truncate font-display text-xs font-bold uppercase tracking-[0.08em] text-zinc-500 dark:text-zinc-400">
              {selectedMobileDate
                ? formatEditorialDate(selectedMobileDate)
                : `Agenda del mes (${monthPostsSorted.length})`}
            </h3>
            {selectedMobileDate && (
              <button
                type="button"
                onClick={() => setSelectedMobileDate(null)}
                className="shrink-0 rounded-lg bg-zinc-100 px-2 py-0.5 text-[11px] font-medium text-zinc-600 dark:bg-zinc-800 dark:text-zinc-300"
              >
                Ver todo
              </button>
            )}
          </div>

          {isManager && onQuickCreateDate && selectedMobileDate && (
            <button
              type="button"
              onClick={() => onQuickCreateDate(selectedMobileDate)}
              className="btn-tactile inline-flex shrink-0 items-center gap-1 rounded-xl bg-zinc-900 px-3 py-1.5 text-[11.5px] font-semibold text-white shadow-2xs dark:bg-white dark:text-zinc-900"
            >
              <Plus className="h-3.5 w-3.5" />
              Programar
            </button>
          )}
        </div>

        {/* Clean Mobile Agenda Cards */}
        {mobileAgendaPosts.length === 0 ? (
          <div className="surface-card rounded-2xl px-4 py-8 text-center">
            <p className="text-xs font-medium text-zinc-500 dark:text-zinc-400">
              {selectedMobileDate
                ? 'No hay publicaciones programadas para esta fecha.'
                : 'No hay publicaciones en este mes.'}
            </p>
            {isManager && onQuickCreateDate && selectedMobileDate && (
              <button
                type="button"
                onClick={() => onQuickCreateDate(selectedMobileDate)}
                className="btn-tactile mt-3 inline-flex items-center gap-1.5 rounded-xl bg-zinc-900 px-3.5 py-2 text-xs font-semibold text-white dark:bg-white dark:text-zinc-900"
              >
                <Plus className="h-3.5 w-3.5" />
                Agregar publicación aquí
              </button>
            )}
          </div>
        ) : (
          <div className="space-y-2.5">
            {mobileAgendaPosts.map((post) => {
              const postPlatforms =
                post.platforms && post.platforms.length > 0 ? post.platforms : [post.platform];
              const slideCount = post.media_urls?.length ?? 0;
              const openComments = post.comments.filter((c) => !c.resolved).length;

              return (
                <button
                  key={`m-card-${post.id}`}
                  type="button"
                  onClick={() => onSelectPost(post)}
                  className="surface-card flex w-full items-center gap-3 rounded-2xl p-2.5 text-left transition active:scale-[0.99]"
                >
                  {/* Crisp 4:5 Thumbnail */}
                  <div className="relative h-20 w-16 shrink-0 overflow-hidden rounded-xl border border-zinc-200/80 bg-zinc-100 dark:border-zinc-800 dark:bg-zinc-900">
                    {post.image_url ? (
                      <MediaRenderer
                        src={post.image_url}
                        alt={post.title}
                        className="h-full w-full object-cover"
                      />
                    ) : (
                      <div className="flex h-full items-center justify-center text-[10px] text-zinc-400">
                        Sin arte
                      </div>
                    )}
                    {slideCount > 1 && (
                      <span className="absolute right-1 bottom-1 inline-flex items-center gap-0.5 rounded bg-black/75 px-1 py-0.5 font-mono-num text-[9px] font-bold text-white">
                        <Layers className="h-2 w-2" />
                        {slideCount}
                      </span>
                    )}
                  </div>

                  {/* Card Info */}
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-mono-num text-[11px] font-medium text-zinc-500 dark:text-zinc-400">
                        {formatEditorialDate(post.scheduled_date)} · {post.scheduled_time}
                      </span>
                      <StatusPill status={post.status} compact />
                    </div>

                    <p className="mt-1 line-clamp-1 font-display text-[13.5px] font-bold text-zinc-900 dark:text-zinc-100">
                      {post.title}
                    </p>

                    <div className="mt-1.5 flex items-center justify-between gap-2">
                      <div className="flex items-center gap-1.5">
                        <span className="flex items-center -space-x-1">
                          {postPlatforms.slice(0, 4).map((pl) => (
                            <PlatformIcon
                              key={pl}
                              platform={pl}
                              className="h-3.5 w-3.5 rounded-full ring-1 ring-white dark:ring-zinc-900"
                            />
                          ))}
                        </span>
                        {post.pillar && (
                          <span className="rounded bg-zinc-100 px-1.5 py-0.5 text-[10px] font-medium text-zinc-500 dark:bg-zinc-800 dark:text-zinc-400">
                            {post.pillar}
                          </span>
                        )}
                      </div>

                      <div className="flex items-center gap-1.5">
                        {openComments > 0 && (
                          <span className="inline-flex items-center gap-0.5 text-[11px] font-semibold text-rose-500">
                            <MessageCircle className="h-3 w-3" />
                            {openComments}
                          </span>
                        )}
                        <ChevronRight className="h-4 w-4 text-zinc-300 dark:text-zinc-600" />
                      </div>
                    </div>
                  </div>
                </button>
              );
            })}
          </div>
        )}
      </div>

      {/* ================================================================ */}
      {/* DESKTOP & TABLET 7-COLUMN CALENDAR (sm: and up — 100% preserved) */}
      {/* ================================================================ */}
      <div className="surface-card hidden overflow-hidden rounded-3xl sm:block">
        {/* Weekday header */}
        <div className="grid grid-cols-7 border-b border-zinc-200/75 bg-zinc-50/75 dark:border-zinc-800/80 dark:bg-zinc-900/50">
          {WEEKDAYS_SHORT_ES.map((dayName) => (
            <div
              key={dayName}
              className="px-3 py-3 text-center text-[10.5px] font-semibold uppercase tracking-[0.12em] text-zinc-400 dark:text-zinc-500"
            >
              {dayName}
            </div>
          ))}
        </div>

        {/* Calendar days */}
        <div className="grid grid-cols-7">
          {cells.map((cell, idx) => {
            const dayPosts = cell.isoDate ? (postsByDate.get(cell.isoDate) ?? []) : [];
            const isToday = cell.isoDate === todayISO;
            const isWeekend = idx % 7 === 5 || idx % 7 === 6;
            const isClickableDay = isManager && Boolean(onQuickCreateDate) && Boolean(cell.isoDate);
            const isDropTarget = canDrag && Boolean(cell.isoDate) && dragOverDate === cell.isoDate;

            return (
              <div
                key={cell.isoDate ?? `empty-${idx}`}
                onClick={() => {
                  if (isClickableDay && cell.isoDate) {
                    onQuickCreateDate!(cell.isoDate);
                  }
                }}
                onDragOver={(e) => {
                  if (!cell.isoDate) return;
                  const hasFiles = e.dataTransfer.types.includes('Files');
                  if (hasFiles && canDropFiles) {
                    e.preventDefault();
                    e.dataTransfer.dropEffect = 'copy';
                    if (dragOverDate !== cell.isoDate) setDragOverDate(cell.isoDate);
                    return;
                  }
                  if (!canDrag) return;
                  e.preventDefault();
                  e.dataTransfer.dropEffect = 'move';
                  if (dragOverDate !== cell.isoDate) setDragOverDate(cell.isoDate);
                }}
                onDragLeave={(e) => {
                  if ((!canDrag && !canDropFiles) || !cell.isoDate) return;
                  if (!e.currentTarget.contains(e.relatedTarget as Node | null)) {
                    setDragOverDate((prev) => (prev === cell.isoDate ? null : prev));
                  }
                }}
                onDrop={(e) => {
                  if (!cell.isoDate) return;
                  const droppedFiles = e.dataTransfer.files
                    ? Array.from(e.dataTransfer.files).filter(
                        (f) => f.type.startsWith('image/') || f.type.startsWith('video/')
                      )
                    : [];
                  if (droppedFiles.length > 0 && canDropFiles && onDropFilesDate) {
                    e.preventDefault();
                    setDragOverDate(null);
                    setDraggingPostId(null);
                    onDropFilesDate(cell.isoDate, droppedFiles);
                    return;
                  }
                  if (!canDrag || !onMovePostDate) return;
                  e.preventDefault();
                  const postId = e.dataTransfer.getData('text/plain') || draggingPostId;
                  setDragOverDate(null);
                  setDraggingPostId(null);
                  if (!postId) return;
                  const dragged = posts.find((p) => p.id === postId);
                  if (dragged && dragged.scheduled_date !== cell.isoDate) {
                    onMovePostDate(dragged, cell.isoDate);
                  }
                }}
                className={`group relative flex min-h-[124px] flex-col border-b border-r border-zinc-200/55 p-2.5 transition-colors duration-200 dark:border-zinc-800/65 ${
                  isDropTarget
                    ? 'bg-indigo-50/75 ring-2 ring-inset ring-indigo-500/70 dark:bg-indigo-500/15 dark:ring-indigo-400/70'
                    : cell.isOutsideMonth
                      ? 'bg-zinc-50/60 hover:bg-zinc-100/60 dark:bg-zinc-950/35 dark:hover:bg-zinc-900/45'
                      : isWeekend
                        ? 'bg-zinc-50/30 hover:bg-zinc-100/55 dark:bg-zinc-900/15 dark:hover:bg-zinc-900/45'
                        : 'bg-white hover:bg-zinc-50/80 dark:bg-[#12141a] dark:hover:bg-zinc-900/45'
                } ${isClickableDay ? 'cursor-pointer' : ''}`}
              >
                <>
                    <div className="mb-2 flex items-center justify-between">
                      <span
                        className={`font-mono-num inline-flex items-center justify-center rounded-full text-[11.5px] font-medium transition-colors ${
                          isToday
                            ? 'brand-solid h-6 w-6 font-semibold shadow-xs'
                            : cell.isOutsideMonth
                              ? 'px-1 text-zinc-400/80 group-hover:text-zinc-700 dark:text-zinc-600 dark:group-hover:text-zinc-300'
                              : 'h-6 w-6 text-zinc-400 group-hover:text-zinc-900 dark:text-zinc-500 dark:group-hover:text-zinc-100'
                        }`}
                      >
                        {cell.isOutsideMonth ? `${cell.day} ${cell.outsideMonthLabel}` : cell.day}
                      </span>

                      {isDropTarget ? (
                        <span className="rounded-md bg-indigo-600 px-1.5 py-0.5 text-[9.5px] font-semibold text-white shadow-2xs">
                          Soltar aquí
                        </span>
                      ) : (
                        isClickableDay &&
                        dayPosts.length > 0 && (
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              onQuickCreateDate!(cell.isoDate!);
                            }}
                            title="Agregar otra publicación en esta fecha"
                            className="inline-flex items-center gap-0.5 rounded-lg bg-zinc-100 px-1.5 py-0.5 text-[10px] font-semibold text-zinc-600 opacity-0 transition-all duration-150 hover:bg-zinc-900 hover:text-white group-hover:opacity-100 dark:bg-zinc-800 dark:text-zinc-300 dark:hover:bg-white dark:hover:text-zinc-900"
                          >
                            <Plus className="h-3 w-3" />
                            Sumar
                          </button>
                        )
                      )}
                    </div>

                    {dayPosts.length === 0 && isClickableDay ? (
                      <div className="flex flex-1 items-center justify-center">
                        <span className="inline-flex translate-y-1 items-center gap-1 rounded-xl border border-dashed border-zinc-300/90 bg-white/90 px-2.5 py-1.5 text-[11px] font-medium text-zinc-500 opacity-0 shadow-2xs transition-all duration-200 group-hover:translate-y-0 group-hover:opacity-100 dark:border-zinc-700 dark:bg-zinc-900/90 dark:text-zinc-300">
                          <Plus className="h-3 w-3" />
                          Programar
                        </span>
                      </div>
                    ) : (
                      <div className="flex flex-col gap-2">
                        {dayPosts.map((post) => {
                          const statusCfg = STATUS_CONFIG[post.status];
                          const postPlatforms =
                            post.platforms && post.platforms.length > 0
                              ? post.platforms
                              : [post.platform];
                          const openComments = post.comments.filter((c) => !c.resolved).length;
                          const slideCount = post.media_urls?.length ?? 0;
                          const platformTooltip = postPlatforms
                            .map((pl) => PLATFORM_CONFIG[pl]?.label ?? pl)
                            .join(', ');

                          return (
                            <button
                              key={post.id}
                              type="button"
                              draggable={canDrag}
                              onDragStart={(e) => {
                                if (!canDrag) return;
                                e.stopPropagation();
                                e.dataTransfer.setData('text/plain', post.id);
                                e.dataTransfer.effectAllowed = 'move';
                                setDraggingPostId(post.id);
                              }}
                              onDragEnd={() => {
                                setDraggingPostId(null);
                                setDragOverDate(null);
                              }}
                              onClick={(e) => {
                                e.stopPropagation();
                                onSelectPost(post);
                              }}
                              className={`surface-interactive group/card w-full overflow-hidden rounded-xl border text-left shadow-2xs transition-all hover:border-zinc-300 dark:hover:border-zinc-700 ${
                                post.hidden_from_client
                                  ? 'border-dashed border-zinc-400/90 bg-zinc-100/85 dark:border-zinc-600 dark:bg-zinc-900/70'
                                  : 'border-zinc-200/85 bg-white dark:border-zinc-800 dark:bg-zinc-900/95'
                              } ${
                                canDrag ? 'cursor-grab active:cursor-grabbing' : ''
                              } ${draggingPostId === post.id ? 'scale-[0.97] opacity-45' : ''}`}
                            >
                              {post.image_url && (
                                <div className="relative h-[88px] w-full overflow-hidden bg-zinc-100 dark:bg-zinc-800">
                                  <MediaRenderer
                                    src={post.image_url}
                                    alt={post.title}
                                    className={`h-full w-full object-cover transition-transform duration-500 ease-out group-hover/card:scale-105 ${
                                      post.hidden_from_client ? 'grayscale-[65%] opacity-70' : ''
                                    }`}
                                  />
                                  {post.hidden_from_client && (
                                    <span
                                      title="Oculta para el cliente (solo visible para tu equipo)"
                                      className="absolute top-1.5 left-1.5 inline-flex items-center gap-1 rounded-md bg-zinc-900/85 px-1.5 py-0.5 text-[9.5px] font-semibold tracking-tight text-white shadow-xs backdrop-blur-xs"
                                    >
                                      <EyeOff className="h-2.5 w-2.5" />
                                      Solo equipo
                                    </span>
                                  )}
                                  <span
                                    className={`absolute top-1.5 right-1.5 h-2.5 w-2.5 rounded-full ring-2 ring-white/95 shadow-xs dark:ring-zinc-900 ${statusCfg.dot}`}
                                    title={statusCfg.label}
                                  />
                                  {slideCount > 1 && (
                                    <span className="absolute right-1.5 bottom-1.5 inline-flex items-center gap-0.5 rounded-md bg-zinc-950/70 px-1.5 py-0.5 font-mono-num text-[9.5px] font-semibold text-white backdrop-blur-xs">
                                      <Layers className="h-2.5 w-2.5" />
                                      {slideCount}
                                    </span>
                                  )}
                                </div>
                              )}

                              <div className="p-2">
                                <div className="flex items-center justify-between gap-1.5">
                                  <div className="flex items-center gap-1" title={platformTooltip}>
                                    <span className="flex items-center -space-x-1">
                                      {postPlatforms.slice(0, 3).map((pl) => (
                                        <PlatformIcon
                                          key={pl}
                                          platform={pl}
                                          className="h-3.5 w-3.5 rounded-full ring-1 ring-white dark:ring-zinc-900"
                                        />
                                      ))}
                                    </span>
                                    {postPlatforms.length > 3 && (
                                      <span className="font-mono-num text-[9.5px] font-semibold text-zinc-400">
                                        +{postPlatforms.length - 3}
                                      </span>
                                    )}
                                  </div>

                                  <div className="flex items-center gap-1.5 text-[10px] text-zinc-400 dark:text-zinc-500">
                                    {!post.image_url && (
                                      <span
                                        className={`h-2 w-2 rounded-full ${statusCfg.dot}`}
                                        title={statusCfg.label}
                                      />
                                    )}
                                    {openComments > 0 && (
                                      <span className="inline-flex items-center gap-0.5 font-semibold text-rose-500 dark:text-rose-400">
                                        <MessageCircle className="h-2.5 w-2.5" />
                                        {openComments}
                                      </span>
                                    )}
                                    <span className="font-mono-num">{post.scheduled_time}</span>
                                  </div>
                                </div>

                                <p className="mt-1.5 line-clamp-2 text-[11.5px] font-semibold leading-snug text-zinc-800 dark:text-zinc-100">
                                  {post.title}
                                </p>
                              </div>
                            </button>
                          );
                        })}
                      </div>
                    )}
                  </>
              </div>
            );
          })}
        </div>
      </div>
    </>
  );
}
