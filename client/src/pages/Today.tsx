import { useState } from 'react';
import { Link } from 'react-router';
import { api, daysSince, inDays, SOURCE_LABEL, type Lead } from '../lib/api';
import { useApi } from '../lib/useApi';
import { Alert, Button, Card, cx, fmtDate, fmtDateTime, PageHeader, ScoreBadge, StatusPill } from '../components/ui';

interface TodayData { overdue: Lead[]; dueToday: Lead[]; upcoming: Lead[]; newLeads: Lead[]; goingCold: Lead[]; staleDays: number }

function endOfToday() { const d = new Date(); d.setHours(24, 0, 0, 0); return d.getTime(); }

function Row({ lead, why, onDone, onSnooze, busy }: { lead: Lead; why: string; onDone?: () => void; onSnooze: () => void; busy: boolean }) {
  return (
    <li className="flex flex-col gap-2 py-3 sm:flex-row sm:items-center sm:justify-between">
      <div className="min-w-0">
        <Link to={`/app/leads/${lead.id}`} className="font-medium text-navy-900 hover:text-brand-700">{lead.name}</Link>
        <p className="truncate text-xs text-slate-500">{[lead.company, lead.phone ?? lead.email, SOURCE_LABEL[lead.source]].filter(Boolean).join(' · ')}</p>
        <p className="mt-0.5 text-xs font-medium text-slate-600">{why}</p>
      </div>
      <div className="flex shrink-0 flex-wrap items-center gap-2">
        <StatusPill status={lead.status} />
        <ScoreBadge category={lead.score_category} score={lead.manual_score ?? lead.ai_score} />
        <Button variant="secondary" className="px-3 py-1 text-xs" disabled={busy} onClick={onSnooze}>Remind me tomorrow</Button>
        {onDone && <Button className="px-3 py-1 text-xs" disabled={busy} onClick={onDone}>Done</Button>}
      </div>
    </li>
  );
}

function Section({ title, hint, tone, leads, why, busy, onDone, onSnooze }: {
  title: string; hint: string; tone: string; leads: Lead[]; why: (l: Lead) => string; busy: string;
  onDone?: (l: Lead) => void; onSnooze: (l: Lead) => void;
}) {
  if (!leads.length) return null;
  return (
    <Card>
      <div className="flex items-baseline justify-between gap-2">
        <h2 className="flex items-center gap-2 font-semibold text-navy-900"><span className={cx('h-2.5 w-2.5 rounded-full', tone)} />{title}<span className="text-sm font-normal text-slate-500">({leads.length})</span></h2>
      </div>
      <p className="mt-0.5 text-xs text-slate-500">{hint}</p>
      <ul className="mt-2 divide-y divide-slate-100">
        {leads.map((l) => <Row key={l.id} lead={l} why={why(l)} busy={busy === l.id} onDone={onDone && (() => onDone(l))} onSnooze={() => onSnooze(l)} />)}
      </ul>
    </Card>
  );
}

export default function Today() {
  const [end] = useState(endOfToday);
  const { data: d, error, loading, reload } = useApi<TodayData>(`/today?end=${end}`);
  const [busy, setBusy] = useState('');
  const [err, setErr] = useState('');

  const patch = (l: Lead, body: Record<string, unknown>) => async () => {
    setBusy(l.id); setErr('');
    try { await api(`/leads/${l.id}`, { method: 'PATCH', body }); await reload(); }
    catch (e) { setErr((e as Error).message); } finally { setBusy(''); }
  };
  const done = (l: Lead) => void patch(l, { next_follow_up_at: null })();
  const snooze = (l: Lead) => void patch(l, { next_follow_up_at: inDays(1) })();

  const total = d ? d.overdue.length + d.dueToday.length + d.newLeads.length + d.goingCold.length : 0;
  const dueText = (l: Lead) => `Follow-up due ${fmtDateTime(l.next_follow_up_at!)}`;

  return (
    <>
      <PageHeader title="Today" subtitle={d ? (total ? `${total} lead${total > 1 ? 's' : ''} need${total > 1 ? '' : 's'} your attention.` : 'You are all caught up.') : 'Who to contact today.'} />
      {error && <Alert>{error}</Alert>}
      {err && <div className="mb-4"><Alert>{err}</Alert></div>}
      {loading && !d && <p className="text-sm text-slate-500">Loading…</p>}
      {d && (
        <div className="space-y-6">
          {total === 0 && (
            <Card className="text-center">
              <p className="text-3xl">🎉</p>
              <p className="mt-2 font-medium text-navy-900">Nothing to chase today</p>
              <p className="mt-1 text-sm text-slate-500">Set a reminder on any lead page and it will show up here on the day.</p>
            </Card>
          )}
          <Section title="Overdue" hint="You planned to follow up with these and the date has passed." tone="bg-red-500"
            leads={d.overdue} why={dueText} busy={busy} onDone={done} onSnooze={snooze} />
          <Section title="Follow up today" hint="Reminders set for today." tone="bg-brand-500"
            leads={d.dueToday} why={dueText} busy={busy} onDone={done} onSnooze={snooze} />
          <Section title="New leads waiting for a reply" hint="Replying fast wins more deals. Oldest first." tone="bg-amber-500"
            leads={d.newLeads} why={(l) => `Arrived ${fmtDateTime(l.created_at)}`} busy={busy} onSnooze={snooze} />
          <Section title="Going cold" hint={`Open leads nobody has touched for ${d.staleDays}+ days.`} tone="bg-sky-500"
            leads={d.goingCold} why={(l) => `No activity for ${daysSince(l.updated_at)} days`} busy={busy} onSnooze={snooze} />
          {d.upcoming.length > 0 && (
            <Card>
              <h2 className="font-semibold text-navy-900">Coming up this week</h2>
              <ul className="mt-2 space-y-1 text-sm">
                {d.upcoming.map((l) => (
                  <li key={l.id} className="flex justify-between gap-4">
                    <Link to={`/app/leads/${l.id}`} className="text-brand-700 hover:underline">{l.name}</Link>
                    <span className="text-slate-500">{fmtDate(l.next_follow_up_at!)}</span>
                  </li>
                ))}
              </ul>
            </Card>
          )}
        </div>
      )}
    </>
  );
}
