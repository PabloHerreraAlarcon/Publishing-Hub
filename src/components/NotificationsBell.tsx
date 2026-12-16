import { useCallback, useEffect, useState } from 'react';
import {
  Bell,
  CheckCircle2,
  MessageCircle,
  AlertCircle,
  Settings2,
  CheckCheck,
  Loader2,
  Send,
} from 'lucide-react';
import type { NotificationItem } from '../types';
import { api } from '../lib/api';
import { formatRelativeTime } from '../lib/format';

interface NotificationsBellProps {
  isSuperAdmin: boolean;
  onJumpToPost: (clientId: string, postId: string) => void;
  onToast: (type: 'success' | 'info' | 'error', text: string) => void;
}

export function NotificationsBell({
  isSuperAdmin,
  onJumpToPost,
  onToast,
}: NotificationsBellProps) {
  const [open, setOpen] = useState(false);
  const [items, setItems] = useState<NotificationItem[]>([]);
  const [showConfig, setShowConfig] = useState(false);
  const [webhookUrl, setWebhookUrl] = useState('');
  const [savingWebhook, setSavingWebhook] = useState(false);
  const [testingWebhook, setTestingWebhook] = useState(false);

  const loadNotifications = useCallback(async () => {
    try {
      const list = await api.getNotifications();
      setItems(list);
    } catch {
      // ignore background poll errors
    }
  }, []);

  useEffect(() => {
    loadNotifications();
    const timer = window.setInterval(loadNotifications, 60_000);
    return () => window.clearInterval(timer);
  }, [loadNotifications]);

  useEffect(() => {
    if (open && isSuperAdmin) {
      api
        .getNotificationConfig()
        .then((cfg) => setWebhookUrl(cfg.webhook_url || ''))
        .catch(() => {});
    }
  }, [open, isSuperAdmin]);

  const unreadCount = items.filter((n) => !n.is_read).length;

  const handleMarkAllRead = async () => {
    try {
      await api.markNotificationsRead();
      setItems((prev) => prev.map((n) => ({ ...n, is_read: true })));
    } catch {
      // ignore
    }
  };

  const handleSaveWebhook = async () => {
    setSavingWebhook(true);
    try {
      await api.saveNotificationConfig({ webhook_url: webhookUrl.trim() });
      onToast(
        'success',
        webhookUrl.trim()
          ? 'Webhook de alertas guardado. Recibirás avisos al instante.'
          : 'Webhook desactivado.'
      );
      setShowConfig(false);
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'No se pudo guardar el webhook.');
    } finally {
      setSavingWebhook(false);
    }
  };

  const handleTestWebhook = async () => {
    setTestingWebhook(true);
    try {
      await api.testNotificationWebhook();
      onToast('success', 'Alerta de prueba enviada al webhook.');
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'No se pudo enviar la prueba.');
    } finally {
      setTestingWebhook(false);
    }
  };

  return (
    <div className="relative">
      <button
        type="button"
        onClick={() => {
          setOpen((v) => !v);
          if (!open) loadNotifications();
        }}
        title="Alertas de actividad de clientes"
        className="relative rounded-xl p-2 text-zinc-500 transition hover:bg-zinc-100 hover:text-zinc-900 dark:hover:bg-zinc-800 dark:hover:text-zinc-100"
      >
        <Bell className="h-4 w-4" />
        {unreadCount > 0 && (
          <span className="font-mono-num absolute top-1 right-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-rose-500 px-1 text-[9px] font-bold text-white shadow-xs">
            {unreadCount > 9 ? '9+' : unreadCount}
          </span>
        )}
      </button>

      {open && (
        <>
          <div className="fixed inset-0 z-40" onClick={() => setOpen(false)} />
          <div className="animate-fade-in absolute top-full left-0 z-50 mt-2 w-80 overflow-hidden rounded-2xl border border-zinc-200/90 bg-white shadow-2xl dark:border-zinc-800 dark:bg-[#111318] sm:w-96">
            {/* Header */}
            <div className="flex items-center justify-between border-b border-zinc-200/75 px-4 py-3 dark:border-zinc-800">
              <div className="flex items-center gap-2">
                <span className="font-display text-xs font-bold text-zinc-900 dark:text-zinc-100">
                  Actividad de clientes
                </span>
                {unreadCount > 0 && (
                  <span className="rounded-full bg-rose-50 px-1.5 py-0.5 font-mono-num text-[10px] font-bold text-rose-600 dark:bg-rose-500/15 dark:text-rose-300">
                    {unreadCount} nueva{unreadCount === 1 ? '' : 's'}
                  </span>
                )}
              </div>

              <div className="flex items-center gap-1">
                {unreadCount > 0 && (
                  <button
                    type="button"
                    onClick={handleMarkAllRead}
                    title="Marcar todo como leído"
                    className="rounded-lg p-1.5 text-zinc-400 hover:bg-zinc-100 hover:text-zinc-900 dark:hover:bg-zinc-800 dark:hover:text-zinc-100"
                  >
                    <CheckCheck className="h-3.5 w-3.5" />
                  </button>
                )}
                {isSuperAdmin && (
                  <button
                    type="button"
                    onClick={() => setShowConfig((v) => !v)}
                    title="Configurar Webhook (Discord / Slack / Make / n8n)"
                    className={`rounded-lg p-1.5 transition ${
                      showConfig
                        ? 'bg-zinc-900 text-white dark:bg-white dark:text-zinc-900'
                        : 'text-zinc-400 hover:bg-zinc-100 hover:text-zinc-900 dark:hover:bg-zinc-800 dark:hover:text-zinc-100'
                    }`}
                  >
                    <Settings2 className="h-3.5 w-3.5" />
                  </button>
                )}
              </div>
            </div>

            {/* Optional Super Admin Webhook Config */}
            {showConfig && isSuperAdmin && (
              <div className="space-y-2.5 border-b border-zinc-200/75 bg-zinc-50/80 p-3.5 dark:border-zinc-800 dark:bg-zinc-900/60">
                <p className="text-[11px] leading-relaxed text-zinc-500 dark:text-zinc-400">
                  Pega una URL de <strong>Webhook</strong> (Discord, Slack, Make o n8n) para recibir alertas push en tu celular cada vez que un cliente apruebe o comente.
                </p>
                <input
                  type="url"
                  value={webhookUrl}
                  onChange={(e) => setWebhookUrl(e.target.value)}
                  placeholder="https://discord.com/api/webhooks/..."
                  className="w-full rounded-xl border border-zinc-200 bg-white px-3 py-1.5 font-mono-num text-[11px] text-zinc-900 outline-none focus:border-zinc-900 dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-100"
                />
                <div className="flex items-center justify-between gap-2">
                  <button
                    type="button"
                    disabled={testingWebhook || !webhookUrl.trim()}
                    onClick={handleTestWebhook}
                    className="inline-flex items-center gap-1 rounded-xl border border-zinc-200 bg-white px-2.5 py-1.5 text-[11px] font-semibold text-zinc-700 hover:bg-zinc-100 disabled:opacity-40 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-200"
                  >
                    {testingWebhook ? (
                      <Loader2 className="h-3 w-3 animate-spin" />
                    ) : (
                      <Send className="h-3 w-3" />
                    )}
                    Probar
                  </button>
                  <button
                    type="button"
                    disabled={savingWebhook}
                    onClick={handleSaveWebhook}
                    className="inline-flex items-center gap-1 rounded-xl bg-zinc-900 px-3 py-1.5 text-[11px] font-semibold text-white hover:bg-zinc-800 disabled:opacity-50 dark:bg-white dark:text-zinc-900"
                  >
                    {savingWebhook && <Loader2 className="h-3 w-3 animate-spin" />}
                    Guardar
                  </button>
                </div>
              </div>
            )}

            {/* Activity Feed */}
            <div className="max-h-80 divide-y divide-zinc-100 overflow-y-auto dark:divide-zinc-800/80">
              {items.length === 0 ? (
                <div className="px-4 py-10 text-center text-xs text-zinc-400">
                  Aún no hay alertas. Cuando un cliente apruebe o comente una pieza, aparecerá aquí al instante.
                </div>
              ) : (
                items.map((n) => (
                  <button
                    key={n.id}
                    type="button"
                    onClick={() => {
                      setOpen(false);
                      if (n.client_id && n.post_id) {
                        onJumpToPost(n.client_id, n.post_id);
                      }
                    }}
                    className={`flex w-full items-start gap-2.5 px-4 py-3 text-left transition hover:bg-zinc-50 dark:hover:bg-zinc-900/60 ${
                      !n.is_read ? 'bg-indigo-50/40 dark:bg-indigo-500/5' : ''
                    }`}
                  >
                    <span className="mt-0.5 shrink-0">
                      {n.event_type === 'post_approved' ? (
                        <CheckCircle2 className="h-4 w-4 text-emerald-500" />
                      ) : n.event_type === 'post_changes_requested' ? (
                        <AlertCircle className="h-4 w-4 text-rose-500" />
                      ) : (
                        <MessageCircle className="h-4 w-4 text-indigo-500" />
                      )}
                    </span>
                    <div className="min-w-0 flex-1">
                      <p className="text-xs font-medium leading-snug text-zinc-900 dark:text-zinc-100">
                        {n.title}
                      </p>
                      {n.body && (
                        <p className="mt-0.5 line-clamp-2 text-[11px] text-zinc-500 dark:text-zinc-400">
                          “{n.body}”
                        </p>
                      )}
                      <p className="mt-1 text-[10px] text-zinc-400">
                        {n.client_name ? `${n.client_name} · ` : ''}
                        {formatRelativeTime(n.created_at)}
                      </p>
                    </div>
                  </button>
                ))
              )}
            </div>
          </div>
        </>
      )}
    </div>
  );
}
