export type Platform =
  | 'instagram'
  | 'facebook'
  | 'linkedin'
  | 'youtube'
  | 'google_business'
  | 'tiktok';

export type PostFormat = 'post' | 'carrusel' | 'reel' | 'historia';

export type PostStatus = 'pending' | 'approved' | 'changes_requested' | 'published';

export type AuthorRole = 'client' | 'manager';

export type GlobalRole = 'admin' | 'manager' | 'client';

export interface AuthUser {
  id: string;
  name: string;
  email: string;
  title: string;
  global_role: GlobalRole;
  active: boolean;
  client_ids: string[];
  created_at: string;
}

export interface CommentItem {
  id: string;
  post_id: string;
  author_user_id?: string;
  author_name: string;
  author_title?: string;
  author_role: AuthorRole;
  body: string;
  resolved: boolean;
  created_at: string;
}

export interface PostPublicationItem {
  id: string;
  post_id: string;
  platform: Platform;
  status: 'pending' | 'publishing' | 'published' | 'failed';
  external_post_id: string;
  permalink: string;
  error_message: string;
  published_at: string;
  updated_at: string;
}

export interface SocialAccountItem {
  id: string;
  client_id: string;
  platform: Platform;
  account_name: string;
  account_handle: string;
  external_account_id: string;
  token_expires_at: string;
  status: 'connected' | 'error';
  last_error: string;
  created_at: string;
  updated_at: string;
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

export interface YouTubeDiscoveredChannel {
  channel_id: string;
  title: string;
  handle: string;
  subscribers: number;
}

export interface PostItem {
  id: string;
  client_id: string;
  title: string;
  scheduled_date: string; // YYYY-MM-DD
  scheduled_time: string; // HH:MM
  platform: Platform;
  platforms: Platform[];
  format: PostFormat;
  pillar: string;
  copy: string;
  hashtags: string;
  image_url: string;
  media_urls: string[];
  status: PostStatus;
  auto_publish?: boolean;
  hidden_from_client?: boolean;
  status_updated_by?: string;
  status_updated_at?: string;
  created_at: string;
  updated_at: string;
  comments: CommentItem[];
  publications?: PostPublicationItem[];
}

export interface ClientStats {
  total: number;
  pending: number;
  approved: number;
  changes_requested: number;
  published: number;
  unresolved_comments: number;
}

export interface ClientItem {
  id: string;
  name: string;
  handle: string;
  industry: string;
  location: string;
  brand_color: string;
  use_brand_theme?: boolean;
  logo_initials: string;
  logo_url: string;
  icon_url: string;
  contact_name: string;
  share_token: string;
  agency_note: string;
  brand_voice: string;
  target_audience: string;
  services: string;
  default_cta: string;
  brand_rules: string;
  whatsapp_phone?: string;
  og_title?: string;
  og_description?: string;
  created_at: string;
  stats?: ClientStats;
  connected_platforms?: Platform[];
}

export type AiProvider = 'gemini' | 'groq' | 'openrouter' | 'local';

export interface AiConfigStatus {
  provider: AiProvider;
  hasGeminiKey: boolean;
  hasGroqKey: boolean;
  hasOpenRouterKey: boolean;
  maskedKey: string;
  model: string;
  activeEngine: AiProvider;
}

export interface GenerateCopyResult {
  copy: string;
  hashtags: string;
  engine:
    | 'gemini-vision'
    | 'gemini-text'
    | 'groq-vision'
    | 'groq-text'
    | 'openrouter-vision'
    | 'openrouter-text'
    | 'editorial-local';
  readImagesCount: number;
  note?: string;
}

export interface PortalPayload {
  client: ClientItem;
  posts: PostItem[];
}

export interface SocialAnalyticsDayPoint {
  date: string;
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

export interface NotificationItem {
  id: string;
  client_id: string;
  client_name?: string;
  post_id: string;
  actor_name: string;
  event_type: 'post_approved' | 'post_changes_requested' | 'post_pending' | 'comment_added';
  title: string;
  body: string;
  is_read: boolean;
  created_at: string;
}
