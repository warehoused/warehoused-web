import { Html } from '@react-three/drei';
import type { ThreeEvent } from '@react-three/fiber';
import { memo, useLayoutEffect, useMemo, useRef } from 'react';
import { BoxGeometry, Color, InstancedMesh, Matrix4, MeshBasicMaterial } from 'three';
import { AREA_INFO, aisleX, dockX, INSIDE, parsePlace, placeName, placePoint, RACK, rackGrid, siteLayout, type AisleDto, type SiteLayout } from '@warehoused/contracts';
import { cached, paint, rackPalletGeometry, rackRunGeometry, type PalletLook } from '@warehoused/ui/models';
import { aisleFill, AREA_COLOUR, colourOf } from '../state/colours';
import { motion } from '../state/motion';
import { useRows, useStore } from '../state/store';
import { useMoves } from './moves';
import { Brackets, Label } from './Marker';

const LOOKS: (PalletLook | 'plain')[] = ['carton', 'blue', 'white', 'crate', 'drum', 'plain'];
interface Item { placeId: string; x: number; y: number; z: number; colour: string | null }
const clicked = (e: ThreeEvent<MouseEvent>, run: () => void) => { if (e.delta > 4) return; e.stopPropagation(); run(); };

/** Everything standing still, one draw call per kind of pallet. */
function Pallets({ look, items }: { look: PalletLook | 'plain'; items: Item[] }) {
  const ref = useRef<InstancedMesh>(null), room = Math.max(64, Math.ceil(items.length / 128) * 128 + 64);
  useLayoutEffect(() => {
    const mesh = ref.current!, m = new Matrix4(), c = new Color();
    items.forEach((p, i) => { mesh.setMatrixAt(i, m.makeTranslation(p.x, p.y, p.z)); mesh.setColorAt(i, c.set(p.colour ?? '#ffffff')); });
    mesh.count = items.length;
    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    mesh.computeBoundingSphere();
  }, [items, room]);
  return (
    <instancedMesh key={room} ref={ref} args={[rackPalletGeometry(look), paint, room]} castShadow receiveShadow
      onClick={(e) => { const p = items[e.instanceId ?? -1]; if (p) clicked(e, () => useStore.getState().select({ type: 'place', id: p.placeId }, false)); }}
      onPointerOver={(e) => { e.stopPropagation(); document.body.style.cursor = 'pointer'; }} onPointerOut={() => { document.body.style.cursor = ''; }} />
  );
}

/** Lanes, quarantine and the lines on the floor. */
const markings = (s: SiteLayout) => cached(`inside:${s.id}`, (m) => {
  const line = (x1: number, z1: number, x2: number, z2: number, color: string, t = 0.12) => m.box([Math.abs(x2 - x1) + t, 0.02, Math.abs(z2 - z1) + t], [(x1 + x2) / 2, 0.215, (z1 + z2) / 2], color);
  const box = (x1: number, x2: number, color: string) => { const [z1, z2] = [-17.4, -10.6]; line(x1, z1, x2, z1, color); line(x1, z2, x2, z2, color); line(x1, z1, x1, z2, color); line(x2, z1, x2, z2, color); };
  for (let i = 0; i < s.docks; i++) box(dockX(s, i) - 4.9, dockX(s, i) + 4.9, '#f4c65a');
  const hold = dockX(s, s.docks - 1) + 6.7;
  box(hold - 1.4, hold + 3 * 2.3 + 1.4, '#e5484d');
  line(-s.building.width / 2 + 1, INSIDE.crossZ - 1.5, s.building.width / 2 - 1, INSIDE.crossZ - 1.5, '#dfe7fb');
});

