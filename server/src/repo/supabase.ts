import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import type { Agency, Lead, Repo, Row } from './types.js';
import type { UsageKind } from '../config.js';

export class NotFoundError extends Error {}

function check<T>(r: { data: T; error: { message: string; code?: string } | null }): T {
  if (r.error) {
    if (r.error.code === 'PGRST116') throw new NotFoundError('Not found');
    throw Object.assign(new Error(`db: ${r.error.code ?? ''} ${r.error.message}`), { code: r.error.code });
  }
  return r.data;
}

/** Client that acts AS the user (anon/publishable key + user JWT) so RLS applies. */
export function userClient(url: string, anonKey: string, jwt: string): SupabaseClient {
  return createClient(url, anonKey, {
    global: { headers: { Authorization: `Bearer ${jwt}` } },
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

/** Server-only client with the Supabase secret key. Used ONLY for webhook ingestion and integrations. */
export function serviceClient(url: string, secretKey: string): SupabaseClient {
  return createClient(url, secretKey, { auth: { persistSession: false, autoRefreshToken: false } });
}

/** Escape PostgREST `or` filter + LIKE metacharacters in user search text. */
const likeSafe = (s: string) => s.replace(/[%_,()\\.*]/g, ' ').trim();

type Scope = { ownerId: string; service?: false } | { agencyId: string; service: true };

/**
 * Repo scoped to one agency. Every query filters by agency_id explicitly, so it
 * stays isolated even with the service client (which bypasses RLS).
 */
export function supabaseRepo(db: SupabaseClient, scope: Scope): Repo {
  let agencyCache: Agency | null = null;
  let senderName: string | undefined;
  // The owner's own name (from sign-up) so drafts can be signed without placeholders. Best effort.
  const withSender = async (a: Agency): Promise<Agency> => {
    if (senderName === undefined) {
      const r = await db.from('profiles').select('full_name').eq('id', a.owner_id).maybeSingle();
      senderName = String((r.data as { full_name?: string } | null)?.full_name ?? '').trim();
    }
    return { ...a, sender_name: senderName };
  };
  const agency = async () => {
    if (!agencyCache) {
      const q = db.from('agencies').select('*');
      agencyCache = await withSender(check(await (scope.service ? q.eq('id', scope.agencyId) : q.eq('owner_id', scope.ownerId)).single()) as Agency);
    }
    return agencyCache;
  };
  const aid = async () => (await agency()).id;

  return {
    getAgency: agency,
    async updateAgency(patch) {
      const { sender_name: _s, ...cols } = patch;
      agencyCache = await withSender(check(await db.from('agencies').update(cols).eq('id', await aid()).select('*').single()) as Agency);
      return agencyCache;
    },
    async listLeads(f) {
      let q = db.from('leads').select('*').eq('agency_id', await aid()).order('created_at', { ascending: false }).limit(500);
      if (f.status) q = q.eq('status', f.status);
      if (f.category) q = q.eq('score_category', f.category);
      if (f.q) {
        const s = likeSafe(f.q);
        if (s) q = q.or(`name.ilike.%${s}%,company.ilike.%${s}%,email.ilike.%${s}%,service.ilike.%${s}%`);
      }
      return check(await q) as Lead[];
    },
    async getLead(id) {
      return check(await db.from('leads').select('*').eq('id', id).eq('agency_id', await aid()).maybeSingle()) as Lead | null;
    },
    async findLeadByRef(source, ref) {
      return check(await db.from('leads').select('*').eq('agency_id', await aid()).eq('source', source).eq('external_ref', ref).maybeSingle()) as Lead | null;
    },
    async createLead(data) {
      return check(await db.from('leads').insert({ ...data, agency_id: await aid() }).select('*').single()) as Lead;
    },
    async updateLead(id, data) {
      return check(await db.from('leads').update(data).eq('id', id).eq('agency_id', await aid()).select('*').maybeSingle()) as Lead | null;
    },
    async deleteLead(id) {
      const r = check(await db.from('leads').delete().eq('id', id).eq('agency_id', await aid()).select('id'));
      return (r as unknown[]).length > 0;
    },
    async insert(table, row) {
      const a = await aid();
      const lead = check(await db.from('leads').select('id').eq('id', row.lead_id as string).eq('agency_id', a).maybeSingle());
      if (!lead) throw new NotFoundError('Lead not found');
      return check(await db.from(table).insert({ ...row, agency_id: a }).select('*').single()) as Row;
    },
    async listFor(table, leadId) {
      return check(await db.from(table).select('*').eq('lead_id', leadId).eq('agency_id', await aid()).order('created_at', { ascending: false }).limit(50)) as Row[];
    },
    async update(table, id, patch) {
      return check(await db.from(table).update(patch).eq('id', id).eq('agency_id', await aid()).select('*').maybeSingle()) as Row | null;
    },
    async logActivity(action, leadId, details = {}) {
      const actor_id = scope.service ? null : scope.ownerId;
      const r = await db.from('activity_logs').insert({ agency_id: await aid(), lead_id: leadId, actor_id, action, details });
      if (r.error) console.warn('activity log insert failed:', r.error.code);
    },
    async listActivity(limit, leadId) {
      let q = db.from('activity_logs').select('*').eq('agency_id', await aid()).order('created_at', { ascending: false }).limit(limit);
      if (leadId) q = q.eq('lead_id', leadId);
      return check(await q) as Row[];
    },
    async recordUsage(kind: UsageKind) {
      if (!scope.service) return check(await db.rpc('record_ai_usage', { p_kind: kind })) as number;
      const a = await aid();
      check(await db.from('ai_usage').insert({ agency_id: a, kind }));
      return 0;
    },
    async usageThisMonth() {
      const start = new Date(); start.setUTCDate(1); start.setUTCHours(0, 0, 0, 0);
      const rows = check(await db.from('ai_usage').select('kind').eq('agency_id', await aid()).gte('created_at', start.toISOString())) as { kind: UsageKind }[];
      const out: Record<UsageKind, number> = { analysis: 0, reply: 0, follow_up: 0 };
      for (const r of rows) out[r.kind]++;
      return out;
    },
  };
}
