import { useQuery } from '@tanstack/react-query';
import { dockHall, placeName, siteLayout, type CountDto, type PalletDto } from '@warehoused/contracts';
import { Badge, Button, ListRow, Panel, Progress, Tabs } from '@warehoused/ui';
import { countOutcome, countStatus, dockName, dockStatus, equipmentName, forkliftStatus, hallName, minutesLeft, onFoot, receiptStatus, taskText, truckStatus, withSite } from '../state/format';
import { useCan, useClock, useCommand, useTelemetry } from '../state/hooks';
import { api, post } from '../api/client';
import { useRows, useStore, type OpsTab } from '../state/store';
import type { ForkliftDto, ReceiptDto, TaskDto, TruckDto, VisitDto } from '@warehoused/contracts';

const RECEIPT_ORDER: ReceiptDto['status'][] = ['closed', 'checking', 'putaway', 'unloading', 'expected'];

function ForkliftRow({ f, task }: { f: ForkliftDto; task?: TaskDto }) {
  const live = useTelemetry(f.id), select = useStore((s) => s.select), selected = useStore((s) => s.selection?.id === f.id), b = live?.b ?? 0;
  const text = task ? (task.truckId ? `${task.truckId} · ${dockName(task.dockId)}` : taskText(task)) : f.status === 'idle' ? 'Waiting for work' : f.status === 'charging' ? 'Charging' : f.status === 'fault' ? 'Being repaired' : 'Back at the base';
  return <ListRow title={f.id} subtitle={withSite(`${equipmentName[f.kind]}, ${hallName(f.siteId, f.hall).toLowerCase()}`, f.siteId)} body={text} selected={selected} onClick={() => select({ type: 'forklift', id: f.id })} badge={<Badge tone={forkliftStatus[f.status][1]}>{forkliftStatus[f.status][0]}</Badge>}
    trailing={onFoot(f.kind) ? null : <><Progress label={`${f.id} battery`} value={b} tone={b < 20 ? 'bad' : b < 40 ? 'warn' : 'good'} className="mb-0.5" />{Math.round(b)}%</>} />;
}
function TruckRow({ t, visit }: { t: TruckDto; visit?: VisitDto }) {
  const live = useTelemetry(t.id), clock = useClock(), select = useStore((s) => s.select), selected = useStore((s) => s.selection?.id === t.id);
  const text = visit?.dockId ? withSite(dockName(visit.dockId), t.siteId) : visit ? 'Waiting for a dock' : t.siteId ? `To ${useStore.getState().sites.find((x) => x.id === t.siteId)?.name ?? t.siteId}` : '';
  return <ListRow title={t.id} subtitle={t.carrier} body={text} selected={selected} onClick={() => select({ type: 'truck', id: t.id })} badge={<Badge tone={truckStatus[t.status][1]}>{truckStatus[t.status][0]}</Badge>}
    trailing={visit?.state === 'docked' ? <><Progress label={`${t.id} pallets`} value={visit.done} max={visit.total} tone="good" className="mb-0.5" />{visit.done}/{visit.total}</> : minutesLeft(live?.eta, clock)?.replace('under a minute', '< 1 min')} />;
}

