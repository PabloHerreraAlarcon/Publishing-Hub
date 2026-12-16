import { useEffect, useRef, useState } from 'react';
import {
  X,
  Loader2,
  Link2,
  Trash2,
  BookOpen,
  Upload,
  Image as ImageIcon,
  Users,
  UserPlus,
  Check,
  RefreshCw,
  Copy,
  CheckCircle2,
  Palette,
  Search,
  Share2,
} from 'lucide-react';
import type { AuthUser, ClientItem } from '../types';
import { api, type NewTeamUserInput } from '../lib/api';
import { BRAND_PRESET_COLORS } from '../lib/format';
import { resolveBrandTheme } from '../lib/brandTheme';
import { SocialConnectionsTab } from './SocialConnectionsTab';

interface ClientModalProps {
  initialClient?: ClientItem | null;
  brandManualOnly?: boolean;
  onClose: () => void;
  onSaved: (client: ClientItem, isNew: boolean) => void;
  onDeleted?: (clientId: string) => void;
  onConnectionsChanged?: () => void;
  onToast: (type: 'success' | 'info' | 'error', text: string) => void;
}

interface DraftNewUser extends NewTeamUserInput {
  draftId: string;
}

type ModalTab = 'identity' | 'team' | 'brand' | 'social';

function generateTempPassword(): string {
  const words = ['Grilla', 'Marca', 'Studio', 'Portal', 'Agenda'];
  const word = words[Math.floor(Math.random() * words.length)];
  const num = Math.floor(1000 + Math.random() * 9000);
  return `${word}${num}!`;
}

