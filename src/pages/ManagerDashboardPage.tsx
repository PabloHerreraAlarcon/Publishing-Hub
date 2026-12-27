import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Plus,
  Calendar as CalendarIcon,
  LayoutGrid,
  List,
  ChevronLeft,
  ChevronRight,
  Link2,
  ExternalLink,
  Settings2,
  Sun,
  Moon,
  Search,
  Check,
  Feather,
  Building2,
  Users,
  LogOut,
  KeyRound,
  Menu,
  X,
  BarChart3,
  MessageCircle,
  Download,
  Loader2,
  FolderArchive,
} from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import type { ClientItem, Platform, PostItem, PostStatus } from '../types';
import { api } from '../lib/api';
import { downloadMonthAsZip, downloadPostsOneByOne } from '../lib/exportMonthZip';
import { MONTHS_ES, parseISODate } from '../lib/format';
import { getBrandThemeStyle } from '../lib/brandTheme';
import { CalendarGrid } from '../components/CalendarGrid';
import { FeedGrid } from '../components/FeedGrid';
import { EditorialTable } from '../components/EditorialTable';
import { AnalyticsView } from '../components/AnalyticsView';
import { SocialInboxView } from '../components/SocialInboxView';
import { NotificationsBell } from '../components/NotificationsBell';
import { ReviewModal } from '../components/ReviewModal';
import { PostEditorModal } from '../components/PostEditorModal';
import { ClientModal } from '../components/ClientModal';
import { AiSettingsModal } from '../components/AiSettingsModal';
import { UsersModal } from '../components/UsersModal';
import { ChangePasswordModal } from '../components/ChangePasswordModal';
import { ClientLogo } from '../components/ClientLogo';
import { StudioMark } from '../components/StudioMark';
import { useAuth } from '../context/AuthContext';
import type { ThemeMode } from '../hooks/useTheme';

interface ManagerDashboardPageProps {
  theme: ThemeMode;
  onToggleTheme: () => void;
  onToast: (type: 'success' | 'info' | 'error', text: string) => void;
}

type ViewTab = 'calendar' | 'feed' | 'table' | 'analytics' | 'inbox';