function ReceiptRow({ r }: { r: ReceiptDto }) {
  const select = useStore((s) => s.select), selected = useStore((s) => s.selection?.id === r.id), done = r.lines.filter((l) => !['expected', 'unloaded', 'checked'].includes(l.state)).length;
  return <ListRow title={r.id} subtitle={r.truckId} body={r.supplier} selected={selected} onClick={() => select({ type: 'receipt', id: r.id })}
    badge={r.openIssues ? <Badge tone="warn">{r.openIssues} to decide</Badge> : <Badge tone={receiptStatus[r.status][1]}>{receiptStatus[r.status][0]}</Badge>}
    trailing={<><Progress label={`${r.id} pallets finished`} value={done} max={r.lines.length} tone="good" className="mb-0.5" />{done}/{r.lines.length}</>} />;
}
function TaskRow({ t }: { t: TaskDto }) {
  const operator = useCan('operator'), select = useStore((s) => s.select);
  const first = useCommand(() => post(`tasks/${t.id}/expedite`, { expectedVersion: t.version }), () => 'This task is done next');
  return (
    <li className="flex items-center gap-2 rounded-lg px-2 py-1 hover:bg-sunken">
      <button type="button" onClick={() => select({ type: 'pallet', id: t.palletId })} className="min-w-0 flex-1 rounded text-left outline-none focus-visible:ring-2 focus-visible:ring-brand"><span className="block truncate text-xs font-bold">{taskText(t)}</span><span className="block truncate text-[11px] text-ink-2">{t.palletId} · {t.forkliftId ?? 'waiting for equipment'}</span></button>
      {t.priority > 0 && <Badge tone="info">Next</Badge>}
      {operator && t.status === 'pending' && t.priority === 0 && <Button small disabled={first.isPending} aria-label={`Do first: ${taskText(t)}`} onClick={() => first.mutate(undefined)}>Do first</Button>}
    </li>
  );
}

function CountRow({ c }: { c: CountDto }) {
  const select = useStore((s) => s.select), selected = useStore((s) => s.selection?.id === c.id), look = c.outcome ? countOutcome[c.outcome] : countStatus[c.status];
  return <ListRow title={c.id} subtitle={placeName(c.placeId)} body={c.sku} selected={selected} onClick={() => select({ type: 'count', id: c.id })} badge={<Badge tone={look[1]}>{look[0]}</Badge>}
    trailing={c.counted !== null && c.expected !== null ? `${c.counted}/${c.expected}` : null} />;
}
/** Decisions first, then what is being counted, then the latest results. */
function StockControl({ counts, held }: { counts: CountDto[]; held: PalletDto[] }) {
  const { siteId, select, selection } = useStore();
  const { data = [] } = useQuery({ queryKey: ['counts', siteId], queryFn: () => api<CountDto[]>(`counts?siteId=${siteId}`), enabled: !!siteId, refetchInterval: 5000 });
  const recent = data.filter((c) => c.status === 'done').slice(0, 15), heading = 'px-2 pt-1.5 text-[11px] font-semibold text-ink-2';
  return (
    <>
      {counts.filter((c) => c.status === 'review').map((c) => <CountRow key={c.id} c={c} />)}
      {held.map((p) => <ListRow key={p.id} title={p.id} subtitle={p.hold?.reason === 'expired' ? 'Expired' : 'Damaged'} body={p.sku} selected={selection?.id === p.id} onClick={() => select({ type: 'pallet', id: p.id })}
        badge={p.status === 'quarantine' ? <Badge tone="bad">To decide</Badge> : <Badge tone="warn">Being removed</Badge>} trailing={null} />)}
      {counts.filter((c) => c.status !== 'review').map((c) => <CountRow key={c.id} c={c} />)}
      {recent.length > 0 && <h3 className={heading}>Latest results</h3>}
      {recent.map((c) => <CountRow key={c.id} c={c} />)}
      {!counts.length && !held.length && !recent.length && <p className="p-3 text-sm text-ink-2">No counts yet, and nothing in quarantine.</p>}
    </>
  );
}

