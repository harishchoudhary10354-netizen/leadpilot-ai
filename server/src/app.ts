import express, { type NextFunction, type Request, type Response } from 'express';
import helmet from 'helmet';
import cors from 'cors';
import { rateLimit } from 'express-rate-limit';
import { z, ZodError } from 'zod';
import { PLAN_LIMITS } from './config.js';
import type { Lead, Repo } from './repo/types.js';
import { NotFoundError } from './repo/supabase.js';
import { AiError, type LlmClient } from './services/groq.js';
import { analyzeLead, generateFollowUps, generateMessage } from './services/ai.js';
import { assertQuota, HttpError, saveAnalysis } from './pipeline.js';
import { mountIntegrationRoutes, mountWebhooks, type IntegrationDeps } from './webhooks.js';
import { categorize, effectiveScore } from './services/scoring.js';
import { buildAlerts, buildToday, isStale } from './today.js';
import { AgencyPatch, AnalyzeEnquiry, GenerateMessage, LeadInput, LeadPatch, LeadQuery, TONES, Uuid } from './schemas.js';

export interface Deps {
  /** Verify a bearer token; return the user's id + a repo scoped to them, or null. */
  authenticate(token: string): Promise<{ userId: string; repo: Repo } | null>;
  llm: LlmClient;
  corsOrigins: string[];
  aiRateLimit: number;
  /** Optional: lead-source integrations (needs Supabase secret key + encryption key). */
  integrations?: IntegrationDeps;
}

type AuthedReq = Request & { userId: string; repo: Repo };


