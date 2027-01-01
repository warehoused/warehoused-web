import { Bell, ChevronDown, History, LogOut, Network, Pause, Play, Search, Warehouse } from 'lucide-react';
import { useQuery } from '@tanstack/react-query';
import { useEffect, useRef, useState, type ReactNode, type RefObject } from 'react';
import type { SearchHit } from '@warehoused/contracts';
import { Avatar, Badge, Button, cx, LogoMark, Panel, Progress } from '@warehoused/ui';
import { api, post } from '../api/client';
import { Thumb } from '../scene/Thumbs';
import { severityTone, time } from '../state/format';
import { useCan, useClock, useCommand } from '../state/hooks';
import { useRows, useStore, type OpsTab, type SelectionType } from '../state/store';

/** Closes a popover on Escape or a click elsewhere. */
function useDismiss(ref: RefObject<HTMLElement | null>, open: boolean, close: () => void) {
  useEffect(() => {
    if (!open) return;
    const click = (e: PointerEvent) => { if (!ref.current?.contains(e.target as Node)) close(); };
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape') { e.stopPropagation(); close(); ref.current?.querySelector('button')?.focus(); } };
    document.addEventListener('pointerdown', click, true);
    document.addEventListener('keydown', key, true);
    return () => { document.removeEventListener('pointerdown', click, true); document.removeEventListener('keydown', key, true); };
  });
}
function Popover({ label, trigger, children, className, width = 'w-80' }: { label: string; trigger: (open: boolean) => ReactNode; children: (close: () => void) => ReactNode; className?: string; width?: string }) {
  const [open, setOpen] = useState(false), ref = useRef<HTMLDivElement>(null);
  const close = () => setOpen(false);
  useDismiss(ref, open, close);
  return (
    <div ref={ref} className="relative">
      <button type="button" aria-label={label} aria-expanded={open} onClick={() => setOpen(!open)} className={cx('outline-none focus-visible:ring-2 focus-visible:ring-brand', className)}>{trigger(open)}</button>
      {open && <Panel className={cx('absolute top-full right-0 z-40 mt-2 max-h-[70vh] max-w-[calc(100vw-1rem)] overflow-y-auto p-2', width)}>{children(close)}</Panel>}
    </div>
  );
}

function GlobalSearch() {
  const [text, setText] = useState(''), [q, setQ] = useState(''), [open, setOpen] = useState(false), [at, setAt] = useState(0);
  const input = useRef<HTMLInputElement>(null), box = useRef<HTMLDivElement>(null);
  const select = useStore((s) => s.select), openSite = useStore((s) => s.openSite);
  useEffect(() => { const t = setTimeout(() => { setQ(text.trim()); setAt(0); }, 180); return () => clearTimeout(t); }, [text]);
  useEffect(() => {
    const key = (e: KeyboardEvent) => { if (e.key === '/' && !(e.target as HTMLElement).closest('input, textarea')) { e.preventDefault(); input.current?.focus(); } };
    document.addEventListener('keydown', key);
    return () => document.removeEventListener('keydown', key);
  }, []);
  useDismiss(box, open, () => setOpen(false));
  const { data = [], isFetching, error } = useQuery({ queryKey: ['search', q], queryFn: () => api<SearchHit[]>(`search?q=${encodeURIComponent(q)}`), enabled: q.length > 1 });
  const go = (hit: SearchHit | undefined) => {
    if (!hit) return;
    if (hit.type === 'site') openSite(hit.id); else { if (hit.siteId) useStore.setState({ siteId: hit.siteId }); select({ type: hit.type as SelectionType, id: hit.id }); }
    setOpen(false); setText(''); input.current?.blur();
  };
  return (
    <div ref={box} className="relative hidden min-w-0 flex-1 sm:block sm:max-w-sm">
      <Search size={16} className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-ink-3" />
      <input ref={input} value={text} role="combobox" aria-expanded={open && q.length > 1} aria-controls="search-results" aria-activedescendant={data[at] ? `hit-${at}` : undefined} aria-label="Search sites, trucks, forklifts, pallets, positions, deliveries, counts and shipments" placeholder="Search trucks, pallets, positions…"
        onChange={(e) => { setText(e.target.value); setOpen(true); }} onFocus={() => setOpen(true)}
        onKeyDown={(e) => {
          if (e.key === 'ArrowDown') { e.preventDefault(); setAt((i) => Math.min(i + 1, data.length - 1)); }
          if (e.key === 'ArrowUp') { e.preventDefault(); setAt((i) => Math.max(i - 1, 0)); }
          if (e.key === 'Enter') go(data[at]);
        }}
        className="h-9 w-full rounded-lg border border-line bg-sunken pr-8 pl-9 text-sm outline-none placeholder:text-ink-3 focus:border-brand focus:bg-surface" />
      <kbd className="pointer-events-none absolute top-1/2 right-2.5 -translate-y-1/2 rounded border border-line bg-surface px-1.5 text-[11px] text-ink-3">/</kbd>
      {open && q.length > 1 && (
        <Panel id="search-results" role="listbox" className="absolute top-full right-0 left-0 z-40 mt-2 max-h-96 overflow-y-auto p-1.5">
          {data.map((h, i) => (
            <button key={`${h.type}${h.id}`} id={`hit-${i}`} role="option" aria-selected={i === at} type="button" onClick={() => go(h)} onPointerEnter={() => setAt(i)} className={cx('flex w-full items-center justify-between gap-3 rounded-lg px-2.5 py-1.5 text-left', i === at && 'bg-brand-soft')}>
              <span className="min-w-0"><span className="block truncate text-sm font-semibold">{h.title}</span><span className="block truncate text-xs text-ink-2">{h.subtitle}</span></span><Badge>{{ place: 'position', receipt: 'delivery' }[h.type as string] ?? h.type}</Badge>
            </button>
          ))}
          {!data.length && <p className="px-2.5 py-3 text-sm text-ink-2">{error ? error.message : isFetching ? 'Searching…' : `Nothing matches “${q}”. Try a number such as TRK-2101, or a position such as FL0106.`}</p>}
        </Panel>
      )}
    </div>
  );
}