export function Ops() {
  const { siteId, tab, select, selection, inside, hall } = useStore();
  const here = <T extends { siteId: string | null }>(rows: Record<string, T>) => Object.values(rows).filter((r) => r.siteId && (!siteId || r.siteId === siteId));
  const docks = here(useRows('dock')).sort((a, b) => a.siteId.localeCompare(b.siteId) || a.index - b.index), all = here(useRows('forklift')).sort((a, b) => a.id.localeCompare(b.id)), crew = all.filter((f) => f.kind === 'dock');
  const receipts = here(useRows('receipt')).sort((a, b) => RECEIPT_ORDER.indexOf(a.status) - RECEIPT_ORDER.indexOf(b.status) || a.id.localeCompare(b.id));
  const counts = here(useRows('count')).sort((a, b) => a.openedAt.localeCompare(b.openedAt)), held = here(useRows('pallet')).filter((p) => p.status === 'blocked' || p.status === 'quarantine').sort((a, b) => b.status.localeCompare(a.status) || a.id.localeCompare(b.id));
  const decisions = counts.filter((c) => c.status === 'review').length + held.filter((p) => p.status === 'quarantine').length;
  const visits = Object.values(useRows('visit')), tasks = useRows('task'), work = here(tasks).filter((t) => t.status === 'pending' || t.status === 'assigned').sort((a, b) => b.priority - a.priority || Number(b.status === 'assigned') - Number(a.status === 'assigned')), order = ['loading', 'unloading', 'docking', 'queued', 'departing', 'en_route', 'in_transit', 'off_site'];
  const trucks = here(useRows('truck')).filter((t) => t.status !== 'off_site').sort((a, b) => order.indexOf(a.status) - order.indexOf(b.status) || a.id.localeCompare(b.id));
  return (
    <Panel aria-label="Operations" className="pointer-events-auto flex max-h-60 w-full flex-col p-2.5">
      <Tabs label="Operations" value={tab} onChange={(t) => useStore.setState({ tab: t })} tabs={(inside ? [
        { id: 'receiving', label: 'Receiving', count: String(receipts.length) },
        { id: 'tasks', label: 'Tasks', count: String(work.length) },
        { id: 'control', label: 'Stock control', count: String(decisions) },
        { id: 'equipment', label: 'Staff', count: String(all.filter((f) => f.status === 'working').length) },
      ] : [
        { id: 'docks', label: 'Docks', count: `${docks.filter((d) => d.status === 'occupied').length}/${docks.length}` },
        { id: 'crew', label: 'Dock workers', count: `${crew.filter((f) => f.status === 'working').length}/${crew.length}` },
        { id: 'trucks', label: 'Trucks', count: String(trucks.length) },
      ]) as { id: OpsTab; label: string; count: string }[]} />
      <div role="tabpanel" aria-label={tab} className="-mx-1 mt-1.5 min-h-0 flex-1 overflow-y-auto px-1">
        {tab === 'docks' && docks.map((d) => {
          const v = visits.find((x) => x.dockId === d.id && x.state !== 'departed' && x.truckId === d.truckId);
          return <ListRow key={d.id} title={d.name} subtitle={withSite(hallName(d.siteId, dockHall(siteLayout(d.siteId), d.index).hall.code), d.siteId)} selected={selection?.id === d.id} body={d.truckId ?? (d.status === 'blocked' ? 'Closed for now' : 'No truck assigned')} badge={<Badge tone={dockStatus[d.status][1]}>{dockStatus[d.status][0]}</Badge>}
            trailing={v && v.state === 'docked' ? <><Progress label={`${d.name} pallets`} value={v.done} max={v.total} tone="good" className="mb-0.5" />{v.done}/{v.total}</> : null} onClick={() => select({ type: 'dock', id: d.id })} />;
        })}
        {tab === 'crew' && crew.map((f) => <ForkliftRow key={f.id} f={f} task={f.taskId ? tasks[f.taskId] : undefined} />)}
        {tab === 'equipment' && [...all].sort((a, b) => Number(b.hall === hall) - Number(a.hall === hall)).map((f) => <ForkliftRow key={f.id} f={f} task={f.taskId ? tasks[f.taskId] : undefined} />)}
        {tab === 'receiving' && receipts.map((r) => <ReceiptRow key={r.id} r={r} />)}
        {tab === 'receiving' && !receipts.length && <p className="p-3 text-sm text-ink-2">No deliveries are expected right now.</p>}
        {tab === 'control' && <StockControl counts={counts} held={held} />}
        {tab === 'tasks' && <ul>{work.map((t) => <TaskRow key={t.id} t={t} />)}</ul>}
        {tab === 'tasks' && !work.length && <p className="p-3 text-sm text-ink-2">All work is done.</p>}
        {tab === 'trucks' && trucks.map((t) => <TruckRow key={t.id} t={t} visit={visits.find((v) => v.truckId === t.id)} />)}
        {tab === 'trucks' && !trucks.length && <p className="p-3 text-sm text-ink-2">No trucks here or on their way.</p>}
      </div>
    </Panel>
  );
}
