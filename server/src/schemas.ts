import { z } from 'zod';

const opt = (max: number) =>
  z.string().trim().max(max).optional().nullable().transform((v) => (v ? v : null));

export const LEAD_STATUSES = ['new', 'contacted', 'qualified', 'proposal', 'won', 'lost'] as const;
export const TONES = ['professional', 'friendly', 'persuasive'] as const;
export const LENGTHS = ['short', 'detailed'] as const;
export const MESSAGE_KINDS = [
  'initial_professional', 'initial_friendly', 'follow_up',
  'meeting_request', 'clarification', 're_engagement',
] as const;

// No defaults here: PATCH must never overwrite fields the client did not send.
const LeadFields = z.object({
  name: z.string().trim().min(1).max(120),
  company: opt(160),
  email: z.union([z.email().max(254), z.literal(''), z.null()]).transform((v) => v || null),
  website: opt(300),
  phone: opt(40),
  service: opt(160),
  budget: opt(100),
  timeline: opt(100),
  enquiry: z.string().trim().max(8000),
  status: z.enum(LEAD_STATUSES),
});
export const LeadInput = LeadFields.extend({
  email: LeadFields.shape.email.optional().transform((v) => v ?? null),
  enquiry: z.string().trim().max(8000).default(''),
  status: z.enum(LEAD_STATUSES).default('new'),
});
export const LeadPatch = LeadFields.partial().extend({
  manual_score: z.number().int().min(0).max(100).nullable().optional(),
  score_note: z.string().trim().max(300).optional(),
  next_follow_up_at: z.iso.datetime().nullable().optional(),
});

export const LeadQuery = z.object({
  q: z.string().trim().max(100).optional(),
  status: z.enum(LEAD_STATUSES).optional(),
  category: z.enum(['hot', 'warm', 'cold']).optional(),
});

export const AgencyPatch = z.object({
  name: z.string().trim().min(1).max(120).optional(),
  services: z.array(z.string().trim().min(1).max(80)).max(30).optional(),
  min_budget: z.number().min(0).max(1e9).nullable().optional(),
  ideal_budget: z.number().min(0).max(1e9).nullable().optional(),
  currency: z.string().regex(/^[A-Z]{3}$/).optional(),
  business_context: z.string().trim().max(2000).optional(),
  default_tone: z.enum(TONES).optional(),
  auto_reply_whatsapp: z.boolean().optional(),
});

export const AnalyzeEnquiry = z.object({
  enquiry: z.string().trim().min(20).max(8000),
  name: z.string().trim().min(1).max(120).optional(),
  email: z.union([z.email().max(254), z.literal('')]).optional(),
  company: z.string().trim().max(160).optional(),
});

export const GenerateMessage = z.object({
  kind: z.enum(MESSAGE_KINDS),
  tone: z.enum(TONES).default('professional'),
  length: z.enum(LENGTHS).default('short'),
});

export const Uuid = z.uuid();
