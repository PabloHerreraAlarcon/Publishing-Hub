import { useEffect, useState } from 'react';
import {
  CheckCircle2,
  Loader2,
  Trash2,
  Zap,
  Link2,
  ChevronDown,
  ChevronUp,
  Search,
  AlertCircle,
  KeyRound,
  Clock,
  Building2,
  UserRound,
  ExternalLink,
  Copy,
} from 'lucide-react';
import type {
  LinkedInDiscoveredAccount,
  MetaDiscoveredPage,
  Platform,
  SocialAccountItem,
  YouTubeDiscoveredChannel,
} from '../types';
import { api } from '../lib/api';
import { PlatformIcon } from './Badges';

interface SocialConnectionsTabProps {
  clientId?: string;
  clientName: string;
  onToast: (type: 'success' | 'info' | 'error', text: string) => void;
  onConnectionsChanged?: () => void;
}

export function SocialConnectionsTab({
  clientId,
  clientName,
  onToast,
  onConnectionsChanged,
}: SocialConnectionsTabProps) {
  const [accounts, setAccounts] = useState<SocialAccountItem[]>([]);
  const [loading, setLoading] = useState(Boolean(clientId));

  // Auto-discover from Meta token
  const [metaToken, setMetaToken] = useState('');
  const [discoveringMeta, setDiscoveringMeta] = useState(false);
  const [discoveredPages, setDiscoveredPages] = useState<MetaDiscoveredPage[]>([]);
  const [linkingPageId, setLinkingPageId] = useState<string | null>(null);

  // Meta App ID + Secret for automatic permanent token exchange (AES-256 encrypted server-side)
  const [showMetaAppCfg, setShowMetaAppCfg] = useState(false);
  const [metaAppId, setMetaAppId] = useState('');
  const [metaAppSecret, setMetaAppSecret] = useState('');
  const [hasMetaAppSecret, setHasMetaAppSecret] = useState(false);
  const [savingMetaAppCfg, setSavingMetaAppCfg] = useState(false);

  // Auto-discover from LinkedIn token
  const [linkedInToken, setLinkedInToken] = useState('');
  const [discoveringLinkedIn, setDiscoveringLinkedIn] = useState(false);
  const [discoveredLinkedIn, setDiscoveredLinkedIn] = useState<LinkedInDiscoveredAccount[]>([]);
  const [linkingLinkedInUrn, setLinkingLinkedInUrn] = useState<string | null>(null);

  // Auto-discover from YouTube (Google Refresh Token / Access Token)
  const [showGoogleCfg, setShowGoogleCfg] = useState(false);
  const [googleClientId, setGoogleClientId] = useState('');
  const [googleClientSecret, setGoogleClientSecret] = useState('');
  const [hasGoogleSecret, setHasGoogleSecret] = useState(false);
  const [savingGoogleCfg, setSavingGoogleCfg] = useState(false);
  const [ytToken, setYtToken] = useState('');
  const [discoveringYt, setDiscoveringYt] = useState(false);
  const [discoveredYt, setDiscoveredYt] = useState<YouTubeDiscoveredChannel[]>([]);
  const [linkingYtId, setLinkingYtId] = useState<string | null>(null);
  const [launchingYtOAuth, setLaunchingYtOAuth] = useState(false);
  const [copyingYtLink, setCopyingYtLink] = useState(false);
  const [showYtManualToken, setShowYtManualToken] = useState(false);

  // Manual connect fallback
  const [showManual, setShowManual] = useState(false);
  const [manualPlatform, setManualPlatform] = useState<'instagram' | 'facebook' | 'linkedin'>(
    'instagram'
  );
  const [manualAccountName, setManualAccountName] = useState('');
  const [manualHandle, setManualHandle] = useState('');
  const [manualExternalId, setManualExternalId] = useState('');
  const [manualToken, setManualToken] = useState('');
  const [savingManual, setSavingManual] = useState(false);

  // Per-account actions
  const [testingPlatform, setTestingPlatform] = useState<Platform | null>(null);
  const [deletingPlatform, setDeletingPlatform] = useState<Platform | null>(null);

  const loadAccounts = async () => {
    if (!clientId) return;
    setLoading(true);
    try {
      const list = await api.getClientSocialAccounts(clientId);
      setAccounts(list);
    } catch {
      // ignore on first load
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    const onMessage = (ev: MessageEvent) => {
      if (ev.data && typeof ev.data === 'object' && ev.data.type === 'ph-studio-oauth-success') {
        loadAccounts();
        onConnectionsChanged?.();
        const ch = typeof ev.data.channel === 'string' && ev.data.channel ? ` (${ev.data.channel})` : '';
        onToast('success', `YouTube${ch} conectado con éxito.`);
      }
    };
    window.addEventListener('message', onMessage);
    return () => window.removeEventListener('message', onMessage);
  }, [clientId]);

  useEffect(() => {
    loadAccounts();
    api
      .getMetaAppConfig()
      .then((cfg) => {
        setMetaAppId(cfg.app_id || '');
        setHasMetaAppSecret(Boolean(cfg.has_secret));
      })
      .catch(() => {});
    api
      .getYouTubeAppConfig()
      .then((cfg) => {
        setGoogleClientId(cfg.client_id || '');
        setHasGoogleSecret(Boolean(cfg.has_secret));
      })
      .catch(() => {});
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [clientId]);

  if (!clientId) {
    return (
      <div className="rounded-2xl border border-dashed border-zinc-300/90 bg-zinc-50/70 p-6 text-center dark:border-zinc-700 dark:bg-zinc-900/40">
        <p className="text-sm font-semibold text-zinc-800 dark:text-zinc-200">
          Primero guarda la empresa para conectar sus redes sociales
        </p>
        <p className="mt-1.5 text-xs text-zinc-500 dark:text-zinc-400">
          Una vez creada, abre <strong>Configurar → RRSS</strong> para vincular Facebook, Instagram Profesional y LinkedIn.
        </p>
      </div>
    );
  }

  const fbAccount = accounts.find((a) => a.platform === 'facebook');
  const igAccount = accounts.find((a) => a.platform === 'instagram');
  const liAccount = accounts.find((a) => a.platform === 'linkedin');
  const ytAccount = accounts.find((a) => a.platform === 'youtube');

  const handleDiscoverMeta = async () => {
    if (!metaToken.trim()) {
      onToast('error', 'Pega primero un token de Meta.');
      return;
    }
    setDiscoveringMeta(true);
    try {
      const res = await api.discoverMetaAccounts(metaToken.trim());
      setDiscoveredPages(res.pages);
      if (res.pages.length === 0) {
        onToast(
          'info',
          'El token es válido pero no devolvió páginas. Verifica los permisos pages_show_list / pages_manage_posts.'
        );
      } else if (res.exchanged_to_permanent) {
        onToast(
          'success',
          `Se detectaron ${res.pages.length} página(s) con tokens permanentes (sin vencimiento).`
        );
      } else if (res.exchange_error) {
        onToast(
          'error',
          `Atención: token temporal (~1 h). Meta rechazó el canje a permanente: ${res.exchange_error}. Usa un User Token de la misma Meta App.`
        );
      } else {
        onToast(
          'info',
          `Se detectaron ${res.pages.length} página(s) con token temporal (~1 h). Activa App ID y Secret arriba para tokens permanentes.`
        );
      }
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'No se pudieron detectar las cuentas.');
    } finally {
      setDiscoveringMeta(false);
    }
  };

  const handleLinkDiscoveredPage = async (page: MetaDiscoveredPage) => {
    setLinkingPageId(page.page_id);
    try {
      await api.saveClientSocialAccount(clientId, {
        platform: 'facebook',
        account_name: page.page_name,
        account_handle: page.page_name,
        external_account_id: page.page_id,
        access_token: page.page_access_token,
      });

      if (page.instagram_id) {
        await api.saveClientSocialAccount(clientId, {
          platform: 'instagram',
          account_name: page.instagram_name || page.page_name,
          account_handle: page.instagram_username ? `@${page.instagram_username}` : '',
          external_account_id: page.instagram_id,
          access_token: page.page_access_token,
        });
      }

      await loadAccounts();
      onConnectionsChanged?.();
      setDiscoveredPages([]);
      setMetaToken('');
      onToast(
        'success',
        page.instagram_id
          ? `Facebook (${page.page_name}) e Instagram (@${page.instagram_username || page.instagram_id}) vinculados con éxito.`
          : `Página de Facebook (${page.page_name}) vinculada. (No se detectó cuenta de Instagram Profesional enlazada a esta página).`
      );
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'No se pudo vincular la cuenta.');
    } finally {
      setLinkingPageId(null);
    }
  };

  const handleDiscoverLinkedIn = async () => {
    if (!linkedInToken.trim()) {
      onToast('error', 'Pega primero un Access Token de LinkedIn.');
      return;
    }
    setDiscoveringLinkedIn(true);
    try {
      const res = await api.discoverLinkedInAccounts(linkedInToken.trim());
      setDiscoveredLinkedIn(res.accounts);
      if (res.org_error) {
        onToast('error', `LinkedIn empresas: ${res.org_error}`);
      } else {
        onToast('success', `Se detectaron ${res.accounts.length} cuenta(s) de LinkedIn.`);
      }
    } catch (err) {
      onToast(
        'error',
        err instanceof Error ? err.message : 'No se pudieron detectar cuentas en LinkedIn.'
      );
    } finally {
      setDiscoveringLinkedIn(false);
    }
  };

  const handleLinkDiscoveredLinkedIn = async (acct: LinkedInDiscoveredAccount) => {
    setLinkingLinkedInUrn(acct.urn);
    try {
      await api.saveClientSocialAccount(clientId, {
        platform: 'linkedin',
        account_name: acct.name,
        account_handle: acct.handle,
        external_account_id: acct.urn,
        access_token: linkedInToken.trim(),
      });
      await loadAccounts();
      onConnectionsChanged?.();
      setDiscoveredLinkedIn([]);
      setLinkedInToken('');
      onToast('success', `LinkedIn (${acct.name}) vinculado con éxito.`);
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'No se pudo vincular LinkedIn.');
    } finally {
      setLinkingLinkedInUrn(null);
    }
  };

  const handleManualConnect = async () => {
    if (!manualExternalId.trim() || !manualToken.trim()) {
      onToast('error', 'Completa el ID / URN de cuenta y el Access Token.');
      return;
    }
    setSavingManual(true);
    try {
      await api.saveClientSocialAccount(clientId, {
        platform: manualPlatform,
        account_name: manualAccountName.trim() || clientName,
        account_handle: manualHandle.trim(),
        external_account_id: manualExternalId.trim(),
        access_token: manualToken.trim(),
      });
      await loadAccounts();
      onConnectionsChanged?.();
      setManualExternalId('');
      setManualToken('');
      setManualAccountName('');
      setManualHandle('');
      setShowManual(false);
      const label =
        manualPlatform === 'instagram'
          ? 'Instagram'
          : manualPlatform === 'facebook'
          ? 'Facebook'
          : 'LinkedIn';
      onToast('success', `Cuenta de ${label} conectada.`);
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Error guardando conexión.');
    } finally {
      setSavingManual(false);
    }
  };

  const handleTest = async (platform: Platform) => {
    setTestingPlatform(platform);
    try {
      const res = await api.testClientSocialAccount(clientId, platform);
      onToast('success', `Conexión activa: ${res.label}`);
      await loadAccounts();
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Error probando conexión.');
      await loadAccounts();
    } finally {
      setTestingPlatform(null);
    }
  };

  const handleDisconnect = async (platform: Platform) => {
    setDeletingPlatform(platform);
    try {
      await api.deleteClientSocialAccount(clientId, platform);
      await loadAccounts();
      onConnectionsChanged?.();
      onToast('info', 'Cuenta desconectada.');
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'No se pudo desconectar.');
    } finally {
      setDeletingPlatform(null);
    }
  };

  const renderAccountCard = (
    platform: 'instagram' | 'facebook' | 'linkedin' | 'youtube',
    label: string,
    account: SocialAccountItem | undefined
  ) => (
    <div className="rounded-2xl border border-zinc-200/85 bg-white p-3.5 dark:border-zinc-800 dark:bg-zinc-900/50">
      <div className="flex items-start justify-between gap-2">
        <div className="flex min-w-0 items-center gap-2">
          <PlatformIcon platform={platform} className="h-6 w-6 shrink-0" />
          <div className="min-w-0">
            <p className="truncate text-xs font-bold text-zinc-900 dark:text-zinc-100">{label}</p>
            <p className="truncate text-[11px] text-zinc-500 dark:text-zinc-400">
              {account ? account.account_name || account.account_handle : 'Sin conectar'}
            </p>
          </div>
        </div>

        {account ? (
          <span
            className={`inline-flex shrink-0 items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-semibold ${
              account.status === 'error'
                ? 'bg-rose-50 text-rose-700 dark:bg-rose-500/15 dark:text-rose-300'
                : 'bg-emerald-50 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300'
            }`}
          >
            {account.status === 'error' ? (
              <AlertCircle className="h-3 w-3" />
            ) : (
              <CheckCircle2 className="h-3 w-3" />
            )}
            {account.status === 'error' ? 'Revisar' : 'Activa'}
          </span>
        ) : (
          <span className="shrink-0 rounded-full bg-zinc-100 px-2 py-0.5 text-[10px] font-medium text-zinc-500 dark:bg-zinc-800 dark:text-zinc-400">
            Pendiente
          </span>
        )}
      </div>

      {account && (
        <>
          <p className="mt-2 truncate font-mono-num text-[10px] text-zinc-400">
            {account.external_account_id}
          </p>
          {account.last_error && (
            <p className="mt-1.5 rounded-lg bg-rose-50 px-2 py-1 text-[10.5px] text-rose-700 dark:bg-rose-500/15 dark:text-rose-300">
              {account.last_error}
            </p>
          )}
          <div className="mt-2.5 flex items-center gap-1.5 border-t border-zinc-100 pt-2 dark:border-zinc-800">
            <button
              type="button"
              disabled={testingPlatform === platform}
              onClick={() => handleTest(platform)}
              className="btn-tactile inline-flex flex-1 items-center justify-center gap-1 rounded-xl border border-zinc-200 bg-zinc-50 px-2 py-1.5 text-[11px] font-semibold text-zinc-700 hover:bg-white dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-200"
            >
              {testingPlatform === platform ? (
                <Loader2 className="h-3 w-3 animate-spin" />
              ) : (
                <Zap className="h-3 w-3 text-emerald-500" />
              )}
              Probar
            </button>
            <button
              type="button"
              disabled={deletingPlatform === platform}
              onClick={() => handleDisconnect(platform)}
              title="Desconectar"
              className="inline-flex items-center justify-center rounded-xl p-1.5 text-rose-600 hover:bg-rose-50 dark:text-rose-400 dark:hover:bg-rose-500/15"
            >
              {deletingPlatform === platform ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Trash2 className="h-3.5 w-3.5" />
              )}
            </button>
          </div>
        </>
      )}
    </div>
  );

  return (
    <div className="space-y-4">
      {/* Schedule Info Strip */}
      <div className="flex items-start gap-2.5 rounded-2xl border border-zinc-200/80 bg-zinc-50/80 px-4 py-3 text-xs text-zinc-600 dark:border-zinc-800 dark:bg-zinc-900/50 dark:text-zinc-300">
        <Clock className="mt-0.5 h-4 w-4 shrink-0 text-zinc-400" />
        <div>
          <p className="font-semibold text-zinc-800 dark:text-zinc-100">
            Publicación directa y automática (Hora Chile · America/Santiago)
          </p>
          <p className="mt-0.5 text-[11.5px] text-zinc-500 dark:text-zinc-400">
            Cada 5 minutos, PH Studio revisa las publicaciones en estado <strong>Aprobada</strong> cuya fecha/hora ya llegó y las publica automáticamente en las redes conectadas. Los tokens se guardan cifrados con AES-256.
          </p>
        </div>
      </div>

      {/* Connected Accounts Cards (Instagram, Facebook, LinkedIn, YouTube) */}
      {loading ? (
        <div className="flex items-center justify-center py-6 text-xs text-zinc-400">
          <Loader2 className="mr-2 h-4 w-4 animate-spin" />
          Cargando conexiones...
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          {renderAccountCard('instagram', 'Instagram', igAccount)}
          {renderAccountCard('facebook', 'Facebook', fbAccount)}
          {renderAccountCard('linkedin', 'LinkedIn', liAccount)}
          {renderAccountCard('youtube', 'YouTube', ytAccount)}
        </div>
      )}

      {/* 1-Click Auto-Discovery Wizard: Meta (Facebook + Instagram) */}
      <div className="rounded-2xl border border-zinc-200/85 bg-zinc-50/60 p-4 dark:border-zinc-800 dark:bg-zinc-900/40">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Link2 className="h-4 w-4 text-zinc-500" />
            <h3 className="text-xs font-bold text-zinc-900 dark:text-zinc-100">
              Conectar Facebook e Instagram en 1 clic (Meta Graph API)
            </h3>
          </div>
          <button
            type="button"
            onClick={() => setShowMetaAppCfg((v) => !v)}
            className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-[10.5px] font-semibold transition ${
              hasMetaAppSecret && metaAppId
                ? 'bg-emerald-50 text-emerald-700 hover:bg-emerald-100 dark:bg-emerald-500/15 dark:text-emerald-300'
                : 'bg-zinc-200/70 text-zinc-700 hover:bg-zinc-200 dark:bg-zinc-800 dark:text-zinc-300'
            }`}
          >
            <KeyRound className="h-3 w-3" />
            {hasMetaAppSecret && metaAppId ? 'Tokens permanentes activos' : 'Activar tokens permanentes'}
          </button>
        </div>

        {showMetaAppCfg && (
          <div className="mt-3 space-y-2.5 rounded-xl border border-zinc-200/90 bg-white p-3 dark:border-zinc-800 dark:bg-zinc-900">
            <p className="text-[11px] leading-relaxed text-zinc-500 dark:text-zinc-400">
              Guarda 1 sola vez el <strong>App ID</strong> y la <strong>Clave secreta</strong> de tu app de Meta (<em>Configuración de la app → Básica</em>). Se cifra con <strong>AES-256</strong> en el servidor y nunca vuelve al navegador. Así, cada token que pegues abajo se convierte automáticamente en un <strong>Page Token sin vencimiento</strong>.
            </p>
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              <input
                type="text"
                value={metaAppId}
                onChange={(e) => setMetaAppId(e.target.value)}
                placeholder="Meta App ID (ej: 2969497533443392)"
                className="w-full rounded-xl border border-zinc-200 bg-zinc-50 px-3 py-1.5 font-mono-num text-xs text-zinc-900 outline-none focus:border-zinc-900 dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-100"
              />
              <input
                type="password"
                value={metaAppSecret}
                onChange={(e) => setMetaAppSecret(e.target.value)}
                placeholder={
                  hasMetaAppSecret
                    ? 'Clave secreta guardada (pega otra para reemplazar)'
                    : 'Clave secreta de la app (App Secret)'
                }
                className="w-full rounded-xl border border-zinc-200 bg-zinc-50 px-3 py-1.5 font-mono-num text-xs text-zinc-900 outline-none focus:border-zinc-900 dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-100"
              />
            </div>
            <div className="flex justify-end">
              <button
                type="button"
                disabled={savingMetaAppCfg || (!metaAppId.trim() && !metaAppSecret.trim())}
                onClick={async () => {
                  setSavingMetaAppCfg(true);
                  try {
                    const saved = await api.saveMetaAppConfig({
                      app_id: metaAppId.trim(),
                      ...(metaAppSecret.trim() ? { app_secret: metaAppSecret.trim() } : {}),
                    });
                    setMetaAppId(saved.app_id);
                    setHasMetaAppSecret(saved.has_secret);
                    setMetaAppSecret('');
                    setShowMetaAppCfg(false);
                    onToast(
                      'success',
                      'Credenciales de Meta cifradas con AES-256. Ahora al detectar cuentas se generarán tokens permanentes.'
                    );
                  } catch (err) {
                    onToast(
                      'error',
                      err instanceof Error ? err.message : 'No se pudieron guardar las credenciales.'
                    );
                  } finally {
                    setSavingMetaAppCfg(false);
                  }
                }}
                className="btn-tactile inline-flex items-center gap-1.5 rounded-xl bg-zinc-900 px-3.5 py-1.5 text-[11px] font-semibold text-white hover:bg-zinc-800 disabled:opacity-45 dark:bg-white dark:text-zinc-900"
              >
                {savingMetaAppCfg && <Loader2 className="h-3 w-3 animate-spin" />}
                Guardar cifrado
              </button>
            </div>
          </div>
        )}
        <p className="mt-1 text-[11.5px] leading-relaxed text-zinc-500 dark:text-zinc-400">
          Pega un token de Meta con permisos{' '}
          <code className="rounded bg-zinc-200/70 px-1 py-0.5 text-[10.5px] dark:bg-zinc-800">
            pages_manage_posts
          </code>
          ,{' '}
          <code className="rounded bg-zinc-200/70 px-1 py-0.5 text-[10.5px] dark:bg-zinc-800">
            instagram_content_publish
          </code>{' '}
          y{' '}
          <code className="rounded bg-zinc-200/70 px-1 py-0.5 text-[10.5px] dark:bg-zinc-800">
            business_management
          </code>
          .
        </p>

        <div className="mt-3 flex flex-col gap-2 sm:flex-row">
          <div className="relative flex-1">
            <KeyRound className="pointer-events-none absolute top-1/2 left-3 h-3.5 w-3.5 -translate-y-1/2 text-zinc-400" />
            <input
              type="password"
              value={metaToken}
              onChange={(e) => setMetaToken(e.target.value)}
              placeholder="Pega aquí tu token de Meta (EAA...)"
              className="w-full rounded-xl border border-zinc-200 bg-white py-2 pr-3 pl-9 font-mono-num text-xs text-zinc-900 outline-none focus:border-zinc-900 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-100 dark:focus:border-white"
            />
          </div>
          <button
            type="button"
            disabled={discoveringMeta || !metaToken.trim()}
            onClick={handleDiscoverMeta}
            className="btn-tactile inline-flex shrink-0 items-center justify-center gap-1.5 rounded-xl bg-zinc-900 px-4 py-2 text-xs font-semibold text-white hover:bg-zinc-800 disabled:opacity-45 dark:bg-white dark:text-zinc-900 dark:hover:bg-zinc-200"
          >
            {discoveringMeta ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <Search className="h-3.5 w-3.5" />
            )}
            Detectar cuentas
          </button>
        </div>

        {discoveredPages.length > 0 && (
          <div className="mt-3 space-y-2 border-t border-zinc-200/70 pt-3 dark:border-zinc-800">
            <p className="text-[11px] font-semibold uppercase tracking-wider text-zinc-400">
              Selecciona la página que corresponde a {clientName}
            </p>
            {discoveredPages.map((pg) => (
              <div
                key={pg.page_id}
                className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-zinc-200 bg-white p-3 dark:border-zinc-800 dark:bg-zinc-900"
              >
                <div className="min-w-0 space-y-1">
                  <div className="flex items-center gap-1.5 text-xs font-bold text-zinc-900 dark:text-zinc-100">
                    <PlatformIcon platform="facebook" className="h-4 w-4" />
                    <span className="truncate">{pg.page_name}</span>
                    <span className="font-mono-num text-[10px] font-normal text-zinc-400">
                      ({pg.page_id})
                    </span>
                  </div>
                  {pg.instagram_id ? (
                    <div className="flex items-center gap-1.5 text-[11.5px] text-zinc-600 dark:text-zinc-300">
                      <PlatformIcon platform="instagram" className="h-4 w-4" />
                      <span>
                        @{pg.instagram_username || pg.instagram_name || pg.instagram_id}
                      </span>
                      <span className="rounded bg-emerald-50 px-1.5 py-0.5 text-[10px] font-semibold text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300">
                        IG enlazado
                      </span>
                    </div>
                  ) : (
                    <p className="text-[11px] text-zinc-400">
                      Sin cuenta de Instagram Profesional enlazada a esta página
                    </p>
                  )}
                </div>

                <button
                  type="button"
                  disabled={linkingPageId === pg.page_id}
                  onClick={() => handleLinkDiscoveredPage(pg)}
                  className="btn-tactile inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-emerald-700 disabled:opacity-50"
                >
                  {linkingPageId === pg.page_id ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <CheckCircle2 className="h-3.5 w-3.5" />
                  )}
                  Vincular
                </button>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* 1-Click Auto-Discovery Wizard: LinkedIn (Company Pages & Personal Profiles) */}
      <div className="rounded-2xl border border-zinc-200/85 bg-zinc-50/60 p-4 dark:border-zinc-800 dark:bg-zinc-900/40">
        <div className="flex items-center gap-2">
          <PlatformIcon platform="linkedin" className="h-4 w-4" />
          <h3 className="text-xs font-bold text-zinc-900 dark:text-zinc-100">
            Conectar LinkedIn en 1 clic (Página de Empresa o Perfil)
          </h3>
        </div>
        <p className="mt-1 text-[11.5px] leading-relaxed text-zinc-500 dark:text-zinc-400">
          Pega tu Access Token de LinkedIn (con{' '}
          <code className="rounded bg-zinc-200/70 px-1 py-0.5 text-[10.5px] dark:bg-zinc-800">
            w_organization_social
          </code>{' '}
          para Páginas de empresa o{' '}
          <code className="rounded bg-zinc-200/70 px-1 py-0.5 text-[10.5px] dark:bg-zinc-800">
            w_member_social
          </code>{' '}
          para perfil personal). Soporta texto, fotos, carruseles y video.
        </p>

        <div className="mt-3 flex flex-col gap-2 sm:flex-row">
          <div className="relative flex-1">
            <KeyRound className="pointer-events-none absolute top-1/2 left-3 h-3.5 w-3.5 -translate-y-1/2 text-zinc-400" />
            <input
              type="password"
              value={linkedInToken}
              onChange={(e) => setLinkedInToken(e.target.value)}
              placeholder="Pega aquí tu Access Token de LinkedIn (AQ...)"
              className="w-full rounded-xl border border-zinc-200 bg-white py-2 pr-3 pl-9 font-mono-num text-xs text-zinc-900 outline-none focus:border-zinc-900 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-100 dark:focus:border-white"
            />
          </div>
          <button
            type="button"
            disabled={discoveringLinkedIn || !linkedInToken.trim()}
            onClick={handleDiscoverLinkedIn}
            className="btn-tactile inline-flex shrink-0 items-center justify-center gap-1.5 rounded-xl bg-zinc-900 px-4 py-2 text-xs font-semibold text-white hover:bg-zinc-800 disabled:opacity-45 dark:bg-white dark:text-zinc-900 dark:hover:bg-zinc-200"
          >
            {discoveringLinkedIn ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <Search className="h-3.5 w-3.5" />
            )}
            Detectar cuentas
          </button>
        </div>

        {discoveredLinkedIn.length > 0 && (
          <div className="mt-3 space-y-2 border-t border-zinc-200/70 pt-3 dark:border-zinc-800">
            <p className="text-[11px] font-semibold uppercase tracking-wider text-zinc-400">
              Selecciona la cuenta de LinkedIn para {clientName}
            </p>
            {discoveredLinkedIn.map((acct) => (
              <div
                key={acct.urn}
                className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-zinc-200 bg-white p-3 dark:border-zinc-800 dark:bg-zinc-900"
              >
                <div className="min-w-0 space-y-0.5">
                  <div className="flex items-center gap-1.5 text-xs font-bold text-zinc-900 dark:text-zinc-100">
                    {acct.type === 'organization' ? (
                      <Building2 className="h-3.5 w-3.5 text-[#0A66C2]" />
                    ) : (
                      <UserRound className="h-3.5 w-3.5 text-[#0A66C2]" />
                    )}
                    <span className="truncate">{acct.name}</span>
                    <span className="rounded bg-sky-50 px-1.5 py-0.5 text-[10px] font-semibold text-sky-700 dark:bg-sky-500/15 dark:text-sky-300">
                      {acct.type === 'organization' ? 'Empresa' : 'Perfil'}
                    </span>
                  </div>
                  <p className="truncate font-mono-num text-[10.5px] text-zinc-400">
                    {acct.handle} · {acct.urn}
                  </p>
                </div>

                <button
                  type="button"
                  disabled={linkingLinkedInUrn === acct.urn}
                  onClick={() => handleLinkDiscoveredLinkedIn(acct)}
                  className="btn-tactile inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-emerald-700 disabled:opacity-50"
                >
                  {linkingLinkedInUrn === acct.urn ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <CheckCircle2 className="h-3.5 w-3.5" />
                  )}
                  Vincular
                </button>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* 1-Click Auto-Discovery Wizard: YouTube (Shorts & Videos via Google OAuth) */}
      <div className="rounded-2xl border border-zinc-200/85 bg-zinc-50/60 p-4 dark:border-zinc-800 dark:bg-zinc-900/40">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <PlatformIcon platform="youtube" className="h-4 w-4" />
            <h3 className="text-xs font-bold text-zinc-900 dark:text-zinc-100">
              Conectar YouTube en 1 clic (Shorts y Videos)
            </h3>
          </div>
          <button
            type="button"
            onClick={() => setShowGoogleCfg((v) => !v)}
            className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-[10.5px] font-semibold transition ${
              hasGoogleSecret && googleClientId
                ? 'bg-emerald-50 text-emerald-700 hover:bg-emerald-100 dark:bg-emerald-500/15 dark:text-emerald-300'
                : 'bg-zinc-200/70 text-zinc-700 hover:bg-zinc-200 dark:bg-zinc-800 dark:text-zinc-300'
            }`}
          >
            <KeyRound className="h-3 w-3" />
            {hasGoogleSecret && googleClientId ? 'Google OAuth activo' : 'Configurar Google OAuth'}
          </button>
        </div>

        {showGoogleCfg && (
          <div className="mt-3 space-y-2.5 rounded-xl border border-zinc-200/90 bg-white p-3 dark:border-zinc-800 dark:bg-zinc-900">
            <p className="text-[11px] leading-relaxed text-zinc-500 dark:text-zinc-400">
              Guarda 1 sola vez tu <strong>Google Client ID</strong> y <strong>Client Secret</strong> (cifrado con AES-256). Sirve tanto para <strong>YouTube</strong> como para <strong>Google Business Profile</strong> y permite renovar tokens automáticamente sin vencimiento.
            </p>
            <div className="flex items-center justify-between gap-2 rounded-lg bg-zinc-50 px-2.5 py-1.5 text-[10.5px] text-zinc-500 dark:bg-zinc-950 dark:text-zinc-400">
              <span className="truncate font-mono-num">
                Redirect URI: {window.location.origin}/api/social/youtube/oauth/callback
              </span>
              <button
                type="button"
                onClick={async () => {
                  try {
                    await navigator.clipboard.writeText(
                      `${window.location.origin}/api/social/youtube/oauth/callback`
                    );
                    onToast('success', 'Redirect URI copiada para pegar en Google Cloud.');
                  } catch {
                    onToast('error', 'No se pudo copiar al portapapeles.');
                  }
                }}
                className="inline-flex shrink-0 items-center gap-1 rounded px-1.5 py-0.5 font-medium text-zinc-700 hover:bg-zinc-200/70 dark:text-zinc-300 dark:hover:bg-zinc-800"
              >
                <Copy className="h-3 w-3" />
                Copiar
              </button>
            </div>
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              <input
                type="text"
                value={googleClientId}
                onChange={(e) => setGoogleClientId(e.target.value)}
                placeholder="Google Client ID (....apps.googleusercontent.com)"
                className="w-full rounded-xl border border-zinc-200 bg-zinc-50 px-3 py-1.5 font-mono-num text-xs text-zinc-900 outline-none focus:border-zinc-900 dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-100"
              />
              <input
                type="password"
                value={googleClientSecret}
                onChange={(e) => setGoogleClientSecret(e.target.value)}
                placeholder={
                  hasGoogleSecret ? 'Client Secret guardado (pega otro para reemplazar)' : 'Google Client Secret (GOCSPX-...)'
                }
                className="w-full rounded-xl border border-zinc-200 bg-zinc-50 px-3 py-1.5 font-mono-num text-xs text-zinc-900 outline-none focus:border-zinc-900 dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-100"
              />
            </div>
            <div className="flex justify-end">
              <button
                type="button"
                disabled={savingGoogleCfg || (!googleClientId.trim() && !googleClientSecret.trim())}
                onClick={async () => {
                  setSavingGoogleCfg(true);
                  try {
                    const saved = await api.saveYouTubeAppConfig({
                      client_id: googleClientId.trim(),
                      ...(googleClientSecret.trim() ? { client_secret: googleClientSecret.trim() } : {}),
                    });
                    setGoogleClientId(saved.client_id);
                    setHasGoogleSecret(saved.has_secret);
                    setGoogleClientSecret('');
                    setShowGoogleCfg(false);
                    onToast('success', 'Credenciales de Google OAuth cifradas con AES-256.');
                  } catch (err) {
                    onToast('error', err instanceof Error ? err.message : 'No se pudieron guardar.');
                  } finally {
                    setSavingGoogleCfg(false);
                  }
                }}
                className="btn-tactile inline-flex items-center gap-1.5 rounded-xl bg-zinc-900 px-3.5 py-1.5 text-[11px] font-semibold text-white hover:bg-zinc-800 disabled:opacity-45 dark:bg-white dark:text-zinc-900"
              >
                {savingGoogleCfg && <Loader2 className="h-3 w-3 animate-spin" />}
                Guardar cifrado
              </button>
            </div>
          </div>
        )}

        <p className="mt-1.5 text-[11.5px] leading-relaxed text-zinc-500 dark:text-zinc-400">
          Conecta el canal de <strong>{clientName}</strong> en 1 clic con Google, o copia un enlace seguro (válido 72 h) para que tu cliente autorice su propio canal sin compartir contraseñas.
        </p>

        <div className="mt-3 flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={launchingYtOAuth || !hasGoogleSecret || !googleClientId}
            onClick={async () => {
              if (!clientId) return;
              setLaunchingYtOAuth(true);
              try {
                const { url } = await api.getYouTubeOAuthUrl(clientId);
                const w = 520;
                const h = 660;
                const left = window.screenX + Math.max(0, (window.outerWidth - w) / 2);
                const top = window.screenY + Math.max(0, (window.outerHeight - h) / 2);
                window.open(
                  url,
                  'ph_studio_youtube_oauth',
                  `width=${w},height=${h},left=${left},top=${top},noopener=no`
                );
              } catch (err) {
                onToast(
                  'error',
                  err instanceof Error ? err.message : 'No se pudo iniciar la conexión con Google.'
                );
              } finally {
                setLaunchingYtOAuth(false);
              }
            }}
            className="btn-tactile inline-flex items-center gap-1.5 rounded-xl bg-zinc-900 px-3.5 py-2 text-xs font-semibold text-white hover:bg-zinc-800 disabled:opacity-45 dark:bg-white dark:text-zinc-900 dark:hover:bg-zinc-200"
          >
            {launchingYtOAuth ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <ExternalLink className="h-3.5 w-3.5" />
            )}
            Conectar con Google
          </button>

          <button
            type="button"
            disabled={copyingYtLink || !hasGoogleSecret || !googleClientId}
            onClick={async () => {
              if (!clientId) return;
              setCopyingYtLink(true);
              try {
                const { url } = await api.getYouTubeOAuthUrl(clientId);
                await navigator.clipboard.writeText(url);
                onToast(
                  'success',
                  `Enlace de conexión copiado. Envíalo a ${clientName} para que conecte su canal.`
                );
              } catch (err) {
                onToast(
                  'error',
                  err instanceof Error ? err.message : 'No se pudo generar el enlace.'
                );
              } finally {
                setCopyingYtLink(false);
              }
            }}
            className="btn-tactile inline-flex items-center gap-1.5 rounded-xl border border-zinc-200 bg-white px-3.5 py-2 text-xs font-semibold text-zinc-700 hover:bg-zinc-50 disabled:opacity-45 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-200 dark:hover:bg-zinc-800"
          >
            {copyingYtLink ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <Copy className="h-3.5 w-3.5" />
            )}
            Copiar enlace para cliente
          </button>

          <button
            type="button"
            onClick={() => setShowYtManualToken((v) => !v)}
            className="ml-auto text-[11px] font-medium text-zinc-400 hover:text-zinc-700 dark:hover:text-zinc-200"
          >
            {showYtManualToken ? 'Ocultar token manual' : 'Usar token manual'}
          </button>
        </div>

        {showYtManualToken && (
        <div className="mt-3 flex flex-col gap-2 sm:flex-row">
          <div className="relative flex-1">
            <KeyRound className="pointer-events-none absolute top-1/2 left-3 h-3.5 w-3.5 -translate-y-1/2 text-zinc-400" />
            <input
              type="password"
              value={ytToken}
              onChange={(e) => setYtToken(e.target.value)}
              placeholder="Pega aquí tu Refresh Token (1//...) o Access Token (ya29...)"
              className="w-full rounded-xl border border-zinc-200 bg-white py-2 pr-3 pl-9 font-mono-num text-xs text-zinc-900 outline-none focus:border-zinc-900 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-100 dark:focus:border-white"
            />
          </div>
          <button
            type="button"
            disabled={discoveringYt || !ytToken.trim()}
            onClick={async () => {
              setDiscoveringYt(true);
              try {
                const res = await api.discoverYouTubeChannels(ytToken.trim());
                setDiscoveredYt(res.channels);
                if (res.channels.length === 0) {
                  onToast('info', 'El token es válido pero no se encontraron canales de YouTube.');
                } else {
                  onToast(
                    'success',
                    res.used_refresh_token
                      ? `Se detectaron ${res.channels.length} canal(es) con Refresh Token permanente.`
                      : `Se detectaron ${res.channels.length} canal(es) de YouTube.`
                  );
                }
              } catch (err) {
                onToast('error', err instanceof Error ? err.message : 'No se pudieron detectar canales.');
              } finally {
                setDiscoveringYt(false);
              }
            }}
            className="btn-tactile inline-flex shrink-0 items-center justify-center gap-1.5 rounded-xl bg-zinc-900 px-4 py-2 text-xs font-semibold text-white hover:bg-zinc-800 disabled:opacity-45 dark:bg-white dark:text-zinc-900 dark:hover:bg-zinc-200"
          >
            {discoveringYt ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Search className="h-3.5 w-3.5" />}
            Detectar canales
          </button>
        </div>
        )}

        {discoveredYt.length > 0 && (
          <div className="mt-3 space-y-2 border-t border-zinc-200/70 pt-3 dark:border-zinc-800">
            <p className="text-[11px] font-semibold uppercase tracking-wider text-zinc-400">
              Selecciona el canal de YouTube para {clientName}
            </p>
            {discoveredYt.map((ch) => (
              <div
                key={ch.channel_id}
                className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-zinc-200 bg-white p-3 dark:border-zinc-800 dark:bg-zinc-900"
              >
                <div className="min-w-0 space-y-0.5">
                  <div className="flex items-center gap-1.5 text-xs font-bold text-zinc-900 dark:text-zinc-100">
                    <PlatformIcon platform="youtube" className="h-4 w-4" />
                    <span className="truncate">{ch.title}</span>
                  </div>
                  <p className="truncate font-mono-num text-[10.5px] text-zinc-400">
                    {ch.handle || ch.channel_id} · {ch.subscribers.toLocaleString('es-CL')} suscriptores
                  </p>
                </div>

                <button
                  type="button"
                  disabled={linkingYtId === ch.channel_id}
                  onClick={async () => {
                    setLinkingYtId(ch.channel_id);
                    try {
                      await api.saveClientSocialAccount(clientId, {
                        platform: 'youtube',
                        account_name: ch.title,
                        account_handle: ch.handle || ch.title,
                        external_account_id: ch.channel_id,
                        access_token: ytToken.trim(),
                      });
                      await loadAccounts();
                      onConnectionsChanged?.();
                      setDiscoveredYt([]);
                      setYtToken('');
                      onToast('success', `YouTube (${ch.title}) vinculado con éxito.`);
                    } catch (err) {
                      onToast('error', err instanceof Error ? err.message : 'No se pudo vincular YouTube.');
                    } finally {
                      setLinkingYtId(null);
                    }
                  }}
                  className="btn-tactile inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-emerald-700 disabled:opacity-50"
                >
                  {linkingYtId === ch.channel_id ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <CheckCircle2 className="h-3.5 w-3.5" />
                  )}
                  Vincular
                </button>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Collapsible Manual Connection */}
      <div className="rounded-2xl border border-zinc-200/75 bg-white dark:border-zinc-800 dark:bg-zinc-900/30">
        <button
          type="button"
          onClick={() => setShowManual((v) => !v)}
          className="flex w-full items-center justify-between px-4 py-3 text-left text-xs font-semibold text-zinc-600 hover:text-zinc-900 dark:text-zinc-300 dark:hover:text-white"
        >
          <span>Conexión manual por ID / URN + Access Token (opcional)</span>
          {showManual ? <ChevronUp className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />}
        </button>

        {showManual && (
          <div className="space-y-3 border-t border-zinc-100 p-4 dark:border-zinc-800">
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label className="mb-1 block text-[11px] font-semibold text-zinc-600 dark:text-zinc-400">
                  Red social
                </label>
                <select
                  value={manualPlatform}
                  onChange={(e) =>
                    setManualPlatform(e.target.value as 'instagram' | 'facebook' | 'linkedin')
                  }
                  className="w-full rounded-xl border border-zinc-200 bg-white px-3 py-2 text-xs font-medium text-zinc-900 outline-none dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-100"
                >
                  <option value="instagram">Instagram Profesional</option>
                  <option value="facebook">Página de Facebook</option>
                  <option value="linkedin">LinkedIn (Empresa o Perfil)</option>
                </select>
              </div>
              <div>
                <label className="mb-1 block text-[11px] font-semibold text-zinc-600 dark:text-zinc-400">
                  {manualPlatform === 'instagram'
                    ? 'IG Business Account ID *'
                    : manualPlatform === 'facebook'
                    ? 'Facebook Page ID *'
                    : 'LinkedIn URN o ID de Empresa *'}
                </label>
                <input
                  type="text"
                  value={manualExternalId}
                  onChange={(e) => setManualExternalId(e.target.value)}
                  placeholder={
                    manualPlatform === 'linkedin'
                      ? 'urn:li:organization:12345678 o urn:li:person:...'
                      : 'Ej: 17841405793187218'
                  }
                  className="w-full rounded-xl border border-zinc-200 bg-white px-3 py-2 font-mono-num text-xs text-zinc-900 outline-none dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-100"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label className="mb-1 block text-[11px] font-semibold text-zinc-600 dark:text-zinc-400">
                  Nombre visible
                </label>
                <input
                  type="text"
                  value={manualAccountName}
                  onChange={(e) => setManualAccountName(e.target.value)}
                  placeholder={clientName}
                  className="w-full rounded-xl border border-zinc-200 bg-white px-3 py-2 text-xs text-zinc-900 outline-none dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-100"
                />
              </div>
              <div>
                <label className="mb-1 block text-[11px] font-semibold text-zinc-600 dark:text-zinc-400">
                  Usuario / @handle
                </label>
                <input
                  type="text"
                  value={manualHandle}
                  onChange={(e) => setManualHandle(e.target.value)}
                  placeholder={manualPlatform === 'linkedin' ? 'linkedin.com/company/...' : '@miempresa'}
                  className="w-full rounded-xl border border-zinc-200 bg-white px-3 py-2 text-xs text-zinc-900 outline-none dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-100"
                />
              </div>
            </div>

            <div>
              <label className="mb-1 block text-[11px] font-semibold text-zinc-600 dark:text-zinc-400">
                Access Token *
              </label>
              <input
                type="password"
                value={manualToken}
                onChange={(e) => setManualToken(e.target.value)}
                placeholder={manualPlatform === 'linkedin' ? 'AQ...' : 'EAA...'}
                className="w-full rounded-xl border border-zinc-200 bg-white px-3 py-2 font-mono-num text-xs text-zinc-900 outline-none dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-100"
              />
            </div>

            <div className="flex justify-end">
              <button
                type="button"
                disabled={savingManual}
                onClick={handleManualConnect}
                className="btn-tactile inline-flex items-center gap-1.5 rounded-xl bg-zinc-900 px-4 py-2 text-xs font-semibold text-white hover:bg-zinc-800 disabled:opacity-45 dark:bg-white dark:text-zinc-900"
              >
                {savingManual && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                Guardar conexión
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Upcoming Phases Strip */}
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-zinc-200/60 bg-zinc-50/40 px-4 py-3 dark:border-zinc-800/70 dark:bg-zinc-900/20">
        <span className="text-[11px] font-medium text-zinc-400">Próximas integraciones:</span>
        <div className="flex items-center gap-2">
          {(['google_business', 'tiktok'] as const).map((pl) => (
            <span
              key={pl}
              className="inline-flex items-center gap-1.5 rounded-full border border-zinc-200/70 bg-white/80 py-0.5 pr-2.5 pl-1 text-[10.5px] font-medium text-zinc-500 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-400"
            >
              <PlatformIcon platform={pl} className="h-3.5 w-3.5 opacity-75" />
              {pl === 'google_business' ? 'Google' : 'TikTok'}
            </span>
          ))}
        </div>
      </div>
    </div>
  );
}
