import { useEffect, useState } from 'react';
import { api, type Me } from '../lib/api';
import { useApi } from '../lib/useApi';
import { Alert, Button, Card, Field, Input, PageHeader, Select, Textarea } from '../components/ui';
import { Integrations } from '../components/Integrations';

export default function Settings() {
  const { data: me, error, setData } = useApi<Me>('/me');
  const [f, setF] = useState({ name: '', services: '', min_budget: '', ideal_budget: '', currency: 'USD', business_context: '', default_tone: 'professional' });
  const [busy, setBusy] = useState(false); const [msg, setMsg] = useState(''); const [err, setErr] = useState('');

  useEffect(() => {
    if (!me) return;
    const a = me.agency;
    setF({ name: a.name, services: a.services.join(', '), min_budget: a.min_budget?.toString() ?? '', ideal_budget: a.ideal_budget?.toString() ?? '', currency: a.currency, business_context: a.business_context, default_tone: a.default_tone });
  }, [me]);

  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>) => setF({ ...f, [k]: e.target.value });
  const save = async (e: React.FormEvent) => {
    e.preventDefault(); setBusy(true); setMsg(''); setErr('');
    try {
      const num = (s: string) => (s.trim() === '' ? null : Number(s));
      const { agency } = await api<{ agency: Me['agency'] }>('/agency', { method: 'PATCH', body: {
        name: f.name, services: f.services.split(',').map((s) => s.trim()).filter(Boolean), min_budget: num(f.min_budget),
        ideal_budget: num(f.ideal_budget), currency: f.currency.toUpperCase(), business_context: f.business_context, default_tone: f.default_tone,
      } });
      if (me) setData({ ...me, agency });
      setMsg('Settings saved.');
    } catch (e2) { setErr((e2 as Error).message); } finally { setBusy(false); }
  };

  if (error) return <Alert>{error}</Alert>;
  return (
    <>
      <PageHeader title="Settings" subtitle="These criteria drive lead scoring and reply drafts." />
      <div className="grid gap-6 lg:grid-cols-3">
        <Card className="lg:col-span-2">
          <form onSubmit={save} className="space-y-4">
            {msg && <Alert kind="success">{msg}</Alert>}
            {err && <Alert>{err}</Alert>}
            <Field label="Agency name"><Input required maxLength={120} value={f.name} onChange={set('name')} /></Field>
            <Field label="Services you offer" hint="Comma separated, e.g. SEO, Google Ads, Web design"><Input value={f.services} onChange={set('services')} /></Field>
            <div className="grid gap-4 sm:grid-cols-3">
              <Field label="Minimum budget"><Input type="number" min={0} value={f.min_budget} onChange={set('min_budget')} /></Field>
              <Field label="Ideal budget"><Input type="number" min={0} value={f.ideal_budget} onChange={set('ideal_budget')} /></Field>
              <Field label="Currency"><Input maxLength={3} value={f.currency} onChange={set('currency')} /></Field>
            </div>
            <Field label="Default tone"><Select value={f.default_tone} onChange={set('default_tone')}><option value="professional">Professional</option><option value="friendly">Friendly</option><option value="persuasive">Persuasive</option></Select></Field>
            <Field label="About your agency" hint="Used as context for replies. Don't include anything you wouldn't want quoted."><Textarea maxLength={2000} rows={5} value={f.business_context} onChange={set('business_context')} /></Field>
            <Button loading={busy}>Save settings</Button>
          </form>
        </Card>
        {me && (
          <Card>
            <h2 className="font-semibold text-navy-900">Plan & usage</h2>
            <p className="mt-1 text-sm capitalize text-slate-600">Current plan: <strong>{me.agency.plan}</strong></p>
            <ul className="mt-4 space-y-2 text-sm">
              {(['analysis', 'reply', 'follow_up'] as const).map((k) => (
                <li key={k} className="flex justify-between"><span className="text-slate-600">{{ analysis: 'Analyses', reply: 'Reply drafts', follow_up: 'Follow-up plans' }[k]}</span><span>{me.usage[k]} / {me.limits[k]}</span></li>
              ))}
            </ul>
            <p className="mt-4 text-xs text-slate-500">Usage resets on the 1st of each month (UTC). Online upgrades are not available yet; contact us to join the paid pilot.</p>
          </Card>
        )}
        {me && <InstantReply me={me} onSaved={(agency) => setData({ ...me, agency })} />}
        <Integrations />
      </div>
    </>
  );
}

/** Opt-in: send the AI's first reply to new WhatsApp leads straight away. */
function InstantReply({ me, onSaved }: { me: Me; onSaved: (a: Me['agency']) => void }) {
  const on = Boolean(me.agency.auto_reply_whatsapp);
  const [busy, setBusy] = useState(false); const [err, setErr] = useState('');
  const toggle = async () => {
    if (!on && !confirm('Turn on instant replies? New WhatsApp leads will get the AI-written first reply within about a minute, without you checking it first.')) return;
    setBusy(true); setErr('');
    try {
      const { agency } = await api<{ agency: Me['agency'] }>('/agency', { method: 'PATCH', body: { auto_reply_whatsapp: !on } });
      onSaved(agency);
    } catch (e) { setErr((e as Error).message); } finally { setBusy(false); }
  };
  return (
    <Card className="lg:col-span-3">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="font-semibold text-navy-900">Instant WhatsApp reply</h2>
          <p className="mt-1 max-w-2xl text-sm text-slate-600">
            Leads that get an answer within minutes are far more likely to buy. When this is on, LeadPilot sends the AI's first reply
            to every <strong>new</strong> WhatsApp lead straight away. Later messages still wait for you. Off by default.
          </p>
          {err && <div className="mt-2"><Alert>{err}</Alert></div>}
        </div>
        <button role="switch" aria-checked={on} aria-label="Instant WhatsApp reply" disabled={busy} onClick={toggle}
          className={`relative h-7 w-12 shrink-0 rounded-full transition disabled:opacity-60 ${on ? 'bg-emerald-500' : 'bg-slate-300'}`}>
          <span className={`absolute top-0.5 h-6 w-6 rounded-full bg-white shadow transition-all ${on ? 'left-[1.4rem]' : 'left-0.5'}`} />
        </button>
      </div>
    </Card>
  );
}
