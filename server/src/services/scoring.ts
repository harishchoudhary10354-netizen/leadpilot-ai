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

const CriterionResult = z.object({
  points: z.number(),
  reason: z.string().max(400),
});

/** Shape we require from the model. Anything else is rejected. */
export const AiAnalysis = z.object({
  criteria: z.object({
    budget_fit: CriterionResult,
    service_fit: CriterionResult,
    timeline: CriterionResult,
    buying_intent: CriterionResult,
    completeness: CriterionResult,
  }),
  known_facts: z.array(z.string().max(300)).max(15),
  assumptions: z.array(z.string().max(300)).max(10),
  missing_info: z.array(z.string().max(300)).max(10),
  summary: z.string().max(800),
  extracted: z
    .object({
      service: z.string().max(160).nullable().optional(),
      budget: z.string().max(100).nullable().optional(),
      timeline: z.string().max(100).nullable().optional(),
      company: z.string().max(160).nullable().optional(),
    })
    .optional(),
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
