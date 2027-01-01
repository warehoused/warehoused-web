import { create } from 'zustand';
import { dockHall, entityKey, parseDockId, parsePlace, placeHall, setLayouts, siteLayout, type EntityMap, type EntityType, type InteriorDto, type PlaceDto, type ServerMessage, type SkuDto, type SiteDto, type Snapshot, type UserDto } from '@warehoused/contracts';
import { motion } from './motion';

export type SelectionType = 'site' | 'truck' | 'forklift' | 'pallet' | 'dock' | 'shipment' | 'place' | 'aisle' | 'receipt' | 'count';
export interface Selection { type: SelectionType; id: string }
export type Entities = { [K in EntityType]: Record<string, EntityMap[K]> };
export type OpsTab = 'docks' | 'crew' | 'trucks' | 'receiving' | 'tasks' | 'control' | 'equipment';
export type ColourMode = 'product' | 'area' | 'status' | 'speed' | 'age' | 'expiry' | 'counted' | 'fill';
/** Positions of the building that is open. Loaded when it is opened, then kept current by the live feed. */
export interface Interior { siteId: string; places: Record<string, PlaceDto>; skus: Record<string, SkuDto> }
export interface Toast { id: number; tone: 'good' | 'bad'; text: string }

const empty = (): Entities => ({ dock: {}, visit: {}, truck: {}, forklift: {}, task: {}, shipment: {}, pallet: {}, stock: {}, alert: {}, kpi: {}, receipt: {}, aisle: {}, count: {}, place: {} });

/** Finished things leave the live picture; their history stays in the API. */
export function isGone(entity: EntityType, data: EntityMap[EntityType]): boolean {
  if (entity === 'visit') return (data as EntityMap['visit']).state === 'departed';
  if (entity === 'task') return ['done', 'cancelled'].includes((data as EntityMap['task']).status);
  if (entity === 'count') return (data as EntityMap['count']).status === 'done';
  if (entity === 'alert') return (data as EntityMap['alert']).resolvedAt !== null;
  if (entity === 'receipt') return (data as EntityMap['receipt']).status === 'closed' && (data as EntityMap['receipt']).openIssues === 0;
  return false;
}
export function applyUpsert(entities: Entities, entity: EntityType, data: EntityMap[EntityType]): Entities {
  const key = entityKey(entity, data);
  const rows: Record<string, unknown> = { ...entities[entity] };
  if (isGone(entity, data)) delete rows[key]; else rows[key] = data;
  return { ...entities, [entity]: rows };
}
export function fromSnapshot(s: Snapshot): Entities {
  const out = empty();
  for (const type of Object.keys(out) as EntityType[]) {
    const rows: Record<string, unknown> = {};
    if (type === 'place') continue;
    for (const row of s.entities[type]) rows[entityKey(type, row)] = row;
    Object.assign(out, { [type]: rows });
  }
  return out;
}

interface State {
  user: UserDto | null; demo: boolean;
  link: 'connecting' | 'live' | 'lost'; ready: boolean;
  speed: number; paused: boolean; simulatorOnline: boolean;
  sites: SiteDto[]; entities: Entities;
  /** null shows the whole network. */
  siteId: string | null; selection: Selection | null; follow: boolean; tab: OpsTab; toasts: Toast[];
  /** Whether the open site is shown without its roof. */
  inside: boolean; /** Code of the hall that is shown in full while inside. */ hall: string | null; interior: Interior | null; colour: ColourMode;
  /** Raised to ask the camera to move, even if the target did not change. */
  focus: number;
  apply(message: ServerMessage): void;
  openSite(id: string | null): void;
  select(selection: Selection | null, move?: boolean): void;
  /** Goes into the building of the open site, or back out to its yard. */
  setInside(inside: boolean): void;
  openHall(code: string): void;
  loadInterior(data: InteriorDto): void;
  toast(tone: Toast['tone'], text: string): void;
}
let toastId = 0;

