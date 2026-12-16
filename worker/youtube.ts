import type { Env } from './types';
import { decryptSecret } from './crypto';

const YOUTUBE_API_BASE = 'https://www.googleapis.com/youtube/v3';
const YOUTUBE_UPLOAD_BASE = 'https://www.googleapis.com/upload/youtube/v3';
const GOOGLE_TOKEN_URL = 'https://oauth2.googleapis.com/token';

export interface YouTubeDiscoveredChannel {
  channel_id: string;
  title: string;
  handle: string;
  subscribers: number;
}

export async function getGoogleOAuthCredentials(
  env: Env
): Promise<{ clientId: string; clientSecret: string } | null> {
  const [idRow, secRow] = await Promise.all([
    env.DB.prepare(`SELECT value FROM app_settings WHERE key = 'google_client_id'`).first<{
      value: string;
    }>(),
    env.DB.prepare(`SELECT value FROM app_settings WHERE key = 'google_client_secret_enc'`).first<{
      value: string;
    }>(),
  ]);
  const clientId = (idRow?.value || '').trim();
  const secEnc = (secRow?.value || '').trim();
  if (!clientId || !secEnc) return null;
  const clientSecret = await decryptSecret(env, secEnc);
  return { clientId, clientSecret };
}

const YOUTUBE_OAUTH_SCOPES = [
  'https://www.googleapis.com/auth/youtube.upload',
  'https://www.googleapis.com/auth/youtube.readonly',
].join(' ');

export function buildYouTubeOAuthUrl(opts: {
  clientId: string;
  redirectUri: string;
  state: string;
}): string {
  const params = new URLSearchParams({
    client_id: opts.clientId,
    redirect_uri: opts.redirectUri,
    response_type: 'code',
    scope: YOUTUBE_OAUTH_SCOPES,
    access_type: 'offline',
    include_granted_scopes: 'true',
    prompt: 'consent select_account',
    state: opts.state,
  });
  return `https://accounts.google.com/o/oauth2/v2/auth?${params.toString()}`;
}

export async function exchangeYouTubeOAuthCode(opts: {
  env: Env;
  code: string;
  redirectUri: string;
}): Promise<{
  channel: YouTubeDiscoveredChannel;
  tokenToStore: string;
  hasRefreshToken: boolean;
}> {
  const creds = await getGoogleOAuthCredentials(opts.env);
  if (!creds) {
    throw new Error('Google OAuth no está configurado en PH Studio.');
  }

  const body = new URLSearchParams({
    code: opts.code,
    client_id: creds.clientId,
    client_secret: creds.clientSecret,
    redirect_uri: opts.redirectUri,
    grant_type: 'authorization_code',
  });

  const tokenRes = await fetch(GOOGLE_TOKEN_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: body.toString(),
  });
  const tokenData = (await tokenRes.json().catch(() => ({}))) as {
    access_token?: string;
    refresh_token?: string;
    error_description?: string;
    error?: string;
  };

  if (!tokenRes.ok || !tokenData.access_token) {
    throw new Error(
      tokenData.error_description ||
        tokenData.error ||
        `Google OAuth respondió HTTP ${tokenRes.status}`
    );
  }

  const chRes = await fetch(`${YOUTUBE_API_BASE}/channels?part=snippet,statistics&mine=true`, {
    headers: { Authorization: `Bearer ${tokenData.access_token}` },
  });
  const chData = (await chRes.json().catch(() => ({}))) as {
    items?: Array<{
      id: string;
      snippet?: { title?: string; customUrl?: string };
      statistics?: { subscriberCount?: string };
    }>;
    error?: { message?: string };
  };

  if (!chRes.ok || chData.error) {
    throw new Error(chData.error?.message || `YouTube API respondió HTTP ${chRes.status}`);
  }

  const first = chData.items?.[0];
  if (!first) {
    throw new Error(
      'Esta cuenta de Google no tiene un canal de YouTube creado todavía. Crea el canal en YouTube Studio e inténtalo de nuevo.'
    );
  }

  return {
    channel: {
      channel_id: first.id,
      title: first.snippet?.title || `Canal ${first.id}`,
      handle: first.snippet?.customUrl || '',
      subscribers: Number(first.statistics?.subscriberCount ?? 0),
    },
    tokenToStore: tokenData.refresh_token || tokenData.access_token,
    hasRefreshToken: Boolean(tokenData.refresh_token),
  };
}

