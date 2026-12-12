import { describe, expect, it } from 'vitest';
import { categorize, effectiveScore, scoreAnalysis, WEIGHTS } from './services/scoring.js';

const crit = (b: number, s: number, t: number, i: number, c: number) => ({
  criteria: {
    budget_fit: { points: b, reason: 'b' }, service_fit: { points: s, reason: 's' },
    timeline: { points: t, reason: 't' }, buying_intent: { points: i, reason: 'i' },
    completeness: { points: c, reason: 'c' },
  },
  known_facts: [], assumptions: [], missing_info: [], summary: '',
});

describe('scoring', () => {
  it('weights sum to 100', () => {
    expect(Object.values(WEIGHTS).reduce((a, b) => a + b, 0)).toBe(100);
  });
  it.each([[0, 'cold'], [39, 'cold'], [40, 'warm'], [69, 'warm'], [70, 'hot'], [100, 'hot']] as const)(
    'categorize(%i) = %s', (s, c) => expect(categorize(s)).toBe(c));
  it('rejects out-of-range scores', () => {
    expect(() => categorize(-1)).toThrow();
    expect(() => categorize(101)).toThrow();
    expect(() => categorize(NaN)).toThrow();
  });
  it('clamps model points to each criterion max and floors at 0', () => {
    const r = scoreAnalysis(crit(99, 30, -5, 20, 10.4));
    expect(r.breakdown.budget_fit.points).toBe(25);
    expect(r.breakdown.service_fit.points).toBe(25);
    expect(r.breakdown.timeline.points).toBe(0);
    expect(r.score).toBe(25 + 25 + 0 + 20 + 10);
    expect(r.category).toBe('hot');
  });
  it('server total ignores any model-claimed total', () => {
    const r = scoreAnalysis({ ...crit(10, 10, 10, 5, 4), total: 95 } as never);
    expect(r.score).toBe(39);
    expect(r.category).toBe('cold');
  });
  it('manual score overrides AI score', () => {
    expect(effectiveScore(30, 80)).toBe(80);
    expect(effectiveScore(30, null)).toBe(30);
    expect(effectiveScore(null, null)).toBeNull();
  });
});

import { AiAnalysis as AiAnalysisSchema } from './services/scoring.js';
describe('AiAnalysis tolerance', () => {
  const c = (points: unknown) => ({ points, reason: 'r' });
  it('accepts common model quirks but rejects missing structure', () => {
    const ok = AiAnalysisSchema.safeParse({
      criteria: { budget_fit: c('20'), service_fit: c(10), timeline: c(5), buying_intent: c(5), completeness: c(2) },
      known_facts: 'one fact', assumptions: null, missing_info: Array(20).fill('x'), summary: 'x'.repeat(2000),
      extracted: { service: 'SEO', budget: 1500, timeline: null, company: '' },
    });
    expect(ok.success).toBe(true);
    if (ok.success) {
      expect(ok.data.criteria.budget_fit.points).toBe(20);
      expect(ok.data.known_facts).toEqual(['one fact']);
      expect(ok.data.missing_info).toHaveLength(10);
      expect(ok.data.extracted?.budget).toBe('1500');
      expect(ok.data.extracted?.company).toBeNull();
    }
    expect(AiAnalysisSchema.safeParse({ criteria: { budget_fit: c('lots') }, summary: '' }).success).toBe(false);
  });
});