export function createApp(deps: Deps) {
  const app = express();
  app.disable('x-powered-by');
  app.set('trust proxy', 1);
  app.use(helmet());
  app.use(cors({ origin: deps.corsOrigins, methods: ['GET', 'POST', 'PATCH', 'DELETE'], allowedHeaders: ['Authorization', 'Content-Type'] }));
  mountWebhooks(app, deps.integrations, deps.llm); // public, signature/key-verified, raw body
  app.use(express.json({ limit: '32kb' }));
  app.use('/api', rateLimit({ windowMs: 15 * 60_000, limit: 600, standardHeaders: 'draft-8', legacyHeaders: false }));

  app.get('/api/health', (_req, res) => { res.json({ ok: true }); });

  // ---------- auth ----------
  app.use('/api', async (req: Request, _res: Response, next: NextFunction) => {
    const h = req.header('authorization') ?? '';
    const token = h.startsWith('Bearer ') ? h.slice(7).trim() : '';
    if (!token || token.length > 4096) return next(new HttpError(401, 'unauthorized', 'Sign in required.'));
    const auth = await deps.authenticate(token).catch(() => null);
    if (!auth) return next(new HttpError(401, 'unauthorized', 'Session expired. Please sign in again.'));
    Object.assign(req, auth);
    next();
  });

  const aiLimiter = rateLimit({
    windowMs: 15 * 60_000,
    limit: deps.aiRateLimit,
    keyGenerator: (req) => (req as AuthedReq).userId,
    standardHeaders: 'draft-8',
    legacyHeaders: false,
    handler: (_req, res) => { res.status(429).json({ error: { code: 'rate_limited', message: 'Too many AI requests. Please wait a few minutes.' } }); },
  });

  const r = (req: Request) => req as AuthedReq;
  const id = (req: Request, key = 'id') => {
    const p = Uuid.safeParse(req.params[key]);
    if (!p.success) throw new HttpError(400, 'invalid_id', 'Invalid id.');
    return p.data;
  };
  const mustLead = async (repo: Repo, leadId: string) => {
    const l = await repo.getLead(leadId);
    if (!l) throw new HttpError(404, 'not_found', 'Lead not found.');
    return l;
  };
  // ---------- account ----------
  app.get('/api/me', async (req, res) => {
    const { repo, userId } = r(req);
    const [agency, usage] = await Promise.all([repo.getAgency(), repo.usageThisMonth()]);
    res.json({ userId, agency, usage, limits: PLAN_LIMITS[agency.plan] });
  });

  app.patch('/api/agency', async (req, res) => {
    const patch = AgencyPatch.parse(req.body);
    const agency = await r(req).repo.updateAgency(patch);
    await r(req).repo.logActivity('settings_updated', null, { fields: Object.keys(patch) });
    res.json({ agency });
  });

  // ---------- leads ----------
  app.get('/api/leads', async (req, res) => {
    res.json({ leads: await r(req).repo.listLeads(LeadQuery.parse(req.query)) });
  });

  app.post('/api/leads', async (req, res) => {
    const data = LeadInput.parse(req.body);
    const lead = await r(req).repo.createLead(data);
    await r(req).repo.logActivity('lead_created', lead.id, {});
    res.status(201).json({ lead });
  });

  app.get('/api/leads/:id', async (req, res) => {
    const { repo } = r(req);
    const lead = await mustLead(repo, id(req));
    const [analyses, messages, sequences, activity] = await Promise.all([
      repo.listFor('lead_analyses', lead.id), repo.listFor('generated_messages', lead.id),
      repo.listFor('follow_up_sequences', lead.id), repo.listActivity(50, lead.id),
    ]);
    res.json({ lead, analyses, messages, sequences, activity });
  });

  app.patch('/api/leads/:id', async (req, res) => {
    const { repo } = r(req);
    const before = { ...(await mustLead(repo, id(req))) };
    const { score_note, ...patch } = LeadPatch.parse(req.body);
    const write: Record<string, unknown> = { ...patch };
    if ('manual_score' in patch) {
      const eff = effectiveScore(before.ai_score, patch.manual_score ?? null);
      write.score_category = eff == null ? null : categorize(eff);
    }
    const lead = await repo.updateLead(before.id, write);
    if (patch.status && patch.status !== before.status)
      await repo.logActivity('status_changed', before.id, { from: before.status, to: patch.status });
    if ('manual_score' in patch && patch.manual_score !== before.manual_score)
      await repo.logActivity('score_adjusted', before.id, { from: before.manual_score ?? before.ai_score, to: patch.manual_score, note: score_note ?? '' });
    if ('next_follow_up_at' in patch && patch.next_follow_up_at !== before.next_follow_up_at)
      await repo.logActivity(patch.next_follow_up_at ? 'reminder_set' : 'reminder_cleared', before.id, patch.next_follow_up_at ? { at: patch.next_follow_up_at } : {});
    const other = Object.keys(patch).filter((k) => !['status', 'manual_score', 'next_follow_up_at'].includes(k));
    if (other.length) await repo.logActivity('lead_updated', before.id, { fields: other });
    res.json({ lead });
  });

  app.delete('/api/leads/:id', async (req, res) => {
    const ok = await r(req).repo.deleteLead(id(req));
    if (!ok) throw new HttpError(404, 'not_found', 'Lead not found.');
    await r(req).repo.logActivity('lead_deleted', null, {});
    res.status(204).end();
  });

  // ---------- AI ----------
  app.post('/api/ai/analyze-enquiry', aiLimiter, async (req, res) => {
    const { repo } = r(req);
    const input = AnalyzeEnquiry.parse(req.body);
    const agency = await assertQuota(repo, 'analysis');
    const draft = {
      name: input.name || 'Unnamed lead', company: input.company || null, service: null,
      budget: null, timeline: null, enquiry: input.enquiry,
    } as Lead;
    const a = await analyzeLead(deps.llm, agency, draft);
    const x = a.extracted;
    const lead = await repo.createLead({
      name: draft.name, email: input.email || null, enquiry: input.enquiry, source: 'ai_enquiry',
      company: input.company || x.company || null, service: x.service ?? null,
      budget: x.budget ?? null, timeline: x.timeline ?? null,
    });
    await repo.logActivity('lead_created', lead.id, { source: 'ai_enquiry' });
    res.status(201).json(await saveAnalysis(repo, lead, a));
  });

  app.post('/api/leads/:id/analyze', aiLimiter, async (req, res) => {
    const { repo } = r(req);
    const lead = await mustLead(repo, id(req));
    if (lead.enquiry.trim().length < 20) throw new HttpError(400, 'enquiry_too_short', 'Add the customer enquiry (at least 20 characters) before analysing.');
    const agency = await assertQuota(repo, 'analysis');
    res.json(await saveAnalysis(repo, lead, await analyzeLead(deps.llm, agency, lead)));
  });

  app.post('/api/leads/:id/messages', aiLimiter, async (req, res) => {
    const { repo } = r(req);
    const lead = await mustLead(repo, id(req));
    const opts = GenerateMessage.parse(req.body);
    const agency = await assertQuota(repo, 'reply');
    const msg = await generateMessage(deps.llm, agency, lead, opts);
    const row = await repo.insert('generated_messages', { lead_id: lead.id, ...opts, ...msg });
    await repo.recordUsage('reply');
    await repo.logActivity('message_generated', lead.id, { kind: opts.kind });
    res.status(201).json({ message: row });
  });

  app.post('/api/messages/:id/approve', async (req, res) => {
    const row = await r(req).repo.update('generated_messages', id(req), { approved_at: new Date().toISOString() });
    if (!row) throw new HttpError(404, 'not_found', 'Message not found.');
    await r(req).repo.logActivity('message_approved', (row.lead_id as string) ?? null, {});
    res.json({ message: row });
  });

  app.post('/api/leads/:id/follow-ups', aiLimiter, async (req, res) => {
    const { repo } = r(req);
    const lead = await mustLead(repo, id(req));
    const { tone } = z.object({ tone: z.enum(TONES).default('professional') }).parse(req.body ?? {});
    const agency = await assertQuota(repo, 'follow_up');
    const steps = await generateFollowUps(deps.llm, agency, lead, tone);
    const row = await repo.insert('follow_up_sequences', { lead_id: lead.id, steps, status: 'pending' });
    const first = new Date(Date.now() + steps[0].send_after_days * 86_400_000).toISOString();
    await repo.updateLead(lead.id, { next_follow_up_at: first });
    await repo.recordUsage('follow_up');
    await repo.logActivity('follow_ups_generated', lead.id, {});
    res.status(201).json({ sequence: row });
  });

  app.patch('/api/follow-ups/:id', async (req, res) => {
    const { status } = z.object({ status: z.enum(['pending', 'completed', 'cancelled']) }).parse(req.body);
    const row = await r(req).repo.update('follow_up_sequences', id(req), { status });
    if (!row) throw new HttpError(404, 'not_found', 'Sequence not found.');
    if (status !== 'pending' && row.lead_id) await r(req).repo.updateLead(row.lead_id as string, { next_follow_up_at: null });
    res.json({ sequence: row });
  });

  mountIntegrationRoutes(app, deps.integrations);

  // ---------- dashboard ----------
  app.get('/api/dashboard', async (req, res) => {
    const { repo } = r(req);
    const [leads, activity] = await Promise.all([repo.listLeads({}), repo.listActivity(10)]);
    const by = (k: string) => leads.filter((l) => l.score_category === k).length;
    const statusCounts: Record<string, number> = {};
    for (const l of leads) statusCounts[l.status] = (statusCounts[l.status] ?? 0) + 1;
    const now = Date.now() + 86_400_000; // due within 24h or overdue
    res.json({
      total: leads.length, hot: by('hot'), warm: by('warm'), cold: by('cold'),
      unscored: leads.filter((l) => !l.score_category).length,
      pendingFollowUps: leads.filter((l) => l.next_follow_up_at && Date.parse(l.next_follow_up_at) <= now && !['won', 'lost'].includes(l.status)).length,
      statusCounts,
      recentLeads: leads.slice(0, 5),
      goingCold: leads.filter((l) => isStale(l, Date.now())).length,
      activity,
    });
  });

  // ---------- today: reminders, new leads, leads going cold ----------
  app.get('/api/today', async (req, res) => {
    // The browser sends its local midnight so "today" matches the user's day, not the server's.
    const { end } = z.object({ end: z.coerce.number().int().positive().optional() }).parse(req.query);
    const now = Date.now();
    const fallback = new Date(); fallback.setUTCHours(24, 0, 0, 0);
    const endOfToday = end && Math.abs(end - now) <= 2 * 86_400_000 ? end : fallback.getTime();
    res.json(buildToday(await r(req).repo.listLeads({}), now, endOfToday));
  });

  // ---------- alerts: new leads and messages, for the notification bell ----------
  app.get('/api/alerts', async (req, res) => {
    const { repo } = r(req);
    const [activity, leads] = await Promise.all([repo.listActivity(60), repo.listLeads({})]);
    res.json({ alerts: buildAlerts(activity, leads).slice(0, 20) });
  });

  app.use('/api', (_req, _res, next) => next(new HttpError(404, 'not_found', 'Route not found.')));

  // ---------- errors (no customer data in logs) ----------
  app.use((err: unknown, _req: Request, res: Response, _next: NextFunction) => {
    if (err instanceof HttpError) return res.status(err.status).json({ error: { code: err.code, message: err.message } });
    if (err instanceof ZodError)
      return res.status(400).json({ error: { code: 'invalid_request', message: `Please check: ${[...new Set(err.issues.map((i) => String(i.path[0] ?? 'request').replace(/_/g, ' ')))].join(', ')}.`, fields: err.issues.map((i) => ({ path: i.path.join('.'), message: i.message })) } });
    if (err instanceof AiError) {
      const status = err.code === 'rate_limited' ? 429 : err.code === 'invalid_output' ? 502 : 503;
      return res.status(status).json({ error: { code: `ai_${err.code}`, message: err.message } });
    }
    // The database hasn't had the latest migration run yet (missing column or grant).
    const dbCode = (err as { code?: string })?.code;
    if (dbCode === 'PGRST204' || dbCode === '42703')
      return res.status(409).json({ error: { code: 'migration_needed', message: 'This setting needs a quick database update. Run the latest file in supabase/migrations in the Supabase SQL editor.' } });
    if (err instanceof NotFoundError) return res.status(404).json({ error: { code: 'not_found', message: 'Not found.' } });
    const e = err as { type?: string; status?: number };
    if (e?.type === 'entity.too.large') return res.status(413).json({ error: { code: 'too_large', message: 'Request too large.' } });
    if (e?.type === 'entity.parse.failed') return res.status(400).json({ error: { code: 'invalid_json', message: 'Invalid JSON.' } });
    console.error('unhandled error:', (err as Error)?.message);
    res.status(500).json({ error: { code: 'server_error', message: 'Something went wrong.' } });
  });

  return app;
}
