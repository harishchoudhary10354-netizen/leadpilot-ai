import { createClient } from '@supabase/supabase-js';

const url = import.meta.env.VITE_SUPABASE_URL as string | undefined;
// Accepts legacy anon JWTs or new sb_publishable_ keys under either name.
const anon = (import.meta.env.VITE_SUPABASE_ANON_KEY ?? import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY) as string | undefined;
export const API_URL = ((import.meta.env.VITE_API_URL as string | undefined) ?? 'http://localhost:4000').replace(/\/$/, '');
export const configured = Boolean(url && anon);

export const supabase = createClient(url ?? 'https://not-configured.invalid', anon ?? 'not-configured');

export class ApiError extends Error {
  constructor(public status: number, public code: string, message: string) { super(message); }
}

export async function api<T>(path: string, init: { method?: string; body?: unknown } = {}): Promise<T> {
  const { data } = await supabase.auth.getSession();
  const token = data.session?.access_token;
  let res: Response;
  try {
    res = await fetch(`${API_URL}/api${path}`, {
      method: init.method ?? 'GET',
      headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
      body: init.body === undefined ? undefined : JSON.stringify(init.body),
    });
  } catch {
    throw new ApiError(0, 'network', 'Cannot reach the LeadPilot server. Check your connection.');
  }
  if (res.status === 204) return undefined as T;
  const json = await res.json().catch(() => ({}));
  if (!res.ok) {
    const e = json?.error ?? {};
    throw new ApiError(res.status, e.code ?? 'error', e.message ?? `Request failed (${res.status})`);
  }
  return json as T;
}

// ---------- shared types ----------
export type Category = 'hot' | 'warm' | 'cold';
export type Status = 'new' | 'contacted' | 'qualified' | 'proposal' | 'won' | 'lost';
export const SOURCE_LABEL: Record<string, string> = { manual: 'Manual', ai_enquiry: 'Pasted enquiry', google_ads: 'Google Ads', meta_leads: 'Facebook/Instagram', whatsapp: 'WhatsApp' };
export const STATUSES: Status[] = ['new', 'contacted', 'qualified', 'proposal', 'won', 'lost'];

export interface Lead {
  id: string; name: string; company: string | null; email: string | null; website: string | null;
  service: string | null; budget: string | null; timeline: string | null; enquiry: string; status: Status;
  ai_score: number | null; manual_score: number | null; score_category: Category | null;
  next_follow_up_at: string | null; created_at: string; updated_at: string;
  source: 'manual' | 'ai_enquiry' | 'google_ads' | 'meta_leads' | 'whatsapp'; phone: string | null;
}
export interface Agency {
  id: string; name: string; services: string[]; min_budget: number | null; ideal_budget: number | null;
  currency: string; business_context: string; default_tone: 'professional' | 'friendly' | 'persuasive';
  plan: 'free' | 'starter' | 'pro'; auto_reply_whatsapp?: boolean;
}

/** Matches the server: an open lead nobody touched for this many days is "going cold". */
export const STALE_DAYS = 3;
export const daysSince = (iso: string) => Math.floor((Date.now() - Date.parse(iso)) / 86_400_000);
export const isClosed = (l: Lead) => l.status === 'won' || l.status === 'lost';
export const isStale = (l: Lead) => !isClosed(l) && daysSince(l.updated_at) >= STALE_DAYS;
/** A date `days` from now at 9:00 local time: a sensible time to call someone back. */
export function inDays(days: number) {
  const d = new Date(); d.setDate(d.getDate() + days); d.setHours(9, 0, 0, 0);
  return d.toISOString();
}
/** 'overdue' | 'today' | null, using the browser's local day. */
export function followUpState(l: Lead): 'overdue' | 'today' | null {
  if (!l.next_follow_up_at || isClosed(l)) return null;
  const due = Date.parse(l.next_follow_up_at);
  const start = new Date(); start.setHours(0, 0, 0, 0);
  if (due < start.getTime()) return 'overdue';
  return due < start.getTime() + 86_400_000 ? 'today' : null;
}
export interface Analysis {
  id: string; score: number; category: Category; created_at: string; summary: string; model: string;
  breakdown: Record<string, { points: number; max: number; reason: string }>;
  known_facts: string[]; assumptions: string[]; missing_info: string[];
}
export interface Message {
  id: string; kind: string; tone: string; length: string; subject: string; body: string;
  approved_at: string | null; created_at: string;
}
export interface Sequence {
  id: string; status: 'pending' | 'completed' | 'cancelled'; created_at: string;
  steps: { label: string; send_after_days: number; subject: string; body: string }[];
}
export interface Activity { id: string; action: string; lead_id: string | null; details: Record<string, unknown>; created_at: string }
export interface Me { agency: Agency; usage: Record<'analysis' | 'reply' | 'follow_up', number>; limits: Record<'analysis' | 'reply' | 'follow_up', number> }
