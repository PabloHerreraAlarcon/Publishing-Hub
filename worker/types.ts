export interface Env {
  DB: D1Database;
  MEDIA: R2Bucket;
  ASSETS: Fetcher;
  PUBLIC_BASE_URL?: string;
  TOKEN_ENCRYPTION_KEY?: string;
  GEMINI_API_KEY?: string;
  GROQ_API_KEY?: string;
  OPENROUTER_API_KEY?: string;
  GEMINI_MODEL?: string;
  GROQ_MODEL?: string;
  OPENROUTER_MODEL?: string;
}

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