/**
 * Resolves a stored token (either a Google Refresh Token `1//...` or direct Access Token `ya29...`)
 * into a fresh short-lived Google OAuth Access Token.
 */
export async function resolveYouTubeAccessToken(env: Env, storedToken: string): Promise<string> {
  const clean = storedToken.trim();
  if (!clean) throw new Error('Token de YouTube vacío.');

  // If it looks like a Google Refresh Token (starts with 1//), exchange it using saved Google OAuth credentials
  if (clean.startsWith('1//')) {
    const creds = await getGoogleOAuthCredentials(env);
    if (!creds) {
      throw new Error(
        'Configura primero tu Google Client ID y Client Secret en Configurar → RRSS → Activar Refresh Token de Google.'
      );
    }
    const body = new URLSearchParams({
      client_id: creds.clientId,
      client_secret: creds.clientSecret,
      refresh_token: clean,
      grant_type: 'refresh_token',
    });
    const res = await fetch(GOOGLE_TOKEN_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: body.toString(),
    });
    const data = (await res.json().catch(() => ({}))) as {
      access_token?: string;
      error_description?: string;
      error?: string;
    };
    if (!res.ok || !data.access_token) {
      throw new Error(
        data.error_description || data.error || `Google OAuth respondió HTTP ${res.status}`
      );
    }
    return data.access_token;
  }

  return clean;
}

export async function discoverYouTubeChannels(
  env: Env,
  rawToken: string
): Promise<{ channels: YouTubeDiscoveredChannel[]; used_refresh_token: boolean }> {
  const usedRefresh = rawToken.trim().startsWith('1//');
  const accessToken = await resolveYouTubeAccessToken(env, rawToken);

  const res = await fetch(`${YOUTUBE_API_BASE}/channels?part=snippet,statistics&mine=true`, {
    headers: { Authorization: `Bearer ${accessToken}` },
  });
  const data = (await res.json().catch(() => ({}))) as {
    items?: Array<{
      id: string;
      snippet?: { title?: string; customUrl?: string };
      statistics?: { subscriberCount?: string };
    }>;
    error?: { message?: string };
  };

  if (!res.ok || data.error) {
    throw new Error(data.error?.message || `YouTube API respondió HTTP ${res.status}`);
  }

  const channels: YouTubeDiscoveredChannel[] = (data.items ?? []).map((ch) => ({
    channel_id: ch.id,
    title: ch.snippet?.title || `Canal ${ch.id}`,
    handle: ch.snippet?.customUrl || '',
    subscribers: Number(ch.statistics?.subscriberCount ?? 0),
  }));

  return { channels, used_refresh_token: usedRefresh };
}

export async function testYouTubeConnection(
  env: Env,
  storedToken: string,
  channelId: string
): Promise<{ ok: boolean; label: string }> {
  const accessToken = await resolveYouTubeAccessToken(env, storedToken);
  const res = await fetch(
    `${YOUTUBE_API_BASE}/channels?part=snippet&id=${encodeURIComponent(channelId)}`,
    { headers: { Authorization: `Bearer ${accessToken}` } }
  );
  const data = (await res.json().catch(() => ({}))) as {
    items?: Array<{ snippet?: { title?: string; customUrl?: string } }>;
    error?: { message?: string };
  };
  if (!res.ok || data.error) {
    throw new Error(data.error?.message || `YouTube API respondió HTTP ${res.status}`);
  }
  const ch = data.items?.[0];
  return {
    ok: true,
    label: ch?.snippet?.customUrl || ch?.snippet?.title || channelId,
  };
}

