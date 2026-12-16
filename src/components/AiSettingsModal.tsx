import { useEffect, useState } from 'react';
import {
  X,
  Feather,
  ExternalLink,
  CheckCircle2,
  KeyRound,
  Eye,
  Loader2,
  Trash2,
  Zap,
} from 'lucide-react';
import type { AiConfigStatus, AiProvider } from '../types';
import { api } from '../lib/api';

interface AiSettingsModalProps {
  onClose: () => void;
  onUpdated: (cfg: AiConfigStatus) => void;
  onToast: (type: 'success' | 'info' | 'error', text: string) => void;
}

const PROVIDER_META: Record<
  Exclude<AiProvider, 'local'>,
  {
    name: string;
    badge: string;
    desc: string;
    keyUrl: string;
    keyPrefix: string;
    models: Array<{ value: string; label: string }>;
  }
> = {
  gemini: {
    name: 'Google Gemini',
    badge: 'Recomendado · Gratis sin tarjeta',
    desc: 'Lee hasta 6 imágenes de tu carrusel + Manual de Marca + borrador en español natural.',
    keyUrl: 'https://aistudio.google.com/apikey',
    keyPrefix: 'AIzaSy...',
    models: [
      { value: 'gemini-3.8-flash', label: 'Gemini 3.8 Flash (Visión + Copy · Recomendado)' },
      { value: 'gemini-3.5-flash-lite', label: 'Gemini 3.5 Flash-Lite (Ultra veloz · Menos saturación)' },
      { value: 'gemini-flash-latest', label: 'Gemini Flash Latest (Siempre actualizado)' },
      { value: 'gemini-flash-lite-latest', label: 'Gemini Flash-Lite Latest (Respaldo rápido)' },
    ],
  },
  groq: {
    name: 'Groq (Llama 4 Visión)',
    badge: 'Ultra rápido · Gratis sin tarjeta',
    desc: 'Respuestas en ~1 segundo leyendo imágenes con Llama 4 Scout Vision y cuota gratuita diaria.',
    keyUrl: 'https://console.groq.com/keys',
    keyPrefix: 'gsk_...',
    models: [
      {
        value: 'meta-llama/llama-4-scout-17b-16e-instruct',
        label: 'Llama 4 Scout 17B Vision (Lee imágenes + Copy)',
      },
      {
        value: 'meta-llama/llama-4-maverick-17b-128e-instruct',
        label: 'Llama 4 Maverick 17B Vision (Mayor detalle)',
      },
      { value: 'llama-3.3-70b-versatile', label: 'Llama 3.3 70B (Solo texto)' },
    ],
  },
  openrouter: {
    name: 'OpenRouter (:free)',
    badge: 'Modelos gratuitos · Sin tarjeta',
    desc: 'Acceso unificado a modelos gratuitos con visión (Gemma 3, Qwen VL, Llama Vision).',
    keyUrl: 'https://openrouter.ai/keys',
    keyPrefix: 'sk-or-v1-...',
    models: [
      { value: 'google/gemma-3-27b-it:free', label: 'Gemma 3 27B Vision (:free)' },
      { value: 'qwen/qwen2.5-vl-72b-instruct:free', label: 'Qwen 2.5 VL 72B Vision (:free)' },
      {
        value: 'meta-llama/llama-3.2-11b-vision-instruct:free',
        label: 'Llama 3.2 11B Vision (:free)',
      },
    ],
  },
};

