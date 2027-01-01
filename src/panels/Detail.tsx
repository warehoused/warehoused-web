import { useQuery } from '@tanstack/react-query';
import { ArrowUpRight, Crosshair, X } from 'lucide-react';
import { useState, type ReactNode } from 'react';
import { AREA_INFO, dockHall, placeName, siteLayout, YARD_SLOTS, type DockDto, type ForkliftDto, type PalletDto, type ShipmentDto, type Suggestion, type TruckDto } from '@warehoused/contracts';
import { Badge, Button, cx, IconButton, KeyValue, LinkButton, Panel, Progress, type Tone } from '@warehoused/ui';
import { api, post } from '../api/client';
import { Thumb } from '../scene/Thumbs';
import { dateTime, dockName, dockStatus, equipmentName, forkliftStatus, hallName, minutesLeft, number, onFoot, palletStatus, shipmentStatus, taskText, time, townOrSite, truckStatus, withSite } from '../state/format';
import { useCan, useClock, useCommand, useTelemetry } from '../state/hooks';
import { useRows, useStore } from '../state/store';
import { AisleDetail, AreaList, CountDetail, History, PlaceDetail, ReceiptDetail, useRequestCount } from './Storage';

const slotName = (slot: number) => `Y-${String(slot + 1).padStart(2, '0')}`;
export const version = (n: number) => ({ expectedVersion: n });

export function Shell({ thumb, eyebrow, title, subtitle, status, children, vehicle }: { thumb: string; eyebrow: string; title: string; subtitle: string; status?: readonly [string, Tone]; children: ReactNode; vehicle?: boolean }) {
  const { siteId, openSite, selection, follow } = useStore();
  const isSite = selection?.type === 'site';
  return (
    <Panel aria-label={`${title} details`} className="pointer-events-auto flex min-h-0 flex-col p-3.5">
      <div className="flex items-start gap-2.5">
        <Thumb name={thumb} size={46} />
        <div className="min-w-0 flex-1"><p className="truncate text-[11px] font-semibold text-brand">{eyebrow}</p><h2 className="truncate text-base leading-5 font-bold">{title}</h2><p className="truncate text-xs text-ink-2">{subtitle}</p></div>
        {vehicle && <IconButton icon={ArrowUpRight} label={follow ? 'Stop following (F)' : 'Follow (F)'} active={follow} onClick={() => useStore.setState({ follow: !follow })} />}
        <IconButton icon={Crosshair} label="Show on map" onClick={() => useStore.setState((s) => ({ focus: s.focus + 1 }))} />
        {!isSite && <IconButton icon={X} label="Close (Esc)" onClick={() => useStore.getState().select(siteId ? { type: 'site', id: siteId } : null, false)} />}
      </div>
      {status && <div className="mt-2.5"><Badge tone={status[1]}>{status[0]}</Badge></div>}
      <div className="-mr-2 mt-2 min-h-0 overflow-y-auto pr-2">{children}</div>
      {!isSite && siteId === null && <Button className="mt-2" onClick={() => openSite(null)}>Back to the network</Button>}
    </Panel>
  );
}

/** Options ranked by the API, each with the reasons behind its place. */
export function Suggestions({ path, label, action, busy, onPick }: { path: string; label: (id: string) => string; action: string; busy: boolean; onPick: (id: string) => void }) {
  const { data, error, isLoading } = useQuery({ queryKey: ['suggest', path], queryFn: () => api<Suggestion[]>(path), refetchInterval: 4000 });
  if (isLoading) return <p className="py-2 text-sm text-ink-2">Ranking the options…</p>;
  if (error) return <p className="py-2 text-sm text-bad">{error.message}</p>;
  if (!data?.length) return <p className="py-2 text-sm text-ink-2">Nothing is available right now. The next free one is used automatically.</p>;
  return (
    <ul className="space-y-1.5">
      {data.slice(0, 4).map((s) => (
        <li key={s.id} className={cx('flex items-center gap-2 rounded-lg p-2', s.recommended ? 'bg-brand-soft' : 'bg-sunken')}>
          <div className="min-w-0 flex-1"><p className="text-sm font-bold">{label(s.id)}{s.recommended && <span className="ml-1.5 text-xs font-semibold text-brand-strong">Recommended</span>}</p><p className="text-xs text-ink-2">{s.reasons.join(' · ') || 'No particular advantage'}</p></div>
          <Button variant={s.recommended ? 'primary' : 'secondary'} className="h-8" disabled={busy} onClick={() => onPick(s.id)}>{action}</Button>
        </li>
      ))}
    </ul>
  );
}
export const Section = ({ title, children }: { title: string; children: ReactNode }) => <section className="mt-3"><h3 className="mb-1.5 text-[13px] font-bold">{title}</h3>{children}</section>;