function SiteSwitcher() {
  const sites = useStore((s) => s.sites), siteId = useStore((s) => s.siteId), openSite = useStore((s) => s.openSite);
  const kpi = useRows('kpi'), docks = useRows('dock');
  const facts = (id: string) => {
    const k = kpi[id], d = Object.values(docks).filter((x) => x.siteId === id);
    return { full: k && k.capacity ? Math.round((k.stockOnHand / k.capacity) * 100) : 0, docked: `${d.filter((x) => x.status === 'occupied').length}/${d.length} docked` };
  };
  const site = sites.find((s) => s.id === siteId);
  return (
    <Popover label="Switch site" width="w-80" className="rounded-lg" trigger={(open) => (
      <span className="flex h-10 items-center gap-2.5 rounded-lg border border-line bg-surface pr-2 pl-1.5 text-left hover:bg-sunken">
        {sites.length > 1 ? <span className="rounded-md bg-brand px-1.5 py-1.5 text-[11px] font-bold text-white">{site?.id ?? 'ALL'}</span> : <Warehouse size={18} className="ml-1 text-brand" />}
        <span className="hidden w-36 min-w-0 md:block"><span className="block truncate text-[13px] leading-4 font-bold">{site?.name ?? 'Network overview'}</span><span className="block truncate text-[11px] text-ink-2">{site ? `${facts(site.id).full}% full · ${facts(site.id).docked}` : `${sites.length} sites`}</span></span>
        <ChevronDown size={15} className={cx('text-ink-2 transition-transform', open && 'rotate-180')} />
      </span>
    )}>
      {(close) => (
        <>
          {sites.length > 1 && <button type="button" onClick={() => { openSite(null); close(); }} className={cx('flex w-full items-center gap-3 rounded-lg p-2 text-left', siteId === null ? 'bg-brand-soft' : 'hover:bg-sunken')}>
            <span className="grid size-10 place-items-center rounded-lg bg-ink text-white"><Network size={18} /></span><span><span className="block text-sm font-bold">Network overview</span><span className="text-xs text-ink-2">All {sites.length} sites</span></span>
          </button>}
          {sites.map((s) => {
            const f = facts(s.id);
            return (
              <button key={s.id} type="button" onClick={() => { openSite(s.id); close(); }} className={cx('flex w-full items-center gap-3 rounded-lg p-2 text-left', s.id === siteId ? 'bg-brand-soft' : 'hover:bg-sunken')}>
                <Thumb name={`site:${s.id}`} size={40} />
                <span className="min-w-0 flex-1">
                  <span className="flex justify-between text-sm font-bold"><span className="truncate">{s.name}</span><span className="tabular-nums">{f.full}%</span></span>
                  <Progress label={`${s.name} fill level`} value={f.full} className="my-1" />
                  <span className="text-xs text-ink-2">{s.id} · {f.docked}</span>
                </span>
              </button>
            );
          })}
        </>
      )}
    </Popover>
  );
}

