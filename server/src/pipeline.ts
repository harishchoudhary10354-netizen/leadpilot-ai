import { PLAN_LIMITS, type UsageKind } from './config.js';
import type { Lead, Repo } from './repo/types.js';
import type { LlmClient } from './services/groq.js';
import { analyzeLead, generateMessage, type AnalysisResult } from './services/ai.js';
import { categorize, effectiveScore } from './services/scoring.js';

export class HttpError extends Error {
  constructor(public status: number, public code: string, message: string) { super(message); }
}

export async function quota(repo: Repo, kind: UsageKind) {
  const [agency, usage] = await Promise.all([repo.getAgency(), repo.usageThisMonth()]);
  const limit = PLAN_LIMITS[agency.plan][kind];
  return { agency, limit, ok: usage[kind] < limit };
}

export async function assertQuota(repo: Repo, kind: UsageKind) {
  const q = await quota(repo, kind);
  if (!q.ok) {
    throw new HttpError(402, 'quota_exceeded', q.limit === 0
      ? 'This feature is not included in your current plan.'
      : `Monthly limit reached (${q.limit}). Upgrade or wait until next month.`);
  }
  return q.agency;
}

export async function saveAnalysis(repo: Repo, lead: Lead, a: AnalysisResult) {
  const row = await repo.insert('lead_analyses', {
    lead_id: lead.id, score: a.score, category: a.category, breakdown: a.breakdown,
    known_facts: a.known_facts, assumptions: a.assumptions, missing_info: a.missing_info,
    summary: a.summary, model: a.model,
  });
  const eff = effectiveScore(a.score, lead.manual_score)!;
  const updated = await repo.updateLead(lead.id, { ai_score: a.score, score_category: categorize(eff) });
  await repo.recordUsage('analysis');
  await repo.logActivity('lead_analyzed', lead.id, { score: a.score, category: a.category });
  return { analysis: row, lead: updated };
}

/**
 * For leads arriving automatically: score it, then draft a first reply, each only
 * if the plan allows. Drafts are saved unapproved; nothing is ever sent here.
 * Failures are logged without customer data and never thrown.
 */
/** Sends a text to the lead on the channel it came from (WhatsApp today). */
export type AutoSender = (lead: Lead, body: string) => Promise<void>;

export async function autoProcess(repo: Repo, llm: LlmClient, lead: Lead, send?: AutoSender): Promise<void> {
  try {
    if (lead.enquiry.trim().length >= 10) {
      const q = await quota(repo, 'analysis');
      if (q.ok) {
        const a = await analyzeLead(llm, q.agency, lead);
        const saved = await saveAnalysis(repo, lead, a);
        // Fill blanks from what the AI read in the form answers (never overwrite stated values).
        const fill: Partial<Lead> = {};
        if (!lead.service && a.extracted.service) fill.service = a.extracted.service;
        if (!lead.budget && a.extracted.budget) fill.budget = a.extracted.budget;
        if (!lead.timeline && a.extracted.timeline) fill.timeline = a.extracted.timeline;
        if (!lead.company && a.extracted.company) fill.company = a.extracted.company;
        if (Object.keys(fill).length) lead = (await repo.updateLead(lead.id, fill)) ?? saved.lead ?? lead;
      } else {
        await repo.logActivity('auto_analysis_skipped', lead.id, { reason: 'quota' });
      }
    }
    const r = await quota(repo, 'reply');
    if (r.ok) {
      const opts = { kind: 'initial_professional', tone: r.agency.default_tone, length: 'short' as const };
      const msg = await generateMessage(llm, r.agency, lead, opts);
      const row = await repo.insert('generated_messages', { lead_id: lead.id, ...opts, ...msg });
      await repo.recordUsage('reply');
      await repo.logActivity('message_generated', lead.id, { kind: opts.kind, auto: true });
      // Only when the agency switched on instant replies in Settings. Off by default.
      if (send && r.agency.auto_reply_whatsapp && lead.source === 'whatsapp' && lead.phone) {
        try {
          await send(lead, msg.body);
          await repo.update('generated_messages', row.id, { approved_at: new Date().toISOString() });
          await repo.logActivity('whatsapp_auto_sent', lead.id, { message_id: row.id });
          if (lead.status === 'new') await repo.updateLead(lead.id, { status: 'contacted' });
        } catch (e) {
          console.warn('auto-reply send failed:', (e as Error).message?.slice(0, 120));
          await repo.logActivity('auto_reply_failed', lead.id, {}).catch(() => {});
        }
      }
    }
  } catch (e) {
    const code = String((e as { code?: string }).code ?? (e as Error).name).slice(0, 40);
    console.warn('auto-process failed:', code, (e as Error).message?.slice(0, 120));
    // Visible in the lead's history so the user can see why it wasn't scored.
    await repo.logActivity('auto_process_failed', lead.id, { code }).catch(() => {});
  }
}
