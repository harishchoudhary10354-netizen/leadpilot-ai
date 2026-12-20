import express, { type Express, type Request, type Response } from 'express';
import { rateLimit } from 'express-rate-limit';
import { z } from 'zod';
import type { Lead, Repo } from './repo/types.js';
import type { LlmClient } from './services/groq.js';
import { autoProcess, HttpError, type AutoSender } from './pipeline.js';
import {
  DuplicateError, MetaApiError, newWebhookKey, parseGoogleLead, parseMetaLead, safeEqual, sha256, toPublic, verifyMetaSignature,
  type ChatMessage, type ChatStore, type Cipher, type IncomingLead, type Integration, type IntegrationStore, type MetaApi,
} from './integrations.js';

export interface IntegrationDeps {
  store: IntegrationStore;
  cipher: Cipher;
  meta: MetaApi;
  /** Meta app secret (signs webhooks) and the verify token you type into the Meta dashboard. Optional: Google works without them. */
  metaAppSecret?: string;
  metaVerifyToken?: string;
  /** WhatsApp chat history. Optional: without it the lead page shows no chat. */
  chat?: ChatStore;
  /** Repo for one agency, using the server-only Supabase client. */
  repoForAgency(agencyId: string): Repo;
}

type Source = Lead['source'];

/** Create the lead once (webhooks retry), then score + draft in the background of this request. */
async function ingest(repo: Repo, llm: LlmClient, source: Source, inc: IncomingLead, send?: AutoSender, onCreated?: (lead: Lead) => Promise<void>) {
  if (await repo.findLeadByRef(source, inc.ref)) return;
  let lead: Lead;
  try {
    lead = await repo.createLead({
      name: inc.name, email: inc.email, phone: inc.phone, company: inc.company,
      enquiry: inc.enquiry, source, external_ref: inc.ref,
    });
  } catch (e) {
    if ((e as { code?: string }).code === '23505') return; // concurrent retry already inserted it
    throw e;
  }
  await repo.logActivity('lead_received', lead.id, { source });
  if (onCreated) await onCreated(lead);
  await autoProcess(repo, llm, lead, send);
}

const logFail = (where: string) => (e: unknown) =>
  console.warn(`${where} failed:`, (e as Error).name, (e as Error).message?.slice(0, 120));