/**
 * Publishes a Video / Short to YouTube using Resumable Upload directly from private R2 bytes.
 */
export async function publishToYouTube(opts: {
  env: Env;
  storedToken: string;
  title: string;
  description: string;
  rawMediaUrls: string[];
  signedMediaUrls: string[];
}): Promise<{ external_post_id: string; permalink: string }> {
  const videoIdx = opts.rawMediaUrls.findIndex((u) => {
    const clean = u.split('?')[0].toLowerCase();
    return clean.endsWith('.mp4') || clean.endsWith('.mov') || clean.endsWith('.webm');
  });

  if (videoIdx < 0) {
    throw new Error(
      'YouTube requiere un archivo de video (.mp4, .mov o .webm) para publicar Shorts o videos.'
    );
  }

  const accessToken = await resolveYouTubeAccessToken(opts.env, opts.storedToken);
  const rawUrl = opts.rawMediaUrls[videoIdx];
  const signedUrl = opts.signedMediaUrls[videoIdx];

  // Read binary video bytes directly from private R2 bucket (zero egress!)
  let bytes: Uint8Array;
  let contentType = 'video/mp4';
  if (rawUrl.startsWith('/uploads/')) {
    const key = decodeURIComponent(rawUrl.replace(/^\/uploads\//, '').split('?')[0]);
    const obj = await opts.env.MEDIA.get(key);
    if (!obj) throw new Error('Archivo de video no encontrado en almacenamiento.');
    bytes = new Uint8Array(await obj.arrayBuffer());
    contentType = obj.httpMetadata?.contentType || 'video/mp4';
  } else {
    const dl = await fetch(signedUrl);
    if (!dl.ok) throw new Error(`No se pudo descargar el video (HTTP ${dl.status}).`);
    bytes = new Uint8Array(await dl.arrayBuffer());
    contentType = dl.headers.get('content-type') || 'video/mp4';
  }

  const metadata = {
    snippet: {
      title: (opts.title || 'Nuevo video').slice(0, 95),
      description: opts.description.slice(0, 4900),
      categoryId: '22', // People & Blogs
    },
    status: {
      privacyStatus: 'public',
      selfDeclaredMadeForKids: false,
    },
  };

  // Step 1: Initialize Resumable Upload
  const initRes = await fetch(
    `${YOUTUBE_UPLOAD_BASE}/videos?uploadType=resumable&part=snippet,status`,
    {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json; charset=UTF-8',
        'X-Upload-Content-Length': String(bytes.byteLength),
        'X-Upload-Content-Type': contentType,
      },
      body: JSON.stringify(metadata),
    }
  );

  if (!initRes.ok) {
    const errText = await initRes.text().catch(() => '');
    throw new Error(`YouTube rechazó el inicio de carga (HTTP ${initRes.status}): ${errText.slice(0, 180)}`);
  }

  const uploadUrl = initRes.headers.get('location') || initRes.headers.get('Location');
  if (!uploadUrl) {
    throw new Error('YouTube no devolvió la URL de carga resumible.');
  }

  // Step 2: Upload raw video bytes
  const putRes = await fetch(uploadUrl, {
    method: 'PUT',
    headers: {
      'Content-Type': contentType,
      'Content-Length': String(bytes.byteLength),
    },
    body: bytes,
  });

  const uploaded = (await putRes.json().catch(() => ({}))) as {
    id?: string;
    error?: { message?: string };
  };
  if (!putRes.ok || !uploaded.id) {
    throw new Error(
      uploaded.error?.message || `YouTube rechazó el archivo de video (HTTP ${putRes.status}).`
    );
  }

  return {
    external_post_id: uploaded.id,
    permalink: `https://www.youtube.com/watch?v=${uploaded.id}`,
  };
}
