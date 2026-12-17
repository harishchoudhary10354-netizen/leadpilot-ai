import { beforeEach, describe, expect, it } from 'vitest';
import request from 'supertest';
import type { ZodType } from 'zod';
import { createApp } from './app.js';
import { createMemoryStore, memoryRepo } from './repo/memory.js';
import { AiError, createGroqClient, type LlmClient } from './services/groq.js';

const analysisOut = {
  criteria: {
    budget_fit: { points: 20, reason: 'Budget $4k stated, above minimum' },
    service_fit: { points: 25, reason: 'SEO is offered' },
    timeline: { points: 15, reason: 'Wants to start next month' },
    buying_intent: { points: 15, reason: 'Asked for a proposal' },
    completeness: { points: 8, reason: 'Most details present' },
  },
  known_facts: ['Budget about $4,000/month'], assumptions: ['Likely B2B'], missing_info: ['Website URL'],
  summary: 'Strong SEO lead', extracted: { service: 'SEO', budget: '$4,000/month', timeline: 'next month', company: null },
};

/** Fake LLM: returns queued outputs, validated through the real schema. */
function fakeLlm(queue: unknown[]): LlmClient {
  return {
    model: 'fake-model',
    async json<T>({ schema }: { schema: ZodType<T> }) {
      const next = queue.shift();
      if (next instanceof Error) throw next;
      const r = schema.safeParse(next);
      if (!r.success) throw new AiError('invalid_output', 'bad');
      return r.data;
    },
  };
}

let store: ReturnType<typeof createMemoryStore>;
let queue: unknown[];
const TOKENS: Record<string, string> = { 'tok-alice': 'alice', 'tok-bob': 'bob' };

function app(aiRateLimit = 50) {
  return createApp({
    corsOrigins: ['http://localhost:5173'],
    aiRateLimit,
    llm: fakeLlm(queue),
    async authenticate(t) { const u = TOKENS[t]; return u ? { userId: u, repo: memoryRepo(store, u) } : null; },
  });
}
const A = { Authorization: 'Bearer tok-alice' };
const B = { Authorization: 'Bearer tok-bob' };
const enquiry = 'Hi, we are a dental clinic in Austin looking for SEO. Budget about $4,000/month, want to start next month. Can you send a proposal?';

beforeEach(() => { store = createMemoryStore(); queue = []; });

describe('auth', () => {
  it('health is public', async () => { await request(app()).get('/api/health').expect(200); });
  it('rejects missing and invalid tokens', async () => {
    await request(app()).get('/api/leads').expect(401);
    await request(app()).get('/api/leads').set({ Authorization: 'Bearer nope' }).expect(401);
  });
  it('sets security headers', async () => {
    const r = await request(app()).get('/api/health');
    expect(r.headers['x-content-type-options']).toBe('nosniff');
    expect(r.headers['x-powered-by']).toBeUndefined();
  });
});

describe('leads CRUD', () => {
  it('creates, lists, searches, edits and deletes', async () => {
    const a = app();
    const c = await request(a).post('/api/leads').set(A).send({ name: 'Jane', company: 'Acme', email: 'jane@acme.com', enquiry }).expect(201);
    const lid = c.body.lead.id;
    expect((await request(a).get('/api/leads?q=acme').set(A)).body.leads).toHaveLength(1);
    expect((await request(a).get('/api/leads?q=zzz').set(A)).body.leads).toHaveLength(0);
    const u = await request(a).patch(`/api/leads/${lid}`).set(A).send({ status: 'contacted' }).expect(200);
    expect(u.body.lead.status).toBe('contacted');
    expect(u.body.lead.enquiry).toBe(enquiry); // partial update keeps other fields
    expect(u.body.lead.company).toBe('Acme');
    expect((await request(a).get('/api/leads?status=contacted').set(A)).body.leads).toHaveLength(1);
    const d = await request(a).get(`/api/leads/${lid}`).set(A).expect(200);
    expect(d.body.activity.map((x: { action: string }) => x.action)).toContain('status_changed');
    await request(a).delete(`/api/leads/${lid}`).set(A).expect(204);
    await request(a).get(`/api/leads/${lid}`).set(A).expect(404);
  });
  it('rejects invalid input', async () => {
    const a = app();
    const r = await request(a).post('/api/leads').set(A).send({ name: '', email: 'not-an-email' }).expect(400);
    expect(r.body.error.code).toBe('invalid_request');
    await request(a).post('/api/leads').set(A).send({ name: 'x', status: 'bogus' }).expect(400);
    await request(a).get('/api/leads/not-a-uuid').set(A).expect(400);
    await request(a).post('/api/leads').set(A).set('Content-Type', 'application/json').send('{bad').expect(400);
  });
  it('limits request size', async () => {
    await request(app()).post('/api/leads').set(A).send({ name: 'x', enquiry: 'a'.repeat(40_000) }).expect(413);
  });
  it('manual score adjustment recategorizes and is logged', async () => {
    const a = app();
    const lid = (await request(a).post('/api/leads').set(A).send({ name: 'Jane', enquiry })).body.lead.id;
    const r = await request(a).patch(`/api/leads/${lid}`).set(A).send({ manual_score: 72, score_note: 'Referred by client' }).expect(200);
    expect(r.body.lead.score_category).toBe('hot');
    const d = await request(a).get(`/api/leads/${lid}`).set(A);
    expect(d.body.activity.find((x: { action: string }) => x.action === 'score_adjusted').details.note).toBe('Referred by client');
  });
});

