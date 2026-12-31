import { describe, expect, it } from 'vitest';
import type { AlertDto, PlaceDto, SkuDto, TaskDto, VisitDto } from '@warehoused/contracts';
import { colourOf, legendOf } from './colours';
import { applyUpsert, useStore } from './store';

const visit = (over: Partial<VisitDto>) => ({ id: 'V', siteId: 'WH-01', truckId: 'T', state: 'queued', ...over }) as VisitDto;

describe('live store', () => {
  it('adds, replaces and drops finished entities without touching the rest', () => {
    const start = useStore.getState().entities;
    const added = applyUpsert(start, 'visit', visit({}));
    expect(added.visit.V!.state).toBe('queued');
    expect(added.truck).toBe(start.truck);
    expect(start.visit.V).toBeUndefined();
    expect(applyUpsert(added, 'visit', visit({ state: 'departed' })).visit.V).toBeUndefined();
    expect(applyUpsert(start, 'task', { id: 'X', status: 'done' } as TaskDto).task).toEqual({});
    expect(applyUpsert(start, 'alert', { id: 'A', resolvedAt: '2026-01-01T00:00:00Z' } as AlertDto).alert).toEqual({});
  });
  it('keys stock by site and product', () => {
    const e = applyUpsert(useStore.getState().entities, 'stock', { siteId: 'WH-01', skuId: 'S' } as never);
    expect(Object.keys(e.stock)).toEqual(['WH-01:S']);
  });
});

describe('rack colours', () => {
  const now = Date.parse('2027-01-01T00:00:00Z'), day = 864e5;
  const colour = (mode: 'expiry' | 'counted', place: Partial<PlaceDto>) => legendOf(mode).find(([, c]) => c === colourOf(mode, { kind: 'rack', expiresAt: null, countedAt: null, ...place } as PlaceDto, { sku: { shelfDays: 100 } as SkuDto, fill: 0, clock: now }))?.[0];
  const inDays = (n: number) => new Date(now + n * day).toISOString();
  it('show how close goods are to their date', () => {
    expect([60, 20, 5, -1].map((d) => colour('expiry', { expiresAt: inDays(d) }))).toEqual(['Plenty of time', 'Sell soon', 'Too short to ship', 'Expired']);
    expect(colour('expiry', {})).toBe('Does not expire');
  });
  it('show when a position was last counted', () => {
    expect([-1, -7, -30].map((d) => colour('counted', { countedAt: inDays(d) }))).toEqual(['Within 5 days', '5 to 10 days ago', 'Longer ago']);
    expect(colour('counted', {})).toBe('Not counted yet');
  });
});
