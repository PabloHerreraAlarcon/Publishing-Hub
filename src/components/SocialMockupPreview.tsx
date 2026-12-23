import { useEffect, useRef, useState } from 'react';
import {
  Heart,
  MessageCircle,
  Bookmark,
  Share2,
  MoreHorizontal,
  ChevronLeft,
  ChevronRight,
  ThumbsUp,
  Globe,
  Repeat2,
  Send,
  MapPin,
  Phone,
  ExternalLink,
  Music2,
  Star,
  Play,
  Volume2,
  VolumeX,
} from 'lucide-react';
import type { ClientItem, Platform, PostItem } from '../types';
import { ClientLogo } from './ClientLogo';
import { MediaRenderer, isVideoUrl, resolveMediaUrl } from './MediaRenderer';
import { PlatformIcon } from './Badges';

interface SocialMockupPreviewProps {
  platform: Platform;
  client: ClientItem;
  post: PostItem;
  slides: string[];
  slideIndex: number;
  onSlideChange: (nextIndex: number) => void;
}

function ReelVideoPlayer({ src }: { src: string }) {
  const resolvedSrc = resolveMediaUrl(src);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const barRef = useRef<HTMLDivElement | null>(null);
  const [playing, setPlaying] = useState(false);
  const [muted, setMuted] = useState(false);

  useEffect(() => {
    setPlaying(false);
    if (barRef.current) barRef.current.style.width = '0%';
  }, [resolvedSrc]);

  const togglePlay = () => {
    const v = videoRef.current;
    if (!v) return;
    if (v.paused) {
      v.play().then(() => setPlaying(true)).catch(() => {});
    } else {
      v.pause();
      setPlaying(false);
    }
  };

  const toggleMute = (e: React.MouseEvent) => {
    e.stopPropagation();
    const v = videoRef.current;
    if (!v) return;
    v.muted = !v.muted;
    setMuted(v.muted);
  };

  return (
    <div
      onClick={togglePlay}
      className="relative h-full w-full cursor-pointer select-none bg-black"
    >
      <video
        ref={videoRef}
        src={resolvedSrc}
        playsInline
        loop
        muted={muted}
        preload="auto"
        onTimeUpdate={(e) => {
          const v = e.currentTarget;
          if (v.duration > 0 && barRef.current) {
            barRef.current.style.width = `${(v.currentTime / v.duration) * 100}%`;
          }
        }}
        onEnded={() => setPlaying(false)}
        className="h-full w-full object-contain bg-black"
      />

      {!playing && (
        <div className="pointer-events-none absolute inset-0 flex items-center justify-center bg-black/15">
          <div className="flex h-12 w-12 items-center justify-center rounded-full bg-black/50 text-white backdrop-blur-xs">
            <Play className="ml-0.5 h-5 w-5 fill-white" />
          </div>
        </div>
      )}

      <button
        type="button"
        onClick={toggleMute}
        aria-label={muted ? 'Activar sonido' : 'Silenciar'}
        className="absolute top-3 right-3 z-10 flex h-7 w-7 items-center justify-center rounded-full bg-black/45 text-white backdrop-blur-xs transition hover:bg-black/65"
      >
        {muted ? <VolumeX className="h-3.5 w-3.5" /> : <Volume2 className="h-3.5 w-3.5" />}
      </button>

      <div className="pointer-events-none absolute inset-x-0 bottom-0 z-10 h-[2.5px] bg-white/25">
        <div
          ref={barRef}
          className="h-full bg-white"
          style={{ width: '0%' }}
        />
      </div>
    </div>
  );
}