describe('data isolation', () => {
  it('bob cannot read, edit, delete or analyse alice\'s lead', async () => {
    const a = app();
    const lid = (await request(a).post('/api/leads').set(A).send({ name: 'Secret', enquiry })).body.lead.id;
    await request(a).get(`/api/leads/${lid}`).set(B).expect(404);
    await request(a).patch(`/api/leads/${lid}`).set(B).send({ status: 'lost' }).expect(404);
    await request(a).delete(`/api/leads/${lid}`).set(B).expect(404);
    await request(a).post(`/api/leads/${lid}/analyze`).set(B).expect(404);
    expect((await request(a).get('/api/leads').set(B)).body.leads).toHaveLength(0);
    expect((await request(a).get('/api/dashboard').set(B)).body.total).toBe(0);
  });
});

describe('AI', () => {
  it('analyses a pasted enquiry, stores lead + analysis, explains score', async () => {
    queue.push(analysisOut);
    const r = await request(app()).post('/api/ai/analyze-enquiry').set(A).send({ enquiry, name: 'Dr Lee' }).expect(201);
    expect(r.body.analysis.score).toBe(83);
    expect(r.body.analysis.category).toBe('hot');
    expect(r.body.analysis.breakdown.budget_fit.reason).toMatch(/Budget/);
    expect(r.body.lead.service).toBe('SEO');
    expect(r.body.lead.score_category).toBe('hot');
    const dash = (await request(app()).get('/api/dashboard').set(A)).body;
    expect(dash).toMatchObject({ total: 1, hot: 1, warm: 0, cold: 0 });
  });
  it('rejects invalid AI output without saving anything', async () => {
    queue.push({ criteria: { budget_fit: { points: 'lots' } } });
    const r = await request(app()).post('/api/ai/analyze-enquiry').set(A).send({ enquiry }).expect(502);
    expect(r.body.error.code).toBe('ai_invalid_output');
    expect(store.leads).toHaveLength(0);
  });
  it('maps provider failures to clean errors', async () => {
    queue.push(new AiError('rate_limited', 'slow down'));
    await request(app()).post('/api/ai/analyze-enquiry').set(A).send({ enquiry }).expect(429);
    queue.push(new AiError('unavailable', 'down'));
    await request(app()).post('/api/ai/analyze-enquiry').set(A).send({ enquiry }).expect(503);
  });
  it('requires an enquiry of reasonable length', async () => {
    await request(app()).post('/api/ai/analyze-enquiry').set(A).send({ enquiry: 'hi' }).expect(400);
  });
  it('generates a reply that starts unapproved, then approves it', async () => {
    const a = app();
    const lid = (await request(a).post('/api/leads').set(A).send({ name: 'Jane', enquiry })).body.lead.id;
    queue.push({ subject: 'Re: SEO for your clinic', body: 'Hi Jane, thanks for reaching out about SEO...' });
    const m = await request(a).post(`/api/leads/${lid}/messages`).set(A).send({ kind: 'initial_professional', tone: 'friendly', length: 'short' }).expect(201);
    expect(m.body.message.approved_at).toBeUndefined();
    const ok = await request(a).post(`/api/messages/${m.body.message.id}/approve`).set(A).expect(200);
    expect(ok.body.message.approved_at).toBeTruthy();
    await request(a).post(`/api/leads/${lid}/messages`).set(A).send({ kind: 'spam_blast' }).expect(400);
  });
  it('generates a 3-step follow-up sequence and sets next follow-up', async () => {
    const a = app();
    const lid = (await request(a).post('/api/leads').set(A).send({ name: 'Jane', enquiry })).body.lead.id;
    const step = (l: string, d: number) => ({ label: l, send_after_days: d, subject: 's', body: 'b' });
    queue.push({ steps: [step('First', 2), step('Second', 5), step('Final', 10)] });
    const r = await request(a).post(`/api/leads/${lid}/follow-ups`).set(A).send({}).expect(201);
    expect(r.body.sequence.steps).toHaveLength(3);
    const lead = (await request(a).get(`/api/leads/${lid}`).set(A)).body.lead;
    expect(lead.next_follow_up_at).toBeTruthy();
  });
  it('enforces plan quotas server-side', async () => {
    const a = app();
    await request(a).get('/api/me').set(A); // creates agency
    store.agencies[0].plan = 'free';
    const lid = (await request(a).post('/api/leads').set(A).send({ name: 'Jane', enquiry })).body.lead.id;
    const r = await request(a).post(`/api/leads/${lid}/messages`).set(A).send({ kind: 'follow_up' }).expect(402);
    expect(r.body.error.code).toBe('quota_exceeded');
    for (let i = 0; i < 10; i++) store.usage.push({ agency_id: store.agencies[0].id, kind: 'analysis', created_at: new Date().toISOString() });
    await request(a).post(`/api/leads/${lid}/analyze`).set(A).expect(402);
  });
  it('rate-limits AI endpoints per user', async () => {
    const a = app(2);
    for (let i = 0; i < 2; i++) await request(a).post('/api/ai/analyze-enquiry').set(A).send({ enquiry: 'x' }).expect(400);
    await request(a).post('/api/ai/analyze-enquiry').set(A).send({ enquiry }).expect(429);
    await request(a).post('/api/ai/analyze-enquiry').set(B).send({ enquiry: 'x' }).expect(400); // other user unaffected
  });
});

