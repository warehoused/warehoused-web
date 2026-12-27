import { describe, expect, it } from 'vitest';
import type { Position } from '@warehoused/contracts';
import { motion } from './motion';

const at = '2026-01-01T00:00:00.000Z';
const p = (x: number, over: Partial<Position> = {}): Position => ({ id: 'T', kind: 'truck', x, z: 0, h: 0, v: 10, ...over });

describe('motion', () => {
  it('glides between reports and never overshoots', () => {
    motion.reset([p(0)], [], at);
    const t = performance.now() + 200;
    motion.receive([p(10)], [], at, t);
    const xs = [0, 50, 100, 150, 5000].map((d) => motion.sample('T', t + d)!.x);
    expect(xs[0]).toBeCloseTo(0);
    expect([...xs].sort((a, b) => a - b)).toEqual(xs);
    expect(xs.at(-1)).toBe(10);
  });
  it('turns the short way round', () => {
    motion.reset([p(0, { h: 3.1 })], [], at);
    const t = performance.now() + 200;
    motion.receive([p(0, { h: -3.1 })], [], at, t);
    expect(Math.abs(motion.sample('T', t + 100)!.h)).toBeGreaterThan(3.09);
  });
  it('jumps instead of sliding across the map when a truck reappears', () => {
    motion.reset([p(0, { hidden: true })], [], at);
    const t = performance.now() + 200;
    motion.receive([p(300)], [], at, t);
    expect(motion.sample('T', t)!.x).toBe(300);
  });
});