export function AiSettingsModal({ onClose, onUpdated, onToast }: AiSettingsModalProps) {
  const [status, setStatus] = useState<AiConfigStatus | null>(null);
  const [provider, setProvider] = useState<AiProvider>('gemini');
  const [apiKey, setApiKey] = useState('');
  const [model, setModel] = useState('gemini-3.8-flash');
  const [saving, setSaving] = useState(false);
  const [testing, setTesting] = useState(false);

  useEffect(() => {
    api.getAiConfig().then((cfg) => {
      setStatus(cfg);
      const nextProv: Exclude<AiProvider, 'local'> =
        cfg.provider === 'local' ? 'gemini' : cfg.provider;
      setProvider(nextProv);
      const meta = PROVIDER_META[nextProv];
      const valid = meta.models.some((m) => m.value === cfg.model);
      setModel(valid ? cfg.model : meta.models[0].value);
    });
  }, []);

  const handleSelectProvider = (next: Exclude<AiProvider, 'local'>) => {
    setProvider(next);
    setApiKey('');
    setModel(PROVIDER_META[next].models[0].value);
  };

  const hasSavedKeyForCurrent =
    provider === 'gemini'
      ? Boolean(status?.hasGeminiKey)
      : provider === 'groq'
        ? Boolean(status?.hasGroqKey)
        : provider === 'openrouter'
          ? Boolean(status?.hasOpenRouterKey)
          : false;

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const payload: Parameters<typeof api.updateAiConfig>[0] = { provider };
      if (provider === 'gemini') {
        payload.gemini_model = model;
        if (apiKey.trim()) payload.gemini_api_key = apiKey.trim();
      } else if (provider === 'groq') {
        payload.groq_model = model;
        if (apiKey.trim()) payload.groq_api_key = apiKey.trim();
      } else if (provider === 'openrouter') {
        payload.openrouter_model = model;
        if (apiKey.trim()) payload.openrouter_api_key = apiKey.trim();
      }

      const updated = await api.updateAiConfig(payload);
      setStatus(updated);
      setApiKey('');
      onUpdated(updated);
      onToast(
        'success',
        updated.activeEngine !== 'local'
          ? `${PROVIDER_META[updated.activeEngine].name} configurado con lectura de imágenes.`
          : 'Configuración guardada (usando Motor Editorial local).'
      );
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'No se pudo guardar.');
    } finally {
      setSaving(false);
    }
  };

  const handleClearKey = async () => {
    setSaving(true);
    try {
      const payload: Parameters<typeof api.updateAiConfig>[0] = { provider: 'local' };
      if (provider === 'gemini') payload.gemini_api_key = '';
      if (provider === 'groq') payload.groq_api_key = '';
      if (provider === 'openrouter') payload.openrouter_api_key = '';
      const updated = await api.updateAiConfig(payload);
      setStatus(updated);
      setApiKey('');
      onUpdated(updated);
      onToast('info', 'Clave eliminada. Se usará el Motor Editorial local.');
    } finally {
      setSaving(false);
    }
  };

  const handleTest = async () => {
    setTesting(true);
    try {
      const res = await api.testAiConnection();
      onToast('success', res.message);
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Falló la prueba de conexión.');
    } finally {
      setTesting(false);
    }
  };

  const meta = provider !== 'local' ? PROVIDER_META[provider] : PROVIDER_META.gemini;

  return (
    <div
      className="fixed inset-0 z-[60] flex items-center justify-center bg-zinc-950/60 p-4 backdrop-blur-sm"
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="animate-fade-in flex max-h-[92vh] w-full max-w-xl flex-col overflow-hidden rounded-3xl border border-zinc-200/80 bg-white shadow-2xl dark:border-zinc-800 dark:bg-[#111318]"
      >
        <div className="flex items-center justify-between border-b border-zinc-200/80 px-6 py-4 dark:border-zinc-800">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-zinc-900 text-white dark:bg-white dark:text-zinc-900">
              <Feather className="h-4 w-4" />
            </div>
            <div>
              <h2 className="font-display text-base font-bold text-zinc-900 dark:text-zinc-100">
                Motor de Redacción (APIs Gratuitas con Visión)
              </h2>
              <p className="text-xs text-zinc-500 dark:text-zinc-400">
                Lee Manual de Marca + imágenes del carrusel + tu borrador para escribir el copy
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-xl p-2 text-zinc-400 hover:bg-zinc-100 hover:text-zinc-900 dark:hover:bg-zinc-800 dark:hover:text-zinc-100"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <form onSubmit={handleSave} className="flex flex-1 flex-col overflow-hidden">
          <div className="flex-1 space-y-5 overflow-y-auto p-6">
            {/* Active status pill */}
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-zinc-200/80 bg-zinc-50/80 px-4 py-3 dark:border-zinc-800 dark:bg-zinc-900/60">
              <div className="flex items-center gap-2">
                <span
                  className={`h-2 w-2 rounded-full ${
                    status && status.activeEngine !== 'local' ? 'bg-emerald-500' : 'bg-amber-500'
                  }`}
                />
                <span className="text-xs font-semibold text-zinc-800 dark:text-zinc-200">
                  {status && status.activeEngine !== 'local'
                    ? `Conectado: ${PROVIDER_META[status.activeEngine].name} (${status.model})`
                    : 'Modo actual: Motor Editorial local (sin clave)'}
                </span>
              </div>
              {status && status.activeEngine !== 'local' && (
                <button
                  type="button"
                  disabled={testing}
                  onClick={handleTest}
                  className="btn-tactile inline-flex items-center gap-1.5 rounded-lg border border-zinc-200 bg-white px-2.5 py-1 text-[11px] font-semibold text-zinc-700 hover:border-zinc-300 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-200"
                >
                  {testing ? (
                    <Loader2 className="h-3 w-3 animate-spin" />
                  ) : (
                    <Zap className="h-3 w-3 text-emerald-500" />
                  )}
                  Probar conexión
                </button>
              )}
            </div>

            {/* Provider selector cards (3 free APIs) */}
            <div>
              <label className="mb-2 block text-xs font-semibold text-zinc-700 dark:text-zinc-300">
                Elige tu API gratuita con lectura de imágenes
              </label>
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                {(['gemini', 'groq', 'openrouter'] as const).map((key) => {
                  const item = PROVIDER_META[key];
                  const active = provider === key;
                  const configured =
                    key === 'gemini'
                      ? status?.hasGeminiKey
                      : key === 'groq'
                        ? status?.hasGroqKey
                        : status?.hasOpenRouterKey;

                  return (
                    <button
                      key={key}
                      type="button"
                      onClick={() => handleSelectProvider(key)}
                      className={`btn-tactile rounded-2xl border p-3 text-left ${
                        active
                          ? 'border-zinc-900 bg-zinc-50 ring-1 ring-zinc-900 dark:border-white dark:bg-zinc-900 dark:ring-white'
                          : 'border-zinc-200/80 bg-white hover:border-zinc-300 dark:border-zinc-800 dark:bg-zinc-900/40'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-1">
                        <span className="text-xs font-bold text-zinc-900 dark:text-zinc-100">
                          {item.name}
                        </span>
                        {configured && <CheckCircle2 className="h-3.5 w-3.5 text-emerald-500" />}
                      </div>
                      <p className="mt-1 text-[10.5px] leading-snug text-zinc-500 dark:text-zinc-400">
                        {item.badge}
                      </p>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Instructions for selected free provider */}
            <div className="space-y-2 rounded-2xl border border-zinc-200/80 bg-zinc-50/70 p-4 dark:border-zinc-800 dark:bg-zinc-900/50">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1.5 text-xs font-bold text-zinc-900 dark:text-zinc-100">
                  <Eye className="h-3.5 w-3.5 text-zinc-500" />
                  {meta.name} · Visión + Manual de Marca
                </span>
                <a
                  href={meta.keyUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="btn-tactile inline-flex items-center gap-1 rounded-lg bg-zinc-900 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-zinc-800 dark:bg-white dark:text-zinc-900"
                >
                  Obtener clave gratis
                  <ExternalLink className="h-3 w-3" />
                </a>
              </div>
              <p className="text-xs leading-relaxed text-zinc-600 dark:text-zinc-400">
                {meta.desc} Crea tu clave gratuita en 30 segundos (sin tarjeta de crédito) y pégala abajo.
              </p>
            </div>

            {/* Key input + model select */}
            <div className="space-y-3.5">
              <div>
                <label className="mb-1.5 flex items-center gap-1.5 text-xs font-semibold text-zinc-700 dark:text-zinc-300">
                  <KeyRound className="h-3.5 w-3.5 text-zinc-400" />
                  API Key gratuita de {meta.name}
                </label>
                <input
                  type="password"
                  value={apiKey}
                  onChange={(e) => setApiKey(e.target.value)}
                  placeholder={
                    hasSavedKeyForCurrent
                      ? 'Clave guardada en SQLite — pega otra solo si quieres reemplazarla'
                      : `Pega tu clave (${meta.keyPrefix})`
                  }
                  className="w-full rounded-xl border border-zinc-200 bg-white px-3.5 py-2.5 font-mono-num text-xs text-zinc-900 outline-none focus:border-zinc-900 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-100 dark:focus:border-white"
                />
              </div>

              <div>
                <label className="mb-1.5 block text-xs font-semibold text-zinc-700 dark:text-zinc-300">
                  Modelo gratuito
                </label>
                <select
                  value={model}
                  onChange={(e) => setModel(e.target.value)}
                  className="w-full rounded-xl border border-zinc-200 bg-white px-3 py-2 text-xs font-medium text-zinc-900 outline-none dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-100"
                >
                  {meta.models.map((m) => (
                    <option key={m.value} value={m.value}>
                      {m.label}
                    </option>
                  ))}
                </select>
              </div>
            </div>
          </div>

          <div className="flex items-center justify-between border-t border-zinc-200/80 bg-zinc-50/70 px-6 py-4 dark:border-zinc-800 dark:bg-zinc-950/60">
            <div>
              {hasSavedKeyForCurrent && (
                <button
                  type="button"
                  disabled={saving}
                  onClick={handleClearKey}
                  className="inline-flex items-center gap-1.5 rounded-xl px-3 py-2 text-xs font-semibold text-rose-600 hover:bg-rose-50 dark:text-rose-400 dark:hover:bg-rose-500/15"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  Desconectar clave
                </button>
              )}
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={onClose}
                className="rounded-xl border border-zinc-200 bg-white px-4 py-2 text-xs font-semibold text-zinc-700 hover:bg-zinc-100 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-300"
              >
                Cerrar
              </button>
              <button
                type="submit"
                disabled={saving}
                className="btn-tactile inline-flex items-center gap-2 rounded-xl bg-zinc-900 px-5 py-2 text-xs font-semibold text-white hover:bg-zinc-800 disabled:opacity-50 dark:bg-white dark:text-zinc-900 dark:hover:bg-zinc-200"
              >
                {saving && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                Guardar y activar
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
}
