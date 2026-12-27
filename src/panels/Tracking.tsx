import { ChevronRight, ClipboardCheck, PackageCheck, PackageOpen, Truck, Warehouse } from 'lucide-react';
import type { ShipmentDto, VisitDto } from '@warehoused/contracts';
import { Badge, Panel, Stepper, type Step } from '@warehoused/ui';
import { Thumb } from '../scene/Thumbs';
import { minutesLeft, time, truckStatus } from '../state/format';
import { useClock, useTelemetry } from '../state/hooks';
import { useRows, useStore } from '../state/store';

export function trackingSteps(s: ShipmentDto, visit: VisitDto | undefined, eta: string | undefined): Step[] {
  const order = ['confirmed', 'picked', 'loaded', 'in_transit', 'delivered'] as const, at = order.indexOf(s.status);
  const loading = visit?.purpose === 'load' && visit.state === 'docked', unloading = visit?.purpose === 'unload' && visit.state === 'docked';
  // While a truck is being handled, that step is the current one even though it is not finished.
  const current = s.status === 'delivered' ? 5 : loading ? 2 : unloading ? 4 : at;
  const stamps = [s.confirmedAt, s.pickedAt, s.loadedAt, s.departedAt, s.deliveredAt];
  const labels = ['Confirmed', 'Picked', loading ? `Loading ${visit.done}/${visit.total}` : 'Loaded', 'In transit', unloading ? `Unloading ${visit.done}/${visit.total}` : 'Delivered'];
  const icons = [ClipboardCheck, PackageOpen, Warehouse, Truck, PackageCheck];
  return labels.map((label, i) => ({
    label, icon: icons[i]!, state: i < current ? 'done' : i === current ? 'current' : 'todo',
    note: stamps[i] ? time(stamps[i]) : i === current && eta ? `ETA ${time(eta)}` : i === 4 ? `Due ${time(s.dueAt)}` : '',
  }));
}

export function Tracking() {
  const shipments = useRows('shipment'), trucks = useRows('truck'), visits = useRows('visit');
  const { selection, siteId, select } = useStore();
  const visitOf = (truckId: string) => Object.values(visits).find((v) => v.truckId === truckId);
  let shipment: ShipmentDto | undefined;
  if (selection?.type === 'shipment') shipment = shipments[selection.id];
  if (selection?.type === 'truck') shipment = shipments[trucks[selection.id]?.shipmentId ?? ''];
  if (!shipment && siteId && selection?.type !== 'truck') {
    // Otherwise show the shipment being worked on here, furthest along first.
    const here = Object.values(shipments).filter((s) => s.status !== 'delivered' && (s.originSiteId === siteId || s.destSiteId === siteId));
    const rank = (s: ShipmentDto) => { const v = visitOf(s.truckId); return (v?.state === 'docked' ? 100 + v.done / Math.max(1, v.total) : 0) + ['confirmed', 'picked', 'loaded', 'in_transit'].indexOf(s.status); };
    shipment = here.sort((a, b) => rank(b) - rank(a) || a.id.localeCompare(b.id))[0];
  }
  const live = useTelemetry(shipment?.truckId ?? null), clock = useClock();
  if (!shipment) return null;
  const truck = trucks[shipment.truckId], visit = visitOf(shipment.truckId), left = minutesLeft(live?.eta, clock), status = truck && truckStatus[truck.status];
  return (
    <Panel aria-label="Shipment tracking" className="pointer-events-auto hidden items-stretch gap-3 p-3 lg:flex">
      <div className="min-w-0 flex-1">
        <div className="mb-2 flex items-baseline justify-between gap-3 px-1"><h2 className="text-[15px] font-bold">Shipment tracking</h2><span className="truncate text-xs text-ink-2">{shipment.customer} · {shipment.carrier}</span></div>
        <Stepper steps={trackingSteps(shipment, visit, live?.eta)} />
      </div>
      <button type="button" onClick={() => select({ type: 'truck', id: shipment.truckId })} className="flex w-56 shrink-0 items-center gap-2 rounded-lg bg-sunken p-2 text-left outline-none hover:bg-brand-soft focus-visible:ring-2 focus-visible:ring-brand">
        <Thumb name={`truck:${shipment.carrier}`} size={56} />
        <span className="min-w-0 flex-1"><span className="block text-[13px] font-bold">{shipment.id}</span><span className="block truncate text-xs text-ink-2">To {shipment.destination}</span>
          <span className="my-1 block">{shipment.held ? <Badge tone="warn">On hold</Badge> : status && <Badge tone={status[1]}>{status[0]}</Badge>}</span>
          <span className="block truncate text-xs text-ink-2 tabular-nums">{shipment.truckId}{left && ` · ${left}`}</span></span>
        <ChevronRight size={15} className="text-ink-3" />
      </button>
    </Panel>
  );
}
