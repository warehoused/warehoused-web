import { Html } from '@react-three/drei';
import { useFrame, type ThreeEvent } from '@react-three/fiber';
import { useMemo, useRef, useState } from 'react';
import type { Mesh } from 'three';
import { dockId, docksOf, dockX, parsePlace, SITE_LAYOUTS, siteLayout, YARD, yardSlot, type PalletDto, type SiteLayout } from '@warehoused/contracts';
import { paint, Pallet, pinGeometry, Warehouse } from '@warehoused/ui/models';
import { palletStatus } from '../state/format';
import { useRows, useStore } from '../state/store';
import { useMoves } from './moves';
import { Brackets, Label } from './Marker';

const pick = (e: ThreeEvent<MouseEvent>, run: () => void) => { if (e.delta > 4) return; e.stopPropagation(); run(); };

function Pin() {
  const ref = useRef<Mesh>(null);
  useFrame(({ clock }) => { if (ref.current) ref.current.position.y = 4.4 + Math.sin(clock.elapsedTime * 2.2) * 0.18; });
  return <mesh ref={ref} geometry={pinGeometry()} material={paint} castShadow />;
}
function YardPallet({ pallet, slot, low }: { pallet: PalletDto; slot: number; low: boolean }) {
  const q = yardSlot(siteLayout(pallet.siteId!), slot), [hover, setHover] = useState(false);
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
  const { id, center, flipped, building } = layout, count = docksOf(layout);
  const docks = useRows('dock'), pallets = useRows('pallet'), stock = useRows('stock'), tasks = useRows('task');
  const inside = useStore((s) => s.inside && s.siteId === id), moves = useMoves(id);
  const site = useStore((s) => s.sites.find((x) => x.id === id));
  const { select, openSite } = useStore.getState();
  const overview = useStore((s) => s.siteId === null);
  const selectedDock = useStore((s) => (s.selection?.type === 'dock' ? s.selection.id : null));
  const doors = useMemo(() => Array.from({ length: count }, (_, i) => dockX(layout, i)), [layout, count]);
  const yard = useMemo(() => {
    const out: { pallet: PalletDto; slot: number }[] = [], slotOf = (placeId: string | null) => { const p = placeId ? parsePlace(placeId) : null; return p?.kind === 'yard' ? p.slot : null; };
    for (const pallet of Object.values(pallets)) { const slot = pallet.siteId === id && !moves.taken.has(pallet.placeId ?? '') ? slotOf(pallet.placeId) : null; if (slot !== null) out.push({ pallet, slot }); }
    for (const d of moves.dropped) { const slot = slotOf(d.placeId), pallet = pallets[d.palletId]; if (slot !== null && pallet) out.push({ pallet, slot }); }
    return out;
  }, [pallets, moves, id]);
  /** Doors a forklift uses on its way between a lane and the yard. */
  const passing = new Set(Object.values(tasks).flatMap((t) => (t.siteId === id && t.kind === 'move' && t.status === 'assigned' ? [t.from, t.to] : [])).flatMap((s) => { const p = s?.type === 'place' ? parsePlace(s.placeId) : null; return p?.kind === 'lane' ? [p.dock] : []; }));
  return (
    <group position={[center.x, 0, center.z]} rotation-y={flipped ? Math.PI : 0}>
      <group onClick={(e) => { if (!inside) pick(e, () => openSite(id)); }}>
        <Warehouse kind={site?.kind ?? 'distribution'} width={building.width} depth={building.depth} height={building.height} wallZ={YARD.dockWallZ} doors={doors} inside={inside} open={doors.map((_, i) => ['reserved', 'occupied'].includes(docks[dockId(id, i)]?.status ?? '') || passing.has(i))} />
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