const Structure = memo(function Structure({ site, aisles }: { site: SiteLayout; aisles: AisleDto[] }) {
  const grid = rackGrid(site), length = grid.baysPerSide * RACK.bay, selected = useStore((s) => (s.selection?.type === 'aisle' ? s.selection.id : null)), select = useStore((s) => s.select);
  const areas = aisles.reduce<{ area: AisleDto['area']; from: number; to: number }[]>((out, a) => {
    const x = aisleX(site, a.letter), last = out.at(-1);
    if (last?.area === a.area) last.to = x + RACK.pitch / 2; else out.push({ area: a.area, from: x - RACK.pitch / 2, to: x + RACK.pitch / 2 });
    return out;
  }, []);
  const mid = RACK.frontZ - length / 2;
  return (
    <>
      <mesh geometry={markings(site)} material={paint} receiveShadow />
      {areas.map((a, i) => (
        <group key={a.from}>
          <mesh position={[(a.from + a.to) / 2, 0.21, mid]} rotation-x={-Math.PI / 2} receiveShadow><planeGeometry args={[a.to - a.from - 0.1, length + 1.6]} /><meshStandardMaterial color={AREA_COLOUR[a.area]} roughness={0.9} /></mesh>
          {i > 0 && <mesh position={[a.from, 1.9, mid]} castShadow><boxGeometry args={[0.16, 3.4, length + 1.6]} /><meshStandardMaterial color="#eef3ff" transparent opacity={0.75} /></mesh>}
          <Html position={[(a.from + a.to) / 2, 0.4, INSIDE.crossZ + 0.7]} center zIndexRange={[4, 0]} style={{ pointerEvents: 'none' }}>
            <div className="flex items-center gap-1.5 rounded-md bg-surface/95 px-2 py-0.5 text-xs font-bold whitespace-nowrap text-ink shadow-panel"><span className="size-2 rounded-full" style={{ background: AREA_COLOUR[a.area] }} />{AREA_INFO[a.area].name} {AREA_INFO[a.area].celsius} °C</div>
          </Html>
        </group>
      ))}
      {aisles.map((a) => {
        const x = aisleX(site, a.letter), on = selected === a.id;
        return (
          <group key={a.id} position={[x, 0, 0]}>
            {[-1, 1].map((s) => <mesh key={s} position={[(s * (RACK.aisleWidth + RACK.depth)) / 2, 0, RACK.frontZ]} geometry={rackRunGeometry(grid.baysPerSide, a.levels, RACK.bay, RACK.level)} material={paint} castShadow receiveShadow />)}
            <mesh position={[0, 0.23, mid]} rotation-x={-Math.PI / 2} onClick={(e) => clicked(e, () => select({ type: 'aisle', id: a.id }))}>
              <planeGeometry args={[RACK.aisleWidth, length]} /><meshBasicMaterial color={a.status === 'closed' ? '#e0404d' : on ? '#1d5bee' : '#e8eefc'} transparent opacity={on || a.status === 'closed' ? 0.6 : 0.4} depthWrite={false} />
            </mesh>
            <Html position={[0, 0.4, RACK.frontZ + 0.6]} center zIndexRange={[4, 0]}>
              <button type="button" tabIndex={-1} aria-label={`Aisle ${a.letter}`} onClick={() => select({ type: 'aisle', id: a.id })} className={`grid size-6 place-items-center rounded-full text-xs font-bold shadow-panel ${on ? 'bg-brand text-white' : 'bg-ink text-white hover:bg-brand'}`}>{a.letter}</button>
            </Html>
          </group>
        );
      })}
    </>
  );
});

function Stock({ site, aisles }: { site: SiteLayout; aisles: AisleDto[] }) {
  const interior = useStore((s) => (s.interior?.siteId === site.id ? s.interior : null)), mode = useStore((s) => s.colour), pallets = useRows('pallet');
  const { taken, dropped } = useMoves(site.id);
  const byLook = useMemo(() => {
    const out = new Map<string, Item[]>(LOOKS.map((l) => [l, []]));
    if (!interior) return out;
    const all = Object.values(interior.places), fill = aisleFill(all, aisles), aisleOf = new Map(aisles.map((a) => [a.letter, a])), clock = motion.clock();
    const add = (placeId: string, look: string, colour: string | null) => { const p = placePoint(site, parsePlace(placeId)); out.get(colour ? 'plain' : look)?.push({ placeId, x: p.x, y: p.y, z: p.z, colour }); };
    for (const p of all) {
      if (p.kind === 'yard' || p.status !== 'occupied' || taken.has(p.id)) continue;
      const sku = interior.skus[p.skuId ?? ''], letter = p.id[6]!;
      add(p.id, sku?.look ?? 'carton', colourOf(mode, p, { sku, pallet: pallets[p.palletId ?? ''], aisle: aisleOf.get(letter), fill: fill.get(letter)?.pct ?? 0, clock }));
    }
    for (const d of dropped) if (parsePlace(d.placeId).kind !== 'yard' && interior.places[d.placeId]?.status !== 'occupied') add(d.placeId, d.look, null);
    return out;
  }, [interior, aisles, site, mode, pallets, taken, dropped]);
  return <>{LOOKS.map((look) => <Pallets key={look} look={look} items={byLook.get(look)!} />)}</>;
}

