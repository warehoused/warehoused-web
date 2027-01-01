import { dockX, docksOf, gateIn, gateOut, homePose, LOT, lotWidth, ROAD, SITE_LAYOUTS, YARD, YARD_SLOTS, yardSlot, type SiteLayout } from '@warehoused/contracts';
import { boothGeometry, chargerGeometry, containerGeometry, lampGeometry, Mesher, officeBlock, palette as p } from '@warehoused/ui/models';

const H = 0.02;
/** Free ground behind a building. */
const BEHIND = 7;
const backOf = (s: SiteLayout) => YARD.dockWallZ - s.building.depth - BEHIND;

function lot(m: Mesher, s: SiteLayout) {
  const w = lotWidth(s), back = backOf(s), depth = LOT.fenceZ - back, line = (x1: number, z1: number, x2: number, z2: number, color: string, t = 0.22) =>
    m.box([Math.abs(x2 - x1) + t, 0.03, Math.abs(z2 - z1) + t], [(x1 + x2) / 2, 0.13, (z1 + z2) / 2], color);
  m.box([w, 0.1, depth], [0, 0.03, back + depth / 2], p.lot);
  m.box([w - 5, 0.1, LOT.fenceZ - YARD.dockWallZ - 2], [0, 0.05, (LOT.fenceZ + YARD.dockWallZ) / 2], p.yard);
  const gates = [gateIn(s), gateOut(s)];
  for (const g of gates) m.box([9, 0.1, 13], [g.x, 0.055, LOT.fenceZ + 5], p.road);
  // Where trucks stand at the docks
  for (let i = 0; i < docksOf(s); i++) {
    const x = dockX(s, i), z1 = 2.6, z2 = 15.6;
    for (const k of [-1, 1]) line(x + k * 2.6, z1, x + k * 2.6, z2, p.bay);
    line(x - 2.6, z2, x + 2.6, z2, p.bay);
  }
  // Waiting slots
  for (const x of YARD.stageX) {
    line(x - 6.4, YARD.stageZ - 2.6, x + 6.4, YARD.stageZ - 2.6, p.bay);
    line(x - 6.4, YARD.stageZ + 2.6, x + 6.4, YARD.stageZ + 2.6, p.bay);
    line(x + 6.4, YARD.stageZ - 2.6, x + 6.4, YARD.stageZ + 2.6, p.bay);
  }
  for (let i = 0; i < YARD_SLOTS; i++) { const q = yardSlot(s, i); for (const k of [-1, 1]) { line(q.x + k * 1.08, q.z - 1.1, q.x + k * 1.08, q.z + 1.1, p.white, 0.1); line(q.x - 1.08, q.z + k * 1.1, q.x + 1.08, q.z + k * 1.1, p.white, 0.1); } }
  for (let x = -w / 2 + 20; x < w / 2 - 16; x += 8) m.box([3.4, 0.03, 0.2], [x, 0.13, YARD.laneZ + 5.4], p.white);
  // Grass behind the building
  m.box([w - 2, 0.12, BEHIND - 2], [0, 0.06, back + BEHIND / 2 - 0.5], p.grass);
  // Fence, open at both gates
  const post = (x: number, z: number) => m.box([0.12, 2.1, 0.12], [x, 1.1, z], '#8797bd');
  const rail = (x1: number, z1: number, x2: number, z2: number) => { for (const y of [0.35, 1.2, 2.05]) m.box([Math.max(0.05, Math.abs(x2 - x1)), 0.05, Math.max(0.05, Math.abs(z2 - z1))], [(x1 + x2) / 2, y, (z1 + z2) / 2], '#9fafd2'); };
  const front: [number, number][] = [[-w / 2, gates[0]!.x - 4.8], [gates[0]!.x + 4.8, gates[1]!.x - 4.8], [gates[1]!.x + 4.8, w / 2]];
  for (const [a, b] of front) { rail(a, LOT.fenceZ, b, LOT.fenceZ); for (let x = a, step = (b - a) / Math.ceil((b - a) / 5); x <= b + 0.01; x += step) post(x, LOT.fenceZ); }
  for (const x of [-w / 2, w / 2]) { rail(x, back, x, LOT.fenceZ); for (let z = back; z <= LOT.fenceZ; z += 5.2) post(x, z); }
  for (const [i, g] of gates.entries()) {
    m.place(boothGeometry(), g.x + (i ? -7 : 7), 0.1, g.z - 3.4);
    for (const k of [-1, 1]) m.box([0.5, 2.6, 0.5], [g.x + k * 4.9, 1.3, g.z], p.trim);
  }
  // Containers beside the building
  const colors = [p.teal, p.blue, '#f2f5fd', p.blueDark];
  for (const k of [-1, 1]) for (let i = 0; i < 8; i++) m.place(containerGeometry(colors[(i * 3 + (k > 0 ? 1 : 0)) % 4]!), k * (w / 2 - 6 - (i % 2) * 3.8), 0.1, YARD.dockWallZ - 14 - Math.floor(i / 2) * 10);
  for (let x = -w / 2 + 36; x < w / 2 - 20; x += 44) m.place(lampGeometry(), x, 0.1, LOT.fenceZ - 1.2, Math.PI);
  // Chargers against the wall of each hall, behind the aisle trucks
  for (const h of s.halls) for (let i = 0; i < 2; i++) { const q = homePose(h, 'reach', i); m.place(chargerGeometry(), q.x, 0.2, q.z + 2.2, Math.PI); }
}

