import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  RefreshCw,
  ExternalLink,
  Heart,
  MessageCircle,
  Share2,
  Users,
  Eye,
  TrendingUp,
  TrendingDown,
  Printer,
  BarChart3,
  AlertCircle,
  Info,
  Link2,
} from 'lucide-react';
import type { ClientItem, SocialAnalyticsPayload } from '../types';
import { api } from '../lib/api';
import { formatRelativeTime } from '../lib/format';
import { resolveBrandTheme } from '../lib/brandTheme';
import { PlatformIcon } from './Badges';

interface AnalyticsViewProps {
  client: ClientItem;
  isSuperAdmin?: boolean;
  onOpenSocialSettings?: () => void;
  onToast: (type: 'success' | 'info' | 'error', text: string) => void;
}

type RangeOption = 7 | 30 | 90;
type PlatformFilter = 'all' | 'facebook' | 'instagram' | 'linkedin';
type ChartMetric = 'engagement' | 'reach' | 'posts';

function formatCompactNum(n: number): string {
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(1)}M`;
  if (n >= 10_000) return `${(n / 1_000).toFixed(1)}K`;
  return n.toLocaleString('es-CL');
}

function formatShortDay(isoDate: string): string {
  const [, m, d] = isoDate.split('-');
  const months = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];
  return `${Number(d)} ${months[Number(m) - 1] ?? ''}`;
}

export function AnalyticsView({
  client,
  isSuperAdmin = false,
  onOpenSocialSettings,
  onToast,
}: AnalyticsViewProps) {
  const [rangeDays, setRangeDays] = useState<RangeOption>(30);
  const [platformFilter, setPlatformFilter] = useState<PlatformFilter>('all');
  const [chartMetric, setChartMetric] = useState<ChartMetric>('engagement');
  const [data, setData] = useState<SocialAnalyticsPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);

  const brand = useMemo(
    () => resolveBrandTheme(client.brand_color, client.use_brand_theme !== false),
    [client.brand_color, client.use_brand_theme]
  );

  const loadAnalytics = useCallback(
    async (forceRefresh = false) => {
      if (forceRefresh) setRefreshing(true);
      else setLoading(true);
      try {
        const res = await api.getClientAnalytics(client.id, rangeDays, forceRefresh);
        setData(res);
        if (forceRefresh) {
          onToast('success', 'Estadísticas actualizadas en vivo desde las RRSS.');
        }
      } catch (err) {
        onToast(
          'error',
          err instanceof Error ? err.message : 'No se pudieron cargar las estadísticas.'
        );
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [client.id, rangeDays, onToast]
  );

  useEffect(() => {
    setPlatformFilter('all');
    loadAnalytics(false);
  }, [loadAnalytics]);

  // Filtered view metrics (All vs specific platform)
  const filteredMetrics = useMemo(() => {
    if (!data) return null;
    if (platformFilter === 'all') {
      return {
        followers: data.totals.followers,
        posts: data.totals.posts,
        likes: data.totals.likes,
        comments: data.totals.comments,
        shares: data.totals.shares,
        engagement: data.totals.engagement,
        reach: data.totals.reach,
        engagementDelta: data.totals.engagement_delta_pct,
        postsDelta: data.totals.posts_delta_pct,
        topPosts: data.top_posts,
        hasReach: data.totals.reach > 0,
      };
    }
    const pl = data.platforms.find((p) => p.platform === platformFilter);
    return {
      followers: pl?.followers ?? 0,
      posts: pl?.posts_count ?? 0,
      likes: pl?.likes ?? 0,
      comments: pl?.comments ?? 0,
      shares: pl?.shares ?? 0,
      engagement: pl?.engagement ?? 0,
      reach: pl?.reach ?? 0,
      engagementDelta: null,
      postsDelta: null,
      topPosts: data.top_posts.filter((p) => p.platform === platformFilter),
      hasReach: (pl?.reach ?? 0) > 0,
    };
  }, [data, platformFilter]);

  if (loading && !data) {
    return (
      <div className="surface-card flex flex-col items-center justify-center rounded-3xl py-20 text-center">
        <RefreshCw className="h-6 w-6 animate-spin text-zinc-400" />
        <p className="mt-3 text-sm font-semibold text-zinc-700 dark:text-zinc-200">
          Sincronizando métricas en vivo de {client.name}...
        </p>
        <p className="mt-1 text-xs text-zinc-400">
          Consultando seguidores, interacciones y publicaciones recientes.
        </p>
      </div>
    );
  }

  if (!data || data.connected_platforms.length === 0) {
    return (
      <div className="surface-card flex flex-col items-center justify-center rounded-3xl px-6 py-16 text-center">
        <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-zinc-100 text-zinc-500 dark:bg-zinc-800 dark:text-zinc-300">
          <BarChart3 className="h-6 w-6" />
        </div>
        <h3 className="mt-4 font-display text-base font-bold text-zinc-900 dark:text-zinc-100">
          Conecta las redes sociales de {client.name} para ver estadísticas en vivo
        </h3>
        <p className="mt-1.5 max-w-md text-xs leading-relaxed text-zinc-500 dark:text-zinc-400">
          Una vez vinculadas sus cuentas de Instagram o Facebook, PH Studio sincroniza automáticamente seguidores, interacciones y ranking de publicaciones.
        </p>
        {isSuperAdmin && onOpenSocialSettings && (
          <button
            type="button"
            onClick={onOpenSocialSettings}
            className="btn-tactile brand-solid-interactive mt-5 inline-flex items-center gap-1.5 rounded-xl px-4 py-2.5 text-xs font-semibold shadow-sm"
          >
            <Link2 className="h-3.5 w-3.5" />
            Conectar RRSS ahora
          </button>
        )}
      </div>
    );
  }

  // Native SVG Area Chart calculations
  const series = data.series;
  const values = series.map((pt) =>
    chartMetric === 'reach' ? pt.reach : chartMetric === 'posts' ? pt.posts : pt.engagement
  );
  const maxVal = Math.max(1, ...values);
  const svgW = 760;
  const svgH = 210;
  const padX = 16;
  const padY = 18;
  const plotW = svgW - padX * 2;
  const plotH = svgH - padY * 2;

  const coords = series.map((pt, idx) => {
    const x =
      series.length <= 1 ? padX + plotW / 2 : padX + (idx / (series.length - 1)) * plotW;
    const val = values[idx];
    const y = padY + plotH - (val / maxVal) * plotH;
    return { x, y, val, pt };
  });

  const linePath = coords
    .map((c, i) => `${i === 0 ? 'M' : 'L'} ${c.x.toFixed(1)} ${c.y.toFixed(1)}`)
    .join(' ');
  const areaPath =
    coords.length > 0
      ? `${linePath} L ${coords[coords.length - 1].x.toFixed(1)} ${(padY + plotH).toFixed(1)} L ${coords[0].x.toFixed(1)} ${(padY + plotH).toFixed(1)} Z`
      : '';

  const activePoint = hoverIdx !== null ? coords[hoverIdx] : null;
  const strokeColor = brand.lightBg;

  return (
    <div className="space-y-5">
      {/* Top Executive Control Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          {/* Period Switcher */}
          <div className="inline-flex rounded-xl border border-zinc-200/90 bg-white p-1 shadow-2xs dark:border-zinc-800 dark:bg-zinc-900">
            {([7, 30, 90] as const).map((days) => (
              <button
                key={days}
                type="button"
                onClick={() => setRangeDays(days)}
                className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                  rangeDays === days
                    ? 'brand-solid shadow-2xs'
                    : 'text-zinc-600 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-zinc-100'
                }`}
              >
                {days} días
              </button>
            ))}
          </div>

          {/* Platform Filter Pills */}
          <div className="inline-flex flex-wrap items-center gap-1 rounded-xl border border-zinc-200/90 bg-white p-1 shadow-2xs dark:border-zinc-800 dark:bg-zinc-900">
            <button
              type="button"
              onClick={() => setPlatformFilter('all')}
              className={`rounded-lg px-2.5 py-1.5 text-xs font-semibold transition ${
                platformFilter === 'all'
                  ? 'bg-zinc-900 text-white dark:bg-white dark:text-zinc-900'
                  : 'text-zinc-600 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-zinc-100'
              }`}
            >
              Todas ({data.connected_platforms.length})
            </button>
            {data.connected_platforms.map((pl) => (
              <button
                key={pl}
                type="button"
                onClick={() => setPlatformFilter(pl)}
                className={`inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-semibold capitalize transition ${
                  platformFilter === pl
                    ? 'bg-zinc-900 text-white dark:bg-white dark:text-zinc-900'
                    : 'text-zinc-600 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-zinc-100'
                }`}
              >
                <PlatformIcon platform={pl} className="h-3.5 w-3.5" />
                {pl === 'facebook' ? 'Facebook' : pl === 'instagram' ? 'Instagram' : 'LinkedIn'}
              </button>
            ))}
          </div>
        </div>

        {/* Sync Status + Refresh + Export PDF */}
        <div className="flex items-center gap-2">
          <span className="hidden text-[11px] font-medium text-zinc-400 sm:inline">
            Actualizado {formatRelativeTime(data.synced_at)}
          </span>
          <button
            type="button"
            disabled={refreshing}
            onClick={() => loadAnalytics(true)}
            className="btn-tactile inline-flex items-center gap-1.5 rounded-xl border border-zinc-200/90 bg-white px-3 py-2 text-xs font-semibold text-zinc-700 shadow-2xs hover:border-zinc-300 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-200"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${refreshing ? 'animate-spin' : ''}`} />
            {refreshing ? 'Sincronizando...' : 'Actualizar'}
          </button>
          <button
            type="button"
            onClick={() => window.print()}
            className="btn-tactile inline-flex items-center gap-1.5 rounded-xl border border-zinc-200/90 bg-white px-3 py-2 text-xs font-semibold text-zinc-700 shadow-2xs hover:border-zinc-300 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-200"
          >
            <Printer className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">Reporte PDF</span>
          </button>
        </div>
      </div>

      {/* 5 Executive KPI Cards */}
      {filteredMetrics && (
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
          {[
            {
              label: 'Seguidores',
              value: filteredMetrics.followers,
              icon: Users,
              delta: null,
              sub: 'Audiencia actual',
            },
            {
              label: 'Publicaciones',
              value: filteredMetrics.posts,
              icon: BarChart3,
              delta: filteredMetrics.postsDelta,
              sub: `Últimos ${rangeDays} días`,
            },
            {
              label: 'Interacciones',
              value: filteredMetrics.engagement,
              icon: TrendingUp,
              delta: filteredMetrics.engagementDelta,
              sub: 'Likes + coment. + comp.',
            },
            {
              label: 'Me gusta',
              value: filteredMetrics.likes,
              icon: Heart,
              delta: null,
              sub: `En ${rangeDays} días`,
            },
            filteredMetrics.hasReach
              ? {
                  label: 'Alcance',
                  value: filteredMetrics.reach,
                  icon: Eye,
                  delta: null,
                  sub: 'Personas alcanzadas',
                }
              : {
                  label: 'Comentarios',
                  value: filteredMetrics.comments,
                  icon: MessageCircle,
                  delta: null,
                  sub: `En ${rangeDays} días`,
                },
          ].map((kpi) => {
            const Icon = kpi.icon;
            return (
              <div key={kpi.label} className="surface-card rounded-2xl p-4">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[11px] font-semibold uppercase tracking-[0.08em] text-zinc-400 dark:text-zinc-500">
                    {kpi.label}
                  </span>
                  <Icon className="h-4 w-4 text-zinc-400" />
                </div>
                <div className="mt-2.5 flex items-baseline gap-2">
                  <span className="font-mono-num text-2xl font-bold tracking-tight text-zinc-900 dark:text-zinc-50">
                    {formatCompactNum(kpi.value)}
                  </span>
                  {kpi.delta !== null && (
                    <span
                      className={`inline-flex items-center gap-0.5 rounded-full px-1.5 py-0.5 font-mono-num text-[10px] font-bold ${
                        kpi.delta >= 0
                          ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300'
                          : 'bg-rose-50 text-rose-700 dark:bg-rose-500/15 dark:text-rose-300'
                      }`}
                    >
                      {kpi.delta >= 0 ? (
                        <TrendingUp className="h-2.5 w-2.5" />
                      ) : (
                        <TrendingDown className="h-2.5 w-2.5" />
                      )}
                      {kpi.delta >= 0 ? `+${kpi.delta}%` : `${kpi.delta}%`}
                    </span>
                  )}
                </div>
                <p className="mt-1 text-[11px] text-zinc-400 dark:text-zinc-500">{kpi.sub}</p>
              </div>
            );
          })}
        </div>
      )}

      {/* Interactive Brand-Colored SVG Area Chart */}
      <div className="surface-card rounded-3xl p-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="font-display text-sm font-bold text-zinc-900 dark:text-zinc-100">
              Rendimiento diario
            </h3>
            <p className="mt-0.5 text-xs text-zinc-500 dark:text-zinc-400">
              Evolución de los últimos {rangeDays} días · pasa el cursor para ver el detalle por fecha.
            </p>
          </div>

          <div className="inline-flex rounded-xl border border-zinc-200/80 bg-zinc-50 p-0.5 dark:border-zinc-800 dark:bg-zinc-900">
            {(
              [
                { id: 'engagement', label: 'Interacciones' },
                { id: 'posts', label: 'Publicaciones' },
                ...(data.totals.reach > 0 ? [{ id: 'reach', label: 'Alcance' }] : []),
              ] as Array<{ id: ChartMetric; label: string }>
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setChartMetric(tab.id)}
                className={`rounded-lg px-2.5 py-1 text-[11px] font-semibold transition ${
                  chartMetric === tab.id
                    ? 'bg-white text-zinc-900 shadow-2xs dark:bg-zinc-800 dark:text-white'
                    : 'text-zinc-500 hover:text-zinc-800 dark:text-zinc-400'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>
        </div>

        <div className="relative mt-4">
          <svg
            viewBox={`0 0 ${svgW} ${svgH}`}
            className="h-52 w-full overflow-visible"
            onMouseLeave={() => setHoverIdx(null)}
          >
            <defs>
              <linearGradient id="phBrandAreaGrad" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor={strokeColor} stopOpacity="0.24" />
                <stop offset="100%" stopColor={strokeColor} stopOpacity="0.01" />
              </linearGradient>
            </defs>

            {/* Subtle horizontal gridlines */}
            {[0, 0.5, 1].map((ratio) => {
              const y = padY + plotH * (1 - ratio);
              return (
                <g key={ratio}>
                  <line
                    x1={padX}
                    x2={svgW - padX}
                    y1={y}
                    y2={y}
                    stroke="currentColor"
                    strokeDasharray="3 4"
                    className="text-zinc-200 dark:text-zinc-800"
                  />
                  <text
                    x={padX}
                    y={y - 4}
                    className="fill-zinc-400 font-mono text-[9.5px]"
                  >
                    {formatCompactNum(Math.round(maxVal * ratio))}
                  </text>
                </g>
              );
            })}

            {areaPath && <path d={areaPath} fill="url(#phBrandAreaGrad)" />}
            {linePath && (
              <path
                d={linePath}
                fill="none"
                stroke={strokeColor}
                strokeWidth="2.5"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            )}

            {/* Hover vertical guide & active dot */}
            {activePoint && (
              <g>
                <line
                  x1={activePoint.x}
                  x2={activePoint.x}
                  y1={padY}
                  y2={padY + plotH}
                  stroke={strokeColor}
                  strokeOpacity="0.35"
                  strokeDasharray="3 3"
                />
                <circle
                  cx={activePoint.x}
                  cy={activePoint.y}
                  r="5"
                  fill={strokeColor}
                  stroke="#ffffff"
                  strokeWidth="2"
                />
              </g>
            )}

            {/* Invisible hover hit zones */}
            {coords.map((c, idx) => (
              <rect
                key={c.pt.date}
                x={c.x - plotW / Math.max(coords.length * 2, 1)}
                y={0}
                width={plotW / Math.max(coords.length, 1)}
                height={svgH}
                fill="transparent"
                onMouseEnter={() => setHoverIdx(idx)}
              />
            ))}
          </svg>

          {/* X-axis clean labels */}
          {series.length > 1 && (
            <div className="mt-1 flex items-center justify-between px-3 font-mono-num text-[10px] text-zinc-400">
              <span>{formatShortDay(series[0].date)}</span>
              <span>{formatShortDay(series[Math.floor(series.length / 2)].date)}</span>
              <span>{formatShortDay(series[series.length - 1].date)}</span>
            </div>
          )}

          {/* Floating Tooltip */}
          {activePoint && (
            <div className="pointer-events-none absolute top-2 right-3 rounded-xl border border-zinc-800 bg-zinc-950/92 px-3 py-2 text-[11px] text-white shadow-lg backdrop-blur-xs">
              <p className="font-mono-num font-bold">{formatShortDay(activePoint.pt.date)}</p>
              <p className="mt-0.5 text-zinc-300">
                Interacciones: <strong className="text-white">{activePoint.pt.engagement}</strong> · Posts:{' '}
                <strong className="text-white">{activePoint.pt.posts}</strong>
                {activePoint.pt.reach > 0 && (
                  <>
                    {' '}
                    · Alcance: <strong className="text-white">{formatCompactNum(activePoint.pt.reach)}</strong>
                  </>
                )}
              </p>
            </div>
          )}
        </div>
      </div>

      {/* Per-Platform Breakdown + Top Posts Grid */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
        {/* Per-Network Breakdown */}
        <div className="surface-card rounded-3xl p-5 lg:col-span-4">
          <h3 className="font-display text-sm font-bold text-zinc-900 dark:text-zinc-100">
            Desglose por red
          </h3>
          <div className="mt-4 space-y-3">
            {data.platforms.map((pl) => (
              <div
                key={pl.platform}
                className="rounded-2xl border border-zinc-200/75 bg-zinc-50/70 p-3.5 dark:border-zinc-800 dark:bg-zinc-900/50"
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="flex min-w-0 items-center gap-2">
                    <PlatformIcon platform={pl.platform} className="h-5 w-5 shrink-0" />
                    <div className="min-w-0">
                      <p className="truncate text-xs font-bold text-zinc-900 dark:text-zinc-100">
                        {pl.account_name}
                      </p>
                      {pl.account_handle && (
                        <p className="truncate text-[10.5px] text-zinc-400">{pl.account_handle}</p>
                      )}
                    </div>
                  </div>
                  <span className="font-mono-num text-xs font-bold text-zinc-800 dark:text-zinc-200">
                    {formatCompactNum(pl.followers)} seg.
                  </span>
                </div>

                {pl.error ? (
                  <p className="mt-2 flex items-center gap-1.5 text-[11px] text-rose-600 dark:text-rose-400">
                    <AlertCircle className="h-3.5 w-3.5 shrink-0" />
                    {pl.error}
                  </p>
                ) : (
                  <div className="mt-3 grid grid-cols-3 gap-2 border-t border-zinc-200/60 pt-2.5 text-center dark:border-zinc-800">
                    <div>
                      <p className="font-mono-num text-xs font-bold text-zinc-900 dark:text-zinc-100">
                        {pl.posts_count}
                      </p>
                      <p className="text-[10px] text-zinc-400">Posts</p>
                    </div>
                    <div>
                      <p className="font-mono-num text-xs font-bold text-zinc-900 dark:text-zinc-100">
                        {formatCompactNum(pl.likes)}
                      </p>
                      <p className="text-[10px] text-zinc-400">Likes</p>
                    </div>
                    <div>
                      <p className="font-mono-num text-xs font-bold text-zinc-900 dark:text-zinc-100">
                        {formatCompactNum(pl.comments)}
                      </p>
                      <p className="text-[10px] text-zinc-400">Coment.</p>
                    </div>
                  </div>
                )}
              </div>
            ))}
          </div>

          {isSuperAdmin && data.insights_hint && (
            <div className="mt-4 flex items-start gap-2 rounded-2xl border border-zinc-200/70 bg-zinc-50/70 p-3 text-[11px] text-zinc-500 dark:border-zinc-800 dark:bg-zinc-900/40 dark:text-zinc-400">
              <Info className="mt-0.5 h-3.5 w-3.5 shrink-0 text-zinc-400" />
              <span>
                Para sumar <strong>Alcance / Impresiones diarias</strong>, agrega{' '}
                <code className="rounded bg-zinc-200/70 px-1 py-0.5 text-[10px] dark:bg-zinc-800">
                  read_insights
                </code>{' '}
                e{' '}
                <code className="rounded bg-zinc-200/70 px-1 py-0.5 text-[10px] dark:bg-zinc-800">
                  instagram_manage_insights
                </code>{' '}
                al token de Meta.
              </span>
            </div>
          )}
        </div>

        {/* Top Performing Posts */}
        <div className="surface-card rounded-3xl p-5 lg:col-span-8">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h3 className="font-display text-sm font-bold text-zinc-900 dark:text-zinc-100">
                Top publicaciones del período
              </h3>
              <p className="mt-0.5 text-xs text-zinc-500 dark:text-zinc-400">
                Ordenadas por mayor interacción real en los últimos {rangeDays} días.
              </p>
            </div>
          </div>

          {!filteredMetrics || filteredMetrics.topPosts.length === 0 ? (
            <div className="mt-6 rounded-2xl border border-dashed border-zinc-200 py-10 text-center text-xs text-zinc-400 dark:border-zinc-800">
              No se registraron publicaciones en este rango de fechas.
            </div>
          ) : (
            <div className="mt-4 space-y-2.5">
              {filteredMetrics.topPosts.map((post, i) => (
                <div
                  key={`${post.platform}-${post.id}`}
                  className="flex items-center gap-3 rounded-2xl border border-zinc-200/75 bg-white p-2.5 transition hover:border-zinc-300 dark:border-zinc-800 dark:bg-zinc-900/50"
                >
                  <span className="font-mono-num w-5 shrink-0 text-center text-xs font-bold text-zinc-400">
                    #{i + 1}
                  </span>

                  <div className="relative h-12 w-12 shrink-0 overflow-hidden rounded-xl border border-zinc-200/80 bg-zinc-100 dark:border-zinc-800 dark:bg-zinc-800">
                    {post.thumbnail ? (
                      <img
                        src={post.thumbnail}
                        alt=""
                        className="h-full w-full object-cover"
                        loading="lazy"
                      />
                    ) : (
                      <div className="flex h-full w-full items-center justify-center">
                        <PlatformIcon platform={post.platform} className="h-5 w-5" />
                      </div>
                    )}
                  </div>

                  <div className="min-w-0 flex-1">
                    <p className="line-clamp-1 text-xs font-semibold text-zinc-900 dark:text-zinc-100">
                      {post.caption}
                    </p>
                    <div className="mt-1 flex flex-wrap items-center gap-2 text-[11px] text-zinc-400">
                      <span className="inline-flex items-center gap-1 capitalize">
                        <PlatformIcon platform={post.platform} className="h-3 w-3" />
                        {post.platform}
                      </span>
                      {post.created_at && (
                        <span>· {formatShortDay(post.created_at.slice(0, 10))}</span>
                      )}
                    </div>
                  </div>

                  <div className="hidden items-center gap-3 font-mono-num text-xs font-semibold text-zinc-700 dark:text-zinc-300 sm:flex">
                    <span className="inline-flex items-center gap-1" title="Me gusta">
                      <Heart className="h-3.5 w-3.5 text-rose-500" />
                      {formatCompactNum(post.likes)}
                    </span>
                    <span className="inline-flex items-center gap-1" title="Comentarios">
                      <MessageCircle className="h-3.5 w-3.5 text-indigo-500" />
                      {formatCompactNum(post.comments)}
                    </span>
                    {post.shares > 0 && (
                      <span className="inline-flex items-center gap-1" title="Compartidos">
                        <Share2 className="h-3.5 w-3.5 text-emerald-500" />
                        {formatCompactNum(post.shares)}
                      </span>
                    )}
                  </div>

                  {post.permalink && (
                    <a
                      href={post.permalink}
                      target="_blank"
                      rel="noreferrer"
                      title="Abrir publicación original"
                      className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-xl border border-zinc-200/80 text-zinc-500 transition hover:bg-zinc-100 hover:text-zinc-900 dark:border-zinc-800 dark:hover:bg-zinc-800 dark:hover:text-white"
                    >
                      <ExternalLink className="h-3.5 w-3.5" />
                    </a>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
