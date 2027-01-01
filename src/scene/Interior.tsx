import { Html } from '@react-three/drei';
import type { ThreeEvent } from '@react-three/fiber';
import { memo, useLayoutEffect, useMemo, useRef } from 'react';
import { BoxGeometry, Color, InstancedMesh, Matrix4, MeshBasicMaterial } from 'three';
import { AREA_INFO, aisleX, dockX, firstDock, homePose, INSIDE, parsePlace, placeHall, placeName, placePoint, RACK, siteLayout, toWorld, YARD, type AisleDto, type Area, type Hall, type PlaceDto, type SiteLayout } from '@warehoused/contracts';
import { cached, farColour, farPalletGeometry, farRackGeometry, FastDoor, packingStation, paint, rackPalletGeometry, rackRunGeometry, type PalletLook } from '@warehoused/ui/models';
import { aisleFill, AREA_COLOUR, colourOf } from '../state/colours';
import { motion } from '../state/motion';
import { useRows, useStore } from '../state/store';
import { useMoves } from './moves';
import { Brackets, Label } from './Marker';

const LOOKS: (PalletLook | 'plain')[] = ['carton', 'blue', 'white', 'crate', 'drum', 'plain'];
/** Floors are a pale tone of each area's colour, so that goods and people stand out. */
const AREA_FLOOR: Record<Area, string> = { dry: '#f0dfb8', cooler: '#b9dfe3', frozen: '#bccaf4' };
const NONE: AisleDto[] = [];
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

/** Lanes, quarantine, parking and the lines on the floor of one hall. */
const markings = (s: SiteLayout, h: Hall) => cached(`inside:${s.id}:${h.code}`, (m) => {
  const line = (x1: number, z1: number, x2: number, z2: number, color: string, t = 0.12) => m.box([Math.abs(x2 - x1) + t, 0.02, Math.abs(z2 - z1) + t], [(x1 + x2) / 2, 0.235, (z1 + z2) / 2], color);
  const box = (x1: number, x2: number, z1: number, z2: number, color: string) => { line(x1, z1, x2, z1, color); line(x1, z2, x2, z2, color); line(x1, z1, x1, z2, color); line(x2, z1, x2, z2, color); };
  const west = h.x - h.width / 2 + 0.6, east = h.x + h.width / 2 - 0.6, top = INSIDE.laneRows[0]! - 1.1, low = INSIDE.laneRows[2]! + 1.1, first = firstDock(s, h);
  for (let i = 0; i < h.docks; i++) box(dockX(s, first + i) - 4.75, dockX(s, first + i) + 4.75, top, low, '#f4c65a');
  const hold = placePoint(s, { kind: 'hold', siteId: s.id, hall: h.code, slot: 0 }).x;
  box(hold - 1.1, hold + 3 * 2.3 + 1.1, top, low, '#e5484d');
  // The corridor is driven in both directions
  for (let x = west + 1; x < east - 2; x += 4) m.box([2, 0.02, 0.1], [x + 1, 0.235, INSIDE.corridorZ], '#ffffff');
  line(west, INSIDE.corridorZ - 2, east, INSIDE.corridorZ - 2, '#dfe7fb', 0.08);
  for (const [kind, n, w, d] of [['reach', 3, 1.7, 3], ['picker', 1, 1.7, 3], ['jack', 5, 1.5, 3.2], ['dock', 3, 1.25, 2.6]] as const) for (let i = 0; i < n; i++) { const q = homePose(h, kind, i); m.box([w, 0.02, d], [q.x, 0.225, q.z], '#bfe7cf'); }
  m.place(packingStation(), h.x + h.width / 2 - 12.5, 0.2, -17.3);
});

/** The dividing walls between halls, cut low so that the view stays clear, and the curtain doors in the corridor. */
function Walls({ site }: { site: SiteLayout }) {
  const xs = site.halls.slice(1).map((h) => h.x - h.width / 2), back = YARD.dockWallZ - site.building.depth, front = INSIDE.corridorZ - 2.5, staff = useRows('forklift');
  const ids = useMemo(() => Object.values(staff).filter((f) => f.siteId === site.id).map((f) => f.id), [staff, site.id]);
  const geometry = cached(`inner-walls:${site.id}:${xs.join()}`, (m) => {
    for (const x of xs) {
      m.box([0.5, 4.4, front - back], [x, 2.4, (front + back) / 2], '#f4f7fe').box([0.56, 0.3, front - back], [x, 4.5, (front + back) / 2], '#1d5bee');
      m.box([0.56, 0.5, front - back], [x, 0.45, (front + back) / 2], '#c4d2f3');
    }
    if (!xs.length) m.box([0.01, 0.01, 0.01], [0, 0, 0], '#ffffff');
  });
  return (
    <>
      <mesh geometry={geometry} material={paint} receiveShadow />
      {xs.map((x) => {
        const at = toWorld(site, { x, z: INSIDE.corridorZ });
        return <group key={x} position={[x, 0.2, INSIDE.corridorZ]} rotation-y={Math.PI / 2}><FastDoor isOpen={() => ids.some((id) => { const p = motion.latest(id); return !!p && Math.hypot(p.x - at.x, p.z - at.z) < 7; })} /></group>;
      })}
    </>
  );
}