describe('groq client', () => {
  const mk = (responses: (() => Response)[]) => createGroqClient({
    apiKey: 'k'.repeat(20), model: 'm', maxTokens: 300, timeoutMs: 5000,
    fetchImpl: (async () => responses.shift()!()) as typeof fetch,
  });
  const ok = (content: string) => () => new Response(JSON.stringify({ choices: [{ message: { content } }] }), { status: 200 });

  it('retries once on invalid JSON then succeeds', async () => {
    const { z: zz } = await import('zod');
    const c = mk([ok('not json'), ok('{"a":1}')]);
    expect(await c.json({ system: '', user: '', schema: zz.object({ a: zz.number() }) })).toEqual({ a: 1 });
  });
  it('throws invalid_output after two bad responses', async () => {
    const { z: zz } = await import('zod');
    const c = mk([ok('{"a":"x"}'), ok('{"a":"y"}')]);
    await expect(c.json({ system: '', user: '', schema: zz.object({ a: zz.number() }) })).rejects.toMatchObject({ code: 'invalid_output' });
  });
  it('maps 429 and 500', async () => {
    const { z: zz } = await import('zod');
    await expect(mk([() => new Response('', { status: 429 })]).json({ system: '', user: '', schema: zz.object({}) })).rejects.toMatchObject({ code: 'rate_limited' });
    await expect(mk([() => new Response('', { status: 500 })]).json({ system: '', user: '', schema: zz.object({}) })).rejects.toMatchObject({ code: 'unavailable' });
  });
  it('maps network failure', async () => {
    const { z: zz } = await import('zod');
    const c = createGroqClient({ apiKey: 'k'.repeat(20), model: 'm', maxTokens: 300, timeoutMs: 5000, fetchImpl: (async () => { throw new TypeError('fetch failed'); }) as typeof fetch });
    await expect(c.json({ system: '', user: '', schema: zz.object({}) })).rejects.toMatchObject({ code: 'unavailable' });
  });
});

describe('today and reminders', () => {
  it('shows a reminder on the Today list and clears it', async () => {
    const a = app();
    const id = (await request(a).post('/api/leads').set(A).send({ name: 'Rem', status: 'contacted' })).body.lead.id;
    const end = new Date(); end.setHours(24, 0, 0, 0);
    await request(a).patch(`/api/leads/${id}`).set(A).send({ next_follow_up_at: new Date(Date.now() - 60_000).toISOString() }).expect(200);
    let t = (await request(a).get(`/api/today?end=${end.getTime()}`).set(A)).body;
    expect([...t.overdue, ...t.dueToday].map((l: { id: string }) => l.id)).toContain(id);
    expect((await request(a).get('/api/today').set(B)).body.dueToday).toHaveLength(0);
    await request(a).patch(`/api/leads/${id}`).set(A).send({ next_follow_up_at: null }).expect(200);
    t = (await request(a).get(`/api/today?end=${end.getTime()}`).set(A)).body;
    expect([...t.overdue, ...t.dueToday]).toHaveLength(0);
  });
  it('rejects a bad end time', async () => {
    await request(app()).get('/api/today?end=abc').set(A).expect(400);
  });
});
