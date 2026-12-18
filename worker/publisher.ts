import type { Env } from './types';
import { buildSignedMediaUrl, decryptSecret } from './crypto';
import { randomHex } from './auth';
import { publishToYouTube, testYouTubeConnection } from './youtube';

const META_GRAPH_VERSION = 'v27.0';
const META_GRAPH_BASE = `https://graph.facebook.com/${META_GRAPH_VERSION}`;
const LINKEDIN_API_BASE = 'https://api.linkedin.com';

/**
 * Returns an always-active LinkedIn REST API version (previous month in YYYYMM format)
 * so LinkedIn's 12-month version sunset never breaks publishing.
 */
function getLinkedInVersion(): string {
  const d = new Date();
  d.setUTCDate(1);
  d.setUTCMonth(d.getUTCMonth() - 1);
  const y = d.getUTCFullYear();
  const m = String(d.getUTCMonth() + 1).padStart(2, '0');
  return `${y}${m}`;
}

export interface MetaDiscoveredPage {
  page_id: string;
  page_name: string;
  page_access_token: string;
  instagram_id: string;
  instagram_username: string;
  instagram_name: string;
}

export interface LinkedInDiscoveredAccount {
  urn: string;
  type: 'person' | 'organization';
  name: string;
  handle: string;
}

export interface PublishPlatformOutcome {
  platform: string;
  status: 'published' | 'failed' | 'skipped';
  external_post_id?: string;
  permalink?: string;
  error_message?: string;
}

/**
 * Returns the exact current date (YYYY-MM-DD) and time (HH:MM) in Chile (America/Santiago),
 * automatically handling Chile's summer/winter DST transitions.
 */
export function getChileNow(now = new Date()): { date: string; time: string } {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Santiago',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).formatToParts(now);

  const get = (type: string) => parts.find((p) => p.type === type)?.value || '00';
  const hour = get('hour') === '24' ? '00' : get('hour');
  return {
    date: `${get('year')}-${get('month')}-${get('day')}`,
    time: `${hour}:${get('minute')}`,
  };
}

function isVideoMedia(url: string): boolean {
  const clean = url.split('?')[0].toLowerCase();
  return clean.endsWith('.mp4') || clean.endsWith('.mov') || clean.endsWith('.webm');
}

function isUnsupportedMetaImage(url: string): boolean {
  const clean = url.split('?')[0].toLowerCase();
  return clean.endsWith('.svg');
}

function buildFullCaption(copy: string, hashtags: string): string {
  return [copy.trim(), hashtags.trim()].filter(Boolean).join('\n\n');
}

async function metaGraphRequest<T = Record<string, unknown>>(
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
    error?: { message?: string; error_user_msg?: string; code?: number };
  };

  if (!res.ok || data.error) {
    const msg =
      data.error?.error_user_msg ||
      data.error?.message ||
      `Meta Graph API respondió HTTP ${res.status}`;
    throw new Error(msg);
  }

  return data as T;
}

/**
 * Exchanges a short-lived Meta User Access Token (~1h) for a 60-day Long-Lived User Token.
 * Subsequent calls to /me/accounts with that Long-Lived User Token return NEVER-EXPIRING Page Access Tokens.
 */
export async function exchangeMetaLongLivedToken(
  shortLivedToken: string,
  appId: string,
  appSecret: string
): Promise<string> {
  const res = await metaGraphRequest<{ access_token?: string }>('/oauth/access_token', 'GET', {
    grant_type: 'fb_exchange_token',
    client_id: appId.trim(),
    client_secret: appSecret.trim(),
    fb_exchange_token: shortLivedToken.trim(),
  });
  if (!res.access_token) {
    throw new Error('Meta no devolvió un token extendido.');
  }
  return res.access_token;
}

/**
 * Discovers Facebook Pages + linked Instagram Business accounts accessible by a Meta User Token,
 * System User Token, or direct Page Access Token.
 */
