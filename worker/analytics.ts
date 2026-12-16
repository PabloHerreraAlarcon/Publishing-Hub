import type { Env } from './types';
import { decryptSecret } from './crypto';

const META_GRAPH_BASE = 'https://graph.facebook.com/v27.0';
const CACHE_TTL_MS = 15 * 60 * 1000; // 15 minutes

export interface SocialAnalyticsDayPoint {
  date: string; // YYYY-MM-DD
  posts: number;
  likes: number;
  comments: number;
  shares: number;
  engagement: number;
  reach: number;
}

export interface SocialAnalyticsTopPost {
  id: string;
  platform: 'facebook' | 'instagram' | 'linkedin';
  caption: string;
  thumbnail: string;
  permalink: string;
  created_at: string;
  likes: number;
  comments: number;
  shares: number;
  engagement: number;
}

export interface SocialAnalyticsPlatformSummary {
  platform: 'facebook' | 'instagram' | 'linkedin';
  account_name: string;
  account_handle: string;
  followers: number;
  posts_count: number;
  likes: number;
  comments: number;
  shares: number;
  engagement: number;
  reach: number;
  insights_available: boolean;
  error?: string;
}

export interface SocialAnalyticsPayload {
  client_id: string;
  range_days: number;
  synced_at: string;
  from_cache: boolean;
  connected_platforms: Array<'facebook' | 'instagram' | 'linkedin'>;
  insights_hint: boolean;
  totals: {
    followers: number;
    posts: number;
    likes: number;
    comments: number;
    shares: number;
    engagement: number;
    reach: number;
    engagement_delta_pct: number | null;
    posts_delta_pct: number | null;
  };
  platforms: SocialAnalyticsPlatformSummary[];
  series: SocialAnalyticsDayPoint[];
  top_posts: SocialAnalyticsTopPost[];
}

async function metaGet<T>(path: string, params: Record<string, string>): Promise<T> {
  const url = new URL(`${META_GRAPH_BASE}${path}`);
  for (const [k, v] of Object.entries(params)) {
    url.searchParams.set(k, v);
  }
  const res = await fetch(url.toString());
  const data = (await res.json().catch(() => ({}))) as {
    error?: { message?: string };
  };
  if (!res.ok || data.error) {
    throw new Error(data.error?.message || `Meta API HTTP ${res.status}`);
  }
  return data as T;
}

function isoDateUTC(d: Date): string {
  return d.toISOString().slice(0, 10);
}

function pctDelta(current: number, previous: number): number | null {
  if (previous <= 0) return current > 0 ? 100 : null;
  return Math.round(((current - previous) / previous) * 100);
}

