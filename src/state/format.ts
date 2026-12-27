import type { AlertDto, DockDto, ForkliftDto, PalletDto, ShipmentDto, TruckDto } from '@warehoused/contracts';
import type { Tone } from '@warehoused/ui';

export const time = (iso: string | number | null | undefined) => (iso ? new Date(iso).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' }) : '');
export const dateTime = (iso: string | null) => (iso ? new Date(iso).toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) : 'Not yet');
export const number = (n: number) => n.toLocaleString('en-GB');
export const signed = (n: number, unit = '') => `${n < 0 ? '-' : '+'}${number(Math.abs(n))}${unit}`;
export function minutesLeft(eta: string | undefined | null, clock: number) {
  if (!eta) return null;
  const m = Math.ceil((Date.parse(eta) - clock) / 60000);
  return m < 1 ? 'under a minute' : `${m} min`;
}

type Look = [label: string, tone: Tone];
export const truckStatus: Record<TruckDto['status'], Look> = {
  off_site: ['Off site', 'neutral'], en_route: ['On its way', 'info'], queued: ['Waiting', 'warn'], docking: ['Docking', 'info'],
  loading: ['Loading', 'good'], unloading: ['Unloading', 'good'], departing: ['Leaving', 'neutral'], in_transit: ['In transit', 'info'],
};
export const dockStatus: Record<DockDto['status'], Look> = { available: ['Free', 'neutral'], reserved: ['Reserved', 'info'], occupied: ['In use', 'good'], blocked: ['Blocked', 'bad'] };
export const forkliftStatus: Record<ForkliftDto['status'], Look> = { idle: ['Free', 'neutral'], working: ['Working', 'good'], charging: ['Charging', 'warn'], recalled: ['Recalled', 'neutral'], fault: ['Broken down', 'bad'] };
export const palletStatus: Record<PalletDto['status'], Look> = { stored: ['Stored', 'neutral'], staged: ['In the yard', 'info'], reserved: ['Reserved', 'warn'], moving: ['Moving', 'info'], in_transit: ['On a truck', 'info'], shipped: ['Shipped', 'neutral'] };
export const shipmentStatus: Record<ShipmentDto['status'], Look> = { confirmed: ['Confirmed', 'neutral'], picked: ['Picked', 'info'], loaded: ['Loaded', 'info'], in_transit: ['In transit', 'info'], delivered: ['Delivered', 'good'] };
export const severityTone: Record<AlertDto['severity'], Tone> = { info: 'info', warning: 'warn', critical: 'bad' };
