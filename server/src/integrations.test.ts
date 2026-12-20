import { beforeEach, describe, expect, it, vi } from 'vitest';
import request from 'supertest';
import { createHmac, randomBytes } from 'node:crypto';
import type { ZodType } from 'zod';
import { createApp } from './app.js';
import { createMemoryStore, memoryRepo } from './repo/memory.js';
import { createCipher, memoryChatStore, memoryIntegrationStore, MetaApiError, type MetaApi } from './integrations.js';
import type { LlmClient } from './services/groq.js';

const APP_SECRET = 'test-app-secret-1234567890';
const VERIFY = 'verify-token-1234567890';
const llm: LlmClient = { model: 'fake', async json<T>({ schema }: { schema: ZodType<T> }) {
  const shape = schema.safeParse({ subject: 's', body: 'b' });
  if (shape.success) return shape.data;
  const c = (p: number) => ({ points: p, reason: 'r' });
  return schema.parse({ criteria: { budget_fit: c(20), service_fit: c(20), timeline: c(10), buying_intent: c(10), completeness: c(5) }, known_facts: [], assumptions: [], missing_info: [], summary: 's' });
} };

let store: ReturnType<typeof createMemoryStore>;
let integ: ReturnType<typeof memoryIntegrationStore>;
let chat: ReturnType<typeof memoryChatStore>;
let meta: MetaApi & { sent: unknown[] };
const cipher = createCipher(randomBytes(32).toString('base64'));

function app() {
  return createApp({
    corsOrigins: ['http://x'], aiRateLimit: 50, llm,
    async authenticate(t) { return t === 'tok-a' ? { userId: 'a', repo: memoryRepo(store, 'a') } : t === 'tok-b' ? { userId: 'b', repo: memoryRepo(store, 'b') } : null; },
    integrations: { store: integ, chat, cipher, meta, metaAppSecret: `other-app-secret-0000000000,${APP_SECRET}`, metaVerifyToken: VERIFY, repoForAgency: (id) => memoryRepo(store, '', id) },
  });
}
const A = { Authorization: 'Bearer tok-a' };
const B = { Authorization: 'Bearer tok-b' };
const sign = (body: string) => 'sha256=' + createHmac('sha256', APP_SECRET).update(body).digest('hex');

beforeEach(() => {
  store = createMemoryStore(); integ = memoryIntegrationStore(); chat = memoryChatStore();
  meta = {
    sent: [],
    async getLead() { return { field_data: [{ name: 'full_name', values: ['Ana Ruiz'] }, { name: 'email', values: ['ana@clinic.com'] }, { name: 'what_service_do_you_need', values: ['Local SEO, budget $2k/month'] }] }; },
    async subscribePage(_p, token) { if (token.startsWith('bad')) throw new MetaApiError('Invalid OAuth access token'); },
    async getPhoneNumber() { return { display_phone_number: '+1 555 0100' }; },
    async sendWhatsAppText(...args) { meta.sent.push(args); return `wamid.${meta.sent.length}`; },
  };
});

describe('Google Ads lead form webhook', () => {
  it('creates a scored lead only with the right key, and ignores retries', async () => {
    const a = app();
    const r = await request(a).post('/api/integrations').set(A).send({ provider: 'google_ads' }).expect(201);
    const { webhookKey, integration } = r.body;
    expect(webhookKey).toHaveLength(32);
    expect(integration.secret_hash).toBeUndefined();
    expect(integ.rows[0].secret_hash).not.toContain(webhookKey);
    const payload = { lead_id: 'L1', google_key: webhookKey, form_id: 1, is_test: false, user_column_data: [
      { column_id: 'FULL_NAME', string_value: 'Sam Lee' }, { column_id: 'EMAIL', string_value: 'sam@acme.com' },
      { column_id: 'COMPANY_NAME', string_value: 'Acme' }, { column_id: 'SERVICE', string_value: 'PPC management' }] };
    await request(a).post(`/api/webhooks/google/${integration.id}`).send({ ...payload, google_key: 'wrong' }).expect(403);
    await request(a).post(`/api/webhooks/google/${integration.id}`).send(payload).expect(200);
    await request(a).post(`/api/webhooks/google/${integration.id}`).send(payload).expect(200);
    await vi.waitFor(() => expect(store.tables.lead_analyses).toHaveLength(1));
    expect(store.leads).toHaveLength(1);
    expect(store.leads[0]).toMatchObject({ name: 'Sam Lee', email: 'sam@acme.com', company: 'Acme', source: 'google_ads', score_category: 'warm' });
    expect(store.leads[0].enquiry).toContain('service: PPC management');
    await vi.waitFor(() => expect(store.tables.generated_messages).toHaveLength(1));
    expect(store.tables.generated_messages[0].approved_at).toBeUndefined();
  });
  it('rejects unknown integration ids', async () => {
    await request(app()).post('/api/webhooks/google/00000000-0000-0000-0000-000000000000').send({ lead_id: 'x', google_key: 'k', user_column_data: [] }).expect(403);
  });
});

