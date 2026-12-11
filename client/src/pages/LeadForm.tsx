import { useEffect, useState } from 'react';
import { useNavigate, useParams } from 'react-router';
import { api, STATUSES, type Lead } from '../lib/api';
import { Alert, Button, Card, Field, Input, PageHeader, Select, Textarea } from '../components/ui';

const empty = { name: '', company: '', email: '', website: '', service: '', budget: '', timeline: '', enquiry: '', status: 'new' };

export default function LeadForm() {
  const { id } = useParams();
  const nav = useNavigate();
  const [f, setF] = useState(empty);
  const [error, setError] = useState(''); const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!id) return;
    api<{ lead: Lead }>(`/leads/${id}`).then(({ lead }) => setF({
      name: lead.name, company: lead.company ?? '', email: lead.email ?? '', website: lead.website ?? '', service: lead.service ?? '',
      budget: lead.budget ?? '', timeline: lead.timeline ?? '', enquiry: lead.enquiry, status: lead.status,
    })).catch((e) => setError(e.message));
  }, [id]);

  const set = (k: keyof typeof empty) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>) => setF({ ...f, [k]: e.target.value });
  const submit = async (e: React.FormEvent) => {
    e.preventDefault(); setBusy(true); setError('');
    try {
      const r = await api<{ lead: Lead }>(id ? `/leads/${id}` : '/leads', { method: id ? 'PATCH' : 'POST', body: f });
      nav(`/app/leads/${r.lead.id}`);
    } catch (err) { setError((err as Error).message); } finally { setBusy(false); }
  };

  return (
    <>
      <PageHeader title={id ? 'Edit lead' : 'Add lead'} subtitle="Only the name is required. Leave unknown details blank." />
      <Card className="max-w-3xl">
        <form onSubmit={submit} className="space-y-5">
          {error && <Alert>{error}</Alert>}
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Lead name *"><Input required maxLength={120} value={f.name} onChange={set('name')} /></Field>
            <Field label="Company"><Input maxLength={160} value={f.company} onChange={set('company')} /></Field>
            <Field label="Email"><Input type="email" maxLength={254} value={f.email} onChange={set('email')} /></Field>
            <Field label="Website"><Input maxLength={300} placeholder="example.com" value={f.website} onChange={set('website')} /></Field>
            <Field label="Service required"><Input maxLength={160} placeholder="e.g. SEO, Google Ads" value={f.service} onChange={set('service')} /></Field>
            <Field label="Budget"><Input maxLength={100} placeholder="e.g. $2,000/month" value={f.budget} onChange={set('budget')} /></Field>
            <Field label="Timeline"><Input maxLength={100} placeholder="e.g. within 4 weeks" value={f.timeline} onChange={set('timeline')} /></Field>
            <Field label="Status"><Select value={f.status} onChange={set('status')}>{STATUSES.map((s) => <option key={s} value={s}>{s[0].toUpperCase() + s.slice(1)}</option>)}</Select></Field>
          </div>
          <Field label="Customer enquiry" hint="Paste the original message. Used for AI analysis."><Textarea rows={7} maxLength={8000} value={f.enquiry} onChange={set('enquiry')} /></Field>
          <div className="flex gap-2"><Button loading={busy}>{id ? 'Save changes' : 'Add lead'}</Button><Button type="button" variant="secondary" onClick={() => nav(-1)}>Cancel</Button></div>
        </form>
      </Card>
    </>
  );
}
