import { useState, type FormEvent, type ReactNode } from 'react';
import { Link, useLocation, useNavigate } from 'react-router';
import { configured, supabase } from '../lib/api';
import { Alert, Button, Card, Field, Input, Logo } from '../components/ui';

function Shell({ title, children, footer }: { title: string; children: ReactNode; footer?: ReactNode }) {
  return (
    <div className="grid min-h-screen place-items-center bg-slate-50 px-4 py-12">
      <div className="w-full max-w-sm">
        <Link to="/" className="mb-8 flex justify-center"><Logo /></Link>
        <Card className="p-7">
          <h1 className="mb-6 text-xl font-semibold text-navy-900">{title}</h1>
          {!configured && <div className="mb-4"><Alert kind="warning">Supabase is not configured. Add client/.env (see .env.example).</Alert></div>}
          {children}
        </Card>
        {footer && <p className="mt-6 text-center text-sm text-slate-600">{footer}</p>}
      </div>
    </div>
  );
}

function useSubmit() {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [info, setInfo] = useState('');
  const run = (fn: () => Promise<void>) => async (e: FormEvent) => {
    e.preventDefault(); setBusy(true); setError(''); setInfo('');
    try { await fn(); } catch (err) { setError((err as Error).message); } finally { setBusy(false); }
  };
  return { busy, error, info, setInfo, run };
}

export function Login() {
  const nav = useNavigate();
  const from = (useLocation().state as { from?: string } | null)?.from ?? '/app';
  const [email, setEmail] = useState(''); const [password, setPassword] = useState('');
  const s = useSubmit();
  return (
    <Shell title="Log in" footer={<>No account? <Link className="font-medium text-brand-600" to="/register">Start free</Link></>}>
      <form className="space-y-4" onSubmit={s.run(async () => {
        const { error } = await supabase.auth.signInWithPassword({ email, password });
        if (error) throw error;
        nav(from, { replace: true });
      })}>
        {s.error && <Alert>{s.error}</Alert>}
        <Field label="Email"><Input type="email" autoComplete="email" required value={email} onChange={(e) => setEmail(e.target.value)} /></Field>
        <Field label="Password"><Input type="password" autoComplete="current-password" required value={password} onChange={(e) => setPassword(e.target.value)} /></Field>
        <Button className="w-full" loading={s.busy}>Log in</Button>
        <Link to="/forgot-password" className="block text-center text-sm text-slate-600 hover:text-navy-900">Forgot password?</Link>
      </form>
    </Shell>
  );
}

export function Register() {
  const nav = useNavigate();
  const [f, setF] = useState({ full_name: '', agency_name: '', email: '', password: '' });
  const s = useSubmit();
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement>) => setF({ ...f, [k]: e.target.value });
  return (
    <Shell title="Create your account" footer={<>Already have an account? <Link className="font-medium text-brand-600" to="/login">Log in</Link></>}>
      <form className="space-y-4" onSubmit={s.run(async () => {
        if (f.password.length < 8) throw new Error('Password must be at least 8 characters.');
        const { data, error } = await supabase.auth.signUp({
          email: f.email, password: f.password,
          options: { data: { full_name: f.full_name, agency_name: f.agency_name }, emailRedirectTo: `${location.origin}/app` },
        });
        if (error) throw error;
        if (data.session) nav('/app/settings', { replace: true });
        else s.setInfo('Check your email to confirm your account, then log in.');
      })}>
        {s.error && <Alert>{s.error}</Alert>}
        {s.info && <Alert kind="success">{s.info}</Alert>}
        <Field label="Your name"><Input required maxLength={120} value={f.full_name} onChange={set('full_name')} /></Field>
        <Field label="Agency name"><Input required maxLength={120} value={f.agency_name} onChange={set('agency_name')} /></Field>
        <Field label="Work email"><Input type="email" autoComplete="email" required value={f.email} onChange={set('email')} /></Field>
        <Field label="Password" hint="At least 8 characters."><Input type="password" autoComplete="new-password" required minLength={8} value={f.password} onChange={set('password')} /></Field>
        <Button className="w-full" loading={s.busy}>Create account</Button>
      </form>
    </Shell>
  );
}

export function ForgotPassword() {
  const [email, setEmail] = useState('');
  const s = useSubmit();
  return (
    <Shell title="Reset your password" footer={<Link className="font-medium text-brand-600" to="/login">Back to log in</Link>}>
      <form className="space-y-4" onSubmit={s.run(async () => {
        const { error } = await supabase.auth.resetPasswordForEmail(email, { redirectTo: `${location.origin}/reset-password` });
        if (error) throw error;
        s.setInfo('If an account exists for that email, a reset link is on its way.');
      })}>
        {s.error && <Alert>{s.error}</Alert>}
        {s.info && <Alert kind="success">{s.info}</Alert>}
        <Field label="Email"><Input type="email" required value={email} onChange={(e) => setEmail(e.target.value)} /></Field>
        <Button className="w-full" loading={s.busy}>Send reset link</Button>
      </form>
    </Shell>
  );
}

export function ResetPassword() {
  const nav = useNavigate();
  const [password, setPassword] = useState('');
  const s = useSubmit();
  return (
    <Shell title="Choose a new password">
      <form className="space-y-4" onSubmit={s.run(async () => {
        if (password.length < 8) throw new Error('Password must be at least 8 characters.');
        const { error } = await supabase.auth.updateUser({ password });
        if (error) throw error;
        nav('/app', { replace: true });
      })}>
        {s.error && <Alert>{s.error}</Alert>}
        <Field label="New password"><Input type="password" autoComplete="new-password" required minLength={8} value={password} onChange={(e) => setPassword(e.target.value)} /></Field>
        <Button className="w-full" loading={s.busy}>Update password</Button>
      </form>
    </Shell>
  );
}
