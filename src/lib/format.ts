import type { Platform, PostFormat, PostStatus } from '../types';

export const MONTHS_ES = [
  'Enero',
  'Febrero',
  'Marzo',
  'Abril',
  'Mayo',
  'Junio',
  'Julio',
  'Agosto',
  'Septiembre',
  'Octubre',
  'Noviembre',
  'Diciembre',
];

export const MONTHS_SHORT_ES = [
  'ene',
  'feb',
  'mar',
  'abr',
  'may',
  'jun',
  'jul',
  'ago',
  'sep',
  'oct',
  'nov',
  'dic',
];

export const WEEKDAYS_SHORT_ES = ['Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb', 'Dom'];

export function parseISODate(dateStr: string): { year: number; month: number; day: number } {
  const [y, m, d] = dateStr.split('-').map(Number);
  return { year: y || 2026, month: m || 1, day: d || 1 };
}

export function formatShortDate(dateStr: string): string {
  const { year, month, day } = parseISODate(dateStr);
  return `${String(day).padStart(2, '0')} ${MONTHS_SHORT_ES[month - 1] ?? ''} ${year}`;
}

export function formatLongDate(dateStr: string): string {
  const { year, month, day } = parseISODate(dateStr);
  const dt = new Date(year, month - 1, day);
  const weekday = dt.toLocaleDateString('es-CL', { weekday: 'long' });
  const cap = weekday.charAt(0).toUpperCase() + weekday.slice(1);
  return `${cap} ${day} de ${MONTHS_ES[month - 1]?.toLowerCase()} de ${year}`;
}

export function formatEditorialDate(dateStr: string): string {
  const { year, month, day } = parseISODate(dateStr);
  const dt = new Date(year, month - 1, day);
  const weekday = dt.toLocaleDateString('es-CL', { weekday: 'short' }).replace(/\.$/, '');
  const cap = weekday.charAt(0).toUpperCase() + weekday.slice(1);
  return `${cap} ${day} ${MONTHS_SHORT_ES[month - 1] ?? ''} ${year}`;
}

export function formatUserIdentity(
  rawName: string,
  rawTitle?: string | null
): { displayName: string; displayTitle: string; initials: string } {
  const cleanRaw = (rawName || '').trim();
  const titleTrim = (rawTitle || '').trim();

  let displayName = cleanRaw;
  let inferredTitle = '';

  if (cleanRaw.includes('·')) {
    const parts = cleanRaw
      .split('·')
      .map((s) => s.trim())
      .filter(Boolean);
    if (parts.length >= 2) {
      displayName = parts[0];
      inferredTitle = parts.slice(1).join(' · ');
    }
  }

  let displayTitle = titleTrim || inferredTitle;
  if (
    displayTitle &&
    displayName.toLowerCase().includes(displayTitle.toLowerCase())
  ) {
    displayTitle = '';
  }

  const initials =
    displayName
      .split(/\s+/)
      .filter(Boolean)
      .slice(0, 2)
      .map((w) => w[0]?.toUpperCase() || '')
      .join('') || 'US';

  return { displayName, displayTitle, initials };
}

export function formatRelativeTime(iso: string): string {
  const diffMs = Date.now() - new Date(iso).getTime();
  const mins = Math.floor(diffMs / 60000);
  if (mins < 1) return 'Hace un momento';
  if (mins < 60) return `Hace ${mins} min`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `Hace ${hrs} h`;
  const days = Math.floor(hrs / 24);
  if (days < 7) return `Hace ${days} d`;
  return new Date(iso).toLocaleDateString('es-CL', {
    day: '2-digit',
    month: 'short',
  });
}

export const STATUS_CONFIG: Record<
  PostStatus,
  {
    label: string;
    shortLabel: string;
    dot: string;
    pill: string;
    borderAccent: string;
  }
