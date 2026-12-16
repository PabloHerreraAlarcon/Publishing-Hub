import type { Env } from './types';
import { decryptSecret } from './crypto';

const META_GRAPH_BASE = 'https://graph.facebook.com/v27.0';

export interface SocialInboxReply {
  id: string;
  author_name: string;
  message: string;
  created_at: string;
}

export interface SocialInboxItem {
  id: string;
  platform: 'facebook' | 'instagram';
  post_id: string;
  post_caption: string;
  post_thumbnail: string;
  post_permalink: string;
  author_name: string;
  message: string;
  created_at: string;
  replied: boolean;
  replies: SocialInboxReply[];
}

export interface SocialInboxPayload {
  client_id: string;
  synced_at: string;
  connected_platforms: Array<'facebook' | 'instagram'>;
  items: SocialInboxItem[];
  warnings: string[];
}

async function metaRequest<T>(
  path: string,
  method: 'GET' | 'POST',
  params: Record<string, string>
): Promise<T> {
  const url = new URL(`${META_GRAPH_BASE}${path}`);
  let body: URLSearchParams | undefined;

  if (method === 'GET') {
    for (const [k, v] of Object.entries(params)) {
      url.searchParams.set(k, v);
    }
  } else {
    body = new URLSearchParams();
    for (const [k, v] of Object.entries(params)) {
      body.set(k, v);
    }
  }

  const res = await fetch(url.toString(), {
    method,
    headers: body ? { 'Content-Type': 'application/x-www-form-urlencoded' } : undefined,
    body: body ? body.toString() : undefined,
  });

  const data = (await res.json().catch(() => ({}))) as {
    error?: { message?: string; error_user_msg?: string };
  };

  if (!res.ok || data.error) {
    throw new Error(
      data.error?.error_user_msg || data.error?.message || `Meta API HTTP ${res.status}`
    );
  }
  return data as T;
}

export async function fetchSocialInbox(
  env: Env,
  clientId: string
): Promise<SocialInboxPayload> {
  const { results: accountRows } = await env.DB.prepare(
    `SELECT * FROM client_social_accounts WHERE client_id = ? AND platform IN ('facebook', 'instagram')`
  )
    .bind(clientId)
    .all<Record<string, unknown>>();

  const connectedPlatforms: Array<'facebook' | 'instagram'> = [];
  const items: SocialInboxItem[] = [];
  const warnings: string[] = [];

  for (const row of accountRows ?? []) {
    const platform = String(row.platform) as 'facebook' | 'instagram';
    connectedPlatforms.push(platform);
    const externalId = String(row.external_account_id);
    const accountName = String(row.account_name || '').toLowerCase();
    const accountHandle = String(row.account_handle || '').replace(/^@/, '').toLowerCase();

    let token = '';
    try {
      token = await decryptSecret(env, String(row.access_token_enc));
    } catch {
      warnings.push(`Token inválido en ${platform}. Reconecta la cuenta en Configurar → RRSS.`);
      continue;
    }

    if (platform === 'facebook') {
      try {
        const res = await metaRequest<{
          data?: Array<{
            id: string;
            message?: string;
            permalink_url?: string;
            full_picture?: string;
            comments?: {
              data?: Array<{
                id: string;
                message?: string;
                created_time?: string;
                from?: { id?: string; name?: string };
                comments?: {
                  data?: Array<{
                    id: string;
                    message?: string;
                    created_time?: string;
                    from?: { id?: string; name?: string };
                  }>;
                };
              }>;
            };
          }>;
        }>(`/${encodeURIComponent(externalId)}/posts`, 'GET', {
          fields:
            'id,message,permalink_url,full_picture,comments.limit(20){id,message,created_time,from,comments.limit(10){id,message,created_time,from}}',
          limit: '20',
          access_token: token,
        });

        for (const post of res.data ?? []) {
          for (const c of post.comments?.data ?? []) {
            if (!c.message?.trim()) continue;
            const replies: SocialInboxReply[] = (c.comments?.data ?? [])
              .filter((r) => Boolean(r.message?.trim()))
              .map((r) => ({
                id: r.id,
                author_name: r.from?.name || 'Página',
                message: r.message || '',
                created_at: r.created_time || '',
              }));

            const repliedByPage = replies.some(
              (r) =>
                (accountName && r.author_name.toLowerCase() === accountName) ||
                r.author_name === 'Página'
            );

            items.push({
              id: c.id,
              platform: 'facebook',
              post_id: post.id,
              post_caption: (post.message || 'Publicación en Facebook').trim(),
              post_thumbnail: post.full_picture || '',
              post_permalink: post.permalink_url || `https://www.facebook.com/${post.id}`,
              author_name: c.from?.name || 'Usuario de Facebook',
              message: c.message.trim(),
              created_at: c.created_time || '',
              replied: repliedByPage || replies.length > 0,
              replies,
            });
          }
        }
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Error leyendo comentarios de Facebook.';
        warnings.push(`Facebook: ${msg.slice(0, 160)}`);
      }
    }

    if (platform === 'instagram') {
      try {
        const res = await metaRequest<{
          data?: Array<{
            id: string;
            caption?: string;
            media_url?: string;
            thumbnail_url?: string;
            permalink?: string;
            comments?: {
              data?: Array<{
                id: string;
                text?: string;
                timestamp?: string;
                username?: string;
                replies?: {
                  data?: Array<{
                    id: string;
                    text?: string;
                    timestamp?: string;
                    username?: string;
                  }>;
                };
              }>;
            };
          }>;
        }>(`/${encodeURIComponent(externalId)}/media`, 'GET', {
          fields:
            'id,caption,media_url,thumbnail_url,permalink,comments.limit(20){id,text,timestamp,username,replies.limit(10){id,text,timestamp,username}}',
          limit: '20',
          access_token: token,
        });

        for (const media of res.data ?? []) {
          for (const c of media.comments?.data ?? []) {
            if (!c.text?.trim()) continue;
            const replies: SocialInboxReply[] = (c.replies?.data ?? [])
              .filter((r) => Boolean(r.text?.trim()))
              .map((r) => ({
                id: r.id,
                author_name: r.username ? `@${r.username}` : 'Instagram',
                message: r.text || '',
                created_at: r.timestamp || '',
              }));

            const repliedByBrand = replies.some(
              (r) =>
                accountHandle && r.author_name.replace(/^@/, '').toLowerCase() === accountHandle
            );

            items.push({
              id: c.id,
              platform: 'instagram',
              post_id: media.id,
              post_caption: (media.caption || 'Publicación en Instagram').trim(),
              post_thumbnail: media.thumbnail_url || media.media_url || '',
              post_permalink: media.permalink || '',
              author_name: c.username ? `@${c.username}` : 'Usuario de Instagram',
              message: c.text.trim(),
              created_at: c.timestamp || '',
              replied: repliedByBrand || replies.length > 0,
              replies,
            });
          }
        }
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Error leyendo comentarios de Instagram.';
        warnings.push(`Instagram: ${msg.slice(0, 160)}`);
      }
    }
  }

  items.sort((a, b) => (b.created_at || '').localeCompare(a.created_at || ''));

  return {
    client_id: clientId,
    synced_at: new Date().toISOString(),
    connected_platforms: connectedPlatforms,
    items,
    warnings,
  };
}

