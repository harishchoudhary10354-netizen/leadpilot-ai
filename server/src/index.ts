import { createClient } from '@supabase/supabase-js';
import { createApp } from './app.js';
import { loadConfig } from './config.js';
import { serviceClient, supabaseRepo, userClient } from './repo/supabase.js';
import { createCipher, createMetaApi, supabaseChatStore, supabaseIntegrationStore } from './integrations.js';
import type { IntegrationDeps } from './webhooks.js';
import { createGroqClient } from './services/groq.js';

const cfg = loadConfig();
const authClient = createClient(cfg.SUPABASE_URL, cfg.SUPABASE_ANON_KEY, {
  auth: { persistSession: false, autoRefreshToken: false },
});

let integrations: IntegrationDeps | undefined;
if (cfg.SUPABASE_SECRET_KEY && cfg.TOKEN_ENCRYPTION_KEY) {
  const svc = serviceClient(cfg.SUPABASE_URL, cfg.SUPABASE_SECRET_KEY);
  integrations = {
    store: supabaseIntegrationStore(svc),
    chat: supabaseChatStore(svc),
    cipher: createCipher(cfg.TOKEN_ENCRYPTION_KEY),
    meta: createMetaApi(cfg.META_GRAPH_VERSION),
    metaAppSecret: cfg.META_APP_SECRET,
    metaVerifyToken: cfg.META_VERIFY_TOKEN,
    repoForAgency: (agencyId) => supabaseRepo(svc, { agencyId, service: true }),
  };
}
console.log(`Integrations: ${integrations ? 'on' : 'off'}; Meta webhooks: ${integrations?.metaAppSecret ? 'on' : 'off'}`);

const app = createApp({
  integrations,
  corsOrigins: cfg.CORS_ORIGINS.split(',').map((s) => s.trim()).filter(Boolean),
  aiRateLimit: cfg.AI_RATE_LIMIT_PER_15MIN,
  llm: createGroqClient({
    apiKey: cfg.GROQ_API_KEY, model: cfg.GROQ_MODEL,
    maxTokens: cfg.GROQ_MAX_TOKENS, timeoutMs: cfg.GROQ_TIMEOUT_MS,
  }),
  async authenticate(token) {
    const { data, error } = await authClient.auth.getUser(token);
    if (error || !data.user) return null;
    return { userId: data.user.id, repo: supabaseRepo(userClient(cfg.SUPABASE_URL, cfg.SUPABASE_ANON_KEY, token), { ownerId: data.user.id }) };
  },
});

app.listen(cfg.PORT, () => console.log(`LeadPilot API listening on :${cfg.PORT}`));
