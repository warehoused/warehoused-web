import { useFrame, type ThreeEvent } from '@react-three/fiber';
import { useCallback, useRef, useState, useSyncExternalStore } from 'react';
import type { Group } from 'three';
import type { EquipmentKind, ForkliftDto, TruckDto } from '@warehoused/contracts';
import { OrderPicker, PalletJack, ReachTruck, Truck, Worker } from '@warehoused/ui/models';
import { equipmentName, truckStatus } from '../state/format';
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
/** Size of the brackets around each kind, where their middle is, and how high its name stands. */
const FRAME: Record<EquipmentKind, [size: [number, number, number], offset: number, label: number]> = {
  reach: [[2.4, 4.4, 4.4], 0.4, 5.6], picker: [[2.4, 4.4, 4.4], 0.4, 5.6], triple: [[2.1, 2.5, 7.4], 2.35, 4.4], jack: [[2, 2.5, 3.4], 0.4, 4.4], dock: [[2, 2.5, 3.4], 0.4, 4.4],
  checker: [[1.4, 2.7, 1.4], 0, 4], packer: [[1.4, 2.7, 1.4], 0, 4], supervisor: [[1.4, 2.7, 1.4], 0, 4],
};
function LiveForklift({ forklift: { id, kind, status } }: { forklift: ForkliftDto }) {
  const ref = usePose(id), { hover, handlers } = usePick('forklift', id);
  const selected = useStore((s) => s.selection?.type === 'forklift' && s.selection.id === id);
  const carrying = useSyncExternalStore(motion.subscribe, () => motion.latest(id)?.c ?? null), count = useSyncExternalStore(motion.subscribe, () => motion.latest(id)?.n ?? 1);
  const read = useCallback(() => motion.sample(id), [id]), speed = useCallback(() => motion.latest(id)?.v ?? 0, [id]), [size, offset, label] = FRAME[kind];
  return (
    <group ref={ref} {...handlers}>
      {kind === 'reach' ? <ReachTruck carrying={carrying} read={read} /> : kind === 'picker' ? <OrderPicker carrying={carrying} read={read} />
        : kind === 'triple' ? <PalletJack forks={3} carrying={carrying} count={count} /> : kind === 'jack' || kind === 'dock' ? <PalletJack crew={kind === 'dock' ? 'dock' : 'selector'} carrying={carrying} /> : <Worker role={kind} read={speed} />}
      {(selected || hover) && <Brackets size={size} offsetZ={offset} color={selected ? '#1d5bee' : '#7fa3f7'} />}
      {(selected || hover) && <Label y={label}>{id} · {equipmentName[kind]}</Label>}
      {status === 'fault' && <mesh position={[0, 4, 0]}><octahedronGeometry args={[0.55]} /><meshBasicMaterial color="#e0404d" /></mesh>}
    </group>
  );
}
export function Vehicles() {
  const trucks = useRows('truck'), forklifts = useRows('forklift'), open = useStore((s) => (s.inside ? s.siteId : null));
  // People and equipment never leave the building, so they are only drawn while its roof is off. Dock workers can be seen through the doors.
  return <>{Object.values(trucks).map((t) => <LiveTruck key={t.id} truck={t} />)}{Object.values(forklifts).filter((f) => f.kind === 'dock' || f.siteId === open).map((f) => <LiveForklift key={f.id} forklift={f} />)}</>;
}
