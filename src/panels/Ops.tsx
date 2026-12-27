import { Badge, ListRow, Panel, Progress, Tabs } from '@warehoused/ui';
import { dockStatus, forkliftStatus, minutesLeft, truckStatus } from '../state/format';
import { useClock, useTelemetry } from '../state/hooks';
import { useRows, useStore } from '../state/store';
import type { ForkliftDto, TaskDto, TruckDto, VisitDto } from '@warehoused/contracts';

const bay = (dockId: string | null) => (dockId ? `Bay ${dockId.split('-D')[1]}` : '');
export const taskText = (t: TaskDto) => (t.kind === 'move' ? 'Moving a pallet' : `${t.kind === 'load' ? 'Loading' : 'Unloading'} ${t.truckId} at ${bay(t.dockId)}`);

function ForkliftRow({ f, task }: { f: ForkliftDto; task?: TaskDto }) {
  const live = useTelemetry(f.id), select = useStore((s) => s.select), selected = useStore((s) => s.selection?.id === f.id), b = live?.b ?? 0;
  const text = task ? (task.truckId ? `${task.truckId} · ${bay(task.dockId)}` : 'Moving a pallet') : f.status === 'idle' ? 'Waiting for work' : f.status === 'charging' ? 'At its charger' : f.status === 'fault' ? 'Being repaired' : 'Back at the park';
  return <ListRow title={f.id} subtitle={f.siteId} body={text} selected={selected} onClick={() => select({ type: 'forklift', id: f.id })} badge={<Badge tone={forkliftStatus[f.status][1]}>{forkliftStatus[f.status][0]}</Badge>}
    trailing={<><Progress label={`${f.id} battery`} value={b} tone={b < 20 ? 'bad' : b < 40 ? 'warn' : 'good'} className="mb-0.5" />{Math.round(b)}%</>} />;
}
function TruckRow({ t, visit }: { t: TruckDto; visit?: VisitDto }) {
  const live = useTelemetry(t.id), clock = useClock(), select = useStore((s) => s.select), selected = useStore((s) => s.selection?.id === t.id);
  const text = visit?.dockId ? `${t.siteId} · ${bay(visit.dockId)}` : visit ? 'Waiting for a bay' : `To ${t.siteId}`;
  return <ListRow title={t.id} subtitle={t.carrier} body={text} selected={selected} onClick={() => select({ type: 'truck', id: t.id })} badge={<Badge tone={truckStatus[t.status][1]}>{truckStatus[t.status][0]}</Badge>}
    trailing={visit?.state === 'docked' ? <><Progress label={`${t.id} pallets`} value={visit.done} max={visit.total} tone="good" className="mb-0.5" />{visit.done}/{visit.total}</> : minutesLeft(live?.eta, clock)?.replace('under a minute', '< 1 min')} />;
}

export function Ops() {
  const { siteId, tab, select, selection } = useStore();
  const here = <T extends { siteId: string | null }>(rows: Record<string, T>) => Object.values(rows).filter((r) => r.siteId && (!siteId || r.siteId === siteId));
  const docks = here(useRows('dock')).sort((a, b) => a.id.localeCompare(b.id)), forklifts = here(useRows('forklift')).sort((a, b) => a.id.localeCompare(b.id));
  const visits = Object.values(useRows('visit')), tasks = useRows('task'), order = ['loading', 'unloading', 'docking', 'queued', 'departing', 'en_route', 'in_transit', 'off_site'];
  const trucks = here(useRows('truck')).filter((t) => t.status !== 'off_site').sort((a, b) => order.indexOf(a.status) - order.indexOf(b.status) || a.id.localeCompare(b.id));
  return (
    <Panel aria-label="Operations" className="pointer-events-auto flex max-h-60 w-full flex-col p-2.5">
      <Tabs label="Operations" value={tab} onChange={(t) => useStore.setState({ tab: t })} tabs={[
        { id: 'docks', label: 'Docks', count: `${docks.filter((d) => d.status === 'occupied').length}/${docks.length}` },
        { id: 'forklifts', label: 'Forklifts', count: `${forklifts.filter((f) => f.status === 'working').length}/${forklifts.length}` },
        { id: 'trucks', label: 'Trucks', count: String(trucks.length) },
      ]} />
      <div role="tabpanel" aria-label={tab} className="-mx-1 mt-1.5 min-h-0 flex-1 overflow-y-auto px-1">
        {tab === 'docks' && docks.map((d) => {
          const v = visits.find((x) => x.dockId === d.id && x.state !== 'departed' && x.truckId === d.truckId);
          return <ListRow key={d.id} title={d.name} subtitle={d.siteId} selected={selection?.id === d.id} body={d.truckId ?? (d.status === 'blocked' ? 'Closed for now' : 'No truck assigned')} badge={<Badge tone={dockStatus[d.status][1]}>{dockStatus[d.status][0]}</Badge>}
            trailing={v && v.state === 'docked' ? <><Progress label={`${d.name} pallets`} value={v.done} max={v.total} tone="good" className="mb-0.5" />{v.done}/{v.total}</> : null} onClick={() => select({ type: 'dock', id: d.id })} />;
        })}
        {tab === 'forklifts' && forklifts.map((f) => <ForkliftRow key={f.id} f={f} task={f.taskId ? tasks[f.taskId] : undefined} />)}
        {tab === 'trucks' && trucks.map((t) => <TruckRow key={t.id} t={t} visit={visits.find((v) => v.truckId === t.id)} />)}
        {tab === 'trucks' && !trucks.length && <p className="p-3 text-sm text-ink-2">No trucks here or on their way.</p>}
      </div>
    </Panel>
  );
}
