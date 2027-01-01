import { useFrame, type ThreeEvent } from '@react-three/fiber';
import { useCallback, useRef, useState, useSyncExternalStore } from 'react';
import type { Group } from 'three';
import type { ForkliftDto, TruckDto } from '@warehoused/contracts';
import { Checker, Forklift, OrderPicker, PalletJack, ReachTruck, Truck } from '@warehoused/ui/models';
import { forkliftStatus, truckStatus } from '../state/format';
import { motion } from '../state/motion';
import { useRows, useStore } from '../state/store';
import { Brackets, Label, RouteLine } from './Marker';

function usePose(id: string) {
  const ref = useRef<Group>(null);
  useFrame(() => {
    const g = ref.current, p = motion.sample(id);
    if (!g) return;
    g.visible = !!p && !motion.latest(id)?.hidden;
    if (p) { g.position.set(p.x, 0.1, p.z); g.rotation.y = p.h; }
  });
  return ref;
}
/** Clicking selects; a drag that ends on a vehicle does not. */
function usePick(type: 'truck' | 'forklift', id: string) {
  const [hover, setHover] = useState(false);
  const select = useStore((s) => s.select);
  return {
    hover,
    handlers: {
      onClick: (e: ThreeEvent<MouseEvent>) => { if (e.delta > 4 || motion.latest(id)?.hidden) return; e.stopPropagation(); select({ type, id }); },
      onPointerOver: (e: ThreeEvent<PointerEvent>) => { if (motion.latest(id)?.hidden) return; e.stopPropagation(); setHover(true); document.body.style.cursor = 'pointer'; },
      onPointerOut: () => { setHover(false); document.body.style.cursor = ''; },
    },
  };
}

function LiveTruck({ truck }: { truck: TruckDto }) {
  const ref = usePose(truck.id), { hover, handlers } = usePick('truck', truck.id);
  const selected = useStore((s) => s.selection?.type === 'truck' && s.selection.id === truck.id);
  return (
    <>
      <group ref={ref} {...handlers}>
        <Truck carrier={truck.carrier} open={truck.status === 'loading' || truck.status === 'unloading'} />
        {(selected || hover) && <Brackets size={[4.2, 5, 11.2]} color={selected ? '#1d5bee' : '#7fa3f7'} />}
        {(selected || hover) && <Label y={6.6}>{truck.id} · {truckStatus[truck.status][0]}</Label>}
      </group>
      {selected && <RouteLine id={truck.id} />}
    </>
  );
}
function LiveForklift({ forklift }: { forklift: ForkliftDto }) {
  const ref = usePose(forklift.id), { hover, handlers } = usePick('forklift', forklift.id);
  const selected = useStore((s) => s.selection?.type === 'forklift' && s.selection.id === forklift.id);
  const carrying = useSyncExternalStore(motion.subscribe, () => motion.latest(forklift.id)?.c ?? null);
  const read = useCallback(() => motion.sample(forklift.id), [forklift.id]);
  return (
    <group ref={ref} {...handlers}>
      {forklift.kind === 'reach' ? <ReachTruck carrying={carrying} read={read} /> : forklift.kind === 'picker' ? <OrderPicker carrying={carrying} read={read} /> : forklift.kind === 'jack' ? <PalletJack carrying={carrying} /> : forklift.kind === 'checker' ? <Checker /> : <Forklift carrying={carrying} />}
      {(selected || hover) && <Brackets size={forklift.kind === 'checker' ? [1.4, 2.7, 1.4] : forklift.kind === 'jack' ? [2, 2.5, 3.4] : [2.4, forklift.kind === 'forklift' ? 3.5 : 4.4, 4.4]} offsetZ={forklift.kind === 'checker' ? 0 : 0.4} color={selected ? '#1d5bee' : '#7fa3f7'} />}
      {(selected || hover) && <Label y={forklift.kind === 'reach' || forklift.kind === 'picker' ? 5.6 : 4.6}>{forklift.id} · {forkliftStatus[forklift.status][0]}</Label>}
      {forklift.status === 'fault' && <mesh position={[0, 4, 0]}><octahedronGeometry args={[0.55]} /><meshBasicMaterial color="#e0404d" /></mesh>}
    </group>
  );
}
export function Vehicles() {
  const trucks = useRows('truck'), forklifts = useRows('forklift'), open = useStore((s) => (s.inside ? s.siteId : null));
  // Equipment that never leaves a building is only drawn while its roof is off.
  return <>{Object.values(trucks).map((t) => <LiveTruck key={t.id} truck={t} />)}{Object.values(forklifts).filter((f) => f.kind === 'forklift' || f.siteId === open).map((f) => <LiveForklift key={f.id} forklift={f} />)}</>;
}
