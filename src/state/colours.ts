import { AREA_INFO, AREAS, freshness, minDaysLeft, SPEEDS, type AisleDto, type Area, type PalletDto, type PlaceDto, type SkuDto, type Speed } from '@warehoused/contracts';
import type { ColourMode } from './store';

export const AREA_COLOUR: Record<Area, string> = { dry: '#e9b44c', cooler: '#4fb3bf', frozen: '#5b7be8' };
const SPEED_COLOUR: Record<Speed, string> = { fast: '#1d5bee', medium: '#7fa3f7', slow: '#c9d6f7' };
const SPEED_NAME: Record<Speed, string> = { fast: 'Fast', medium: 'Medium', slow: 'Slow' };
const AGES: [days: number, label: string, colour: string][] = [[3, 'Under 3 days', '#bfe3d0'], [14, '3 to 14 days', '#6fc39b'], [30, '14 to 30 days', '#e0a33a'], [Infinity, 'Over 30 days', '#c8553d']];
const FILLS: [pct: number, label: string, colour: string][] = [[60, 'Under 60% full', '#bcd0fb'], [85, '60 to 85%', '#5c8af3'], [Infinity, 'Over 85%', '#1b3f9c']];
const STATES = { stored: ['Stored', '#a9b9dd'], reserved: ['Reserved for an order', '#1d5bee'], arrived: ['Just arrived', '#e0a33a'], ready: ['Ready to load', '#1fae69'], face: ['Open for case picking', '#8a63d2'], quarantine: ['Blocked or in quarantine', '#e0404d'] } as const;
const DATES = { none: ['Does not expire', '#dbe2f0'], good: ['Plenty of time', '#6fc39b'], soon: ['Sell soon', '#e0a33a'], short: ['Too short to ship', '#c8553d'], expired: ['Expired', '#8c1d28'] } as const;
const COUNTED: [days: number, label: string, colour: string][] = [[5, 'Within 5 days', '#6fc39b'], [10, '5 to 10 days ago', '#bfe3d0'], [Infinity, 'Longer ago', '#e0a33a']];
const NEVER: [string, string] = ['Not counted yet', '#a9b9dd'];

export const MODES: { id: ColourMode; label: string }[] = [
  { id: 'product', label: 'Product' }, { id: 'area', label: 'Temperature area' }, { id: 'status', label: 'Status' }, { id: 'speed', label: 'Movement speed' }, { id: 'age', label: 'Time in stock' }, { id: 'expiry', label: 'Days to expiry' }, { id: 'counted', label: 'Last counted' }, { id: 'fill', label: 'Aisle fill level' },
];
export const legendOf = (mode: ColourMode): [string, string][] => ({
  product: [], area: AREAS.map((a): [string, string] => [`${AREA_INFO[a].name} ${AREA_INFO[a].celsius} °C`, AREA_COLOUR[a]]),
  status: Object.values(STATES).map(([label, colour]): [string, string] => [label, colour]), speed: SPEEDS.map((s): [string, string] => [SPEED_NAME[s], SPEED_COLOUR[s]]),
  expiry: Object.values(DATES).map(([label, colour]): [string, string] => [label, colour]), counted: [...COUNTED.map(([, label, colour]): [string, string] => [label, colour]), NEVER],
  age: AGES.map(([, label, colour]): [string, string] => [label, colour]), fill: FILLS.map(([, label, colour]): [string, string] => [label, colour]),
}[mode]);

export interface Facts { sku?: SkuDto; pallet?: PalletDto; aisle?: AisleDto; /** Percent */ fill: number; clock: number }
/** Colour of the pallet in a place. Null keeps the look of the product. */
export function colourOf(mode: ColourMode, place: PlaceDto, f: Facts): string | null {
  if (mode === 'area') return AREA_COLOUR[f.sku?.area ?? 'dry'];
  if (mode === 'speed') return SPEED_COLOUR[f.sku?.speed ?? 'medium'];
  if (mode === 'age') { const days = place.since ? (f.clock - Date.parse(place.since)) / 864e5 : 0; return AGES.find((a) => days < a[0])![2]; }
  if (mode === 'expiry') {
    const shelf = f.sku?.shelfDays ?? null, state = freshness(place.expiresAt, shelf, f.clock);
    if (!place.expiresAt) return DATES.none[1];
    return DATES[state === 'good' && Date.parse(place.expiresAt) - f.clock < minDaysLeft(shelf) * 3 * 864e5 ? 'soon' : state][1];
  }
  if (mode === 'counted') { const at = place.countedAt; return at ? COUNTED.find((c) => (f.clock - Date.parse(at)) / 864e5 < c[0])![2] : NEVER[1]; }
  if (mode === 'fill') return place.kind === 'rack' ? FILLS.find((x) => f.fill < x[0])![2] : '#dbe2f0';
  if (mode === 'status') {
    const s = f.pallet?.status;
    if (place.kind === 'hold' || s === 'blocked') return STATES.quarantine[1];
    if (place.face) return STATES.face[1];
    return STATES[s === 'ready' ? 'ready' : s === 'received' ? 'arrived' : f.pallet?.shipmentId ? 'reserved' : 'stored'][1];
  }
  return null;
}
/** Percent of positions taken, per aisle letter. */
export function aisleFill(places: PlaceDto[], aisles: AisleDto[]) {
  const n = new Map<string, [used: number, all: number]>(), levels = new Map(aisles.map((a) => [a.letter, a.levels]));
  for (const p of places) {
    if (p.kind !== 'rack') continue;
    const letter = p.id.slice(6, 8), level = Number(p.id.slice(-2));
    if (level > (levels.get(letter) ?? 9)) continue;
    const c = n.get(letter) ?? [0, 0];
    n.set(letter, [c[0] + (p.status === 'free' ? 0 : 1), c[1] + 1]);
  }
  return new Map([...n].map(([k, [used, all]]) => [k, { used, all, pct: Math.round((used / all) * 100) }]));
}
