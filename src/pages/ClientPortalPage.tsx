import { useCallback, useEffect, useMemo, useState } from 'react';
import { useParams, useNavigate, Link } from 'react-router-dom';
import {
  Calendar as CalendarIcon,
  LayoutGrid,
  List,
  ChevronLeft,
  ChevronRight,
  Sun,
  Moon,
  ArrowLeft,
  ArrowRight,
  LogOut,
  KeyRound,
  Search,
  Menu,
  X,
  BarChart3,
} from 'lucide-react';
import type { ClientItem, Platform, PostItem, PostStatus } from '../types';
import { api, ApiError } from '../lib/api';
import { MONTHS_ES, formatUserIdentity, parseISODate } from '../lib/format';
import { getBrandThemeStyle } from '../lib/brandTheme';
import { CalendarGrid } from '../components/CalendarGrid';
import { FeedGrid } from '../components/FeedGrid';
import { EditorialTable } from '../components/EditorialTable';
import { AnalyticsView } from '../components/AnalyticsView';
import { ReviewModal } from '../components/ReviewModal';
import { ClientLogo } from '../components/ClientLogo';
import { StudioMark } from '../components/StudioMark';
import { ChangePasswordModal } from '../components/ChangePasswordModal';
import { useAuth } from '../context/AuthContext';
import type { ThemeMode } from '../hooks/useTheme';

interface ClientPortalPageProps {
  theme: ThemeMode;
  onToggleTheme: () => void;
  onToast: (type: 'success' | 'info' | 'error', text: string) => void;
}

type ViewTab = 'calendar' | 'feed' | 'table' | 'analytics';

