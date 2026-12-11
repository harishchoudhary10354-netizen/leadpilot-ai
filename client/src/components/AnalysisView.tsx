import type { Analysis } from '../lib/api';
import { fmtDateTime, ScoreBadge } from './ui';

const LABELS: Record<string, string> = {
  budget_fit: 'Budget fit', service_fit: 'Service fit', timeline: 'Timeline', buying_intent: 'Buying intent', completeness: 'Information completeness',
};

function List({ title, items, tone }: { title: string; items: string[]; tone: string }) {
  return (
    <div>
      <h4 className={`mb-1.5 text-xs font-semibold uppercase tracking-wide ${tone}`}>{title}</h4>
      {items.length === 0 ? <p className="text-sm text-slate-400">None</p> : (
        <ul className="list-disc space-y-1 pl-5 text-sm text-slate-700">{items.map((x, i) => <li key={i}>{x}</li>)}</ul>
      )}
    </div>
  );
}

export function AnalysisView({ a }: { a: Analysis }) {
  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center gap-3">
        <span className="text-4xl font-semibold text-navy-900">{a.score}<span className="text-lg text-slate-400">/100</span></span>
        <ScoreBadge category={a.category} />
        <span className="text-xs text-slate-500">AI assessment · {fmtDateTime(a.created_at)}</span>
      </div>
      {a.summary && <p className="text-sm text-slate-700">{a.summary}</p>}
      <div className="space-y-3">
        {Object.entries(a.breakdown).map(([k, v]) => (
          <div key={k}>
            <div className="flex justify-between text-sm"><span className="font-medium text-slate-800">{LABELS[k] ?? k}</span><span className="text-slate-600">{v.points}/{v.max}</span></div>
            <div className="my-1 h-1.5 rounded-full bg-slate-100"><div className="h-1.5 rounded-full bg-brand-500" style={{ width: `${(v.points / v.max) * 100}%` }} /></div>
            <p className="text-xs text-slate-500">{v.reason}</p>
          </div>
        ))}
      </div>
      <div className="grid gap-4 sm:grid-cols-3">
        <List title="Known facts" items={a.known_facts} tone="text-emerald-700" />
        <List title="Assumptions" items={a.assumptions} tone="text-amber-700" />
        <List title="Missing information" items={a.missing_info} tone="text-red-700" />
      </div>
      <p className="rounded-lg bg-slate-50 px-3 py-2 text-xs text-slate-500">Decision support only. This score reflects the enquiry text and your settings; it does not predict whether the lead will buy.</p>
    </div>
  );
}