export async function fetchClientAnalytics(
  env: Env,
  clientId: string,
  opts: { rangeDays?: number; forceRefresh?: boolean } = {}
): Promise<SocialAnalyticsPayload> {
  const rangeDays = opts.rangeDays === 7 || opts.rangeDays === 90 ? opts.rangeDays : 30;

  // 1. Check 15-min D1 cache unless manual refresh requested
  if (!opts.forceRefresh) {
    try {
      const cached = await env.DB.prepare(
        `SELECT payload_json, synced_at FROM social_analytics_cache WHERE client_id = ? AND range_days = ?`
      )
        .bind(clientId, rangeDays)
        .first<{ payload_json: string; synced_at: string }>();

      if (cached?.payload_json && cached.synced_at) {
        const ageMs = Date.now() - new Date(cached.synced_at).getTime();
        if (ageMs >= 0 && ageMs < CACHE_TTL_MS) {
          const parsed = JSON.parse(cached.payload_json) as SocialAnalyticsPayload;
          return { ...parsed, from_cache: true };
        }
      }
    } catch {
      // Cache miss or table not yet ready — fall through to live fetch
    }
  }

  // 2. Load connected social accounts for this client
  const { results: accountRows } = await env.DB.prepare(
    `SELECT * FROM client_social_accounts WHERE client_id = ? AND status != 'disabled'`
  )
    .bind(clientId)
    .all<Record<string, unknown>>();

  const now = new Date();
  const startMs = now.getTime() - rangeDays * 24 * 60 * 60 * 1000;
  const prevStartMs = startMs - rangeDays * 24 * 60 * 60 * 1000;
  const sinceSec = String(Math.floor(startMs / 1000));
  const untilSec = String(Math.floor(now.getTime() / 1000));

  // Initialize daily buckets for every day in range
  const dayMap = new Map<string, SocialAnalyticsDayPoint>();
  for (let i = rangeDays - 1; i >= 0; i--) {
    const d = new Date(now.getTime() - i * 24 * 60 * 60 * 1000);
    const key = isoDateUTC(d);
    dayMap.set(key, {
      date: key,
      posts: 0,
      likes: 0,
      comments: 0,
      shares: 0,
      engagement: 0,
      reach: 0,
    });
  }

  const platformSummaries: SocialAnalyticsPlatformSummary[] = [];
  const allPosts: SocialAnalyticsTopPost[] = [];
  const connectedPlatforms: Array<'facebook' | 'instagram' | 'linkedin'> = [];
  let prevPostsCount = 0;
  let prevEngagement = 0;
  let insightsHint = false;

  for (const row of accountRows ?? []) {
    const platform = String(row.platform) as 'facebook' | 'instagram' | 'linkedin';
    if (platform !== 'facebook' && platform !== 'instagram' && platform !== 'linkedin') continue;
    connectedPlatforms.push(platform);

    const externalId = String(row.external_account_id);
    const accountName = String(row.account_name || '');
    const accountHandle = String(row.account_handle || '');

    if (platform === 'linkedin') {
      platformSummaries.push({
        platform: 'linkedin',
        account_name: accountName || 'LinkedIn',
        account_handle: accountHandle,
        followers: 0,
        posts_count: 0,
        likes: 0,
        comments: 0,
        shares: 0,
        engagement: 0,
        reach: 0,
        insights_available: false,
      });
      continue;
    }

    let token = '';
    try {
      token = await decryptSecret(env, String(row.access_token_enc));
    } catch {
      platformSummaries.push({
        platform,
        account_name: accountName,
        account_handle: accountHandle,
        followers: 0,
        posts_count: 0,
        likes: 0,
        comments: 0,
        shares: 0,
        engagement: 0,
        reach: 0,
        insights_available: false,
        error: 'Token cifrado inválido. Reconecta la cuenta en Configurar → RRSS.',
      });
      continue;
    }

    if (platform === 'facebook') {
      const summary: SocialAnalyticsPlatformSummary = {
        platform: 'facebook',
        account_name: accountName || 'Facebook',
        account_handle: accountHandle,
        followers: 0,
        posts_count: 0,
        likes: 0,
        comments: 0,
        shares: 0,
        engagement: 0,
        reach: 0,
        insights_available: false,
      };

      try {
        // 1. Fetch Page followers independently so it always succeeds
        const pageInfo = await metaGet<{
          name?: string;
          followers_count?: number;
          fan_count?: number;
        }>(`/${encodeURIComponent(externalId)}`, {
          fields: 'name,followers_count,fan_count',
          access_token: token,
        });

        if (pageInfo.name) summary.account_name = pageInfo.name;
        summary.followers = Number(pageInfo.followers_count ?? pageInfo.fan_count ?? 0);

        // 2. Fetch Page posts (try full engagement fields first, fallback to basic fields if restricted)
        let fbPosts: Array<{
          id: string;
          message?: string;
          created_time?: string;
          permalink_url?: string;
          full_picture?: string;
          likes?: { summary?: { total_count?: number } };
          comments?: { summary?: { total_count?: number } };
          shares?: { count?: number };
        }> = [];

        try {
          const postsRes = await metaGet<{ data?: typeof fbPosts }>(
            `/${encodeURIComponent(externalId)}/posts`,
            {
              fields:
                'id,message,created_time,permalink_url,full_picture,likes.summary(true),comments.summary(true),shares',
              limit: '50',
              access_token: token,
            }
          );
          fbPosts = postsRes.data ?? [];
        } catch {
          try {
            const basicRes = await metaGet<{ data?: typeof fbPosts }>(
              `/${encodeURIComponent(externalId)}/posts`,
              {
                fields: 'id,message,created_time,permalink_url,full_picture',
                limit: '50',
                access_token: token,
              }
            );
            fbPosts = basicRes.data ?? [];
          } catch {
            fbPosts = [];
          }
        }

        for (const p of fbPosts) {
          const ts = p.created_time ? new Date(p.created_time).getTime() : 0;
          const likes = Number(p.likes?.summary?.total_count ?? 0);
          const comments = Number(p.comments?.summary?.total_count ?? 0);
          const shares = Number(p.shares?.count ?? 0);
          const engagement = likes + comments + shares;

          if (ts >= startMs) {
            summary.posts_count += 1;
            summary.likes += likes;
            summary.comments += comments;
            summary.shares += shares;
            summary.engagement += engagement;

            const dayKey = isoDateUTC(new Date(ts));
            const bucket = dayMap.get(dayKey);
            if (bucket) {
              bucket.posts += 1;
              bucket.likes += likes;
              bucket.comments += comments;
              bucket.shares += shares;
              bucket.engagement += engagement;
            }

            allPosts.push({
              id: p.id,
              platform: 'facebook',
              caption: (p.message || 'Publicación en Facebook').trim(),
              thumbnail: p.full_picture || '',
              permalink: p.permalink_url || `https://www.facebook.com/${p.id}`,
              created_at: p.created_time || '',
              likes,
              comments,
              shares,
              engagement,
            });
          } else if (ts >= prevStartMs && ts < startMs) {
            prevPostsCount += 1;
            prevEngagement += engagement;
          }
        }

        // Optional: daily Page reach/views via read_insights (graceful if permission not granted or new page)
        try {
          let values: Array<{ value?: number; end_time?: string }> = [];
          try {
            const ins = await metaGet<{
              data?: Array<{ values?: Array<{ value?: number; end_time?: string }> }>;
            }>(`/${encodeURIComponent(externalId)}/insights`, {
              metric: 'page_media_view',
              period: 'day',
              since: sinceSec,
              until: untilSec,
              access_token: token,
            });
            values = ins.data?.[0]?.values ?? [];
          } catch {
            const ins = await metaGet<{
              data?: Array<{ values?: Array<{ value?: number; end_time?: string }> }>;
            }>(`/${encodeURIComponent(externalId)}/insights`, {
              metric: 'page_impressions_unique',
              period: 'day',
              since: sinceSec,
              until: untilSec,
              access_token: token,
            });
            values = ins.data?.[0]?.values ?? [];
          }
          if (values.length > 0) {
            summary.insights_available = true;
            for (const v of values) {
              const val = Number(v.value ?? 0);
              summary.reach += val;
              if (v.end_time) {
                const key = v.end_time.slice(0, 10);
                const bucket = dayMap.get(key);
                if (bucket) bucket.reach += val;
              }
            }
          }
        } catch (err) {
          const msg = err instanceof Error ? err.message.toLowerCase() : '';
          if (msg.includes('permission') || msg.includes('read_insights')) {
            insightsHint = true;
          }
        }
      } catch (err) {
        summary.error = err instanceof Error ? err.message.slice(0, 180) : 'Error consultando Facebook.';
      }

      platformSummaries.push(summary);
    }

    if (platform === 'instagram') {
      const summary: SocialAnalyticsPlatformSummary = {
        platform: 'instagram',
        account_name: accountName || 'Instagram',
        account_handle: accountHandle,
        followers: 0,
        posts_count: 0,
        likes: 0,
        comments: 0,
        shares: 0,
        engagement: 0,
        reach: 0,
        insights_available: false,
      };

      try {
        const [igInfo, mediaRes] = await Promise.all([
          metaGet<{ username?: string; name?: string; followers_count?: number }>(
            `/${encodeURIComponent(externalId)}`,
            { fields: 'username,name,followers_count', access_token: token }
          ),
          metaGet<{
            data?: Array<{
              id: string;
              caption?: string;
              media_type?: string;
              media_url?: string;
              thumbnail_url?: string;
              permalink?: string;
              timestamp?: string;
              like_count?: number;
              comments_count?: number;
            }>;
          }>(`/${encodeURIComponent(externalId)}/media`, {
            fields:
              'id,caption,media_type,media_url,thumbnail_url,permalink,timestamp,like_count,comments_count',
            limit: '50',
            access_token: token,
          }),
        ]);

        if (igInfo.name) summary.account_name = igInfo.name;
        if (igInfo.username) summary.account_handle = `@${igInfo.username}`;
        summary.followers = Number(igInfo.followers_count ?? 0);

        for (const m of mediaRes.data ?? []) {
          const ts = m.timestamp ? new Date(m.timestamp).getTime() : 0;
          const likes = Number(m.like_count ?? 0);
          const comments = Number(m.comments_count ?? 0);
          const engagement = likes + comments;

          if (ts >= startMs) {
            summary.posts_count += 1;
            summary.likes += likes;
            summary.comments += comments;
            summary.engagement += engagement;

            const dayKey = isoDateUTC(new Date(ts));
            const bucket = dayMap.get(dayKey);
            if (bucket) {
              bucket.posts += 1;
              bucket.likes += likes;
              bucket.comments += comments;
              bucket.engagement += engagement;
            }

            allPosts.push({
              id: m.id,
              platform: 'instagram',
              caption: (m.caption || 'Publicación en Instagram').trim(),
              thumbnail: m.thumbnail_url || m.media_url || '',
              permalink: m.permalink || '',
              created_at: m.timestamp || '',
              likes,
              comments,
              shares: 0,
              engagement,
            });
          } else if (ts >= prevStartMs && ts < startMs) {
            prevPostsCount += 1;
            prevEngagement += engagement;
          }
        }

        // Optional: daily IG reach via instagram_manage_insights
        try {
          const ins = await metaGet<{
            data?: Array<{
              values?: Array<{ value?: number; end_time?: string }>;
            }>;
          }>(`/${encodeURIComponent(externalId)}/insights`, {
            metric: 'reach',
            period: 'day',
            since: sinceSec,
            until: untilSec,
            access_token: token,
          });
          const values = ins.data?.[0]?.values ?? [];
          if (values.length > 0) {
            summary.insights_available = true;
            for (const v of values) {
              const val = Number(v.value ?? 0);
              summary.reach += val;
              if (v.end_time) {
                const key = v.end_time.slice(0, 10);
                const bucket = dayMap.get(key);
                if (bucket) bucket.reach += val;
              }
            }
          }
        } catch (err) {
          const msg = err instanceof Error ? err.message.toLowerCase() : '';
          if (msg.includes('permission') || msg.includes('instagram_manage_insights')) {
            insightsHint = true;
          }
        }
      } catch (err) {
        summary.error = err instanceof Error ? err.message.slice(0, 180) : 'Error consultando Instagram.';
      }

      platformSummaries.push(summary);
    }
  }

  const totalFollowers = platformSummaries.reduce((acc, p) => acc + p.followers, 0);
  const totalPosts = platformSummaries.reduce((acc, p) => acc + p.posts_count, 0);
  const totalLikes = platformSummaries.reduce((acc, p) => acc + p.likes, 0);
  const totalComments = platformSummaries.reduce((acc, p) => acc + p.comments, 0);
  const totalShares = platformSummaries.reduce((acc, p) => acc + p.shares, 0);
  const totalEngagement = platformSummaries.reduce((acc, p) => acc + p.engagement, 0);
  const totalReach = platformSummaries.reduce((acc, p) => acc + p.reach, 0);

  const syncedAt = new Date().toISOString();
  const payload: SocialAnalyticsPayload = {
    client_id: clientId,
    range_days: rangeDays,
    synced_at: syncedAt,
    from_cache: false,
    connected_platforms: connectedPlatforms,
    insights_hint: insightsHint,
    totals: {
      followers: totalFollowers,
      posts: totalPosts,
      likes: totalLikes,
      comments: totalComments,
      shares: totalShares,
      engagement: totalEngagement,
      reach: totalReach,
      engagement_delta_pct: pctDelta(totalEngagement, prevEngagement),
      posts_delta_pct: pctDelta(totalPosts, prevPostsCount),
    },
    platforms: platformSummaries,
    series: Array.from(dayMap.values()),
    top_posts: allPosts.sort((a, b) => b.engagement - a.engagement).slice(0, 8),
  };

  // Persist to D1 cache
  try {
    await env.DB.prepare(
      `INSERT INTO social_analytics_cache (client_id, range_days, payload_json, synced_at)
       VALUES (?, ?, ?, ?)
       ON CONFLICT(client_id, range_days) DO UPDATE SET
         payload_json = excluded.payload_json,
         synced_at = excluded.synced_at`
    )
      .bind(clientId, rangeDays, JSON.stringify(payload), syncedAt)
      .run();
  } catch {
    // Non-fatal if cache write fails
  }

  return payload;
}