export async function discoverMetaAccounts(accessToken: string): Promise<MetaDiscoveredPage[]> {
  const cleanToken = accessToken.trim();
  if (!cleanToken) throw new Error('Ingresa un token de Meta válido.');

  const pages: MetaDiscoveredPage[] = [];

  // 1. Try /me/accounts (works for User Tokens & Business System User Tokens)
  try {
    const res = await metaGraphRequest<{
      data?: Array<{
        id: string;
        name: string;
        access_token?: string;
        instagram_business_account?: { id: string; username?: string; name?: string };
      }>;
    }>('/me/accounts', 'GET', {
      fields: 'id,name,access_token,instagram_business_account{id,username,name}',
      limit: '50',
      access_token: cleanToken,
    });

    for (const item of res.data ?? []) {
      pages.push({
        page_id: item.id,
        page_name: item.name || `Página ${item.id}`,
        page_access_token: item.access_token || cleanToken,
        instagram_id: item.instagram_business_account?.id || '',
        instagram_username: item.instagram_business_account?.username || '',
        instagram_name: item.instagram_business_account?.name || '',
      });
    }
  } catch {
    // May be a direct Page Access Token where /me/accounts isn't applicable — fall through
  }

  // 2. If empty, try /me directly (works for direct Page Access Tokens)
  if (pages.length === 0) {
    const me = await metaGraphRequest<{
      id: string;
      name?: string;
      username?: string;
      instagram_business_account?: { id: string; username?: string; name?: string };
    }>('/me', 'GET', {
      fields: 'id,name,instagram_business_account{id,username,name}',
      access_token: cleanToken,
    });

    if (me.id) {
      pages.push({
        page_id: me.id,
        page_name: me.name || `Página ${me.id}`,
        page_access_token: cleanToken,
        instagram_id: me.instagram_business_account?.id || '',
        instagram_username: me.instagram_business_account?.username || '',
        instagram_name: me.instagram_business_account?.name || '',
      });
    }
  }

  // 3. Fallback per page: query /{page_id} directly with its Page Access Token
  //    checking both instagram_business_account and connected_instagram_account.
  await Promise.all(
    pages.map(async (page) => {
      if (page.instagram_id) return;
      try {
        const detail = await metaGraphRequest<{
          instagram_business_account?: { id: string; username?: string; name?: string };
          connected_instagram_account?: { id: string; username?: string; name?: string };
        }>(`/${encodeURIComponent(page.page_id)}`, 'GET', {
          fields:
            'instagram_business_account{id,username,name},connected_instagram_account{id,username,name}',
          access_token: page.page_access_token,
        });
        const ig = detail.instagram_business_account || detail.connected_instagram_account;
        if (ig?.id) {
          page.instagram_id = ig.id;
          page.instagram_username = ig.username || '';
          page.instagram_name = ig.name || '';
        }
      } catch {
        // Ignore individual page IG lookup failures so Facebook discovery still succeeds
      }
    })
  );

  return pages;
}

export async function testSocialConnection(
  platform: string,
  externalAccountId: string,
  accessToken: string,
  env?: Env
): Promise<{ ok: boolean; label: string }> {
  if (platform === 'youtube' && env) {
    return testYouTubeConnection(env, accessToken, externalAccountId);
  }
  if (platform === 'facebook') {
    const res = await metaGraphRequest<{ id: string; name?: string }>(
      `/${encodeURIComponent(externalAccountId)}`,
      'GET',
      { fields: 'id,name', access_token: accessToken }
    );
    return { ok: true, label: res.name || res.id };
  }

  if (platform === 'instagram') {
    const res = await metaGraphRequest<{ id: string; username?: string; name?: string }>(
      `/${encodeURIComponent(externalAccountId)}`,
      'GET',
      { fields: 'id,username,name', access_token: accessToken }
    );
    return { ok: true, label: res.username ? `@${res.username}` : res.name || res.id };
  }

  if (platform === 'linkedin') {
    const urn = normalizeLinkedInUrn(externalAccountId);
    if (urn.startsWith('urn:li:organization:')) {
      const orgId = urn.replace('urn:li:organization:', '');
      try {
        const org = await linkedInRequest<{ localizedName?: string; vanityName?: string }>(
          `/rest/organizations/${encodeURIComponent(orgId)}`,
          'GET',
          accessToken
        );
        return {
          ok: true,
          label: org.localizedName || (org.vanityName ? `@${org.vanityName}` : urn),
        };
      } catch {
        // Fallback: verify token via /v2/userinfo if r_organization_admin isn't on the token
        const me = await linkedInRequest<{ name?: string; sub?: string }>(
          '/v2/userinfo',
          'GET',
          accessToken,
          undefined,
          false
        );
        if (me.sub || me.name) {
          return { ok: true, label: `${urn} (${me.name || 'token válido'})` };
        }
        throw new Error('No se pudo validar el token de LinkedIn para esta organización.');
      }
    }

    const me = await linkedInRequest<{ name?: string; given_name?: string; sub?: string }>(
      '/v2/userinfo',
      'GET',
      accessToken,
      undefined,
      false
    );
    return { ok: true, label: me.name || me.given_name || urn };
  }

  throw new Error(`La prueba automática aún no está habilitada para ${platform}.`);
}

function normalizeLinkedInUrn(rawId: string): string {
  const clean = rawId.trim();
  if (clean.startsWith('urn:li:')) return clean;
  if (/^\d+$/.test(clean)) return `urn:li:organization:${clean}`;
  return `urn:li:person:${clean}`;
}

async function linkedInRequest<T = Record<string, unknown>>(
  path: string,
  method: 'GET' | 'POST',
  accessToken: string,
  jsonBody?: Record<string, unknown>,
  useRestHeaders = true
): Promise<T & { _restliId?: string }> {
  const headers: Record<string, string> = {
    Authorization: `Bearer ${accessToken}`,
  };
  if (useRestHeaders) {
    headers['Linkedin-Version'] = getLinkedInVersion();
    headers['X-Restli-Protocol-Version'] = '2.0.0';
  }
  if (jsonBody !== undefined) {
    headers['Content-Type'] = 'application/json';
  }

  const res = await fetch(`${LINKEDIN_API_BASE}${path}`, {
    method,
    headers,
    body: jsonBody !== undefined ? JSON.stringify(jsonBody) : undefined,
  });

  const text = await res.text();
  let data: Record<string, unknown> = {};
  if (text) {
    try {
      data = JSON.parse(text) as Record<string, unknown>;
    } catch {
      data = { raw: text };
    }
  }

  if (!res.ok) {
    const msg =
      (typeof data.message === 'string' && data.message) ||
      (typeof data.error_description === 'string' && data.error_description) ||
      (typeof data.error === 'string' && data.error) ||
      `LinkedIn API respondió HTTP ${res.status}`;
    throw new Error(msg);
  }

  const restliId = res.headers.get('x-restli-id') || undefined;
  return { ...(data as T), _restliId: restliId };
}