function SiteDetail({ id }: { id: string }) {
  const site = useStore((s) => s.sites.find((x) => x.id === id)), select = useStore((s) => s.select), k = useRows('kpi')[id];
  const docks = Object.values(useRows('dock')).filter((d) => d.siteId === id), stock = Object.values(useRows('stock')).filter((l) => l.siteId === id).sort((a, b) => a.sku.localeCompare(b.sku));
  const { inside, setInside } = useStore(), forklifts = Object.values(useRows('forklift')).filter((f) => f.siteId === id).sort((a, b) => a.id.localeCompare(b.id)), tasks = useRows('task');
  if (!site || !k) return null;
  const used = docks.filter((d) => d.status === 'occupied').length;
  const box = (label: string, value: ReactNode, bar?: ReactNode) => <div className="rounded-lg bg-sunken p-2"><p className="text-xs text-ink-2">{label}</p><p className="text-base font-bold tabular-nums">{value}</p>{bar}</div>;
  return (
    <Shell thumb={`site:${id}`} eyebrow={withSite({ general: 'General storage', distribution: 'Distribution centre', cold: 'Cold storage', crossdock: 'Crossdock', automated: 'Automated hub' }[site.kind], id)} title={site.name} subtitle={site.address}>
      <div className="grid grid-cols-2 gap-1.5">
        {box('Pallets', <>{number(k.stockOnHand)}<span className="text-xs font-medium text-ink-2"> of {number(k.capacity)}</span></>, <Progress label="Fill level" value={k.stockOnHand} max={k.capacity} className="mt-1" />)}
        {box('Docks in use', <>{used}<span className="text-xs font-medium text-ink-2"> of {docks.length}</span></>, <Progress label="Docks in use" value={used} max={docks.length} tone="good" className="mt-1" />)}
        {box('Open shipments', k.openShipments)}{box('Delivered, 24 h', k.deliveredToday)}
      </div>
      <Button variant={inside ? 'secondary' : 'primary'} className="mt-2 w-full" onClick={() => setInside(!inside)}>{inside ? 'Back to the yard' : 'Look inside'}</Button>
      <Section title="Temperature areas"><AreaList siteId={id} /></Section>
      <Section title="Inventory">
        <ul className="divide-y divide-line">{stock.map((l) => (
          <li key={l.skuId} className="flex items-center gap-2 py-1"><Thumb name={`pallet:${l.look}`} size={26} /><span className="min-w-0 flex-1 truncate text-[13px]">{l.sku}</span><span className="text-[13px] font-semibold tabular-nums">{number(l.pallets)}</span><Badge tone={l.status === 'in_stock' ? 'good' : l.status === 'low' ? 'warn' : 'bad'} className="w-17 justify-center">{l.status === 'in_stock' ? 'In stock' : l.status === 'low' ? 'Low' : 'Out'}</Badge></li>
        ))}</ul>
      </Section>
      <Section title="Staff">
        <ul>{forklifts.map((f) => <li key={f.id}><button type="button" onClick={() => select({ type: 'forklift', id: f.id })} className="flex w-full items-center gap-2 rounded-md px-1 py-1 text-left text-[13px] hover:bg-sunken"><span className="w-11 font-bold">{f.id}</span><span className="min-w-0 flex-1 truncate text-ink-2">{f.taskId && tasks[f.taskId] ? taskText(tasks[f.taskId]!) : f.operator}</span><Badge tone={forkliftStatus[f.status][1]}>{forkliftStatus[f.status][0]}</Badge></button></li>)}</ul>
      </Section>
    </Shell>
  );
}

