import type { Plan, UsageKind } from '../config.js';

export interface Agency {
  id: string;
  owner_id: string;
  name: string;
  services: string[];
  min_budget: number | null;
  ideal_budget: number | null;
  currency: string;
  business_context: string;
  default_tone: 'professional' | 'friendly' | 'persuasive';
  plan: Plan;
  /** Opt-in: send the AI first reply to new WhatsApp leads without waiting for approval. */
  auto_reply_whatsapp?: boolean;
  /** Not a column: the owner's name from their profile, used to sign drafts. */
  sender_name?: string;
}

export interface Lead {
  id: string;
  agency_id: string;
  name: string;
  company: string | null;
  email: string | null;
  website: string | null;
  service: string | null;
  budget: string | null;
  timeline: string | null;
  enquiry: string;
  status: 'new' | 'contacted' | 'qualified' | 'proposal' | 'won' | 'lost';
  ai_score: number | null;
  manual_score: number | null;
  score_category: 'hot' | 'warm' | 'cold' | null;
  next_follow_up_at: string | null;
  source: 'manual' | 'ai_enquiry' | 'google_ads' | 'meta_leads' | 'whatsapp';
  external_ref: string | null;
  phone: string | null;
  created_at: string;
  updated_at: string;
}

export type LeadWrite = Partial<Omit<Lead, 'id' | 'agency_id' | 'created_at' | 'updated_at'>>;

export interface Row { id: string; created_at: string; [k: string]: unknown }

export interface LeadFilters { q?: string; status?: Lead['status']; category?: 'hot' | 'warm' | 'cold' }

/**
 * Data access for ONE authenticated user. Implementations must scope every
 * query to that user's agency (Supabase does it via RLS on the user's JWT).
 */
export interface Repo {
  getAgency(): Promise<Agency>;
  updateAgency(patch: Partial<Agency>): Promise<Agency>;
  listLeads(f: LeadFilters): Promise<Lead[]>;
  getLead(id: string): Promise<Lead | null>;
  findLeadByRef(source: Lead['source'], ref: string): Promise<Lead | null>;
  createLead(data: LeadWrite & { name: string }): Promise<Lead>;
  updateLead(id: string, data: LeadWrite): Promise<Lead | null>;
  deleteLead(id: string): Promise<boolean>;
  insert(table: 'lead_analyses' | 'generated_messages' | 'follow_up_sequences', row: Record<string, unknown>): Promise<Row>;
  listFor(table: 'lead_analyses' | 'generated_messages' | 'follow_up_sequences', leadId: string): Promise<Row[]>;
  update(table: 'generated_messages' | 'follow_up_sequences', id: string, patch: Record<string, unknown>): Promise<Row | null>;
  logActivity(action: string, leadId: string | null, details?: Record<string, unknown>): Promise<void>;
  listActivity(limit: number, leadId?: string): Promise<Row[]>;
  /** Records one usage and returns the count for this calendar month (including it). */
  recordUsage(kind: UsageKind): Promise<number>;
  usageThisMonth(): Promise<Record<UsageKind, number>>;
}