/**
 * Discovers the authenticated LinkedIn Member profile (urn:li:person:...)
 * AND any Company Pages (urn:li:organization:...) where the token user is an admin/content admin.
 */
export async function discoverLinkedInAccounts(
  accessToken: string
): Promise<{ accounts: LinkedInDiscoveredAccount[]; org_error?: string }> {
  const cleanToken = accessToken.trim();
  if (!cleanToken) throw new Error('Ingresa un token de LinkedIn válido.');

  const accounts: LinkedInDiscoveredAccount[] = [];
  let lastErr = '';

  // 1. Personal profile via OpenID Connect /v2/userinfo OR legacy /v2/me (r_basicprofile)
  try {
    const me = await linkedInRequest<{
      sub?: string;
      name?: string;
      given_name?: string;
      family_name?: string;
      email?: string;
    }>('/v2/userinfo', 'GET', cleanToken, undefined, false);

    if (me.sub) {
      const fullName =
        me.name || [me.given_name, me.family_name].filter(Boolean).join(' ') || 'Perfil de LinkedIn';
      accounts.push({
        urn: `urn:li:person:${me.sub}`,
        type: 'person',
        name: fullName,
        handle: me.email || 'Perfil personal',
      });
    }
  } catch (err) {
    lastErr = err instanceof Error ? err.message : String(err);
    // Fallback for Community Management API apps that have r_basicprofile instead of openid
    try {
      const basic = await linkedInRequest<{
        id?: string;
        localizedFirstName?: string;
        localizedLastName?: string;
      }>('/v2/me', 'GET', cleanToken, undefined, false);
      if (basic.id) {
        const fullName =
          [basic.localizedFirstName, basic.localizedLastName].filter(Boolean).join(' ') ||
          'Perfil de LinkedIn';
        accounts.push({
          urn: `urn:li:person:${basic.id}`,
          type: 'person',
          name: fullName,
          handle: 'Perfil personal',
        });
      }
    } catch {
      // ignore if neither openid nor r_basicprofile is present
    }
  }

  // 2. Administered Company Pages via /rest/organizationAcls (with /v2/organizationAcls fallback)
  let orgErr = '';
  try {
    let acls: {
      elements?: Array<{
        organization?: string;
        organizationTarget?: string;
        role?: string;
        state?: string;
      }>;
    } = { elements: [] };

    const orgQueries: Array<{ path: string; rest: boolean }> = [
      { path: '/rest/organizationAcls?q=roleAssignee&role=ADMINISTRATOR&state=APPROVED', rest: true },
      { path: '/rest/organizationAcls?q=roleAssignee', rest: true },
      { path: '/v2/organizationAcls?q=roleAssignee&role=ADMINISTRATOR&state=APPROVED', rest: false },
      { path: '/v2/organizationAcls?q=roleAssignee', rest: false },
    ];

    for (const q of orgQueries) {
      try {
        const res = await linkedInRequest<{
          elements?: Array<{
            organization?: string;
            organizationTarget?: string;
            role?: string;
            state?: string;
          }>;
        }>(q.path, 'GET', cleanToken, undefined, q.rest);
        if (res.elements && res.elements.length > 0) {
          acls = res;
          orgErr = '';
          break;
        }
      } catch (e) {
        orgErr = e instanceof Error ? e.message : String(e);
      }
    }

    const publishRoles = new Set([
      'ADMINISTRATOR',
      'CONTENT_ADMIN',
      'DIRECT_SPONSORED_CONTENT_POSTER',
    ]);
    const seenOrgs = new Set<string>();

    for (const el of acls.elements ?? []) {
      const orgUrn = String(el.organization ?? el.organizationTarget ?? '').trim();
      const role = String(el.role ?? '').toUpperCase();
      const state = String(el.state ?? '').toUpperCase();
      if (state && state !== 'APPROVED') continue;
      if (!orgUrn.startsWith('urn:li:organization:') || seenOrgs.has(orgUrn)) continue;
      if (role && !publishRoles.has(role)) continue;
      seenOrgs.add(orgUrn);

      const orgId = orgUrn.replace('urn:li:organization:', '');
      let name = `Empresa LinkedIn (${orgId})`;
      let handle = 'Página de empresa';
      try {
        const detail = await linkedInRequest<{
          localizedName?: string;
          vanityName?: string;
        }>(`/rest/organizations/${encodeURIComponent(orgId)}`, 'GET', cleanToken);
        if (detail.localizedName) name = detail.localizedName;
        if (detail.vanityName) handle = `linkedin.com/company/${detail.vanityName}`;
      } catch {
        try {
          const detailV2 = await linkedInRequest<{
            localizedName?: string;
            vanityName?: string;
          }>(`/v2/organizations/${encodeURIComponent(orgId)}`, 'GET', cleanToken, undefined, false);
          if (detailV2.localizedName) name = detailV2.localizedName;
          if (detailV2.vanityName) handle = `linkedin.com/company/${detailV2.vanityName}`;
        } catch {
          // Keep fallback name if organization lookup isn't permitted
        }
      }

      accounts.push({
        urn: orgUrn,
        type: 'organization',
        name,
        handle,
      });
    }
  } catch (err) {
    orgErr = err instanceof Error ? err.message : String(err);
  }

  if (accounts.length === 0) {
    throw new Error(
      orgErr ||
        lastErr ||
        'El token de LinkedIn no devolvió perfiles ni páginas de empresa. Verifica los permisos (rw_organization_admin, w_organization_social).'
    );
  }

  return { accounts, org_error: orgErr || undefined };
}