describe('Meta webhook', () => {
  it('answers the verification challenge only with the right token', async () => {
    const a = app();
    const ok = await request(a).get('/api/webhooks/meta').query({ 'hub.mode': 'subscribe', 'hub.verify_token': VERIFY, 'hub.challenge': '42' }).expect(200);
    expect(ok.text).toBe('42');
    await request(a).get('/api/webhooks/meta').query({ 'hub.mode': 'subscribe', 'hub.verify_token': 'nope', 'hub.challenge': '42' }).expect(403);
  });
  it('rejects unsigned or tampered payloads', async () => {
    const body = JSON.stringify({ object: 'page', entry: [] });
    await request(app()).post('/api/webhooks/meta').set('Content-Type', 'application/json').send(body).expect(401);
    await request(app()).post('/api/webhooks/meta').set('Content-Type', 'application/json').set('X-Hub-Signature-256', sign(body + ' ')).send(body).expect(401);
  });
  it('turns a leadgen event into a lead for the right agency', async () => {
    const a = app();
    await request(a).post('/api/integrations').set(A).send({ provider: 'meta_leads', page_id: '123456', access_token: 'bad-token-xxxxxxxxxxxxxxx' }).expect(400);
    await request(a).post('/api/integrations').set(A).send({ provider: 'meta_leads', page_id: '123456', access_token: 'good-token-xxxxxxxxxxxxxx' }).expect(201);
    expect(integ.rows[0].token_enc).not.toContain('good-token');
    await request(a).post('/api/integrations').set(B).send({ provider: 'meta_leads', page_id: '123456', access_token: 'good-token-xxxxxxxxxxxxxx' }).expect(409);
    const body = JSON.stringify({ object: 'page', entry: [{ id: '123456', changes: [{ field: 'leadgen', value: { page_id: '123456', leadgen_id: '987654' } }] }] });
    await request(a).post('/api/webhooks/meta').set('Content-Type', 'application/json').set('X-Hub-Signature-256', sign(body)).send(body).expect(200);
    await vi.waitFor(() => expect(store.leads).toHaveLength(1));
    expect(store.leads[0]).toMatchObject({ name: 'Ana Ruiz', email: 'ana@clinic.com', source: 'meta_leads', external_ref: '987654' });
    expect((await request(a).get('/api/leads').set(A)).body.leads).toHaveLength(1);
    expect((await request(a).get('/api/leads').set(B)).body.leads).toHaveLength(0);
  });
  it('WhatsApp: groups messages per number and sends only approved drafts', async () => {
    const a = app();
    await request(a).post('/api/integrations').set(A).send({ provider: 'whatsapp', phone_number_id: '555000', access_token: 'wa-token-xxxxxxxxxxxxxxxxx' }).expect(201);
    const wa = (text: string) => JSON.stringify({ object: 'whatsapp_business_account', entry: [{ changes: [{ field: 'messages', value: {
      metadata: { phone_number_id: '555000' }, contacts: [{ wa_id: '15551234567', profile: { name: 'Priya' } }],
      messages: [{ from: '15551234567', id: 'm' + text.length, type: 'text', text: { body: text } }] } }] }] });
    for (const t of ['Hi, need SEO for my bakery', 'Budget is $800/month']) {
      const b = wa(t);
      await request(a).post('/api/webhooks/meta').set('Content-Type', 'application/json').set('X-Hub-Signature-256', sign(b)).send(b).expect(200);
      await vi.waitFor(() => expect(store.activity.some((x) => x.action === (t.startsWith('Hi') ? 'lead_received' : 'whatsapp_received'))).toBe(true));
    }
    expect(store.leads).toHaveLength(1);
    const lead = store.leads[0];
    expect(lead).toMatchObject({ name: 'Priya', phone: '+15551234567', source: 'whatsapp' });
    expect(lead.enquiry).toContain('Budget is $800/month');
    await vi.waitFor(() => expect(store.tables.generated_messages).toHaveLength(1));
    const mid = store.tables.generated_messages[0].id;
    await request(a).post(`/api/leads/${lead.id}/whatsapp`).set(A).send({ message_id: mid }).expect(400); // not approved
    await request(a).post(`/api/messages/${mid}/approve`).set(A).expect(200);
    await request(a).post(`/api/leads/${lead.id}/whatsapp`).set(B).send({ message_id: mid }).expect(404); // other agency
    await request(a).post(`/api/leads/${lead.id}/whatsapp`).set(A).send({ message_id: mid }).expect(200);
    expect(meta.sent).toEqual([['555000', 'wa-token-xxxxxxxxxxxxxxxxx', '15551234567', 'b\n\nBest regards,\nThe Test Agency team']]);
  });
});