function HoldButton({ s }: { s: ShipmentDto }) {
  const hold = useCommand((held: boolean) => api(`shipments/${s.id}/hold`, { method: 'PATCH', body: { held, ...version(s.version) } }), (_, held) => (held ? `${s.id} is on hold` : `${s.id} was released`));
  if (!s.originSiteId || s.status === 'in_transit' || s.status === 'delivered') return null;
  return <Button variant={s.held ? 'primary' : 'danger'} className="w-full" disabled={hold.isPending} onClick={() => hold.mutate(!s.held)}>{s.held ? 'Release shipment' : 'Hold shipment'}</Button>;
}
function TruckDetail({ truck: t }: { truck: TruckDto }) {
  const live = useTelemetry(t.id), clock = useClock(), operator = useCan('operator'), select = useStore((s) => s.select);
  const visit = Object.values(useRows('visit')).find((v) => v.truckId === t.id), s = useRows('shipment')[t.shipmentId ?? ''];
  const assign = useCommand((dockId: string) => post(`trucks/${t.id}/dock`, { dockId, ...version(visit!.version) }), (_, d) => `${t.id} is going to ${dockName(d)}`);
  const left = minutesLeft(live?.eta, clock), docked = visit?.state === 'docked';
  return (
    <Shell vehicle thumb={`truck:${t.carrier}`} eyebrow={t.carrier} title={t.id} subtitle={`${t.driver} · ${t.plate}`} status={s?.held ? ['On hold', 'warn'] : truckStatus[t.status]}>
      {docked && <div className="mb-1 flex items-center gap-2"><Progress label="Pallets handled" value={visit.done} max={visit.total} tone="good" className="flex-1" /><span className="text-xs font-semibold tabular-nums">{visit.done}/{visit.total}</span></div>}
      <KeyValue rows={[
        ...(s ? [['Shipment', <LinkButton key="s" onClick={() => select({ type: 'shipment', id: s.id })}>{s.id}</LinkButton>], ['Customer', s.customer], ['Route', `${townOrSite(s.origin)} to ${townOrSite(s.destination)}`], ['Due', time(s.dueAt)]] as [string, ReactNode][] : []),
        [docked ? 'Done in' : 'Next stop in', left ?? 'Waiting'], ['Speed', `${Math.round(live?.v ?? 0)} km/h`],
        ['Dock', visit?.dockId ? <LinkButton key="d" onClick={() => select({ type: 'dock', id: visit.dockId! })}>{withSite(dockName(visit.dockId), visit.siteId)}</LinkButton> : visit ? 'None yet' : t.siteId ?? 'Off site'],
        ...(s ? [['Cargo', `${s.pallets} pallets · ${(s.weightKg / 1000).toFixed(1)} t`]] as [string, ReactNode][] : []),
      ]} />
      {operator && visit && (visit.state === 'queued' || visit.state === 'assigned') && <Section title={visit.state === 'queued' ? 'Assign a dock' : 'Change the dock'}><Suggestions path={`trucks/${t.id}/dock-suggestions`} label={dockName} action="Send" busy={assign.isPending} onPick={(id) => assign.mutate(id)} /></Section>}
      {operator && s && <div className="mt-3"><HoldButton s={s} /></div>}
    </Shell>
  );
}
function ForkliftDetail({ forklift: f }: { forklift: ForkliftDto }) {
  const live = useTelemetry(f.id), operator = useCan('operator'), select = useStore((s) => s.select), task = useRows('task')[f.taskId ?? ''], pallet = useRows('pallet')[task?.palletId ?? ''];
  const docks = Object.values(useRows('dock')).filter((d) => d.siteId === f.siteId && dockHall(siteLayout(d.siteId), d.index).hall.code === f.hall).sort((a, b) => a.index - b.index);
  const dispatch = useCommand((dockId: string) => post(`forklifts/${f.id}/dispatch`, { dockId, ...version(f.version) }), (_, d) => `${f.id} now serves ${dockName(d)}`);
  const recall = useCommand(() => post(`forklifts/${f.id}/recall`, version(f.version)), () => `${f.id} is going back to base`);
  const b = live?.b ?? 0;
  return (
    <Shell vehicle thumb={f.kind} eyebrow={withSite(`${equipmentName[f.kind]}, ${hallName(f.siteId, f.hall).toLowerCase()}`, f.siteId)} title={f.id} subtitle={onFoot(f.kind) ? f.operator : `${f.operator} · ${f.model}`} status={forkliftStatus[f.status]}>
      {!onFoot(f.kind) && <div className="mb-1 flex items-center gap-2"><Progress label="Battery" value={b} tone={b < 20 ? 'bad' : b < 40 ? 'warn' : 'good'} className="flex-1" /><span className="text-xs font-semibold tabular-nums">{Math.round(b)}% battery</span></div>}
      <KeyValue rows={[
        ['Task', task ? taskText(task) : 'None'], ['Pallet', task ? <LinkButton key="p" onClick={() => select({ type: 'pallet', id: task.palletId })}>{pallet?.sku ?? task.palletId}</LinkButton> : 'None'],
        ['Speed', `${(live?.v ?? 0).toFixed(1)} km/h`], ['Moves so far', f.movesToday], ...(f.kind === 'dock' ? [['Assigned dock', f.dockId ? dockName(f.dockId) : 'Any']] as [string, ReactNode][] : []),
      ]} />
      {operator && !onFoot(f.kind) && f.status !== 'fault' && (
        <Section title={f.kind === 'dock' ? 'Send to a dock' : 'Work'}>
          {f.kind === 'dock' && <div className="flex gap-1.5">{docks.map((d) => <Button key={d.id} className="flex-1" aria-label={`Send to ${d.name}`} variant={f.dockId === d.id ? 'primary' : 'secondary'} disabled={dispatch.isPending || f.dockId === d.id} onClick={() => dispatch.mutate(d.id)}>{d.index + 1}</Button>)}</div>}
          <Button className="mt-1.5 w-full" disabled={recall.isPending || f.status === 'recalled' || f.status === 'charging'} onClick={() => recall.mutate(undefined)}>Recall to base</Button>
        </Section>
      )}
    </Shell>
  );
}
function DockDetail({ dock: d }: { dock: DockDto }) {
  const operator = useCan('operator'), select = useStore((s) => s.select), forklifts = useRows('forklift'), visit = Object.values(useRows('visit')).find((v) => v.dockId === d.id && v.truckId === d.truckId);
  const dispatch = useCommand((id: string) => post(`forklifts/${id}/dispatch`, { dockId: d.id, ...version(forklifts[id]!.version) }), (_, id) => `${id} now serves ${d.name}`);
  const crew = Object.values(forklifts).filter((f) => f.dockId === d.id).map((f) => f.id);
  return (
    <Shell thumb={`site:${d.siteId}`} eyebrow={withSite(hallName(d.siteId, dockHall(siteLayout(d.siteId), d.index).hall.code), d.siteId)} title={d.name} subtitle="Loading dock" status={dockStatus[d.status]}>
      <KeyValue rows={[
        ['Truck', d.truckId ? <LinkButton key="t" onClick={() => select({ type: 'truck', id: d.truckId! })}>{d.truckId}</LinkButton> : 'None'],
        ['Progress', visit ? `${visit.done} of ${visit.total} pallets` : 'Nothing to handle'], ['Assigned workers', crew.join(', ') || 'Any free one'],
        ...(d.blockedUntil ? [['Opens again', time(d.blockedUntil)]] as [string, ReactNode][] : []),
      ]} />
      {operator && d.status !== 'blocked' && <Section title="Send a dock worker here"><Suggestions path={`docks/${d.id}/forklift-suggestions`} label={(x) => x} action="Send" busy={dispatch.isPending} onPick={(id) => dispatch.mutate(id)} /></Section>}
    </Shell>
  );
}
/** Rack positions the API recommends. Folded away, because most pallets are fine where they are. */
function PutawayChoice({ p }: { p: PalletDto }) {
  const [open, setOpen] = useState(p.status === 'received');
  const put = useCommand((placeId: string) => post(`pallets/${p.id}/putaway`, { placeId, ...version(p.version) }), (_, placeId) => `${p.id} goes to ${placeName(placeId)}`);
  return (
    <Section title="Rack position">
      {open ? <Suggestions path={`pallets/${p.id}/places`} label={placeName} action="Use" busy={put.isPending} onPick={(id) => put.mutate(id)} /> : <Button className="w-full" onClick={() => setOpen(true)}>Choose another position</Button>}
    </Section>
  );
}
/** Counting, damage and what to do with goods in quarantine. */
function StockActions({ p }: { p: PalletDto }) {
  const operator = useCan('operator'), manager = useCan('manager'), [note, setNote] = useState<string | null>(null), ask = useRequestCount(p.placeId ?? '');
  const damage = useCommand((text: string) => post(`pallets/${p.id}/damage`, { note: text, ...version(p.version) }), () => { setNote(null); return `${p.id} is blocked and goes to quarantine`; });
  const decide = useCommand((action: 'release' | 'return' | 'write_off') => post(`pallets/${p.id}/hold`, { action, ...version(p.version) }), (_, action) => ({ release: `${p.id} is released to stock`, return: `${p.id} goes back to the supplier`, write_off: `${p.id} was written off` })[action]);
  if (!operator) return null;
  if (p.status === 'quarantine') {
    const expired = p.hold?.reason === 'expired';
    return (
      <Section title="Decide">
        {expired && <p className="mb-2 text-[13px]">Expired goods cannot be sold or returned.{!manager && ' A manager has to write them off.'}</p>}
        <div className="flex flex-wrap gap-1.5">
          {!expired && <><Button className="flex-1" disabled={decide.isPending} onClick={() => decide.mutate('release')}>Release to stock</Button><Button className="flex-1" disabled={decide.isPending} onClick={() => decide.mutate('return')}>Return</Button></>}
          {manager && <Button variant="danger" className="flex-1" disabled={decide.isPending} onClick={() => decide.mutate('write_off')}>Write off</Button>}
        </div>
      </Section>
    );
  }
  if (p.counting || !['stored', 'picking', 'staged'].includes(p.status)) return null;
  return (
    <Section title="Stock control">
      {note === null ? <div className="flex gap-1.5">{p.status !== 'staged' && <Button className="flex-1" disabled={ask.isPending} onClick={() => ask.mutate(undefined)}>Count it</Button>}<Button className="flex-1" onClick={() => setNote('')}>Report damage</Button></div> : (
        <form onSubmit={(e) => { e.preventDefault(); damage.mutate(note.trim()); }}>
          <label className="block text-xs font-semibold text-ink-2">What is wrong with it?<input autoFocus value={note} maxLength={200} onChange={(e) => setNote(e.target.value)} placeholder="For example: wrap torn, two cases crushed" className="mt-0.5 h-8 w-full rounded-lg border border-line bg-surface px-2 text-[13px] text-ink outline-none focus-visible:ring-2 focus-visible:ring-brand" /></label>
          <div className="mt-1.5 flex gap-1.5"><Button type="submit" variant="danger" className="flex-1" disabled={damage.isPending}>Block this pallet</Button><Button type="button" onClick={() => setNote(null)}>Cancel</Button></div>
        </form>
      )}
    </Section>
  );
}
function PalletDetail({ id }: { id: string }) {
  const live = useRows('pallet')[id], pallets = useRows('pallet'), operator = useCan('operator'), [slot, setSlot] = useState<number | null>(null);
  const { data, error } = useQuery({ queryKey: ['pallet', id], queryFn: () => api<PalletDto>(`pallets/${id}`), refetchInterval: 5000 });
  const p = live && (!data || live.version >= data.version) ? live : data;
  const move = useCommand((to: number | 'storage') => post(`pallets/${id}/move`, { to, ...version(p!.version) }), (_, to) => (to === 'storage' ? 'A dock worker will take it inside' : `A dock worker will bring it to ${slotName(Number(to))}`));
  if (!p) return <Shell thumb="pallet:carton" eyebrow="Pallet" title={id} subtitle={error ? error.message : 'Loading…'}>{null}</Shell>;
  const taken = new Set(Object.values(pallets).filter((x) => x.siteId === p.siteId && x.slot !== null).map((x) => x.slot));
  return (
    <Shell thumb={`pallet:${p.look}`} eyebrow={`Pallet · ${p.category}`} title={p.sku} subtitle={`${p.id} · ${p.skuId}`} status={palletStatus[p.status]}>
      <KeyValue rows={[['Quantity', `${number(p.units)} units`], ['Gross weight', `${number(p.weightKg)} kg`], ['Site', p.siteId ?? 'None'], ['Location', p.placeId ? <LinkButton key="w" onClick={() => useStore.getState().select({ type: 'place', id: p.placeId! })}>{placeName(p.placeId)}</LinkButton> : p.location], ...(p.contents ? [['Shipment', p.lot]] : [['Area', AREA_INFO[p.area].name], ['Lot', p.lot], ['Received', dateTime(p.receivedAt)]]) as [string, ReactNode][], ...(p.expiresAt ? [['Expires', dateTime(p.expiresAt)]] as [string, ReactNode][] : []), ...(p.contents ? [] : [['Last counted', p.counting ? 'Being counted now' : dateTime(p.countedAt)]] as [string, ReactNode][])]} />
      {p.hold && <p className="mt-2 rounded-lg bg-bad-soft p-2 text-[13px] text-bad"><b>{p.hold.reason === 'expired' ? 'Expired' : 'Damaged'}</b>{p.hold.note && `: ${p.hold.note}`}</p>}
      {p.contents && <Section title="Contents"><ul className="divide-y divide-line">{p.contents.map((l) => <li key={l.skuId} className="flex justify-between gap-2 py-1 text-[13px]"><span className="min-w-0 truncate">{l.sku}</span><span className="shrink-0 text-ink-2 tabular-nums">{number(l.units)} units{l.lot && ` · ${l.lot}`}</span></li>)}</ul></Section>}
      <StockActions p={p} />
      {operator && !p.counting && (p.status === 'stored' || p.status === 'received') && <PutawayChoice p={p} />}
      {operator && !p.counting && p.area === 'dry' && (p.status === 'stored' || p.status === 'staged') && (
        <Section title="Move to a yard slot">
          <div className="grid grid-cols-9 gap-1">{Array.from({ length: YARD_SLOTS }, (_, i) => <button key={i} type="button" aria-label={`Slot ${slotName(i)}${taken.has(i) ? ', taken' : ''}`} aria-pressed={slot === i} disabled={taken.has(i)} onClick={() => setSlot(i)} className={cx('h-8 rounded-md text-xs font-bold outline-none focus-visible:ring-2 focus-visible:ring-brand disabled:cursor-not-allowed disabled:bg-line disabled:text-ink-3', slot === i ? 'bg-brand text-white' : 'bg-sunken hover:bg-brand-soft')}>{i + 1}</button>)}</div>
          <div className="mt-1.5 flex gap-1.5"><Button variant="primary" className="flex-1" disabled={slot === null || taken.has(slot) || move.isPending} onClick={() => move.mutate(slot!)}>Move</Button>{p.status === 'staged' && <Button className="flex-1" disabled={move.isPending} onClick={() => move.mutate('storage')}>Back to storage</Button>}</div>
        </Section>
      )}
      {p.siteId && <History siteId={p.siteId} filter={`palletId=${p.id}`} />}
    </Shell>
  );
}
function ShipmentDetail({ id }: { id: string }) {
  const live = useRows('shipment')[id], select = useStore((s) => s.select), operator = useCan('operator'), pallets = Object.values(useRows('pallet')).filter((p) => p.shipmentId === id);
  const { data, error } = useQuery({ queryKey: ['shipment', id], queryFn: () => api<ShipmentDto>(`shipments/${id}`), enabled: !live });
  const s = live ?? data;
  if (!s) return <Shell thumb="pallet:carton" eyebrow="Shipment" title={id} subtitle={error ? error.message : 'Loading…'}>{null}</Shell>;
  return (
    <Shell thumb={`truck:${s.carrier}`} eyebrow="Shipment" title={s.id} subtitle={s.customer} status={s.held ? ['On hold', 'warn'] : shipmentStatus[s.status]}>
      <KeyValue rows={[['From', townOrSite(s.origin)], ['To', townOrSite(s.destination)], ['Truck', s.status === 'delivered' ? s.truckId : <LinkButton key="t" onClick={() => select({ type: 'truck', id: s.truckId })}>{s.truckId}</LinkButton>], ['Cargo', `${s.pallets} pallets · ${number(Math.round(s.weightKg))} kg`], ['Due', dateTime(s.dueAt)], ['Confirmed', dateTime(s.confirmedAt)], ['Departed', dateTime(s.departedAt)], ['Delivered', dateTime(s.deliveredAt)]]} />
      {pallets.length > 0 && <Section title="Pallets"><ul className="divide-y divide-line">{pallets.map((p) => <li key={p.id} className="flex justify-between gap-2 py-1 text-[13px]"><LinkButton onClick={() => select({ type: 'pallet', id: p.id })}>{p.id}</LinkButton><span className="truncate text-ink-2">{p.sku}</span></li>)}</ul></Section>}
      {operator && <div className="mt-3"><HoldButton s={s} /></div>}
    </Shell>
  );
}

