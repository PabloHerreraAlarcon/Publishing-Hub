import { MessageCircle, Calendar as CalendarIcon, Layers, Film, ArrowUpRight } from 'lucide-react';
import type { PostItem } from '../types';
import { PLATFORM_CONFIG, formatEditorialDate } from '../lib/format';
import { PlatformIcon, StatusPill } from './Badges';
import { MediaRenderer } from './MediaRenderer';

interface FeedGridProps {
  posts: PostItem[];
  onSelectPost: (post: PostItem) => void;
}

export function FeedGrid({ posts, onSelectPost }: FeedGridProps) {
  if (posts.length === 0) {
    return (
      <div className="rounded-3xl border border-dashed border-zinc-300/90 bg-white/70 py-16 text-center dark:border-zinc-800 dark:bg-zinc-900/40">
        <p className="text-sm font-medium text-zinc-500 dark:text-zinc-400">
          No hay publicaciones que coincidan con este filtro.
        </p>
      </div>
    );
  }

  return (
    <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3">
      {posts.map((post) => {
        const unresolvedCount = post.comments.filter((c) => !c.resolved).length;
        const postPlatforms =
          post.platforms && post.platforms.length > 0 ? post.platforms : [post.platform];
        const slideCount = post.media_urls?.length ?? 0;
        const platformTitle = postPlatforms
          .map((pl) => PLATFORM_CONFIG[pl]?.label ?? pl)
          .join(' · ');

        return (
          <article
            key={post.id}
            onClick={() => onSelectPost(post)}
            className="surface-card surface-interactive group flex cursor-pointer flex-col overflow-hidden rounded-3xl"
          >
            {/* 4:5 Portrait Artwork / Video — Gallery Clean */}
            <div className="relative aspect-[4/5] w-full overflow-hidden bg-zinc-100 dark:bg-zinc-900">
              {post.image_url ? (
                <MediaRenderer
                  src={post.image_url}
                  alt={post.title}
                  className="h-full w-full object-cover transition-transform duration-700 ease-out group-hover:scale-[1.03]"
                />
              ) : (
                <div className="flex h-full w-full items-center justify-center text-xs text-zinc-400">
                  Sin pieza gráfica ni video cargado
                </div>
              )}

              {/* Minimal top overlay: compact icon cluster left, single status pill right */}
              <div className="absolute inset-x-0 top-0 flex items-center justify-between gap-2 bg-gradient-to-b from-black/40 via-black/10 to-transparent p-3">
                <div
                  title={platformTitle}
                  className="inline-flex items-center gap-1.5 rounded-full bg-white/90 py-1 pr-2 pl-1.5 shadow-xs backdrop-blur-md dark:bg-zinc-900/90"
                >
                  <span className="flex items-center -space-x-1">
                    {postPlatforms.slice(0, 4).map((pl) => (
                      <PlatformIcon
                        key={pl}
                        platform={pl}
                        className="h-4 w-4 rounded-full ring-1 ring-white dark:ring-zinc-900"
                      />
                    ))}
                  </span>
                  {postPlatforms.length > 4 && (
                    <span className="font-mono-num text-[10px] font-semibold text-zinc-600 dark:text-zinc-300">
                      +{postPlatforms.length - 4}
                    </span>
                  )}
                  {(slideCount > 1 || post.format === 'carrusel') && (
                    <span className="inline-flex items-center gap-0.5 border-l border-zinc-200 pl-1.5 font-mono-num text-[10.5px] font-semibold text-zinc-700 dark:border-zinc-700 dark:text-zinc-200">
                      <Layers className="h-3 w-3 text-zinc-400" />
                      {slideCount > 1 ? slideCount : ''}
                    </span>
                  )}
                  {post.format === 'reel' && (
                    <span className="inline-flex items-center border-l border-zinc-200 pl-1.5 text-zinc-700 dark:border-zinc-700 dark:text-zinc-200">
                      <Film className="h-3 w-3" />
                    </span>
                  )}
                </div>

                <StatusPill status={post.status} compact />
              </div>

              {/* Hover quick inspect CTA */}
              <div className="pointer-events-none absolute inset-x-0 bottom-0 translate-y-2 bg-gradient-to-t from-black/70 via-black/25 to-transparent p-4 opacity-0 transition-all duration-200 group-hover:translate-y-0 group-hover:opacity-100">
                <span className="inline-flex items-center gap-1.5 rounded-full bg-white/95 px-3.5 py-1.5 text-xs font-semibold text-zinc-900 shadow-sm">
                  Abrir revisión
                  <ArrowUpRight className="h-3.5 w-3.5" />
                </span>
              </div>
            </div>

            {/* Editorial Metadata Footer */}
            <div className="flex flex-1 flex-col p-4">
              <div className="flex items-center justify-between gap-2 text-[11.5px] text-zinc-500 dark:text-zinc-400">
                <span className="inline-flex items-center gap-1.5 font-mono-num">
                  <CalendarIcon className="h-3.5 w-3.5 text-zinc-400" />
                  {formatEditorialDate(post.scheduled_date)} · {post.scheduled_time}
                </span>
                {post.pillar && (
                  <span className="rounded-md bg-zinc-100/90 px-2 py-0.5 text-[10.5px] font-medium text-zinc-600 dark:bg-zinc-800 dark:text-zinc-300">
                    {post.pillar}
                  </span>
                )}
              </div>

              <h3 className="mt-2.5 line-clamp-1 font-display text-[15px] font-bold tracking-tight text-zinc-950 dark:text-zinc-50">
                {post.title}
              </h3>

              {post.copy?.trim() ? (
                <p className="mt-1.5 line-clamp-2 flex-1 text-xs leading-relaxed text-zinc-600 dark:text-zinc-400">
                  {post.copy}
                </p>
              ) : (
                <p className="mt-1.5 flex-1 text-xs italic text-zinc-400 dark:text-zinc-500">
                  Sin copy redactado todavía.
                </p>
              )}

              <div className="mt-4 flex items-center justify-between border-t border-zinc-100 pt-3 dark:border-zinc-800/80">
                <div className="flex items-center gap-1.5 text-xs">
                  <MessageCircle
                    className={`h-3.5 w-3.5 ${
                      unresolvedCount > 0
                        ? 'text-rose-500'
                        : 'text-zinc-400 dark:text-zinc-500'
                    }`}
                  />
                  <span
                    className={
                      unresolvedCount > 0
                        ? 'font-semibold text-rose-600 dark:text-rose-400'
                        : 'text-zinc-500 dark:text-zinc-400'
                    }
                  >
                    {post.comments.length === 0
                      ? 'Sin observaciones'
                      : unresolvedCount > 0
                        ? `${unresolvedCount} observación${unresolvedCount > 1 ? 'es' : ''}`
                        : `${post.comments.length} comentario${post.comments.length > 1 ? 's' : ''}`}
                  </span>
                </div>
                <span className="inline-flex items-center gap-0.5 text-xs font-semibold text-zinc-900 transition group-hover:translate-x-0.5 dark:text-zinc-200">
                  Revisar
                  <ArrowUpRight className="h-3.5 w-3.5 text-zinc-400 group-hover:text-zinc-900 dark:group-hover:text-zinc-100" />
                </span>
              </div>
            </div>
          </article>
        );
      })}
    </div>
  );
}