export function mountWebhooks(app: Express, deps: IntegrationDeps | undefined, llm: LlmClient) {
  const limiter = rateLimit({ windowMs: 60_000, limit: 300, standardHeaders: 'draft-8', legacyHeaders: false });

  // ---------- Google Ads lead form webhook (per-integration URL + key) ----------
  app.post('/api/webhooks/google/:id', limiter, express.json({ limit: '64kb' }), async (req: Request, res: Response) => {
    if (!deps) return res.status(503).json({ error: 'integrations not configured' });
    const parsed = parseGoogleLead(req.body);
    const integ = z.uuid().safeParse(req.params.id).success ? await deps.store.byId(String(req.params.id)) : null;
    if (!parsed || !integ || integ.provider !== 'google_ads' || !integ.enabled || !integ.secret_hash
      || !safeEqual(sha256(parsed.googleKey), integ.secret_hash)) {
      return res.status(403).json({ error: 'forbidden' });
    }
    res.status(200).json({});
    const repo = deps.repoForAgency(integ.agency_id);
    const lead = parsed.isTest ? { ...parsed, name: `[TEST] ${parsed.name}`.slice(0, 120) } : parsed;
    await deps.store.touch(integ.id).catch(logFail('touch'));
    await ingest(repo, llm, 'google_ads', lead).catch(logFail('google ingest'));
  });

  // ---------- Meta: one app-level webhook for Lead Ads + WhatsApp ----------
  app.get('/api/webhooks/meta', (req, res) => {
    const ok = deps?.metaVerifyToken && req.query['hub.mode'] === 'subscribe'
      && typeof req.query['hub.verify_token'] === 'string' && safeEqual(req.query['hub.verify_token'], deps.metaVerifyToken);
    if (!ok) return res.sendStatus(403);
    res.type('text/plain').send(String(req.query['hub.challenge'] ?? ''));
  });

  app.post('/api/webhooks/meta', limiter, express.raw({ type: '*/*', limit: '256kb' }), async (req: Request, res: Response) => {
    if (!deps?.metaAppSecret) return res.sendStatus(503);
    const raw = Buffer.isBuffer(req.body) ? req.body : Buffer.alloc(0);
    // Several Meta apps (e.g. one for lead ads, one for WhatsApp) can share this endpoint: comma-separated secrets.
    const secrets = deps.metaAppSecret.split(',').map((x) => x.trim()).filter(Boolean);
    if (!secrets.some((sec) => verifyMetaSignature(raw, req.header('x-hub-signature-256'), sec))) {
      console.warn('meta webhook: signature check failed (check META_APP_SECRET)');
      return res.sendStatus(401);
    }
    let body: { object?: string; entry?: { id?: string; changes?: { field?: string; value?: Record<string, unknown> }[] }[] };
    try { body = JSON.parse(raw.toString('utf8')); } catch { return res.sendStatus(400); }
    res.sendStatus(200); // acknowledge fast; Meta retries otherwise
    // Diagnostic only: object type and field names, never payload contents.
    console.log('meta webhook:', String(body.object).slice(0, 40), (body.entry ?? []).flatMap((e) => (e.changes ?? []).map((c) => String(c.field).slice(0, 40))).slice(0, 10).join(','));

    for (const entry of (body.entry ?? []).slice(0, 50)) {
      for (const ch of (entry.changes ?? []).slice(0, 50)) {
        const v = ch.value ?? {};
        if (ch.field === 'leadgen') await handleLeadgen(deps, llm, v).catch(logFail('meta leadgen'));
        if (ch.field === 'messages') await handleWhatsApp(deps, llm, v).catch(logFail('whatsapp'));
      }
    }
  });
}

async function handleLeadgen(deps: IntegrationDeps, llm: LlmClient, v: Record<string, unknown>) {
  const pageId = String(v.page_id ?? ''), leadgenId = String(v.leadgen_id ?? '');
  if (!/^\d{1,30}$/.test(pageId) || !/^\d{1,30}$/.test(leadgenId)) return;
  const integ = await deps.store.byExternal('meta_leads', pageId);
  if (!integ?.enabled || !integ.token_enc) return;
  const repo = deps.repoForAgency(integ.agency_id);
  if (await repo.findLeadByRef('meta_leads', leadgenId)) return;
  const data = await deps.meta.getLead(leadgenId, deps.cipher.decrypt(integ.token_enc));
  await deps.store.touch(integ.id);
  await ingest(repo, llm, 'meta_leads', parseMetaLead(leadgenId, data));
}

interface WaValue {
  metadata?: { phone_number_id?: string };
  contacts?: { wa_id?: string; profile?: { name?: string } }[];
  messages?: { from?: string; id?: string; type?: string; text?: { body?: string } }[];
  statuses?: { id?: string; status?: string }[];
}

const WA_STATUSES = ['sent', 'delivered', 'read', 'failed'] as const;
const waId = (v: unknown) => (typeof v === 'string' && v.length <= 200 ? v : null);

/** Saves an outgoing message in the chat history. Never throws: sending already worked. */
async function saveOut(deps: IntegrationDeps, agencyId: string, leadId: string, body: string, wamid: string | undefined) {
  await deps.chat?.add({ agency_id: agencyId, lead_id: leadId, direction: 'out', body: body.slice(0, 4096), wa_message_id: wamid ?? null, status: 'sent' })
    .catch(logFail('chat save'));
}

