import { useQueryClient } from '@tanstack/react-query';
import { lazy, Suspense, useCallback, useEffect, useState } from 'react';
import { CONTRACT_VERSION, type UserDto } from '@warehoused/contracts';
import { cx, LogoMark } from '@warehoused/ui';
import { api, post } from './api/client';
import { Audit } from './panels/Audit';
import { Detail } from './panels/Detail';
import { Login, type DemoAccount } from './panels/Login';
import { Ops } from './panels/Ops';
import { CameraTools, Kpis } from './panels/Overview';
import { InsideTools } from './panels/Inside';
import { TopBar } from './panels/TopBar';
import { Tracking } from './panels/Tracking';
import { moveCamera } from './scene/Camera';
import { ThumbStudio } from './scene/Thumbs';
import { connectLive } from './state/live';
import { useStore } from './state/store';

const Scene = lazy(() => import('./scene/Scene').then((m) => ({ default: m.Scene })));

function useShortcuts() {
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey || (e.target as HTMLElement).closest('input, textarea, dialog')) return;
      const s = useStore.getState();
      if (e.key === 'Escape' && s.inside && s.selection?.type === 'site') s.setInside(false);
      else if (e.key === 'Escape') s.select(s.siteId ? { type: 'site', id: s.siteId } : null, false);
      else if (e.key === 'i') s.setInside(!s.inside);
      else if (e.key === 'h') moveCamera('home');
      else if (e.key === 'f' && (s.selection?.type === 'truck' || s.selection?.type === 'forklift')) useStore.setState({ follow: !s.follow });
      else if (e.key === '0') s.openSite(null);
      else if (/^[1-9]$/.test(e.key) && s.sites[Number(e.key) - 1]) s.openSite(s.sites[Number(e.key) - 1]!.id);
    };
    document.addEventListener('keydown', key);
    return () => document.removeEventListener('keydown', key);
  }, []);
}

function Dashboard({ onSignedOut }: { onSignedOut: () => void }) {
  const ready = useStore((s) => s.ready), link = useStore((s) => s.link), toasts = useStore((s) => s.toasts), [audit, setAudit] = useState(false);
  useEffect(() => connectLive(onSignedOut), [onSignedOut]);
  useShortcuts();
  if (!ready) return <div role="status" className="grid h-full place-items-center"><div className="flex items-center gap-3 text-ink-2"><LogoMark size={30} />{link === 'lost' ? 'The server is not answering. Trying again…' : 'Loading the yard…'}</div></div>;
  return (
    <div className="relative h-full">
      <div className="absolute inset-0"><Suspense><Scene /></Suspense></div>
      <ThumbStudio />
      <div className="pointer-events-none absolute inset-0 z-10 flex flex-col">
        <TopBar onAudit={() => setAudit(true)} onSignOut={() => { void post('auth/logout').catch(() => undefined).finally(onSignedOut); }} />
        <div className="flex min-h-0 flex-1 flex-col justify-between gap-2 p-2 sm:p-3 lg:flex-row lg:gap-4 lg:p-4">
          <div className="flex min-w-0 flex-1 flex-col justify-between"><div><div className="flex items-start justify-between gap-3"><Kpis /><div className="hidden sm:block"><CameraTools /></div></div><InsideTools /></div><div className="max-w-[760px]"><Tracking /></div></div>
          <div className="flex max-h-[52vh] w-full flex-col justify-between gap-2 lg:max-h-none lg:w-[372px]"><div className="flex min-h-0 flex-col"><Detail /></div><div className="shrink-0 max-lg:hidden"><Ops /></div></div>
        </div>
      </div>
      <div aria-live="polite" className="pointer-events-none absolute bottom-6 left-1/2 z-50 flex -translate-x-1/2 flex-col items-center gap-2">
        {toasts.map((t) => <p key={t.id} className={cx('max-w-md rounded-lg px-4 py-2.5 text-sm font-semibold text-white shadow-panel', t.tone === 'good' ? 'bg-ink' : 'bg-bad')}>{t.text}</p>)}
      </div>
      {audit && <Audit onClose={() => setAudit(false)} />}
    </div>
  );
}

export function App() {
  const user = useStore((s) => s.user), [checked, setChecked] = useState(false), [open, setOpen] = useState<{ accounts: DemoAccount[]; resetHours: number }>({ accounts: [], resetHours: 0 }), client = useQueryClient();
  useEffect(() => {
    void Promise.all([
      api<{ demo: boolean; contractVersion: string; accounts?: DemoAccount[]; resetHours?: number }>('meta').then((m) => {
        useStore.setState({ demo: m.demo });
        setOpen({ accounts: m.accounts ?? [], resetHours: m.resetHours ?? 0 });
        if (m.contractVersion !== CONTRACT_VERSION) console.warn(`API contract ${m.contractVersion} does not match this app (${CONTRACT_VERSION})`);
      }).catch(() => undefined),
      api<UserDto>('auth/me').then((u) => useStore.setState({ user: u })).catch(() => undefined),
    ]).then(() => setChecked(true));
  }, []);
  const signedOut = useCallback(() => { client.clear(); useStore.setState({ user: null, ready: false, link: 'connecting', selection: null, siteId: null, inside: false, interior: null, tab: 'docks' }); }, [client]);
  if (!checked) return null;
  return user ? <Dashboard onSignedOut={signedOut} /> : <Login {...open} onSignedIn={(u) => useStore.setState({ user: u })} />;
}
