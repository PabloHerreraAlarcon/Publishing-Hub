import type {
  AiConfigStatus,
  AuthUser,
  ClientItem,
  CommentItem,
  GenerateCopyResult,
  GlobalRole,
  LinkedInDiscoveredAccount,
  MetaDiscoveredPage,
  NotificationItem,
  Platform,
  PortalPayload,
  PostItem,
  PostStatus,
  SocialAccountItem,
  SocialAnalyticsPayload,
  SocialInboxPayload,
  YouTubeDiscoveredChannel,
} from '../types';

export interface AuthSessionPayload {
  user: AuthUser;
  clients: ClientItem[];
}

export interface NewTeamUserInput {
  name: string;
  email: string;
  title?: string;
  password: string;
}

export type ClientSavePayload = Partial<ClientItem> & {
  assigned_user_ids?: string[];
  new_users?: NewTeamUserInput[];
};

export type ClientSaveResponse = ClientItem & {
  created_users?: Array<{ id: string; name: string; email: string; title: string }>;
};

export class ApiError extends Error {
  status: number;
  constructor(message: string, status: number) {
    super(message);
    this.status = status;
  }
}

async function request<T>(url: string, options?: RequestInit, retries = 2): Promise<T> {
  let res: Response;
  try {
    res = await fetch(url, {
      credentials: 'include',
      ...options,
      headers: {
        ...(options?.body instanceof FormData ? {} : { 'Content-Type': 'application/json' }),
        ...(options?.headers ?? {}),
      },
    });
  } catch (err) {
    if (retries > 0 && (!options?.method || options.method === 'GET')) {
      await new Promise((r) => setTimeout(r, 500));
      return request<T>(url, options, retries - 1);
    }
    throw err;
  }

  if (
    !res.ok &&
    retries > 0 &&
    (!options?.method || options.method === 'GET') &&
    res.status >= 500
  ) {
    await new Promise((r) => setTimeout(r, 500));
    return request<T>(url, options, retries - 1);
  }

  if (!res.ok) {
    let message = `Error ${res.status}`;
    try {
      const data = await res.json();
      if (data?.error) message = data.error;
    } catch {
      // ignore json parse failure
    }
    throw new ApiError(message, res.status);
  }

  return res.json() as Promise<T>;
}

