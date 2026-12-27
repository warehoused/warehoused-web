import { create } from 'zustand';
import { entityKey, type EntityMap, type EntityType, type ServerMessage, type SiteDto, type Snapshot, type UserDto } from '@warehoused/contracts';
import { motion } from './motion';

export type SelectionType = 'site' | 'truck' | 'forklift' | 'pallet' | 'dock' | 'shipment';
export interface Selection { type: SelectionType; id: string }
export type Entities = { [K in EntityType]: Record<string, EntityMap[K]> };
export type OpsTab = 'docks' | 'forklifts' | 'trucks';
export interface Toast { id: number; tone: 'good' | 'bad'; text: string }

const empty = (): Entities => ({ dock: {}, visit: {}, truck: {}, forklift: {}, task: {}, shipment: {}, pallet: {}, stock: {}, alert: {}, kpi: {} });

/** Finished things leave the live picture; their history stays in the API. */
export function isGone(entity: EntityType, data: EntityMap[EntityType]): boolean {
  if (entity === 'visit') return (data as EntityMap['visit']).state === 'departed';
  if (entity === 'task') return ['done', 'cancelled'].includes((data as EntityMap['task']).status);
  if (entity === 'alert') return (data as EntityMap['alert']).resolvedAt !== null;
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
  /** Raised to ask the camera to move, even if the target did not change. */
  focus: number;
  apply(message: ServerMessage): void;
  openSite(id: string | null): void;
  select(selection: Selection | null, move?: boolean): void;
  toast(tone: Toast['tone'], text: string): void;
}
let toastId = 0;

export const useStore = create<State>((set, get) => ({
  user: null, demo: false, link: 'connecting', ready: false, speed: 1, paused: false, simulatorOnline: false,
  sites: [], entities: empty(), siteId: null, selection: null, follow: false, tab: 'docks', toasts: [], focus: 0,

  apply(m) {
    if (m.t === 'positions') motion.receive(m.positions, m.routes, m.clock);
    else if (m.t === 'status') set({ speed: m.speed, paused: m.paused, simulatorOnline: m.simulatorOnline });
    else if (m.t === 'upsert') set((s) => ({ entities: applyUpsert(s.entities, m.entity, m.data) }));
    else {
      const { data } = m, first = !get().ready;
      motion.reset(data.positions, data.routes, data.clock);
      set({ ready: true, link: 'live', speed: data.speed, paused: data.paused, simulatorOnline: data.simulatorOnline, sites: data.sites, entities: fromSnapshot(data) });
      if (first) get().openSite(data.sites[0]?.id ?? null);
    }
  },
  openSite: (id) => set((s) => ({ siteId: id, selection: id ? { type: 'site', id } : null, follow: false, focus: s.focus + 1 })),
  select: (selection, move = true) => set((s) => {
    const siteId = selection ? siteOf(s.entities, selection) ?? s.siteId : s.siteId;
    return { selection, follow: false, siteId, focus: move && selection ? s.focus + 1 : s.focus };
  }),
  toast(tone, text) {
    const id = ++toastId;
    set((s) => ({ toasts: [...s.toasts.slice(-2), { id, tone, text }] }));
    setTimeout(() => set((s) => ({ toasts: s.toasts.filter((t) => t.id !== id) })), tone === 'bad' ? 7000 : 4000);
  },
}));

export function siteOf(e: Entities, s: Selection): string | null {
  if (s.type === 'site') return s.id;
  if (s.type === 'shipment') { const x = e.shipment[s.id]; return x ? (x.status === 'in_transit' ? x.destSiteId ?? x.originSiteId : x.originSiteId ?? x.destSiteId) : null; }
  return e[s.type][s.id]?.siteId ?? null;
}
export const useRows = <K extends EntityType>(type: K): Record<string, EntityMap[K]> => useStore((s) => s.entities[type]);
