import { useEffect, useMemo, useRef, useState } from 'react';
import { Check, ChevronDown, Search, X } from 'lucide-react';
import type { ClientItem, Platform } from '../types';
import { ALL_PLATFORMS, PLATFORM_CONFIG } from '../lib/format';
import { PlatformIcon } from './Badges';
import { ClientLogo } from './ClientLogo';

interface PlatformMultiSelectProps {
  client?: Pick<ClientItem, 'name' | 'handle' | 'location' | 'logo_url' | 'icon_url' | 'logo_initials' | 'brand_color'>;
  selected: Platform[];
  onChange: (next: Platform[]) => void;
}

export function PlatformMultiSelect({
  client,
  selected,
  onChange,
}: PlatformMultiSelectProps) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const onOutsideClick = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    document.addEventListener('mousedown', onOutsideClick);
    return () => document.removeEventListener('mousedown', onOutsideClick);
  }, []);

  const accountRows = useMemo(() => {
    const cleanHandle = client?.handle?.trim() || '@marca';
    const businessName = client?.name?.trim() || 'Empresa';
    const loc = client?.location?.trim() || 'Perfil de Empresa';

    return ALL_PLATFORMS.map((platform) => {
      const cfg = PLATFORM_CONFIG[platform];
      const accountLabel =
        platform === 'instagram' || platform === 'tiktok'
          ? cleanHandle
          : businessName;
      const subLabel =
        platform === 'google_business'
          ? `${cfg.label} · ${loc}`
          : cfg.label;
      return {
        platform,
        label: cfg.label,
        short: cfg.short,
        dotColor: cfg.dotColor,
        accountLabel,
        subLabel,
      };
    });
  }, [client]);

  const filteredRows = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return accountRows;
    return accountRows.filter(
      (r) =>
        r.label.toLowerCase().includes(q) ||
        r.accountLabel.toLowerCase().includes(q) ||
        r.subLabel.toLowerCase().includes(q)
    );
  }, [accountRows, query]);

  const toggle = (platform: Platform) => {
    if (selected.includes(platform)) {
      if (selected.length === 1) return; // keep at least one channel selected
      onChange(selected.filter((p) => p !== platform));
    } else {
      onChange([...selected, platform]);
    }
  };

  const selectAll = () => onChange([...ALL_PLATFORMS]);
  const resetToPrimary = () => onChange([selected[0] ?? 'instagram']);

  return (
    <div ref={containerRef} className="relative">
      {/* Trigger button */}
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className={`flex w-full items-center justify-between gap-2 rounded-xl border bg-white px-3 py-2 text-left transition dark:bg-zinc-900 ${
          open
            ? 'border-zinc-900 ring-2 ring-zinc-900/10 dark:border-white dark:ring-white/10'
            : 'border-zinc-200 hover:border-zinc-300 dark:border-zinc-700 dark:hover:border-zinc-600'
        }`}
      >
        <div className="flex flex-wrap items-center gap-1.5 min-w-0">
          {selected.length === 0 ? (
            <span className="text-xs text-zinc-400">Seleccionar cuentas de redes sociales...</span>
          ) : (
            selected.map((p) => {
              const cfg = PLATFORM_CONFIG[p];
              return (
                <span
                  key={p}
                  className="inline-flex items-center gap-1.5 rounded-full border border-zinc-200/90 bg-zinc-50/90 py-0.5 pr-2 pl-1 text-[11px] font-semibold text-zinc-800 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-100"
                >
                  <PlatformIcon platform={p} className="h-4 w-4" />
                  {cfg.label}
                  {selected.length > 1 && (
                    <span
                      role="button"
                      tabIndex={-1}
                      onClick={(e) => {
                        e.stopPropagation();
                        toggle(p);
                      }}
                      className="ml-0.5 rounded-full p-0.5 text-zinc-400 hover:bg-zinc-200/80 hover:text-zinc-700 dark:hover:bg-zinc-700 dark:hover:text-zinc-100"
                      aria-label={`Quitar ${cfg.label}`}
                    >
                      <X className="h-2.5 w-2.5" />
                    </span>
                  )}
                </span>
              );
            })
          )}
        </div>
        <ChevronDown
          className={`h-4 w-4 shrink-0 text-zinc-400 transition-transform duration-200 ${
            open ? 'rotate-180 text-zinc-700 dark:text-zinc-200' : ''
          }`}
        />
      </button>

      {/* Dropdown popover */}
      {open && (
        <div className="animate-fade-in absolute top-full left-0 z-40 mt-2 w-full overflow-hidden rounded-2xl border border-zinc-200/90 bg-white shadow-xl shadow-zinc-900/12 dark:border-zinc-700/90 dark:bg-[#14161c]">
          {/* Search */}
          <div className="border-b border-zinc-100 p-2.5 dark:border-zinc-800">
            <div className="relative">
              <Search className="pointer-events-none absolute top-1/2 left-2.5 h-3.5 w-3.5 -translate-y-1/2 text-zinc-400" />
              <input
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Buscar cuenta o red..."
                className="w-full rounded-xl border border-zinc-200/90 bg-zinc-50/70 py-1.5 pr-3 pl-8 text-xs text-zinc-800 outline-none placeholder:text-zinc-400 focus:border-zinc-400 focus:bg-white dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-100"
              />
            </div>
          </div>

          {/* Account list */}
          <div className="max-h-64 overflow-y-auto py-1.5">
            <p className="px-3.5 py-1 text-[10px] font-semibold uppercase tracking-[0.12em] text-zinc-400 dark:text-zinc-500">
              Todas las cuentas ({selected.length}/{ALL_PLATFORMS.length})
            </p>

            {filteredRows.map((row) => {
              const isChecked = selected.includes(row.platform);
              return (
                <button
                  key={row.platform}
                  type="button"
                  onClick={() => toggle(row.platform)}
                  className={`flex w-full items-center gap-3 px-3.5 py-2 text-left transition ${
                    isChecked
                      ? 'bg-zinc-50/90 dark:bg-zinc-800/60'
                      : 'hover:bg-zinc-50/60 dark:hover:bg-zinc-800/35'
                  }`}
                >
                  {/* Custom crisp checkbox */}
                  <span
                    className={`flex h-4 w-4 shrink-0 items-center justify-center rounded-md border transition ${
                      isChecked
                        ? 'border-zinc-900 bg-zinc-900 text-white dark:border-white dark:bg-white dark:text-zinc-900'
                        : 'border-zinc-300 bg-white dark:border-zinc-600 dark:bg-zinc-900'
                    }`}
                  >
                    {isChecked && <Check className="h-3 w-3 stroke-[2.75]" />}
                  </span>

                  {/* Company icon + official circular platform badge overlay */}
                  <div className="relative shrink-0">
                    {client ? (
                      <ClientLogo client={client} variant="avatar" className="h-8 w-8 rounded-full" />
                    ) : (
                      <div className="flex h-8 w-8 items-center justify-center rounded-full bg-zinc-100 dark:bg-zinc-800">
                        <PlatformIcon platform={row.platform} className="h-5 w-5" />
                      </div>
                    )}
                    <span className="absolute -right-1 -bottom-0.5 flex h-4 w-4 items-center justify-center rounded-full ring-2 ring-white dark:ring-[#14161c]">
                      <PlatformIcon platform={row.platform} className="h-4 w-4" />
                    </span>
                  </div>

                  {/* Account label */}
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-xs font-semibold text-zinc-900 dark:text-zinc-100">
                      {row.accountLabel}
                    </p>
                    <p className="truncate text-[11px] text-zinc-500 dark:text-zinc-400">
                      {row.subLabel}
                    </p>
                  </div>
                </button>
              );
            })}
          </div>

          {/* Footer actions: Borrar / Seleccionar todo */}
          <div className="flex items-center justify-between border-t border-zinc-100 bg-zinc-50/70 px-3.5 py-2 dark:border-zinc-800 dark:bg-zinc-900/70">
            <button
              type="button"
              onClick={resetToPrimary}
              className="text-xs font-medium text-zinc-500 transition hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-zinc-100"
            >
              Solo principal
            </button>
            <button
              type="button"
              onClick={selectAll}
              className="text-xs font-semibold text-zinc-900 transition hover:underline dark:text-zinc-100"
            >
              Seleccionar todo
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
