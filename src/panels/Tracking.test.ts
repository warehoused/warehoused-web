import { describe, expect, it } from 'vitest';
import type { ShipmentDto, VisitDto } from '@warehoused/contracts';
import { trackingSteps } from './Tracking';

const shipment = (over: Partial<ShipmentDto>) => ({ id: 'S', status: 'picked', confirmedAt: '2026-01-01T06:00:00Z', dueAt: '2026-01-01T12:00:00Z', ...over }) as ShipmentDto;
const visit = (over: Partial<VisitDto>) => ({ state: 'docked', purpose: 'load', done: 2, total: 6, ...over }) as VisitDto;
const states = (s: ShipmentDto, v?: VisitDto) => trackingSteps(s, v, undefined).map((x) => x.state[0]).join('');

describe('tracking steps', () => {
  it('shows loading as the current step with its progress', () => {
    const steps = trackingSteps(shipment({}), visit({}), undefined);
    expect(steps[2]).toMatchObject({ label: 'Loading 2/6', state: 'current' });
  });
  it('follows a shipment to the end', () => {
    expect(states(shipment({ status: 'confirmed' }))).toBe('ctttt');
    expect(states(shipment({ status: 'in_transit' }))).toBe('dddct');
    expect(states(shipment({ status: 'in_transit' }), visit({ purpose: 'unload' }))).toBe('ddddc');
    expect(states(shipment({ status: 'delivered' }))).toBe('ddddd');
  });
});