export function ManagerDashboardPage({
  theme,
  onToggleTheme,
  onToast,
}: ManagerDashboardPageProps) {
  const { user, logout, refreshAuth } = useAuth();
  const isSuperAdmin = user?.global_role === 'admin';
  const navigate = useNavigate();

  const [clients, setClients] = useState<ClientItem[]>([]);
  const [selectedClientId, setSelectedClientId] = useState<string>('');
  const [posts, setPosts] = useState<PostItem[]>([]);
  const [loading, setLoading] = useState(true);

  const [view, setView] = useState<ViewTab>('calendar');
  const [statusFilter, setStatusFilter] = useState<PostStatus | 'all'>('all');
  const [platformFilter, setPlatformFilter] = useState<Platform | 'all'>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [activeMonth, setActiveMonth] = useState<{ year: number; month: number }>(() => {
    const now = new Date();
    return { year: now.getFullYear(), month: now.getMonth() + 1 };
  });

  const [copiedLink, setCopiedLink] = useState(false);
  const [showWhatsAppMenu, setShowWhatsAppMenu] = useState(false);
  const [showExportMenu, setShowExportMenu] = useState(false);
  const [exportProgress, setExportProgress] = useState<string | null>(null);
  const [reviewPostId, setReviewPostId] = useState<string | null>(null);
  const [editingPost, setEditingPost] = useState<PostItem | null>(null);
  const [showPostModal, setShowPostModal] = useState(false);
  const [quickCreateDate, setQuickCreateDate] = useState<string | undefined>(undefined);
  const [quickCreateFiles, setQuickCreateFiles] = useState<File[] | undefined>(undefined);
  const [clientModalMode, setClientModalMode] = useState<'create' | 'edit' | null>(null);
  const [showAiModal, setShowAiModal] = useState(false);
  const [showUsersModal, setShowUsersModal] = useState(false);
  const [showPasswordModal, setShowPasswordModal] = useState(false);
  const [aiConfigVersion, setAiConfigVersion] = useState(0);
  const [mobileNavOpen, setMobileNavOpen] = useState(false);

  const loadClients = useCallback(async (preferredId?: string) => {
    try {
      const list = await api.getClients();
      setClients(list);
      setSelectedClientId((prev) => {
        if (preferredId && list.some((c) => c.id === preferredId)) return preferredId;
        if (prev && list.some((c) => c.id === prev)) return prev;
        return list[0]?.id ?? '';
      });
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'No se pudo conectar con la API.');
    } finally {
      setLoading(false);
    }
  }, [onToast]);

  const loadPosts = useCallback(async (clientId: string) => {
    if (!clientId) {
      setPosts([]);
      return;
    }
    const list = await api.getClientPosts(clientId);
    setPosts(list);
  }, []);

  useEffect(() => {
    loadClients();
  }, [loadClients]);

  useEffect(() => {
    if (selectedClientId) {
      loadPosts(selectedClientId);
    }
  }, [selectedClientId, loadPosts]);

  const activeClient = useMemo(
    () => clients.find((c) => c.id === selectedClientId) ?? null,
    [clients, selectedClientId]
  );

  const monthPosts = useMemo(() => {
    return posts.filter((p) => {
      const { year, month } = parseISODate(p.scheduled_date);
      return year === activeMonth.year && month === activeMonth.month;
    });
  }, [posts, activeMonth]);

  const calendarPosts = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return posts.filter((p) => {
      if (statusFilter !== 'all' && p.status !== statusFilter) return false;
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
      if (statusFilter !== 'all' && p.status !== statusFilter) return false;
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

  const kpis = useMemo(() => {
    return {
      total: monthPosts.length,
      pending: monthPosts.filter((p) => p.status === 'pending').length,
      changes: monthPosts.filter((p) => p.status === 'changes_requested').length,
      approved: monthPosts.filter((p) => p.status === 'approved' || p.status === 'published').length,
    };
  }, [monthPosts]);

  const reviewList = useMemo(() => {
    const base = view === 'calendar' ? calendarPosts : filteredPosts;
    return [...base].sort((a, b) =>
      `${a.scheduled_date} ${a.scheduled_time}`.localeCompare(
        `${b.scheduled_date} ${b.scheduled_time}`
      )
    );
  }, [view, calendarPosts, filteredPosts]);

  const reviewIndex = useMemo(
    () => reviewList.findIndex((p) => p.id === reviewPostId),
    [reviewList, reviewPostId]
  );

  const reviewPost = useMemo(
    () => posts.find((p) => p.id === reviewPostId) ?? null,
    [posts, reviewPostId]
  );

  const refreshStats = () => {
    loadClients(selectedClientId);
  };

  const shiftMonth = (delta: number) => {
    setActiveMonth((prev) => {
      const dt = new Date(prev.year, prev.month - 1 + delta, 1);
      return { year: dt.getFullYear(), month: dt.getMonth() + 1 };
    });
  };

  const handleCopyPrivateLink = async () => {
    if (!activeClient) return;
    const url = `${window.location.origin}/c/${activeClient.share_token}`;
    await navigator.clipboard.writeText(url);
    setCopiedLink(true);
    onToast('success', `Enlace privado de ${activeClient.name} copiado al portapapeles.`);
    setTimeout(() => setCopiedLink(false), 2000);
  };

  const handleStatusChange = async (postId: string, status: PostStatus, comment?: string) => {
    const updated = await api.updatePostStatus(postId, { status, comment });
    setPosts((prev) => prev.map((p) => (p.id === postId ? updated : p)));
    refreshStats();
    onToast('success', 'Estado actualizado correctamente.');
  };

  const handleAddComment = async (postId: string, body: string) => {
    const created = await api.addComment(postId, { body });
    setPosts((prev) =>
      prev.map((p) => (p.id === postId ? { ...p, comments: [...p.comments, created] } : p))
    );
    refreshStats();
    onToast('success', 'Respuesta enviada al hilo del cliente.');
  };

  const handleToggleResolve = async (commentId: string, resolved: boolean) => {
    await api.toggleCommentResolved(commentId, resolved);
    setPosts((prev) =>
      prev.map((p) => ({
        ...p,
        comments: p.comments.map((c) => (c.id === commentId ? { ...c, resolved } : c)),
      }))
    );
    refreshStats();
    onToast('info', resolved ? 'Observación marcada como resuelta.' : 'Observación reabierta.');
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
      refreshStats();
      onToast('info', 'Comentario eliminado.');
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'No se pudo eliminar el comentario.');
    }
  };

  const handleDuplicatePost = async (post: PostItem) => {
    const copyPost = await api.duplicatePost(post.id);
    setPosts((prev) =>
      [...prev, copyPost].sort((a, b) => a.scheduled_date.localeCompare(b.scheduled_date))
    );
    setReviewPostId(copyPost.id);
    refreshStats();
    onToast('success', 'Publicación duplicada (+2 días).');
  };

  const handleDeletePost = async (post: PostItem) => {
    if (!window.confirm(`¿Eliminar la publicación "${post.title}"?`)) return;
    await api.deletePost(post.id);
    setPosts((prev) => prev.filter((p) => p.id !== post.id));
    setReviewPostId(null);
    refreshStats();
    onToast('info', 'Publicación eliminada.');
  };

  const handlePublishNow = async (postId: string, targetPlatforms?: Platform[]) => {
    try {
      const res = await api.publishPostNow(postId, targetPlatforms);
      setPosts((prev) => prev.map((p) => (p.id === postId ? res.post : p)));
      refreshStats();
      const okCount = res.outcomes.filter((o) => o.status === 'published').length;
      const failList = res.outcomes.filter((o) => o.status === 'failed');
      if (okCount > 0 && failList.length === 0) {
        onToast('success', `Publicada en vivo en ${okCount} red${okCount > 1 ? 'es' : ''}.`);
      } else if (okCount > 0 && failList.length > 0) {
        onToast(
          'info',
          `Publicada en ${okCount} red(es), pero falló en ${failList.map((f) => f.platform).join(', ')}. Revisa el detalle abajo.`
        );
      } else if (failList.length > 0) {
        onToast('error', failList[0].error_message || 'No se pudo publicar en la red social.');
      } else {
        onToast('info', 'Esta publicación ya figuraba publicada en las redes conectadas.');
      }
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Error al publicar en redes.');
    }
  };

  if (loading) {
    return (
      <div className="flex min-h-screen items-center justify-center">
        <div className="flex items-center gap-3 text-sm font-medium text-zinc-500">
          <div className="h-4 w-4 animate-spin rounded-full border-2 border-zinc-400 border-t-transparent" />
          Iniciando PH Studio...
        </div>
      </div>
    );
  }

  return (
    <div
      style={getBrandThemeStyle(
        activeClient?.brand_color,
        activeClient?.use_brand_theme !== false
      )}
      className="flex min-h-screen flex-col lg:flex-row"
    >
      {/* MOBILE TOP APP BAR (< lg only — Desktop untouched) */}
      <div className="sticky top-0 z-30 flex h-14 items-center justify-between gap-2 border-b border-zinc-200/80 bg-white/95 px-3.5 backdrop-blur-xl dark:border-zinc-800/80 dark:bg-[#111318]/95 lg:hidden">
        <div className="flex min-w-0 items-center gap-2.5">
          <button
            type="button"
            onClick={() => setMobileNavOpen(true)}
            aria-label="Abrir menú de empresas"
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
                {activeClient ? activeClient.name : 'PH Studio'}
              </p>
              <p className="truncate text-[10px] font-medium text-zinc-400">
                PH Studio · {clients.length} empresa{clients.length === 1 ? '' : 's'}
              </p>
            </div>
          </div>
        </div>

        <div className="flex shrink-0 items-center gap-1.5">
          {activeClient && (
            <button
              type="button"
              onClick={() => {
                setEditingPost(null);
                setQuickCreateDate(
                  `${activeMonth.year}-${String(activeMonth.month).padStart(2, '0')}-20`
                );
                setShowPostModal(true);
              }}
              aria-label="Nueva publicación"
              className="inline-flex h-9 items-center gap-1 rounded-xl bg-zinc-900 px-3 text-xs font-semibold text-white shadow-2xs dark:bg-white dark:text-zinc-900"
            >
              <Plus className="h-3.5 w-3.5" />
              Nueva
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

      {/* LEFT SIDEBAR: Slide-over Drawer on Mobile (< lg), Fixed Sticky Sidebar on Desktop (lg:) */}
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
            <NotificationsBell
              isSuperAdmin={isSuperAdmin}
              onJumpToPost={(clientId, postId) => {
                setSelectedClientId(clientId);
                setReviewPostId(postId);
                setMobileNavOpen(false);
              }}
              onToast={onToast}
            />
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

        {/* Companies List */}
        <div className="flex-1 overflow-y-auto px-3 py-4">
          <div className="mb-2.5 flex items-center justify-between px-2">
            <span className="text-[11px] font-semibold uppercase tracking-wider text-zinc-400">
              {isSuperAdmin ? `Empresas contratadas (${clients.length})` : `Mis marcas (${clients.length})`}
            </span>
            {isSuperAdmin && (
              <button
                type="button"
                onClick={() => {
                  setMobileNavOpen(false);
                  setClientModalMode('create');
                }}
                className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-[11px] font-semibold text-zinc-700 transition hover:bg-zinc-100 dark:text-zinc-300 dark:hover:bg-zinc-800"
              >
                <Plus className="h-3.5 w-3.5" />
                Nueva
              </button>
            )}
          </div>

          <div className="space-y-1">
            {clients.map((c) => {
              const isSelected = c.id === selectedClientId;
              const alerts = (c.stats?.changes_requested ?? 0) + (c.stats?.unresolved_comments ?? 0);

              return (
                <button
                  key={c.id}
                  type="button"
                  onClick={() => {
                    setSelectedClientId(c.id);
                    setStatusFilter('all');
                    setMobileNavOpen(false);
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
                      {c.stats?.approved ?? 0}/{c.stats?.total ?? 0} aprobadas
                    </p>
                  </div>
                  {alerts > 0 && (
                    <span
                      title="Tiene observaciones pendientes"
                      className={`font-mono-num inline-flex h-5 min-w-5 items-center justify-center rounded-full px-1.5 text-[10px] font-bold ${
                        isSelected
                          ? 'bg-rose-500 text-white'
                          : 'bg-rose-100 text-rose-700 dark:bg-rose-500/20 dark:text-rose-300'
                      }`}
                    >
                      {c.stats?.changes_requested || alerts}
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        </div>

        {/* Bottom Studio Navigation & Admin Profile (Clean Linear-style nav, zero duplicate buttons) */}
        <div className="border-t border-zinc-200/70 px-3 py-3 dark:border-zinc-800/80">
          {isSuperAdmin && (
            <>
              <p className="mb-1.5 px-2.5 text-[10px] font-semibold uppercase tracking-[0.12em] text-zinc-400 dark:text-zinc-500">
                Administración
              </p>
              <div className="space-y-0.5">
                <button
                  type="button"
                  onClick={() => {
                    setMobileNavOpen(false);
                    setShowUsersModal(true);
                  }}
                  className="group flex w-full items-center gap-2.5 rounded-xl px-2.5 py-2 text-xs font-medium text-zinc-600 transition hover:bg-zinc-100 hover:text-zinc-950 dark:text-zinc-300 dark:hover:bg-zinc-800/70 dark:hover:text-white"
                >
                  <Users className="h-4 w-4 text-zinc-400 transition group-hover:text-zinc-800 dark:group-hover:text-zinc-100" />
                  <span>Usuarios y accesos</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setMobileNavOpen(false);
                    setShowAiModal(true);
                  }}
                  className="group flex w-full items-center gap-2.5 rounded-xl px-2.5 py-2 text-xs font-medium text-zinc-600 transition hover:bg-zinc-100 hover:text-zinc-950 dark:text-zinc-300 dark:hover:bg-zinc-800/70 dark:hover:text-white"
                >
                  <Feather className="h-4 w-4 text-zinc-400 transition group-hover:text-zinc-800 dark:group-hover:text-zinc-100" />
                  <span>Motor de Redacción</span>
                </button>
              </div>
            </>
          )}

          {user && (
            <div className="mt-3 flex items-center gap-2.5 rounded-2xl border border-zinc-200/75 bg-zinc-50/75 p-2.5 dark:border-zinc-800 dark:bg-zinc-900/60">
              <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-zinc-900 text-[11px] font-bold text-white dark:bg-white dark:text-zinc-900">
                {user.name
                  .split(/\s+/)
                  .slice(0, 2)
                  .map((w) => w[0]?.toUpperCase() || '')
                  .join('')}
              </div>
              <div className="min-w-0 flex-1">
                <p className="truncate text-xs font-semibold text-zinc-900 dark:text-zinc-100">
                  {user.name.split('·')[0].trim()}
                </p>
                <p className="truncate font-mono-num text-[10px] text-zinc-400">
                  {user.email}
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
                  onClick={async () => {
                    await logout();
                    navigate('/login', { replace: true });
                  }}
                  title="Cerrar sesión"
                  className="rounded-lg p-1.5 text-zinc-400 transition hover:bg-rose-50 hover:text-rose-600 dark:hover:bg-rose-500/15 dark:hover:text-rose-400"
                >
                  <LogOut className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>
          )}
        </div>
      </aside>

      {/* MAIN WORKSPACE */}
      <main className="flex-1 px-4 py-6 sm:px-6 lg:px-8">
        {!activeClient ? (
          <div className="mx-auto mt-16 max-w-md rounded-3xl border border-dashed border-zinc-300 bg-white p-10 text-center dark:border-zinc-800 dark:bg-zinc-900">
            <h2 className="font-display text-lg font-bold text-zinc-900 dark:text-zinc-100">
              Crea tu primera empresa cliente
            </h2>
            <p className="mt-2 text-xs text-zinc-500 dark:text-zinc-400">
              Configura una empresa para empezar a programar su calendario editorial y generar su enlace privado.
            </p>
            <button
              type="button"
              onClick={() => setClientModalMode('create')}
              className="mt-5 inline-flex items-center gap-2 rounded-xl bg-zinc-900 px-4 py-2.5 text-xs font-semibold text-white dark:bg-white dark:text-zinc-900"
            >
              <Plus className="h-4 w-4" />
              Crear empresa
            </button>
          </div>
        ) : (
          <div className="mx-auto max-w-7xl space-y-6">
            {/* Client Command Header — Clean stacked mobile layout, single-row desktop layout */}
            <header className="surface-card flex flex-col justify-between gap-4 rounded-3xl px-4 py-4 sm:px-5 xl:flex-row xl:items-center">
              <div className="flex min-w-0 flex-1 flex-col items-start gap-2.5 sm:flex-row sm:items-center sm:gap-3.5">
                <ClientLogo client={activeClient} variant="header" />
                <div className="hidden h-7 w-px shrink-0 bg-zinc-200/90 dark:bg-zinc-800 sm:block" />
                <div className="min-w-0 w-full flex-1">
                  <h1 className="truncate font-display text-lg font-bold text-zinc-900 dark:text-zinc-100 sm:text-xl">
                    {activeClient.name}
                  </h1>
                  <p className="mt-0.5 truncate text-xs text-zinc-500 dark:text-zinc-400">
                    {[activeClient.handle, activeClient.industry, activeClient.location]
                      .filter(Boolean)
                      .join(' · ')}
                  </p>
                </div>
              </div>

              {/* Action Toolbar: Grouped Secondary Actions + Dominant Primary CTA */}
              <div className="flex w-full shrink-0 flex-col gap-2 sm:w-auto sm:flex-row sm:flex-wrap sm:items-center">
                <div className="grid w-full grid-cols-3 items-center rounded-xl border border-zinc-200/90 bg-zinc-50/80 p-1 dark:border-zinc-800 dark:bg-zinc-900/80 sm:inline-flex sm:w-auto">
                  <button
                    type="button"
                    onClick={() => setClientModalMode('edit')}
                    title="Configurar identidad, equipo y manual de marca"
                    className="btn-tactile inline-flex items-center justify-center gap-1.5 rounded-lg px-2 py-1.5 text-[11.5px] font-medium text-zinc-600 hover:bg-white hover:text-zinc-950 hover:shadow-2xs dark:text-zinc-300 dark:hover:bg-zinc-800 dark:hover:text-white sm:px-2.5 sm:text-xs"
                  >
                    <Settings2 className="h-3.5 w-3.5 shrink-0" />
                    <span>{isSuperAdmin ? 'Configurar' : 'Manual de marca'}</span>
                  </button>

                  <span className="mx-0.5 hidden h-4 w-px bg-zinc-200/80 dark:bg-zinc-700 sm:inline-block" />

                  <button
                    type="button"
                    onClick={handleCopyPrivateLink}
                    title={`Copiar enlace: ${window.location.origin}/c/${activeClient.share_token}`}
                    className="btn-tactile inline-flex items-center justify-center gap-1.5 rounded-lg px-2 py-1.5 text-[11.5px] font-medium text-zinc-600 hover:bg-white hover:text-zinc-950 hover:shadow-2xs dark:text-zinc-300 dark:hover:bg-zinc-800 dark:hover:text-white sm:px-2.5 sm:text-xs"
                  >
                    {copiedLink ? (
                      <>
                        <Check className="h-3.5 w-3.5 shrink-0 text-emerald-500" />
                        <span className="text-emerald-600 dark:text-emerald-400">Copiado</span>
                      </>
                    ) : (
                      <>
                        <Link2 className="h-3.5 w-3.5 shrink-0" />
                        <span>Copiar link</span>
                      </>
                    )}
                  </button>

                  <span className="mx-0.5 hidden h-4 w-px bg-zinc-200/80 dark:bg-zinc-700 sm:inline-block" />

                  <div className="relative">
                    <button
                      type="button"
                      onClick={() => setShowWhatsAppMenu((v) => !v)}
                      title="Compartir portal por WhatsApp con plantillas rápidas"
                      className="btn-tactile inline-flex items-center justify-center gap-1.5 rounded-lg px-2 py-1.5 text-[11.5px] font-medium text-emerald-700 hover:bg-emerald-50 hover:text-emerald-800 dark:text-emerald-400 dark:hover:bg-emerald-500/15 sm:px-2.5 sm:text-xs"
                    >
                      <MessageCircle className="h-3.5 w-3.5 shrink-0" />
                      <span className="hidden sm:inline">WhatsApp</span>
                    </button>

                    {showWhatsAppMenu && (
                      <>
                        <div
                          className="fixed inset-0 z-30"
                          onClick={() => setShowWhatsAppMenu(false)}
                        />
                        <div className="animate-fade-in absolute right-0 z-40 mt-2 w-64 overflow-hidden rounded-2xl border border-zinc-200/90 bg-white p-1.5 shadow-xl dark:border-zinc-800 dark:bg-zinc-900">
                          <p className="px-2.5 py-1.5 text-[10px] font-semibold uppercase tracking-wider text-zinc-400">
                            {activeClient.whatsapp_phone
                              ? `Enviar directo a ${activeClient.whatsapp_phone}`
                              : 'Elegir plantilla WhatsApp'}
                          </p>
                          {[
                            {
                              label: 'Grilla del mes lista',
                              desc: 'Invita a revisar y aprobar piezas',
                              text: `Hola equipo ${activeClient.name}, ya tienen actualizada la grilla editorial en PH Studio:\n\n${window.location.origin}/c/${activeClient.share_token}\n\nDesde ahí pueden revisar cada pieza en vista previa y aprobar en 1 clic.`,
                            },
                            {
                              label: `Recordatorio (${kpis.pending} pendientes)`,
                              desc: 'Avisa piezas por revisar',
                              text: `Hola equipo ${activeClient.name}, les recordamos que tienen ${kpis.pending} publicación(es) pendiente(s) de revisión en su calendario:\n\n${window.location.origin}/c/${activeClient.share_token}\n\nApenas queden aprobadas se publican automáticamente.`,
                            },
                            {
                              label: 'Reporte de estadísticas',
                              desc: 'Comparte métricas y alcance en vivo',
                              text: `Hola equipo ${activeClient.name}, ya pueden revisar las estadísticas en vivo (seguidores, alcance y top publicaciones) en la pestaña Estadísticas de su portal:\n\n${window.location.origin}/c/${activeClient.share_token}`,
                            },
                          ].map((tpl) => {
                            const digits = (activeClient.whatsapp_phone || '').replace(/\D/g, '');
                            const href = `https://wa.me/${digits}?text=${encodeURIComponent(tpl.text)}`;
                            return (
                              <a
                                key={tpl.label}
                                href={href}
                                target="_blank"
                                rel="noreferrer"
                                onClick={() => setShowWhatsAppMenu(false)}
                                className="block rounded-xl px-2.5 py-2 text-left transition hover:bg-zinc-100 dark:hover:bg-zinc-800"
                              >
                                <p className="text-xs font-semibold text-zinc-900 dark:text-zinc-100">
                                  {tpl.label}
                                </p>
                                <p className="text-[10.5px] text-zinc-500 dark:text-zinc-400">
                                  {tpl.desc}
                                </p>
                              </a>
                            );
                          })}
                        </div>
                      </>
                    )}
                  </div>

                  <span className="mx-0.5 hidden h-4 w-px bg-zinc-200/80 dark:bg-zinc-700 sm:inline-block" />

                  <a
                    href={`/c/${activeClient.share_token}`}
                    target="_blank"
                    rel="noreferrer"
                    title="Abrir el portal exacto que verá el cliente"
                    className="btn-tactile inline-flex items-center justify-center gap-1.5 rounded-lg px-2 py-1.5 text-[11.5px] font-medium text-zinc-600 hover:bg-white hover:text-zinc-950 hover:shadow-2xs dark:text-zinc-300 dark:hover:bg-zinc-800 dark:hover:text-white sm:px-2.5 sm:text-xs"
                  >
                    <span>Vista cliente</span>
                    <ExternalLink className="h-3.5 w-3.5 shrink-0" />
                  </a>
                </div>

                <button
                  type="button"
                  onClick={() => {
                    setEditingPost(null);
                    setQuickCreateDate(
                      `${activeMonth.year}-${String(activeMonth.month).padStart(2, '0')}-20`
                    );
                    setShowPostModal(true);
                  }}
                  className="btn-tactile brand-solid-interactive inline-flex w-full items-center justify-center gap-1.5 rounded-xl px-4 py-2.5 text-xs font-semibold shadow-sm hover:shadow-md sm:w-auto"
                >
                  <Plus className="h-4 w-4" />
                  Nueva publicación
                </button>
              </div>
            </header>

            {/* KPI Filter Cards (Minimalist Swiss Metric Tiles) */}
            <section className="grid grid-cols-2 gap-3 sm:grid-cols-4">
              <button
                type="button"
                onClick={() => setStatusFilter('all')}
                className={`surface-card surface-interactive rounded-2xl p-4 text-left ${
                  statusFilter === 'all'
                    ? 'ring-1 ring-zinc-900 dark:ring-white'
                    : ''
                }`}
              >
                <div className="flex items-center gap-2 text-[11px] font-semibold uppercase tracking-[0.08em] text-zinc-400 dark:text-zinc-500">
                  <span className="h-1.5 w-1.5 rounded-full bg-zinc-400" />
                  Total del mes
                </div>
                <p className="mt-2 font-mono-num text-2xl font-bold text-zinc-900 dark:text-zinc-100">
                  {kpis.total}
                </p>
              </button>

              <button
                type="button"
                onClick={() => setStatusFilter(statusFilter === 'pending' ? 'all' : 'pending')}
                className={`surface-card surface-interactive rounded-2xl p-4 text-left ${
                  statusFilter === 'pending'
                    ? 'ring-1 ring-amber-400'
                    : ''
                }`}
              >
                <div className="flex items-center gap-2 text-[11px] font-semibold uppercase tracking-[0.08em] text-zinc-500 dark:text-zinc-400">
                  <span className="h-1.5 w-1.5 rounded-full bg-amber-500" />
                  Pendientes
                </div>
                <p className="mt-2 font-mono-num text-2xl font-bold text-zinc-900 dark:text-zinc-100">
                  {kpis.pending}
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
                  statusFilter === 'changes_requested'
                    ? 'ring-1 ring-rose-400'
                    : ''
                }`}
              >
                <div className="flex items-center gap-2 text-[11px] font-semibold uppercase tracking-[0.08em] text-zinc-500 dark:text-zinc-400">
                  <span className="h-1.5 w-1.5 rounded-full bg-rose-500" />
                  Con observaciones
                </div>
                <p className="mt-2 font-mono-num text-2xl font-bold text-zinc-900 dark:text-zinc-100">
                  {kpis.changes}
                </p>
              </button>

              <button
                type="button"
                onClick={() => setStatusFilter(statusFilter === 'approved' ? 'all' : 'approved')}
                className={`surface-card surface-interactive rounded-2xl p-4 text-left ${
                  statusFilter === 'approved'
                    ? 'ring-1 ring-emerald-400'
                    : ''
                }`}
              >
                <div className="flex items-center gap-2 text-[11px] font-semibold uppercase tracking-[0.08em] text-zinc-500 dark:text-zinc-400">
                  <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" />
                  Aprobadas / Listas
                </div>
                <p className="mt-2 font-mono-num text-2xl font-bold text-zinc-900 dark:text-zinc-100">
                  {kpis.approved}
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

                {/* Export Month Material (ZIP or 1-by-1) */}
                <div className="relative">
                  <button
                    type="button"
                    disabled={Boolean(exportProgress) || monthPosts.length === 0}
                    onClick={() => setShowExportMenu((v) => !v)}
                    title="Descargar material del mes seleccionado"
                    className="inline-flex h-[38px] items-center gap-1.5 rounded-xl border border-zinc-200/90 bg-white px-3 text-xs font-semibold text-zinc-700 shadow-2xs transition hover:bg-zinc-50 hover:text-zinc-950 disabled:opacity-45 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-200 dark:hover:bg-zinc-800"
                  >
                    {exportProgress ? (
                      <>
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        <span>{exportProgress}</span>
                      </>
                    ) : (
                      <>
                        <Download className="h-3.5 w-3.5" />
                        <span>Descargar mes</span>
                      </>
                    )}
                  </button>

                  {showExportMenu && !exportProgress && activeClient && (
                    <>
                      <div
                        className="fixed inset-0 z-20"
                        onClick={() => setShowExportMenu(false)}
                      />
                      <div className="animate-fade-in absolute left-0 z-30 mt-1.5 w-60 overflow-hidden rounded-2xl border border-zinc-200/90 bg-white p-1.5 shadow-xl dark:border-zinc-800 dark:bg-zinc-900">
                        <button
                          type="button"
                          onClick={async () => {
                            setShowExportMenu(false);
                            setExportProgress('Preparando ZIP...');
                            try {
                              const count = await downloadMonthAsZip({
                                clientName: activeClient.name,
                                year: activeMonth.year,
                                month: activeMonth.month,
                                posts: monthPosts,
                                onProgress: setExportProgress,
                              });
                              onToast(
                                'success',
                                `ZIP descargado con ${monthPosts.length} publicación(es) y ${count} archivo(s).`
                              );
                            } catch (err) {
                              onToast(
                                'error',
                                err instanceof Error ? err.message : 'No se pudo generar el ZIP.'
                              );
                            } finally {
                              setExportProgress(null);
                            }
                          }}
                          className="flex w-full items-start gap-2.5 rounded-xl px-3 py-2.5 text-left transition hover:bg-zinc-100 dark:hover:bg-zinc-800"
                        >
                          <FolderArchive className="mt-0.5 h-4 w-4 shrink-0 text-zinc-500" />
                          <div>
                            <p className="text-xs font-semibold text-zinc-900 dark:text-zinc-100">
                              Descargar todo en ZIP
                            </p>
                            <p className="text-[10.5px] text-zinc-500 dark:text-zinc-400">
                              Carpetas por fecha con piezas y copy.txt
                            </p>
                          </div>
                        </button>
                        <button
                          type="button"
                          onClick={async () => {
                            setShowExportMenu(false);
                            setExportProgress('Descargando...');
                            try {
                              const count = await downloadPostsOneByOne({
                                posts: monthPosts,
                                onProgress: setExportProgress,
                              });
                              onToast('success', `Se descargaron ${count} archivo(s) del mes.`);
                            } catch (err) {
                              onToast(
                                'error',
                                err instanceof Error ? err.message : 'Error descargando archivos.'
                              );
                            } finally {
                              setExportProgress(null);
                            }
                          }}
                          className="flex w-full items-start gap-2.5 rounded-xl px-3 py-2.5 text-left transition hover:bg-zinc-100 dark:hover:bg-zinc-800"
                        >
                          <Download className="mt-0.5 h-4 w-4 shrink-0 text-zinc-500" />
                          <div>
                            <p className="text-xs font-semibold text-zinc-900 dark:text-zinc-100">
                              Descargar uno por uno
                            </p>
                            <p className="text-[10.5px] text-zinc-500 dark:text-zinc-400">
                              Guarda cada imagen y video por separado
                            </p>
                          </div>
                        </button>
                      </div>
                    </>
                  )}
                </div>

                {/* View tabs */}
                <div className="grid w-full grid-cols-5 rounded-xl border border-zinc-200/90 bg-white p-1 shadow-2xs dark:border-zinc-800 dark:bg-zinc-900 sm:inline-flex sm:w-auto">
                  <button
                    type="button"
                    onClick={() => setView('calendar')}
                    className={`inline-flex items-center justify-center gap-1.5 rounded-lg px-2 py-1.5 text-xs font-semibold transition sm:px-3 ${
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
                    className={`inline-flex items-center justify-center gap-1.5 rounded-lg px-2 py-1.5 text-xs font-semibold transition sm:px-3 ${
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
                    className={`inline-flex items-center justify-center gap-1.5 rounded-lg px-2 py-1.5 text-xs font-semibold transition sm:px-3 ${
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
                    className={`inline-flex items-center justify-center gap-1.5 rounded-lg px-2 py-1.5 text-xs font-semibold transition sm:px-3 ${
                      view === 'analytics'
                        ? 'brand-solid'
                        : 'text-zinc-600 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-zinc-100'
                    }`}
                  >
                    <BarChart3 className="h-3.5 w-3.5" />
                    <span className="hidden sm:inline">Estadísticas</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setView('inbox')}
                    className={`inline-flex items-center justify-center gap-1.5 rounded-lg px-2 py-1.5 text-xs font-semibold transition sm:px-3 ${
                      view === 'inbox'
                        ? 'brand-solid'
                        : 'text-zinc-600 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-zinc-100'
                    }`}
                  >
                    <MessageCircle className="h-3.5 w-3.5" />
                    <span className="hidden sm:inline">Comentarios</span>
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
              </div>
            </section>

            {/* Active View */}
            <section className="animate-fade-in">
              {view === 'calendar' && (
                <CalendarGrid
                  year={activeMonth.year}
                  month={activeMonth.month}
                  posts={calendarPosts}
                  isManager
                  onSelectPost={(p) => setReviewPostId(p.id)}
                  onQuickCreateDate={(isoDate) => {
                    setEditingPost(null);
                    setQuickCreateDate(isoDate);
                    setQuickCreateFiles(undefined);
                    setShowPostModal(true);
                  }}
                  onDropFilesDate={(isoDate, files) => {
                    setEditingPost(null);
                    setQuickCreateDate(isoDate);
                    setQuickCreateFiles(files);
                    setShowPostModal(true);
                  }}
                  onMovePostDate={async (post, targetIsoDate) => {
                    const prevDate = post.scheduled_date;
                    if (prevDate === targetIsoDate) return;
                    setPosts((prev) =>
                      prev
                        .map((p) => (p.id === post.id ? { ...p, scheduled_date: targetIsoDate } : p))
                        .sort((a, b) => a.scheduled_date.localeCompare(b.scheduled_date))
                    );
                    try {
                      const updated = await api.updatePost(post.id, {
                        scheduled_date: targetIsoDate,
                      });
                      setPosts((prev) =>
                        prev
                          .map((p) => (p.id === updated.id ? updated : p))
                          .sort((a, b) => a.scheduled_date.localeCompare(b.scheduled_date))
                      );
                      onToast('success', `Publicación movida al ${targetIsoDate}.`);
                    } catch (err) {
                      setPosts((prev) =>
                        prev
                          .map((p) => (p.id === post.id ? { ...p, scheduled_date: prevDate } : p))
                          .sort((a, b) => a.scheduled_date.localeCompare(b.scheduled_date))
                      );
                      onToast(
                        'error',
                        err instanceof Error ? err.message : 'No se pudo cambiar la fecha.'
                      );
                    }
                  }}
                />
              )}
              {view === 'feed' && (
                <FeedGrid
                  posts={filteredPosts}
                  onSelectPost={(p) => setReviewPostId(p.id)}
                />
              )}
              {view === 'table' && (
                <EditorialTable
                  posts={filteredPosts}
                  onSelectPost={(p) => setReviewPostId(p.id)}
                  onQuickApprove={(p) => handleStatusChange(p.id, 'approved')}
                  onBulkApprove={async (ids) => {
                    const updated = await Promise.all(
                      ids.map((id) => api.updatePostStatus(id, { status: 'approved' }))
                    );
                    const map = new Map(updated.map((u) => [u.id, u]));
                    setPosts((prev) => prev.map((p) => map.get(p.id) ?? p));
                    refreshStats();
                    onToast('success', `${ids.length} publicación(es) aprobadas.`);
                  }}
                  onBulkReschedule={async (ids, targetDate) => {
                    const updated = await Promise.all(
                      ids.map((id) => api.updatePost(id, { scheduled_date: targetDate }))
                    );
                    const map = new Map(updated.map((u) => [u.id, u]));
                    setPosts((prev) =>
                      prev
                        .map((p) => map.get(p.id) ?? p)
                        .sort((a, b) => a.scheduled_date.localeCompare(b.scheduled_date))
                    );
                    onToast('success', `${ids.length} publicación(es) movidas al ${targetDate}.`);
                  }}
                  onBulkDelete={async (ids) => {
                    await Promise.all(ids.map((id) => api.deletePost(id)));
                    const delSet = new Set(ids);
                    setPosts((prev) => prev.filter((p) => !delSet.has(p.id)));
                    refreshStats();
                    onToast('info', `${ids.length} publicación(es) eliminadas.`);
                  }}
                />
              )}
              {view === 'analytics' && activeClient && (
                <AnalyticsView
                  client={activeClient}
                  isSuperAdmin={isSuperAdmin}
                  onOpenSocialSettings={() => setClientModalMode('edit')}
                  onToast={onToast}
                />
              )}
              {view === 'inbox' && activeClient && (
                <SocialInboxView
                  client={activeClient}
                  isSuperAdmin={isSuperAdmin}
                  onOpenSocialSettings={() => setClientModalMode('edit')}
                  onToast={onToast}
                />
              )}
            </section>
          </div>
        )}
      </main>

      {/* Modals */}
      {reviewPost && activeClient && user && (
        <ReviewModal
          post={reviewPost}
          client={activeClient}
          currentUser={user}
          mode="manager"
          currentIndex={reviewIndex >= 0 ? reviewIndex : undefined}
          totalCount={reviewList.length > 1 ? reviewList.length : undefined}
          onPrevPost={
            reviewIndex > 0
              ? () => setReviewPostId(reviewList[reviewIndex - 1].id)
              : undefined
          }
          onNextPost={
            reviewIndex >= 0 && reviewIndex < reviewList.length - 1
              ? () => setReviewPostId(reviewList[reviewIndex + 1].id)
              : undefined
          }
          onClose={() => setReviewPostId(null)}
          onStatusChange={handleStatusChange}
          onAddComment={handleAddComment}
          onEditComment={handleEditComment}
          onDeleteComment={handleDeleteComment}
          onToggleResolveComment={handleToggleResolve}
          onEditPost={(p) => {
            setReviewPostId(null);
            setEditingPost(p);
            setShowPostModal(true);
          }}
          onDuplicatePost={handleDuplicatePost}
          onDeletePost={handleDeletePost}
          onPublishNow={handlePublishNow}
          onResetPublication={async (postId, platform) => {
            try {
              const updated = await api.resetPostPublication(postId, platform);
              setPosts((prev) => prev.map((p) => (p.id === updated.id ? updated : p)));
              onToast('info', 'Registro de publicación limpiado. Ya puedes volver a publicar en esa red.');
            } catch (err) {
              onToast('error', err instanceof Error ? err.message : 'No se pudo limpiar el registro.');
            }
          }}
          onToggleHidden={async (post, hidden) => {
            try {
              const updated = await api.updatePost(post.id, { hidden_from_client: hidden });
              setPosts((prev) => prev.map((p) => (p.id === updated.id ? updated : p)));
              onToast(
                'success',
                hidden
                  ? 'Publicación oculta para el cliente.'
                  : 'Publicación visible nuevamente para el cliente.'
              );
            } catch (err) {
              onToast(
                'error',
                err instanceof Error ? err.message : 'No se pudo cambiar la visibilidad.'
              );
            }
          }}
        />
      )}

      {showPostModal && activeClient && (
        <PostEditorModal
          clientId={activeClient.id}
          client={activeClient}
          clientName={activeClient.name}
          initialPost={editingPost}
          defaultDate={quickCreateDate}
          initialFiles={quickCreateFiles}
          onClose={() => {
            setShowPostModal(false);
            setEditingPost(null);
            setQuickCreateFiles(undefined);
          }}
          onOpenAiSettings={() => setShowAiModal(true)}
          aiConfigVersion={aiConfigVersion}
          onSaved={(saved, isNew) => {
            setPosts((prev) =>
              (isNew ? [...prev, saved] : prev.map((p) => (p.id === saved.id ? saved : p))).sort(
                (a, b) => a.scheduled_date.localeCompare(b.scheduled_date)
              )
            );
            refreshStats();
            onToast(
              'success',
              isNew ? 'Publicación agregada a la grilla.' : 'Cambios guardados en la publicación.'
            );
          }}
          onToast={onToast}
        />
      )}

      {showAiModal && (
        <AiSettingsModal
          onClose={() => setShowAiModal(false)}
          onUpdated={() => setAiConfigVersion((v) => v + 1)}
          onToast={onToast}
        />
      )}

      {showUsersModal && user && (
        <UsersModal
          clients={clients}
          currentUserId={user.id}
          onClose={() => setShowUsersModal(false)}
          onToast={onToast}
        />
      )}

      {showPasswordModal && (
        <ChangePasswordModal
          onClose={() => setShowPasswordModal(false)}
          onToast={onToast}
        />
      )}

      {clientModalMode && (
        <ClientModal
          initialClient={clientModalMode === 'edit' ? activeClient : null}
          brandManualOnly={!isSuperAdmin}
          onClose={() => setClientModalMode(null)}
          onSaved={(saved, isNew) => {
            setClients((prev) =>
              isNew ? [...prev, saved] : prev.map((c) => (c.id === saved.id ? saved : c))
            );
            refreshAuth();
            if (isNew) {
              setSelectedClientId(saved.id);
              onToast('success', `Empresa "${saved.name}" creada.`);
            } else {
              onToast('success', 'Configuración de marca actualizada.');
            }
          }}
          onDeleted={(deletedId) => {
            setClients((prev) => {
              const next = prev.filter((c) => c.id !== deletedId);
              setSelectedClientId(next[0]?.id ?? '');
              return next;
            });
            refreshAuth();
            onToast('info', 'Empresa eliminada.');
          }}
          onConnectionsChanged={refreshStats}
          onToast={onToast}
        />
      )}
    </div>
  );
}