describe('instant WhatsApp reply (opt-in)', () => {
  const wa = (from: string, text: string) => JSON.stringify({ object: 'whatsapp_business_account', entry: [{ changes: [{ field: 'messages', value: {
    metadata: { phone_number_id: '555000' }, contacts: [{ wa_id: from, profile: { name: 'Lee' } }],
    messages: [{ from, id: 'x' + from, type: 'text', text: { body: text } }] } }] }] });
  const post = (a: ReturnType<typeof app>, b: string) =>
    request(a).post('/api/webhooks/meta').set('Content-Type', 'application/json').set('X-Hub-Signature-256', sign(b)).send(b).expect(200);

  it('sends the AI reply to a new lead only when the agency turned it on', async () => {
    const a = app();
    await request(a).post('/api/integrations').set(A).send({ provider: 'whatsapp', phone_number_id: '555000', access_token: 'wa-token-xxxxxxxxxxxxxxxxx' }).expect(201);
    await post(a, wa('15550000001', 'Hi, need Google Ads for my gym'));
    await vi.waitFor(() => expect(store.tables.generated_messages).toHaveLength(1));
    expect(meta.sent).toHaveLength(0); // off by default

    const r = await request(a).patch('/api/agency').set(A).send({ auto_reply_whatsapp: true }).expect(200);
    expect(r.body.agency.auto_reply_whatsapp).toBe(true);
    await post(a, wa('15550000002', 'Hello, we want SEO for our cafe'));
    await vi.waitFor(() => expect(meta.sent).toHaveLength(1));
    expect(meta.sent[0]).toEqual(['555000', 'wa-token-xxxxxxxxxxxxxxxxx', '15550000002', 'b\n\nBest regards,\nThe Test Agency team']);
    const lead = store.leads.find((l) => l.phone === '+15550000002')!;
    await vi.waitFor(() => expect(lead.status).toBe('contacted'));
    expect(store.tables.generated_messages.find((m) => m.lead_id === lead.id)?.approved_at).toBeTruthy();
    expect(store.activity.some((x) => x.action === 'whatsapp_auto_sent' && x.lead_id === lead.id)).toBe(true);
    // Shows up in the alert bell
    const alerts = (await request(a).get('/api/alerts').set(A)).body.alerts;
    expect(alerts.map((x: { action: string }) => x.action)).toContain('whatsapp_auto_sent');
    expect((await request(a).get('/api/alerts').set(B)).body.alerts).toHaveLength(0);
  });

  it('records a failed instant reply without losing the lead', async () => {
    const a = app();
    meta.sendWhatsAppText = async () => { throw new MetaApiError('token expired'); };
    await request(a).post('/api/integrations').set(A).send({ provider: 'whatsapp', phone_number_id: '555000', access_token: 'wa-token-xxxxxxxxxxxxxxxxx' }).expect(201);
    await request(a).patch('/api/agency').set(A).send({ auto_reply_whatsapp: true }).expect(200);
    await post(a, wa('15550000003', 'Need a new website please'));
    await vi.waitFor(() => expect(store.activity.some((x) => x.action === 'auto_reply_failed')).toBe(true));
    expect(store.leads[0].status).toBe('new');
    expect(store.tables.generated_messages[0].approved_at).toBeFalsy();
  });
});

