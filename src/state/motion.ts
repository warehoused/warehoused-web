import type { Position, Route } from '@warehoused/contracts';

interface Pose { x: number; z: number; h: number; /** Fork height and sideways reach of aisle trucks. */ y: number; r: number }
interface Track { from: Pose; to: Position; start: number; duration: number }

const tracks = new Map<string, Track>();
const routes = new Map<string, [number, number][]>();
const listeners = new Set<() => void>();
let version = 0, clock = Date.now(), clockAt = performance.now(), rate = 0, lastBatch = 0, interval = 200;

const shortest = (a: number, b: number) => Math.atan2(Math.sin(b - a), Math.cos(b - a));

/**
 * Vehicle positions live outside React. Reports arrive about five times a second;
 * each vehicle glides from where it is drawn to where it was last reported.
 */
export const motion = {
  receive(positions: Position[], next: Route[] | undefined, iso: string, now = performance.now()) {
    if (lastBatch) interval = interval * 0.85 + Math.min(600, Math.max(60, now - lastBatch)) * 0.15;
    lastBatch = now;
    const ms = Date.parse(iso);
    // Runs the displayed clock between reports at the speed the yard is running.
    rate = clockAt && now > clockAt ? Math.min(400, Math.max(0, (ms - clock) / (now - clockAt))) : 0;
    clock = ms;
    clockAt = now;
    for (const p of positions) {
      const seen = tracks.get(p.id);
      const at = { x: p.x, z: p.z, h: p.h, y: p.y ?? 0, r: p.r ?? 0 }, drawn = seen ? motion.sample(p.id, now)! : at;
      const jumped = Math.hypot(drawn.x - p.x, drawn.z - p.z) > 60 || seen?.to.hidden;
      tracks.set(p.id, { from: jumped ? at : drawn, to: p, start: now, duration: interval * 1.1 });
    }
    for (const r of next ?? []) { if (r.points.length) routes.set(r.id, r.points); else routes.delete(r.id); }
    version++;
    listeners.forEach((l) => l());
  },
  reset(positions: Position[], next: Route[], iso: string) {
    tracks.clear();
    routes.clear();
    lastBatch = 0;
    motion.receive(positions, next, iso);
    rate = 0;
  },
  sample(id: string, now = performance.now()): Pose | null {
    const t = tracks.get(id);
    if (!t) return null;
    const k = Math.min(1, (now - t.start) / t.duration);
    return { x: t.from.x + (t.to.x - t.from.x) * k, z: t.from.z + (t.to.z - t.from.z) * k, h: t.from.h + shortest(t.from.h, t.to.h) * k, y: t.from.y + ((t.to.y ?? 0) - t.from.y) * k, r: t.from.r + ((t.to.r ?? 0) - t.from.r) * k };
  },
  latest: (id: string) => tracks.get(id)?.to ?? null,
  route: (id: string) => routes.get(id) ?? null,
  clock: (now = performance.now()) => clock + rate * Math.min(now - clockAt, 1000),
  version: () => version,
  subscribe(listener: () => void) { listeners.add(listener); return () => { listeners.delete(listener); }; },
};
