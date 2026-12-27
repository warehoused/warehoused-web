import { describe, expect, it } from 'vitest';
import type { AlertDto, TaskDto, VisitDto } from '@warehoused/contracts';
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