function NetworkDetail() {
  const sites = useStore((s) => s.sites), openSite = useStore((s) => s.openSite), kpi = useRows('kpi'), alerts = Object.values(useRows('alert'));
  return (
    <Panel aria-label="Sites" className="pointer-events-auto flex min-h-0 flex-col p-3.5">
      <h2 className="text-base font-bold">Sites</h2>
      <ul className="-mx-1.5 mt-1 min-h-0 overflow-y-auto">{sites.map((s) => {
        const k = kpi[s.id], open = alerts.filter((a) => a.siteId === s.id && !a.ackedAt).length;
        return (
          <li key={s.id}><button type="button" onClick={() => openSite(s.id)} className="flex w-full items-center gap-2.5 rounded-lg p-1.5 text-left outline-none hover:bg-sunken focus-visible:ring-2 focus-visible:ring-brand">
            <Thumb name={`site:${s.id}`} size={44} />
            <span className="min-w-0 flex-1"><span className="flex items-center justify-between gap-2"><span className="truncate text-[13px] font-bold">{s.name}</span>{open > 0 && <Badge tone="warn">{open} {open === 1 ? 'alert' : 'alerts'}</Badge>}</span>
              {k && <><Progress label={`${s.name} fill level`} value={k.stockOnHand} max={k.capacity} className="my-1" /><span className="block text-xs text-ink-2 tabular-nums">{number(k.stockOnHand)} pallets · {k.trucksOnSite} trucks · {k.onTimePct}% on time</span></>}</span>
          </button></li>
        );
      })}</ul>
    </Panel>
  );
}

export function Detail() {
  const { selection, entities, siteId } = useStore();
  if (!selection) return siteId ? <SiteDetail id={siteId} /> : <NetworkDetail />;
  const { type, id } = selection;
  if (type === 'site') return <SiteDetail id={id} />;
  if (type === 'place') return <PlaceDetail key={id} id={id} />;
  if (type === 'aisle') return <AisleDetail key={id} id={id} />;
  if (type === 'count') return <CountDetail key={id} id={id} />;
  if (type === 'receipt') return <ReceiptDetail key={id} id={id} />;
  if (type === 'pallet') return <PalletDetail key={id} id={id} />;
  if (type === 'shipment') return <ShipmentDetail key={id} id={id} />;
  if (type === 'truck') return entities.truck[id] ? <TruckDetail key={id} truck={entities.truck[id]} /> : null;
  if (type === 'forklift') return entities.forklift[id] ? <ForkliftDetail key={id} forklift={entities.forklift[id]} /> : null;
  return entities.dock[id] ? <DockDetail key={id} dock={entities.dock[id]} /> : null;
}