const incidents: { kind: string; label: string; inside?: true }[] = [{ kind: 'dock_blocked', label: 'Block a dock' }, { kind: 'forklift_fault', label: 'Break down a forklift' }, { kind: 'truck_delay', label: 'Delay a truck' },
  { kind: 'pallet_damaged', label: 'Damage a pallet', inside: true }, { kind: 'lot_expired', label: 'Expire a lot', inside: true }, { kind: 'bin_miscounted', label: 'Miscount a position', inside: true }];
/** Opens a building on one of its lists. */
function goInside(siteId: string, tab: OpsTab) {
  useStore.setState({ siteId });
  useStore.getState().setInside(true);
  useStore.setState({ tab });
}
function LiveControl() {
  const { link, speed, paused, simulatorOnline, siteId, sites, demo } = useStore();
  const manager = useCan('manager') && demo, clock = useClock(), select = useStore((s) => s.select), openSite = useStore((s) => s.openSite);
  const setSpeed = useCommand((b: { speed?: number; paused?: boolean }) => post('demo/speed', b), (_, b) => (b.paused === true ? 'Demo paused' : b.paused === false ? 'Demo running' : `Running at ${b.speed}×`));
  const incident = useCommand((kind: string) => post<{ type: 'dock' | 'forklift' | 'truck' | 'pallet' | 'count'; id: string }>('demo/incident', { kind, siteId: siteId ?? sites[0]?.id }), (r, kind) => {
    if (incidents.find((i) => i.kind === kind)?.inside) goInside(siteId ?? sites[0]!.id, 'control');
    select({ type: r.type, id: r.id }); return `Incident started on ${r.id}`; });
  const reset = useCommand(() => post('demo/reset'), () => { openSite(siteId); return 'Demo data restored'; });
  const [confirm, setConfirm] = useState(false);
  const state = link !== 'live' ? { text: link === 'lost' ? 'Reconnecting' : 'Connecting', dot: 'bg-bad-mark', box: 'bg-bad-soft text-bad' } : !simulatorOnline ? { text: 'No device data', dot: 'bg-warn-mark', box: 'bg-warn-soft text-warn' } : paused ? { text: 'Paused', dot: 'bg-warn-mark', box: 'bg-warn-soft text-warn' } : { text: 'Live', dot: 'bg-good-mark', box: 'bg-good-soft text-good' };
  const chip = <span role="status" className={cx('flex h-8 items-center gap-1.5 rounded-lg px-2.5 text-xs font-semibold whitespace-nowrap', state.box)}><span className={cx('size-2 rounded-full', state.dot)} />{state.text}<span className="text-ink tabular-nums">{time(clock)}</span>{speed > 1 && !paused && <span>{speed}×</span>}</span>;
  if (!manager) return chip;
  return (
    <Popover label="Demo controls" className="rounded-lg" trigger={() => chip} width="w-72">
      {() => (
        <div className="space-y-3 p-1.5">
          <div>
            <p className="mb-1.5 text-sm font-bold">Demo speed</p>
            <div className="flex gap-1.5">
              <Button aria-label={paused ? 'Resume' : 'Pause'} onClick={() => setSpeed.mutate({ paused: !paused })}>{paused ? <Play size={15} /> : <Pause size={15} />}</Button>
              {[1, 4, 10].map((s) => <Button key={s} className="flex-1" aria-pressed={speed === s} variant={speed === s ? 'primary' : 'secondary'} onClick={() => setSpeed.mutate({ speed: s })}>{s}×</Button>)}
            </div>
          </div>
          <div><p className="mb-1.5 text-sm font-bold">{sites.length > 1 ? `Cause a problem at ${siteId ?? sites[0]?.id}` : 'Cause a problem'}</p><div className="grid grid-cols-2 gap-1.5">{incidents.map((i) => <Button key={i.kind} disabled={incident.isPending} onClick={() => incident.mutate(i.kind)}>{i.label}</Button>)}</div></div>
          {confirm ? <div className="flex gap-1.5"><Button variant="danger" className="flex-1" disabled={reset.isPending} onClick={() => { reset.mutate(undefined); setConfirm(false); }}>Discard and restore</Button><Button onClick={() => setConfirm(false)}>Keep</Button></div>
            : <Button className="w-full" onClick={() => setConfirm(true)}>Restore original data</Button>}
        </div>
      )}
    </Popover>
  );
}