const tag = new BoxGeometry(0.1, 0.3, 1.9), tagPaint = new MeshBasicMaterial({ color: '#f2790f' });
/** An orange strip in front of every position that loose cases are picked from. */
function Faces({ site }: { site: SiteLayout }) {
  const places = useStore((s) => (s.interior?.siteId === site.id ? s.interior.places : null)), ref = useRef<InstancedMesh>(null);
  const key = places ? Object.values(places).filter((p) => p.face).map((p) => p.id).sort().join() : '', ids = useMemo(() => (key ? key.split(',') : []), [key]);
  useLayoutEffect(() => {
    const mesh = ref.current, m = new Matrix4();
    if (!mesh) return;
    ids.forEach((id, i) => { const at = parsePlace(id), p = placePoint(site, at), x = at.kind === 'rack' ? aisleX(site, at.aisle) : p.x; mesh.setMatrixAt(i, m.makeTranslation(p.x + Math.sign(x - p.x) * 1.12, p.y + 0.12, p.z)); });
    mesh.count = ids.length;
    mesh.instanceMatrix.needsUpdate = true;
    mesh.computeBoundingSphere();
  }, [ids, site]);
  return ids.length ? <instancedMesh key={ids.length} ref={ref} args={[tag, tagPaint, ids.length]} /> : null;
}
/** Positions being counted, and those whose count needs a decision. */
function Counts({ site }: { site: SiteLayout }) {
  const counts = useRows('count');
  return <>{Object.values(counts).filter((c) => c.siteId === site.id).map((c) => {
    const p = placePoint(site, parsePlace(c.placeId));
    return <group key={c.id} position={[p.x, p.y, p.z]}><Brackets size={[2.05, 2, 2.05]} color={c.status === 'review' ? '#e0404d' : '#f2790f'} /></group>;
  })}</>;
}

function Selected({ site }: { site: SiteLayout }) {
  const id = useStore((s) => {
    if (s.selection?.type === 'place') return s.selection.id;
    if (s.selection?.type === 'count') return s.entities.count[s.selection.id]?.placeId ?? null;
    if (s.selection?.type !== 'pallet') return null;
    const palletId = s.selection.id;
    return s.entities.pallet[palletId]?.placeId ?? Object.values(s.interior?.places ?? {}).find((p) => p.palletId === palletId && p.status === 'occupied')?.id ?? null;
  });
  const place = id ? parsePlace(id) : null;
  if (!id || !place || place.siteId !== site.id || place.kind === 'yard') return null;
  const p = placePoint(site, place);
  return <group position={[p.x, p.y, p.z]}><Brackets size={[2.05, 2, 2.05]} /><Label y={3.1}>{placeName(id)}</Label></group>;
}

/** What stands inside the open building. Drawn only while its roof is off. */
export function Interior() {
  const siteId = useStore((s) => (s.inside ? s.siteId : null)), rows = useRows('aisle');
  const aisles = useMemo(() => Object.values(rows).filter((a) => a.siteId === siteId).sort((a, b) => a.letter.localeCompare(b.letter)), [rows, siteId]);
  if (!siteId || !aisles.length) return null;
  const site = siteLayout(siteId);
  return (
    <group position={[site.center.x, 0, site.center.z]} rotation-y={site.flipped ? Math.PI : 0} key={siteId}>
      <Structure site={site} aisles={aisles} /><Stock site={site} aisles={aisles} /><Faces site={site} /><Counts site={site} /><Selected site={site} />
    </group>
  );
}