/** Kept clear of the roads and of the ground a warehouse takes up. */
const OFFICES = [
  [-48, 40, 34, 14, 18], [46, 42, 28, 20, 18], [-46, 92, 26, 10, 20], [48, 92, 36, 16, 18],
  [-130, 46, 62, 12, 26], [-132, 92, 48, 18, 24], [128, 44, 54, 16, 24], [134, 92, 66, 11, 26],
  [-150, -186, 60, 12, 26], [-72, -188, 44, 18, 24], [6, -186, 54, 10, 24], [84, -188, 44, 14, 26], [152, -186, 56, 20, 24],
  [-150, 152, 50, 16, 26], [10, 150, 70, 12, 26], [152, 152, 46, 20, 26],
  [-290, -60, 28, 12, 60], [295, 60, 28, 14, 60], [-292, 60, 30, 18, 40], [292, -60, 28, 10, 50],
] as const;

/** Everything that never moves, merged into one mesh. */
export function buildGround() {
  const m = new Mesher(), { avenueHalfLength: L, crossX, crossHalfLength: C, width: W } = ROAD;
  m.box([1400, 0.1, 1400], [0, -0.12, 0], p.ground);
  const kerb = 3.4;
  m.box([L * 2 + 400, 0.08, W + kerb * 2], [0, -0.05, 0], p.kerb);
  for (const x of crossX) m.box([W + kerb * 2, 0.08, C * 2 + 400], [x, -0.05, 0], p.kerb);
  m.box([L * 2 + 400, 0.08, W], [0, -0.03 + H, 0], p.road);
  for (const x of crossX) m.box([W, 0.08, C * 2 + 400], [x, -0.03 + H, 0], p.road);
  const nearCross = (x: number, pad: number) => crossX.some((c) => Math.abs(c - x) < W / 2 + pad);
  for (let x = -L - 150; x < L + 150; x += 9) if (!nearCross(x, 7)) m.box([4, 0.03, 0.28], [x, 0.045, 0], p.marking);
  for (const c of crossX) {
    for (let z = -C - 150; z < C + 150; z += 9) if (Math.abs(z) > W / 2 + 7) m.box([0.28, 0.03, 4], [c, 0.045, z], p.marking);
    // Crossings on each arm
    for (const k of [-1, 1]) for (let i = -3; i <= 3; i++) {
      m.box([3, 0.03, 0.9], [c + k * (W / 2 + 3), 0.045, i * 2.3], p.marking);
      m.box([0.9, 0.03, 3], [c + i * 2.3, 0.045, k * (W / 2 + 3)], p.marking);
    }
  }
  for (const s of SITE_LAYOUTS) m.at(s.center.x, 0, s.center.z, (g) => lot(g, s), s.flipped ? Math.PI : 0);
  // A park and offices across the avenue
  m.box([150, 0.1, 96], [0, 0.02, 66], p.grass).box([150, 0.12, 5], [0, 0.03, 66], p.lot).box([5, 0.12, 96], [0, 0.03, 66], p.lot);
  m.cylinder(13, 0.16, [0, 0.03, 66], p.lot, undefined, 40).cylinder(7, 0.7, [0, 0.3, 66], p.white, undefined, 32).cylinder(6.3, 0.74, [0, 0.31, 66], '#a9c8fb', undefined, 32);
  for (const [x, z, w, h, d] of OFFICES) m.at(x, 0, z, (g) => officeBlock(g, w, h, d));
  return m.build();
}

export function treeSpots() {
  const out: { x: number; z: number; s: number }[] = [];
  let n = 7;
  const r = () => { n = (n * 16807) % 2147483647; return n / 2147483647; };
  const put = (x: number, z: number) => out.push({ x: x + (r() - 0.5) * 2, z: z + (r() - 0.5) * 2, s: 0.85 + r() * 0.7 });
  for (const s of SITE_LAYOUTS) {
    const f = s.flipped ? -1 : 1, w = lotWidth(s), gates = [gateIn(s).x, gateOut(s).x];
    for (let x = -w / 2 + 6; x < w / 2 - 4; x += 15) { put(s.center.x + f * x, s.center.z + f * (backOf(s) + 3)); if (gates.every((g) => Math.abs(g - x) > 9)) put(s.center.x + f * x, s.center.z + f * (LOT.fenceZ + 4)); }
  }
  for (let i = 0; i < 34; i++) { const a = r() * Math.PI * 2, d = 17 + r() * 22; put(Math.cos(a) * d * 1.5, 66 + Math.sin(a) * d * 0.85); }
  for (let x = -320; x <= 320; x += 20) for (const z of [-168, 124]) if (ROAD.crossX.every((c) => Math.abs(c - x) > 16)) put(x, z);
  return out;
}
