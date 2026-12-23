import { Play } from 'lucide-react';

const VIDEO_EXT_RE = /\.(mp4|webm|mov|m4v|ogv|ogg)(\?.*)?$/i;
const R2_CDN_BASE = 'https://pub-8893d641d8824b4997faa7c8fdc8df5e.r2.dev';

export function resolveMediaUrl(url: string): string {
  if (!url) return '';
  if (
    url.startsWith('/uploads/') &&
    typeof window !== 'undefined' &&
    window.location.hostname !== 'localhost' &&
    window.location.hostname !== '127.0.0.1'
  ) {
    const key = url.slice('/uploads/'.length);
    return `${R2_CDN_BASE}/${key}`;
  }
  return url;
}

export function isVideoUrl(url: string | undefined | null): boolean {
  if (!url) return false;
  return VIDEO_EXT_RE.test(url.trim());
}

interface MediaRendererProps {
  src: string;
  alt: string;
  className?: string;
  interactive?: boolean; // true = show HTML5 playback controls; false = thumbnail preview
  showPlayBadge?: boolean;
  fit?: 'cover' | 'contain';
}

export function MediaRenderer({
  src,
  alt,
  className = 'h-full w-full object-cover',
  interactive = false,
  showPlayBadge = true,
  fit = 'cover',
}: MediaRendererProps) {
  const resolvedSrc = resolveMediaUrl(src);

  if (!isVideoUrl(src)) {
    return <img src={resolvedSrc} alt={alt} className={className} />;
  }

  if (interactive) {
    return (
      <video
        key={resolvedSrc}
        src={resolvedSrc}
        controls
        playsInline
        preload="auto"
        className={`${className} bg-black ${fit === 'contain' ? 'object-contain' : 'object-cover'}`}
      >
        Tu navegador no soporta la reproducción de este video.
      </video>
    );
  }

  return (
    <div className="relative h-full w-full bg-zinc-950">
      <video
        src={`${resolvedSrc}#t=0.1`}
        muted
        playsInline
        preload="metadata"
        className={className}
      />
      {showPlayBadge && (
        <div className="pointer-events-none absolute inset-0 flex items-center justify-center bg-black/20">
          <span className="flex h-9 w-9 items-center justify-center rounded-full bg-black/65 text-white shadow-md backdrop-blur-xs">
            <Play className="ml-0.5 h-4 w-4 fill-current" />
          </span>
        </div>
      )}
    </div>
  );
}
