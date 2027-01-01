import { AREA_INFO, parsePlace, SITE_LAYOUTS, siteIds, siteLayout, placeName, type AlertDto, type CountDto, type DockDto, type EquipmentKind, type ForkliftDto, type MovementDto, type PalletDto, type ReceiptDto, type ReceiptLineDto, type TaskDto, type ShipmentDto, type TruckDto } from '@warehoused/contracts';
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
export const palletStatus: Record<PalletDto['status'], Look> = { received: ['Just arrived', 'info'], packing: ['Waiting to be wrapped', 'info'], ready: ['Ready to load', 'good'], quarantine: ['In quarantine', 'bad'], missing: ['Missing', 'bad'], returned: ['Returned', 'neutral'], stored: ['Stored', 'neutral'], staged: ['In the yard', 'info'], reserved: ['Reserved', 'warn'], moving: ['Moving', 'info'], in_transit: ['On a truck', 'info'], shipped: ['Shipped', 'neutral'], picking: ['Open for case picking', 'info'], blocked: ['Blocked', 'bad'], used: ['Used up', 'neutral'], written_off: ['Written off', 'neutral'] };
export const countStatus: Record<CountDto['status'], Look> = { counting: ['Being counted', 'info'], recount: ['Second count', 'warn'], review: ['Needs a decision', 'bad'], done: ['Done', 'good'] };
export const countOutcome: Record<NonNullable<CountDto['outcome']>, Look> = { match: ['Correct', 'good'], adjusted: ['Corrected', 'info'], approved: ['Approved', 'info'], rejected: ['Counted again', 'neutral'], cancelled: ['Cancelled', 'neutral'] };
export const shipmentStatus: Record<ShipmentDto['status'], Look> = { confirmed: ['Confirmed', 'neutral'], picked: ['Picked', 'info'], loaded: ['Loaded', 'info'], in_transit: ['In transit', 'info'], delivered: ['Delivered', 'good'] };
export const receiptStatus: Record<ReceiptDto['status'], Look> = { expected: ['Expected', 'neutral'], unloading: ['Unloading', 'info'], checking: ['Checking', 'info'], putaway: ['Putting away', 'info'], closed: ['Complete', 'good'] };
export const lineState: Record<ReceiptLineDto['state'], string> = { expected: 'On the truck', unloaded: 'Waiting for a check', checked: 'Checked', stored: 'Stored', quarantined: 'In quarantine', missing: 'Not on the truck', returned: 'Returned' };
export const equipmentName: Record<EquipmentKind, string> = { reach: 'Forklift', triple: 'Triple pallet jack', jack: 'Pallet jack', dock: 'Dock worker', picker: 'Counter', checker: 'Receiver', packer: 'Packer', supervisor: 'Supervisor' };
export const onFoot = (kind: EquipmentKind) => kind === 'checker' || kind === 'packer' || kind === 'supervisor';
export const movementName: Record<MovementDto['kind'], string> = { receive: 'Received', putaway: 'Put away', pick: 'Picked', ship: 'Shipped', move: 'Moved', quarantine: 'Quarantined', release: 'Released', return: 'Returned', adjust: 'Corrected', case: 'Cases picked', replenish: 'Refilled', block: 'Blocked', write_off: 'Written off', count: 'Counted' };
/** Movements name a place, a truck or a company. */
export function whereName(id: string) { try { return placeName(id); } catch { return id; } }
export const dockName = (dockId: string | null) => (dockId ? `Dock ${dockId.split('-D')[1]}` : '');
export function taskText(t: TaskDto): string {
  const from = t.from.type === 'place' ? placeName(t.from.placeId) : dockName(t.from.dockId), to = t.to?.type === 'place' ? placeName(t.to.placeId) : null;
  if (t.kind === 'load') return `Loading ${t.truckId} at ${dockName(t.dockId)}`;
  if (t.kind === 'unload') return `Unloading ${t.truckId} at ${dockName(t.dockId)}`;
  if (t.kind === 'check') return `Checking ${from}`;
  if (t.kind === 'pick') return `Picking from ${from}`;
  if (t.kind === 'putaway') return to ? `Putting away in ${to}` : `Putting away from ${from}`;
  if (t.kind === 'count') return `Counting ${from}`;
  if (t.kind === 'wrap') return `Wrapping ${from}`;
  if (t.kind === 'case') return `Picking cases for ${t.shipmentId}`;
  if (t.kind === 'replenish') return `Refilling ${to ?? 'a pick face'}`;
  if (t.kind === 'quarantine') return 'Taking to quarantine';
  return t.from.type === 'place' && parsePlace(t.from.placeId).kind === 'yard' ? 'Bringing in from the yard' : 'Taking out to the yard';
}
export const severityTone: Record<AlertDto['severity'], Tone> = { info: 'info', warning: 'warn', critical: 'bad' };
/** Names the warehouse only where there is more than one. */
export const withSite = (text: string, siteId: string | null) => (siteId && siteIds().length > 1 ? `${text} · ${siteId}` : text);
export const hallName = (siteId: string, code: string) => { const h = siteLayout(siteId).halls.find((x) => x.code === code); return h ? AREA_INFO[h.area].name : code; };
/** Shipments name a town, or one of our own buildings by its id. */
export const townOrSite = (name: string) => SITE_LAYOUTS.find((s) => s.id === name)?.name ?? name;
