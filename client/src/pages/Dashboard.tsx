import { Link } from 'react-router';
import type { Activity, Lead } from '../lib/api';
import { STATUSES } from '../lib/api';
import { useApi } from '../lib/useApi';
import { Alert, Button, Card, fmtDate, fmtDateTime, PageHeader, ScoreBadge, StatusPill } from '../components/ui';

interface Dash {
  total: number; goingCold?: number; hot: number; warm: number; cold: number; unscored: number; pendingFollowUps: number;
  statusCounts: Record<string, number>; recentLeads: Lead[]; activity: Activity[];
}

export const ACTION_LABEL: Record<string, string> = {
  lead_created: 'Lead added', lead_updated: 'Lead edited', lead_deleted: 'Lead deleted', lead_analyzed: 'AI analysis run',
  status_changed: 'Status changed', score_adjusted: 'Score adjusted manually', message_generated: 'Reply drafted',
  message_approved: 'Reply approved', follow_ups_generated: 'Follow-up plan created', settings_updated: 'Settings updated',
  lead_received: 'New lead received', whatsapp_received: 'WhatsApp message received', whatsapp_sent: 'Reply sent on WhatsApp',
  integration_added: 'Lead source connected', auto_process_failed: 'Automatic scoring failed (click Analyse to retry)', auto_analysis_skipped: 'Not scored automatically: monthly limit reached', integration_removed: 'Lead source disconnected',
  whatsapp_auto_sent: 'Instant reply sent on WhatsApp', auto_reply_failed: 'Instant WhatsApp reply failed (check your WhatsApp connection)', reminder_set: 'Follow-up reminder set', reminder_cleared: 'Follow-up done',
};

export default function Dashboard() {
  const { data: d, error, loading } = useApi<Dash>('/dashboard');
  const stats = d ? [
    { label: 'Total leads', value: d.total, tone: 'text-navy-900' },
    { label: 'Hot', value: d.hot, tone: 'text-red-600' },
    { label: 'Warm', value: d.warm, tone: 'text-amber-600' },
    { label: 'Cold', value: d.cold, tone: 'text-sky-600' },
    { label: 'Follow-ups due', value: d.pendingFollowUps, tone: 'text-brand-600' },
  ] : [];
  const maxStatus = d ? Math.max(1, ...Object.values(d.statusCounts)) : 1;

  return (
    <>
      <PageHeader title="Dashboard" subtitle="Your pipeline at a glance." actions={<Link to="/app/analyze"><Button>Analyse an enquiry</Button></Link>} />
      {error && <Alert>{error}</Alert>}
      {loading && !d && <p className="text-sm text-slate-500">Loading…</p>}
      {d && (
        <div className="space-y-6">
          <div className="grid grid-cols-2 gap-4 md:grid-cols-5">
            {stats.map((s) => (
              <Card key={s.label} className="p-4"><p className="text-xs font-medium uppercase tracking-wide text-slate-500">{s.label}</p><p className={`mt-1 text-3xl font-semibold ${s.tone}`}>{s.value}</p></Card>
            ))}
          </div>
          {(d.pendingFollowUps > 0 || (d.goingCold ?? 0) > 0) && (
            <Link to="/app/today" className="block">
              <Alert kind="warning">
                <strong>Today:</strong> {d.pendingFollowUps} follow-up{d.pendingFollowUps === 1 ? '' : 's'} due
                {(d.goingCold ?? 0) > 0 && <> and {d.goingCold} lead{d.goingCold === 1 ? '' : 's'} going cold</>}. <span className="underline">Open Today's list →</span>
              </Alert>
            </Link>
          )}
          {d.total === 0 && (
            <Card className="text-center">
              <p className="font-medium text-navy-900">No leads yet</p>
              <p className="mt-1 text-sm text-slate-500">Paste your latest enquiry to see LeadPilot score it.</p>
              <Link to="/app/analyze" className="mt-4 inline-block"><Button>Analyse an enquiry</Button></Link>
            </Card>
          )}
          <div className="grid gap-6 lg:grid-cols-3">
            <Card className="lg:col-span-2">
              <h2 className="mb-4 font-semibold text-navy-900">Recently added</h2>
              {d.recentLeads.length === 0 ? <p className="text-sm text-slate-500">Nothing yet.</p> : (
                <ul className="divide-y divide-slate-100">
                  {d.recentLeads.map((l) => (
                    <li key={l.id}>
                      <Link to={`/app/leads/${l.id}`} className="flex items-center justify-between gap-3 py-3 hover:bg-slate-50">
                        <div className="min-w-0"><p className="truncate font-medium text-slate-900">{l.name}</p><p className="truncate text-xs text-slate-500">{l.company ?? '—'} · {fmtDate(l.created_at)}</p></div>
                        <div className="flex shrink-0 items-center gap-2"><StatusPill status={l.status} /><ScoreBadge category={l.score_category} score={l.manual_score ?? l.ai_score} /></div>
                      </Link>
                    </li>
                  ))}
                </ul>
              )}
            </Card>
            <Card>
              <h2 className="mb-4 font-semibold text-navy-900">Status distribution</h2>
              <ul className="space-y-3">
                {STATUSES.map((s) => (
                  <li key={s}>
                    <div className="mb-1 flex justify-between text-xs"><span className="capitalize text-slate-600">{s}</span><span className="font-medium">{d.statusCounts[s] ?? 0}</span></div>
                    <div className="h-2 rounded-full bg-slate-100"><div className="h-2 rounded-full bg-brand-500" style={{ width: `${((d.statusCounts[s] ?? 0) / maxStatus) * 100}%` }} /></div>
                  </li>
                ))}
              </ul>
            </Card>
          </div>
          <Card>
            <h2 className="mb-4 font-semibold text-navy-900">Recent activity</h2>
            {d.activity.length === 0 ? <p className="text-sm text-slate-500">No activity yet.</p> : (
              <ul className="space-y-2 text-sm">
                {d.activity.map((a) => (
                  <li key={a.id} className="flex justify-between gap-4">
                    <span>{a.lead_id ? <Link className="text-brand-700 hover:underline" to={`/app/leads/${a.lead_id}`}>{ACTION_LABEL[a.action] ?? a.action}</Link> : (ACTION_LABEL[a.action] ?? a.action)}</span>
                    <span className="shrink-0 text-slate-500">{fmtDateTime(a.created_at)}</span>
                  </li>
                ))}
              </ul>
            )}
          </Card>
        </div>
      )}
    </>
  );
}