export function ClientModal({
  initialClient,
  brandManualOnly = false,
  onClose,
  onSaved,
  onDeleted,
  onConnectionsChanged,
  onToast,
}: ClientModalProps) {
  const isEditing = Boolean(initialClient);
  const [activeTab, setActiveTab] = useState<ModalTab>(brandManualOnly ? 'brand' : 'identity');

  const [name, setName] = useState(initialClient?.name ?? '');
  const [handle, setHandle] = useState(initialClient?.handle ?? '');
  const [industry, setIndustry] = useState(initialClient?.industry ?? '');
  const [location, setLocation] = useState(initialClient?.location ?? '');
  const [brandColor, setBrandColor] = useState(initialClient?.brand_color ?? '#1D4ED8');
  const [useBrandTheme, setUseBrandTheme] = useState(initialClient?.use_brand_theme !== false);
  const [logoUrl, setLogoUrl] = useState(initialClient?.logo_url ?? '');
  const [iconUrl, setIconUrl] = useState(initialClient?.icon_url ?? '');
  const [uploadingLogo, setUploadingLogo] = useState(false);
  const [uploadingIcon, setUploadingIcon] = useState(false);
  const logoInputRef = useRef<HTMLInputElement>(null);
  const iconInputRef = useRef<HTMLInputElement>(null);
  const [shareToken, setShareToken] = useState(initialClient?.share_token ?? '');
  const [agencyNote, setAgencyNote] = useState(initialClient?.agency_note ?? '');
  const [brandVoice, setBrandVoice] = useState(initialClient?.brand_voice ?? '');
  const [targetAudience, setTargetAudience] = useState(initialClient?.target_audience ?? '');
  const [services, setServices] = useState(initialClient?.services ?? '');
  const [defaultCta, setDefaultCta] = useState(initialClient?.default_cta ?? '');
  const [brandRules, setBrandRules] = useState(initialClient?.brand_rules ?? '');
  const [whatsappPhone, setWhatsappPhone] = useState(initialClient?.whatsapp_phone ?? '');
  const [ogTitle, setOgTitle] = useState(initialClient?.og_title ?? '');
  const [ogDescription, setOgDescription] = useState(initialClient?.og_description ?? '');

  // Team & Access management
  const [existingUsers, setExistingUsers] = useState<AuthUser[]>([]);
  const [userSearch, setUserSearch] = useState('');
  const [loadingUsers, setLoadingUsers] = useState(true);
  const [assignedUserIds, setAssignedUserIds] = useState<string[]>([]);
  const [newUsers, setNewUsers] = useState<DraftNewUser[]>([]);

  // Post-save onboarding summary if new accounts were created
  const [createdSummary, setCreatedSummary] = useState<{
    companyName: string;
    shareToken: string;
    accounts: Array<{ name: string; email: string; password: string }>;
  } | null>(null);

  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (brandManualOnly) {
      setLoadingUsers(false);
      return;
    }
    api
      .getUsers()
      .then((list) => {
        const clientUsers = list.filter((u) => u.global_role === 'client');
        setExistingUsers(clientUsers);
        if (initialClient) {
          setAssignedUserIds(
            clientUsers
              .filter((u) => u.client_ids.includes(initialClient.id))
              .map((u) => u.id)
          );
        }
      })
      .catch(() => {})
      .finally(() => setLoadingUsers(false));
  }, [initialClient]);

  const toggleExistingUser = (uid: string) => {
    setAssignedUserIds((prev) =>
      prev.includes(uid) ? prev.filter((id) => id !== uid) : [...prev, uid]
    );
  };

  const addNewUserRow = () => {
    setNewUsers((prev) => [
      ...prev,
      {
        draftId: `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        name: '',
        title: '',
        email: '',
        password: generateTempPassword(),
      },
    ]);
  };

  const updateNewUserRow = (draftId: string, field: keyof NewTeamUserInput, value: string) => {
    setNewUsers((prev) =>
      prev.map((row) => (row.draftId === draftId ? { ...row, [field]: value } : row))
    );
  };

  const removeNewUserRow = (draftId: string) => {
    setNewUsers((prev) => prev.filter((row) => row.draftId !== draftId));
  };

  const handleLogoFile = async (file: File) => {
    if (!file.type.startsWith('image/')) {
      onToast('error', 'El logo debe ser una imagen (PNG, SVG, JPG o WebP).');
      return;
    }
    setUploadingLogo(true);
    try {
      const { url } = await api.uploadFile(file);
      setLogoUrl(url);
      onToast('success', 'Logo horizontal cargado.');
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'No se pudo subir el logo.');
    } finally {
      setUploadingLogo(false);
      if (logoInputRef.current) logoInputRef.current.value = '';
    }
  };

  const handleIconFile = async (file: File) => {
    if (!file.type.startsWith('image/')) {
      onToast('error', 'El ícono debe ser una imagen (PNG, SVG, JPG o WebP).');
      return;
    }
    setUploadingIcon(true);
    try {
      const { url } = await api.uploadFile(file);
      setIconUrl(url);
      onToast('success', 'Ícono / isotipo de la empresa cargado.');
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'No se pudo subir el ícono.');
    } finally {
      setUploadingIcon(false);
      if (iconInputRef.current) iconInputRef.current.value = '';
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) {
      setActiveTab('identity');
      onToast('error', 'Ingresa el nombre de la empresa.');
      return;
    }

    const cleanedNewUsers = newUsers
      .filter((u) => u.name.trim() || u.email.trim())
      .map((u) => ({
        name: u.name.trim(),
        title: (u.title ?? '').trim(),
        email: u.email.trim(),
        password: u.password.trim(),
      }));

    if (!isEditing && assignedUserIds.length === 0 && cleanedNewUsers.length === 0) {
      setActiveTab('team');
      onToast(
        'error',
        'Asigna al menos un usuario existente o crea un integrante nuevo en la pestaña Equipo.'
      );
      return;
    }

    for (const nu of cleanedNewUsers) {
      if (!nu.name || !nu.email || !nu.email.includes('@')) {
        setActiveTab('team');
        onToast('error', 'Completa nombre y correo válido para cada nuevo integrante.');
        return;
      }
      if (nu.password.length < 6) {
        setActiveTab('team');
        onToast('error', `La contraseña de ${nu.name} debe tener al menos 6 caracteres.`);
        return;
      }
    }

    setSaving(true);
    try {
      const firstExisting = existingUsers.find((u) => assignedUserIds.includes(u.id));
      const derivedContact =
        cleanedNewUsers[0]?.name || firstExisting?.name || initialClient?.contact_name || '';

      const payload = {
        name: name.trim(),
        handle: handle.trim(),
        industry: industry.trim(),
        location: location.trim(),
        contact_name: derivedContact,
        brand_color: brandColor,
        use_brand_theme: useBrandTheme,
        logo_url: logoUrl.trim(),
        icon_url: iconUrl.trim(),
        share_token: shareToken.trim() || undefined,
        agency_note: agencyNote.trim(),
        brand_voice: brandVoice.trim(),
        target_audience: targetAudience.trim(),
        services: services.trim(),
        default_cta: defaultCta.trim(),
        brand_rules: brandRules.trim(),
        whatsapp_phone: whatsappPhone.trim(),
        og_title: ogTitle.trim(),
        og_description: ogDescription.trim(),
        assigned_user_ids: assignedUserIds,
        new_users: cleanedNewUsers,
      };

      const saved =
        isEditing && initialClient
          ? await api.updateClient(initialClient.id, payload)
          : await api.createClient(payload);

      onSaved(saved, !isEditing);

      if (cleanedNewUsers.length > 0) {
        setCreatedSummary({
          companyName: saved.name,
          shareToken: saved.share_token,
          accounts: cleanedNewUsers.map((u) => ({
            name: u.name,
            email: u.email,
            password: u.password,
          })),
        });
      } else {
        onClose();
      }
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'No se pudo guardar la empresa.');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async () => {
    if (!initialClient || !onDeleted) return;
    if (
      !window.confirm(
        `¿Seguro que deseas eliminar a "${initialClient.name}" y todas sus publicaciones?`
      )
    ) {
      return;
    }
    try {
      await api.deleteClient(initialClient.id);
      onDeleted(initialClient.id);
      onClose();
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'No se pudo eliminar.');
    }
  };

  const copyAccountInvite = async (acc: { name: string; email: string; password: string }) => {
    if (!createdSummary) return;
    const msg = [
      `Hola ${acc.name}, ya tienes listo tu acceso privado al calendario editorial de ${createdSummary.companyName}:`,
      ``,
      `Enlace: ${window.location.origin}/login`,
      `Correo: ${acc.email}`,
      `Contraseña: ${acc.password}`,
      ``,
      `Desde ahí podrás revisar la programación, aprobar publicaciones y dejarnos observaciones.`,
    ].join('\n');
    await navigator.clipboard.writeText(msg);
    onToast('success', `Acceso de ${acc.name} copiado para WhatsApp.`);
  };

  const totalTeamCount = assignedUserIds.length + newUsers.length;
  const filteredExistingUsers = existingUsers.filter((u) => {
    const q = userSearch.trim().toLowerCase();
    if (!q) return true;
    return (
      u.name.toLowerCase().includes(q) ||
      u.email.toLowerCase().includes(q) ||
      u.title.toLowerCase().includes(q)
    );
  });

  const previewSlug =
    shareToken
      .toLowerCase()
      .replace(/[^a-z0-9-]+/g, '-')
      .replace(/^-|-$/g, '') ||
    (name
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '') ||
      'mi-empresa');

  // Post-save credentials screen when new team accounts were created
  if (createdSummary) {
    return (
      <div
        className="fixed inset-0 z-50 flex items-center justify-center bg-zinc-950/60 p-4 backdrop-blur-sm"
        onClick={onClose}
      >
        <div
          onClick={(e) => e.stopPropagation()}
          className="animate-fade-in w-full max-w-lg overflow-hidden rounded-3xl border border-zinc-200/80 bg-white p-6 shadow-2xl dark:border-zinc-800 dark:bg-[#111318]"
        >
          <div className="flex items-start gap-3">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-emerald-50 text-emerald-600 dark:bg-emerald-500/15 dark:text-emerald-300">
              <CheckCircle2 className="h-5 w-5" />
            </div>
            <div>
              <h2 className="font-display text-lg font-bold text-zinc-900 dark:text-zinc-100">
                {createdSummary.companyName} lista con sus accesos
              </h2>
              <p className="mt-0.5 text-xs text-zinc-500 dark:text-zinc-400">
                Copia y envía estas credenciales por WhatsApp a los nuevos integrantes del equipo.
              </p>
            </div>
          </div>

          <div className="mt-5 space-y-2.5">
            {createdSummary.accounts.map((acc) => (
              <div
                key={acc.email}
                className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-zinc-200/80 bg-zinc-50/80 p-3.5 dark:border-zinc-800 dark:bg-zinc-900/60"
              >
                <div className="min-w-0">
                  <p className="text-xs font-bold text-zinc-900 dark:text-zinc-100">{acc.name}</p>
                  <p className="mt-0.5 font-mono-num text-[11px] text-zinc-500 dark:text-zinc-400">
                    {acc.email} · Clave:{' '}
                    <strong className="text-zinc-800 dark:text-zinc-200">{acc.password}</strong>
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => copyAccountInvite(acc)}
                  className="btn-tactile inline-flex items-center gap-1.5 rounded-xl bg-zinc-900 px-3 py-1.5 text-[11px] font-semibold text-white hover:bg-zinc-800 dark:bg-white dark:text-zinc-900"
                >
                  <Copy className="h-3 w-3" />
                  Copiar invitación
                </button>
              </div>
            ))}
          </div>

          <div className="mt-6 flex justify-end">
            <button
              type="button"
              onClick={onClose}
              className="btn-tactile rounded-xl bg-zinc-900 px-5 py-2.5 text-xs font-semibold text-white hover:bg-zinc-800 dark:bg-white dark:text-zinc-900"
            >
              Listo, ir al calendario
            </button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-zinc-950/60 p-3 sm:p-5 backdrop-blur-sm"
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="animate-fade-in flex max-h-[90vh] w-full max-w-2xl flex-col overflow-hidden rounded-3xl border border-zinc-200/80 bg-white shadow-2xl dark:border-zinc-800 dark:bg-[#111318]"
      >
        {/* Header + Segmented Navigation Tabs */}
        <div className="border-b border-zinc-200/75 px-6 pt-5 pb-4 dark:border-zinc-800">
          <div className="flex items-start justify-between gap-3">
            <div>
              <h2 className="font-display text-lg font-bold text-zinc-900 dark:text-zinc-100">
                {brandManualOnly
                  ? `Manual de Marca · ${initialClient?.name ?? ''}`
                  : isEditing
                    ? initialClient?.name
                    : 'Nueva empresa contratada'}
              </h2>
              <p className="mt-0.5 text-xs text-zinc-500 dark:text-zinc-400">
                {brandManualOnly
                  ? 'Edita el tono, público objetivo, servicios y reglas de marca para el motor de redacción.'
                  : 'Configura identidad visual, accesos del equipo y manual de marca.'}
              </p>
            </div>
            <button
              type="button"
              onClick={onClose}
              className="rounded-xl p-2 text-zinc-400 transition hover:bg-zinc-100 hover:text-zinc-900 dark:hover:bg-zinc-800 dark:hover:text-zinc-100"
            >
              <X className="h-5 w-5" />
            </button>
          </div>

          {/* 4-Tab Segmented Bar (hidden in brandManualOnly mode for Gestor de Marca) */}
          {!brandManualOnly && (
          <div className="mt-4 grid grid-cols-2 gap-1 rounded-2xl border border-zinc-200/80 bg-zinc-100/70 p-1 dark:border-zinc-800 dark:bg-zinc-900 sm:grid-cols-4">
            <button
              type="button"
              onClick={() => setActiveTab('identity')}
              className={`flex items-center justify-center gap-1.5 rounded-xl px-2.5 py-2 text-xs font-semibold transition-all ${
                activeTab === 'identity'
                  ? 'bg-white text-zinc-900 shadow-xs dark:bg-zinc-800 dark:text-white'
                  : 'text-zinc-500 hover:text-zinc-800 dark:text-zinc-400 dark:hover:text-zinc-200'
              }`}
            >
              <Palette className="h-3.5 w-3.5 shrink-0" />
              Identidad
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('team')}
              className={`flex items-center justify-center gap-1.5 rounded-xl px-2.5 py-2 text-xs font-semibold transition-all ${
                activeTab === 'team'
                  ? 'bg-white text-zinc-900 shadow-xs dark:bg-zinc-800 dark:text-white'
                  : 'text-zinc-500 hover:text-zinc-800 dark:text-zinc-400 dark:hover:text-zinc-200'
              }`}
            >
              <Users className="h-3.5 w-3.5 shrink-0" />
              Equipo
              <span
                className={`font-mono-num rounded-full px-1.5 py-0.2 text-[10px] ${
                  totalTeamCount > 0
                    ? 'bg-zinc-900 text-white dark:bg-white dark:text-zinc-900'
                    : 'bg-amber-100 text-amber-800 dark:bg-amber-500/20 dark:text-amber-300'
                }`}
              >
                {totalTeamCount}
              </span>
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('brand')}
              className={`flex items-center justify-center gap-1.5 rounded-xl px-2.5 py-2 text-xs font-semibold transition-all ${
                activeTab === 'brand'
                  ? 'bg-white text-zinc-900 shadow-xs dark:bg-zinc-800 dark:text-white'
                  : 'text-zinc-500 hover:text-zinc-800 dark:text-zinc-400 dark:hover:text-zinc-200'
              }`}
            >
              <BookOpen className="h-3.5 w-3.5 shrink-0" />
              Manual
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('social')}
              className={`flex items-center justify-center gap-1.5 rounded-xl px-2.5 py-2 text-xs font-semibold transition-all ${
                activeTab === 'social'
                  ? 'bg-white text-zinc-900 shadow-xs dark:bg-zinc-800 dark:text-white'
                  : 'text-zinc-500 hover:text-zinc-800 dark:text-zinc-400 dark:hover:text-zinc-200'
              }`}
            >
              <Share2 className="h-3.5 w-3.5 shrink-0" />
              RRSS
              {(initialClient?.connected_platforms?.length ?? 0) > 0 && (
                <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" />
              )}
            </button>
          </div>
          )}
        </div>

        <form onSubmit={handleSubmit} className="flex flex-1 flex-col overflow-hidden">
          <div className="flex-1 overflow-y-auto p-6">
            {/* ===================================================== */}
            {/* TAB 1: IDENTIDAD VISUAL Y DATOS BÁSICOS               */}
            {/* ===================================================== */}
            {activeTab === 'identity' && (
              <div className="animate-fade-in space-y-5">
                {/* Brand Visual Assets */}
                <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-12">
                  {/* Wide Logo */}
                  <div className="flex flex-col justify-between rounded-2xl border border-zinc-200/80 bg-zinc-50/70 p-4 dark:border-zinc-800 dark:bg-zinc-900/50 sm:col-span-7">
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <p className="text-xs font-semibold text-zinc-900 dark:text-zinc-100">
                          Logo horizontal
                        </p>
                        <p className="mt-0.5 text-[11px] text-zinc-500 dark:text-zinc-400">
                          Cabecera principal y visor del cliente
                        </p>
                      </div>
                      <div className="flex shrink-0 items-center gap-1">
                        <input
                          ref={logoInputRef}
                          type="file"
                          accept="image/*"
                          className="hidden"
                          onChange={(e) => {
                            const file = e.target.files?.[0];
                            if (file) handleLogoFile(file);
                          }}
                        />
                        <button
                          type="button"
                          disabled={uploadingLogo}
                          onClick={() => logoInputRef.current?.click()}
                          className="btn-tactile inline-flex items-center gap-1 rounded-lg border border-zinc-200 bg-white px-2.5 py-1 text-[11px] font-semibold text-zinc-800 shadow-2xs hover:border-zinc-300 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-100"
                        >
                          <Upload className="h-3 w-3" />
                          {logoUrl ? 'Cambiar' : 'Subir'}
                        </button>
                        {logoUrl && (
                          <button
                            type="button"
                            onClick={() => setLogoUrl('')}
                            className="rounded-lg p-1.5 text-zinc-400 hover:bg-rose-50 hover:text-rose-600 dark:hover:bg-rose-500/15"
                            title="Quitar logo"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        )}
                      </div>
                    </div>

                    <div
                      onClick={() => logoInputRef.current?.click()}
                      className="mt-3 flex h-16 w-full cursor-pointer items-center justify-center overflow-hidden rounded-xl border border-zinc-200/90 bg-white px-4 py-2 transition hover:border-zinc-300 dark:border-zinc-700"
                    >
                      {uploadingLogo ? (
                        <Loader2 className="h-5 w-5 animate-spin text-zinc-400" />
                      ) : logoUrl ? (
                        <img
                          src={logoUrl}
                          alt="Logo horizontal"
                          className="max-h-10 w-auto max-w-full object-contain"
                        />
                      ) : (
                        <span className="inline-flex items-center gap-1.5 text-[11px] text-zinc-400">
                          <ImageIcon className="h-4 w-4" />
                          Clic para subir PNG o SVG
                        </span>
                      )}
                    </div>
                  </div>

                  {/* Square Icon */}
                  <div className="flex flex-col justify-between rounded-2xl border border-zinc-200/80 bg-zinc-50/70 p-4 dark:border-zinc-800 dark:bg-zinc-900/50 sm:col-span-5">
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <p className="text-xs font-semibold text-zinc-900 dark:text-zinc-100">
                          Isotipo (1:1)
                        </p>
                        <p className="mt-0.5 text-[11px] text-zinc-500 dark:text-zinc-400">
                          Menú lateral y avatar
                        </p>
                      </div>
                      <div className="flex shrink-0 items-center gap-1">
                        <input
                          ref={iconInputRef}
                          type="file"
                          accept="image/*"
                          className="hidden"
                          onChange={(e) => {
                            const file = e.target.files?.[0];
                            if (file) handleIconFile(file);
                          }}
                        />
                        <button
                          type="button"
                          disabled={uploadingIcon}
                          onClick={() => iconInputRef.current?.click()}
                          className="btn-tactile inline-flex items-center gap-1 rounded-lg border border-zinc-200 bg-white px-2.5 py-1 text-[11px] font-semibold text-zinc-800 shadow-2xs hover:border-zinc-300 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-100"
                        >
                          <Upload className="h-3 w-3" />
                          {iconUrl ? 'Cambiar' : 'Subir'}
                        </button>
                        {iconUrl && (
                          <button
                            type="button"
                            onClick={() => setIconUrl('')}
                            className="rounded-lg p-1.5 text-zinc-400 hover:bg-rose-50 hover:text-rose-600 dark:hover:bg-rose-500/15"
                            title="Quitar isotipo"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        )}
                      </div>
                    </div>

                    <div className="mt-3 flex items-center justify-center">
                      <div
                        onClick={() => iconInputRef.current?.click()}
                        className="flex h-16 w-16 cursor-pointer items-center justify-center overflow-hidden rounded-2xl border border-zinc-200/90 bg-white p-2 transition hover:border-zinc-300 dark:border-zinc-700"
                      >
                        {uploadingIcon ? (
                          <Loader2 className="h-5 w-5 animate-spin text-zinc-400" />
                        ) : iconUrl ? (
                          <img
                            src={iconUrl}
                            alt="Isotipo"
                            className="h-full w-full object-contain"
                          />
                        ) : (
                          <span
                            className="flex h-full w-full items-center justify-center rounded-xl text-sm font-bold text-white"
                            style={{ backgroundColor: brandColor }}
                          >
                            {(name.trim().slice(0, 2) || 'EM').toUpperCase()}
                          </span>
                        )}
                      </div>
                    </div>
                  </div>
                </div>

                {/* Core Fields */}
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  <div>
                    <label className="mb-1.5 block text-xs font-semibold text-zinc-700 dark:text-zinc-300">
                      Nombre de la empresa *
                    </label>
                    <input
                      type="text"
                      required
                      value={name}
                      onChange={(e) => setName(e.target.value)}
                      placeholder="Ej: Servimec Servicio Automotriz"
                      className="w-full rounded-xl border border-zinc-200 bg-white px-3.5 py-2.5 text-sm text-zinc-900 outline-none transition focus:border-zinc-900 focus:ring-2 focus:ring-zinc-900/10 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-100 dark:focus:border-white"
                    />
                  </div>
                  <div>
                    <label className="mb-1.5 block text-xs font-semibold text-zinc-700 dark:text-zinc-300">
                      Cuenta principal (@usuario)
                    </label>
                    <input
                      type="text"
                      value={handle}
                      onChange={(e) => setHandle(e.target.value)}
                      placeholder="@servimec.cl"
                      className="w-full rounded-xl border border-zinc-200 bg-white px-3.5 py-2.5 text-sm text-zinc-900 outline-none transition focus:border-zinc-900 focus:ring-2 focus:ring-zinc-900/10 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-100 dark:focus:border-white"
                    />
                  </div>
                  <div>
                    <label className="mb-1.5 block text-xs font-semibold text-zinc-700 dark:text-zinc-300">
                      Rubro / Industria
                    </label>
                    <input
                      type="text"
                      value={industry}
                      onChange={(e) => setIndustry(e.target.value)}
                      placeholder="Servicio Automotriz & Mantenciones"
                      className="w-full rounded-xl border border-zinc-200 bg-white px-3.5 py-2.5 text-sm text-zinc-900 outline-none transition focus:border-zinc-900 focus:ring-2 focus:ring-zinc-900/10 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-100 dark:focus:border-white"
                    />
                  </div>
                  <div>
                    <label className="mb-1.5 block text-xs font-semibold text-zinc-700 dark:text-zinc-300">
                      Ubicación
                    </label>
                    <input
                      type="text"
                      value={location}
                      onChange={(e) => setLocation(e.target.value)}
                      placeholder="Padre Hurtado, RM"
                      className="w-full rounded-xl border border-zinc-200 bg-white px-3.5 py-2.5 text-sm text-zinc-900 outline-none transition focus:border-zinc-900 focus:ring-2 focus:ring-zinc-900/10 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-100 dark:focus:border-white"
                    />
                  </div>
                </div>

                {/* Color & URL side-by-side */}
                <div className="grid grid-cols-1 gap-4 rounded-2xl border border-zinc-200/80 bg-zinc-50/70 p-4 dark:border-zinc-800 dark:bg-zinc-900/50 sm:grid-cols-2">
                  <div>
                    <label className="mb-2 block text-xs font-semibold text-zinc-700 dark:text-zinc-300">
                      Color de acento
                    </label>
                    <div className="flex flex-wrap items-center gap-2">
                      {BRAND_PRESET_COLORS.map((hex) => (
                        <button
                          key={hex}
                          type="button"
                          onClick={() => setBrandColor(hex)}
                          className={`h-6 w-6 rounded-full transition ${
                            brandColor.toLowerCase() === hex.toLowerCase()
                              ? 'scale-110 ring-2 ring-zinc-900 ring-offset-2 dark:ring-white dark:ring-offset-zinc-900'
                              : 'hover:scale-110'
                          }`}
                          style={{ backgroundColor: hex }}
                          aria-label={`Color ${hex}`}
                        />
                      ))}
                      <input
                        type="color"
                        value={brandColor}
                        onChange={(e) => setBrandColor(e.target.value)}
                        title="Elegir color personalizado"
                        className="h-6 w-8 cursor-pointer rounded-md border border-zinc-200 bg-white p-0.5 dark:border-zinc-700"
                      />
                    </div>

                    {/* Admin-only Brand Theme Toggle + Light/Dark Preview */}
                    <div className="mt-3.5 border-t border-zinc-200/70 pt-3 dark:border-zinc-800">
                      <label className="flex cursor-pointer items-start gap-2.5">
                        <input
                          type="checkbox"
                          checked={useBrandTheme}
                          onChange={(e) => setUseBrandTheme(e.target.checked)}
                          className="mt-0.5 h-4 w-4 rounded border-zinc-300 accent-zinc-900 dark:accent-white"
                        />
                        <span className="leading-snug">
                          <span className="block text-[11.5px] font-semibold text-zinc-800 dark:text-zinc-200">
                            Aplicar color en botones y navegación
                          </span>
                          <span className="block text-[10.5px] text-zinc-500 dark:text-zinc-400">
                            Contraste WCAG automático en modo claro y oscuro.
                          </span>
                        </span>
                      </label>

                      {(() => {
                        const preview = resolveBrandTheme(brandColor, useBrandTheme);
                        return (
                          <div className="mt-2.5 grid grid-cols-2 gap-2">
                            <div className="rounded-xl border border-zinc-200/80 bg-[#F7F6F3] p-2">
                              <span className="block text-[9.5px] font-semibold uppercase tracking-wider text-zinc-400">
                                Claro
                              </span>
                              <div className="mt-1.5 flex items-center gap-1.5">
                                <span
                                  className="inline-flex items-center rounded-lg px-2 py-1 text-[10px] font-semibold shadow-2xs"
                                  style={{ backgroundColor: preview.lightBg, color: preview.lightFg }}
                                >
                                  Botón
                                </span>
                                <span
                                  className="inline-flex h-5 w-5 items-center justify-center rounded-md text-[9px] font-bold"
                                  style={{ backgroundColor: preview.lightBg, color: preview.lightFg }}
                                >
                                  {(name.trim().slice(0, 2) || 'PH').toUpperCase()}
                                </span>
                              </div>
                            </div>
                            <div className="rounded-xl border border-zinc-800 bg-[#0B0C0F] p-2">
                              <span className="block text-[9.5px] font-semibold uppercase tracking-wider text-zinc-500">
                                Oscuro
                              </span>
                              <div className="mt-1.5 flex items-center gap-1.5">
                                <span
                                  className="inline-flex items-center rounded-lg px-2 py-1 text-[10px] font-semibold shadow-2xs"
                                  style={{ backgroundColor: preview.darkBg, color: preview.darkFg }}
                                >
                                  Botón
                                </span>
                                <span
                                  className="inline-flex h-5 w-5 items-center justify-center rounded-md text-[9px] font-bold"
                                  style={{ backgroundColor: preview.darkBg, color: preview.darkFg }}
                                >
                                  {(name.trim().slice(0, 2) || 'PH').toUpperCase()}
                                </span>
                              </div>
                            </div>
                          </div>
                        );
                      })()}
                    </div>
                  </div>

                  <div>
                    <label className="mb-1.5 flex items-center gap-1.5 text-xs font-semibold text-zinc-700 dark:text-zinc-300">
                      <Link2 className="h-3.5 w-3.5 text-zinc-400" />
                      Ruta del portal
                    </label>
                    <div className="flex items-center overflow-hidden rounded-xl border border-zinc-200 bg-white dark:border-zinc-700 dark:bg-zinc-950">
                      <span className="border-r border-zinc-200 bg-zinc-50 px-2.5 py-2 font-mono-num text-[11px] text-zinc-400 dark:border-zinc-800 dark:bg-zinc-900">
                        /c/
                      </span>
                      <input
                        type="text"
                        value={shareToken}
                        onChange={(e) => setShareToken(e.target.value)}
                        placeholder={previewSlug}
                        className="w-full bg-transparent px-2.5 py-2 font-mono-num text-xs text-zinc-900 outline-none dark:text-zinc-100"
                      />
                    </div>

                    <div className="mt-3">
                      <label className="mb-1 block text-xs font-semibold text-zinc-700 dark:text-zinc-300">
                        WhatsApp del contacto (opcional)
                      </label>
                      <input
                        type="text"
                        value={whatsappPhone}
                        onChange={(e) => setWhatsappPhone(e.target.value)}
                        placeholder="Ej: +56 9 1234 5678"
                        className="w-full rounded-xl border border-zinc-200 bg-white px-3 py-2 font-mono-num text-xs text-zinc-900 outline-none focus:border-zinc-400 dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-100"
                      />
                    </div>

                    <div className="mt-3">
                      <label className="mb-1 block text-xs font-semibold text-zinc-700 dark:text-zinc-300">
                        Título de vista previa en WhatsApp (opcional)
                      </label>
                      <input
                        type="text"
                        value={ogTitle}
                        onChange={(e) => setOgTitle(e.target.value)}
                        placeholder={`Calendario Editorial · ${name || 'Empresa'} — PH Studio`}
                        className="w-full rounded-xl border border-zinc-200 bg-white px-3 py-2 text-xs text-zinc-900 outline-none focus:border-zinc-400 dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-100"
                      />
                    </div>

                    <div className="mt-2.5">
                      <label className="mb-1 block text-xs font-semibold text-zinc-700 dark:text-zinc-300">
                        Descripción de vista previa (opcional)
                      </label>
                      <input
                        type="text"
                        value={ogDescription}
                        onChange={(e) => setOgDescription(e.target.value)}
                        placeholder="Revisa tu programación, aprueba en 1 clic y ve estadísticas en vivo."
                        className="w-full rounded-xl border border-zinc-200 bg-white px-3 py-2 text-xs text-zinc-900 outline-none focus:border-zinc-400 dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-100"
                      />
                    </div>
                  </div>
                </div>
              </div>
            )}

            {/* ===================================================== */}
            {/* TAB 2: EQUIPO Y ACCESOS AL PORTAL                     */}
            {/* ===================================================== */}
            {activeTab === 'team' && (
              <div className="animate-fade-in space-y-5">
                {/* Existing Users */}
                <div className="space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <h3 className="text-xs font-bold text-zinc-900 dark:text-zinc-100">
                        Usuarios existentes con acceso
                      </h3>
                      <p className="text-[11px] text-zinc-500 dark:text-zinc-400">
                        Marca cuentas ya creadas (ideal si un encargado o Holding maneja varias empresas).
                      </p>
                    </div>
                    {existingUsers.length > 4 && (
                      <div className="relative">
                        <Search className="pointer-events-none absolute top-1/2 left-2.5 h-3.5 w-3.5 -translate-y-1/2 text-zinc-400" />
                        <input
                          type="text"
                          value={userSearch}
                          onChange={(e) => setUserSearch(e.target.value)}
                          placeholder="Filtrar usuario..."
                          className="w-40 rounded-xl border border-zinc-200 bg-white py-1.5 pr-2.5 pl-8 text-xs outline-none dark:border-zinc-700 dark:bg-zinc-900"
                        />
                      </div>
                    )}
                  </div>

                  {loadingUsers ? (
                    <p className="text-xs text-zinc-400">Cargando usuarios...</p>
                  ) : filteredExistingUsers.length === 0 ? (
                    <div className="rounded-2xl border border-dashed border-zinc-200 p-5 text-center text-xs text-zinc-400 dark:border-zinc-800">
                      No hay usuarios clientes creados todavía. Crea el primer integrante abajo.
                    </div>
                  ) : (
                    <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                      {filteredExistingUsers.map((u) => {
                        const checked = assignedUserIds.includes(u.id);
                        return (
                          <button
                            key={u.id}
                            type="button"
                            onClick={() => toggleExistingUser(u.id)}
                            className={`btn-tactile flex items-center gap-3 rounded-2xl border p-3 text-left ${
                              checked
                                ? 'border-zinc-900 bg-zinc-50/90 shadow-2xs dark:border-white dark:bg-zinc-900'
                                : 'border-zinc-200/80 bg-white hover:border-zinc-300 dark:border-zinc-800 dark:bg-zinc-900/40'
                            }`}
                          >
                            <span
                              className={`flex h-4 w-4 shrink-0 items-center justify-center rounded-md border transition ${
                                checked
                                  ? 'border-zinc-900 bg-zinc-900 text-white dark:border-white dark:bg-white dark:text-zinc-900'
                                  : 'border-zinc-300 dark:border-zinc-600'
                              }`}
                            >
                              {checked && <Check className="h-3 w-3 stroke-[2.75]" />}
                            </span>
                            <div className="min-w-0 flex-1">
                              <p className="truncate text-xs font-semibold text-zinc-900 dark:text-zinc-100">
                                {u.name}
                              </p>
                              <p className="truncate font-mono-num text-[11px] text-zinc-500 dark:text-zinc-400">
                                {u.email}
                              </p>
                            </div>
                            <span className="shrink-0 rounded-full bg-zinc-100 px-2 py-0.5 font-mono-num text-[10px] font-medium text-zinc-500 dark:bg-zinc-800 dark:text-zinc-400">
                              {u.client_ids.length} emp.
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  )}
                </div>

                {/* New Team Members */}
                <div className="space-y-3 border-t border-zinc-200/75 pt-5 dark:border-zinc-800">
                  <div className="flex items-center justify-between gap-2">
                    <div>
                      <h3 className="text-xs font-bold text-zinc-900 dark:text-zinc-100">
                        Crear nuevos integrantes del equipo
                      </h3>
                      <p className="text-[11px] text-zinc-500 dark:text-zinc-400">
                        Se crearán sus cuentas al guardar y podrás copiar sus accesos para WhatsApp.
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={addNewUserRow}
                      className="btn-tactile inline-flex shrink-0 items-center gap-1.5 rounded-xl bg-zinc-900 px-3 py-2 text-xs font-semibold text-white hover:bg-zinc-800 dark:bg-white dark:text-zinc-900"
                    >
                      <UserPlus className="h-3.5 w-3.5" />
                      Agregar integrante
                    </button>
                  </div>

                  {newUsers.length === 0 ? (
                    <button
                      type="button"
                      onClick={addNewUserRow}
                      className="flex w-full items-center justify-center gap-2 rounded-2xl border border-dashed border-zinc-300 bg-zinc-50/50 py-5 text-xs font-medium text-zinc-500 transition hover:border-zinc-400 hover:bg-zinc-50 hover:text-zinc-800 dark:border-zinc-700 dark:bg-zinc-900/30 dark:hover:text-zinc-200"
                    >
                      <UserPlus className="h-4 w-4" />
                      Haz clic aquí si necesitas crear un usuario nuevo para esta empresa
                    </button>
                  ) : (
                    <div className="space-y-3">
                      {newUsers.map((row, idx) => (
                        <div
                          key={row.draftId}
                          className="space-y-3 rounded-2xl border border-zinc-200/90 bg-zinc-50/70 p-4 dark:border-zinc-800 dark:bg-zinc-900/60"
                        >
                          <div className="flex items-center justify-between">
                            <span className="text-xs font-bold text-zinc-800 dark:text-zinc-200">
                              Nuevo integrante #{idx + 1}
                            </span>
                            <button
                              type="button"
                              onClick={() => removeNewUserRow(row.draftId)}
                              className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-[11px] font-medium text-rose-600 hover:bg-rose-50 dark:text-rose-400 dark:hover:bg-rose-500/15"
                            >
                              <Trash2 className="h-3 w-3" />
                              Quitar
                            </button>
                          </div>
                          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                            <div>
                              <label className="mb-1 block text-[11px] font-semibold text-zinc-600 dark:text-zinc-400">
                                Nombre completo *
                              </label>
                              <input
                                type="text"
                                required
                                value={row.name}
                                onChange={(e) =>
                                  updateNewUserRow(row.draftId, 'name', e.target.value)
                                }
                                placeholder="Ej: Roberto Soto"
                                className="w-full rounded-xl border border-zinc-200 bg-white px-3 py-2 text-xs text-zinc-900 outline-none focus:border-zinc-400 dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-100"
                              />
                            </div>
                            <div>
                              <label className="mb-1 block text-[11px] font-semibold text-zinc-600 dark:text-zinc-400">
                                Cargo (visible al comentar)
                              </label>
                              <input
                                type="text"
                                value={row.title ?? ''}
                                onChange={(e) =>
                                  updateNewUserRow(row.draftId, 'title', e.target.value)
                                }
                                placeholder="Ej: Gerente / Encargado Marketing"
                                className="w-full rounded-xl border border-zinc-200 bg-white px-3 py-2 text-xs text-zinc-900 outline-none focus:border-zinc-400 dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-100"
                              />
                            </div>
                            <div>
                              <label className="mb-1 block text-[11px] font-semibold text-zinc-600 dark:text-zinc-400">
                                Correo electrónico *
                              </label>
                              <input
                                type="email"
                                required
                                value={row.email}
                                onChange={(e) =>
                                  updateNewUserRow(row.draftId, 'email', e.target.value)
                                }
                                placeholder="correo@empresa.cl"
                                className="w-full rounded-xl border border-zinc-200 bg-white px-3 py-2 text-xs text-zinc-900 outline-none focus:border-zinc-400 dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-100"
                              />
                            </div>
                            <div>
                              <label className="mb-1 block text-[11px] font-semibold text-zinc-600 dark:text-zinc-400">
                                Contraseña inicial *
                              </label>
                              <div className="flex gap-1.5">
                                <input
                                  type="text"
                                  required
                                  minLength={6}
                                  value={row.password}
                                  onChange={(e) =>
                                    updateNewUserRow(row.draftId, 'password', e.target.value)
                                  }
                                  className="flex-1 rounded-xl border border-zinc-200 bg-white px-3 py-2 font-mono-num text-xs text-zinc-900 outline-none focus:border-zinc-400 dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-100"
                                />
                                <button
                                  type="button"
                                  onClick={() =>
                                    updateNewUserRow(row.draftId, 'password', generateTempPassword())
                                  }
                                  title="Generar otra clave"
                                  className="rounded-xl border border-zinc-200 bg-white px-2.5 text-zinc-500 hover:bg-zinc-100 dark:border-zinc-700 dark:bg-zinc-900"
                                >
                                  <RefreshCw className="h-3.5 w-3.5" />
                                </button>
                              </div>
                            </div>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            )}

            {/* ===================================================== */}
            {/* TAB 3: MANUAL DE MARCA & MENSAJE DEL PORTAL           */}
            {/* ===================================================== */}
            {activeTab === 'brand' && (
              <div className="animate-fade-in space-y-4">
                <div>
                  <label className="mb-1.5 block text-xs font-semibold text-zinc-700 dark:text-zinc-300">
                    Mensaje de bienvenida en el visor del cliente
                  </label>
                  <textarea
                    rows={3}
                    value={agencyNote}
                    onChange={(e) => setAgencyNote(e.target.value)}
                    placeholder="Ej: ¡Hola equipo! Aquí tienen lista la propuesta de contenidos del mes..."
                    className="w-full resize-none rounded-xl border border-zinc-200 bg-white px-3.5 py-2.5 text-xs leading-relaxed text-zinc-900 outline-none focus:border-zinc-900 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-100 dark:focus:border-white"
                  />
                </div>

                <div className="space-y-3.5 rounded-2xl border border-zinc-200/80 bg-zinc-50/70 p-4 dark:border-zinc-800 dark:bg-zinc-900/50">
                  <div>
                    <p className="text-xs font-bold text-zinc-900 dark:text-zinc-100">
                      Contexto para el Redactor Editorial
                    </p>
                    <p className="mt-0.5 text-[11px] text-zinc-500 dark:text-zinc-400">
                      El redactor usa estos datos para escribir copys fieles al tono y reglas de esta empresa.
                    </p>
                  </div>

                  <div>
                    <label className="mb-1 block text-[11px] font-semibold text-zinc-700 dark:text-zinc-300">
                      Servicios / Propuesta de valor
                    </label>
                    <input
                      type="text"
                      value={services}
                      onChange={(e) => setServices(e.target.value)}
                      placeholder="Ej: servicios automotrices, mantenciones por kilometraje y cambio de lubricantes"
                      className="w-full rounded-xl border border-zinc-200 bg-white px-3 py-2 text-xs text-zinc-900 outline-none focus:border-zinc-400 dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-100"
                    />
                  </div>

                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    <div>
                      <label className="mb-1 block text-[11px] font-semibold text-zinc-700 dark:text-zinc-300">
                        Tono de voz
                      </label>
                      <input
                        type="text"
                        value={brandVoice}
                        onChange={(e) => setBrandVoice(e.target.value)}
                        placeholder="Cercano, serio, profesional y confiable"
                        className="w-full rounded-xl border border-zinc-200 bg-white px-3 py-2 text-xs text-zinc-900 outline-none focus:border-zinc-400 dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-100"
                      />
                    </div>
                    <div>
                      <label className="mb-1 block text-[11px] font-semibold text-zinc-700 dark:text-zinc-300">
                        Público objetivo
                      </label>
                      <input
                        type="text"
                        value={targetAudience}
                        onChange={(e) => setTargetAudience(e.target.value)}
                        placeholder="Vecinos de Padre Hurtado, Maipú y alrededores"
                        className="w-full rounded-xl border border-zinc-200 bg-white px-3 py-2 text-xs text-zinc-900 outline-none focus:border-zinc-400 dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-100"
                      />
                    </div>
                  </div>

                  <div>
                    <label className="mb-1 block text-[11px] font-semibold text-zinc-700 dark:text-zinc-300">
                      Dirección / Llamado a la acción (CTA habitual)
                    </label>
                    <input
                      type="text"
                      value={defaultCta}
                      onChange={(e) => setDefaultCta(e.target.value)}
                      placeholder="Visítanos en Av. Santa Herminia 618 o escríbenos por WhatsApp"
                      className="w-full rounded-xl border border-zinc-200 bg-white px-3 py-2 text-xs text-zinc-900 outline-none focus:border-zinc-400 dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-100"
                    />
                  </div>

                  <div>
                    <label className="mb-1 block text-[11px] font-semibold text-zinc-700 dark:text-zinc-300">
                      Reglas estrictas / Qué evitar
                    </label>
                    <input
                      type="text"
                      value={brandRules}
                      onChange={(e) => setBrandRules(e.target.value)}
                      placeholder='Ej: Usar siempre "Servicio Automotriz Servimec", nunca "Lubricentro"'
                      className="w-full rounded-xl border border-zinc-200 bg-white px-3 py-2 text-xs text-zinc-900 outline-none focus:border-zinc-400 dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-100"
                    />
                  </div>
                </div>
              </div>
            )}

            {/* ===================================================== */}
            {/* TAB 4: CONEXIONES RRSS (META INSTAGRAM + FACEBOOK)    */}
            {/* ===================================================== */}
            {activeTab === 'social' && (
              <div className="animate-fade-in">
                <SocialConnectionsTab
                  clientId={initialClient?.id}
                  clientName={name.trim() || initialClient?.name || 'esta empresa'}
                  onToast={onToast}
                  onConnectionsChanged={onConnectionsChanged}
                />
              </div>
            )}
          </div>

          {/* Sticky Clean Footer */}
          <div className="flex items-center justify-between border-t border-zinc-200/80 bg-zinc-50/70 px-6 py-4 dark:border-zinc-800 dark:bg-zinc-950/60">
            <div>
              {isEditing && onDeleted && !brandManualOnly ? (
                <button
                  type="button"
                  onClick={handleDelete}
                  className="inline-flex items-center gap-1.5 rounded-xl px-3 py-2 text-xs font-semibold text-rose-600 transition hover:bg-rose-50 dark:text-rose-400 dark:hover:bg-rose-500/15"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  Eliminar empresa
                </button>
              ) : (
                <span className="text-[11px] text-zinc-400">
                  {activeTab === 'identity'
                    ? 'Paso 1 de 3 · Identidad'
                    : activeTab === 'team'
                      ? 'Paso 2 de 3 · Equipo y accesos'
                      : 'Paso 3 de 3 · Manual de marca'}
                </span>
              )}
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={onClose}
                className="rounded-xl border border-zinc-200 bg-white px-4 py-2 text-xs font-semibold text-zinc-700 transition hover:bg-zinc-100 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-300"
              >
                Cancelar
              </button>
              {!isEditing && activeTab === 'identity' ? (
                <button
                  type="button"
                  onClick={() => {
                    if (!name.trim()) {
                      onToast('error', 'Ingresa primero el nombre de la empresa.');
                      return;
                    }
                    setActiveTab('team');
                  }}
                  className="btn-tactile rounded-xl bg-zinc-900 px-5 py-2 text-xs font-semibold text-white hover:bg-zinc-800 dark:bg-white dark:text-zinc-900"
                >
                  Siguiente: Equipo →
                </button>
              ) : (
                <button
                  type="submit"
                  disabled={saving}
                  className="btn-tactile inline-flex items-center gap-2 rounded-xl bg-zinc-900 px-5 py-2 text-xs font-semibold text-white hover:bg-zinc-800 disabled:opacity-50 dark:bg-white dark:text-zinc-900 dark:hover:bg-zinc-200"
                >
                  {saving && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                  {isEditing ? 'Guardar cambios' : 'Crear empresa y accesos'}
                </button>
              )}
            </div>
          </div>
        </form>
      </div>
    </div>
  );
}
