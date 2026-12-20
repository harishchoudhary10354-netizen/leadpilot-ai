import { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router';
import { api, daysSince, followUpState, inDays, isStale, SOURCE_LABEL, STATUSES, type Activity, type Analysis, type Lead, type Message, type Sequence } from '../lib/api';
import { useApi } from '../lib/useApi';
import { AnalysisView } from '../components/AnalysisView';
import { WhatsAppChat } from '../components/WhatsAppChat';
import { Alert, Button, Card, Field, fmtDate, fmtDateTime, Input, PageHeader, ScoreBadge, Select } from '../components/ui';
import { ACTION_LABEL } from './Dashboard';

interface Detail { lead: Lead; analyses: Analysis[]; messages: Message[]; sequences: Sequence[]; activity: Activity[] }

const KINDS = [
  ['initial_professional', 'Initial reply (professional)'], ['initial_friendly', 'Initial reply (friendly)'], ['follow_up', 'Follow-up email'],
  ['meeting_request', 'Meeting request'], ['clarification', 'Clarification questions'], ['re_engagement', 'Re-engagement email'],
] as const;

/** Pick when to follow up. Shows on the Today page on that day. */
function Reminder({ lead, busy, set }: { lead: Lead; busy: boolean; set: (iso: string | null) => void }) {
  const [custom, setCustom] = useState('');
  const state = followUpState(lead);
  const presets: [string, number][] = [['Tomorrow', 1], ['In 3 days', 3], ['Next week', 7]];
  return (
    <Card>
      <h2 className="mb-1 font-semibold text-navy-900">Follow-up reminder</h2>
      {lead.next_follow_up_at ? (
        <p className={state === 'overdue' ? 'text-sm font-medium text-red-700' : state === 'today' ? 'text-sm font-medium text-brand-700' : 'text-sm text-slate-700'}>
          {state === 'overdue' ? 'Overdue: ' : state === 'today' ? 'Today: ' : ''}{fmtDateTime(lead.next_follow_up_at)}
        </p>
      ) : <p className="text-sm text-slate-500">No reminder set.</p>}
      {isStale(lead) && <p className="mt-1 text-xs font-medium text-red-700">Going cold: no activity for {daysSince(lead.updated_at)} days.</p>}
      <div className="mt-3 flex flex-wrap gap-2">
        {presets.map(([l, n]) => <Button key={l} variant="secondary" className="px-3 py-1 text-xs" disabled={busy} onClick={() => set(inDays(n))}>{l}</Button>)}
        {lead.next_follow_up_at && <Button className="px-3 py-1 text-xs" disabled={busy} onClick={() => set(null)}>Done</Button>}
      </div>
      <div className="mt-3 flex gap-2">
        <Input type="datetime-local" aria-label="Custom reminder date" value={custom} onChange={(e) => setCustom(e.target.value)} />
        <Button variant="secondary" disabled={!custom || busy} onClick={() => { set(new Date(custom).toISOString()); setCustom(''); }}>Set</Button>
      </div>
    </Card>
  );
}

function CopyBox({ m, onApprove, onWhatsApp }: { m: Message; onApprove: () => void; onWhatsApp?: () => void }) {
  const [body, setBody] = useState(m.body);
  const [copied, setCopied] = useState(false);
  const copy = async () => { await navigator.clipboard.writeText(`Subject: ${m.subject}\n\n${body}`); setCopied(true); setTimeout(() => setCopied(false), 1500); };
  const kind = KINDS.find(([k]) => k === m.kind)?.[1] ?? m.kind;
  return (
    <div className="rounded-lg border border-slate-200 p-4">
      <div className="mb-2 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500">
        <span>{kind} · {m.tone} · {m.length} · {fmtDateTime(m.created_at)}</span>
        {m.approved_at ? <span className="font-medium text-emerald-700">Approved</span> : <span className="font-medium text-amber-700">Needs review</span>}
      </div>
      <p className="mb-2 text-sm font-medium text-slate-900">Subject: {m.subject}</p>
      <textarea className="w-full rounded-md border border-slate-200 p-2 text-sm" rows={7} value={body} onChange={(e) => setBody(e.target.value)} aria-label="Draft body" />
      <div className="mt-2 flex gap-2">
        {m.approved_at && onWhatsApp && <Button onClick={() => confirm('Send this reply on WhatsApp now?') && onWhatsApp()}>Send on WhatsApp</Button>}
        {m.approved_at ? <Button variant="secondary" onClick={copy}>{copied ? 'Copied' : 'Copy'}</Button>
          : <Button onClick={onApprove}>I've reviewed this, approve</Button>}
      </div>
    </div>
  );
}

export default function LeadDetail() {
  const { id } = useParams();
  const nav = useNavigate();
  const { data: d, error, reload } = useApi<Detail>(`/leads/${id}`);
  const [busy, setBusy] = useState('');
  const [err, setErr] = useState('');
  const [kind, setKind] = useState<string>('initial_professional');
  const [tone, setTone] = useState('professional');
  const [length, setLength] = useState('short');
  const [manual, setManual] = useState('');
  const [note, setNote] = useState('');

  const act = (key: string, fn: () => Promise<unknown>) => async () => {
    setBusy(key); setErr('');
    try { await fn(); await reload(); } catch (e) { setErr((e as Error).message); } finally { setBusy(''); }
  };

  if (error) return <Alert>{error}</Alert>;
  if (!d) return <p className="text-sm text-slate-500">Loading…</p>;
  const { lead } = d;
  const latest = d.analyses[0];
  const score = lead.manual_score ?? lead.ai_score;

  return (
    <>
      <PageHeader
        title={lead.name}
        subtitle={[lead.company, lead.email, `Added ${fmtDate(lead.created_at)}`].filter(Boolean).join(' · ')}
        actions={<>
          <Link to={`/app/leads/${lead.id}/edit`}><Button variant="secondary">Edit</Button></Link>
          <Button variant="danger" loading={busy === 'del'} onClick={act('del', async () => {
            if (!confirm('Delete this lead and its history? This cannot be undone.')) return;
            await api(`/leads/${lead.id}`, { method: 'DELETE' }); nav('/app/leads');
          })}>Delete</Button>
        </>}
      />
      {err && <div className="mb-4"><Alert>{err}</Alert></div>}

      <div className="grid gap-6 lg:grid-cols-3">
        <div className="space-y-6 lg:col-span-2">
          {lead.source === 'whatsapp' && lead.phone && <WhatsAppChat leadId={lead.id} draft={d.messages[0]?.body} onSent={reload} />}
          <Card>
            <div className="mb-4 flex items-center justify-between">
              <h2 className="font-semibold text-navy-900">AI qualification</h2>
              <Button variant={latest ? 'secondary' : 'primary'} loading={busy === 'an'} onClick={act('an', () => api(`/leads/${lead.id}/analyze`, { method: 'POST' }))}>{latest ? 'Re-analyse' : 'Analyse enquiry'}</Button>
            </div>
            {latest ? <AnalysisView a={latest} /> : <p className="text-sm text-slate-500">Not analysed yet.</p>}
          </Card>

          <Card>
            <h2 className="mb-4 font-semibold text-navy-900">Draft a reply</h2>
            <div className="grid gap-3 sm:grid-cols-4">
              <Select className="sm:col-span-2" value={kind} onChange={(e) => setKind(e.target.value)} aria-label="Reply type">{KINDS.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</Select>
              <Select value={tone} onChange={(e) => setTone(e.target.value)} aria-label="Tone"><option value="professional">Professional</option><option value="friendly">Friendly</option><option value="persuasive">Persuasive</option></Select>
              <Select value={length} onChange={(e) => setLength(e.target.value)} aria-label="Length"><option value="short">Short</option><option value="detailed">Detailed</option></Select>
            </div>
            <Button className="mt-3" loading={busy === 'msg'} onClick={act('msg', () => api(`/leads/${lead.id}/messages`, { method: 'POST', body: { kind, tone, length } }))}>Generate draft</Button>
            <p className="mt-2 text-xs text-slate-500">AI drafts can be wrong. Review and edit before approving. Nothing is sent unless you click send. Edits in the box are for copying; WhatsApp sends the approved draft as generated.</p>
            <div className="mt-4 space-y-3">
              {d.messages.map((m) => <CopyBox key={m.id} m={m} onApprove={act('ap', () => api(`/messages/${m.id}/approve`, { method: 'POST' }))}
                onWhatsApp={lead.source === 'whatsapp' ? act('wa', () => api(`/leads/${lead.id}/whatsapp`, { method: 'POST', body: { message_id: m.id } })) : undefined} />)}
            </div>
          </Card>

          <Card>
            <div className="mb-4 flex items-center justify-between">
              <h2 className="font-semibold text-navy-900">Follow-up plan</h2>
              <Button variant="secondary" loading={busy === 'fu'} onClick={act('fu', () => api(`/leads/${lead.id}/follow-ups`, { method: 'POST', body: { tone } }))}>Generate sequence</Button>
            </div>
            {d.sequences.length === 0 ? <p className="text-sm text-slate-500">No follow-up plan yet.</p> : d.sequences.slice(0, 1).map((s) => (
              <div key={s.id}>
                <ol className="space-y-3">
                  {s.steps.map((st, i) => (
                    <li key={i} className="rounded-lg border border-slate-200 p-4">
                      <p className="text-xs font-semibold uppercase tracking-wide text-brand-700">{st.label} · {st.send_after_days} day{st.send_after_days > 1 ? 's' : ''} after previous</p>
                      <p className="mt-1 text-sm font-medium">Subject: {st.subject}</p>
                      <p className="mt-1 whitespace-pre-line text-sm text-slate-700">{st.body}</p>
                    </li>
                  ))}
                </ol>
                <div className="mt-3 flex items-center gap-3 text-sm">
                  <span className="capitalize text-slate-600">Status: {s.status}</span>
                  {s.status === 'pending' && <Button variant="ghost" onClick={act('sq', () => api(`/follow-ups/${s.id}`, { method: 'PATCH', body: { status: 'completed' } }))}>Mark done</Button>}
                </div>
              </div>
            ))}
          </Card>
        </div>

        <div className="space-y-6">
          <Card>
            <h2 className="mb-3 font-semibold text-navy-900">Score & status</h2>
            <div className="mb-4 flex items-center gap-2"><ScoreBadge category={lead.score_category} score={score} />{lead.manual_score != null && <span className="text-xs text-slate-500">manual (AI: {lead.ai_score ?? '—'})</span>}</div>
            <Field label="Status">
              <Select value={lead.status} onChange={(e) => act('st', () => api(`/leads/${lead.id}`, { method: 'PATCH', body: { status: e.target.value } }))()}>
                {STATUSES.map((s) => <option key={s} value={s}>{s[0].toUpperCase() + s.slice(1)}</option>)}
              </Select>
            </Field>
            <div className="mt-4 space-y-2">
              <Field label="Manual score (0–100)"><Input type="number" min={0} max={100} value={manual} placeholder={String(score ?? '')} onChange={(e) => setManual(e.target.value)} /></Field>
              <Input placeholder="Reason (optional)" maxLength={300} value={note} onChange={(e) => setNote(e.target.value)} />
              <div className="flex gap-2">
                <Button variant="secondary" disabled={manual === ''} loading={busy === 'ms'} onClick={act('ms', async () => {
                  await api(`/leads/${lead.id}`, { method: 'PATCH', body: { manual_score: Number(manual), score_note: note } }); setManual(''); setNote('');
                })}>Save score</Button>
                {lead.manual_score != null && <Button variant="ghost" onClick={act('mc', () => api(`/leads/${lead.id}`, { method: 'PATCH', body: { manual_score: null, score_note: 'Reverted to AI score' } }))}>Use AI score</Button>}
              </div>
            </div>
          </Card>

          <Reminder lead={lead} busy={busy === 'rm'} set={(at) => act('rm', () => api(`/leads/${lead.id}`, { method: 'PATCH', body: { next_follow_up_at: at } }))()} />

          <Card>
            <h2 className="mb-3 font-semibold text-navy-900">Details</h2>
            <dl className="space-y-2 text-sm">
              {([['Source', SOURCE_LABEL[lead.source] ?? lead.source], ['Phone', lead.phone], ['Service', lead.service], ['Budget', lead.budget], ['Timeline', lead.timeline], ['Website', lead.website]] as const).map(([k, v]) => (
                <div key={k} className="flex justify-between gap-4"><dt className="text-slate-500">{k}</dt><dd className="text-right text-slate-800">{v || '—'}</dd></div>
              ))}
            </dl>
            <h3 className="mb-1 mt-4 text-xs font-semibold uppercase tracking-wide text-slate-500">Original enquiry</h3>
            <p className="whitespace-pre-line text-sm text-slate-700">{lead.enquiry || '—'}</p>
          </Card>

          <Card>
            <h2 className="mb-3 font-semibold text-navy-900">History</h2>
            <ul className="space-y-2 text-sm">
              {d.activity.map((a) => (
                <li key={a.id}>
                  <p className="text-slate-800">{ACTION_LABEL[a.action] ?? a.action}
                    {a.action === 'status_changed' && <span className="text-slate-500"> · {String(a.details.from)} → {String(a.details.to)}</span>}
                    {a.action === 'score_adjusted' && <span className="text-slate-500"> · {String(a.details.from ?? '—')} → {String(a.details.to ?? 'AI')}{a.details.note ? ` (${String(a.details.note)})` : ''}</span>}
                    {a.action === 'lead_analyzed' && <span className="text-slate-500"> · {String(a.details.score)}</span>}
                  </p>
                  <p className="text-xs text-slate-500">{fmtDateTime(a.created_at)}</p>
                </li>
              ))}
              {d.analyses.length > 1 && <li className="pt-2 text-xs text-slate-500">{d.analyses.length} analyses stored; latest shown.</li>}
            </ul>
          </Card>
        </div>
      </div>
    </>
  );
}
