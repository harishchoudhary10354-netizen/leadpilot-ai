import { createCipheriv, createDecipheriv, createHash, createHmac, randomBytes, randomUUID, timingSafeEqual } from 'node:crypto';
import type { SupabaseClient } from '@supabase/supabase-js';

export type Provider = 'google_ads' | 'meta_leads' | 'whatsapp';

export interface Integration {
  id: string;
  agency_id: string;
  provider: Provider;
  external_id: string | null;
  label: string;
  secret_hash: string | null;
  token_enc: string | null;
  enabled: boolean;
  last_event_at: string | null;
  created_at: string;
}
export type PublicIntegration = Omit<Integration, 'secret_hash' | 'token_enc'>;
export const toPublic = ({ secret_hash: _s, token_enc: _t, ...rest }: Integration): PublicIntegration => rest;

export interface IntegrationStore {
  byId(id: string): Promise<Integration | null>;
  byExternal(provider: Provider, externalId: string): Promise<Integration | null>;
  listForAgency(agencyId: string): Promise<Integration[]>;
  create(row: Pick<Integration, 'agency_id' | 'provider' | 'external_id' | 'label' | 'secret_hash' | 'token_enc'>): Promise<Integration>;
  remove(agencyId: string, id: string): Promise<boolean>;
  touch(id: string): Promise<void>;
}

export class DuplicateError extends Error {}

// ---------- crypto helpers ----------
export const sha256 = (s: string) => createHash('sha256').update(s).digest('hex');

export function safeEqual(a: string, b: string): boolean {
  const x = Buffer.from(a), y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
}

/** Meta signs webhook bodies with the app secret: X-Hub-Signature-256: sha256=<hex>. */
export function verifyMetaSignature(raw: Buffer, header: string | undefined, appSecret: string): boolean {
  if (!header?.startsWith('sha256=')) return false;
  const expected = 'sha256=' + createHmac('sha256', appSecret).update(raw).digest('hex');
  return safeEqual(expected, header);
}

/** AES-256-GCM for third-party access tokens at rest. Key: 32 random bytes, base64. */
export function createCipher(keyB64: string) {
  const key = Buffer.from(keyB64, 'base64');
  if (key.length !== 32) throw new Error('TOKEN_ENCRYPTION_KEY must be 32 bytes (base64)');
  return {
    encrypt(plain: string): string {
      const iv = randomBytes(12);
      const c = createCipheriv('aes-256-gcm', key, iv);
      const enc = Buffer.concat([c.update(plain, 'utf8'), c.final()]);
      return [iv, c.getAuthTag(), enc].map((b) => b.toString('base64')).join('.');
    },
    decrypt(blob: string): string {
      const [iv, tag, enc] = blob.split('.').map((p) => Buffer.from(p, 'base64'));
      const d = createDecipheriv('aes-256-gcm', key, iv);
      d.setAuthTag(tag);
      return Buffer.concat([d.update(enc), d.final()]).toString('utf8');
    },
  };
}
export type Cipher = ReturnType<typeof createCipher>;
export const newWebhookKey = () => randomBytes(24).toString('base64url');

// ---------- stores ----------
export function supabaseIntegrationStore(db: SupabaseClient): IntegrationStore {
  const t = () => db.from('integrations');
  const one = async (q: PromiseLike<{ data: unknown; error: { message: string } | null }>) => {
    const r = await q; if (r.error) throw new Error(r.error.message); return r.data as Integration | null;
  };
  return {
    byId: (id) => one(t().select('*').eq('id', id).maybeSingle()),
    byExternal: (p, e) => one(t().select('*').eq('provider', p).eq('external_id', e).maybeSingle()),
    async listForAgency(a) {
      const r = await t().select('*').eq('agency_id', a).order('created_at'); if (r.error) throw new Error(r.error.message);
      return r.data as Integration[];
    },
    async create(row) {
      const r = await t().insert(row).select('*').single();
      if (r.error?.code === '23505') throw new DuplicateError('already connected');
      if (r.error) throw new Error(r.error.message);
      return r.data as Integration;
    },
    async remove(a, id) {
      const r = await t().delete().eq('id', id).eq('agency_id', a).select('id'); if (r.error) throw new Error(r.error.message);
      return r.data.length > 0;
    },
    async touch(id) { await t().update({ last_event_at: new Date().toISOString() }).eq('id', id); },
  };
}

export function memoryIntegrationStore(): IntegrationStore & { rows: Integration[] } {
  const rows: Integration[] = [];
  return {
    rows,
    async byId(id) { return rows.find((r) => r.id === id) ?? null; },
    async byExternal(p, e) { return rows.find((r) => r.provider === p && r.external_id === e) ?? null; },
    async listForAgency(a) { return rows.filter((r) => r.agency_id === a); },
    async create(row) {
      if (row.external_id && rows.some((r) => r.provider === row.provider && r.external_id === row.external_id)) throw new DuplicateError('dup');
      const r: Integration = { id: randomUUID(), enabled: true, last_event_at: null, created_at: new Date().toISOString(), ...row };
      rows.push(r); return r;
    },
    async remove(a, id) { const i = rows.findIndex((r) => r.id === id && r.agency_id === a); if (i < 0) return false; rows.splice(i, 1); return true; },
    async touch() {},
  };
}

// ---------- Meta Graph API ----------
export class MetaApiError extends Error {}

