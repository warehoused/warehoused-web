import { Boxes, Clock, DoorOpen, Home, Minus, Plus, RotateCcw, RotateCw, Truck } from 'lucide-react';
import { siteIds } from '@warehoused/contracts';
import { IconButton, Panel, StatCard } from '@warehoused/ui';
import { moveCamera } from '../scene/Camera';
import { number, signed } from '../state/format';
import { useRows, useStore } from '../state/store';

export function Kpis() {
  const siteId = useStore((s) => s.siteId), all = Object.values(useRows('kpi')), rows = siteId ? all.filter((k) => k.siteId === siteId) : all;
  if (!rows.length) return null;
  const sum = (f: (k: (typeof rows)[number]) => number) => rows.reduce((n, k) => n + f(k), 0);
  const pct = sum((k) => k.onTimePct) / rows.length, delta = Math.round((sum((k) => k.onTimeDelta) / rows.length) * 10) / 10, where = siteIds().length === 1 ? 'in the building' : siteId ?? 'all sites', change = sum((k) => k.stockDelta);
  return (
    <div className="pointer-events-auto grid grid-cols-3 gap-2 sm:gap-2.5 max-sm:[&_section>span]:hidden">
      <StatCard icon={Boxes} label="Stock on hand" value={number(sum((k) => k.stockOnHand))} delta={signed(change)} note={`pallets ${siteIds().length === 1 ? '' : '· '}${where}`} />
      <StatCard icon={Truck} label="Trucks on site" value={String(sum((k) => k.trucksOnSite))} note={`${sum((k) => k.trucksInbound)} on the way`} />
      <StatCard icon={Clock} label="On-time delivery" value={`${pct.toFixed(1)}%`} delta={signed(delta, '%')} good={delta >= 0} note="last 30 days" />
    </div>
  );
}
export function CameraTools() {
  const { siteId, inside, setInside } = useStore();
  return (
    <Panel aria-label="Camera" className="pointer-events-auto flex flex-col p-1">
      <IconButton icon={Plus} label="Zoom in" onClick={() => moveCamera('in')} /><IconButton icon={Minus} label="Zoom out" onClick={() => moveCamera('out')} />
      <span className="mx-1.5 my-1 h-px bg-line" />
      <IconButton icon={RotateCcw} label="Rotate left" onClick={() => moveCamera('left')} /><IconButton icon={RotateCw} label="Rotate right" onClick={() => moveCamera('right')} />
      <span className="mx-1.5 my-1 h-px bg-line" />
      <IconButton icon={Home} label={inside ? 'Whole building (H)' : 'Whole site (H)'} onClick={() => moveCamera('home')} />
      {siteId && <IconButton icon={DoorOpen} label={inside ? 'Back to the yard (I)' : 'Look inside (I)'} active={inside} onClick={() => setInside(!inside)} />}
    </Panel>
  );
}