export async function replyToSocialComment(
  env: Env,
  clientId: string,
  opts: { platform: 'facebook' | 'instagram'; commentId: string; message: string }
): Promise<{ id: string }> {
  const cleanMsg = opts.message.trim();
  if (!cleanMsg) throw new Error('Escribe una respuesta antes de enviar.');

  const row = await env.DB.prepare(
    `SELECT access_token_enc FROM client_social_accounts WHERE client_id = ? AND platform = ?`
  )
    .bind(clientId, opts.platform)
    .first<{ access_token_enc: string }>();

  if (!row) {
    throw new Error(`No hay cuenta de ${opts.platform} conectada para esta empresa.`);
  }

  const token = await decryptSecret(env, row.access_token_enc);

  if (opts.platform === 'facebook') {
    const res = await metaRequest<{ id: string }>(
      `/${encodeURIComponent(opts.commentId)}/comments`,
      'POST',
      { message: cleanMsg, access_token: token }
    );
    return { id: res.id };
  }

  const res = await metaRequest<{ id: string }>(
    `/${encodeURIComponent(opts.commentId)}/replies`,
    'POST',
    { message: cleanMsg, access_token: token }
  );
  return { id: res.id };
}

export async function suggestReplyWithBrandVoice(opts: {
  geminiKey?: string;
  geminiModel?: string;
  brandName: string;
  brandVoice: string;
  services: string;
  defaultCta: string;
  brandRules: string;
  platform: 'facebook' | 'instagram';
  postCaption: string;
  authorName: string;
  commentMessage: string;
}): Promise<string> {
  const fallback = `¡Hola ${opts.authorName.replace(/^@/, '')}! Muchas gracias por escribirnos. ${
    opts.defaultCta
      ? opts.defaultCta
      : `Con gusto te ayudamos por mensaje directo con más detalles sobre ${opts.brandName}.`
  }`;

  if (!opts.geminiKey) return fallback;

  const prompt = [
    `Eres el Community Manager de "${opts.brandName}" en Chile.`,
    opts.brandVoice ? `Tono de voz: ${opts.brandVoice}.` : '',
    opts.services ? `Servicios: ${opts.services}.` : '',
    opts.defaultCta ? `CTA habitual: ${opts.defaultCta}.` : '',
    opts.brandRules ? `Reglas de marca: ${opts.brandRules}.` : '',
    `Red social: ${opts.platform}.`,
    `Publicación original: "${opts.postCaption.slice(0, 300)}"`,
    `Comentario de ${opts.authorName}: "${opts.commentMessage.slice(0, 400)}"`,
    `Redacta UNA sola respuesta breve (1 a 2 frases), cálida, natural en español de Chile, sin comillas ni prefijos, lista para publicar.`,
  ]
    .filter(Boolean)
    .join('\n');

  const models = Array.from(
    new Set([opts.geminiModel || 'gemini-3.8-flash', 'gemini-3.8-flash', 'gemini-flash-latest'])
  );

  for (const model of models) {
    try {
      const res = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(opts.geminiKey)}`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            contents: [{ role: 'user', parts: [{ text: prompt }] }],
            generationConfig: { temperature: 0.65, maxOutputTokens: 180 },
          }),
        }
      );
      if (!res.ok) continue;
      const json = (await res.json()) as {
        candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
      };
      const text = json.candidates?.[0]?.content?.parts?.[0]?.text?.trim();
      if (text) return text.replace(/^["'«]|["'»]$/g, '').trim();
    } catch {
      // try next fallback model
    }
  }

  return fallback;
}