> = {
  pending: {
    label: 'Pendiente de revisión',
    shortLabel: 'Pendiente',
    dot: 'bg-amber-500',
    pill: 'bg-amber-50 text-amber-800 border-amber-200/80 dark:bg-amber-500/15 dark:text-amber-300 dark:border-amber-500/25',
    borderAccent: 'border-l-amber-400',
  },
  approved: {
    label: 'Aprobado',
    shortLabel: 'Aprobado',
    dot: 'bg-emerald-500',
    pill: 'bg-emerald-50 text-emerald-800 border-emerald-200/80 dark:bg-emerald-500/15 dark:text-emerald-300 dark:border-emerald-500/25',
    borderAccent: 'border-l-emerald-500',
  },
  changes_requested: {
    label: 'Con observaciones',
    shortLabel: 'Cambios',
    dot: 'bg-rose-500',
    pill: 'bg-rose-50 text-rose-800 border-rose-200/80 dark:bg-rose-500/15 dark:text-rose-300 dark:border-rose-500/25',
    borderAccent: 'border-l-rose-500',
  },
  published: {
    label: 'Publicado',
    shortLabel: 'Publicado',
    dot: 'bg-indigo-500',
    pill: 'bg-indigo-50 text-indigo-800 border-indigo-200/80 dark:bg-indigo-500/15 dark:text-indigo-300 dark:border-indigo-500/25',
    borderAccent: 'border-l-indigo-500',
  },
};

export const ALL_PLATFORMS: Platform[] = [
  'instagram',
  'facebook',
  'linkedin',
  'youtube',
  'google_business',
  'tiktok',
];

export const PLATFORM_CONFIG: Record<
  Platform,
  { label: string; short: string; accent: string; badge: string; dotColor: string }
> = {
  instagram: {
    label: 'Instagram',
    short: 'IG',
    accent: 'from-pink-500 via-rose-500 to-amber-500',
    badge: 'bg-pink-50 text-pink-700 border-pink-200/70 dark:bg-pink-500/15 dark:text-pink-300 dark:border-pink-500/25',
    dotColor: '#E1306C',
  },
  facebook: {
    label: 'Facebook',
    short: 'FB',
    accent: 'from-blue-600 to-blue-500',
    badge: 'bg-blue-50 text-blue-700 border-blue-200/70 dark:bg-blue-500/15 dark:text-blue-300 dark:border-blue-500/25',
    dotColor: '#1877F2',
  },
  linkedin: {
    label: 'LinkedIn',
    short: 'IN',
    accent: 'from-sky-700 to-sky-600',
    badge: 'bg-sky-50 text-sky-700 border-sky-200/70 dark:bg-sky-500/15 dark:text-sky-300 dark:border-sky-500/25',
    dotColor: '#0A66C2',
  },
  youtube: {
    label: 'YouTube',
    short: 'YT',
    accent: 'from-red-600 to-red-500',
    badge: 'bg-red-50 text-red-700 border-red-200/70 dark:bg-red-500/15 dark:text-red-300 dark:border-red-500/25',
    dotColor: '#FF0000',
  },
  google_business: {
    label: 'Google Business',
    short: 'GBP',
    accent: 'from-emerald-600 to-blue-600',
    badge: 'bg-emerald-50 text-emerald-700 border-emerald-200/70 dark:bg-emerald-500/15 dark:text-emerald-300 dark:border-emerald-500/25',
    dotColor: '#1A73E8',
  },
  tiktok: {
    label: 'TikTok',
    short: 'TT',
    accent: 'from-zinc-900 to-zinc-700',
    badge: 'bg-zinc-100 text-zinc-800 border-zinc-300/70 dark:bg-zinc-700/40 dark:text-zinc-200 dark:border-zinc-600',
    dotColor: '#18181B',
  },
};

export const FORMAT_LABELS: Record<PostFormat, string> = {
  post: 'Post Estático',
  carrusel: 'Carrusel',
  reel: 'Reel / Video',
  historia: 'Historia',
};

export const BRAND_PRESET_COLORS = [
  '#1D4ED8',
  '#0F766E',
  '#9F6B49',
  '#7C3AED',
  '#BE123C',
  '#18181B',
  '#D97706',
  '#0284C7',
];
