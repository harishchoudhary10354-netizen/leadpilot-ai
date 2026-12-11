import { useState } from 'react';
import { Link } from 'react-router';
import { api, type Analysis, type Lead } from '../lib/api';
import { AnalysisView } from '../components/AnalysisView';
import { Alert, Button, Card, Field, Input, PageHeader, Textarea } from '../components/ui';

export default function Analyze() {
  const [f, setF] = useState({ enquiry: '', name: '', email: '', company: '' });
  const [busy, setBusy] = useState(false); const [error, setError] = useState('');
  const [result, setResult] = useState<{ lead: Lead; analysis: Analysis } | null>(null);
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => setF({ ...f, [k]: e.target.value });

  const submit = async (e: React.FormEvent) => {
    e.preventDefault(); setBusy(true); setError(''); setResult(null);
    try {
      const body = Object.fromEntries(Object.entries(f).filter(([, v]) => v.trim() !== ''));
      setResult(await api('/ai/analyze-enquiry', { method: 'POST', body }));
      setF({ enquiry: '', name: '', email: '', company: '' });
    } catch (err) { setError((err as Error).message); } finally { setBusy(false); }
  };

  return (
    <>
      <PageHeader title="AI analysis" subtitle="Paste an enquiry. LeadPilot creates the lead, scores it against your settings and explains why." />
      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <form onSubmit={submit} className="space-y-4">
            {error && <Alert>{error}</Alert>}
            <Field label="Customer enquiry *" hint="20–8,000 characters. Text is sent to our AI provider for analysis.">
              <Textarea required minLength={20} maxLength={8000} rows={10} value={f.enquiry} onChange={set('enquiry')} placeholder="Hi, we're a dental clinic in Austin looking for help with local SEO…" />
            </Field>
            <div className="grid gap-3 sm:grid-cols-3">
              <Field label="Name"><Input maxLength={120} value={f.name} onChange={set('name')} /></Field>
              <Field label="Email"><Input type="email" value={f.email} onChange={set('email')} /></Field>
              <Field label="Company"><Input maxLength={160} value={f.company} onChange={set('company')} /></Field>
            </div>
            <Button loading={busy}>Analyse enquiry</Button>
          </form>
        </Card>
        <Card>
          {result ? (
            <>
              <div className="mb-4 flex items-center justify-between">
                <h2 className="font-semibold text-navy-900">{result.lead.name}</h2>
                <Link to={`/app/leads/${result.lead.id}`}><Button variant="secondary">Open lead</Button></Link>
              </div>
              <AnalysisView a={result.analysis} />
            </>
          ) : (
            <div className="grid h-full min-h-60 place-items-center text-center text-sm text-slate-500">
              <p>The assessment will appear here.<br />Tip: set your services and minimum budget in <Link to="/app/settings" className="text-brand-700 underline">Settings</Link> for better scoring.</p>
            </div>
          )}
        </Card>
      </div>
    </>
  );
}