describe('WhatsApp chat on the lead page', () => {
  const wa = (from: string, id: string, text: string) => JSON.stringify({ object: 'whatsapp_business_account', entry: [{ changes: [{ field: 'messages', value: {
    metadata: { phone_number_id: '555000' }, contacts: [{ wa_id: from, profile: { name: 'Kim' } }],
    messages: [{ from, id, type: 'text', text: { body: text } }] } }] }] });
  const hook = (a: ReturnType<typeof app>, b: string) =>
    request(a).post('/api/webhooks/meta').set('Content-Type', 'application/json').set('X-Hub-Signature-256', sign(b)).send(b).expect(200);

  it('keeps the whole conversation, replies from the app, and tracks delivery ticks', async () => {
    const a = app();
    await request(a).post('/api/integrations').set(A).send({ provider: 'whatsapp', phone_number_id: '555000', access_token: 'wa-token-xxxxxxxxxxxxxxxxx' }).expect(201);
    await hook(a, wa('15557770001', 'wamid.in1', 'Hi, I need a website'));
    await vi.waitFor(() => expect(store.leads).toHaveLength(1));
    const lead = store.leads[0];
    await hook(a, wa('15557770001', 'wamid.in2', 'Budget $2k'));
    await hook(a, wa('15557770001', 'wamid.in2', 'Budget $2k')); // Meta retry: stored once
    await vi.waitFor(() => expect(chat.rows).toHaveLength(2));
    expect(lead.enquiry.match(/Budget \$2k/g)).toHaveLength(1);

    await request(a).post(`/api/leads/${lead.id}/whatsapp/messages`).set(A).send({ text: 'Great, when can we talk?' }).expect(201);
    expect(meta.sent.at(-1)).toEqual(['555000', 'wa-token-xxxxxxxxxxxxxxxxx', '15557770001', 'Great, when can we talk?']);
    expect(lead.status).toBe('contacted');

    const receipt = JSON.stringify({ object: 'whatsapp_business_account', entry: [{ changes: [{ field: 'messages', value: {
      metadata: { phone_number_id: '555000' }, statuses: [{ id: 'wamid.1', status: 'read' }, { id: 'wamid.1', status: 'delivered' }] } }] }] });
    await hook(a, receipt);
    const r = (await request(a).get(`/api/leads/${lead.id}/whatsapp/messages`).set(A).expect(200)).body;
    expect(r.messages.map((m: { direction: string; body: string }) => `${m.direction}:${m.body}`))
      .toEqual(['in:Hi, I need a website', 'in:Budget $2k', 'out:Great, when can we talk?']);
    expect(r.messages[2].status).toBe('read'); // never goes back to delivered
    expect(r.windowOpen).toBe(true);
    // Other agencies can't read or write this chat
    await request(a).get(`/api/leads/${lead.id}/whatsapp/messages`).set(B).expect(404);
    await request(a).post(`/api/leads/${lead.id}/whatsapp/messages`).set(B).send({ text: 'hi' }).expect(404);
  });

  it('explains common WhatsApp errors in plain English', async () => {
    const a = app();
    await request(a).post('/api/integrations').set(A).send({ provider: 'whatsapp', phone_number_id: '555000', access_token: 'wa-token-xxxxxxxxxxxxxxxxx' }).expect(201);
    await hook(a, wa('15557770002', 'wamid.x', 'Hello'));
    await vi.waitFor(() => expect(store.leads).toHaveLength(1));
    const id = store.leads[0].id;
    meta.sendWhatsAppText = async () => { throw new MetaApiError('Error validating access token: Session has expired on Friday'); };
    const r = await request(a).post(`/api/leads/${id}/whatsapp/messages`).set(A).send({ text: 'hi' }).expect(400);
    expect(r.body.error.code).toBe('wa_token_expired');
    meta.sendWhatsAppText = async () => { throw new MetaApiError('(#131047) Re-engagement message'); };
    expect((await request(a).post(`/api/leads/${id}/whatsapp/messages`).set(A).send({ text: 'hi' })).body.error.code).toBe('wa_window_closed');
    expect(chat.rows.filter((m) => m.direction === 'out')).toHaveLength(0);
  });

  it('rejects chat for leads that did not come from WhatsApp', async () => {
    const a = app();
    const id = (await request(a).post('/api/leads').set(A).send({ name: 'Manual' })).body.lead.id;
    await request(a).get(`/api/leads/${id}/whatsapp/messages`).set(A).expect(400);
  });
});

describe('integration management', () => {
  it('lists without secrets and deletes only own', async () => {
    const a = app();
    const id = (await request(a).post('/api/integrations').set(A).send({ provider: 'google_ads' })).body.integration.id;
    const list = (await request(a).get('/api/integrations').set(A)).body.integrations;
    expect(list).toHaveLength(1);
    expect(JSON.stringify(list)).not.toMatch(/secret_hash|token_enc/);
    expect((await request(a).get('/api/integrations').set(B)).body.integrations).toHaveLength(0);
    await request(a).delete(`/api/integrations/${id}`).set(B).expect(404);
    await request(a).delete(`/api/integrations/${id}`).set(A).expect(204);
  });
});