async function readMediaBytes(
  env: Env,
  rawUrl: string,
  signedUrl: string
): Promise<{ bytes: Uint8Array; contentType: string }> {
  // Fast zero-egress path: read directly from private R2 bucket when media is hosted on PH Studio
  if (rawUrl.startsWith('/uploads/')) {
    const key = decodeURIComponent(rawUrl.replace(/^\/uploads\//, '').split('?')[0]);
    const obj = await env.MEDIA.get(key);
    if (obj) {
      const buf = await obj.arrayBuffer();
      return {
        bytes: new Uint8Array(buf),
        contentType: obj.httpMetadata?.contentType || 'application/octet-stream',
      };
    }
  }

  const res = await fetch(signedUrl);
  if (!res.ok) {
    throw new Error(`No se pudo descargar el archivo multimedia (HTTP ${res.status}).`);
  }
  const buf = await res.arrayBuffer();
  return {
    bytes: new Uint8Array(buf),
    contentType: res.headers.get('content-type') || 'application/octet-stream',
  };
}

async function uploadImageToLinkedIn(opts: {
  env: Env;
  ownerUrn: string;
  accessToken: string;
  rawUrl: string;
  signedUrl: string;
}): Promise<string> {
  const { bytes, contentType } = await readMediaBytes(opts.env, opts.rawUrl, opts.signedUrl);
  const init = await linkedInRequest<{
    value?: { uploadUrl?: string; image?: string };
  }>('/rest/images?action=initializeUpload', 'POST', opts.accessToken, {
    initializeUploadRequest: { owner: opts.ownerUrn },
  });

  const uploadUrl = init.value?.uploadUrl;
  const imageUrn = init.value?.image;
  if (!uploadUrl || !imageUrn) {
    throw new Error('LinkedIn no devolvió una URL de carga de imagen.');
  }

  const putRes = await fetch(uploadUrl, {
    method: 'PUT',
    headers: {
      Authorization: `Bearer ${opts.accessToken}`,
      'Content-Type': contentType,
    },
    body: bytes,
  });

  if (!putRes.ok) {
    throw new Error(`LinkedIn rechazó la subida de la imagen (HTTP ${putRes.status}).`);
  }
  return imageUrn;
}

async function uploadVideoToLinkedIn(opts: {
  env: Env;
  ownerUrn: string;
  accessToken: string;
  rawUrl: string;
  signedUrl: string;
}): Promise<string> {
  const { bytes } = await readMediaBytes(opts.env, opts.rawUrl, opts.signedUrl);
  const init = await linkedInRequest<{
    value?: {
      video?: string;
      uploadToken?: string;
      uploadInstructions?: Array<{
        uploadUrl: string;
        firstByte: number;
        lastByte: number;
      }>;
    };
  }>('/rest/videos?action=initializeUpload', 'POST', opts.accessToken, {
    initializeUploadRequest: {
      owner: opts.ownerUrn,
      fileSizeBytes: bytes.byteLength,
      uploadCaptions: false,
      uploadThumbnail: false,
    },
  });

  const videoUrn = init.value?.video;
  const uploadToken = init.value?.uploadToken ?? '';
  const instructions = init.value?.uploadInstructions ?? [];
  if (!videoUrn || instructions.length === 0) {
    throw new Error('LinkedIn no devolvió instrucciones de carga para el video.');
  }

  const uploadedPartIds: string[] = [];
  for (const part of instructions) {
    const chunk = bytes.slice(part.firstByte, part.lastByte + 1);
    const putRes = await fetch(part.uploadUrl, {
      method: 'PUT',
      headers: {
        Authorization: `Bearer ${opts.accessToken}`,
        'Content-Type': 'application/octet-stream',
      },
      body: chunk,
    });
    if (!putRes.ok) {
      throw new Error(`Error subiendo segmento de video a LinkedIn (HTTP ${putRes.status}).`);
    }
    const etag = putRes.headers.get('etag') || putRes.headers.get('ETag') || '';
    uploadedPartIds.push(etag);
  }

  await linkedInRequest('/rest/videos?action=finalizeUpload', 'POST', opts.accessToken, {
    finalizeUploadRequest: {
      video: videoUrn,
      uploadToken,
      uploadedPartIds,
    },
  });

  // Poll briefly until video finishes processing
  for (let i = 0; i < 12; i++) {
    try {
      const check = await linkedInRequest<{ status?: string }>(
        `/rest/videos/${encodeURIComponent(videoUrn)}`,
        'GET',
        opts.accessToken
      );
      const st = (check.status || '').toUpperCase();
      if (st === 'AVAILABLE') break;
      if (st === 'PROCESSING_FAILED') {
        throw new Error('LinkedIn no pudo procesar el archivo de video.');
      }
    } catch (err) {
      if (err instanceof Error && err.message.includes('procesar')) throw err;
    }
    await new Promise((r) => setTimeout(r, 1500));
  }

  return videoUrn;
}

async function publishToLinkedIn(opts: {
  env: Env;
  authorUrn: string;
  accessToken: string;
  caption: string;
  title: string;
  rawMediaUrls: string[];
  signedMediaUrls: string[];
}): Promise<{ external_post_id: string; permalink: string }> {
  const { env, accessToken, rawMediaUrls, signedMediaUrls } = opts;
  const authorUrn = normalizeLinkedInUrn(opts.authorUrn);

  if (rawMediaUrls.some(isUnsupportedMetaImage)) {
    throw new Error('LinkedIn no acepta imágenes SVG. Sube tus piezas en PNG, JPG o MP4.');
  }

  const commentary = (opts.caption || opts.title || 'Nueva publicación').slice(0, 2950);
  const payload: Record<string, unknown> = {
    author: authorUrn,
    commentary,
    visibility: 'PUBLIC',
    distribution: {
      feedDistribution: 'MAIN_FEED',
      targetEntities: [],
      thirdPartyDistributionChannels: [],
    },
    lifecycleState: 'PUBLISHED',
    isReshareDisabledByAuthor: false,
  };

  if (rawMediaUrls.length === 1 && isVideoMedia(rawMediaUrls[0])) {
    const videoUrn = await uploadVideoToLinkedIn({
      env,
      ownerUrn: authorUrn,
      accessToken,
      rawUrl: rawMediaUrls[0],
      signedUrl: signedMediaUrls[0],
    });
    payload.content = {
      media: {
        title: opts.title.slice(0, 200) || 'Video',
        id: videoUrn,
      },
    };
  } else if (rawMediaUrls.length === 1) {
    const imageUrn = await uploadImageToLinkedIn({
      env,
      ownerUrn: authorUrn,
      accessToken,
      rawUrl: rawMediaUrls[0],
      signedUrl: signedMediaUrls[0],
    });
    payload.content = {
      media: {
        id: imageUrn,
        altText: opts.title.slice(0, 200) || 'Publicación',
      },
    };
  } else if (rawMediaUrls.length > 1) {
    const imagePairs = rawMediaUrls
      .map((raw, idx) => ({ raw, signed: signedMediaUrls[idx] }))
      .filter((item) => !isVideoMedia(item.raw))
      .slice(0, 20);

    if (imagePairs.length === 0) {
      throw new Error('Para publicar videos en LinkedIn usa 1 video por publicación.');
    }

    const uploadedImages: Array<{ id: string; altText: string }> = [];
    for (let i = 0; i < imagePairs.length; i++) {
      const imageUrn = await uploadImageToLinkedIn({
        env,
        ownerUrn: authorUrn,
        accessToken,
        rawUrl: imagePairs[i].raw,
        signedUrl: imagePairs[i].signed,
      });
      uploadedImages.push({
        id: imageUrn,
        altText: `${opts.title || 'Imagen'} ${i + 1}`.slice(0, 200),
      });
    }

    payload.content =
      uploadedImages.length === 1
        ? { media: uploadedImages[0] }
        : { multiImage: { images: uploadedImages } };
  }

  const created = await linkedInRequest<{ id?: string }>(
    '/rest/posts',
    'POST',
    accessToken,
    payload
  );
  const postUrn = created._restliId || created.id || '';
  const permalink = postUrn
    ? `https://www.linkedin.com/feed/update/${encodeURIComponent(postUrn)}/`
    : 'https://www.linkedin.com/feed/';

  return {
    external_post_id: postUrn || `li_${randomHex(5)}`,
    permalink,
  };
}

async function waitForIgContainerReady(
  creationId: string,
  accessToken: string,
  maxAttempts = 10
): Promise<void> {
  for (let i = 0; i < maxAttempts; i++) {
    const statusRes = await metaGraphRequest<{ status_code?: string; status?: string }>(
      `/${encodeURIComponent(creationId)}`,
      'GET',
      { fields: 'status_code,status', access_token: accessToken }
    );
    const code = (statusRes.status_code || '').toUpperCase();
    if (code === 'FINISHED' || code === 'PUBLISHED') return;
    if (code === 'ERROR' || code === 'EXPIRED') {
      throw new Error(`Meta rechazó el archivo multimedia (${statusRes.status || code}).`);
    }
    await new Promise((r) => setTimeout(r, 1500));
  }
}

async function publishToFacebook(opts: {
  pageId: string;
  accessToken: string;
  caption: string;
  signedMediaUrls: string[];
}): Promise<{ external_post_id: string; permalink: string }> {
  const { pageId, accessToken, caption, signedMediaUrls } = opts;

  if (signedMediaUrls.some(isUnsupportedMetaImage)) {
    throw new Error(
      'Facebook no acepta imágenes SVG. Sube la pieza en formato PNG, JPG o MP4.'
    );
  }

  // Case 1: Text-only post
  if (signedMediaUrls.length === 0) {
    const created = await metaGraphRequest<{ id: string }>(`/${pageId}/feed`, 'POST', {
      message: caption || 'Nueva publicación',
      access_token: accessToken,
    });
    return {
      external_post_id: created.id,
      permalink: `https://www.facebook.com/${created.id}`,
    };
  }

  // Case 2: Single Video
  if (signedMediaUrls.length === 1 && isVideoMedia(signedMediaUrls[0])) {
    const created = await metaGraphRequest<{ id: string }>(`/${pageId}/videos`, 'POST', {
      file_url: signedMediaUrls[0],
      description: caption,
      access_token: accessToken,
    });
    return {
      external_post_id: created.id,
      permalink: `https://www.facebook.com/${pageId}/videos/${created.id}`,
    };
  }

  // Case 3: Single Image
  if (signedMediaUrls.length === 1) {
    const created = await metaGraphRequest<{ id: string; post_id?: string }>(
      `/${pageId}/photos`,
      'POST',
      {
        url: signedMediaUrls[0],
        caption,
        published: 'true',
        access_token: accessToken,
      }
    );
    const postId = created.post_id || created.id;
    let permalink = `https://www.facebook.com/${postId}`;
    try {
      const info = await metaGraphRequest<{ permalink_url?: string }>(`/${postId}`, 'GET', {
        fields: 'permalink_url',
        access_token: accessToken,
      });
      if (info.permalink_url) permalink = info.permalink_url;
    } catch {
      // fallback URL is fine
    }
    return { external_post_id: postId, permalink };
  }

  // Case 4: Multi-photo Carousel (upload each photo unpublished, then attach to feed post)
  const imageSlides = signedMediaUrls.filter((u) => !isVideoMedia(u));
  if (imageSlides.length === 0) {
    throw new Error('Para publicar videos múltiples en Facebook usa 1 video por publicación.');
  }

  const uploadedPhotoIds: string[] = [];
  for (const url of imageSlides.slice(0, 10)) {
    const photo = await metaGraphRequest<{ id: string }>(`/${pageId}/photos`, 'POST', {
      url,
      published: 'false',
      access_token: accessToken,
    });
    uploadedPhotoIds.push(photo.id);
  }

  const feedParams: Record<string, string> = {
    message: caption,
    access_token: accessToken,
  };
  uploadedPhotoIds.forEach((pid, idx) => {
    feedParams[`attached_media[${idx}]`] = JSON.stringify({ media_fbid: pid });
  });

  const feedPost = await metaGraphRequest<{ id: string }>(`/${pageId}/feed`, 'POST', feedParams);
  let permalink = `https://www.facebook.com/${feedPost.id}`;
  try {
    const info = await metaGraphRequest<{ permalink_url?: string }>(`/${feedPost.id}`, 'GET', {
      fields: 'permalink_url',
      access_token: accessToken,
    });
    if (info.permalink_url) permalink = info.permalink_url;
  } catch {
    // fallback URL is fine
  }

  return { external_post_id: feedPost.id, permalink };
}

async function publishToInstagram(opts: {
  igUserId: string;
  accessToken: string;
  caption: string;
  signedMediaUrls: string[];
  format: string;
}): Promise<{ external_post_id: string; permalink: string }> {
  const { igUserId, accessToken, caption, signedMediaUrls, format } = opts;

  if (signedMediaUrls.length === 0) {
    throw new Error('Instagram requiere al menos una imagen o video para publicar.');
  }
  if (signedMediaUrls.some(isUnsupportedMetaImage)) {
    throw new Error(
      'Instagram no acepta imágenes SVG. Sube tus láminas en formato JPG o PNG.'
    );
  }

  let creationId = '';

  if (signedMediaUrls.length === 1) {
    const url = signedMediaUrls[0];
    const isVid = isVideoMedia(url);
    const params: Record<string, string> = {
      caption,
      access_token: accessToken,
    };
    if (isVid) {
      params.media_type = format === 'historia' ? 'STORIES' : 'REELS';
      params.video_url = url;
    } else {
      if (format === 'historia') params.media_type = 'STORIES';
      params.image_url = url;
    }

    const container = await metaGraphRequest<{ id: string }>(`/${igUserId}/media`, 'POST', params);
    creationId = container.id;
    if (isVid) {
      await waitForIgContainerReady(creationId, accessToken, 14);
    }
  } else {
    // Carousel (2–10 items)
    const childIds: string[] = [];
    for (const url of signedMediaUrls.slice(0, 10)) {
      const isVid = isVideoMedia(url);
      const childParams: Record<string, string> = {
        is_carousel_item: 'true',
        access_token: accessToken,
      };
      if (isVid) {
        childParams.media_type = 'VIDEO';
        childParams.video_url = url;
      } else {
        childParams.image_url = url;
      }
      const child = await metaGraphRequest<{ id: string }>(
        `/${igUserId}/media`,
        'POST',
        childParams
      );
      if (isVid) {
        await waitForIgContainerReady(child.id, accessToken, 12);
      }
      childIds.push(child.id);
    }

    const parent = await metaGraphRequest<{ id: string }>(`/${igUserId}/media`, 'POST', {
      media_type: 'CAROUSEL',
      children: childIds.join(','),
      caption,
      access_token: accessToken,
    });
    creationId = parent.id;
    await waitForIgContainerReady(creationId, accessToken, 8);
  }

  const published = await metaGraphRequest<{ id: string }>(`/${igUserId}/media_publish`, 'POST', {
    creation_id: creationId,
    access_token: accessToken,
  });

  let permalink = '';
  try {
    const info = await metaGraphRequest<{ permalink?: string }>(`/${published.id}`, 'GET', {
      fields: 'permalink',
      access_token: accessToken,
    });
    if (info.permalink) permalink = info.permalink;
  } catch {
    // permalink optional if permission omitted
  }

  return { external_post_id: published.id, permalink };
}

/**
 * Publishes a post to all connected target networks (or a specific subset when retrying).
 * Idempotent: already-published platforms are never double-posted.
 */
export async function publishPostNow(
  env: Env,
  origin: string,
  postId: string,
  opts?: { targetPlatforms?: string[]; actorName?: string }
): Promise<{
  outcomes: PublishPlatformOutcome[];
  allConnectedPublished: boolean;
}> {
  const post = await env.DB.prepare(`SELECT * FROM posts WHERE id = ?`)
    .bind(postId)
    .first<Record<string, unknown>>();
  if (!post) throw new Error('Publicación no encontrada.');

  const clientId = String(post.client_id);
  let postPlatforms: string[] = [String(post.platform || 'instagram')];
  try {
    const parsed = JSON.parse(String(post.platforms || '[]'));
    if (Array.isArray(parsed) && parsed.length > 0) postPlatforms = parsed.map(String);
  } catch {
    // keep fallback
  }

  let rawMedia: string[] = [];
  try {
    const parsed = JSON.parse(String(post.media_urls || '[]'));
    if (Array.isArray(parsed)) rawMedia = parsed.map(String).filter(Boolean);
  } catch {
    // fallback below
  }
  if (rawMedia.length === 0 && post.image_url) {
    rawMedia = [String(post.image_url)];
  }

  const { results: socialRows } = await env.DB.prepare(
    `SELECT * FROM client_social_accounts WHERE client_id = ?`
  )
    .bind(clientId)
    .all<Record<string, unknown>>();

  const accountsByPlatform = new Map<string, Record<string, unknown>>();
  for (const row of socialRows ?? []) {
    accountsByPlatform.set(String(row.platform), row);
  }

  const { results: existingPubs } = await env.DB.prepare(
    `SELECT * FROM post_publications WHERE post_id = ?`
  )
    .bind(postId)
    .all<Record<string, unknown>>();

  const pubByPlatform = new Map<string, Record<string, unknown>>();
  for (const row of existingPubs ?? []) {
    pubByPlatform.set(String(row.platform), row);
  }

  const targetList = (opts?.targetPlatforms?.length ? opts.targetPlatforms : postPlatforms).filter(
    (pl) => accountsByPlatform.has(pl)
  );

  if (targetList.length === 0) {
    throw new Error(
      'Esta empresa no tiene cuentas conectadas (Instagram, Facebook o LinkedIn) para las redes de esta publicación. Conéctalas en Configurar → RRSS.'
    );
  }

  // Generate 15-minute signed URLs for Meta servers to download private R2 media
  const signedMediaUrls = await Promise.all(
    rawMedia.map((u) => buildSignedMediaUrl(env, origin, u, 900))
  );

  const caption = buildFullCaption(String(post.copy ?? ''), String(post.hashtags ?? ''));
  const postTitle = String(post.title ?? '').trim();
  const format = String(post.format ?? 'post');
  const outcomes: PublishPlatformOutcome[] = [];

  for (const pl of targetList) {
    const existing = pubByPlatform.get(pl);
    if (existing && existing.status === 'published') {
      outcomes.push({
        platform: pl,
        status: 'skipped',
        external_post_id: String(existing.external_post_id ?? ''),
        permalink: String(existing.permalink ?? ''),
      });
      continue;
    }

    const account = accountsByPlatform.get(pl)!;
    const pubId = existing ? String(existing.id) : `pub_${randomHex(5)}`;
    const now = new Date().toISOString();

    await env.DB.prepare(
      `INSERT INTO post_publications (id, post_id, platform, status, external_post_id, permalink, error_message, published_at, updated_at)
       VALUES (?, ?, ?, 'publishing', '', '', '', '', ?)
       ON CONFLICT(post_id, platform) DO UPDATE SET status = 'publishing', error_message = '', updated_at = excluded.updated_at`
    )
      .bind(pubId, postId, pl, now)
      .run();

    try {
      const token = await decryptSecret(env, String(account.access_token_enc));
      const externalId = String(account.external_account_id);

      let result: { external_post_id: string; permalink: string };
      if (pl === 'facebook') {
        result = await publishToFacebook({
          pageId: externalId,
          accessToken: token,
          caption,
          signedMediaUrls,
        });
      } else if (pl === 'instagram') {
        result = await publishToInstagram({
          igUserId: externalId,
          accessToken: token,
          caption,
          signedMediaUrls,
          format,
        });
      } else if (pl === 'linkedin') {
        result = await publishToLinkedIn({
          env,
          authorUrn: externalId,
          accessToken: token,
          caption,
          title: postTitle,
          rawMediaUrls: rawMedia,
          signedMediaUrls,
        });
      } else if (pl === 'youtube') {
        result = await publishToYouTube({
          env,
          storedToken: token,
          title: postTitle || caption.slice(0, 80),
          description: caption,
          rawMediaUrls: rawMedia,
          signedMediaUrls,
        });
      } else {
        throw new Error(`La publicación automática para ${pl} estará disponible en una próxima fase.`);
      }

      const doneAt = new Date().toISOString();
      await env.DB.prepare(
        `UPDATE post_publications
         SET status = 'published', external_post_id = ?, permalink = ?, error_message = '', published_at = ?, updated_at = ?
         WHERE post_id = ? AND platform = ?`
      )
        .bind(result.external_post_id, result.permalink, doneAt, doneAt, postId, pl)
        .run();

      await env.DB.prepare(
        `UPDATE client_social_accounts SET status = 'connected', last_error = '', updated_at = ? WHERE id = ?`
      )
        .bind(doneAt, String(account.id))
        .run();

      outcomes.push({
        platform: pl,
        status: 'published',
        external_post_id: result.external_post_id,
        permalink: result.permalink,
      });
    } catch (err) {
      const errMsg = err instanceof Error ? err.message.slice(0, 400) : 'Error publicando en red social.';
      const failAt = new Date().toISOString();
      await env.DB.prepare(
        `UPDATE post_publications
         SET status = 'failed', error_message = ?, updated_at = ?
         WHERE post_id = ? AND platform = ?`
      )
        .bind(errMsg, failAt, postId, pl)
        .run();

      outcomes.push({
        platform: pl,
        status: 'failed',
        error_message: errMsg,
      });
    }
  }

  // Re-evaluate if all connected target platforms for this post are now published
  const { results: finalPubs } = await env.DB.prepare(
    `SELECT platform, status FROM post_publications WHERE post_id = ?`
  )
    .bind(postId)
    .all<{ platform: string; status: string }>();

  const publishedSet = new Set(
    (finalPubs ?? []).filter((r) => r.status === 'published').map((r) => r.platform)
  );
  const connectedPostPlatforms = postPlatforms.filter((pl) => accountsByPlatform.has(pl));
  const allConnectedPublished =
    connectedPostPlatforms.length > 0 &&
    connectedPostPlatforms.every((pl) => publishedSet.has(pl));

  if (allConnectedPublished) {
    const now = new Date().toISOString();
    await env.DB.prepare(
      `UPDATE posts SET status = 'published', status_updated_by = ?, status_updated_at = ?, updated_at = ? WHERE id = ?`
    )
      .bind(opts?.actorName || 'PH Studio · Auto', now, now, postId)
      .run();
  }

  return { outcomes, allConnectedPublished };
}

/**
 * Cloudflare Cron Trigger entrypoint (every 5 minutes).
 * Publishes ONLY posts that are `approved`, have `auto_publish = 1`,
 * whose Chile scheduled date/time has arrived, and whose client has Meta accounts connected.
 */
export async function runScheduledPublisher(env: Env): Promise<void> {
  const { date: nowDate, time: nowTime } = getChileNow();
  const origin = (env.PUBLIC_BASE_URL || 'https://ph-studio.cl').replace(
    /\/$/,
    ''
  );

  const { results: duePosts } = await env.DB.prepare(
    `SELECT p.id, p.client_id, p.platform, p.platforms
     FROM posts p
     WHERE p.status = 'approved'
       AND COALESCE(p.auto_publish, 1) = 1
       AND (p.scheduled_date < ? OR (p.scheduled_date = ? AND p.scheduled_time <= ?))
       AND EXISTS (
         SELECT 1 FROM client_social_accounts csa
         WHERE csa.client_id = p.client_id AND csa.status = 'connected'
       )
     ORDER BY p.scheduled_date ASC, p.scheduled_time ASC
     LIMIT 5`
  )
    .bind(nowDate, nowDate, nowTime)
    .all<{ id: string; client_id: string; platform: string; platforms: string }>();

  for (const post of duePosts ?? []) {
    // Skip if any connected platform already attempted and failed (avoid infinite Cron retry loops)
    const { results: prevPubs } = await env.DB.prepare(
      `SELECT platform, status FROM post_publications WHERE post_id = ?`
    )
      .bind(post.id)
      .all<{ platform: string; status: string }>();

    const alreadyTried = new Set((prevPubs ?? []).map((r) => r.platform));
    const { results: accounts } = await env.DB.prepare(
      `SELECT platform FROM client_social_accounts WHERE client_id = ? AND status = 'connected'`
    )
      .bind(post.client_id)
      .all<{ platform: string }>();

    let postPlatforms = [post.platform || 'instagram'];
    try {
      const parsed = JSON.parse(post.platforms || '[]');
      if (Array.isArray(parsed) && parsed.length > 0) postPlatforms = parsed.map(String);
    } catch {
      // keep fallback
    }

    const connectedSet = new Set((accounts ?? []).map((a) => a.platform));
    const pendingPlatforms = postPlatforms.filter(
      (pl) => connectedSet.has(pl) && !alreadyTried.has(pl)
    );

    if (pendingPlatforms.length === 0) continue;

    try {
      await publishPostNow(env, origin, post.id, {
        targetPlatforms: pendingPlatforms,
        actorName: 'PH Studio · Auto',
      });
    } catch {
      // Individual errors already logged in post_publications
    }
  }
}
