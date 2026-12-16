import { useCallback, useEffect, useState } from 'react';
import {
  X,
  Users,
  Plus,
  Check,
  Copy,
  RefreshCw,
  Pencil,
  Trash2,
  Loader2,
  Building2,
  UserCheck,
  UserX,
} from 'lucide-react';
import type { AuthUser, ClientItem, GlobalRole } from '../types';
import { api } from '../lib/api';
import { ClientLogo } from './ClientLogo';

interface UsersModalProps {
  clients: ClientItem[];
  currentUserId: string;
  onClose: () => void;
  onToast: (type: 'success' | 'info' | 'error', text: string) => void;
}

function generateTempPassword(): string {
  const words = ['Grilla', 'Marca', 'Studio', 'Portal', 'Agenda'];
  const word = words[Math.floor(Math.random() * words.length)];
  const num = Math.floor(1000 + Math.random() * 9000);
  return `${word}${num}!`;
}

export function UsersModal({
  clients,
  currentUserId,
  onClose,
  onToast,
}: UsersModalProps) {
  const [users, setUsers] = useState<AuthUser[]>([]);
  const [loading, setLoading] = useState(true);
  const [editingUser, setEditingUser] = useState<AuthUser | null>(null);
  const [showForm, setShowForm] = useState(false);

  // Form fields
  const [name, setName] = useState('');
  const [title, setTitle] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [globalRole, setGlobalRole] = useState<GlobalRole>('client');
  const [selectedClientIds, setSelectedClientIds] = useState<string[]>([]);
  const [saving, setSaving] = useState(false);

  // Ready-to-share WhatsApp credentials card after creation / password reset
  const [shareCreds, setShareCreds] = useState<{
    name: string;
    email: string;
    password: string;
    companies: string[];
  } | null>(null);

  const loadUsers = useCallback(async () => {
    try {
      const list = await api.getUsers();
      setUsers(list);
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'No se pudieron cargar los usuarios.');
    } finally {
      setLoading(false);
    }
  }, [onToast]);

  useEffect(() => {
    loadUsers();
  }, [loadUsers]);

  const openCreateForm = () => {
    setEditingUser(null);
    setName('');
    setTitle('');
    setEmail('');
    setPassword(generateTempPassword());
    setGlobalRole('client');
    setSelectedClientIds(clients[0] ? [clients[0].id] : []);
    setShareCreds(null);
    setShowForm(true);
  };

  const openEditForm = (u: AuthUser) => {
    setEditingUser(u);
    setName(u.name);
    setTitle(u.title);
    setEmail(u.email);
    setPassword('');
    setGlobalRole(u.global_role);
    setSelectedClientIds(u.client_ids);
    setShareCreds(null);
    setShowForm(true);
  };

  const toggleClientAccess = (clientId: string) => {
    setSelectedClientIds((prev) =>
      prev.includes(clientId) ? prev.filter((id) => id !== clientId) : [...prev, clientId]
    );
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (globalRole !== 'admin' && selectedClientIds.length === 0) {
      onToast('error', 'Selecciona al menos una empresa para este usuario.');
      return;
    }

    setSaving(true);
    try {
      if (editingUser) {
        const updated = await api.updateUser(editingUser.id, {
          name: name.trim(),
          title: title.trim(),
          email: email.trim(),
          global_role: globalRole,
          client_ids: globalRole !== 'admin' ? selectedClientIds : [],
          ...(password.trim() ? { password: password.trim() } : {}),
        });
        setUsers((prev) => prev.map((u) => (u.id === updated.id ? updated : u)));
        if (password.trim()) {
          setShareCreds({
            name: updated.name,
            email: updated.email,
            password: password.trim(),
            companies:
              updated.global_role === 'admin'
                ? ['Todas las empresas (Super Admin)']
                : clients.filter((c) => updated.client_ids.includes(c.id)).map((c) => c.name),
          });
        }
        onToast('success', 'Usuario y permisos actualizados.');
      } else {
        const created = await api.createUser({
          name: name.trim(),
          title: title.trim(),
          email: email.trim(),
          password: password.trim(),
          global_role: globalRole,
          client_ids: globalRole !== 'admin' ? selectedClientIds : [],
        });
        setUsers((prev) => [...prev, created]);
        setShareCreds({
          name: created.name,
          email: created.email,
          password: password.trim(),
          companies:
            created.global_role === 'admin'
              ? ['Todas las empresas (Admin)']
              : clients.filter((c) => created.client_ids.includes(c.id)).map((c) => c.name),
        });
        onToast('success', `Acceso creado para ${created.name}.`);
      }
      setShowForm(false);
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Error al guardar el usuario.');
    } finally {
      setSaving(false);
    }
  };

  const handleToggleActive = async (u: AuthUser) => {
    try {
      const updated = await api.updateUser(u.id, { active: !u.active });
      setUsers((prev) => prev.map((item) => (item.id === u.id ? updated : item)));
      onToast(
        'info',
        updated.active ? `Acceso reactivado para ${u.name}.` : `Acceso revocado para ${u.name}.`
      );
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'No se pudo actualizar el estado.');
    }
  };

  const handleDeleteUser = async (u: AuthUser) => {
    if (!window.confirm(`¿Eliminar permanentemente a "${u.name}" (${u.email})?`)) return;
    try {
      await api.deleteUser(u.id);
      setUsers((prev) => prev.filter((item) => item.id !== u.id));
      onToast('info', 'Usuario eliminado.');
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'No se pudo eliminar.');
    }
  };

  const handleCopyWhatsAppInvite = async () => {
    if (!shareCreds) return;
    const msg = [
      `Hola ${shareCreds.name}, ya tienes listo tu acceso privado al calendario editorial:`,
      ``,
      `Enlace: ${window.location.origin}/login`,
      `Correo: ${shareCreds.email}`,
      `Contraseña: ${shareCreds.password}`,
      `Empresas asignadas: ${shareCreds.companies.join(', ')}`,
      ``,
      `Desde ahí podrás revisar las publicaciones programadas, aprobar en un clic y dejarnos tus comentarios.`,
    ].join('\n');
    await navigator.clipboard.writeText(msg);
    onToast('success', 'Invitación con credenciales copiada para enviar por WhatsApp.');
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-zinc-950/60 p-3 sm:p-5 backdrop-blur-sm"
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="animate-fade-in flex max-h-[90vh] w-full max-w-4xl flex-col overflow-hidden rounded-3xl border border-zinc-200/80 bg-white shadow-2xl dark:border-zinc-800 dark:bg-[#111318]"
      >
        {/* Header */}
        <div className="flex items-center justify-between border-b border-zinc-200/80 px-6 py-4 dark:border-zinc-800">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-zinc-900 text-white dark:bg-white dark:text-zinc-900">
              <Users className="h-4 w-4" />
            </div>
            <div>
              <h2 className="font-display text-lg font-bold text-zinc-900 dark:text-zinc-100">
                Usuarios y Accesos (Empresas &amp; Holdings)
              </h2>
              <p className="text-xs text-zinc-500 dark:text-zinc-400">
                Asigna 1 empresa a encargados particulares o varias empresas a cuentas de Holding.
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            {!showForm && (
              <button
                type="button"
                onClick={openCreateForm}
                className="btn-tactile inline-flex items-center gap-1.5 rounded-xl bg-zinc-900 px-3.5 py-2 text-xs font-semibold text-white hover:bg-zinc-800 dark:bg-white dark:text-zinc-900"
              >
                <Plus className="h-3.5 w-3.5" />
                Nuevo usuario
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              className="rounded-xl p-2 text-zinc-400 hover:bg-zinc-100 hover:text-zinc-900 dark:hover:bg-zinc-800"
            >
              <X className="h-5 w-5" />
            </button>
          </div>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-6 space-y-5">
          {/* Ready-to-copy WhatsApp onboarding credentials */}
          {shareCreds && (
            <div className="rounded-2xl border border-emerald-200 bg-emerald-50/70 p-4 dark:border-emerald-500/30 dark:bg-emerald-500/10">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <p className="text-xs font-bold text-emerald-900 dark:text-emerald-200">
                    Credenciales listas para {shareCreds.name}
                  </p>
                  <p className="mt-1 font-mono-num text-xs text-emerald-800 dark:text-emerald-300">
                    {shareCreds.email} · Clave: <strong>{shareCreds.password}</strong>
                  </p>
                </div>
                <button
                  type="button"
                  onClick={handleCopyWhatsAppInvite}
                  className="btn-tactile inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-emerald-700"
                >
                  <Copy className="h-3.5 w-3.5" />
                  Copiar invitación para WhatsApp
                </button>
              </div>
            </div>
          )}

          {showForm ? (
            <form
              onSubmit={handleSubmit}
              className="space-y-4 rounded-2xl border border-zinc-200/90 bg-zinc-50/70 p-5 dark:border-zinc-800 dark:bg-zinc-900/50"
            >
              <div className="flex items-center justify-between">
                <h3 className="font-display text-sm font-bold text-zinc-900 dark:text-zinc-100">
                  {editingUser ? `Editando a ${editingUser.name}` : 'Crear nuevo acceso de usuario'}
                </h3>
                <button
                  type="button"
                  onClick={() => setShowForm(false)}
                  className="text-xs font-medium text-zinc-500 hover:text-zinc-900 dark:hover:text-zinc-200"
                >
                  Volver al listado
                </button>
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-xs font-semibold text-zinc-700 dark:text-zinc-300">
                    Nombre completo *
                  </label>
                  <input
                    type="text"
                    required
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="Ej: Ángela Reyes"
                    className="w-full rounded-xl border border-zinc-200 bg-white px-3.5 py-2 text-sm text-zinc-900 outline-none focus:border-zinc-400 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-100"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold text-zinc-700 dark:text-zinc-300">
                    Cargo / Relación (visible en comentarios)
                  </label>
                  <input
                    type="text"
                    value={title}
                    onChange={(e) => setTitle(e.target.value)}
                    placeholder="Ej: Encargada Comercial · Director Holding"
                    className="w-full rounded-xl border border-zinc-200 bg-white px-3.5 py-2 text-sm text-zinc-900 outline-none focus:border-zinc-400 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-100"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-xs font-semibold text-zinc-700 dark:text-zinc-300">
                    Correo electrónico *
                  </label>
                  <input
                    type="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="angela@servimec.cl"
                    className="w-full rounded-xl border border-zinc-200 bg-white px-3.5 py-2 text-sm text-zinc-900 outline-none focus:border-zinc-400 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-100"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold text-zinc-700 dark:text-zinc-300">
                    {editingUser ? 'Nueva contraseña (dejar vacío para no cambiar)' : 'Contraseña inicial *'}
                  </label>
                  <div className="flex gap-1.5">
                    <input
                      type="text"
                      required={!editingUser}
                      minLength={6}
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder={editingUser ? 'Sin cambios' : 'Mín. 6 caracteres'}
                      className="flex-1 rounded-xl border border-zinc-200 bg-white px-3.5 py-2 font-mono-num text-xs text-zinc-900 outline-none focus:border-zinc-400 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-100"
                    />
                    <button
                      type="button"
                      onClick={() => setPassword(generateTempPassword())}
                      title="Generar contraseña segura"
                      className="rounded-xl border border-zinc-200 bg-white px-2.5 text-zinc-600 hover:bg-zinc-100 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-300"
                    >
                      <RefreshCw className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
              </div>

              {/* Role selector */}
              <div>
                <label className="mb-1.5 block text-xs font-semibold text-zinc-700 dark:text-zinc-300">
                  Tipo de cuenta
                </label>
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                  <button
                    type="button"
                    onClick={() => setGlobalRole('client')}
                    className={`rounded-xl border p-3 text-left transition ${
                      globalRole === 'client'
                        ? 'border-zinc-900 bg-white ring-1 ring-zinc-900 dark:border-white dark:bg-zinc-900 dark:ring-white'
                        : 'border-zinc-200 bg-white/60 hover:border-zinc-300 dark:border-zinc-800 dark:bg-zinc-900/40'
                    }`}
                  >
                    <p className="text-xs font-bold text-zinc-900 dark:text-zinc-100">
                      Cliente / Holding
                    </p>
                    <p className="mt-0.5 text-[11px] text-zinc-500 dark:text-zinc-400">
                      Solo ve sus empresas asignadas. Comenta y aprueba.
                    </p>
                  </button>
                  <button
                    type="button"
                    onClick={() => setGlobalRole('manager')}
                    className={`rounded-xl border p-3 text-left transition ${
                      globalRole === 'manager'
                        ? 'border-indigo-600 bg-white ring-1 ring-indigo-600 dark:border-indigo-400 dark:bg-zinc-900 dark:ring-indigo-400'
                        : 'border-zinc-200 bg-white/60 hover:border-zinc-300 dark:border-zinc-800 dark:bg-zinc-900/40'
                    }`}
                  >
                    <p className="text-xs font-bold text-indigo-700 dark:text-indigo-300">
                      Gestor de Marca
                    </p>
                    <p className="mt-0.5 text-[11px] text-zinc-500 dark:text-zinc-400">
                      Planifica, publica y edita Manual de Marca solo en sus empresas.
                    </p>
                  </button>
                  <button
                    type="button"
                    onClick={() => setGlobalRole('admin')}
                    className={`rounded-xl border p-3 text-left transition ${
                      globalRole === 'admin'
                        ? 'border-zinc-900 bg-white ring-1 ring-zinc-900 dark:border-white dark:bg-zinc-900 dark:ring-white'
                        : 'border-zinc-200 bg-white/60 hover:border-zinc-300 dark:border-zinc-800 dark:bg-zinc-900/40'
                    }`}
                  >
                    <p className="text-xs font-bold text-zinc-900 dark:text-zinc-100">
                      Super Admin
                    </p>
                    <p className="mt-0.5 text-[11px] text-zinc-500 dark:text-zinc-400">
                      Control total: todas las empresas, usuarios, IA y tokens RRSS.
                    </p>
                  </button>
                </div>
              </div>

              {/* Multi-Company Assignment Checkboxes */}
              {globalRole !== 'admin' && (
                <div>
                  <div className="mb-2 flex items-center justify-between">
                    <label className="text-xs font-semibold text-zinc-700 dark:text-zinc-300">
                      Empresas visibles para este usuario ({selectedClientIds.length} seleccionada
                      {selectedClientIds.length === 1 ? '' : 's'})
                    </label>
                    <div className="flex items-center gap-3 text-[11px]">
                      <button
                        type="button"
                        onClick={() => setSelectedClientIds(clients.map((c) => c.id))}
                        className="font-semibold text-zinc-700 hover:underline dark:text-zinc-300"
                      >
                        Todas (Holding)
                      </button>
                      <button
                        type="button"
                        onClick={() => setSelectedClientIds([])}
                        className="text-zinc-400 hover:text-zinc-700 dark:hover:text-zinc-200"
                      >
                        Limpiar
                      </button>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                    {clients.map((c) => {
                      const checked = selectedClientIds.includes(c.id);
                      return (
                        <button
                          key={c.id}
                          type="button"
                          onClick={() => toggleClientAccess(c.id)}
                          className={`flex items-center gap-3 rounded-xl border p-2.5 text-left transition ${
                            checked
                              ? 'border-zinc-900 bg-white dark:border-white dark:bg-zinc-900'
                              : 'border-zinc-200 bg-white/60 hover:border-zinc-300 dark:border-zinc-800 dark:bg-zinc-900/40'
                          }`}
                        >
                          <span
                            className={`flex h-4 w-4 shrink-0 items-center justify-center rounded-md border ${
                              checked
                                ? 'border-zinc-900 bg-zinc-900 text-white dark:border-white dark:bg-white dark:text-zinc-900'
                                : 'border-zinc-300 dark:border-zinc-600'
                            }`}
                          >
                            {checked && <Check className="h-3 w-3 stroke-[2.75]" />}
                          </span>
                          <ClientLogo client={c} variant="avatar" className="h-7 w-7 rounded-lg" />
                          <div className="min-w-0 flex-1">
                            <p className="truncate text-xs font-semibold text-zinc-900 dark:text-zinc-100">
                              {c.name}
                            </p>
                            <p className="truncate text-[10.5px] text-zinc-400">{c.handle}</p>
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowForm(false)}
                  className="rounded-xl border border-zinc-200 bg-white px-4 py-2 text-xs font-semibold text-zinc-700 hover:bg-zinc-100 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-300"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="btn-tactile inline-flex items-center gap-2 rounded-xl bg-zinc-900 px-5 py-2 text-xs font-semibold text-white hover:bg-zinc-800 disabled:opacity-50 dark:bg-white dark:text-zinc-900"
                >
                  {saving && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                  {editingUser ? 'Guardar cambios' : 'Crear usuario'}
                </button>
              </div>
            </form>
          ) : loading ? (
            <div className="py-12 text-center text-xs text-zinc-400">Cargando usuarios...</div>
          ) : (
            <div className="space-y-2.5">
              {users.map((u) => {
                const isSelf = u.id === currentUserId;
                const assignedClients = clients.filter((c) => u.client_ids.includes(c.id));
                const isHolding = u.global_role === 'client' && assignedClients.length > 1;

                return (
                  <div
                    key={u.id}
                    className={`flex flex-col justify-between gap-3 rounded-2xl border p-4 transition sm:flex-row sm:items-center ${
                      u.active
                        ? 'border-zinc-200/80 bg-white dark:border-zinc-800 dark:bg-zinc-900/60'
                        : 'border-zinc-200/50 bg-zinc-50/60 opacity-60 dark:border-zinc-800/50 dark:bg-zinc-950/40'
                    }`}
                  >
                    <div className="min-w-0 space-y-1.5">
                      <div className="flex flex-wrap items-center gap-2">
                        <p className="text-sm font-bold text-zinc-900 dark:text-zinc-100">
                          {u.name}
                        </p>
                        {u.global_role === 'admin' ? (
                          <span className="rounded-full bg-zinc-900 px-2.5 py-0.5 text-[10px] font-semibold text-white dark:bg-white dark:text-zinc-900">
                            Administrador
                          </span>
                        ) : isHolding ? (
                          <span className="inline-flex items-center gap-1 rounded-full bg-indigo-50 px-2.5 py-0.5 text-[10px] font-semibold text-indigo-700 dark:bg-indigo-500/20 dark:text-indigo-300">
                            <Building2 className="h-2.5 w-2.5" />
                            Holding · {assignedClients.length} empresas
                          </span>
                        ) : (
                          <span className="rounded-full bg-zinc-100 px-2.5 py-0.5 text-[10px] font-semibold text-zinc-600 dark:bg-zinc-800 dark:text-zinc-300">
                            Encargado de empresa
                          </span>
                        )}
                        {!u.active && (
                          <span className="rounded-full bg-rose-100 px-2 py-0.5 text-[10px] font-semibold text-rose-700 dark:bg-rose-500/20 dark:text-rose-300">
                            Desactivado
                          </span>
                        )}
                      </div>

                      <p className="font-mono-num text-xs text-zinc-500 dark:text-zinc-400">
                        {u.email}
                        {u.title ? ` · ${u.title}` : ''}
                      </p>

                      {u.global_role === 'client' && (
                        <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
                          {assignedClients.length === 0 ? (
                            <span className="text-[11px] text-amber-600">
                              Sin empresas asignadas
                            </span>
                          ) : (
                            assignedClients.map((c) => (
                              <span
                                key={c.id}
                                className="inline-flex items-center gap-1.5 rounded-full border border-zinc-200/90 bg-zinc-50 py-0.5 pr-2.5 pl-1 text-[11px] font-medium text-zinc-700 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-200"
                              >
                                <ClientLogo client={c} variant="compact" className="h-4 w-4" />
                                {c.name}
                              </span>
                            ))
                          )}
                        </div>
                      )}
                    </div>

                    <div className="flex items-center gap-1 self-end sm:self-center">
                      <button
                        type="button"
                        onClick={() => openEditForm(u)}
                        title="Editar usuario y empresas asignadas"
                        className="rounded-xl p-2 text-zinc-500 transition hover:bg-zinc-100 hover:text-zinc-900 dark:hover:bg-zinc-800 dark:hover:text-zinc-100"
                      >
                        <Pencil className="h-4 w-4" />
                      </button>
                      {!isSelf && (
                        <>
                          <button
                            type="button"
                            onClick={() => handleToggleActive(u)}
                            title={u.active ? 'Desactivar acceso' : 'Reactivar acceso'}
                            className="rounded-xl p-2 text-zinc-500 transition hover:bg-zinc-100 hover:text-zinc-900 dark:hover:bg-zinc-800 dark:hover:text-zinc-100"
                          >
                            {u.active ? (
                              <UserX className="h-4 w-4" />
                            ) : (
                              <UserCheck className="h-4 w-4 text-emerald-600" />
                            )}
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDeleteUser(u)}
                            title="Eliminar usuario"
                            className="rounded-xl p-2 text-zinc-500 transition hover:bg-rose-50 hover:text-rose-600 dark:hover:bg-rose-500/15 dark:hover:text-rose-400"
                          >
                            <Trash2 className="h-4 w-4" />
                          </button>
                        </>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
