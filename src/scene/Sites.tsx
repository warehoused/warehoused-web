import { Html } from '@react-three/drei';
import { useFrame, type ThreeEvent } from '@react-three/fiber';
import { useMemo, useRef, useState } from 'react';
import type { Mesh } from 'three';
import { dockId, dockX, SITE_LAYOUTS, YARD, type PalletDto, type SiteLayout } from '@warehoused/contracts';
import { paint, Pallet, pinGeometry, Warehouse } from '@warehoused/ui/models';
import { palletStatus } from '../state/format';
import { useRows, useStore } from '../state/store';
import { Brackets, Label } from './Marker';

const pick = (e: ThreeEvent<MouseEvent>, run: () => void) => { if (e.delta > 4) return; e.stopPropagation(); run(); };

function Pin() {
  const ref = useRef<Mesh>(null);
  useFrame(({ clock }) => { if (ref.current) ref.current.position.y = 4.4 + Math.sin(clock.elapsedTime * 2.2) * 0.18; });
  return <mesh ref={ref} geometry={pinGeometry()} material={paint} castShadow />;
}
function YardPallet({ pallet, slot, low }: { pallet: PalletDto; slot: number; low: boolean }) {
  const q = YARD.palletSlots[slot]!, [hover, setHover] = useState(false);
  const select = useStore((s) => s.select), selected = useStore((s) => s.selection?.type === 'pallet' && s.selection.id === pallet.id);
  return (
    <group position={[q.x, 0.1, q.z]} onClick={(e) => pick(e, () => select({ type: 'pallet', id: pallet.id }))}
      onPointerOver={(e) => { e.stopPropagation(); setHover(true); document.body.style.cursor = 'pointer'; }} onPointerOut={() => { setHover(false); document.body.style.cursor = ''; }}>
      <Pallet look={pallet.look} />
      {(low || selected) && <Pin />}
      {(selected || hover) && <Brackets size={[2.5, 2.4, 2.5]} color={selected ? '#1d5bee' : '#7fa3f7'} />}
      {(selected || hover) && <Label y={6.6}>{pallet.sku} · {palletStatus[pallet.status][0]}</Label>}
    </group>
  );
}

function Site({ layout }: { layout: SiteLayout }) {
  const { id, center, flipped, docks: count, building, kind } = layout;
  const docks = useRows('dock'), pallets = useRows('pallet'), stock = useRows('stock'), tasks = useRows('task');
  const site = useStore((s) => s.sites.find((x) => x.id === id));
  const { select, openSite } = useStore.getState();
  const overview = useStore((s) => s.siteId === null);
  const selectedDock = useStore((s) => (s.selection?.type === 'dock' ? s.selection.id : null));
  const doors = useMemo(() => Array.from({ length: count }, (_, i) => dockX(layout, i)), [layout, count]);
  const yard = useMemo(() => {
    const out: { pallet: PalletDto; slot: number }[] = Object.values(pallets).filter((p) => p.siteId === id && p.status === 'staged' && p.slot !== null).map((pallet) => ({ pallet, slot: pallet.slot! }));
    // A pallet leaving its slot stays there until a forklift comes for it.
    for (const t of Object.values(tasks)) if (t.siteId === id && t.kind === 'move' && t.from.type === 'slot' && t.status === 'pending') { const p = pallets[t.palletId]; if (p) out.push({ pallet: p, slot: t.from.slot }); }
    return out;
  }, [pallets, tasks, id]);
  return (
    <group position={[center.x, 0, center.z]} rotation-y={flipped ? Math.PI : 0}>
      <group onClick={(e) => pick(e, () => openSite(id))}>
        <Warehouse kind={kind} width={building.width} depth={building.depth} height={building.height} wallZ={YARD.dockWallZ} doors={doors} open={doors.map((_, i) => ['reserved', 'occupied'].includes(docks[dockId(id, i)]?.status ?? ''))} />
      </group>
      {doors.map((x, i) => {
        const dock = docks[dockId(id, i)];
        if (!dock) return null;
        const color = { available: '#b8c8ee', reserved: '#1d5bee', occupied: '#1fae69', blocked: '#e0404d' }[dock.status];
        return (
          <group key={dock.id} position={[x, 0, 0]} onClick={(e) => pick(e, () => select({ type: 'dock', id: dock.id }))}>
            <mesh position={[0, 0.17, 8.5]} rotation-x={-Math.PI / 2}><planeGeometry args={[4.8, 13]} /><meshBasicMaterial color={color} transparent opacity={selectedDock === dock.id ? 0.42 : dock.status === 'available' ? 0.12 : 0.24} depthWrite={false} /></mesh>
            {dock.status === 'blocked' && [-1.4, 0, 1.4].map((c) => <mesh key={c} position={[c, 0.75, 6]} castShadow><coneGeometry args={[0.42, 1.3, 14]} /><meshStandardMaterial color="#f2790f" /></mesh>)}
            {selectedDock === dock.id && <group position={[0, 0, 8.5]}><Brackets size={[5.4, 0.6, 13.4]} /><Label y={6}>{dock.name}</Label></group>}
          </group>
        );
      })}
      {yard.map(({ pallet, slot }) => <YardPallet key={pallet.id} pallet={pallet} slot={slot} low={stock[`${id}:${pallet.skuId}`]?.status === 'low'} />)}
      {overview && site && (
        <Html position={[0, building.height + 12, -24]} center zIndexRange={[5, 0]}>
          <button type="button" onClick={() => openSite(id)} className="rounded-lg bg-surface px-3 py-1.5 text-left whitespace-nowrap shadow-panel hover:bg-brand-soft"><span className="block text-sm font-bold">{site.name}</span><span className="text-xs text-ink-2">{id}</span></button>
        </Html>
      )}
    </group>
  );
}
export const Sites = () => <>{SITE_LAYOUTS.map((s) => <Site key={s.id} layout={s} />)}</>;