async function handleWhatsApp(deps: IntegrationDeps, llm: LlmClient, value: Record<string, unknown>) {
  const v = value as WaValue;
  // Delivery receipts (sent / delivered / read) for messages we sent.
  for (const st of (v.statuses ?? []).slice(0, 50)) {
    const id = waId(st.id), status = WA_STATUSES.find((x) => x === st.status);
    if (id && status) await deps.chat?.setStatus(id, status).catch(logFail('chat status'));
  }
  const phoneNumberId = String(v.metadata?.phone_number_id ?? '');
  if (!v.messages?.length || !/^\d{1,30}$/.test(phoneNumberId)) return;
  const integ = await deps.store.byExternal('whatsapp', phoneNumberId);
  if (!integ?.enabled) { console.warn('whatsapp: message for a phone number id that is not connected'); return; }
  const repo = deps.repoForAgency(integ.agency_id);
  await deps.store.touch(integ.id);
  const token = integ.token_enc ? deps.cipher.decrypt(integ.token_enc) : null;
  // Used only if the agency turned on instant WhatsApp replies (checked in autoProcess).
  const send: AutoSender | undefined = token
    ? async (lead, body) => {
        const wamid = await deps.meta.sendWhatsAppText(phoneNumberId, token, lead.phone!.replace(/\D/g, ''), body);
        await saveOut(deps, integ.agency_id, lead.id, body, wamid);
      }
    : undefined;

  for (const m of v.messages.slice(0, 20)) {
    const from = String(m.from ?? '').replace(/\D/g, '').slice(0, 20);
    if (!from) continue;
    const text = m.type === 'text' ? String(m.text?.body ?? '').slice(0, 4000) : `[${String(m.type ?? 'unknown').slice(0, 20)} message received]`;
    const ref = `wa:${from}`;
    const existing = await repo.findLeadByRef('whatsapp', ref);
    if (existing) {
      // Meta retries webhooks: skip a message we already stored.
      const isNew = await deps.chat?.add({ agency_id: integ.agency_id, lead_id: existing.id, direction: 'in', body: text, wa_message_id: waId(m.id) })
        .catch((e) => { logFail('chat save')(e); return true; });
      if (isNew === false) continue;
      // One lead per WhatsApp number: append new messages, keep the newest 8,000 chars.
      const enquiry = `${existing.enquiry}\n\n[WhatsApp] ${text}`.slice(-8000);
      await repo.updateLead(existing.id, { enquiry });
      await repo.logActivity('whatsapp_received', existing.id, {});
      continue;
    }
    const profile = v.contacts?.find((c) => c.wa_id === m.from)?.profile?.name;
    // Store the first message before scoring, so it appears above any instant reply.
    await ingest(repo, llm, 'whatsapp', {
      ref, name: String(profile || `WhatsApp +${from}`).slice(0, 120), email: null, phone: `+${from}`, company: null, enquiry: text,
    }, send, async (created) => {
      await deps.chat?.add({ agency_id: integ.agency_id, lead_id: created.id, direction: 'in', body: text, wa_message_id: waId(m.id) }).catch(logFail('chat save'));
    });
  }
}

// ---------- authenticated management routes ----------
const CreateIntegration = z.discriminatedUnion('provider', [
  z.object({ provider: z.literal('google_ads'), label: z.string().trim().max(120).default('Google Ads lead form') }),
  z.object({ provider: z.literal('meta_leads'), page_id: z.string().regex(/^\d{5,30}$/), access_token: z.string().trim().min(20).max(1000), label: z.string().trim().max(120).default('Facebook / Instagram lead ads') }),
  z.object({ provider: z.literal('whatsapp'), phone_number_id: z.string().regex(/^\d{5,30}$/), waba_id: z.string().regex(/^\d{5,30}$/).optional(), access_token: z.string().trim().min(20).max(1000), label: z.string().trim().max(120).optional() }),
]);

