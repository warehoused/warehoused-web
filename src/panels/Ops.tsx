import { Badge, Button, ListRow, Panel, Progress, Tabs } from '@warehoused/ui';
import { bay, dockStatus, equipmentName, forkliftStatus, minutesLeft, receiptStatus, taskText, truckStatus } from '../state/format';
import { useCan, useClock, useCommand, useTelemetry } from '../state/hooks';
import { post } from '../api/client';
import { useRows, useStore, type OpsTab } from '../state/store';
import type { ForkliftDto, ReceiptDto, TaskDto, TruckDto, VisitDto } from '@warehoused/contracts';

const RECEIPT_ORDER: ReceiptDto['status'][] = ['closed', 'checking', 'putaway', 'unloading', 'expected'];

function ForkliftRow({ f, task }: { f: ForkliftDto; task?: TaskDto }) {
  const live = useTelemetry(f.id), select = useStore((s) => s.select), selected = useStore((s) => s.selection?.id === f.id), b = live?.b ?? 0;
  const text = task ? (task.truckId ? `${task.truckId} · ${bay(task.dockId)}` : taskText(task)) : f.status === 'idle' ? 'Waiting for work' : f.status === 'charging' ? 'At its charger' : f.status === 'fault' ? 'Being repaired' : 'Back at the park';
  return <ListRow title={f.id} subtitle={f.kind === 'forklift' ? f.siteId : equipmentName[f.kind]} body={text} selected={selected} onClick={() => select({ type: 'forklift', id: f.id })} badge={<Badge tone={forkliftStatus[f.status][1]}>{forkliftStatus[f.status][0]}</Badge>}
    trailing={f.kind === 'checker' ? null : <><Progress label={`${f.id} battery`} value={b} tone={b < 20 ? 'bad' : b < 40 ? 'warn' : 'good'} className="mb-0.5" />{Math.round(b)}%</>} />;
}
function TruckRow({ t, visit }: { t: TruckDto; visit?: VisitDto }) {
  const live = useTelemetry(t.id), clock = useClock(), select = useStore((s) => s.select), selected = useStore((s) => s.selection?.id === t.id);
  const text = visit?.dockId ? `${t.siteId} · ${bay(visit.dockId)}` : visit ? 'Waiting for a bay' : `To ${t.siteId}`;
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

export function Ops() {
  const { siteId, tab, select, selection, inside } = useStore();
  const here = <T extends { siteId: string | null }>(rows: Record<string, T>) => Object.values(rows).filter((r) => r.siteId && (!siteId || r.siteId === siteId));
  const docks = here(useRows('dock')).sort((a, b) => a.id.localeCompare(b.id)), all = here(useRows('forklift')).sort((a, b) => a.id.localeCompare(b.id)), forklifts = all.filter((f) => f.kind === 'forklift');
  const receipts = here(useRows('receipt')).sort((a, b) => RECEIPT_ORDER.indexOf(a.status) - RECEIPT_ORDER.indexOf(b.status) || a.id.localeCompare(b.id));
  const visits = Object.values(useRows('visit')), tasks = useRows('task'), work = here(tasks).filter((t) => t.status === 'pending' || t.status === 'assigned').sort((a, b) => b.priority - a.priority || Number(b.status === 'assigned') - Number(a.status === 'assigned')), order = ['loading', 'unloading', 'docking', 'queued', 'departing', 'en_route', 'in_transit', 'off_site'];
  const trucks = here(useRows('truck')).filter((t) => t.status !== 'off_site').sort((a, b) => order.indexOf(a.status) - order.indexOf(b.status) || a.id.localeCompare(b.id));
  return (
    <Panel aria-label="Operations" className="pointer-events-auto flex max-h-60 w-full flex-col p-2.5">
      <Tabs label="Operations" value={tab} onChange={(t) => useStore.setState({ tab: t })} tabs={(inside ? [
        { id: 'receiving', label: 'Receiving', count: String(receipts.length) },
        { id: 'tasks', label: 'Tasks', count: String(work.length) },
        { id: 'equipment', label: 'Equipment', count: `${all.filter((f) => f.status === 'working').length}/${all.length}` },
      ] : [
        { id: 'docks', label: 'Docks', count: `${docks.filter((d) => d.status === 'occupied').length}/${docks.length}` },
        { id: 'forklifts', label: 'Forklifts', count: `${forklifts.filter((f) => f.status === 'working').length}/${forklifts.length}` },
        { id: 'trucks', label: 'Trucks', count: String(trucks.length) },
      ]) as { id: OpsTab; label: string; count: string }[]} />
      <div role="tabpanel" aria-label={tab} className="-mx-1 mt-1.5 min-h-0 flex-1 overflow-y-auto px-1">
        {tab === 'docks' && docks.map((d) => {
          const v = visits.find((x) => x.dockId === d.id && x.state !== 'departed' && x.truckId === d.truckId);
          return <ListRow key={d.id} title={d.name} subtitle={d.siteId} selected={selection?.id === d.id} body={d.truckId ?? (d.status === 'blocked' ? 'Closed for now' : 'No truck assigned')} badge={<Badge tone={dockStatus[d.status][1]}>{dockStatus[d.status][0]}</Badge>}
            trailing={v && v.state === 'docked' ? <><Progress label={`${d.name} pallets`} value={v.done} max={v.total} tone="good" className="mb-0.5" />{v.done}/{v.total}</> : null} onClick={() => select({ type: 'dock', id: d.id })} />;
        })}
        {tab === 'forklifts' && forklifts.map((f) => <ForkliftRow key={f.id} f={f} task={f.taskId ? tasks[f.taskId] : undefined} />)}
        {tab === 'equipment' && all.map((f) => <ForkliftRow key={f.id} f={f} task={f.taskId ? tasks[f.taskId] : undefined} />)}
        {tab === 'receiving' && receipts.map((r) => <ReceiptRow key={r.id} r={r} />)}
        {tab === 'receiving' && !receipts.length && <p className="p-3 text-sm text-ink-2">No deliveries are expected right now.</p>}
        {tab === 'tasks' && <ul>{work.map((t) => <TaskRow key={t.id} t={t} />)}</ul>}
        {tab === 'tasks' && !work.length && <p className="p-3 text-sm text-ink-2">All work is done.</p>}
        {tab === 'trucks' && trucks.map((t) => <TruckRow key={t.id} t={t} visit={visits.find((v) => v.truckId === t.id)} />)}
        {tab === 'trucks' && !trucks.length && <p className="p-3 text-sm text-ink-2">No trucks here or on their way.</p>}
      </div>
    </Panel>
  );
}
