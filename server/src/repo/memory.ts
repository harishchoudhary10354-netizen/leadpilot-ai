// In-memory Repo used by automated tests. Mirrors the Supabase RLS rule:
// every read/write is filtered to the calling user's agency.
import { randomUUID } from 'node:crypto';
import type { Agency, Lead, Repo, Row } from './types.js';
import type { UsageKind } from '../config.js';

export function createMemoryStore() {
  return {
    agencies: [] as Agency[],
    leads: [] as Lead[],
    tables: { lead_analyses: [] as Row[], generated_messages: [] as Row[], follow_up_sequences: [] as Row[] },
    activity: [] as Row[],
    usage: [] as { agency_id: string; kind: UsageKind; created_at: string }[],
  };
}
type Store = ReturnType<typeof createMemoryStore>;

export function memoryRepo(s: Store, userId: string, agencyId?: string): Repo {
  let a = s.agencies.find((x) => (agencyId ? x.id === agencyId : x.owner_id === userId));
  if (!a) {
    a = { id: randomUUID(), owner_id: userId, name: 'Test Agency', services: ['SEO', 'PPC'], min_budget: 1000, ideal_budget: 5000, currency: 'USD', business_context: '', default_tone: 'professional', plan: 'starter', auto_reply_whatsapp: false };
    s.agencies.push(a);
  }
  const agency = a;
  const mine = (x: object) => (x as { agency_id?: unknown }).agency_id === agency.id;
  const now = () => new Date().toISOString();

  return {
    async getAgency() { return agency; },
    async updateAgency(p) { Object.assign(agency, p); return agency; },
    async listLeads(f) {
      return s.leads.filter(mine)
        .filter((l) => !f.status || l.status === f.status)
        .filter((l) => !f.category || l.score_category === f.category)
        .filter((l) => !f.q || [l.name, l.company, l.email, l.service].some((v) => v?.toLowerCase().includes(f.q!.toLowerCase())))
        .sort((x, y) => y.created_at.localeCompare(x.created_at));
    },
    async getLead(id) { return s.leads.find((l) => l.id === id && mine(l)) ?? null; },
    async findLeadByRef(source, ref) { return s.leads.find((l) => mine(l) && l.source === source && l.external_ref === ref) ?? null; },
    async createLead(d) {
      const l: Lead = { id: randomUUID(), agency_id: agency.id, company: null, email: null, website: null, service: null, budget: null, timeline: null, enquiry: '', status: 'new', ai_score: null, manual_score: null, score_category: null, next_follow_up_at: null, source: 'manual', external_ref: null, phone: null, created_at: now(), updated_at: now(), ...d } as Lead;
      s.leads.push(l); return l;
    },
    async updateLead(id, d) {
      const l = s.leads.find((x) => x.id === id && mine(x)); if (!l) return null;
      Object.assign(l, d, { updated_at: now() }); return l;
    },
    async deleteLead(id) {
      const i = s.leads.findIndex((x) => x.id === id && mine(x)); if (i < 0) return false;
      s.leads.splice(i, 1); return true;
    },
    async insert(t, row) {
      const leadOk = s.leads.some((l) => l.id === row.lead_id && mine(l));
      if (!leadOk) throw new Error('rls violation');
      const r: Row = { id: randomUUID(), created_at: now(), agency_id: agency.id, ...row };
      s.tables[t].push(r); return r;
    },
    async listFor(t, leadId) { return s.tables[t].filter((r) => mine(r) && r.lead_id === leadId); },
    async update(t, id, p) {
      const r = s.tables[t].find((x) => x.id === id && mine(x)); if (!r) return null;
      Object.assign(r, p); return r;
    },
    async logActivity(action, leadId, details = {}) {
      s.activity.push({ id: randomUUID(), created_at: now(), agency_id: agency.id, lead_id: leadId, action, details });
    },
    async listActivity(limit, leadId) {
      return s.activity.filter((r) => mine(r) && (!leadId || r.lead_id === leadId)).slice(-limit).reverse();
    },
    async recordUsage(kind) {
      s.usage.push({ agency_id: agency.id, kind, created_at: now() });
      return s.usage.filter((u) => u.agency_id === agency.id && u.kind === kind).length;
    },
    async usageThisMonth() {
      const out = { analysis: 0, reply: 0, follow_up: 0 };
      for (const u of s.usage) if (u.agency_id === agency.id) out[u.kind]++;
      return out;
    },
  };
}