function Alerts() {
  const alerts = Object.values(useRows('alert')).sort((a, b) => b.openedAt.localeCompare(a.openedAt)), fresh = alerts.filter((a) => !a.ackedAt).length;
  const select = useStore((s) => s.select), openSite = useStore((s) => s.openSite), operator = useCan('operator');
  const sites = useStore((s) => s.sites);
  const ack = useCommand((id: string) => post(`alerts/${id}/ack`), () => 'Marked as seen');
  return (
    <Popover label={`Alerts, ${fresh} new`} className="rounded-lg" width="w-96" trigger={() => (
      <span className="relative grid size-9 place-items-center rounded-lg text-ink-2 hover:bg-sunken"><Bell size={18} />{fresh > 0 && <span className="absolute -top-0.5 -right-0.5 grid h-4 min-w-4 place-items-center rounded-full bg-bad px-1 text-[10px] font-bold text-white">{fresh}</span>}</span>
    )}>
      {(close) => (
        <>
          <p className="px-2 py-1 text-sm font-bold">Alerts</p>
          {!alerts.length && <p className="px-2 pb-2 text-sm text-ink-2">Nothing needs attention right now.</p>}
          {alerts.map((a) => (
            <div key={a.id} className={cx('flex items-start gap-2 rounded-lg p-2 hover:bg-sunken', a.ackedAt && 'opacity-65')}>
              <button type="button" className="min-w-0 flex-1 text-left" onClick={() => { if (a.kind === 'stock_expired' || a.kind === 'face_low') goInside(a.siteId, 'control'); else if (a.entity.type === 'site') openSite(a.entity.id); else select({ type: a.entity.type as SelectionType, id: a.entity.id }); close(); }}>
                <span className="flex items-center gap-2"><Badge tone={severityTone[a.severity]}>{sites.length > 1 ? a.siteId : { info: 'Note', warning: 'Warning', critical: 'Urgent' }[a.severity]}</Badge><span className="truncate text-sm font-semibold">{a.title}</span></span>
                <span className="mt-0.5 block text-xs text-ink-2">{time(a.openedAt)} · {a.detail}</span>
              </button>
              {operator && !a.ackedAt && <Button small onClick={() => ack.mutate(a.id)}>Seen</Button>}
            </div>
          ))}
        </>
      )}
    </Popover>
  );
}

export function TopBar({ onSignOut, onAudit }: { onSignOut: () => void; onAudit: () => void }) {
  const user = useStore((s) => s.user)!;
  return (
    <header className="pointer-events-auto flex h-14 items-center gap-2 bg-surface/96 px-3 shadow-panel sm:gap-3 sm:px-5">
      <h1 className="mr-2 flex items-center gap-2 text-lg font-extrabold tracking-tight lg:mr-8"><LogoMark size={26} /><span className="hidden lg:inline">Warehoused</span></h1>
      <GlobalSearch />
      <div className="ml-auto flex items-center gap-1.5 sm:gap-2.5">
        <SiteSwitcher /><LiveControl /><Alerts />
        <Popover label="Account" width="w-56" className="rounded-lg" trigger={() => <span className="flex items-center gap-2 rounded-lg text-left"><Avatar name={user.name} /><span className="hidden xl:block"><span className="block text-[13px] leading-4 font-bold">{user.name}</span><span className="text-xs text-ink-2 capitalize">{user.role}</span></span></span>}>
          {(close) => (
            <div className="grid gap-1">
              <p className="px-2 py-1 text-xs text-ink-2">{user.sites ? `Access to ${user.sites.join(', ')}` : 'Access to every site'}</p>
              {user.role === 'admin' && <Button className="justify-start" onClick={() => { onAudit(); close(); }}><History size={15} />Activity log</Button>}
              <Button className="justify-start" onClick={onSignOut}><LogOut size={15} />Sign out</Button>
            </div>
          )}
        </Popover>
      </div>
    </header>
  );
}