const Structure = memo(function Structure({ site, hall, aisles, open }: { site: SiteLayout; hall: Hall; aisles: AisleDto[]; open: boolean }) {
  const length = hall.baysPerSide * RACK.bay, selected = useStore((s) => (s.selection?.type === 'aisle' ? s.selection.id : null)), { select, openHall } = useStore.getState();
  const mid = RACK.frontZ - length / 2, info = AREA_INFO[hall.area], back = YARD.dockWallZ - site.building.depth, go = (e: ThreeEvent<MouseEvent>) => clicked(e, () => openHall(hall.code));
  const rack = (open ? rackRunGeometry : farRackGeometry);
  return (
    <group {...(!open && { onClick: go })}>
      <mesh position={[hall.x, 0.21, (YARD.dockWallZ + back) / 2]} rotation-x={-Math.PI / 2} receiveShadow><planeGeometry args={[hall.width - 0.6, site.building.depth - 1.2]} /><meshStandardMaterial color={AREA_FLOOR[hall.area]} roughness={0.9} /></mesh>
      <mesh geometry={markings(site, hall)} material={paint} receiveShadow />
      <Html position={[hall.x, 0.4, back + 2]} center zIndexRange={[4, 0]} {...(open && { style: { pointerEvents: 'none' } })}>
        <button type="button" tabIndex={-1} aria-hidden={open} onClick={() => openHall(hall.code)} className="flex items-center gap-1.5 rounded-md bg-surface/95 px-2.5 py-1 text-xs font-bold whitespace-nowrap text-ink shadow-panel hover:bg-brand-soft"><span className="size-2 rounded-full" style={{ background: AREA_COLOUR[hall.area] }} />{info.name} {info.celsius} °C{!open && <span className="font-semibold text-brand">Open</span>}</button>
      </Html>
      {aisles.map((a) => {
        const x = aisleX(site, a.letter), on = selected === a.id;
        return (
          <group key={a.id} position={[x, 0, 0]}>
            {[-1, 1].map((s) => <mesh key={s} position={[(s * (RACK.aisleWidth + RACK.depth)) / 2, 0, RACK.frontZ]} geometry={rack(hall.baysPerSide, a.levels, RACK.bay, RACK.level)} material={paint} castShadow={open} receiveShadow={open} />)}
            {open && <>
              <mesh position={[0, 0.23, mid]} rotation-x={-Math.PI / 2} onClick={(e) => clicked(e, () => select({ type: 'aisle', id: a.id }))}>
                <planeGeometry args={[RACK.aisleWidth, length]} /><meshBasicMaterial color={a.status === 'closed' ? '#e0404d' : on ? '#1d5bee' : '#ffffff'} transparent opacity={on || a.status === 'closed' ? 0.6 : 0.35} depthWrite={false} />
              </mesh>
              <Html position={[0, 0.4, RACK.frontZ + 1]} center zIndexRange={[4, 0]}>
                <button type="button" tabIndex={-1} aria-label={`Aisle ${a.letter}`} onClick={() => select({ type: 'aisle', id: a.id })} className={`grid h-6 w-7 place-items-center rounded-md text-[11px] font-bold shadow-panel ${on ? 'bg-brand text-white' : 'bg-ink text-white hover:bg-brand'}`}>{a.letter}</button>
              </Html>
            </>}
          </group>
        );
      })}
    </group>
  );
});

const codeOf = new Map<string, string>();
/** Hall of a place. Places never move, so each is looked up once. */
const hallCode = (placeId: string) => { let c = codeOf.get(placeId); if (!c) { c = placeHall(parsePlace(placeId)).code; codeOf.set(placeId, c); } return c; };
type Moves = ReturnType<typeof useMoves>;
/** The places of one hall. The same list comes back while nothing in that hall changes. */
function usePlacesOf(site: SiteLayout, hall: Hall) {
  const places = useStore((s) => (s.interior?.siteId === site.id ? s.interior.places : null)), last = useRef<PlaceDto[]>([]);
  return useMemo(() => {
    const next = places ? Object.values(places).filter((p) => p.kind !== 'yard' && hallCode(p.id) === hall.code) : [], old = last.current;
    if (next.length === old.length && next.every((p, i) => p === old[i])) return old;
    return (last.current = next);
  }, [places, hall.code]);
}