export function mountIntegrationRoutes(app: Express, deps: IntegrationDeps | undefined) {
  const repoOf = (req: Request) => (req as Request & { repo: Repo }).repo;
  const need = () => {
    if (!deps) throw new HttpError(503, 'integrations_disabled', 'Integrations are not configured on the server yet.');
    return deps;
  };
  const metaFail = (e: unknown): never => {
    if (e instanceof MetaApiError) {
      const m = e.message;
      // Plain-English versions of the WhatsApp errors people actually hit.
      if (/131047|re-engagement|24 hours/i.test(m)) throw new HttpError(400, 'wa_window_closed', 'WhatsApp only allows replies within 24 hours of the customer\'s last message. Ask them to send you a message first.');
      if (/131030|allowed list|not in allowed/i.test(m)) throw new HttpError(400, 'wa_not_allowed', 'This number is not on your Meta test number\'s allowed list. Add it in Meta: WhatsApp, API Setup, "To" field.');
      if (/expired|validating access token|session has been invalidated/i.test(m)) throw new HttpError(400, 'wa_token_expired', 'Your WhatsApp access token has expired. Disconnect and reconnect WhatsApp in Settings with a new token.');
      throw new HttpError(400, 'meta_rejected', `Meta rejected the request: ${m}`);
    }
    throw e;
  };

  app.get('/api/integrations', async (req, res) => {
    if (!deps) return res.json({ enabled: false, integrations: [] });
    const agency = await repoOf(req).getAgency();
    res.json({ enabled: true, metaEnabled: Boolean(deps.metaAppSecret), integrations: (await deps.store.listForAgency(agency.id)).map(toPublic) });
  });

  app.post('/api/integrations', async (req, res) => {
    const d = need();
    const input = CreateIntegration.parse(req.body);
    const agency = await repoOf(req).getAgency();
    let row: Omit<Parameters<IntegrationStore['create']>[0], 'agency_id'>;
    let webhookKey: string | undefined;

    if (input.provider === 'google_ads') {
      webhookKey = newWebhookKey();
      row = { provider: 'google_ads', external_id: null, label: input.label, secret_hash: sha256(webhookKey), token_enc: null };
    } else if (input.provider === 'meta_leads') {
      if (!d.metaAppSecret) throw new HttpError(503, 'meta_disabled', 'Meta is not configured on the server yet.');
      await d.meta.subscribePage(input.page_id, input.access_token).catch(metaFail);
      row = { provider: 'meta_leads', external_id: input.page_id, label: input.label, secret_hash: null, token_enc: d.cipher.encrypt(input.access_token) };
    } else {
      if (!d.metaAppSecret) throw new HttpError(503, 'meta_disabled', 'Meta is not configured on the server yet.');
      const info = await d.meta.getPhoneNumber(input.phone_number_id, input.access_token).catch(metaFail);
      // So Meta actually delivers this number's messages to our webhook. Best effort: never blocks connecting.
      await d.meta.subscribeWaba?.(input.access_token, input.waba_id)
        .then((n) => console.log(`whatsapp: subscribed app to ${n} business account(s)`))
        .catch((e) => console.warn('whatsapp: business account subscribe failed:', (e as Error).message?.slice(0, 160)));
      row = { provider: 'whatsapp', external_id: input.phone_number_id, label: input.label || `WhatsApp ${info.display_phone_number ?? ''}`.trim(), secret_hash: null, token_enc: d.cipher.encrypt(input.access_token) };
    }

    let created: Integration;
    try { created = await d.store.create({ ...row, agency_id: agency.id }); } catch (e) {
      if (e instanceof DuplicateError) throw new HttpError(409, 'already_connected', 'This page or number is already connected to a LeadPilot account.');
      throw e;
    }
    await repoOf(req).logActivity('integration_added', null, { provider: created.provider });
    // The Google key is shown once and never stored in plain text.
    res.status(201).json({ integration: toPublic(created), webhookKey });
  });

  app.delete('/api/integrations/:id', async (req, res) => {
    const d = need();
    if (!z.uuid().safeParse(req.params.id).success) throw new HttpError(400, 'invalid_id', 'Invalid id.');
    const agency = await repoOf(req).getAgency();
    if (!(await d.store.remove(agency.id, String(req.params.id)))) throw new HttpError(404, 'not_found', 'Integration not found.');
    await repoOf(req).logActivity('integration_removed', null, {});
    res.status(204).end();
  });

  /** The lead, if it is this agency's and came from WhatsApp, plus the agency's WhatsApp connection. */
  const waLead = async (req: Request) => {
    const d = need();
    const repo = repoOf(req);
    if (!z.uuid().safeParse(req.params.id).success) throw new HttpError(400, 'invalid_id', 'Invalid id.');
    const lead = await repo.getLead(String(req.params.id));
    if (!lead) throw new HttpError(404, 'not_found', 'Lead not found.');
    if (lead.source !== 'whatsapp' || !lead.phone) throw new HttpError(400, 'not_whatsapp', 'This lead did not come from WhatsApp.');
    const agency = await repo.getAgency();
    return { d, repo, lead, agency };
  };

  /** Human-triggered send: delivers on WhatsApp, saves it in the chat, marks a new lead as contacted. */
  const sendToLead = async (req: Request, body: string, details: Record<string, unknown>) => {
    const { d, repo, lead, agency } = await waLead(req);
    const integ = (await d.store.listForAgency(agency.id)).find((i) => i.provider === 'whatsapp' && i.enabled && i.token_enc);
    if (!integ) throw new HttpError(400, 'no_whatsapp', 'Connect WhatsApp in Settings first.');
    const wamid = await d.meta.sendWhatsAppText(integ.external_id!, d.cipher.decrypt(integ.token_enc!), lead.phone!.replace(/\D/g, ''), body).catch(metaFail);
    await saveOut(d, agency.id, lead.id, body, wamid);
    await repo.logActivity('whatsapp_sent', lead.id, details);
    if (lead.status === 'new') await repo.updateLead(lead.id, { status: 'contacted' });
  };

  // Send an APPROVED draft to a WhatsApp lead. Human-triggered only.
  app.post('/api/leads/:id/whatsapp', async (req, res) => {
    const { repo, lead } = await waLead(req);
    const { message_id } = z.object({ message_id: z.uuid() }).parse(req.body);
    const msg = (await repo.listFor('generated_messages', lead.id)).find((m) => m.id === message_id);
    if (!msg) throw new HttpError(404, 'not_found', 'Draft not found.');
    if (!msg.approved_at) throw new HttpError(400, 'not_approved', 'Approve the draft before sending it.');
    await sendToLead(req, String(msg.body), { message_id });
    res.json({ ok: true });
  });

  // ---------- WhatsApp chat on the lead page ----------
  app.get('/api/leads/:id/whatsapp/messages', async (req, res) => {
    const { d, lead, agency } = await waLead(req);
    if (!d.chat) throw new HttpError(503, 'chat_disabled', 'WhatsApp chat is not configured on the server yet.');
    let messages: Pick<ChatMessage, 'id' | 'direction' | 'body' | 'status' | 'created_at'>[] = (await d.chat.listForLead(agency.id, lead.id))
      .map(({ id, direction, body, status, created_at }) => ({ id, direction, body, status, created_at }));
    // Leads from before chat history existed: show their messages from the saved enquiry text.
    if (!messages.length && lead.enquiry) {
      messages = lead.enquiry.split(/\n\n\[WhatsApp\] /).filter(Boolean)
        .map((body, i) => ({ id: `earlier-${i}`, direction: 'in' as const, body, status: null, created_at: lead.created_at }));
    }
    const lastIn = [...messages].reverse().find((m) => m.direction === 'in')?.created_at ?? null;
    // WhatsApp only allows free-form replies within 24 hours of the customer's last message.
    const windowOpen = lastIn != null && Date.now() - Date.parse(lastIn) < 24 * 3_600_000;
    res.json({ messages, lastInboundAt: lastIn, windowOpen });
  });

  app.post('/api/leads/:id/whatsapp/messages', async (req, res) => {
    const { text } = z.object({ text: z.string().trim().min(1).max(4096) }).parse(req.body);
    await sendToLead(req, text, { chat: true });
    res.status(201).json({ ok: true });
  });
}