export function SocialMockupPreview({
  platform,
  client,
  post,
  slides,
  slideIndex,
  onSlideChange,
}: SocialMockupPreviewProps) {
  const hasCarousel = slides.length > 1;
  const currentSlideUrl = slides[slideIndex] ?? '';
  const cleanHandle = client.handle.replace(/^@/, '') || client.name;
  const isVerticalReel =
    post.format === 'reel' || post.format === 'historia' || isVideoUrl(currentSlideUrl);

  const renderMediaBox = (aspectClass = 'aspect-[4/5]', dark = false) => (
    <div
      className={`relative ${aspectClass} w-full overflow-hidden ${
        dark ? 'bg-black' : 'bg-zinc-100 dark:bg-zinc-900'
      }`}
    >
      {currentSlideUrl ? (
        dark && isVideoUrl(currentSlideUrl) ? (
          <ReelVideoPlayer src={currentSlideUrl} />
        ) : (
          <MediaRenderer
            src={currentSlideUrl}
            alt={`${post.title} — Lámina ${slideIndex + 1}`}
            interactive
            fit="contain"
            className={`h-full w-full transition-opacity duration-200 ${
              dark || isVideoUrl(currentSlideUrl) ? 'object-contain bg-black' : 'object-cover'
            }`}
          />
        )
      ) : (
        <div className="flex h-full items-center justify-center text-xs text-zinc-400">
          Sin archivo adjunto
        </div>
      )}

      {hasCarousel && (
        <>
          <span className="pointer-events-none absolute top-3 right-3 rounded-full bg-black/65 px-2.5 py-0.5 font-mono-num text-[11px] font-semibold text-white backdrop-blur-xs">
            {slideIndex + 1}/{slides.length}
          </span>

          {slideIndex > 0 && (
            <button
              type="button"
              onClick={() => onSlideChange(slideIndex - 1)}
              className="absolute top-1/2 left-2.5 -translate-y-1/2 rounded-full bg-white/90 p-1.5 text-zinc-900 shadow-md transition hover:scale-105 hover:bg-white"
              aria-label="Lámina anterior"
            >
              <ChevronLeft className="h-4 w-4" />
            </button>
          )}
          {slideIndex < slides.length - 1 && (
            <button
              type="button"
              onClick={() => onSlideChange(slideIndex + 1)}
              className="absolute top-1/2 right-2.5 -translate-y-1/2 rounded-full bg-white/90 p-1.5 text-zinc-900 shadow-md transition hover:scale-105 hover:bg-white"
              aria-label="Lámina siguiente"
            >
              <ChevronRight className="h-4 w-4" />
            </button>
          )}
        </>
      )}
    </div>
  );

  // 1. FACEBOOK NATIVE LAYOUT (Reels 9:16 vertical OR classic feed post)
  if (platform === 'facebook') {
    if (isVerticalReel) {
      return (
        <div className="relative w-full max-w-[360px] overflow-hidden rounded-[28px] border-[3px] border-zinc-900 bg-black shadow-2xl dark:border-zinc-700">
          {renderMediaBox('aspect-[9/16]', true)}

          <div className="pointer-events-none absolute top-3 left-3.5 text-xs font-bold tracking-tight text-white drop-shadow">
            {post.format === 'historia' ? 'Historia' : 'Reels'}
          </div>

          <div className="pointer-events-none absolute right-2.5 bottom-16 flex flex-col items-center gap-3.5 text-white drop-shadow">
            <div className="flex flex-col items-center gap-0.5">
              <ThumbsUp className="h-5 w-5" />
              <span className="text-[10px] font-medium">Me gusta</span>
            </div>
            <div className="flex flex-col items-center gap-0.5">
              <MessageCircle className="h-5 w-5" />
              <span className="text-[10px] font-medium">Comentar</span>
            </div>
            <div className="flex flex-col items-center gap-0.5">
              <Share2 className="h-5 w-5" />
              <span className="text-[10px] font-medium">Compartir</span>
            </div>
            <MoreHorizontal className="h-5 w-5" />
          </div>

          <div className="pointer-events-none absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/75 via-black/35 to-transparent px-3.5 pt-10 pb-4 pr-14 text-white">
            <div className="flex items-center gap-2">
              <ClientLogo client={client} variant="avatar" className="h-6 w-6 rounded-full ring-1 ring-white/60" />
              <span className="truncate text-[11.5px] font-bold drop-shadow">{client.name}</span>
              <span className="rounded-md border border-white/50 px-1.5 py-0.5 text-[9.5px] font-semibold">
                Seguir
              </span>
            </div>
            {post.copy?.trim() && (
              <p className="mt-1 line-clamp-1 text-[11px] leading-snug text-white/90 drop-shadow">
                {post.copy}
              </p>
            )}
          </div>
        </div>
      );
    }

    return (
      <div className="w-full max-w-[395px] overflow-hidden rounded-2xl border border-zinc-200/90 bg-white shadow-xl shadow-zinc-900/10 dark:border-zinc-800 dark:bg-[#18191c]">
        {/* Header */}
        <div className="flex items-center justify-between px-3.5 pt-3 pb-2">
          <div className="flex items-center gap-2.5">
            <ClientLogo client={client} variant="avatar" className="h-9 w-9 rounded-full" />
            <div className="leading-tight">
              <p className="text-[13px] font-bold text-zinc-900 dark:text-zinc-100">
                {client.name}
              </p>
              <div className="mt-0.5 flex items-center gap-1 text-[11px] text-zinc-500 dark:text-zinc-400">
                <span>Programado</span>
                <span>·</span>
                <Globe className="h-3 w-3" />
              </div>
            </div>
          </div>
          <MoreHorizontal className="h-4 w-4 text-zinc-400" />
        </div>

        {/* Copy ABOVE media (signature Facebook layout) */}
        {(post.copy?.trim() || post.hashtags?.trim()) && (
          <div className="px-3.5 pb-2.5">
            {post.copy?.trim() && (
              <p className="line-clamp-4 whitespace-pre-line text-[12.5px] leading-relaxed text-zinc-800 dark:text-zinc-200">
                {post.copy}
              </p>
            )}
            {post.hashtags?.trim() && (
              <p className="mt-1 line-clamp-1 text-[11.5px] font-medium text-[#1877F2] dark:text-blue-400">
                {post.hashtags}
              </p>
            )}
          </div>
        )}

        {/* Media */}
        {renderMediaBox('aspect-[4/5]')}

        {/* Reactions strip */}
        <div className="flex items-center justify-between border-b border-zinc-100 px-3.5 py-2 text-[11px] text-zinc-500 dark:border-zinc-800 dark:text-zinc-400">
          <div className="flex items-center gap-1.5">
            <span className="inline-flex h-4 w-4 items-center justify-center rounded-full bg-[#1877F2] text-white">
              <ThumbsUp className="h-2.5 w-2.5 fill-current" />
            </span>
            <span>Vista previa de alcance</span>
          </div>
          <span>Comentarios · Compartidos</span>
        </div>

        {/* 3-column Facebook action bar */}
        <div className="grid grid-cols-3 px-2 py-1.5 text-[12px] font-semibold text-zinc-600 dark:text-zinc-300">
          <div className="flex items-center justify-center gap-1.5 rounded-lg py-1.5">
            <ThumbsUp className="h-4 w-4" />
            Me gusta
          </div>
          <div className="flex items-center justify-center gap-1.5 rounded-lg py-1.5">
            <MessageCircle className="h-4 w-4" />
            Comentar
          </div>
          <div className="flex items-center justify-center gap-1.5 rounded-lg py-1.5">
            <Share2 className="h-4 w-4" />
            Compartir
          </div>
        </div>
      </div>
    );
  }

  // 2. LINKEDIN NATIVE LAYOUT (Company page header + Seguir + Copy ABOVE image + 4-button corporate bar)
  if (platform === 'linkedin') {
    return (
      <div className="w-full max-w-[395px] overflow-hidden rounded-2xl border border-zinc-200/90 bg-white shadow-xl shadow-zinc-900/10 dark:border-zinc-800 dark:bg-[#181b20]">
        {/* Header */}
        <div className="flex items-start justify-between gap-2 px-3.5 pt-3.5 pb-2">
          <div className="flex items-center gap-2.5">
            <ClientLogo client={client} variant="avatar" className="h-10 w-10 rounded-lg" />
            <div className="leading-tight">
              <p className="text-[13px] font-bold text-zinc-900 dark:text-zinc-100">
                {client.name}
              </p>
              <p className="text-[11px] text-zinc-500 dark:text-zinc-400">
                {client.industry || 'Página de empresa'}
              </p>
              <div className="mt-0.5 flex items-center gap-1 text-[10.5px] text-zinc-400">
                <span>Ahora</span>
                <span>·</span>
                <Globe className="h-2.5 w-2.5" />
              </div>
            </div>
          </div>
          <span className="text-xs font-bold text-[#0A66C2] dark:text-sky-400">+ Seguir</span>
        </div>

        {/* Copy ABOVE media (signature LinkedIn layout) */}
        {(post.copy?.trim() || post.hashtags?.trim()) && (
          <div className="px-3.5 pb-2.5">
            {post.copy?.trim() && (
              <p className="line-clamp-4 whitespace-pre-line text-[12.5px] leading-relaxed text-zinc-800 dark:text-zinc-200">
                {post.copy}
              </p>
            )}
            {post.hashtags?.trim() && (
              <p className="mt-1 line-clamp-1 text-[11.5px] font-semibold text-[#0A66C2] dark:text-sky-400">
                {post.hashtags}
              </p>
            )}
          </div>
        )}

        {/* Media */}
        <div className="border-y border-zinc-100 dark:border-zinc-800">
          {renderMediaBox('aspect-[4/5]')}
        </div>

        {/* 4-column LinkedIn action bar */}
        <div className="grid grid-cols-4 px-1.5 py-2 text-[11px] font-semibold text-zinc-600 dark:text-zinc-300">
          <div className="flex flex-col items-center justify-center gap-1 rounded-lg py-1">
            <ThumbsUp className="h-4 w-4" />
            <span>Recomendar</span>
          </div>
          <div className="flex flex-col items-center justify-center gap-1 rounded-lg py-1">
            <MessageCircle className="h-4 w-4" />
            <span>Comentar</span>
          </div>
          <div className="flex flex-col items-center justify-center gap-1 rounded-lg py-1">
            <Repeat2 className="h-4 w-4" />
            <span>Compartir</span>
          </div>
          <div className="flex flex-col items-center justify-center gap-1 rounded-lg py-1">
            <Send className="h-4 w-4" />
            <span>Enviar</span>
          </div>
        </div>
      </div>
    );
  }

  // 3. GOOGLE BUSINESS PROFILE NATIVE LAYOUT (Google Maps update card + rating + CTA pills)
  if (platform === 'google_business') {
    return (
      <div className="w-full max-w-[390px] overflow-hidden rounded-2xl border border-zinc-200/90 bg-white shadow-xl shadow-zinc-900/10 dark:border-zinc-800 dark:bg-[#17191e]">
        {/* Google Profile Header */}
        <div className="flex items-center justify-between border-b border-zinc-100 px-4 py-3 dark:border-zinc-800">
          <div className="flex items-center gap-2.5">
            <PlatformIcon platform="google_business" className="h-7 w-7" />
            <div className="leading-tight">
              <p className="text-[13px] font-bold text-zinc-900 dark:text-zinc-100">
                {client.name}
              </p>
              <div className="mt-0.5 flex items-center gap-1 text-[11px] text-zinc-500 dark:text-zinc-400">
                <span className="font-semibold text-zinc-700 dark:text-zinc-200">5.0</span>
                <span className="inline-flex text-amber-400">
                  <Star className="h-2.5 w-2.5 fill-current" />
                  <Star className="h-2.5 w-2.5 fill-current" />
                  <Star className="h-2.5 w-2.5 fill-current" />
                  <Star className="h-2.5 w-2.5 fill-current" />
                  <Star className="h-2.5 w-2.5 fill-current" />
                </span>
                <span>·</span>
                <span className="truncate max-w-[140px]">
                  {client.location || 'Perfil de Empresa'}
                </span>
              </div>
            </div>
          </div>
          <span className="rounded-full bg-blue-50 px-2 py-0.5 text-[10px] font-semibold text-blue-700 dark:bg-blue-500/15 dark:text-blue-300">
            Novedad
          </span>
        </div>

        {/* Media inside padded rounded frame (authentic Google Business card) */}
        <div className="p-3.5 pb-0">
          <div className="overflow-hidden rounded-xl border border-zinc-100 dark:border-zinc-800">
            {renderMediaBox('aspect-[4/4.2]')}
          </div>
        </div>

        {/* Update text + Google Maps CTA Buttons */}
        <div className="p-4 pt-3">
          <p className="line-clamp-4 whitespace-pre-line text-[12.5px] leading-relaxed text-zinc-700 dark:text-zinc-300">
            {post.copy || 'Sin descripción redactada aún.'}
          </p>

          <div className="mt-3.5 flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1.5 rounded-full bg-[#1A73E8] px-3.5 py-1.5 text-[11.5px] font-semibold text-white">
              <ExternalLink className="h-3 w-3" />
              Más información
            </span>
            <span className="inline-flex items-center gap-1 rounded-full border border-zinc-200 bg-zinc-50 px-3 py-1.5 text-[11.5px] font-semibold text-[#1A73E8] dark:border-zinc-700 dark:bg-zinc-900 dark:text-blue-400">
              <MapPin className="h-3 w-3" />
              Cómo llegar
            </span>
            <span className="inline-flex items-center gap-1 rounded-full border border-zinc-200 bg-zinc-50 px-3 py-1.5 text-[11.5px] font-semibold text-[#1A73E8] dark:border-zinc-700 dark:bg-zinc-900 dark:text-blue-400">
              <Phone className="h-3 w-3" />
              Llamar
            </span>
          </div>
        </div>
      </div>
    );
  }

  // 4. TIKTOK / YOUTUBE SHORTS NATIVE VERTICAL DARK LAYOUT
  if (platform === 'tiktok' || platform === 'youtube') {
    return (
      <div className="relative w-full max-w-[360px] overflow-hidden rounded-[28px] border-[3px] border-zinc-900 bg-black shadow-2xl dark:border-zinc-700">
        {renderMediaBox('aspect-[9/16]', true)}

        {/* Right vertical action rail */}
        <div className="pointer-events-none absolute right-2.5 bottom-20 flex flex-col items-center gap-3.5 text-white drop-shadow">
          <div className="relative">
            <ClientLogo client={client} variant="avatar" className="h-9 w-9 rounded-full ring-2 ring-white" />
            <span className="absolute -bottom-1.5 left-1/2 flex h-4 w-4 -translate-x-1/2 items-center justify-center rounded-full bg-[#FE2C55] text-[11px] font-bold text-white">
              +
            </span>
          </div>
          <div className="flex flex-col items-center gap-0.5">
            <Heart className="h-6 w-6 fill-white/90 text-white" />
            <span className="text-[10px] font-semibold">Me gusta</span>
          </div>
          <div className="flex flex-col items-center gap-0.5">
            <MessageCircle className="h-6 w-6 fill-white/90 text-white" />
            <span className="text-[10px] font-semibold">Comentar</span>
          </div>
          <div className="flex flex-col items-center gap-0.5">
            <Bookmark className="h-6 w-6 fill-white/90 text-white" />
            <span className="text-[10px] font-semibold">Guardar</span>
          </div>
          <div className="flex flex-col items-center gap-0.5">
            <Share2 className="h-5 w-5 text-white" />
            <span className="text-[10px] font-semibold">Enviar</span>
          </div>
        </div>

        {/* Bottom caption overlay */}
        <div className="pointer-events-none absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/85 via-black/45 to-transparent p-3.5 pr-14 text-white">
          <p className="text-xs font-bold">@{cleanHandle}</p>
          <p className="mt-1 line-clamp-2 text-[11.5px] leading-snug text-white/90">
            {post.copy || post.title}
          </p>
          {post.hashtags && (
            <p className="mt-0.5 line-clamp-1 text-[10.5px] font-semibold text-white/80">
              {post.hashtags}
            </p>
          )}
          <div className="mt-2 flex items-center gap-1.5 text-[10.5px] text-white/80">
            <Music2 className="h-3 w-3 shrink-0" />
            <span className="truncate">Sonido original · {client.name}</span>
          </div>
        </div>
      </div>
    );
  }

  // 5. INSTAGRAM NATIVE LAYOUT (Reels/Historia 9:16 vertical OR classic 4:5 feed post)
  if (isVerticalReel) {
    return (
      <div className="relative w-full max-w-[360px] overflow-hidden rounded-[28px] border-[3px] border-zinc-900 bg-black shadow-2xl dark:border-zinc-700">
        {renderMediaBox('aspect-[9/16]', true)}

        <div className="pointer-events-none absolute top-3 left-3.5 text-xs font-bold tracking-tight text-white drop-shadow">
          {post.format === 'historia' ? 'Historia' : 'Reels'}
        </div>

        <div className="pointer-events-none absolute right-2.5 bottom-16 flex flex-col items-center gap-4 text-white drop-shadow">
          <Heart className="h-5 w-5" />
          <MessageCircle className="h-5 w-5" />
          <Send className="h-5 w-5" />
          <MoreHorizontal className="h-5 w-5" />
        </div>

        <div className="pointer-events-none absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/75 via-black/35 to-transparent px-3.5 pt-10 pb-4 pr-12 text-white">
          <div className="flex items-center gap-2">
            <ClientLogo client={client} variant="avatar" className="h-6 w-6 rounded-full ring-1 ring-white/60" />
            <span className="truncate text-[11.5px] font-bold drop-shadow">{cleanHandle}</span>
            <span className="rounded-md border border-white/50 px-1.5 py-0.5 text-[9.5px] font-semibold">
              Seguir
            </span>
          </div>
          {post.copy?.trim() && (
            <p className="mt-1 line-clamp-1 text-[11px] leading-snug text-white/90 drop-shadow">
              {post.copy}
            </p>
          )}
        </div>
      </div>
    );
  }

  return (
    <div className="w-full max-w-[375px] overflow-hidden rounded-2xl border border-zinc-200/90 bg-white shadow-xl shadow-zinc-900/10 dark:border-zinc-800 dark:bg-[#15171c]">
      {/* Header */}
      <div className="flex items-center justify-between px-3.5 py-3">
        <div className="flex items-center gap-2.5">
          <ClientLogo client={client} variant="avatar" className="h-8 w-8 rounded-full" />
          <div className="leading-tight">
            <p className="text-xs font-bold text-zinc-900 dark:text-zinc-100">{cleanHandle}</p>
            {client.location && (
              <p className="text-[10.5px] text-zinc-500 dark:text-zinc-400">{client.location}</p>
            )}
          </div>
        </div>
        <MoreHorizontal className="h-4 w-4 text-zinc-400" />
      </div>

      {/* Artwork / Carousel / Video viewport */}
      {renderMediaBox('aspect-[4/5]')}

      {/* Instagram Engagement bar + carousel dots */}
      <div className="px-3.5 py-3">
        <div className="relative flex items-center justify-between text-zinc-800 dark:text-zinc-200">
          <div className="flex items-center gap-3.5">
            <Heart className="h-5 w-5" />
            <MessageCircle className="h-5 w-5" />
            <Send className="h-5 w-5" />
          </div>

          {hasCarousel && (
            <div className="absolute left-1/2 flex -translate-x-1/2 items-center gap-1">
              {slides.map((_, idx) => (
                <button
                  key={idx}
                  type="button"
                  onClick={() => onSlideChange(idx)}
                  aria-label={`Ir a lámina ${idx + 1}`}
                  className={`h-1.5 rounded-full transition-all ${
                    idx === slideIndex
                      ? 'w-3 bg-[#0095F6]'
                      : 'w-1.5 bg-zinc-300 hover:bg-zinc-400 dark:bg-zinc-700'
                  }`}
                />
              ))}
            </div>
          )}

          <Bookmark className="h-5 w-5" />
        </div>

        <p className="mt-2.5 line-clamp-3 text-xs leading-relaxed text-zinc-800 dark:text-zinc-200">
          <span className="mr-1.5 font-bold">{cleanHandle}</span>
          {post.copy?.trim() ? (
            post.copy
          ) : (
            <span className="italic text-zinc-400">Sin copy redactado aún.</span>
          )}
        </p>
        {post.hashtags?.trim() && (
          <p className="mt-1 line-clamp-1 text-[11px] font-medium text-[#00376B] dark:text-sky-400">
            {post.hashtags}
          </p>
        )}
      </div>
    </div>
  );
}
