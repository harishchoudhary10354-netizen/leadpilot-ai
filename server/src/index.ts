import { createClient } from '@supabase/supabase-js';
import { createApp } from './app.js';
import { loadConfig } from './config.js';
import { supabaseRepo, userClient } from './repo/supabase.js';
import { createGroqClient } from './services/groq.js';

const cfg = loadConfig();
const authClient = createClient(cfg.SUPABASE_URL, cfg.SUPABASE_ANON_KEY, {
  auth: { persistSession: false, autoRefreshToken: false },
});

const app = createApp({
  corsOrigins: cfg.CORS_ORIGINS.split(',').map((s) => s.trim()).filter(Boolean),
  aiRateLimit: cfg.AI_RATE_LIMIT_PER_15MIN,
  llm: createGroqClient({
    apiKey: cfg.GROQ_API_KEY, model: cfg.GROQ_MODEL,
    maxTokens: cfg.GROQ_MAX_TOKENS, timeoutMs: cfg.GROQ_TIMEOUT_MS,
  }),
  async authenticate(token) {
    const { data, error } = await authClient.auth.getUser(token);
    if (error || !data.user) return null;
    return { userId: data.user.id, repo: supabaseRepo(userClient(cfg.SUPABASE_URL, cfg.SUPABASE_ANON_KEY, token), data.user.id) };
  },
});

app.listen(cfg.PORT, () => console.log(`LeadPilot API listening on :${cfg.PORT}`));
