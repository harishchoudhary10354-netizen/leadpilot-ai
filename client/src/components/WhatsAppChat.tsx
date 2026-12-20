import { useCallback, useEffect, useRef, useState } from 'react';
import { api, ApiError } from '../lib/api';
import { Alert, Button, Card, cx } from './ui';

interface ChatMsg { id: string; direction: 'in' | 'out'; body: string; status: 'sent' | 'delivered' | 'read' | 'failed' | null; created_at: string }
interface ChatData { messages: ChatMsg[]; lastInboundAt: string | null; windowOpen: boolean }

const POLL_MS = 5000;
const time = (s: string) => new Date(s).toLocaleString(undefined, { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });

function Ticks({ status }: { status: ChatMsg['status'] }) {
  if (status === 'failed') return <span className="text-red-600" title="Not delivered">!</span>;
  const label = status === 'read' ? 'Read' : status === 'delivered' ? 'Delivered' : 'Sent';
  return <span title={label} className={status === 'read' ? 'text-sky-500' : 'text-slate-400'}>{status === 'sent' || !status ? '✓' : '✓✓'}</span>;
}

/** The lead's WhatsApp conversation, refreshed every few seconds, with a reply box. */
export function WhatsAppChat({ leadId, draft, onSent }: { leadId: string; draft?: string; onSent?: () => void }) {
  const [data, setData] = useState<ChatData | null>(null);
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const [loadErr, setLoadErr] = useState('');
  const scroller = useRef<HTMLDivElement>(null);
  const count = useRef(0);

  const load = useCallback(async () => {
    try { setData(await api<ChatData>(`/leads/${leadId}/whatsapp/messages`)); setLoadErr(''); }
    catch (e) { setLoadErr((e as Error).message); }
  }, [leadId]);

  useEffect(() => {
    void load();
    const t = setInterval(() => { if (document.visibilityState === 'visible') void load(); }, POLL_MS);
    return () => clearInterval(t);
  }, [load]);

  // Scroll to the newest message when one arrives.
  useEffect(() => {
    const n = data?.messages.length ?? 0;
    if (n !== count.current && scroller.current) scroller.current.scrollTop = scroller.current.scrollHeight;
    count.current = n;
  }, [data]);

  const send = async () => {
    const body = text.trim();
    if (!body || busy) return;
    setBusy(true); setErr('');
    try {
      await api(`/leads/${leadId}/whatsapp/messages`, { method: 'POST', body: { text: body } });
      setText(''); await load(); onSent?.();
    } catch (e) {
      setErr(e instanceof ApiError ? e.message : 'Could not send. Please try again.');
    } finally { setBusy(false); }
  };

  return (
    <Card className="p-0">
      <div className="flex items-center justify-between border-b border-slate-100 px-5 py-4">
        <h2 className="flex items-center gap-2 font-semibold text-navy-900">
          <span className="grid h-6 w-6 place-items-center rounded-full bg-emerald-500 text-xs text-white" aria-hidden>✆</span>
          WhatsApp chat
        </h2>
        <span className="text-xs text-slate-500">Updates every 5 seconds</span>
      </div>
      <div ref={scroller} className="max-h-[28rem] min-h-48 space-y-2 overflow-y-auto bg-[#efeae2] px-4 py-4" aria-live="polite">
        {loadErr && <Alert>{loadErr}</Alert>}
        {!data && !loadErr && <p className="text-center text-sm text-slate-500">Loading conversation…</p>}
        {data?.messages.length === 0 && <p className="text-center text-sm text-slate-500">No messages yet.</p>}
        {data?.messages.map((m) => (
          <div key={m.id} className={cx('flex', m.direction === 'out' ? 'justify-end' : 'justify-start')}>
            <div className={cx('max-w-[80%] rounded-lg px-3 py-2 text-sm shadow-sm', m.direction === 'out' ? 'rounded-tr-none bg-[#d9fdd3]' : 'rounded-tl-none bg-white')}>
              <p className="whitespace-pre-wrap break-words text-slate-800">{m.body}</p>
              <p className="mt-1 flex items-center justify-end gap-1 text-[11px] text-slate-500">
                {time(m.created_at)}{m.direction === 'out' && <Ticks status={m.status} />}
              </p>
            </div>
          </div>
        ))}
      </div>
      <div className="space-y-2 border-t border-slate-100 p-4">
        {data && !data.windowOpen && (
          <Alert kind="warning">WhatsApp only allows replies within 24 hours of the customer's last message. If sending fails, ask them to message you first.</Alert>
        )}
        {err && <Alert>{err}</Alert>}
        <div className="flex items-end gap-2">
          <textarea value={text} onChange={(e) => setText(e.target.value)} rows={2} maxLength={4096} aria-label="Type a WhatsApp reply"
            placeholder="Type a reply… (Enter to send, Shift+Enter for a new line)"
            onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); void send(); } }}
            className="min-h-11 flex-1 resize-y rounded-lg border border-slate-200 px-3 py-2 text-sm focus:border-emerald-500 focus:outline-none focus:ring-2 focus:ring-emerald-100" />
          <Button onClick={send} loading={busy} disabled={!text.trim()}>Send</Button>
        </div>
        {draft && <button onClick={() => setText(draft)} className="text-xs font-medium text-brand-700 hover:underline">Use the latest AI draft</button>}
      </div>
    </Card>
  );
}