function Stock({ site, hall, aisles, moves: { taken, dropped } }: { site: SiteLayout; hall: Hall; aisles: AisleDto[]; moves: Moves }) {
  const places = usePlacesOf(site, hall), skus = useStore((s) => s.interior?.skus), mode = useStore((s) => s.colour), pallets = useRows('pallet');
  // Only some colourings depend on the pallets themselves, and those change several times a second.
  const live = mode === 'status' ? pallets : null;
  const byLook = useMemo(() => {
    const out = new Map<string, Item[]>(LOOKS.map((l) => [l, []]));
    if (!skus) return out;
    const fill = aisleFill(places, aisles), aisleOf = new Map(aisles.map((a) => [a.letter, a])), clock = motion.clock(), full = new Set<string>();
    const add = (placeId: string, look: string, colour: string | null) => { const p = placePoint(site, parsePlace(placeId)); out.get(colour ? 'plain' : look)?.push({ placeId, x: p.x, y: p.y, z: p.z, colour }); };
    for (const p of places) {
      if (p.status !== 'occupied') continue;
      full.add(p.id);
      if (taken.has(p.id)) continue;
      const sku = skus[p.skuId ?? ''], letter = p.id.slice(6, 8);
      add(p.id, sku?.look ?? 'carton', colourOf(mode, p, { sku, pallet: live?.[p.palletId ?? ''], aisle: aisleOf.get(letter), fill: fill.get(letter)?.pct ?? 0, clock }));
    }
    for (const d of dropped) if (parsePlace(d.placeId).kind !== 'yard' && hallCode(d.placeId) === hall.code && !full.has(d.placeId)) add(d.placeId, d.look, null);
    return out;
  }, [places, skus, aisles, site, hall, mode, live, taken, dropped]);
  return <>{LOOKS.map((look) => <Pallets key={look} look={look} items={byLook.get(look)!} />)}</>;
}
/** The goods of an area in the background: a box each, without shadows. */
function FarStock({ site, hall }: { site: SiteLayout; hall: Hall }) {
  const places = usePlacesOf(site, hall), skus = useStore((s) => s.interior?.skus), ref = useRef<InstancedMesh>(null), room = hall.aisles * hall.baysPerSide * 2 * hall.levels + 80;
  useLayoutEffect(() => {
    const mesh = ref.current!, m = new Matrix4(), c = new Color();
    let i = 0;
    for (const p of places) {
      if (p.status !== 'occupied' || i >= room) continue;
      const at = placePoint(site, parsePlace(p.id));
      mesh.setMatrixAt(i, m.makeTranslation(at.x, at.y, at.z));
      mesh.setColorAt(i++, c.set(farColour[skus?.[p.skuId ?? '']?.look ?? 'carton']));
    }
    mesh.count = i;
    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    mesh.computeBoundingSphere();
  }, [places, skus, site, room]);
  return <instancedMesh ref={ref} args={[farPalletGeometry(), paint, room]} raycast={() => null} />;
}

const tag = new BoxGeometry(0.1, 0.3, 1.9), tagPaint = new MeshBasicMaterial({ color: '#f2790f' });
/** An orange strip in front of every position that loose cases are picked from. */
function Faces({ site, hall }: { site: SiteLayout; hall: Hall }) {
  const places = usePlacesOf(site, hall), ref = useRef<InstancedMesh>(null);
  const key = places.filter((p) => p.face).map((p) => p.id).sort().join(), ids = useMemo(() => (key ? key.split(',') : []), [key]);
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

/** What stands inside the open building: one hall in full, the others in less detail. Drawn only while its roof is off. */
export function Interior() {
  const siteId = useStore((s) => (s.inside ? s.siteId : null)), open = useStore((s) => s.hall), rows = useRows('aisle'), moves = useMoves(siteId);
  const byHall = useMemo(() => {
    const out = new Map<string, AisleDto[]>();
    for (const a of Object.values(rows).filter((x) => x.siteId === siteId).sort((x, y) => x.letter.localeCompare(y.letter))) out.set(a.letter[0]!, [...(out.get(a.letter[0]!) ?? []), a]);
    return out;
  }, [rows, siteId]);
  if (!siteId || !byHall.size) return null;
  const site = siteLayout(siteId);
  return (
    <group position={[site.center.x, 0, site.center.z]} rotation-y={site.flipped ? Math.PI : 0} key={siteId}>
      <Walls site={site} />
      {site.halls.map((h) => {
        const on = h.code === open, aisles = byHall.get(h.code) ?? NONE;
        return <group key={h.code}><Structure site={site} hall={h} aisles={aisles} open={on} />{on ? <><Stock site={site} hall={h} aisles={aisles} moves={moves} /><Faces site={site} hall={h} /></> : <FarStock site={site} hall={h} />}</group>;
      })}
      <Counts site={site} /><Selected site={site} />
    </group>
  );
}
