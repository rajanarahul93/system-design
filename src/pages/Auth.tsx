import { useState, type FormEvent } from 'react';
import { Link, useNavigate, useSearchParams, Navigate } from 'react-router-dom';
import { api } from '../api';
import { useApp, Logo, type User } from '../App';

export default function Auth({ mode }: { mode: 'login' | 'register' }) {
  const { user, setUser } = useApp();
  const [params] = useSearchParams();
  const nav = useNavigate();
  const [form, setForm] = useState({ name: '', email: '', password: '' });
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const next = params.get('next')?.startsWith('/') ? params.get('next')! : '/';
  if (user) return <Navigate to={next} replace />;

  const submit = async (e: FormEvent) => {
    e.preventDefault(); setBusy(true); setError('');
    try { setUser(await api<User>(`/auth/${mode}`, { body: form })); nav(next); }
    catch (err: any) { setError(err.message); } finally { setBusy(false); }
  };
  const field = (k: keyof typeof form, label: string, type = 'text', auto = k) => (
    <label className="block space-y-1">
      <span className="text-sm font-medium">{label}</span>
      <input className="input" type={type} autoComplete={auto} required value={form[k]} onChange={(e) => setForm({ ...form, [k]: e.target.value })} minLength={k === 'password' ? 8 : undefined} />
    </label>
  );
  return (
    <div className="grid min-h-full md:grid-cols-2">
      <div className="hidden flex-col justify-between bg-zinc-900 p-10 text-zinc-100 md:flex">
        <div className="flex items-center gap-2 font-semibold"><Logo /> DesignDojo</div>
        <div className="max-w-md space-y-4">
          <h1 className="text-3xl font-semibold leading-tight">Practise design interviews the way they actually happen.</h1>
          <ul className="space-y-2 text-sm text-zinc-400">
            <li>— A real whiteboard with system components and UML tools</li>
            <li>— A timed interview with an interviewer who pushes back</li>
            <li>— Feedback on what you drew, compared with a reference design</li>
          </ul>
        </div>
        <div className="text-xs text-zinc-500">31 LLD &amp; HLD problems · coding playground · replay your design</div>
      </div>
      <div className="flex items-center justify-center p-6">
        <form onSubmit={submit} className="w-full max-w-sm space-y-4 fade-in">
          <div>
            <h2 className="text-xl font-semibold">{mode === 'login' ? 'Welcome back' : 'Create your account'}</h2>
            <p className="text-sm text-zinc-500">{mode === 'login' ? 'Sign in to continue practising.' : 'Your boards, code and progress are saved to it.'}</p>
          </div>
          {mode === 'register' && field('name', 'Name', 'text', 'name' as any)}
          {field('email', 'Email', 'email')}
          {field('password', 'Password', 'password', (mode === 'login' ? 'current-password' : 'new-password') as any)}
          {error && <p role="alert" className="text-sm text-red-600">{error}</p>}
          <button className="btn-primary h-9 w-full" disabled={busy}>{busy ? 'Please wait…' : mode === 'login' ? 'Sign in' : 'Create account'}</button>
          <p className="text-center text-sm text-zinc-500">
            {mode === 'login' ? <>New here? <Link className="text-indigo-600" to={`/register?next=${encodeURIComponent(next)}`}>Create an account</Link></> : <>Have an account? <Link className="text-indigo-600" to={`/login?next=${encodeURIComponent(next)}`}>Sign in</Link></>}
          </p>
        </form>
      </div>
    </div>
  );
}