export const useStore = create<State>((set, get) => ({
  user: null, demo: false, link: 'connecting', ready: false, speed: 1, paused: false, simulatorOnline: false,
  sites: [], entities: empty(), siteId: null, selection: null, follow: false, tab: 'docks', toasts: [], focus: 0, inside: false, hall: null, interior: null, colour: 'product',

  apply(m) {
    if (m.t === 'positions') motion.receive(m.positions, m.routes, m.clock);
    else if (m.t === 'status') set({ speed: m.speed, paused: m.paused, simulatorOnline: m.simulatorOnline });
    else if (m.t === 'upsert') {
      waiting.push(m);
      timer ??= setTimeout(flush, BATCH_MS);
    }
    else {
      const { data } = m, first = !get().ready;
      waiting.length = 0;
      setLayouts(data.sites.map((x) => x.layout));
      motion.reset(data.positions, data.routes, data.clock);
      set({ ready: true, link: 'live', speed: data.speed, paused: data.paused, simulatorOnline: data.simulatorOnline, sites: data.sites, entities: fromSnapshot(data) });
      if (first) get().openSite(data.sites[0]?.id ?? null);
    }
  },
  // Changing site from inside one building leads inside the next one.
  setInside: (inside) => set((s) => (s.siteId && s.inside !== inside ? { inside, hall: inside ? hallOfSelection(s, s.selection) ?? s.hall ?? firstHall(s.siteId) : s.hall, selection: { type: 'site', id: s.siteId }, follow: false, tab: inside ? 'receiving' : 'docks', focus: s.focus + 1 } : {})),
  openHall: (code) => set((s) => (s.siteId ? { hall: code, inside: true, selection: { type: 'site', id: s.siteId }, follow: false, tab: s.inside ? s.tab : 'receiving', focus: s.focus + 1 } : {})),
  loadInterior: (d) => { flush(); set((s) => {
    // Updates can overtake the answer, so the newer of the two wins.
    const early = s.interior?.siteId === d.siteId ? s.interior.places : {};
    const places = Object.fromEntries(d.places.map((p) => [p.id, (early[p.id]?.version ?? -1) > p.version ? early[p.id]! : p]));
    return { interior: { siteId: d.siteId, places, skus: Object.fromEntries(d.skus.map((k) => [k.id, k])) } };
  }); },
  // A network of one is that site.
  openSite: (to) => set((s) => { const id = to ?? (s.sites.length === 1 ? s.sites[0]!.id : null); return { siteId: id, hall: id && id !== s.siteId ? firstHall(id) : s.hall, inside: s.inside && id !== null, tab: s.inside && id === null ? 'docks' : s.tab, selection: id ? { type: 'site', id } : null, follow: false, focus: s.focus + 1 }; }),
  select: (selection, move = true) => set((s) => {
    const siteId = selection ? siteOf(s.entities, selection) ?? s.siteId : s.siteId;
    const indoors = selection ? isIndoors(s, selection) : null, inside = indoors ?? s.inside;
    return { selection, follow: false, siteId, inside, hall: (selection && hallOfSelection(s, selection)) ?? s.hall ?? (siteId ? firstHall(siteId) : null), ...(inside !== s.inside && { tab: inside ? 'receiving' as const : 'docks' as const }), focus: move && selection ? s.focus + 1 : s.focus };
  }),
  toast(tone, text) {
    const id = ++toastId;
    set((s) => ({ toasts: [...s.toasts.slice(-2), { id, tone, text }] }));
    setTimeout(() => set((s) => ({ toasts: s.toasts.filter((t) => t.id !== id) })), tone === 'bad' ? 7000 : 4000);
  },
}));

type Upsert = Extract<ServerMessage, { t: 'upsert' }>;
/** At ten times the speed there are dozens of changes a second, and each one would draw the panels again. */
const BATCH_MS = 200;
const waiting: Upsert[] = [];
let timer: ReturnType<typeof setTimeout> | undefined;
/** Applies every change that has come in, as one. */
export function flush() {
  clearTimeout(timer);
  timer = undefined;
  const batch = waiting.splice(0), places = batch.flatMap((m) => (m.entity === 'place' ? [m.data as PlaceDto] : [])), rest = batch.filter((m) => m.entity !== 'place');
  if (batch.length) useStore.setState((s) => ({ ...(rest.length && { entities: rest.reduce((e, m) => applyUpsert(e, m.entity, m.data), s.entities) }), ...(places.length && { interior: withPlaces(s.interior, places) }) }));
}
const withPlaces = (interior: Interior | null, places: PlaceDto[]): Interior => {
  const siteId = places.at(-1)!.siteId, base = interior?.siteId === siteId ? interior : { siteId, places: {}, skus: {} };
  return { ...base, places: { ...base.places, ...Object.fromEntries(places.filter((p) => p.siteId === siteId).map((p) => [p.id, p])) } };
};
const YARD_SIDE = ['truck', 'dock', 'shipment'];
/** Whether something can only be seen inside (true), only outside (false) or from both. */
function isIndoors(s: State, { type, id }: Selection): boolean | null {
  if (YARD_SIDE.includes(type)) return false;
  if (type === 'aisle' || type === 'receipt' || type === 'count') return true;
  if (type === 'place') return parsePlace(id).kind !== 'yard';
  if (type === 'forklift') return true;
  return null;
}
const firstHall = (siteId: string) => siteLayout(siteId).halls[0]?.code ?? null;
/** The part of the building a selected thing is in. */
export function hallOfSelection(s: Pick<State, 'entities' | 'interior'>, sel: Selection | null): string | null {
  if (!sel) return null;
  const e = s.entities, at = (placeId: string | null | undefined) => (placeId ? placeHall(parsePlace(placeId)).code : null), dock = (id: string) => { const { siteId, index } = parseDockId(id); return dockHall(siteLayout(siteId), index).hall.code; };
  switch (sel.type) {
    case 'aisle': return e.aisle[sel.id]?.letter[0] ?? null;
    case 'place': return at(sel.id);
    case 'count': return at(e.count[sel.id]?.placeId);
    case 'pallet': return at(e.pallet[sel.id]?.placeId ?? Object.values(s.interior?.places ?? {}).find((p) => p.palletId === sel.id)?.id);
    case 'forklift': return e.forklift[sel.id]?.hall ?? null;
    case 'dock': return dock(sel.id);
    case 'receipt': { const r = e.receipt[sel.id]; return r ? e.shipment[r.shipmentId]?.hall ?? null : null; }
    default: return null;
  }
}
export function siteOf(e: Entities, s: Selection): string | null {
  if (s.type === 'site') return s.id;
  if (s.type === 'shipment') { const x = e.shipment[s.id]; return x ? (x.status === 'in_transit' ? x.destSiteId ?? x.originSiteId : x.originSiteId ?? x.destSiteId) : null; }
  if (s.type === 'place') return parsePlace(s.id).siteId;
  return e[s.type][s.id]?.siteId ?? null;
}
export const useRows = <K extends EntityType>(type: K): Record<string, EntityMap[K]> => useStore((s) => s.entities[type]);
