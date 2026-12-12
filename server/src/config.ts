import { z } from 'zod';

const Env = z.object({
  PORT: z.coerce.number().int().default(4000),
  CORS_ORIGINS: z.string().default('http://localhost:5173'),
  SUPABASE_URL: z.url(),
  SUPABASE_ANON_KEY: z.string().min(20),
  GROQ_API_KEY: z.string().min(10),
  GROQ_MODEL: z.string().min(1),
  GROQ_MAX_TOKENS: z.coerce.number().int().min(200).max(4000).default(1200),
  GROQ_TIMEOUT_MS: z.coerce.number().int().min(2000).max(120000).default(30000),
  AI_RATE_LIMIT_PER_15MIN: z.coerce.number().int().min(1).default(20),
  // Optional: lead-source integrations. All server-side only.
  SUPABASE_SECRET_KEY: z.string().min(20).optional(),
  TOKEN_ENCRYPTION_KEY: z.string().min(40).optional(),
  META_APP_SECRET: z.string().min(16).optional(),
  META_VERIFY_TOKEN: z.string().min(16).optional(),
  META_GRAPH_VERSION: z.string().regex(/^v\d+\.\d+$/).default('v25.0'),
});
export type Config = z.infer<typeof Env>;

export function loadConfig(env = process.env): Config {
  // Accept the new sb_publishable_ key under either variable name.
  const blank = Object.fromEntries(Object.entries(env).filter(([, v]) => v !== ''));
  const r = Env.safeParse({ ...blank, SUPABASE_ANON_KEY: blank.SUPABASE_ANON_KEY ?? blank.SUPABASE_PUBLISHABLE_KEY });
  if (!r.success) {
    const missing = r.error.issues.map((i) => i.path.join('.')).join(', ');
    throw new Error(`Invalid server environment: ${missing}. See server/.env.example`);
  }
  return r.data;
}

export const PLAN_LIMITS = {
  free: { analysis: 10, reply: 0, follow_up: 0 },
  starter: { analysis: 100, reply: 300, follow_up: 100 },
  pro: { analysis: 300, reply: 1000, follow_up: 300 },
} as const;
export type Plan = keyof typeof PLAN_LIMITS;
export type UsageKind = 'analysis' | 'reply' | 'follow_up';
