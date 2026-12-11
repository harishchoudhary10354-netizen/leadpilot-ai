import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import type { Agency, Lead, Repo, Row } from './types.js';
import type { UsageKind } from '../config.js';

export class NotFoundError extends Error {}

function check<T>(r: { data: T; error: { message: string; code?: string } | null }): T {
  if (r.error) {
    if (r.error.code === 'PGRST116') throw new NotFoundError('Not found');
    throw new Error(`db: ${r.error.code ?? ''} ${r.error.message}`);
  }
  return r.data;
}

/** Client that acts AS the user (anon key + user JWT) so RLS applies. */
export function userClient(url: string, anonKey: string, jwt: string): SupabaseClient {
  return createClient(url, anonKey, {
    global: { headers: { Authorization: `Bearer ${jwt}` } },
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

/** Escape PostgREST `or` filter + LIKE metacharacters in user search text. */
const likeSafe = (s: string) => s.replace(/[%_,()\\.*]/g, ' ').trim();

export function supabaseRepo(db: SupabaseClient, userId: string): Repo {
  let agencyCache: Agency | null = null;
  const agency = async () => {
    if (!agencyCache) agencyCache = check(await db.from('agencies').select('*').eq('owner_id', userId).single()) as Agency;
    return agencyCache;
  };

  return {
    getAgency: agency,
    async updateAgency(patch) {
      const a = await agency();
      agencyCache = check(await db.from('agencies').update(patch).eq('id', a.id).select('*').single()) as Agency;
      return agencyCache;
    },
    async listLeads(f) {
      const a = await agency();
      let q = db.from('leads').select('*').eq('agency_id', a.id).order('created_at', { ascending: false }).limit(500);
      if (f.status) q = q.eq('status', f.status);
      if (f.category) q = q.eq('score_category', f.category);
      if (f.q) {
        const s = likeSafe(f.q);
        if (s) q = q.or(`name.ilike.%${s}%,company.ilike.%${s}%,email.ilike.%${s}%,service.ilike.%${s}%`);
      }
      return check(await q) as Lead[];
    },
    async getLead(id) {
      const r = await db.from('leads').select('*').eq('id', id).maybeSingle();
      return check(r) as Lead | null;
    },
    async createLead(data) {
      const a = await agency();
      return check(await db.from('leads').insert({ ...data, agency_id: a.id }).select('*').single()) as Lead;
    },
    async updateLead(id, data) {
      return check(await db.from('leads').update(data).eq('id', id).select('*').maybeSingle()) as Lead | null;
    },
    async deleteLead(id) {
      const r = check(await db.from('leads').delete().eq('id', id).select('id'));
      return (r as unknown[]).length > 0;
    },
    async insert(table, row) {
      const a = await agency();
      return check(await db.from(table).insert({ ...row, agency_id: a.id }).select('*').single()) as Row;
    },
    async listFor(table, leadId) {
      return check(await db.from(table).select('*').eq('lead_id', leadId).order('created_at', { ascending: false }).limit(50)) as Row[];
    },
    async update(table, id, patch) {
      return check(await db.from(table).update(patch).eq('id', id).select('*').maybeSingle()) as Row | null;
    },
    async logActivity(action, leadId, details = {}) {
      const a = await agency();
      // Activity log failures must not break the main action.
      const r = await db.from('activity_logs').insert({ agency_id: a.id, lead_id: leadId, actor_id: userId, action, details });
      if (r.error) console.warn('activity log insert failed:', r.error.code);
    },
    async listActivity(limit, leadId) {
      const a = await agency();
      let q = db.from('activity_logs').select('*').eq('agency_id', a.id).order('created_at', { ascending: false }).limit(limit);
      if (leadId) q = q.eq('lead_id', leadId);
      return check(await q) as Row[];
    },
    async recordUsage(kind: UsageKind) {
      return check(await db.rpc('record_ai_usage', { p_kind: kind })) as number;
    },
    async usageThisMonth() {
      const a = await agency();
      const start = new Date(); start.setUTCDate(1); start.setUTCHours(0, 0, 0, 0);
      const rows = check(await db.from('ai_usage').select('kind').eq('agency_id', a.id).gte('created_at', start.toISOString())) as { kind: UsageKind }[];
      const out: Record<UsageKind, number> = { analysis: 0, reply: 0, follow_up: 0 };
      for (const r of rows) out[r.kind]++;
      return out;
    },
  };
}
