import {
  CheckCircle2,
  Clock3,
  MessageSquareWarning,
  Send,
  Film,
  Layers,
  Image as ImageIcon,
  Smartphone,
} from 'lucide-react';
import { useId } from 'react';
import type { Platform, PostFormat, PostStatus } from '../types';
import { FORMAT_LABELS, PLATFORM_CONFIG, STATUS_CONFIG } from '../lib/format';

export function StatusPill({
  status,
  compact = false,
}: {
  status: PostStatus;
  compact?: boolean;
}) {
  const cfg = STATUS_CONFIG[status];
  const Icon =
    status === 'approved'
      ? CheckCircle2
      : status === 'changes_requested'
        ? MessageSquareWarning
        : status === 'published'
          ? Send
          : Clock3;

  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full border font-medium whitespace-nowrap ${
        compact ? 'px-2 py-0.5 text-[11px]' : 'px-2.5 py-1 text-xs'
      } ${cfg.pill}`}
    >
      <Icon className={compact ? 'h-3 w-3' : 'h-3.5 w-3.5'} />
      {compact ? cfg.shortLabel : cfg.label}
    </span>
  );
}

/**
 * Crisp full-color official circular brand icons for social networks.
 */
export function PlatformIcon({
  platform,
  className = 'h-4 w-4',
}: {
  platform: Platform;
  className?: string;
}) {
  const uid = useId();

  switch (platform) {
    case 'facebook':
      return (
        <svg viewBox="0 0 24 24" className={`shrink-0 ${className}`} aria-hidden="true">
          <circle cx="12" cy="12" r="12" fill="#1877F2" />
          <path
            d="M16.67 15.47l.53-3.47h-3.33V9.75c0-.95.46-1.87 1.96-1.87h1.52V4.92s-1.38-.24-2.7-.24c-2.75 0-4.55 1.67-4.55 4.69V12H7.05v3.47h3.05V23.86a12.1 12.1 0 0 0 3.77 0v-8.39h2.8z"
            fill="#FFFFFF"
          />
        </svg>
      );

    case 'instagram': {
      const gradId = `ig-grad-${uid}`;
      return (
        <svg viewBox="0 0 24 24" className={`shrink-0 ${className}`} aria-hidden="true">
          <defs>
            <radialGradient id={gradId} cx="30%" cy="107%" r="150%">
              <stop offset="0%" stopColor="#FDF497" />
              <stop offset="5%" stopColor="#FDF497" />
              <stop offset="45%" stopColor="#FD5949" />
              <stop offset="65%" stopColor="#D6249F" />
              <stop offset="95%" stopColor="#285AEB" />
            </radialGradient>
          </defs>
          <circle cx="12" cy="12" r="12" fill={`url(#${gradId})`} />
          <rect
            x="6.2"
            y="6.2"
            width="11.6"
            height="11.6"
            rx="3.3"
            fill="none"
            stroke="#FFFFFF"
            strokeWidth="1.65"
          />
          <circle cx="12" cy="12" r="2.75" fill="none" stroke="#FFFFFF" strokeWidth="1.65" />
          <circle cx="15.35" cy="8.65" r="0.85" fill="#FFFFFF" />
        </svg>
      );
    }

    case 'linkedin':
      return (
        <svg viewBox="0 0 24 24" className={`shrink-0 ${className}`} aria-hidden="true">
          <circle cx="12" cy="12" r="12" fill="#0A66C2" />
          <path
            d="M8.34 17.5H6.02V10.04h2.32V17.5zM7.18 9.02a1.35 1.35 0 1 1 0-2.7 1.35 1.35 0 0 1 0 2.7zm10.32 8.48h-2.32v-3.63c0-.87-.02-1.98-1.2-1.98-1.21 0-1.39.94-1.39 1.92v3.69H10.27V10.04h2.23v1.02h.03c.31-.59 1.07-1.21 2.2-1.21 2.35 0 2.77 1.55 2.77 3.56v4.09z"
            fill="#FFFFFF"
          />
        </svg>
      );

    case 'youtube':
      return (
        <svg viewBox="0 0 24 24" className={`shrink-0 ${className}`} aria-hidden="true">
          <circle cx="12" cy="12" r="12" fill="#FF0000" />
          <path
            d="M17.3 9.2a1.7 1.7 0 0 0-1.2-1.2C15 7.7 12 7.7 12 7.7s-3 0-4.1.3a1.7 1.7 0 0 0-1.2 1.2C6.4 10.3 6.4 12 6.4 12s0 1.7.3 2.8a1.7 1.7 0 0 0 1.2 1.2c1.1.3 4.1.3 4.1.3s3 0 4.1-.3a1.7 1.7 0 0 0 1.2-1.2c.3-1.1.3-2.8.3-2.8s0-1.7-.3-2.8zM10.8 13.8V10.2l3.1 1.8-3.1 1.8z"
            fill="#FFFFFF"
          />
        </svg>
      );

    case 'google_business':
      return (
        <svg viewBox="0 0 24 24" className={`shrink-0 ${className}`} aria-hidden="true">
          <circle cx="12" cy="12" r="11.5" fill="#FFFFFF" stroke="#E4E4E7" strokeWidth="1" />
          <path
            d="M17.64 12.2c0-.42-.04-.83-.11-1.22H12v2.31h3.16a2.7 2.7 0 0 1-1.17 1.77v1.47h1.9c1.11-1.02 1.75-2.53 1.75-4.33z"
            fill="#4285F4"
          />
          <path
            d="M12 18c1.59 0 2.92-.53 3.89-1.43l-1.9-1.47c-.53.35-1.2.56-1.99.56-1.53 0-2.83-1.03-3.29-2.42H6.75v1.52A5.99 5.99 0 0 0 12 18z"
            fill="#34A853"
          />
          <path
            d="M8.71 13.24a3.6 3.6 0 0 1 0-2.48V9.24H6.75a6 6 0 0 0 0 5.52l1.96-1.52z"
            fill="#FBBC05"
          />
          <path
            d="M12 8.34c.86 0 1.64.3 2.25.88l1.68-1.68C14.91 6.59 13.59 6 12 6a5.99 5.99 0 0 0-5.25 3.24l1.96 1.52c.46-1.39 1.76-2.42 3.29-2.42z"
            fill="#EA4335"
          />
        </svg>
      );

    case 'tiktok':
      return (
        <svg viewBox="0 0 24 24" className={`shrink-0 ${className}`} aria-hidden="true">
          <circle cx="12" cy="12" r="12" fill="#09090B" />
          {/* Cyan chromatic offset */}
          <path
            d="M15.85 8.88a3.22 3.22 0 0 1-2.51-2.83V5.7h-2.15v8.55a1.82 1.82 0 1 1-1.28-1.74v-2.2a4.02 4.02 0 1 0 3.43 3.97V9.85a5.3 5.3 0 0 0 3.1 1V8.73c-.2.1-.4.15-.59.15z"
            fill="#25F4EE"
            transform="translate(-0.55 -0.45)"
          />
          {/* Magenta chromatic offset */}
          <path
            d="M15.85 8.88a3.22 3.22 0 0 1-2.51-2.83V5.7h-2.15v8.55a1.82 1.82 0 1 1-1.28-1.74v-2.2a4.02 4.02 0 1 0 3.43 3.97V9.85a5.3 5.3 0 0 0 3.1 1V8.73c-.2.1-.4.15-.59.15z"
            fill="#FE2C55"
            transform="translate(0.55 0.45)"
          />
          {/* Crisp white note */}
          <path
            d="M15.85 8.88a3.22 3.22 0 0 1-2.51-2.83V5.7h-2.15v8.55a1.82 1.82 0 1 1-1.28-1.74v-2.2a4.02 4.02 0 1 0 3.43 3.97V9.85a5.3 5.3 0 0 0 3.1 1V8.73c-.2.1-.4.15-.59.15z"
            fill="#FFFFFF"
          />
        </svg>
      );
  }
}

