import type { Lead, Row } from './repo/types.js';

/** A lead counts as "going cold" when nobody has touched it for this many days. */
export const STALE_DAYS = 3;
const DAY = 86_400_000;
const OPEN = (l: Lead) => l.status !== 'won' && l.status !== 'lost';

export const daysSince = (iso: string, now: number) => Math.floor((now - Date.parse(iso)) / DAY);
export const isStale = (l: Lead, now: number) => OPEN(l) && daysSince(l.updated_at, now) >= STALE_DAYS;

/**
 * Groups the leads that need attention, most urgent first.
 * "today" ends at endOfToday (the caller's local midnight), so reminders match the user's day.
 */
export function buildToday(leads: Lead[], now: number, endOfToday: number) {
  const open = leads.filter(OPEN);
  const due = (l: Lead) => (l.next_follow_up_at ? Date.parse(l.next_follow_up_at) : NaN);
  const byDue = (a: Lead, b: Lead) => due(a) - due(b);
  const startOfToday = endOfToday - DAY;

  const overdue = open.filter((l) => due(l) < startOfToday).sort(byDue);
  const dueToday = open.filter((l) => due(l) >= startOfToday && due(l) < endOfToday).sort(byDue);
  const upcoming = open.filter((l) => due(l) >= endOfToday && due(l) < endOfToday + 7 * DAY).sort(byDue);
  const scheduled = new Set([...overdue, ...dueToday, ...upcoming].map((l) => l.id));

  // New leads nobody has replied to yet: oldest first, since they have waited longest.
  const newLeads = open.filter((l) => l.status === 'new' && !scheduled.has(l.id))
    .sort((a, b) => a.created_at.localeCompare(b.created_at));
  const listed = new Set([...scheduled, ...newLeads.map((l) => l.id)]);
  const goingCold = open.filter((l) => !listed.has(l.id) && isStale(l, now))
    .sort((a, b) => a.updated_at.localeCompare(b.updated_at));

  return { overdue, dueToday, upcoming, newLeads, goingCold, staleDays: STALE_DAYS };
}

/** Activity types that should alert the team. */
export const ALERT_ACTIONS = ['lead_received', 'whatsapp_received', 'whatsapp_auto_sent', 'auto_reply_failed'] as const;

export function buildAlerts(activity: Row[], leads: Lead[]) {
  const byId = new Map(leads.map((l) => [l.id, l]));
  return activity
    .filter((a) => (ALERT_ACTIONS as readonly string[]).includes(String(a.action)))
    .map((a) => {
      const lead = a.lead_id ? byId.get(String(a.lead_id)) : undefined;
      return {
        id: String(a.id), action: String(a.action), created_at: a.created_at,
        lead_id: lead?.id ?? null, lead_name: lead?.name ?? 'Deleted lead',
        source: lead?.source ?? null, score_category: lead?.score_category ?? null,
      };
    });
}
