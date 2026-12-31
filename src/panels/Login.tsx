import { useState, type FormEvent } from 'react';
import type { Role, UserDto } from '@warehoused/contracts';
import { Button, cx, Field, LogoMark } from '@warehoused/ui';
import { post } from '../api/client';

export interface DemoAccount { email: string; password: string; role: Role }

const ROLES: Record<Role, { name: string; can: string }> = {
  viewer: { name: 'Viewer', can: 'Looks around every site, changes nothing' },
  operator: { name: 'Operator', can: 'Directs trucks, forklifts and pallets at two sites' },
  manager: { name: 'Manager', can: 'Runs every site, sets up aisles, causes incidents' },
  admin: { name: 'Admin', can: 'Does all of that and reads the activity log' },
};
const ORDER = Object.keys(ROLES) as Role[];

export function Login({ onSignedIn, accounts, resetHours }: { onSignedIn: (u: UserDto) => void; accounts: DemoAccount[]; resetHours: number }) {
  const [error, setError] = useState(''), [busy, setBusy] = useState<string | null>(null);
  const demo = accounts.length > 0;
  const signIn = async (who: string, email: unknown, password: unknown) => {
    setBusy(who); setError('');
    try { onSignedIn(await post<UserDto>('auth/login', { email, password })); } catch (err) { setError(err instanceof Error ? err.message : 'Sign-in failed'); setBusy(null); }
  };
  const submit = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const form = new FormData(e.currentTarget);
    void signIn('form', form.get('email'), form.get('password'));
  };
  return (
    <main className="grid h-full place-items-center overflow-auto bg-gradient-to-b from-[#e8eefb] to-[#c9d7f7] p-4">
      <div className={cx('w-full rounded-2xl bg-surface p-5 shadow-panel sm:p-7', demo ? 'max-w-4xl' : 'max-w-sm')}>
        <div className="flex items-center gap-2.5"><LogoMark size={34} /><h1 className="text-2xl font-extrabold tracking-tight">Warehoused</h1></div>
        <div className={cx('mt-5', demo && 'grid gap-7 md:grid-cols-[1fr_280px] md:gap-9')}>
          {demo && <section aria-labelledby="accounts-title">
            <h2 id="accounts-title" className="text-base font-bold">Try it with a demo account</h2>
            <p className="mt-0.5 text-sm text-ink-2">Everyone shares this demo.{resetHours > 0 && ` Changes are undone every ${resetHours} hours.`}</p>
            <ul className="mt-3 divide-y divide-line border-y border-line">
              {[...accounts].sort((a, b) => ORDER.indexOf(a.role) - ORDER.indexOf(b.role)).map((a) => (
                <li key={a.role} className="flex flex-wrap items-center gap-x-4 gap-y-2 py-3">
                  <div className="min-w-0 flex-1 basis-56">
                    <h3 className="text-sm font-bold">{ROLES[a.role].name}</h3>
                    <p className="text-xs leading-5 text-ink-2">{ROLES[a.role].can}</p>
                    <dl className="mt-1 grid grid-cols-[auto_1fr] gap-x-2 text-xs leading-5">
                      <dt className="text-ink-2">Email</dt><dd className="font-semibold break-all select-all">{a.email}</dd>
                      <dt className="text-ink-2">Password</dt><dd className="font-mono font-semibold break-all select-all">{a.password}</dd>
                    </dl>
                  </div>
                  <Button variant={a.role === 'viewer' ? 'primary' : 'secondary'} className="w-40" disabled={busy !== null} onClick={() => void signIn(a.role, a.email, a.password)}>{busy === a.role ? 'Signing in…' : `Enter as ${a.role}`}</Button>
                </li>
              ))}
            </ul>
          </section>}
          <form onSubmit={submit} className="space-y-4">
            {demo && <h2 className="text-base font-bold">Or sign in yourself</h2>}
            <Field label="Email" name="email" type="email" autoComplete="username" required autoFocus={!demo} />
            <Field label="Password" name="password" type="password" autoComplete="current-password" required error={error} />
            <Button type="submit" variant={demo ? 'secondary' : 'primary'} className="h-11 w-full text-[15px]" disabled={busy !== null}>{busy === 'form' ? 'Signing in…' : 'Sign in'}</Button>
          </form>
        </div>
      </div>
    </main>
  );
}