export function PlatformPill({
  platform,
  compact = false,
}: {
  platform: Platform;
  compact?: boolean;
}) {
  const cfg = PLATFORM_CONFIG[platform] ?? PLATFORM_CONFIG.instagram;

  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full border border-zinc-200/90 bg-white font-medium text-zinc-700 shadow-2xs whitespace-nowrap dark:border-zinc-700/80 dark:bg-zinc-900 dark:text-zinc-200 ${
        compact ? 'py-0.5 pr-2 pl-1 text-[10.5px]' : 'py-0.5 pr-2.5 pl-1 text-xs'
      }`}
    >
      <PlatformIcon platform={platform} className={compact ? 'h-3.5 w-3.5' : 'h-4 w-4'} />
      {compact ? cfg.short : cfg.label}
    </span>
  );
}

export function FormatBadge({ format }: { format: PostFormat }) {
  const Icon =
    format === 'carrusel'
      ? Layers
      : format === 'reel'
        ? Film
        : format === 'historia'
          ? Smartphone
          : ImageIcon;

  return (
    <span className="inline-flex items-center gap-1 rounded-md bg-zinc-100 px-2 py-0.5 text-xs font-medium text-zinc-600 dark:bg-zinc-800 dark:text-zinc-300">
      <Icon className="h-3 w-3" />
      {FORMAT_LABELS[format]}
    </span>
  );
}
