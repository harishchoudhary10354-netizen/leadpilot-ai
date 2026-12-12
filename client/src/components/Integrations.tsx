import { useState } from 'react';
import { api, API_URL } from '../lib/api';
import { useApi } from '../lib/useApi';
import { Alert, Button, Card, Field, fmtDateTime, Input } from './ui';

interface Integ { id: string; provider: 'google_ads' | 'meta_leads' | 'whatsapp'; external_id: string | null; label: string; last_event_at: string | null }
interface ListRes { enabled: boolean; metaEnabled?: boolean; integrations: Integ[] }

const NAMES = { google_ads: 'Google Ads lead forms', meta_leads: 'Facebook & Instagram lead ads', whatsapp: 'WhatsApp' };

export function Integrations() {
  const { data, error, reload } = useApi<ListRes>('/integrations');
  const [open, setOpen] = useState<'' | Integ['provider']>('');
  const [f, setF] = useState({ id: '', token: '', waba: '' });
  const [busy, setBusy] = useState(false); const [err, setErr] = useState('');
  const [google, setGoogle] = useState<{ url: string; key: string } | null>(null);

  const add = async (provider: Integ['provider']) => {
    setBusy(true); setErr('');
    try {
      const body = provider === 'google_ads' ? { provider }
        : provider === 'meta_leads' ? { provider, page_id: f.id.trim(), access_token: f.token.trim() }
        : { provider, phone_number_id: f.id.trim(), access_token: f.token.trim(), ...(f.waba.trim() ? { waba_id: f.waba.trim() } : {}) };
      if (provider !== 'google_ads' && f.token.trim().length < 50) throw new Error('That token looks too short. Paste the full access token from Meta (it usually starts with EAA and is over 100 characters).');
      const r = await api<{ integration: Integ; webhookKey?: string }>('/integrations', { method: 'POST', body });
      if (r.webhookKey) setGoogle({ url: `${API_URL}/api/webhooks/google/${r.integration.id}`, key: r.webhookKey });
      setF({ id: '', token: '', waba: '' }); setOpen(''); await reload();
    } catch (e) { setErr((e as Error).message); } finally { setBusy(false); }
  };
  const remove = async (id: string) => {
    if (!confirm('Disconnect this integration? New leads from it will stop arriving.')) return;
    try { await api(`/integrations/${id}`, { method: 'DELETE' }); await reload(); } catch (e) { setErr((e as Error).message); }
  };

  if (error) return <Card><Alert>{error}</Alert></Card>;
  if (!data) return null;
  return (
    <Card className="lg:col-span-3">
      <h2 className="font-semibold text-navy-900">Lead sources</h2>
      <p className="mt-1 text-sm text-slate-500">New leads from these sources are added, scored and given a draft reply automatically. Nothing is sent without your approval.</p>
      {!data.enabled && <div className="mt-4"><Alert kind="info">Integrations are not switched on for this server yet.</Alert></div>}
      {err && <div className="mt-4"><Alert>{err}</Alert></div>}
      {google && (
        <div className="mt-4"><Alert kind="success">
          <p className="font-medium">Google Ads webhook created. Copy both values now; the key is shown only once.</p>
          <p className="mt-2 break-all"><strong>Webhook URL:</strong> {google.url}</p>
          <p className="mt-1 break-all"><strong>Key:</strong> {google.key}</p>
          <p className="mt-2 text-xs">In Google Ads, open your lead form → Lead delivery → Webhook integration, paste both, then click "Send test data".</p>
        </Alert></div>
      )}

      {data.integrations.length > 0 && (
        <ul className="mt-4 divide-y divide-slate-100 rounded-lg border border-slate-200">
          {data.integrations.map((i) => (
            <li key={i.id} className="flex flex-wrap items-center justify-between gap-2 p-3 text-sm">
              <div><p className="font-medium text-slate-900">{NAMES[i.provider]}</p><p className="text-xs text-slate-500">{i.label}{i.external_id ? ` · ${i.external_id}` : ''} · {i.last_event_at ? `last lead ${fmtDateTime(i.last_event_at)}` : 'no leads yet'}</p></div>
              <Button variant="ghost" onClick={() => remove(i.id)}>Disconnect</Button>
            </li>
          ))}
        </ul>
      )}

      {data.enabled && (
        <div className="mt-4 flex flex-wrap gap-2">
          <Button variant="secondary" loading={busy && open === ''} onClick={() => add('google_ads')}>Connect Google Ads</Button>
          <Button variant="secondary" disabled={!data.metaEnabled} onClick={() => setOpen(open === 'meta_leads' ? '' : 'meta_leads')}>Connect Facebook/Instagram</Button>
          <Button variant="secondary" disabled={!data.metaEnabled} onClick={() => setOpen(open === 'whatsapp' ? '' : 'whatsapp')}>Connect WhatsApp</Button>
        </div>
      )}
      {data.enabled && !data.metaEnabled && <p className="mt-2 text-xs text-slate-500">Facebook, Instagram and WhatsApp need the Meta app settings on the server first.</p>}

      {open && (
        <div className="mt-4 grid gap-3 rounded-lg bg-slate-50 p-4 sm:grid-cols-2">
          <Field label={open === 'meta_leads' ? 'Facebook Page ID' : 'WhatsApp phone number ID'}><Input inputMode="numeric" autoComplete="off" name="integration-id" value={f.id} onChange={(e) => setF({ ...f, id: e.target.value })} /></Field>
          <Field label={open === 'meta_leads' ? 'Page access token' : 'WhatsApp access token'} hint="Encrypted on our server; never shown again."><Input type="password" autoComplete="new-password" name="integration-token" placeholder="Paste token (starts with EAA…)" value={f.token} onChange={(e) => setF({ ...f, token: e.target.value })} /></Field>
          {open === 'whatsapp' && <Field label="WhatsApp Business Account ID" hint="Shown in Meta as 'Messaging account ID', next to the phone number ID."><Input inputMode="numeric" autoComplete="off" name="integration-waba" value={f.waba} onChange={(e) => setF({ ...f, waba: e.target.value })} /></Field>}
          <div className="sm:col-span-2"><Button loading={busy} disabled={!f.id || !f.token} onClick={() => add(open)}>Connect</Button></div>
        </div>
      )}
    </Card>
  );
}
