import { useState, type FormEvent } from 'react';
import type { UserDto } from '@warehoused/contracts';
import { Button, Field, LogoMark } from '@warehoused/ui';
import { post } from '../api/client';

export function Login({ onSignedIn, demo }: { onSignedIn: (u: UserDto) => void; demo: boolean }) {
  const [error, setError] = useState(''), [busy, setBusy] = useState(false);
  const submit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const form = new FormData(e.currentTarget);
    setBusy(true); setError('');
    try { onSignedIn(await post<UserDto>('auth/login', { email: form.get('email'), password: form.get('password') })); } catch (err) { setError(err instanceof Error ? err.message : 'Sign-in failed'); setBusy(false); }
  };
  return (
    <main className="grid h-full place-items-center overflow-auto bg-gradient-to-b from-[#e8eefb] to-[#c9d7f7] p-4">
      <form onSubmit={submit} className="w-full max-w-sm space-y-4 rounded-2xl bg-surface p-7 shadow-panel">
        <div className="flex items-center gap-2.5"><LogoMark size={34} /><h1 className="text-2xl font-extrabold tracking-tight">Warehoused</h1></div>
        <Field label="Email" name="email" type="email" autoComplete="username" required autoFocus defaultValue={demo ? 'manager@warehoused.example' : ''} />
        <Field label="Password" name="password" type="password" autoComplete="current-password" required error={error} />
        <Button type="submit" variant="primary" className="h-11 w-full text-[15px]" disabled={busy}>{busy ? 'Signing in…' : 'Sign in'}</Button>
        {demo && <p className="text-xs leading-5 text-ink-2">Demo passwords are created on first start and printed by <code className="rounded bg-sunken px-1">pnpm demo</code>. Accounts: admin, manager, operator and viewer.</p>}
      </form>
    </main>
  );
}
