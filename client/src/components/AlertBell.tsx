import { useCallback, useEffect, useRef, useState } from 'react';
import { Link } from 'react-router';
import { api, SOURCE_LABEL } from '../lib/api';
import { cx, fmtDateTime } from './ui';

interface AlertItem { id: string; action: string; created_at: string; lead_id: string | null; lead_name: string; source: string | null }

const TEXT: Record<string, (a: AlertItem) => string> = {
  lead_received: (a) => `New lead: ${a.lead_name}${a.source ? ` (${SOURCE_LABEL[a.source] ?? a.source})` : ''}`,
  whatsapp_received: (a) => `New WhatsApp message from ${a.lead_name}`,
  whatsapp_auto_sent: (a) => `Instant reply sent to ${a.lead_name}`,
  auto_reply_failed: (a) => `Instant reply to ${a.lead_name} failed`,
};
const label = (a: AlertItem) => (TEXT[a.action] ?? (() => a.action))(a);

const POLL_MS = 30_000;
const SEEN_KEY = 'leadpilot.alertsSeenAt';
const canNotify = () => typeof Notification !== 'undefined';

/** Bell with a badge for new leads and messages. Checks every 30 seconds while the tab is open. */
export function AlertBell({ light }: { light?: boolean }) {
  const [alerts, setAlerts] = useState<AlertItem[]>([]);
  const [open, setOpen] = useState(false);
  const [seenAt, setSeenAt] = useState(() => localStorage.getItem(SEEN_KEY) ?? new Date(0).toISOString());
  const [perm, setPerm] = useState(() => (canNotify() ? Notification.permission : 'denied'));
  const known = useRef<Set<string> | null>(null);
  const box = useRef<HTMLDivElement>(null);

  const poll = useCallback(async () => {
    try {
      const { alerts: list } = await api<{ alerts: AlertItem[] }>('/alerts');
      // Pop a desktop notification only for alerts that arrived since the page loaded.
      if (known.current && canNotify() && Notification.permission === 'granted') {
        for (const a of list.filter((x) => !known.current!.has(x.id)).slice(0, 3)) {
          const n = new Notification('LeadPilot AI', { body: label(a), tag: a.id });
          n.onclick = () => { window.focus(); if (a.lead_id) window.location.assign(`/app/leads/${a.lead_id}`); };
        }
      }
      known.current = new Set(list.map((x) => x.id));
      setAlerts(list);
    } catch { /* offline or signed out: try again next time */ }
  }, []);

  useEffect(() => {
    void poll();
    const t = setInterval(() => { if (document.visibilityState === 'visible' || perm === 'granted') void poll(); }, POLL_MS);
    return () => clearInterval(t);
  }, [poll, perm]);

  const unread = alerts.filter((a) => a.created_at > seenAt).length;

  useEffect(() => {
    const base = document.title.replace(/^\(\d+\) /, '');
    document.title = unread ? `(${unread}) ${base}` : base;
  }, [unread]);

  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent) => { if (!box.current?.contains(e.target as Node)) setOpen(false); };
    document.addEventListener('mousedown', close);
    return () => document.removeEventListener('mousedown', close);
  }, [open]);

  const toggle = () => {
    const next = !open;
    setOpen(next);
    if (next && alerts[0]) { localStorage.setItem(SEEN_KEY, alerts[0].created_at); setTimeout(() => setSeenAt(alerts[0].created_at), 1500); }
  };
  const enable = async () => { if (canNotify()) setPerm(await Notification.requestPermission()); };

  return (
    <div ref={box} className="relative">
      <button onClick={toggle} aria-label={unread ? `${unread} new alerts` : 'Alerts'}
        className={cx('relative rounded-lg p-2 transition', light ? 'text-slate-300 hover:bg-navy-800 hover:text-white' : 'text-slate-600 hover:bg-slate-100')}>
        <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden><path d="M6 8a6 6 0 1 1 12 0c0 7 3 9 3 9H3s3-2 3-9" /><path d="M10.3 21a1.94 1.94 0 0 0 3.4 0" /></svg>
        {unread > 0 && <span className="absolute -right-0.5 -top-0.5 grid h-5 min-w-5 place-items-center rounded-full bg-red-500 px-1 text-[11px] font-bold text-white">{unread > 9 ? '9+' : unread}</span>}
      </button>
      {open && (
        <div className={cx('absolute z-40 w-80 max-w-[calc(100vw-2rem)] overflow-hidden rounded-xl border border-slate-200 bg-white text-slate-800 shadow-xl', light ? 'right-0 top-0 translate-x-[calc(100%+0.75rem)]' : 'right-0 mt-2')}>
          <div className="flex items-center justify-between border-b border-slate-100 px-4 py-3">
            <p className="text-sm font-semibold text-navy-900">Alerts</p>
            {perm === 'default' && <button onClick={enable} className="text-xs font-medium text-brand-700 hover:underline">Turn on desktop alerts</button>}
            {perm === 'granted' && <span className="text-xs text-emerald-700">Desktop alerts on</span>}
          </div>
          {alerts.length === 0 ? <p className="p-4 text-sm text-slate-500">No alerts yet. New leads will appear here.</p> : (
            <ul className="max-h-96 divide-y divide-slate-100 overflow-y-auto">
              {alerts.map((a) => (
                <li key={a.id}>
                  <Link to={a.lead_id ? `/app/leads/${a.lead_id}` : '/app/leads'} onClick={() => setOpen(false)}
                    className={cx('block px-4 py-2.5 text-sm hover:bg-slate-50', a.created_at > seenAt && 'bg-brand-50/60')}>
                    <span className={cx('block', a.action === 'auto_reply_failed' && 'text-red-700')}>{label(a)}</span>
                    <span className="text-xs text-slate-500">{fmtDateTime(a.created_at)}</span>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </div>
  );
}
