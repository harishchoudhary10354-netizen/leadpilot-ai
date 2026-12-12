import { z } from 'zod';

/** Max points per criterion. The server, not the model, totals and classifies. */
export const WEIGHTS = {
  budget_fit: 25,
  service_fit: 25,
  timeline: 20,
  buying_intent: 20,
  completeness: 10,
} as const;
export type Criterion = keyof typeof WEIGHTS;

export type Category = 'hot' | 'warm' | 'cold';

export function categorize(score: number): Category {
  if (!Number.isFinite(score)) throw new Error('score must be finite');
  const s = Math.round(score);
  if (s < 0 || s > 100) throw new Error('score out of range');
  if (s >= 70) return 'hot';
  if (s >= 40) return 'warm';
  return 'cold';
}

// Lenient on harmless model quirks (numbers as text, over-long text, extra items); strict on structure.
const text = (n: number) => z.preprocess((v) => (v == null ? '' : typeof v === 'string' ? v : JSON.stringify(v)), z.string()).transform((v) => v.slice(0, n));
const optText = (n: number) => z.preprocess((v) => (v == null || v === '' ? null : typeof v === 'string' ? v : JSON.stringify(v)), z.string().nullable())
  .transform((v) => (v == null ? null : v.slice(0, n))).optional();
const list = (n: number) => z.preprocess((v) => (v == null ? [] : Array.isArray(v) ? v : [v]), z.array(text(300))).transform((a) => a.filter(Boolean).slice(0, n));

const CriterionResult = z.object({
  points: z.coerce.number(),
  reason: text(400),
});

/** Shape we require from the model. Missing criteria or non-numeric points are rejected. */
export const AiAnalysis = z.object({
  criteria: z.object({
    budget_fit: CriterionResult,
    service_fit: CriterionResult,
    timeline: CriterionResult,
    buying_intent: CriterionResult,
    completeness: CriterionResult,
  }),
  known_facts: list(15),
  assumptions: list(10),
  missing_info: list(10),
  summary: text(800),
  extracted: z
    .object({ service: optText(160), budget: optText(100), timeline: optText(100), company: optText(160) })
    .nullable()
    .optional()
    .transform((v) => v ?? undefined),
});
export type AiAnalysis = z.infer<typeof AiAnalysis>;

export interface ScoredAnalysis {
  score: number;
  category: Category;
  breakdown: Record<Criterion, { points: number; max: number; reason: string }>;
}

/** Clamp each criterion to [0, max], round, sum. */
export function scoreAnalysis(a: AiAnalysis): ScoredAnalysis {
  const breakdown = {} as ScoredAnalysis['breakdown'];
  let total = 0;
  for (const key of Object.keys(WEIGHTS) as Criterion[]) {
    const max = WEIGHTS[key];
    const raw = a.criteria[key].points;
    const points = Math.min(max, Math.max(0, Math.round(Number.isFinite(raw) ? raw : 0)));
    breakdown[key] = { points, max, reason: a.criteria[key].reason };
    total += points;
  }
  return { score: total, category: categorize(total), breakdown };
}

/** Manual override wins when set. */
export function effectiveScore(ai: number | null, manual: number | null): number | null {
  return manual ?? ai;
}