export const api = {
  // Authentication
  getMe: () => request<AuthSessionPayload>('/api/auth/me', undefined, 0),

  login: (email: string, password: string) =>
    request<AuthSessionPayload>('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify({ email, password }),
    }),

  logout: () =>
    request<{ ok: boolean }>('/api/auth/logout', {
      method: 'POST',
    }),

  changePassword: (current_password: string, new_password: string) =>
    request<{ ok: boolean }>('/api/auth/password', {
      method: 'PATCH',
      body: JSON.stringify({ current_password, new_password }),
    }),

  // Admin User Management
  getUsers: () => request<AuthUser[]>('/api/users'),

  createUser: (payload: {
    name: string;
    email: string;
    title: string;
    password: string;
    global_role: GlobalRole;
    client_ids: string[];
  }) =>
    request<AuthUser>('/api/users', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  updateUser: (
    id: string,
    payload: Partial<{
      name: string;
      email: string;
      title: string;
      password: string;
      global_role: GlobalRole;
      active: boolean;
      client_ids: string[];
    }>
  ) =>
    request<AuthUser>(`/api/users/${id}`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    }),

  deleteUser: (id: string) =>
    request<{ ok: boolean }>(`/api/users/${id}`, {
      method: 'DELETE',
    }),

  // Clients
  getClients: () => request<ClientItem[]>('/api/clients'),

  createClient: (payload: ClientSavePayload) =>
    request<ClientSaveResponse>('/api/clients', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  updateClient: (id: string, payload: ClientSavePayload) =>
    request<ClientSaveResponse>(`/api/clients/${id}`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    }),

  deleteClient: (id: string) =>
    request<{ ok: boolean }>(`/api/clients/${id}`, {
      method: 'DELETE',
    }),

  // Authenticated client portal
  getPortal: (shareToken: string) => request<PortalPayload>(`/api/portal/${shareToken}`),

  // Posts
  getClientPosts: (clientId: string) => request<PostItem[]>(`/api/clients/${clientId}/posts`),

  createPost: (clientId: string, payload: Partial<PostItem>) =>
    request<PostItem>(`/api/clients/${clientId}/posts`, {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  updatePost: (id: string, payload: Partial<PostItem>) =>
    request<PostItem>(`/api/posts/${id}`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    }),

  duplicatePost: (id: string) =>
    request<PostItem>(`/api/posts/${id}/duplicate`, {
      method: 'POST',
    }),

  deletePost: (id: string) =>
    request<{ ok: boolean }>(`/api/posts/${id}`, {
      method: 'DELETE',
    }),

  updatePostStatus: (
    id: string,
    payload: {
      status: PostStatus;
      comment?: string;
    }
  ) =>
    request<PostItem>(`/api/posts/${id}/status`, {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  // Comments (identity stamped server-side from session)
  addComment: (postId: string, payload: { body: string }) =>
    request<CommentItem>(`/api/posts/${postId}/comments`, {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  updateComment: (commentId: string, body: string) =>
    request<CommentItem>(`/api/comments/${commentId}`, {
      method: 'PATCH',
      body: JSON.stringify({ body }),
    }),

  toggleCommentResolved: (commentId: string, resolved: boolean) =>
    request<CommentItem>(`/api/comments/${commentId}`, {
      method: 'PATCH',
      body: JSON.stringify({ resolved }),
    }),

  deleteComment: (commentId: string) =>
    request<{ ok: boolean }>(`/api/comments/${commentId}`, {
      method: 'DELETE',
    }),

  // File upload (uses single-request for <= 50 MB, and R2 Multipart Upload in 25 MB chunks up to 500 MB)
  uploadFile: async (file: File, onProgress?: (pct: number) => void): Promise<{ url: string }> => {
    const MULTIPART_THRESHOLD = 50 * 1024 * 1024;
    const CHUNK_SIZE = 25 * 1024 * 1024;

    if (file.size <= MULTIPART_THRESHOLD) {
      const fd = new FormData();
      fd.append('file', file);
      onProgress?.(20);
      const res = await request<{ url: string }>('/api/upload', {
        method: 'POST',
        body: fd,
      });
      onProgress?.(100);
      return res;
    }

    const init = await request<{ uploadId: string; key: string }>('/api/upload/multipart/init', {
      method: 'POST',
      body: JSON.stringify({
        filename: file.name,
        contentType: file.type || 'video/mp4',
        size: file.size,
      }),
    });

    const parts: Array<{ partNumber: number; etag: string }> = [];
    const totalParts = Math.ceil(file.size / CHUNK_SIZE);

    try {
      for (let i = 0; i < totalParts; i++) {
        const start = i * CHUNK_SIZE;
        const end = Math.min(file.size, start + CHUNK_SIZE);
        const chunk = file.slice(start, end);
        const partNumber = i + 1;

        const partRes = await fetch(
          `/api/upload/multipart/part?key=${encodeURIComponent(init.key)}&uploadId=${encodeURIComponent(init.uploadId)}&partNumber=${partNumber}`,
          {
            method: 'PUT',
            credentials: 'include',
            headers: { 'Content-Type': 'application/octet-stream' },
            body: chunk,
          }
        );
        const partData = (await partRes.json().catch(() => ({}))) as {
          partNumber?: number;
          etag?: string;
          error?: string;
        };
        if (!partRes.ok || !partData.etag) {
          throw new Error(partData.error || `Error subiendo parte ${partNumber} de ${totalParts}.`);
        }
        parts.push({ partNumber, etag: partData.etag });
        onProgress?.(Math.min(95, Math.round(((i + 1) / totalParts) * 95)));
      }

      const completed = await request<{ url: string }>('/api/upload/multipart/complete', {
        method: 'POST',
        body: JSON.stringify({
          key: init.key,
          uploadId: init.uploadId,
          parts,
          size: file.size,
          contentType: file.type || 'video/mp4',
        }),
      });
      onProgress?.(100);
      return completed;
    } catch (err) {
      await fetch('/api/upload/multipart/abort', {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ key: init.key, uploadId: init.uploadId }),
      }).catch(() => {});
      throw err;
    }
  },

  uploadFiles: async (
    files: File[],
    onProgress?: (pct: number) => void
  ): Promise<{ urls: string[] }> => {
    const hasLarge = files.some((f) => f.size > 50 * 1024 * 1024);
    if (hasLarge) {
      const urls: string[] = [];
      for (let i = 0; i < files.length; i++) {
        const { url } = await api.uploadFile(files[i], (pct) => {
          onProgress?.(Math.round(((i + pct / 100) / files.length) * 100));
        });
        urls.push(url);
      }
      return { urls };
    }
    const fd = new FormData();
    for (const file of files) {
      fd.append('files', file);
    }
    return request<{ urls: string[] }>('/api/upload/multiple', {
      method: 'POST',
      body: fd,
    });
  },

  // AI Copywriter
  getAiConfig: () => request<AiConfigStatus>('/api/ai/config'),

  updateAiConfig: (payload: {
    provider?: 'gemini' | 'groq' | 'openrouter' | 'local';
    gemini_api_key?: string;
    gemini_model?: string;
    groq_api_key?: string;
    groq_model?: string;
    openrouter_api_key?: string;
    openrouter_model?: string;
  }) =>
    request<AiConfigStatus>('/api/ai/config', {
      method: 'PUT',
      body: JSON.stringify(payload),
    }),

  testAiConnection: () =>
    request<{ ok: boolean; engine: string; message: string }>('/api/ai/test', {
      method: 'POST',
    }),

  generateCopy: (
    clientId: string,
    payload: {
      title: string;
      platform: string;
      format: string;
      pillar: string;
      media_urls: string[];
      length: 'short' | 'medium' | 'long';
      extra_instructions?: string;
      current_copy?: string;
      variation?: number;
    }
  ) =>
    request<GenerateCopyResult>(`/api/clients/${clientId}/generate-copy`, {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  // Social Connections & Direct/Scheduled Publishing (Meta + LinkedIn)
  getMetaAppConfig: () =>
    request<{ app_id: string; has_secret: boolean }>('/api/social/meta/config'),

  saveMetaAppConfig: (payload: { app_id: string; app_secret?: string }) =>
    request<{ app_id: string; has_secret: boolean }>('/api/social/meta/config', {
      method: 'PUT',
      body: JSON.stringify(payload),
    }),

  discoverMetaAccounts: (access_token: string) =>
    request<{
      pages: MetaDiscoveredPage[];
      exchanged_to_permanent?: boolean;
      exchange_error?: string;
    }>('/api/social/meta/discover', {
      method: 'POST',
      body: JSON.stringify({ access_token }),
    }),

  discoverLinkedInAccounts: (access_token: string) =>
    request<{ accounts: LinkedInDiscoveredAccount[]; org_error?: string }>(
      '/api/social/linkedin/discover',
      {
        method: 'POST',
        body: JSON.stringify({ access_token }),
      }
    ),

  getYouTubeAppConfig: () =>
    request<{ client_id: string; has_secret: boolean }>('/api/social/youtube/config'),

  saveYouTubeAppConfig: (payload: { client_id: string; client_secret?: string }) =>
    request<{ client_id: string; has_secret: boolean }>('/api/social/youtube/config', {
      method: 'PUT',
      body: JSON.stringify(payload),
    }),

  discoverYouTubeChannels: (access_token: string) =>
    request<{ channels: YouTubeDiscoveredChannel[]; used_refresh_token: boolean }>(
      '/api/social/youtube/discover',
      {
        method: 'POST',
        body: JSON.stringify({ access_token }),
      }
    ),

  getYouTubeOAuthUrl: (clientId: string) =>
    request<{ url: string; redirect_uri: string }>(
      `/api/clients/${clientId}/social/youtube/oauth-url`,
      { method: 'POST' }
    ),

  getClientSocialAccounts: (clientId: string) =>
    request<SocialAccountItem[]>(`/api/clients/${clientId}/social-accounts`),

  saveClientSocialAccount: (
    clientId: string,
    payload: {
      platform: Platform;
      account_name: string;
      account_handle?: string;
      external_account_id: string;
      access_token: string;
      token_expires_at?: string;
    }
  ) =>
    request<SocialAccountItem>(`/api/clients/${clientId}/social-accounts`, {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  testClientSocialAccount: (clientId: string, platform: Platform) =>
    request<{ ok: boolean; label: string }>(
      `/api/clients/${clientId}/social-accounts/${platform}/test`,
      { method: 'POST' }
    ),

  deleteClientSocialAccount: (clientId: string, platform: Platform) =>
    request<{ ok: boolean }>(`/api/clients/${clientId}/social-accounts/${platform}`, {
      method: 'DELETE',
    }),

  publishPostNow: (postId: string, platforms?: Platform[]) =>
    request<{
      post: PostItem;
      outcomes: Array<{
        platform: string;
        status: 'published' | 'failed' | 'skipped';
        external_post_id?: string;
        permalink?: string;
        error_message?: string;
      }>;
      allConnectedPublished: boolean;
    }>(`/api/posts/${postId}/publish`, {
      method: 'POST',
      body: JSON.stringify(platforms ? { platforms } : {}),
    }),

  resetPostPublication: (postId: string, platform: Platform) =>
    request<PostItem>(`/api/posts/${postId}/publications/${platform}`, {
      method: 'DELETE',
    }),

  getClientAnalytics: (clientId: string, days: 7 | 30 | 90 = 30, refresh = false) =>
    request<SocialAnalyticsPayload>(
      `/api/clients/${clientId}/analytics?days=${days}${refresh ? '&refresh=1' : ''}`
    ),

  getClientSocialInbox: (clientId: string) =>
    request<SocialInboxPayload>(`/api/clients/${clientId}/inbox`),

  replySocialComment: (
    clientId: string,
    payload: { platform: 'facebook' | 'instagram'; comment_id: string; message: string }
  ) =>
    request<{ id: string }>(`/api/clients/${clientId}/inbox/reply`, {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  suggestSocialReply: (
    clientId: string,
    payload: {
      platform: 'facebook' | 'instagram';
      post_caption: string;
      author_name: string;
      comment_message: string;
    }
  ) =>
    request<{ reply: string }>(`/api/clients/${clientId}/inbox/suggest`, {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  // Client Activity Notifications & Optional Webhook
  getNotifications: () => request<NotificationItem[]>('/api/notifications'),

  markNotificationsRead: () =>
    request<{ ok: boolean }>('/api/notifications/read', { method: 'POST' }),

  getNotificationConfig: () =>
    request<{ webhook_url: string }>('/api/notifications/config'),

  saveNotificationConfig: (payload: { webhook_url: string }) =>
    request<{ webhook_url: string }>('/api/notifications/config', {
      method: 'PUT',
      body: JSON.stringify(payload),
    }),

  testNotificationWebhook: () =>
    request<{ ok: boolean }>('/api/notifications/test', { method: 'POST' }),
};
