import { describe, expect, it } from 'vitest';
import { DEFAULT_LAYOUTS, type AlertDto, type ForkliftDto, type PlaceDto, type ServerMessage, type SiteDto, type SkuDto, type TaskDto, type VisitDto } from '@warehoused/contracts';
import { aisleFill, colourOf, legendOf } from './colours';
import { applyUpsert, flush, useStore } from './store';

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

describe('live changes', () => {
  it('are applied together, and the last one for a thing wins', () => {
    let drawn = 0;
    const stop = useStore.subscribe(() => { drawn++; }), { apply } = useStore.getState();
    for (const state of ['queued', 'assigned', 'docked'] as const) apply({ t: 'upsert', seq: 1, entity: 'visit', data: visit({ state }) } as ServerMessage);
    apply({ t: 'upsert', seq: 4, entity: 'place', data: { id: 'WH-01-FA0101', siteId: 'WH-01', version: 2 } } as ServerMessage);
    expect(drawn).toBe(0);
    flush();
    stop();
    expect(drawn).toBe(1);
    expect(useStore.getState().entities.visit.V!.state).toBe('docked');
    expect(useStore.getState().interior!.places['WH-01-FA0101']!.version).toBe(2);
  });
});

describe('areas of the building', () => {
  const site = { id: 'WH-01', name: 'Millbrook DC', layout: DEFAULT_LAYOUTS[0], layoutVersion: 1 } as SiteDto;
  const open = () => useStore.setState({ sites: [site], siteId: 'WH-01', inside: false, hall: null, selection: null, entities: { ...useStore.getState().entities, forklift: { 'RT-04': { id: 'RT-04', siteId: 'WH-01', hall: 'C', kind: 'reach' } as ForkliftDto } } });
  it('open on the first one, and follow what is selected', () => {
    open();
    const s = useStore.getState();
    s.setInside(true);
    expect(useStore.getState()).toMatchObject({ inside: true, hall: 'D' });
    s.select({ type: 'place', id: 'WH-01-FL0106' });
    expect(useStore.getState().hall).toBe('F');
    s.select({ type: 'forklift', id: 'RT-04' });
    expect(useStore.getState().hall).toBe('C');
    s.select({ type: 'site', id: 'WH-01' });
    expect(useStore.getState().hall).toBe('C');
  });
  it('are opened from the yard by selecting something inside them', () => {
    open();
    useStore.getState().select({ type: 'place', id: 'WH-01-CA0102' });
    expect(useStore.getState()).toMatchObject({ inside: true, hall: 'C' });
    useStore.getState().select({ type: 'dock', id: 'WH-01-D9' });
    expect(useStore.getState()).toMatchObject({ inside: false, hall: 'F' });
  });
  it('name their aisles with two letters', () => {
    const place = (id: string, status: string) => ({ id, kind: 'rack', status }) as PlaceDto, fill = aisleFill([place('WH-01-FA0101', 'occupied'), place('WH-01-FA0102', 'free'), place('WH-01-FB0101', 'free')], []);
    expect([...fill]).toEqual([['FA', { used: 1, all: 2, pct: 50 }], ['FB', { used: 0, all: 1, pct: 0 }]]);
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
