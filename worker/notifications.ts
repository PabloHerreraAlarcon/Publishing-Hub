import type { Env } from './types';
import { randomHex } from './auth';

export type NotificationEventType =
  | 'post_approved'
  | 'post_changes_requested'
  | 'post_pending'
  | 'comment_added';

export interface NotificationItem {
  id: string;
  client_id: string;
  client_name?: string;
  post_id: string;
  actor_name: string;
  event_type: NotificationEventType;
  title: string;
  body: string;
  is_read: boolean;
  created_at: string;
}

/**
 * Records an in-app notification in D1 and optionally fires a real-time Webhook
 * (compatible with Discord, Slack, Make, n8n, Zapier) without ever blocking the request.
 */
export async function recordClientActivity(
  env: Env,
  input: {
    clientId: string;
    clientName: string;
    postId: string;
    postTitle: string;
    actorName: string;
    eventType: NotificationEventType;
    body?: string;
  }
): Promise<void> {
  const id = `ntf_${randomHex(5)}`;
  const now = new Date().toISOString();

  const labelMap: Record<NotificationEventType, string> = {
    post_approved: 'aprobó la publicación',
    post_changes_requested: 'solicitó cambios en',
    post_pending: 'devolvió a pendiente',
    comment_added: 'comentó en',
  };

  const title = `${input.actorName} ${labelMap[input.eventType]} "${input.postTitle}"`;
  const cleanBody = (input.body || '').trim().slice(0, 240);

  try {
    await env.DB.prepare(
      `INSERT INTO notifications (id, client_id, post_id, actor_name, event_type, title, body, is_read, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, 0, ?)`
    )
      .bind(id, input.clientId, input.postId, input.actorName, input.eventType, title, cleanBody, now)
      .run();
  } catch {
    // Non-fatal if table not yet migrated
  }

  // Optional real-time Webhook push (Discord / Slack / Make / n8n)
  try {
    const row = await env.DB.prepare(`SELECT value FROM app_settings WHERE key = 'alert_webhook_url'`)
      .first<{ value: string }>();
    const webhookUrl = (row?.value || '').trim();
    if (!webhookUrl || !/^https?:\/\//i.test(webhookUrl)) return;

    const emoji =
      input.eventType === 'post_approved'
        ? '✅'
        : input.eventType === 'post_changes_requested'
          ? '🟠'
          : input.eventType === 'comment_added'
            ? '💬'
            : '🔄';

    const text = [
      `${emoji} **PH Studio · ${input.clientName}**`,
      title,
      cleanBody ? `> ${cleanBody}` : '',
      `https://ph-studio.cl`,
    ]
      .filter(Boolean)
      .join('\n');

    // Payload compatible with Discord (`content`), Slack (`text`), and generic webhooks (`event`, `client`, `title`, `body`)
    await fetch(webhookUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        content: text,
        text,
        event: input.eventType,
        client_id: input.clientId,
        client_name: input.clientName,
        post_id: input.postId,
        post_title: input.postTitle,
        actor_name: input.actorName,
        title,
        body: cleanBody,
        created_at: now,
      }),
    });
  } catch {
    // Never fail the client's action if webhook delivery fails
  }
}
