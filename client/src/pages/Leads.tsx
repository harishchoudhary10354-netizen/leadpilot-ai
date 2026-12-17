import { useEffect, useState } from 'react';
import { Link } from 'react-router';
import { daysSince, followUpState, isStale, SOURCE_LABEL, STATUSES, type Lead } from '../lib/api';
import { useApi } from '../lib/useApi';
import { Alert, Button, Card, fmtDate, Input, PageHeader, ScoreBadge, Select, StatusPill } from '../components/ui';

export default function Leads() {
  const [q, setQ] = useState(''); const [debounced, setDebounced] = useState('');
  const [status, setStatus] = useState(''); const [category, setCategory] = useState('');
  useEffect(() => { const t = setTimeout(() => setDebounced(q.trim()), 300); return () => clearTimeout(t); }, [q]);
  const params = new URLSearchParams();
  if (debounced) params.set('q', debounced);
  if (status) params.set('status', status);
  if (category) params.set('category', category);
  const { data, error, loading } = useApi<{ leads: Lead[] }>(`/leads?${params}`);

  return (
    <>
      <PageHeader title="Leads" subtitle="Search, filter and open any lead." actions={<Link to="/app/leads/new"><Button>Add lead</Button></Link>} />
      <Card className="mb-4 grid gap-3 p-4 sm:grid-cols-[1fr_180px_180px]">
        <Input placeholder="Search name, company, email or service" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search leads" />
        <Select value={status} onChange={(e) => setStatus(e.target.value)} aria-label="Filter by status">
          <option value="">All statuses</option>{STATUSES.map((s) => <option key={s} value={s}>{s[0].toUpperCase() + s.slice(1)}</option>)}
        </Select>
        <Select value={category} onChange={(e) => setCategory(e.target.value)} aria-label="Filter by score">
          <option value="">All scores</option><option value="hot">Hot</option><option value="warm">Warm</option><option value="cold">Cold</option>
        </Select>
      </Card>
      {error && <Alert>{error}</Alert>}
      <Card className="overflow-hidden p-0">
        {loading && !data ? <p className="p-5 text-sm text-slate-500">Loading…</p> : data?.leads.length === 0 ? (
          <p className="p-8 text-center text-sm text-slate-500">No leads match.</p>
        ) : (
          <table className="w-full text-sm">
            <thead className="hidden bg-slate-50 text-left text-xs uppercase tracking-wide text-slate-500 sm:table-header-group">
              <tr><th className="px-5 py-3">Lead</th><th className="px-5 py-3">Service</th><th className="px-5 py-3">Status</th><th className="px-5 py-3">Score</th><th className="px-5 py-3">Added</th></tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {data?.leads.map((l) => (
                <tr key={l.id} className="block hover:bg-slate-50 sm:table-row">
                  <td className="block px-5 pt-3 sm:table-cell sm:py-3">
                    <Link to={`/app/leads/${l.id}`} className="font-medium text-navy-900 hover:text-brand-700">{l.name}</Link>
                    <p className="text-xs text-slate-500">{[l.company, l.email].filter(Boolean).join(' · ') || '—'}</p>
                    {(isStale(l) || followUpState(l)) && (
                      <p className="mt-0.5 text-[11px] font-medium">
                        {followUpState(l) === 'overdue' && <span className="mr-2 text-red-700">Follow-up overdue</span>}
                        {followUpState(l) === 'today' && <span className="mr-2 text-brand-700">Follow up today</span>}
                        {isStale(l) && <span className="text-red-700">No activity {daysSince(l.updated_at)}d</span>}
                      </p>
                    )}
                  </td>
                  <td className="hidden px-5 py-3 text-slate-600 sm:table-cell">{l.service ?? '—'}</td>
                  <td className="inline-block px-5 py-2 sm:table-cell sm:py-3"><StatusPill status={l.status} /></td>
                  <td className="inline-block py-2 sm:table-cell sm:px-5 sm:py-3"><ScoreBadge category={l.score_category} score={l.manual_score ?? l.ai_score} /></td>
                  <td className="hidden px-5 py-3 text-slate-500 sm:table-cell">{fmtDate(l.created_at)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </Card>
    </>
  );
}