export interface MetaApi {
  getLead(leadgenId: string, token: string): Promise<{ field_data: { name: string; values: string[] }[]; created_time?: string }>;
  subscribePage(pageId: string, token: string): Promise<void>;
  getPhoneNumber(phoneNumberId: string, token: string): Promise<{ display_phone_number?: string }>;
  sendWhatsAppText(phoneNumberId: string, token: string, to: string, body: string): Promise<void>;
  /** Best effort: subscribes this app to the WhatsApp Business Accounts the token can manage. Returns how many. */
  subscribeWaba?(token: string, wabaId?: string): Promise<number>;
}

export function createMetaApi(graphVersion: string, fetchImpl: typeof fetch = fetch): MetaApi {
  const base = `https://graph.facebook.com/${graphVersion}`;
  async function call<T>(path: string, token: string, init: { method?: string; body?: unknown } = {}): Promise<T> {
    let res: Response;
    try {
      res = await fetchImpl(`${base}/${path}`, {
        method: init.method ?? 'GET',
        headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
        body: init.body ? JSON.stringify(init.body) : undefined,
        signal: AbortSignal.timeout(15000),
      });
    } catch { throw new MetaApiError('Could not reach Meta.'); }
    const json = (await res.json().catch(() => ({}))) as { error?: { message?: string } };
    if (!res.ok) throw new MetaApiError(json.error?.message?.slice(0, 300) ?? `Meta error ${res.status}`);
    return json as T;
  }
  return {
    getLead: (id, token) => call(`${encodeURIComponent(id)}?fields=field_data,created_time`, token),
    async subscribePage(pageId, token) {
      await call(`${encodeURIComponent(pageId)}/subscribed_apps?subscribed_fields=leadgen`, token, { method: 'POST' });
    },
    getPhoneNumber: (id, token) => call(`${encodeURIComponent(id)}?fields=display_phone_number`, token),
    async subscribeWaba(token, wabaId) {
      if (wabaId) { await call(`${encodeURIComponent(wabaId)}/subscribed_apps`, token, { method: 'POST' }); return 1; }
      const dbg = await call<{ data?: { granular_scopes?: { scope: string; target_ids?: string[] }[] } }>(
        `debug_token?input_token=${encodeURIComponent(token)}`, token);
      const ids = new Set<string>();
      for (const g of dbg.data?.granular_scopes ?? []) {
        if (g.scope.startsWith('whatsapp_business')) for (const t of g.target_ids ?? []) if (/^\d{1,30}$/.test(t)) ids.add(t);
      }
      let n = 0;
      for (const id of [...ids].slice(0, 5)) { await call(`${id}/subscribed_apps`, token, { method: 'POST' }); n++; }
      return n;
    },
    async sendWhatsAppText(id, token, to, body) {
      await call(`${encodeURIComponent(id)}/messages`, token, {
        method: 'POST', body: { messaging_product: 'whatsapp', to, type: 'text', text: { body, preview_url: false } },
      });
    },
  };
}

// ---------- payload parsing ----------
export interface IncomingLead {
  ref: string; name: string; email: string | null; phone: string | null; company: string | null; enquiry: string;
}

const EMAIL = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;
const clip = (s: string | undefined | null, n: number) => (s ? String(s).trim().slice(0, n) : '') || null;

/** Turns a list of form fields into a lead. Unknown fields go into the enquiry text, labelled. */
function fromFields(ref: string, fields: { key: string; value: string }[], fallbackName: string): IncomingLead {
  const get = (...keys: string[]) => fields.find((f) => keys.includes(f.key.toLowerCase()))?.value;
  const first = get('first_name'), last = get('last_name');
  const name = clip(get('full_name', 'name') ?? ([first, last].filter(Boolean).join(' ') || undefined), 120) ?? fallbackName;
  const email = clip(get('email', 'work_email'), 254);
  const known = new Set(['full_name', 'name', 'first_name', 'last_name', 'email', 'work_email', 'phone_number', 'phone', 'work_phone', 'company_name', 'company']);
  const extra = fields.filter((f) => !known.has(f.key.toLowerCase()) && f.value)
    .map((f) => `${f.key.replace(/_/g, ' ').toLowerCase()}: ${f.value}`);
  return {
    ref,
    name,
    email: email && EMAIL.test(email) ? email : null,
    phone: clip(get('phone_number', 'phone', 'work_phone'), 40),
    company: clip(get('company_name', 'company'), 160),
    enquiry: extra.join('\n').slice(0, 8000),
  };
}

export function parseGoogleLead(body: unknown): (IncomingLead & { isTest: boolean; googleKey: string }) | null {
  const b = body as { lead_id?: unknown; google_key?: unknown; is_test?: unknown; user_column_data?: unknown };
  if (typeof b?.lead_id !== 'string' || typeof b.google_key !== 'string' || !Array.isArray(b.user_column_data)) return null;
  const fields = (b.user_column_data as { column_id?: unknown; string_value?: unknown }[])
    .filter((c) => typeof c?.column_id === 'string' && typeof c.string_value === 'string')
    .slice(0, 50)
    .map((c) => ({ key: String(c.column_id).slice(0, 60), value: String(c.string_value).slice(0, 2000) }));
  return { ...fromFields(b.lead_id.slice(0, 200), fields, 'Google Ads lead'), isTest: b.is_test === true, googleKey: b.google_key };
}

export function parseMetaLead(leadgenId: string, data: Awaited<ReturnType<MetaApi['getLead']>>): IncomingLead {
  const fields = (data.field_data ?? []).slice(0, 50).map((f) => ({ key: String(f.name).slice(0, 60), value: (f.values ?? []).join(', ').slice(0, 2000) }));
  return fromFields(leadgenId.slice(0, 200), fields, 'Meta lead');
}