export function ClientPortalPage({
  theme,
  onToggleTheme,
  onToast,
}: ClientPortalPageProps) {
  const { shareToken } = useParams<{ shareToken: string }>();
  const navigate = useNavigate();
  const { user, accessibleClients, logout, refreshAuth } = useAuth();

  const [client, setClient] = useState<ClientItem | null>(null);
  const [posts, setPosts] = useState<PostItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [errorState, setErrorState] = useState<'none' | 'not_found' | 'forbidden'>('none');

  const [view, setView] = useState<ViewTab>('calendar');
  const [statusFilter, setStatusFilter] = useState<PostStatus | 'all'>('all');
  const [platformFilter, setPlatformFilter] = useState<Platform | 'all'>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [activeMonth, setActiveMonth] = useState<{ year: number; month: number }>(() => {
    const now = new Date();
    return { year: now.getFullYear(), month: now.getMonth() + 1 };
  });
  const [selectedPostId, setSelectedPostId] = useState<string | null>(null);
  const [showPasswordModal, setShowPasswordModal] = useState(false);
  const [mobileNavOpen, setMobileNavOpen] = useState(false);

  const loadPortal = useCallback(async () => {
    if (!shareToken) return;
    setLoading(true);
    try {
      const data = await api.getPortal(shareToken);
      setClient(data.client);
      setPosts(data.posts);
      setErrorState('none');
      setSelectedPostId(null);
      setStatusFilter('all');
      setPlatformFilter('all');
      setSearchQuery('');
    } catch (err) {
      if (err instanceof ApiError && err.status === 403) {
        setErrorState('forbidden');
      } else {
        setErrorState('not_found');
      }
    } finally {
      setLoading(false);
    }
  }, [shareToken]);

  useEffect(() => {
    loadPortal();
  }, [loadPortal]);

  const monthPosts = useMemo(() => {
    return posts.filter((p) => {
      const { year, month } = parseISODate(p.scheduled_date);
      return year === activeMonth.year && month === activeMonth.month;
    });
  }, [posts, activeMonth]);

  const calendarPosts = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return posts.filter((p) => {
      if (statusFilter === 'approved') {
        if (p.status !== 'approved' && p.status !== 'published') return false;
      } else if (statusFilter !== 'all' && p.status !== statusFilter) {
        return false;
      }
      if (platformFilter !== 'all') {
        const list = p.platforms?.length ? p.platforms : [p.platform];
        if (!list.includes(platformFilter)) return false;
      }
      if (
        q &&
        !p.title.toLowerCase().includes(q) &&
        !p.copy.toLowerCase().includes(q) &&
        !p.pillar.toLowerCase().includes(q)
      ) {
        return false;
      }
      return true;
    });
  }, [posts, statusFilter, platformFilter, searchQuery]);

  const filteredPosts = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return monthPosts.filter((p) => {
      if (statusFilter === 'approved') {
        if (p.status !== 'approved' && p.status !== 'published') return false;
      } else if (statusFilter !== 'all' && p.status !== statusFilter) {
        return false;
      }
      if (platformFilter !== 'all') {
        const list = p.platforms?.length ? p.platforms : [p.platform];
        if (!list.includes(platformFilter)) return false;
      }
      if (
        q &&
        !p.title.toLowerCase().includes(q) &&
        !p.copy.toLowerCase().includes(q) &&
        !p.pillar.toLowerCase().includes(q)
      ) {
        return false;
      }
      return true;
    });
  }, [monthPosts, statusFilter, platformFilter, searchQuery]);

  const metrics = useMemo(() => {
    const total = monthPosts.length;
    const approved = monthPosts.filter(
      (p) => p.status === 'approved' || p.status === 'published'
    ).length;
    const pending = monthPosts.filter((p) => p.status === 'pending').length;
    const changes = monthPosts.filter((p) => p.status === 'changes_requested').length;
    const pct = total > 0 ? Math.round((approved / total) * 100) : 0;
    return { total, approved, pending, changes, pct };
  }, [monthPosts]);

  // Live stats for the currently active company in the sidebar
  const liveClientStats = useMemo(() => {
    const total = posts.length;
    const approved = posts.filter((p) => p.status === 'approved' || p.status === 'published').length;
    const pending = posts.filter((p) => p.status === 'pending').length;
    const changes_requested = posts.filter((p) => p.status === 'changes_requested').length;
    return { total, approved, pending, changes_requested };
  }, [posts]);

  const nextActionablePost = useMemo(() => {
    return (
      monthPosts.find((p) => p.status === 'pending') ||
      monthPosts.find((p) => p.status === 'changes_requested') ||
      monthPosts[0] ||
      null
    );
  }, [monthPosts]);

  const reviewList = useMemo(() => {
    const base = view === 'calendar' ? calendarPosts : filteredPosts;
    return [...base].sort((a, b) =>
      `${a.scheduled_date} ${a.scheduled_time}`.localeCompare(
        `${b.scheduled_date} ${b.scheduled_time}`
      )
    );
  }, [view, calendarPosts, filteredPosts]);

  const selectedIndex = useMemo(
    () => reviewList.findIndex((p) => p.id === selectedPostId),
    [reviewList, selectedPostId]
  );

  const selectedPost = useMemo(
    () => posts.find((p) => p.id === selectedPostId) ?? null,
    [posts, selectedPostId]
  );

  const shiftMonth = (delta: number) => {
    setActiveMonth((prev) => {
      const dt = new Date(prev.year, prev.month - 1 + delta, 1);
      return { year: dt.getFullYear(), month: dt.getMonth() + 1 };
    });
  };

  const handleStatusChange = async (postId: string, status: PostStatus, comment?: string) => {
    try {
      const updated = await api.updatePostStatus(postId, { status, comment });
      setPosts((prev) => prev.map((p) => (p.id === postId ? updated : p)));
      refreshAuth();
      onToast(
        'success',
        status === 'approved'
          ? 'Publicación aprobada con éxito.'
          : status === 'pending'
            ? 'Publicación devuelta a pendiente de revisión.'
            : 'Observaciones enviadas al equipo editorial.'
      );
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'No se pudo actualizar el estado.');
    }
  };

  const handleAddComment = async (postId: string, body: string) => {
    try {
      const created = await api.addComment(postId, { body });
      setPosts((prev) =>
        prev.map((p) =>
          p.id === postId ? { ...p, comments: [...p.comments, created] } : p
        )
      );
      onToast('success', 'Comentario agregado.');
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Error al enviar comentario.');
    }
  };

  const handleEditComment = async (commentId: string, body: string) => {
    try {
      const updated = await api.updateComment(commentId, body);
      setPosts((prev) =>
        prev.map((p) => ({
          ...p,
          comments: p.comments.map((c) => (c.id === commentId ? { ...c, body: updated.body } : c)),
        }))
      );
      onToast('success', 'Comentario actualizado.');
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'No se pudo editar el comentario.');
    }
  };

  const handleDeleteComment = async (commentId: string) => {
    try {
      await api.deleteComment(commentId);
      setPosts((prev) =>
        prev.map((p) => ({
          ...p,
          comments: p.comments.filter((c) => c.id !== commentId),
        }))
      );
      onToast('info', 'Comentario eliminado.');
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'No se pudo eliminar el comentario.');
    }
  };

  const handleLogout = async () => {
    await logout();
    navigate('/login', { replace: true });
  };

  if (loading) {
    return (
      <div className="flex min-h-screen items-center justify-center">
        <div className="flex items-center gap-3 text-sm font-medium text-zinc-500">
          <div className="h-4 w-4 animate-spin rounded-full border-2 border-zinc-400 border-t-transparent" />
          Cargando calendario editorial...
        </div>
      </div>
    );
  }

  if (errorState !== 'none' || !client || !user) {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center px-6 text-center">
        <div className="surface-card max-w-md rounded-3xl p-8">
          <h1 className="font-display text-xl font-bold text-zinc-900 dark:text-zinc-100">
            {errorState === 'forbidden'
              ? 'Acceso restringido a esta empresa'
              : 'Calendario no encontrado'}
          </h1>
          <p className="mt-2 text-sm text-zinc-500 dark:text-zinc-400">
            {errorState === 'forbidden'
              ? 'Tu cuenta no tiene permisos asignados para ver esta empresa. Si necesitas acceso, solicítalo a tu Growth & Content Manager.'
              : 'Verifica el enlace o vuelve a una de tus empresas asignadas.'}
          </p>
          <div className="mt-5 flex flex-wrap items-center justify-center gap-2">
            {user?.global_role === 'admin' ? (
              <Link
                to="/"
                className="btn-tactile inline-flex items-center gap-2 rounded-xl bg-zinc-900 px-4 py-2.5 text-xs font-semibold text-white hover:bg-zinc-800 dark:bg-white dark:text-zinc-900"
              >
                <ArrowLeft className="h-4 w-4" />
                Volver al panel admin
              </Link>
            ) : accessibleClients.length > 0 ? (
              <Link
                to={`/c/${accessibleClients[0].share_token}`}
                className="btn-tactile inline-flex items-center gap-2 rounded-xl bg-zinc-900 px-4 py-2.5 text-xs font-semibold text-white hover:bg-zinc-800 dark:bg-white dark:text-zinc-900"
              >
                Ir a {accessibleClients[0].name}
              </Link>
            ) : null}
            <button
              type="button"
              onClick={handleLogout}
              className="rounded-xl border border-zinc-200 px-4 py-2.5 text-xs font-semibold text-zinc-600 hover:bg-zinc-100 dark:border-zinc-700 dark:text-zinc-300"
            >
              Cerrar sesión
            </button>
          </div>
        </div>
      </div>
    );
  }

  const sidebarCompanies =
    accessibleClients.length > 0 ? accessibleClients : [client];
  const isMultiCompany = sidebarCompanies.length > 1;
  const userIdentity = formatUserIdentity(user.name, user.title);

  // Compact circular progress ring
  const ringRadius = 20;
  const ringCircumference = 2 * Math.PI * ringRadius;
  const ringOffset = ringCircumference * (1 - metrics.pct / 100);
  const hasFilters =
    statusFilter !== 'all' || platformFilter !== 'all' || searchQuery.trim() !== '';

  return (
    <div
      style={getBrandThemeStyle(client.brand_color, client.use_brand_theme !== false)}
      className="flex min-h-screen flex-col lg:flex-row"
    >
      {/* MOBILE TOP APP BAR (< lg only — Desktop untouched) */}
      <div className="sticky top-0 z-30 flex h-14 items-center justify-between gap-2 border-b border-zinc-200/80 bg-white/95 px-3.5 backdrop-blur-xl dark:border-zinc-800/80 dark:bg-[#111318]/95 lg:hidden">
        <div className="flex min-w-0 items-center gap-2.5">
          <button
            type="button"
            onClick={() => setMobileNavOpen(true)}
            aria-label="Abrir menú de marcas"
            className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-zinc-200/80 bg-zinc-50 text-zinc-700 active:bg-zinc-200 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-200"
          >
            <Menu className="h-4.5 w-4.5" />
          </button>
          <div className="flex min-w-0 items-center gap-2">
            <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-zinc-900 text-white dark:bg-white dark:text-zinc-900">
              <StudioMark className="h-3.5 w-3.5" />
            </div>
            <div className="min-w-0 leading-tight">
              <p className="truncate font-display text-xs font-extrabold text-zinc-900 dark:text-zinc-100">
                {client.name}
              </p>
              <p className="truncate text-[10px] font-medium text-zinc-400">
                PH Studio · Publishing Hub
              </p>
            </div>
          </div>
        </div>

        <div className="flex shrink-0 items-center gap-1.5">
          {nextActionablePost && (
            <button
              type="button"
              onClick={() => setSelectedPostId(nextActionablePost.id)}
              className="inline-flex h-9 items-center gap-1 rounded-xl bg-zinc-900 px-3 text-xs font-semibold text-white shadow-2xs dark:bg-white dark:text-zinc-900"
            >
              Revisar
              <ArrowRight className="h-3.5 w-3.5" />
            </button>
          )}
          <button
            type="button"
            onClick={onToggleTheme}
            aria-label="Cambiar tema"
            className="inline-flex h-9 w-9 items-center justify-center rounded-xl border border-zinc-200/80 bg-zinc-50 text-zinc-600 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-300"
          >
            {theme === 'light' ? <Moon className="h-4 w-4" /> : <Sun className="h-4 w-4" />}
          </button>
        </div>
      </div>

      {/* MOBILE DRAWER BACKDROP (< lg only) */}
      {mobileNavOpen && (
        <div
          onClick={() => setMobileNavOpen(false)}
          className="fixed inset-0 z-40 bg-zinc-950/50 backdrop-blur-xs transition-opacity lg:hidden"
        />
      )}

      {/* LEFT SIDEBAR: Slide-over Drawer on Mobile (< lg), Sticky Sidebar on Desktop (lg:) */}
      <aside
        className={`fixed inset-y-0 left-0 z-50 flex w-[285px] max-w-[85vw] flex-col border-r border-zinc-200/80 bg-white shadow-2xl transition-transform duration-200 ease-out dark:border-zinc-800/80 dark:bg-[#111318] lg:sticky lg:top-0 lg:z-auto lg:h-screen lg:w-72 lg:max-w-none lg:shrink-0 lg:translate-x-0 lg:shadow-none ${
          mobileNavOpen ? 'translate-x-0' : '-translate-x-full'
        }`}
      >
        {/* Studio Brand Header */}
        <div className="flex items-center justify-between border-b border-zinc-200/70 px-5 py-4 dark:border-zinc-800/80">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-zinc-900 text-white shadow-xs dark:bg-white dark:text-zinc-900">
              <StudioMark className="h-4.5 w-4.5" />
            </div>
            <div>
              <p className="font-display text-sm font-extrabold tracking-tight text-zinc-900 dark:text-zinc-100">
                PH Studio
              </p>
              <p className="text-[11px] font-medium text-zinc-400 dark:text-zinc-500">
                Publishing Hub
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={onToggleTheme}
              title={theme === 'light' ? 'Activar modo oscuro' : 'Activar modo claro'}
              className="hidden rounded-xl p-2 text-zinc-500 transition hover:bg-zinc-100 hover:text-zinc-900 dark:hover:bg-zinc-800 dark:hover:text-zinc-100 lg:inline-flex"
            >
              {theme === 'light' ? <Moon className="h-4 w-4" /> : <Sun className="h-4 w-4" />}
            </button>
            <button
              type="button"
              onClick={() => setMobileNavOpen(false)}
              aria-label="Cerrar menú"
              className="inline-flex rounded-xl p-2 text-zinc-500 hover:bg-zinc-100 hover:text-zinc-900 dark:hover:bg-zinc-800 dark:hover:text-zinc-100 lg:hidden"
            >
              <X className="h-4.5 w-4.5" />
            </button>
          </div>
        </div>

        {/* Client Companies / Brands List */}
        <div className="flex-1 overflow-y-auto px-3 py-4">
          <div className="mb-2.5 flex items-center justify-between px-2">
            <span className="text-[11px] font-semibold uppercase tracking-wider text-zinc-400">
              {isMultiCompany
                ? `Mis empresas (${sidebarCompanies.length})`
                : 'Mi espacio de marca'}
            </span>
          </div>

          <div className="space-y-1">
            {sidebarCompanies.map((c) => {
              const isSelected = c.id === client.id;
              const stats = isSelected ? liveClientStats : c.stats;
              const approvedCount = stats?.approved ?? 0;
              const totalCount = stats?.total ?? 0;
              const pendingCount = stats?.pending ?? 0;
              const changesCount = stats?.changes_requested ?? 0;

              return (
                <button
                  key={c.id}
                  type="button"
                  onClick={() => {
                    setMobileNavOpen(false);
                    if (!isSelected) {
                      navigate(`/c/${c.share_token}`);
                    }
                  }}
                  className={`flex w-full items-center gap-3 rounded-2xl px-3 py-2.5 text-left transition ${
                    isSelected
                      ? 'brand-solid shadow-sm'
                      : 'text-zinc-700 hover:bg-zinc-100/80 dark:text-zinc-300 dark:hover:bg-zinc-800/60'
                  }`}
                >
                  <ClientLogo client={c} variant="avatar" />
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-xs font-semibold">{c.name}</p>
                    <p
                      className={`truncate text-[11px] ${
                        isSelected
                          ? 'opacity-80'
                          : 'text-zinc-400 dark:text-zinc-500'
                      }`}
                    >
                      {approvedCount}/{totalCount} aprobadas
                    </p>
                  </div>

                  {changesCount > 0 ? (
                    <span
                      title={`${changesCount} con observaciones`}
                      className={`font-mono-num inline-flex h-5 min-w-5 items-center justify-center rounded-full px-1.5 text-[10px] font-bold ${
                        isSelected
                          ? 'bg-rose-500 text-white'
                          : 'bg-rose-100 text-rose-700 dark:bg-rose-500/20 dark:text-rose-300'
                      }`}
                    >
                      {changesCount}
                    </span>
                  ) : pendingCount > 0 ? (
                    <span
                      title={`${pendingCount} pendiente${pendingCount > 1 ? 's' : ''} de revisar`}
                      className={`font-mono-num inline-flex h-5 min-w-5 items-center justify-center rounded-full px-1.5 text-[10px] font-bold ${
                        isSelected
                          ? 'bg-amber-400 text-zinc-950'
                          : 'bg-amber-100 text-amber-800 dark:bg-amber-500/20 dark:text-amber-300'
                      }`}
                    >
                      {pendingCount}
                    </span>
                  ) : null}
                </button>
              );
            })}
          </div>
        </div>

        {/* Bottom Navigation & User Profile */}
        <div className="border-t border-zinc-200/70 px-3 py-3 dark:border-zinc-800/80">
          <p className="mb-1.5 px-2.5 text-[10px] font-semibold uppercase tracking-[0.12em] text-zinc-400 dark:text-zinc-500">
            Vistas del calendario
          </p>
          <div className="space-y-0.5">
            <button
              type="button"
              onClick={() => {
                setView('calendar');
                setMobileNavOpen(false);
              }}
              className={`group flex w-full items-center gap-2.5 rounded-xl px-2.5 py-2 text-xs font-medium transition ${
                view === 'calendar'
                  ? 'bg-zinc-100 font-semibold text-zinc-950 dark:bg-zinc-800/80 dark:text-white'
                  : 'text-zinc-600 hover:bg-zinc-100/70 hover:text-zinc-950 dark:text-zinc-300 dark:hover:bg-zinc-800/50 dark:hover:text-white'
              }`}
            >
              <CalendarIcon className="h-4 w-4 text-zinc-400 group-hover:text-zinc-700 dark:group-hover:text-zinc-200" />
              <span>Calendario mensual</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setView('feed');
                setMobileNavOpen(false);
              }}
              className={`group flex w-full items-center gap-2.5 rounded-xl px-2.5 py-2 text-xs font-medium transition ${
                view === 'feed'
                  ? 'bg-zinc-100 font-semibold text-zinc-950 dark:bg-zinc-800/80 dark:text-white'
                  : 'text-zinc-600 hover:bg-zinc-100/70 hover:text-zinc-950 dark:text-zinc-300 dark:hover:bg-zinc-800/50 dark:hover:text-white'
              }`}
            >
              <LayoutGrid className="h-4 w-4 text-zinc-400 group-hover:text-zinc-700 dark:group-hover:text-zinc-200" />
              <span>Vista Feed</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setView('table');
                setMobileNavOpen(false);
              }}
              className={`group flex w-full items-center gap-2.5 rounded-xl px-2.5 py-2 text-xs font-medium transition ${
                view === 'table'
                  ? 'bg-zinc-100 font-semibold text-zinc-950 dark:bg-zinc-800/80 dark:text-white'
                  : 'text-zinc-600 hover:bg-zinc-100/70 hover:text-zinc-950 dark:text-zinc-300 dark:hover:bg-zinc-800/50 dark:hover:text-white'
              }`}
            >
              <List className="h-4 w-4 text-zinc-400 group-hover:text-zinc-700 dark:group-hover:text-zinc-200" />
              <span>Lista editorial</span>
            </button>

            {(user.global_role === 'admin' || user.global_role === 'manager') && (
              <Link
                to="/"
                className="group mt-1 flex w-full items-center gap-2.5 rounded-xl border border-zinc-200/80 bg-zinc-50/70 px-2.5 py-2 text-xs font-semibold text-zinc-700 transition hover:border-zinc-300 hover:bg-white hover:text-zinc-950 dark:border-zinc-800 dark:bg-zinc-900/60 dark:text-zinc-200 dark:hover:bg-zinc-800"
              >
                <ArrowLeft className="h-3.5 w-3.5 text-zinc-400 transition group-hover:-translate-x-0.5 group-hover:text-zinc-800 dark:group-hover:text-white" />
                <span>{user.global_role === 'admin' ? 'Volver al Panel Admin' : 'Volver al Panel'}</span>
              </Link>
            )}
          </div>

          {/* Clean User Profile Footer */}
          <div className="mt-3 flex items-center gap-2.5 rounded-2xl border border-zinc-200/75 bg-zinc-50/75 p-2.5 dark:border-zinc-800 dark:bg-zinc-900/60">
            <div className="brand-solid flex h-8 w-8 shrink-0 items-center justify-center rounded-xl text-[11px] font-bold">
              {userIdentity.initials}
            </div>
            <div className="min-w-0 flex-1">
              <p className="truncate text-xs font-semibold text-zinc-900 dark:text-zinc-100">
                {userIdentity.displayName}
              </p>
              <p className="truncate text-[10.5px] text-zinc-400">
                {userIdentity.displayTitle || user.email}
              </p>
            </div>
            <div className="flex shrink-0 items-center gap-0.5">
              <button
                type="button"
                onClick={() => setShowPasswordModal(true)}
                title="Cambiar contraseña"
                className="rounded-lg p-1.5 text-zinc-400 transition hover:bg-zinc-200/70 hover:text-zinc-800 dark:hover:bg-zinc-800 dark:hover:text-zinc-100"
              >
                <KeyRound className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                onClick={handleLogout}
                title="Cerrar sesión"
                className="rounded-lg p-1.5 text-zinc-400 transition hover:bg-rose-50 hover:text-rose-600 dark:hover:bg-rose-500/15 dark:hover:text-rose-400"
              >
                <LogOut className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>
        </div>
      </aside>

      {/* MAIN CLIENT WORKSPACE */}
      <main className="flex-1 px-4 py-6 sm:px-6 lg:px-8">
        <div className="mx-auto max-w-7xl space-y-6">
          {/* Brand Command Masthead */}
          <header className="surface-card relative overflow-hidden rounded-3xl">
            {/* Whisper-thin brand accent hairline */}
            <div className="h-[3px] w-full" style={{ backgroundColor: client.brand_color }} />

            <div className="px-4 py-4 sm:px-6 sm:py-5">
              <div className="flex flex-col justify-between gap-4 xl:flex-row xl:items-center">
                <div className="flex min-w-0 flex-1 flex-col items-start gap-2.5 sm:flex-row sm:items-center sm:gap-3.5">
                  <ClientLogo client={client} variant="header" />
                  <div className="hidden h-7 w-px shrink-0 bg-zinc-200/90 dark:bg-zinc-800 sm:block" />
                  <div className="min-w-0 w-full flex-1">
                    <div className="flex flex-wrap items-center gap-2.5">
                      <h1 className="truncate font-display text-lg font-bold tracking-tight text-zinc-900 dark:text-zinc-50 sm:text-xl">
                        {client.name}
                      </h1>
                      <span className="hidden items-center gap-1.5 rounded-full border border-zinc-200/80 bg-zinc-50/90 px-2.5 py-0.5 text-[10.5px] font-medium text-zinc-500 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-400 sm:inline-flex">
                        <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" />
                        Espacio privado
                      </span>
                    </div>
                    <p className="mt-0.5 truncate text-xs text-zinc-500 dark:text-zinc-400">
                      {[client.handle, client.industry, client.location]
                        .filter(Boolean)
                        .join(' · ')}
                    </p>
                  </div>
                </div>

                {/* Progress Ring + Dominant Review CTA */}
                <div className="flex w-full shrink-0 flex-col gap-2.5 sm:w-auto sm:flex-row sm:flex-wrap sm:items-center sm:gap-3.5">
                  <div className="flex items-center justify-between gap-2.5 rounded-2xl border border-zinc-200/75 bg-zinc-50/70 px-3 py-1.5 dark:border-zinc-800 dark:bg-zinc-900/60 sm:justify-start">
                    <div className="flex items-center gap-2.5">
                      <div className="relative flex h-11 w-11 shrink-0 items-center justify-center">
                        <svg className="h-11 w-11 -rotate-90" viewBox="0 0 48 48">
                          <circle
                            cx="24"
                            cy="24"
                            r={ringRadius}
                            fill="none"
                            stroke="currentColor"
                            strokeWidth="3.5"
                            className="text-zinc-200/80 dark:text-zinc-800"
                          />
                          <circle
                            cx="24"
                            cy="24"
                            r={ringRadius}
                            fill="none"
                            stroke={client.brand_color}
                            strokeWidth="3.5"
                            strokeLinecap="round"
                            strokeDasharray={ringCircumference}
                            strokeDashoffset={ringOffset}
                            className="transition-all duration-700 ease-out"
                          />
                        </svg>
                        <span className="font-mono-num absolute text-[10px] font-bold text-zinc-800 dark:text-zinc-100">
                          {metrics.pct}%
                        </span>
                      </div>
                      <div className="pr-1 leading-tight">
                        <p className="text-[10px] font-semibold uppercase tracking-[0.09em] text-zinc-400">
                          Avance del mes
                        </p>
                        <p className="mt-0.5 font-mono-num text-xs font-semibold text-zinc-800 dark:text-zinc-200">
                          {metrics.approved} de {metrics.total} listas
                        </p>
                      </div>
                    </div>
                  </div>

                  {nextActionablePost && (
                    <button
                      type="button"
                      onClick={() => setSelectedPostId(nextActionablePost.id)}
                      className="btn-tactile brand-solid-interactive group inline-flex w-full items-center justify-center gap-2 rounded-xl px-4 py-2.5 text-xs font-semibold shadow-sm hover:shadow-md sm:w-auto"
                    >
                      <span>
                        {metrics.pending > 0
                          ? `Revisar pendiente${metrics.pending > 1 ? 's' : ''}`
                          : 'Abrir propuesta'}
                      </span>
                      <ArrowRight className="h-3.5 w-3.5 transition-transform duration-200 group-hover:translate-x-0.5" />
                    </button>
                  )}
                </div>
              </div>

              {client.agency_note?.trim() && (
                <p className="mt-3.5 border-t border-zinc-100 pt-3 text-xs leading-relaxed text-zinc-500 dark:border-zinc-800/80 dark:text-zinc-400">
                  {client.agency_note}
                </p>
              )}
            </div>
          </header>

          {/* 4 Swiss KPI Filter Cards (Consistent with Manager Dashboard) */}
          <section className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            <button
              type="button"
              onClick={() => setStatusFilter('all')}
              className={`surface-card surface-interactive rounded-2xl p-4 text-left ${
                statusFilter === 'all' ? 'ring-1 ring-zinc-900 dark:ring-white' : ''
              }`}
            >
              <div className="flex items-center gap-2 text-[11px] font-semibold uppercase tracking-[0.08em] text-zinc-400 dark:text-zinc-500">
                <span className="h-1.5 w-1.5 rounded-full bg-zinc-400" />
                Total del mes
              </div>
              <p className="mt-2 font-mono-num text-2xl font-bold text-zinc-900 dark:text-zinc-100">
                {metrics.total}
              </p>
            </button>

            <button
              type="button"
              onClick={() => setStatusFilter(statusFilter === 'pending' ? 'all' : 'pending')}
              className={`surface-card surface-interactive rounded-2xl p-4 text-left ${
                statusFilter === 'pending' ? 'ring-1 ring-amber-400' : ''
              }`}
            >
              <div className="flex items-center gap-2 text-[11px] font-semibold uppercase tracking-[0.08em] text-zinc-500 dark:text-zinc-400">
                <span className="h-1.5 w-1.5 rounded-full bg-amber-500" />
                Por revisar
              </div>
              <p className="mt-2 font-mono-num text-2xl font-bold text-zinc-900 dark:text-zinc-100">
                {metrics.pending}
              </p>
            </button>

            <button
              type="button"
              onClick={() =>
                setStatusFilter(
                  statusFilter === 'changes_requested' ? 'all' : 'changes_requested'
                )
              }
              className={`surface-card surface-interactive rounded-2xl p-4 text-left ${
                statusFilter === 'changes_requested' ? 'ring-1 ring-rose-400' : ''
              }`}
            >
              <div className="flex items-center gap-2 text-[11px] font-semibold uppercase tracking-[0.08em] text-zinc-500 dark:text-zinc-400">
                <span className="h-1.5 w-1.5 rounded-full bg-rose-500" />
                Con observaciones
              </div>
              <p className="mt-2 font-mono-num text-2xl font-bold text-zinc-900 dark:text-zinc-100">
                {metrics.changes}
              </p>
            </button>

            <button
              type="button"
              onClick={() => setStatusFilter(statusFilter === 'approved' ? 'all' : 'approved')}
              className={`surface-card surface-interactive rounded-2xl p-4 text-left ${
                statusFilter === 'approved' ? 'ring-1 ring-emerald-400' : ''
              }`}
            >
              <div className="flex items-center gap-2 text-[11px] font-semibold uppercase tracking-[0.08em] text-zinc-500 dark:text-zinc-400">
                <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" />
                Aprobadas / Listas
              </div>
              <p className="mt-2 font-mono-num text-2xl font-bold text-zinc-900 dark:text-zinc-100">
                {metrics.approved}
              </p>
            </button>
          </section>

          {/* Toolbar: Month + Views + Search + Platform Filter */}
          <section className="flex flex-col gap-2.5 sm:flex-row sm:flex-wrap sm:items-center sm:justify-between sm:gap-3">
            <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap sm:items-center sm:gap-2.5">
              {/* Month switcher */}
              <div className="flex w-full items-center justify-between rounded-xl border border-zinc-200/90 bg-white p-1 shadow-2xs dark:border-zinc-800 dark:bg-zinc-900 sm:w-auto sm:justify-start">
                <button
                  type="button"
                  onClick={() => shiftMonth(-1)}
                  className="rounded-lg p-1.5 text-zinc-500 hover:bg-zinc-100 hover:text-zinc-900 dark:hover:bg-zinc-800 dark:hover:text-zinc-100"
                  aria-label="Mes anterior"
                >
                  <ChevronLeft className="h-4 w-4" />
                </button>
                <span className="min-w-[134px] text-center font-display text-xs font-semibold text-zinc-900 dark:text-zinc-100">
                  {MONTHS_ES[activeMonth.month - 1]} {activeMonth.year}
                </span>
                <button
                  type="button"
                  onClick={() => shiftMonth(1)}
                  className="rounded-lg p-1.5 text-zinc-500 hover:bg-zinc-100 hover:text-zinc-900 dark:hover:bg-zinc-800 dark:hover:text-zinc-100"
                  aria-label="Mes siguiente"
                >
                  <ChevronRight className="h-4 w-4" />
                </button>
              </div>

              {/* View tabs */}
              <div className="grid w-full grid-cols-4 rounded-xl border border-zinc-200/90 bg-white p-1 shadow-2xs dark:border-zinc-800 dark:bg-zinc-900 sm:inline-flex sm:w-auto">
                <button
                  type="button"
                  onClick={() => setView('calendar')}
                  className={`inline-flex items-center justify-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-semibold transition sm:px-3 ${
                    view === 'calendar'
                      ? 'brand-solid'
                      : 'text-zinc-600 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-zinc-100'
                  }`}
                >
                  <CalendarIcon className="h-3.5 w-3.5" />
                  <span className="hidden sm:inline">Calendario</span>
                </button>
                <button
                  type="button"
                  onClick={() => setView('feed')}
                  className={`inline-flex items-center justify-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-semibold transition sm:px-3 ${
                    view === 'feed'
                      ? 'brand-solid'
                      : 'text-zinc-600 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-zinc-100'
                  }`}
                >
                  <LayoutGrid className="h-3.5 w-3.5" />
                  <span className="hidden sm:inline">Feed</span>
                </button>
                <button
                  type="button"
                  onClick={() => setView('table')}
                  className={`inline-flex items-center justify-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-semibold transition sm:px-3 ${
                    view === 'table'
                      ? 'brand-solid'
                      : 'text-zinc-600 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-zinc-100'
                  }`}
                >
                  <List className="h-3.5 w-3.5" />
                  <span className="hidden sm:inline">Lista</span>
                </button>
                <button
                  type="button"
                  onClick={() => setView('analytics')}
                  className={`inline-flex items-center justify-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-semibold transition sm:px-3 ${
                    view === 'analytics'
                      ? 'brand-solid'
                      : 'text-zinc-600 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-zinc-100'
                  }`}
                >
                  <BarChart3 className="h-3.5 w-3.5" />
                  <span className="hidden sm:inline">Estadísticas</span>
                </button>
              </div>
            </div>

            <div className="flex w-full items-center gap-2 sm:w-auto sm:flex-wrap">
              <div className="relative flex-1 sm:flex-none">
                <Search className="pointer-events-none absolute top-1/2 left-3 h-3.5 w-3.5 -translate-y-1/2 text-zinc-400" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Buscar título o copy..."
                  className="w-full rounded-xl border border-zinc-200/90 bg-white py-2 pr-3 pl-8 text-xs text-zinc-800 outline-none focus:border-zinc-400 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-100 sm:w-56"
                />
              </div>

              <select
                value={platformFilter}
                onChange={(e) => setPlatformFilter(e.target.value as Platform | 'all')}
                className="shrink-0 rounded-xl border border-zinc-200/90 bg-white px-2.5 py-2 text-xs font-medium text-zinc-700 outline-none dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-200 sm:px-3"
              >
                <option value="all">Todas las redes</option>
                <option value="instagram">Instagram</option>
                <option value="facebook">Facebook</option>
                <option value="linkedin">LinkedIn</option>
                <option value="google_business">Google Business</option>
                <option value="tiktok">TikTok</option>
              </select>

              {hasFilters && (
                <button
                  type="button"
                  onClick={() => {
                    setStatusFilter('all');
                    setPlatformFilter('all');
                    setSearchQuery('');
                  }}
                  className="rounded-lg px-2 py-1.5 text-xs font-medium text-zinc-500 underline underline-offset-2 hover:text-zinc-900 dark:hover:text-zinc-200"
                >
                  Limpiar
                </button>
              )}
            </div>
          </section>

          {/* Main Content View */}
          <section className="animate-fade-in">
            {view === 'calendar' && (
              <CalendarGrid
                year={activeMonth.year}
                month={activeMonth.month}
                posts={calendarPosts}
                onSelectPost={(p) => setSelectedPostId(p.id)}
              />
            )}
            {view === 'feed' && (
              <FeedGrid
                posts={filteredPosts}
                onSelectPost={(p) => setSelectedPostId(p.id)}
              />
            )}
            {view === 'table' && (
              <EditorialTable
                posts={filteredPosts}
                onSelectPost={(p) => setSelectedPostId(p.id)}
                onQuickApprove={(p) => handleStatusChange(p.id, 'approved')}
                onBulkApprove={async (ids) => {
                  const updated = await Promise.all(
                    ids.map((id) => api.updatePostStatus(id, { status: 'approved' }))
                  );
                  const map = new Map(updated.map((u) => [u.id, u]));
                  setPosts((prev) => prev.map((p) => map.get(p.id) ?? p));
                  onToast('success', `${ids.length} publicación(es) aprobadas.`);
                }}
              />
            )}
            {view === 'analytics' && (
              <AnalyticsView client={client} onToast={onToast} />
            )}
          </section>

          <footer className="pt-4 pb-6 text-center text-[11.5px] tracking-wide text-zinc-400 dark:text-zinc-500">
            PH Studio · Calendario editorial privado para{' '}
            <span className="font-medium text-zinc-600 dark:text-zinc-300">{client.name}</span>
          </footer>
        </div>
      </main>

      {selectedPost && (
        <ReviewModal
          post={selectedPost}
          client={client}
          currentUser={user}
          mode="client"
          currentIndex={selectedIndex >= 0 ? selectedIndex : undefined}
          totalCount={reviewList.length > 1 ? reviewList.length : undefined}
          onPrevPost={
            selectedIndex > 0
              ? () => setSelectedPostId(reviewList[selectedIndex - 1].id)
              : undefined
          }
          onNextPost={
            selectedIndex >= 0 && selectedIndex < reviewList.length - 1
              ? () => setSelectedPostId(reviewList[selectedIndex + 1].id)
              : undefined
          }
          onClose={() => setSelectedPostId(null)}
          onStatusChange={handleStatusChange}
          onAddComment={handleAddComment}
          onEditComment={handleEditComment}
          onDeleteComment={handleDeleteComment}
        />
      )}

      {showPasswordModal && (
        <ChangePasswordModal
          onClose={() => setShowPasswordModal(false)}
          onToast={onToast}
        />
      )}
    </div>
  );
}
