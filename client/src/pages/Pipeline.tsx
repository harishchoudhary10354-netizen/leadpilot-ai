import { useState } from 'react';
import { Link } from 'react-router';
import { api, daysSince, followUpState, isStale, SOURCE_LABEL, STATUSES, type Lead, type Status } from '../lib/api';
import { useApi } from '../lib/useApi';
import { Alert, Button, cx, PageHeader, ScoreBadge } from '../components/ui';

const COLUMN: Record<Status, { label: string; tone: string }> = {
  new: { label: 'New', tone: 'bg-brand-500' },
  contacted: { label: 'Contacted', tone: 'bg-sky-500' },
  qualified: { label: 'Qualified', tone: 'bg-violet-500' },
  proposal: { label: 'Proposal sent', tone: 'bg-amber-500' },
  won: { label: 'Won', tone: 'bg-emerald-500' },
  lost: { label: 'Lost', tone: 'bg-slate-400' },
};

function LeadCard({ lead, onMove, onDragStart }: { lead: Lead; onMove: (s: Status) => void; onDragStart: () => void }) {
  const fu = followUpState(lead);
  const stale = isStale(lead);
  return (
    <div draggable onDragStart={(e) => { e.dataTransfer.setData('text/plain', lead.id); e.dataTransfer.effectAllowed = 'move'; onDragStart(); }}
      className={cx('cursor-grab rounded-lg border bg-white p-3 shadow-sm transition hover:shadow active:cursor-grabbing', stale ? 'border-red-200' : 'border-slate-200')}>
      <Link to={`/app/leads/${lead.id}`} className="block truncate font-medium text-navy-900 hover:text-brand-700">{lead.name}</Link>
      <p className="mt-0.5 truncate text-xs text-slate-500">{[lead.company, lead.service].filter(Boolean).join(' · ') || SOURCE_LABEL[lead.source]}</p>
      <div className="mt-2 flex flex-wrap items-center gap-1 text-[11px] font-medium">
        <ScoreBadge category={lead.score_category} score={lead.manual_score ?? lead.ai_score} />
        <span className="rounded bg-slate-100 px-1.5 py-0.5 text-slate-600">{SOURCE_LABEL[lead.source] ?? lead.source}</span>
        {fu === 'overdue' && <span className="rounded bg-red-50 px-1.5 py-0.5 text-red-700">Follow-up overdue</span>}
        {fu === 'today' && <span className="rounded bg-brand-50 px-1.5 py-0.5 text-brand-700">Follow up today</span>}
        {stale && <span className="rounded bg-red-50 px-1.5 py-0.5 text-red-700">No activity {daysSince(lead.updated_at)}d</span>}
      </div>
      {/* Touch screens can't drag: a small menu does the same job. */}
      <select aria-label={`Move ${lead.name}`} value={lead.status} onChange={(e) => onMove(e.target.value as Status)}
        className="mt-2 w-full rounded border border-slate-200 bg-white px-1.5 py-1 text-xs text-slate-600 lg:hidden">
        {STATUSES.map((s) => <option key={s} value={s}>Move to: {COLUMN[s].label}</option>)}
      </select>
    </div>
  );
}

export default function Pipeline() {
  const { data, setData, error, loading } = useApi<{ leads: Lead[] }>('/leads');
  const [over, setOver] = useState<Status | null>(null);
  const [dragging, setDragging] = useState<string | null>(null);
  const [err, setErr] = useState('');

  const move = async (id: string, status: Status) => {
    if (!data) return;
    const before = data.leads;
    const lead = before.find((l) => l.id === id);
    if (!lead || lead.status === status) return;
    setErr('');
    // Move the card straight away; put it back if the server says no.
    setData({ leads: before.map((l) => (l.id === id ? { ...l, status, updated_at: new Date().toISOString() } : l)) });
    try {
      const { lead: saved } = await api<{ lead: Lead }>(`/leads/${id}`, { method: 'PATCH', body: { status } });
      setData((d) => (d ? { leads: d.leads.map((l) => (l.id === id ? saved : l)) } : d));
    } catch (e) {
      setData({ leads: before });
      setErr(`Couldn't move ${lead.name}: ${(e as Error).message}`);
    }
  };

  const leads = data?.leads ?? [];
  const stale = leads.filter(isStale).length;

  return (
    <>
      <PageHeader title="Pipeline" subtitle="Drag a lead to the next stage as the deal moves forward."
        actions={<Link to="/app/leads/new"><Button>Add lead</Button></Link>} />
      {error && <Alert>{error}</Alert>}
      {err && <div className="mb-4"><Alert>{err}</Alert></div>}
      {stale > 0 && (
        <div className="mb-4"><Alert kind="warning">{stale} lead{stale > 1 ? 's are' : ' is'} going cold (no activity for 3+ days). They have a red border. <Link to="/app/today" className="font-medium underline">See Today's list</Link></Alert></div>
      )}
      {loading && !data ? <p className="text-sm text-slate-500">Loading…</p> : (
        <div className="-mx-4 overflow-x-auto px-4 pb-4 sm:-mx-6 sm:px-6 lg:-mx-8 lg:px-8">
          <div className="grid min-w-[1140px] grid-cols-6 gap-3">
            {STATUSES.map((s) => {
              const col = leads.filter((l) => l.status === s);
              return (
                <section key={s} aria-label={COLUMN[s].label}
                  onDragOver={(e) => { e.preventDefault(); e.dataTransfer.dropEffect = 'move'; if (over !== s) setOver(s); }}
                  onDragLeave={(e) => { if (!e.currentTarget.contains(e.relatedTarget as Node)) setOver(null); }}
                  onDrop={(e) => { e.preventDefault(); setOver(null); setDragging(null); const id = e.dataTransfer.getData('text/plain'); if (id) void move(id, s); }}
                  className={cx('flex min-h-[60vh] flex-col rounded-xl p-2 transition', over === s ? 'bg-brand-50 ring-2 ring-brand-300' : 'bg-slate-100')}>
                  <header className="mb-2 flex items-center justify-between px-1 pt-1">
                    <span className="flex items-center gap-2 text-sm font-semibold text-navy-900"><span className={cx('h-2 w-2 rounded-full', COLUMN[s].tone)} />{COLUMN[s].label}</span>
                    <span className="rounded-full bg-white px-2 text-xs font-medium text-slate-600">{col.length}</span>
                  </header>
                  <div className="flex flex-1 flex-col gap-2">
                    {col.map((l) => (
                      <div key={l.id} className={cx(dragging === l.id && 'opacity-50')} onDragEnd={() => setDragging(null)}>
                        <LeadCard lead={l} onMove={(st) => void move(l.id, st)} onDragStart={() => setDragging(l.id)} />
                      </div>
                    ))}
                    {col.length === 0 && <p className="rounded-lg border border-dashed border-slate-300 p-4 text-center text-xs text-slate-400">Drop a lead here</p>}
                  </div>
                </section>
              );
            })}
          </div>
        </div>
      )}
    </>
  );
}
