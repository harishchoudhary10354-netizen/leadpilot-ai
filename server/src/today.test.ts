import { describe, expect, it } from 'vitest';
import { buildAlerts, buildToday, isStale } from './today.js';
import type { Lead } from './repo/types.js';

const DAY = 86_400_000;
const NOW = Date.parse('2026-12-17T10:00:00Z');
const END = Date.parse('2026-12-18T00:00:00Z');
const iso = (ms: number) => new Date(ms).toISOString();
let n = 0;
const lead = (p: Partial<Lead>): Lead => ({
  id: `l${++n}`, agency_id: 'a', name: `Lead ${n}`, company: null, email: null, website: null, service: null, budget: null,
  timeline: null, enquiry: '', status: 'contacted', ai_score: null, manual_score: null, score_category: null,
  next_follow_up_at: null, source: 'manual', external_ref: null, phone: null,
  created_at: iso(NOW - DAY), updated_at: iso(NOW - DAY), ...p,
});

describe('buildToday', () => {
  it('sorts leads into overdue, today, upcoming, new and going cold', () => {
    const overdue = lead({ next_follow_up_at: iso(END - 2 * DAY) });
    const today = lead({ next_follow_up_at: iso(END - 3_600_000) });
    const soon = lead({ next_follow_up_at: iso(END + 2 * DAY) });
    const far = lead({ next_follow_up_at: iso(END + 30 * DAY) });
    const fresh = lead({ status: 'new' });
    const cold = lead({ updated_at: iso(NOW - 5 * DAY) });
    const wonOld = lead({ status: 'won', updated_at: iso(NOW - 10 * DAY), next_follow_up_at: iso(END - 2 * DAY) });
    const t = buildToday([overdue, today, soon, far, fresh, cold, wonOld], NOW, END);
    expect(t.overdue.map((l) => l.id)).toEqual([overdue.id]);
    expect(t.dueToday.map((l) => l.id)).toEqual([today.id]);
    expect(t.upcoming.map((l) => l.id)).toEqual([soon.id]);
    expect(t.newLeads.map((l) => l.id)).toEqual([fresh.id]);
    expect(t.goingCold.map((l) => l.id)).toEqual([cold.id]);
  });

  it('lists each lead once', () => {
    const both = lead({ status: 'new', updated_at: iso(NOW - 9 * DAY), next_follow_up_at: iso(END - 2 * DAY) });
    const t = buildToday([both], NOW, END);
    expect([...t.overdue, ...t.dueToday, ...t.upcoming, ...t.newLeads, ...t.goingCold]).toHaveLength(1);
  });

  it('never calls closed leads stale', () => {
    expect(isStale(lead({ status: 'lost', updated_at: iso(NOW - 9 * DAY) }), NOW)).toBe(false);
    expect(isStale(lead({ updated_at: iso(NOW - 3 * DAY) }), NOW)).toBe(true);
    expect(isStale(lead({ updated_at: iso(NOW - 2 * DAY) }), NOW)).toBe(false);
  });
});

describe('buildAlerts', () => {
  it('keeps only alert-worthy activity and names the lead', () => {
    const l = lead({ name: 'Priya', source: 'whatsapp' });
    const rows = [
      { id: '1', created_at: iso(NOW), action: 'lead_received', lead_id: l.id },
      { id: '2', created_at: iso(NOW), action: 'status_changed', lead_id: l.id },
      { id: '3', created_at: iso(NOW), action: 'whatsapp_received', lead_id: 'gone' },
    ];
    expect(buildAlerts(rows, [l])).toEqual([
      { id: '1', action: 'lead_received', created_at: iso(NOW), lead_id: l.id, lead_name: 'Priya', source: 'whatsapp', score_category: null },
      { id: '3', action: 'whatsapp_received', created_at: iso(NOW), lead_id: null, lead_name: 'Deleted lead', source: null, score_category: null },
    ]);
  });
});
