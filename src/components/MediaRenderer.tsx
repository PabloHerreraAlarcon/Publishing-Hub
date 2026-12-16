import { Play } from 'lucide-react';

const VIDEO_EXT_RE = /\.(mp4|webm|mov|m4v|ogv|ogg)(\?.*)?$/i;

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
  if (!isVideoUrl(src)) {
    return <img src={src} alt={alt} className={className} />;
  }

  if (interactive) {
    return (
      <video
        key={src}
        src={src}
        controls
        playsInline
        preload="metadata"
        className={`${className} bg-black ${fit === 'contain' ? 'object-contain' : 'object-cover'}`}
      >
        Tu navegador no soporta la reproducción de este video.
      </video>
    );
  }

  return (
    <div className="relative h-full w-full bg-zinc-950">
      <video
        src={`${src}#t=0.1`}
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
