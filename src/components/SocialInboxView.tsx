import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  RefreshCw,
  MessageCircle,
  Send,
  ExternalLink,
  Search,
  CheckCircle2,
  Clock,
  Feather,
  Loader2,
  AlertCircle,
  Link2,
} from 'lucide-react';
import type { ClientItem, SocialInboxItem, SocialInboxPayload } from '../types';
import { api } from '../lib/api';
import { formatRelativeTime } from '../lib/format';
import { PlatformIcon } from './Badges';

interface SocialInboxViewProps {
  client: ClientItem;
  isSuperAdmin?: boolean;
  onOpenSocialSettings?: () => void;
  onToast: (type: 'success' | 'info' | 'error', text: string) => void;
}

export function SocialInboxView({
  client,
  isSuperAdmin = false,
  onOpenSocialSettings,
  onToast,
}: SocialInboxViewProps) {
  const [data, setData] = useState<SocialInboxPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  const [platformFilter, setPlatformFilter] = useState<'all' | 'facebook' | 'instagram'>('all');
  const [onlyUnreplied, setOnlyUnreplied] = useState(false);
  const [search, setSearch] = useState('');
  const [selectedId, setSelectedId] = useState<string | null>(null);

  const [replyText, setReplyText] = useState('');
  const [sending, setSending] = useState(false);
  const [suggesting, setSuggesting] = useState(false);

  const loadInbox = useCallback(
    async (isManual = false) => {
      if (isManual) setRefreshing(true);
      else setLoading(true);
      try {
        const res = await api.getClientSocialInbox(client.id);
        setData(res);
        if (isManual) onToast('success', 'Bandeja de comentarios actualizada.');
      } catch (err) {
        onToast(
          'error',
          err instanceof Error ? err.message : 'No se pudieron cargar los comentarios.'
        );
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [client.id, onToast]
  );

  useEffect(() => {
    setSelectedId(null);
    setReplyText('');
    loadInbox(false);
  }, [loadInbox]);

  const filteredItems = useMemo(() => {
    const items = data?.items ?? [];
    const q = search.trim().toLowerCase();
    return items.filter((item) => {
      if (platformFilter !== 'all' && item.platform !== platformFilter) return false;
      if (onlyUnreplied && item.replied) return false;
      if (q) {
        return (
          item.message.toLowerCase().includes(q) ||
          item.author_name.toLowerCase().includes(q) ||
          item.post_caption.toLowerCase().includes(q)
        );
      }
      return true;
    });
  }, [data, platformFilter, onlyUnreplied, search]);

  const selectedItem: SocialInboxItem | null = useMemo(() => {
    if (filteredItems.length === 0) return null;
    return filteredItems.find((i) => i.id === selectedId) ?? filteredItems[0];
  }, [filteredItems, selectedId]);

  const unrepliedCount = useMemo(
    () => (data?.items ?? []).filter((i) => !i.replied).length,
    [data]
  );

  const handleSuggestReply = async () => {
    if (!selectedItem) return;
    setSuggesting(true);
    try {
      const res = await api.suggestSocialReply(client.id, {
        platform: selectedItem.platform,
        post_caption: selectedItem.post_caption,
        author_name: selectedItem.author_name,
        comment_message: selectedItem.message,
      });
      setReplyText(res.reply);
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'No se pudo generar sugerencia.');
    } finally {
      setSuggesting(false);
    }
  };

  const handleSendReply = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedItem || !replyText.trim()) return;
    setSending(true);
    try {
      const sent = await api.replySocialComment(client.id, {
        platform: selectedItem.platform,
        comment_id: selectedItem.id,
        message: replyText.trim(),
      });
      const newReply = {
        id: sent.id,
        author_name: client.name,
        message: replyText.trim(),
        created_at: new Date().toISOString(),
      };
      setData((prev) =>
        prev
          ? {
              ...prev,
              items: prev.items.map((item) =>
                item.id === selectedItem.id
                  ? { ...item, replied: true, replies: [...item.replies, newReply] }
                  : item
              ),
            }
          : prev
      );
      setReplyText('');
      onToast('success', `Respuesta publicada en ${selectedItem.platform === 'facebook' ? 'Facebook' : 'Instagram'}.`);
    } catch (err) {
      onToast(
        'error',
        err instanceof Error ? err.message : 'No se pudo enviar la respuesta.'
      );
    } finally {
      setSending(false);
    }
  };

  if (loading && !data) {
    return (
      <div className="surface-card flex flex-col items-center justify-center rounded-3xl py-20 text-center">
        <RefreshCw className="h-6 w-6 animate-spin text-zinc-400" />
        <p className="mt-3 text-sm font-semibold text-zinc-700 dark:text-zinc-200">
          Cargando comentarios de {client.name}...
        </p>
      </div>
    );
  }

  if (!data || data.connected_platforms.length === 0) {
    return (
      <div className="surface-card flex flex-col items-center justify-center rounded-3xl px-6 py-16 text-center">
        <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-zinc-100 text-zinc-500 dark:bg-zinc-800 dark:text-zinc-300">
          <MessageCircle className="h-6 w-6" />
        </div>
        <h3 className="mt-4 font-display text-base font-bold text-zinc-900 dark:text-zinc-100">
          Conecta Facebook o Instagram para gestionar comentarios
        </h3>
        <p className="mt-1.5 max-w-md text-xs leading-relaxed text-zinc-500 dark:text-zinc-400">
          Podrás leer y responder comentarios de tus seguidores desde una sola bandeja con sugerencias redactadas según el Manual de Marca.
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

  return (
    <div className="space-y-4">
      {/* Top Filter Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-2.5">
        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex items-center gap-1 rounded-xl border border-zinc-200/90 bg-white p-1 shadow-2xs dark:border-zinc-800 dark:bg-zinc-900">
            <button
              type="button"
              onClick={() => setPlatformFilter('all')}
              className={`rounded-lg px-2.5 py-1.5 text-xs font-semibold transition ${
                platformFilter === 'all'
                  ? 'brand-solid'
                  : 'text-zinc-600 hover:text-zinc-900 dark:text-zinc-400'
              }`}
            >
              Todas ({data.items.length})
            </button>
            {data.connected_platforms.map((pl) => (
              <button
                key={pl}
                type="button"
                onClick={() => setPlatformFilter(pl)}
                className={`inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-semibold capitalize transition ${
                  platformFilter === pl
                    ? 'brand-solid'
                    : 'text-zinc-600 hover:text-zinc-900 dark:text-zinc-400'
                }`}
              >
                <PlatformIcon platform={pl} className="h-3.5 w-3.5" />
                {pl === 'facebook' ? 'Facebook' : 'Instagram'}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={() => setOnlyUnreplied((v) => !v)}
            className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-semibold transition ${
              onlyUnreplied
                ? 'border-amber-300 bg-amber-50 text-amber-800 dark:border-amber-500/40 dark:bg-amber-500/15 dark:text-amber-300'
                : 'border-zinc-200/90 bg-white text-zinc-600 hover:border-zinc-300 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-300'
            }`}
          >
            <Clock className="h-3.5 w-3.5" />
            Sin responder ({unrepliedCount})
          </button>
        </div>

        <div className="flex items-center gap-2">
          <div className="relative">
            <Search className="pointer-events-none absolute top-1/2 left-3 h-3.5 w-3.5 -translate-y-1/2 text-zinc-400" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Buscar comentario..."
              className="w-44 rounded-xl border border-zinc-200/90 bg-white py-2 pr-3 pl-8 text-xs text-zinc-800 outline-none focus:border-zinc-400 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-100 sm:w-52"
            />
          </div>
          <button
            type="button"
            disabled={refreshing}
            onClick={() => loadInbox(true)}
            className="btn-tactile inline-flex items-center gap-1.5 rounded-xl border border-zinc-200/90 bg-white px-3 py-2 text-xs font-semibold text-zinc-700 shadow-2xs hover:border-zinc-300 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-200"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${refreshing ? 'animate-spin' : ''}`} />
            Actualizar
          </button>
        </div>
      </div>

      {data.warnings.length > 0 && (
        <div className="space-y-1.5">
          {data.warnings.map((w, idx) => (
            <div
              key={idx}
              className="flex items-center gap-2 rounded-2xl border border-amber-200 bg-amber-50/80 px-4 py-2.5 text-xs text-amber-800 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-300"
            >
              <AlertCircle className="h-4 w-4 shrink-0" />
              <span>{w}</span>
            </div>
          ))}
        </div>
      )}

      {/* 2-Pane Modern Social Inbox */}
      {filteredItems.length === 0 ? (
        <div className="surface-card flex flex-col items-center justify-center rounded-3xl px-6 py-16 text-center">
          <CheckCircle2 className="h-7 w-7 text-emerald-500" />
          <p className="mt-3 font-display text-sm font-bold text-zinc-900 dark:text-zinc-100">
            {onlyUnreplied ? '¡Todo respondido!' : 'Aún no hay comentarios en tus publicaciones'}
          </p>
          <p className="mt-1 text-xs text-zinc-500 dark:text-zinc-400">
            Cuando tus seguidores comenten en Facebook o Instagram, aparecerán aquí en tiempo real para responder con 1 clic.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
          {/* Left Pane: Comment List */}
          <div className="surface-card flex max-h-[560px] flex-col overflow-hidden rounded-3xl lg:col-span-5">
            <div className="divide-y divide-zinc-100 overflow-y-auto dark:divide-zinc-800/80">
              {filteredItems.map((item) => {
                const isActive = selectedItem?.id === item.id;
                return (
                  <button
                    key={`${item.platform}-${item.id}`}
                    type="button"
                    onClick={() => {
                      setSelectedId(item.id);
                      setReplyText('');
                    }}
                    className={`flex w-full items-start gap-3 p-3.5 text-left transition ${
                      isActive
                        ? 'bg-zinc-100/90 dark:bg-zinc-800/70'
                        : 'hover:bg-zinc-50 dark:hover:bg-zinc-900/60'
                    }`}
                  >
                    <div className="relative h-10 w-10 shrink-0 overflow-hidden rounded-xl border border-zinc-200/80 bg-zinc-100 dark:border-zinc-800 dark:bg-zinc-800">
                      {item.post_thumbnail ? (
                        <img src={item.post_thumbnail} alt="" className="h-full w-full object-cover" />
                      ) : (
                        <div className="flex h-full w-full items-center justify-center">
                          <PlatformIcon platform={item.platform} className="h-4 w-4" />
                        </div>
                      )}
                      <span className="absolute right-0.5 bottom-0.5 rounded-full bg-white p-0.5 shadow-xs dark:bg-zinc-900">
                        <PlatformIcon platform={item.platform} className="h-2.5 w-2.5" />
                      </span>
                    </div>

                    <div className="min-w-0 flex-1">
                      <div className="flex items-center justify-between gap-2">
                        <span className="truncate text-xs font-bold text-zinc-900 dark:text-zinc-100">
                          {item.author_name}
                        </span>
                        <span className="shrink-0 text-[10px] text-zinc-400">
                          {item.created_at ? formatRelativeTime(item.created_at) : ''}
                        </span>
                      </div>
                      <p className="mt-0.5 line-clamp-2 text-xs text-zinc-600 dark:text-zinc-300">
                        {item.message}
                      </p>
                      <div className="mt-1.5 flex items-center gap-2">
                        {item.replied ? (
                          <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2 py-0.5 text-[10px] font-semibold text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300">
                            <CheckCircle2 className="h-2.5 w-2.5" />
                            Respondido
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 rounded-full bg-amber-50 px-2 py-0.5 text-[10px] font-semibold text-amber-700 dark:bg-amber-500/15 dark:text-amber-300">
                            Sin responder
                          </span>
                        )}
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Right Pane: Thread + AI Reply Composer */}
          {selectedItem && (
            <div className="surface-card flex flex-col overflow-hidden rounded-3xl lg:col-span-7">
              {/* Post Context Header */}
              <div className="flex items-center justify-between gap-3 border-b border-zinc-200/75 bg-zinc-50/70 px-5 py-3.5 dark:border-zinc-800 dark:bg-zinc-900/50">
                <div className="flex min-w-0 items-center gap-3">
                  {selectedItem.post_thumbnail && (
                    <img
                      src={selectedItem.post_thumbnail}
                      alt=""
                      className="h-10 w-10 shrink-0 rounded-xl border border-zinc-200/80 object-cover dark:border-zinc-800"
                    />
                  )}
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5">
                      <PlatformIcon platform={selectedItem.platform} className="h-3.5 w-3.5" />
                      <span className="text-[11px] font-semibold uppercase tracking-wider text-zinc-400">
                        Publicación original
                      </span>
                    </div>
                    <p className="truncate text-xs font-semibold text-zinc-800 dark:text-zinc-200">
                      {selectedItem.post_caption}
                    </p>
                  </div>
                </div>
                {selectedItem.post_permalink && (
                  <a
                    href={selectedItem.post_permalink}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex shrink-0 items-center gap-1 rounded-xl border border-zinc-200/80 bg-white px-2.5 py-1.5 text-[11px] font-semibold text-zinc-600 hover:text-zinc-900 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-300"
                  >
                    Ver post
                    <ExternalLink className="h-3 w-3" />
                  </a>
                )}
              </div>

              {/* Conversation Thread */}
              <div className="flex-1 space-y-3 overflow-y-auto p-5">
                <div className="rounded-2xl border border-zinc-200/80 bg-white p-4 dark:border-zinc-800 dark:bg-zinc-900/60">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-bold text-zinc-900 dark:text-zinc-100">
                      {selectedItem.author_name}
                    </span>
                    <span className="text-[11px] text-zinc-400">
                      {selectedItem.created_at ? formatRelativeTime(selectedItem.created_at) : ''}
                    </span>
                  </div>
                  <p className="mt-1.5 whitespace-pre-line text-sm leading-relaxed text-zinc-700 dark:text-zinc-200">
                    {selectedItem.message}
                  </p>
                </div>

                {selectedItem.replies.map((rep) => (
                  <div
                    key={rep.id}
                    className="ml-6 rounded-2xl border border-zinc-200/70 bg-zinc-50/90 p-3.5 dark:border-zinc-800 dark:bg-zinc-900/40"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-bold text-zinc-800 dark:text-zinc-200">
                        {rep.author_name}
                      </span>
                      <span className="text-[10.5px] text-zinc-400">
                        {rep.created_at ? formatRelativeTime(rep.created_at) : ''}
                      </span>
                    </div>
                    <p className="mt-1 whitespace-pre-line text-xs leading-relaxed text-zinc-600 dark:text-zinc-300">
                      {rep.message}
                    </p>
                  </div>
                ))}
              </div>

              {/* Reply Composer with AI Brand Voice Suggestion */}
              <form
                onSubmit={handleSendReply}
                className="border-t border-zinc-200/75 bg-zinc-50/50 p-4 dark:border-zinc-800 dark:bg-zinc-950/40"
              >
                <textarea
                  rows={2}
                  value={replyText}
                  onChange={(e) => setReplyText(e.target.value)}
                  placeholder={`Responder a ${selectedItem.author_name}...`}
                  className="w-full resize-none rounded-2xl border border-zinc-200/90 bg-white px-3.5 py-2.5 text-xs text-zinc-900 outline-none focus:border-zinc-400 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-100"
                />
                <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2">
                  <button
                    type="button"
                    disabled={suggesting}
                    onClick={handleSuggestReply}
                    className="btn-tactile inline-flex items-center gap-1.5 rounded-xl border border-zinc-200/90 bg-white px-3 py-1.5 text-xs font-semibold text-zinc-700 hover:border-zinc-300 disabled:opacity-50 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-200"
                  >
                    {suggesting ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <Feather className="h-3.5 w-3.5" />
                    )}
                    {suggesting ? 'Redactando...' : 'Sugerir con IA (Manual de Marca)'}
                  </button>

                  <button
                    type="submit"
                    disabled={sending || !replyText.trim()}
                    className="btn-tactile brand-solid-interactive inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-semibold shadow-sm disabled:opacity-45"
                  >
                    {sending ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <Send className="h-3.5 w-3.5" />
                    )}
                    Enviar respuesta
                  </button>
                </div>
              </form>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
