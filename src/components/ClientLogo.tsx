import type { ClientItem } from '../types';

interface ClientLogoProps {
  client: Pick<ClientItem, 'name' | 'logo_url' | 'icon_url' | 'logo_initials' | 'brand_color'>;
  variant?: 'header' | 'avatar' | 'compact';
  className?: string;
}

/**
 * Renders the appropriate brand mark for each UI surface:
 * - `header`: wide horizontal logo (`logo_url`) for the client portal & main company header
 * - `avatar` / `compact`: square icon / isotipo (`icon_url`) for the left sidebar, social preview avatar, and comment badges
 * Automatically falls back cleanly if only one asset is uploaded or neither is set.
 */
export function ClientLogo({
  client,
  variant = 'avatar',
  className = '',
}: ClientLogoProps) {
  if (variant === 'header') {
    if (client.logo_url) {
      return (
        <div
          className={`flex h-12 max-w-[260px] shrink-0 items-center justify-center rounded-2xl border border-zinc-200/80 bg-white px-4 py-2 shadow-2xs dark:border-zinc-700/70 dark:bg-white/95 ${className}`}
        >
          <img
            src={client.logo_url}
            alt={`Logo ${client.name}`}
            className="h-8 w-auto max-w-[228px] object-contain"
          />
        </div>
      );
    }

    if (client.icon_url) {
      return (
        <div
          className={`flex h-12 w-12 shrink-0 items-center justify-center overflow-hidden rounded-2xl border border-zinc-200/80 bg-white p-1.5 shadow-2xs dark:border-zinc-700/70 dark:bg-white/95 ${className}`}
        >
          <img
            src={client.icon_url}
            alt={`Ícono ${client.name}`}
            className="h-full w-full object-contain"
          />
        </div>
      );
    }

    return (
      <div
        className={`flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl text-sm font-bold text-white shadow-xs ${className}`}
        style={{ backgroundColor: client.brand_color }}
      >
        {client.logo_initials}
      </div>
    );
  }

  // Square surfaces: left sidebar, Instagram mockup avatar, comment bubbles
  const squareAsset = client.icon_url || '';

  if (variant === 'compact') {
    if (squareAsset) {
      return (
        <div
          className={`flex h-6 w-6 shrink-0 items-center justify-center overflow-hidden rounded-full border border-zinc-200/80 bg-white p-0.5 dark:border-zinc-700 ${className}`}
        >
          <img
            src={squareAsset}
            alt={client.name}
            className="h-full w-full object-contain"
          />
        </div>
      );
    }

    return (
      <div
        className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-[10px] font-bold text-white shadow-xs ${className}`}
        style={{ backgroundColor: client.brand_color }}
      >
        {client.logo_initials}
      </div>
    );
  }

  // variant === 'avatar' (sidebar + social preview avatar)
  if (squareAsset) {
    return (
      <div
        className={`flex h-9 w-9 shrink-0 items-center justify-center overflow-hidden rounded-xl border border-zinc-200/80 bg-white p-1 shadow-2xs dark:border-zinc-700/70 ${className}`}
      >
        <img
          src={squareAsset}
          alt={client.name}
          className="h-full w-full object-contain"
        />
      </div>
    );
  }

  return (
    <div
      className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl text-xs font-bold text-white shadow-xs ${className}`}
      style={{ backgroundColor: client.brand_color }}
    >
      {client.logo_initials}
    </div>
  );
}
