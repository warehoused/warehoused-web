import { useQuery } from '@tanstack/react-query';
import { useMemo, useState, type ReactNode } from 'react';
import { AREA_INFO, AREAS, hallOf, parsePlace, placeHall, placeName, rackId, RACK, siteLayout, SPEEDS, type AisleDto, type AislePreview, type CountDto, type MovementDto, type Place, type PlaceDto, type ReceiptDto } from '@warehoused/contracts';
import { Badge, Button, cx, KeyValue, LinkButton, Progress } from '@warehoused/ui';
import { api, post } from '../api/client';
import { aisleFill, AREA_COLOUR, colourOf } from '../state/colours';
import { countOutcome, countStatus, dateTime, lineState, movementName, number, receiptStatus, signed, whereName, withSite } from '../state/format';
import { useCan, useClock, useCommand } from '../state/hooks';
import { useRows, useStore } from '../state/store';
import { Section, Shell, version } from './Detail';

const field = 'h-8 w-full rounded-lg border border-line bg-surface px-2 text-[13px] font-semibold outline-none focus-visible:ring-2 focus-visible:ring-brand';
const useAisles = (siteId: string) => Object.values(useRows('aisle')).filter((a) => a.siteId === siteId).sort((a, b) => a.letter.localeCompare(b.letter));
const usePlaces = (siteId: string) => useStore((s) => (s.interior?.siteId === siteId ? s.interior.places : null));
const Dot = ({ colour }: { colour: string }) => <span aria-hidden className="size-2.5 shrink-0 rounded-full" style={{ background: colour }} />;

/** The aisles of each temperature area, and how full they are once the building is open. */
export function AreaList({ siteId }: { siteId: string }) {
  const rows = useRows('aisle'), aisles = useAisles(siteId), places = usePlaces(siteId), select = useStore((s) => s.select);
  const fill = useMemo(() => (places ? aisleFill(Object.values(places), Object.values(rows)) : null), [places, rows]);
  return (
    <ul>{AREAS.map((area) => {
      const mine = aisles.filter((a) => a.area === area), used = mine.reduce((n, a) => n + (fill?.get(a.letter)?.used ?? 0), 0), all = mine.reduce((n, a) => n + (fill?.get(a.letter)?.all ?? 0), 0);
      if (!mine.length) return null;
      return (
        <li key={area} className="text-[13px]">
          <div className="flex items-center gap-2"><Dot colour={AREA_COLOUR[area]} /><b>{AREA_INFO[area].name}</b><span className="flex-1 text-ink-2">{AREA_INFO[area].celsius} °C</span>{all > 0 && <span className="text-xs text-ink-2 tabular-nums">{Math.round((used / all) * 100)}% full</span>}</div>
          <div className="mt-1 mb-2 flex gap-1">{mine.map((a) => <button key={a.id} type="button" aria-label={`Aisle ${a.letter}`} onClick={() => select({ type: 'aisle', id: a.id })} className={cx('h-6 min-w-0 flex-1 rounded-md text-[11px] font-bold outline-none hover:bg-brand-soft focus-visible:ring-2 focus-visible:ring-brand', a.status === 'closed' ? 'bg-bad-soft text-bad' : 'bg-sunken')}>{a.letter}</button>)}</div></li>
      );
    })}</ul>
  );
}

/** What happened to a pallet or in a place, newest first. */
export function History({ siteId, filter }: { siteId: string; filter: string }) {
  const { data, error } = useQuery({ queryKey: ['movements', siteId, filter], queryFn: () => api<MovementDto[]>(`movements?siteId=${siteId}&${filter}`), refetchInterval: 5000 });
  const byPallet = filter.startsWith('palletId');
  return (
    <Section title="Movements">
      {error && <p className="text-sm text-bad">{error.message}</p>}
      {data && !data.length && <p className="text-[13px] text-ink-2">No movements recorded yet.</p>}
      <ol className="space-y-1.5">{data?.slice(0, 12).map((m) => (
        <li key={m.id} className="text-[13px]"><div className="flex justify-between gap-2"><span className="font-semibold">{movementName[m.kind]}{m.unitDelta !== 0 && <span className="ml-1.5 font-medium text-ink-2 tabular-nums">{signed(m.unitDelta)} units</span>}</span><span className="text-xs text-ink-2 tabular-nums">{dateTime(m.at)}</span></div>
          <p className="text-xs text-ink-2">{m.from === m.to ? whereName(m.from) : `${whereName(m.from) || 'Outside'} to ${whereName(m.to) || 'outside'}`} · {byPallet ? m.reason : m.palletId} · {m.actor.split('@')[0]}</p></li>
      ))}</ol>
    </Section>
  );
}

export function useRequestCount(placeId: string) {
  const select = useStore((s) => s.select);
  return useCommand(() => post<CountDto>('counts', { placeId }), (c) => { select({ type: 'count', id: c.id }, false); return `${c.id} was started`; });
}

/** A count, and the decision a large difference needs. */
export function CountDetail({ id }: { id: string }) {
  const live = useRows('count')[id], manager = useCan('manager'), select = useStore((s) => s.select);
  const { data, error } = useQuery({ queryKey: ['count', id], queryFn: () => api<CountDto>(`counts/${id}`), refetchInterval: live ? false : 5000 }), c = live && (!data || live.version >= data.version) ? live : data;
  const decide = useCommand((approve: boolean) => post<CountDto>(`counts/${id}/decide`, { approve, ...version(c!.version) }), (r, approve) => { if (approve) return `${id} was approved, the stock is corrected`; select({ type: 'count', id: r.id }, false); return `${r.id} counts it again`; });
  if (!c) return <Shell thumb="picker" eyebrow="Count" title={id} subtitle={error ? error.message : 'Loading…'}>{null}</Shell>;
  const off = c.expected !== null && c.counted !== null ? c.counted - c.expected : null;
  return (
    <Shell thumb="picker" eyebrow={withSite('Count', c.siteId)} title={c.id} subtitle={c.sku} status={c.outcome ? countOutcome[c.outcome] : countStatus[c.status]}>
      <KeyValue rows={[
        ['Position', <LinkButton key="w" onClick={() => select({ type: 'place', id: c.placeId })}>{placeName(c.placeId)}</LinkButton>], ['Pallet', <LinkButton key="p" onClick={() => select({ type: 'pallet', id: c.palletId })}>{c.palletId}</LinkButton>],
        ['Counted', c.counted === null ? 'Not yet' : `${number(c.counted)} units`], ['Expected', c.expected === null ? 'Hidden from the counter' : `${number(c.expected)} units`],
        ...(off === null ? [] : [['Difference', off ? `${signed(off)} units` : 'None']] as [string, ReactNode][]),
        ['Why', c.reason === 'scheduled' ? 'It was due' : 'Someone asked for it'], ['Started', dateTime(c.openedAt)], ...(c.closedAt ? [['Finished', dateTime(c.closedAt)]] as [string, ReactNode][] : []), ...(c.actor ? [['By', c.actor.split('@')[0]]] as [string, ReactNode][] : []),
      ]} />
      {c.status === 'recount' && <p className="mt-2 text-[13px] text-ink-2">The first count was too far off, so it is counted a second time.</p>}
      {c.status === 'review' && (
        <Section title="Decide">
          <p className="mb-2 text-[13px]">Two counts found {number(c.counted!)} units where {number(c.expected!)} are recorded.{!c.counted && ' Approving removes the pallet and frees its position.'}</p>
          {manager ? <div className="flex gap-1.5"><Button variant="primary" className="flex-1" disabled={decide.isPending} onClick={() => decide.mutate(true)}>Correct the stock</Button><Button className="flex-1" disabled={decide.isPending} onClick={() => decide.mutate(false)}>Count again</Button></div> : <p className="text-[13px] text-ink-2">A manager has to decide.</p>}
        </Section>
      )}
    </Shell>
  );
}

function placeText(at: Place) {
  if (at.kind === 'rack') return `Aisle ${at.aisle}, bay ${at.bay}, level ${at.level}`;
  return at.kind === 'lane' ? `In front of dock ${at.dock + 1}` : at.kind === 'hold' ? `${AREA_INFO[placeHall(at).area].name} area` : 'Outside, by the dry docks';
}
export function PlaceDetail({ id }: { id: string }) {
  const at = parsePlace(id), place = usePlaces(at.siteId)?.[id], select = useStore((s) => s.select), sku = useStore((s) => s.interior?.skus[place?.skuId ?? '']), face = useStore((s) => s.interior?.skus[place?.face ?? '']);
  const operator = useCan('operator'), open = Object.values(useRows('count')).find((c) => c.placeId === id), ask = useRequestCount(id);
  const aisle = useAisles(at.siteId).find((a) => at.kind === 'rack' && a.letter === at.aisle);
  const status = !place ? undefined : ({ free: ['Free', 'neutral'], reserved: ['A pallet is on its way', 'info'], occupied: ['Occupied', 'good'] } as const)[place.status];
  const rows: [string, ReactNode][] = [];
  if (aisle && at.kind === 'rack') rows.push(['Aisle', <LinkButton key="a" onClick={() => select({ type: 'aisle', id: aisle.id })}>{aisle.letter}, {AREA_INFO[aisle.area].name.toLowerCase()} {AREA_INFO[aisle.area].celsius} °C</LinkButton>], ['Weight limit', `${number(RACK.maxKg[at.level - 1]!)} kg`]);
  if (place?.face) rows.push(['Pick face for', face?.name ?? place.face]);
  if (place?.palletId) rows.push(['Pallet', <LinkButton key="p" onClick={() => select({ type: 'pallet', id: place.palletId! })}>{place.palletId}</LinkButton>], ['Product', sku?.name ?? place.skuId], ['Since', dateTime(place.since)], ['Expires', place.expiresAt ? dateTime(place.expiresAt) : 'Does not expire'], ['Last counted', dateTime(place.countedAt)]);
  if (open) rows.push(['Count', <LinkButton key="c" onClick={() => select({ type: 'count', id: open.id })}>{open.id}</LinkButton>]);
  return (
    <Shell thumb={sku ? `pallet:${sku.look}` : `site:${at.siteId}`} eyebrow={`${{ rack: 'Rack position', lane: 'Lane at a dock', hold: 'Quarantine', yard: 'Yard slot' }[at.kind]}`} title={placeName(id)} subtitle={placeText(at)} status={status}>
      <KeyValue rows={rows} />
      {operator && at.kind === 'rack' && place?.status === 'occupied' && !open && <Button className="mt-2 w-full" disabled={ask.isPending} onClick={() => ask.mutate(undefined)}>Count this position</Button>}
      <History siteId={at.siteId} filter={`placeId=${id}`} />
    </Shell>
  );
}

/** One side of an aisle, seen from inside it. Arrow keys move between positions. */
function RackFront({ aisle, places, side }: { aisle: AisleDto; places: Record<string, PlaceDto>; side: 0 | 1 }) {
  const { select, colour, interior, entities } = useStore(), clock = useClock(60_000), hall = hallOf(siteLayout(aisle.siteId), aisle.letter);
  const bays = Array.from({ length: hall.baysPerSide }, (_, i) => i * 2 + 1 + side), levels = Array.from({ length: aisle.levels }, (_, i) => aisle.levels - i);
  const [focus, setFocus] = useState<[number, number]>([0, levels.length - 1]);
  const fill = aisleFill(Object.values(places), [aisle]).get(aisle.letter)?.pct ?? 0;
  return (
    <div role="grid" aria-label={`Aisle ${aisle.letter}, ${side ? 'right' : 'left'} side`} className="mt-1.5 space-y-1" onKeyDown={(e) => {
      const d = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key];
      if (!d) return;
      e.preventDefault();
      const next: [number, number] = [Math.max(0, Math.min(bays.length - 1, focus[0] + d[0]!)), Math.max(0, Math.min(levels.length - 1, focus[1] + d[1]!))];
      setFocus(next);
      e.currentTarget.querySelector<HTMLElement>(`[data-at="${next.join()}"]`)?.focus();
    }}>
      {levels.map((level, y) => (
        <div role="row" key={level} className="flex items-center gap-0.5"><span role="rowheader" className="w-4 text-center text-[11px] text-ink-2">{level}</span>
          {bays.map((b, x) => {
            const id = rackId(aisle.siteId, aisle.letter, b, level), p = places[id], sku = interior?.skus[p?.skuId ?? ''], full = p?.status === 'occupied';
            const c = p && full ? colourOf(colour === 'product' ? 'status' : colour, p, { sku, pallet: entities.pallet[p.palletId ?? ''], aisle, fill, clock }) : null;
            return (
              <span role="gridcell" key={b} className="flex-1"><button type="button" data-at={`${x},${y}`} tabIndex={focus[0] === x && focus[1] === y ? 0 : -1} onFocus={() => setFocus([x, y])} onClick={() => select({ type: 'place', id })}
                aria-label={`${placeName(id)}${p?.face ? ', pick face' : ''}: ${full ? sku?.name ?? 'occupied' : p?.status === 'reserved' ? 'a pallet is on its way' : 'free'}`} title={full ? sku?.name : undefined}
                className={cx('block h-6 w-full rounded-sm border outline-none hover:border-brand focus-visible:ring-2 focus-visible:ring-brand', full ? 'border-transparent' : p?.status === 'reserved' ? 'border-dashed border-brand bg-brand-soft' : 'border-line bg-surface', p?.face && 'border-b-2 border-b-warn-mark')} style={c ? { background: c } : undefined} /></span>
            );
          })}</div>
      ))}
      <div aria-hidden className="flex gap-0.5 pl-[18px]">{bays.map((b, i) => <span key={b} className="relative h-3 flex-1 text-center text-[10px] text-ink-2 tabular-nums">{i % 2 === 0 && <span className="absolute left-1/2 -translate-x-1/2">{b}</span>}</span>)}</div>
    </div>
  );
}

function AisleForm({ aisle }: { aisle: AisleDto }) {
  const [next, setNext] = useState({ area: aisle.area, speed: aisle.speed, levels: aisle.levels, status: aisle.status, picks: aisle.picks }), top = hallOf(siteLayout(aisle.siteId), aisle.letter).levels;
  const same = next.area === aisle.area && next.speed === aisle.speed && next.levels === aisle.levels && next.status === aisle.status && next.picks === aisle.picks, body = { ...next, ...version(aisle.version) };
  const { data: preview, error } = useQuery({ queryKey: ['aisle-preview', aisle.id, body], queryFn: () => post<AislePreview>(`aisles/${aisle.id}/preview`, body), enabled: !same });
  const save = useCommand(() => api<AisleDto>(`aisles/${aisle.id}`, { method: 'PUT', body }), () => `Aisle ${aisle.letter} was changed`);
  const pick = <K extends keyof typeof next>(key: K, label: string, options: [(typeof next)[K], string][]) => (
    <label className="block text-xs font-semibold text-ink-2">{label}
      <select value={String(next[key])} onChange={(e) => setNext({ ...next, [key]: options.find(([v]) => String(v) === e.target.value)![0] })} className={cx(field, 'mt-0.5 text-ink')}>{options.map(([v, text]) => <option key={String(v)} value={String(v)}>{text}</option>)}</select></label>
  );
  return (
    <Section title="Set up this aisle">
      <div className="grid grid-cols-2 gap-2">
        {pick('speed', 'Preferred products', SPEEDS.map((s) => [s, { fast: 'Fast-moving', medium: 'Medium', slow: 'Slow-moving' }[s]]))}
        {pick('levels', 'Rack levels', Array.from({ length: top }, (_, i) => [i + 1, `${i + 1} ${i ? 'levels' : 'level'}`]))}{pick('status', 'Aisle', [['open', 'Open'], ['closed', 'Closed']])}
        {pick('picks', 'Loose cases', [[true, 'Picked here'], [false, 'Not here']])}
      </div>
      {!same && (
        <div aria-live="polite" className="mt-2 rounded-lg bg-sunken p-2 text-[13px]">
          {error ? <p className="text-bad">{error.message}</p> : !preview ? <p className="text-ink-2">Checking the change…</p> : <ul className="space-y-0.5">{preview.problems.map((p) => <li key={p} className="font-semibold text-bad">{p}.</li>)}{preview.effects.map((e) => <li key={e}>{e}.</li>)}</ul>}
          <div className="mt-2 flex gap-1.5"><Button variant="primary" className="flex-1" disabled={!preview?.allowed || save.isPending} onClick={() => save.mutate(undefined)}>Apply change</Button><Button onClick={() => setNext({ area: aisle.area, speed: aisle.speed, levels: aisle.levels, status: aisle.status, picks: aisle.picks })}>Undo</Button></div>
        </div>
      )}
    </Section>
  );
}
export function AisleDetail({ id }: { id: string }) {
  const aisle = useRows('aisle')[id], places = usePlaces(aisle?.siteId ?? ''), manager = useCan('manager'), [side, setSide] = useState<0 | 1>(0);
  if (!aisle) return null;
  const fill = places ? aisleFill(Object.values(places), [aisle]).get(aisle.letter) : undefined;
  return (
    <Shell thumb={`site:${aisle.siteId}`} eyebrow={withSite('Aisle', aisle.siteId)} title={`Aisle ${aisle.letter}`} subtitle={`${AREA_INFO[aisle.area].name}, ${AREA_INFO[aisle.area].celsius} °C`} status={aisle.status === 'closed' ? ['Closed', 'bad'] : ['Open', 'good']}>
      {fill && <div className="flex items-center gap-2"><Progress label="Fill level" value={fill.used} max={fill.all} className="flex-1" /><span className="text-xs font-semibold tabular-nums">{fill.used} of {fill.all}</span></div>}
      <div className="mt-3 flex items-center justify-between"><h3 className="text-[13px] font-bold">Rack front</h3><div className="flex gap-1">{(['Left', 'Right'] as const).map((s, i) => <Button key={s} aria-pressed={side === i} variant={side === i ? 'primary' : 'secondary'} small onClick={() => setSide(i as 0 | 1)}>{s}</Button>)}</div></div>
      {places ? <RackFront key={side} aisle={aisle} places={places} side={side} /> : <p className="text-sm text-ink-2">Loading the racks…</p>}
      {manager && <AisleForm key={aisle.version} aisle={aisle} />}
    </Shell>
  );
}

const issueText = { short: 'Fewer than announced', over: 'More than announced', damaged: 'Damaged', missing: 'Not on the truck' } as const;
export function ReceiptDetail({ id }: { id: string }) {
  const live = useRows('receipt')[id], operator = useCan('operator'), select = useStore((s) => s.select);
  const { data, error } = useQuery({ queryKey: ['receipt', id], queryFn: () => api<ReceiptDto>(`receipts/${id}`), enabled: !live }), r = live ?? data;
  const resolve = useCommand((b: { palletId: string; action: 'accept' | 'release' | 'return' }) => post(`receipts/${id}/resolve`, b), (_, b) => ({ accept: 'Counted quantity accepted', release: `${b.palletId} is released to stock`, return: `${b.palletId} goes back to the supplier` })[b.action]);
  if (!r) return <Shell thumb="pallet:carton" eyebrow="Delivery" title={id} subtitle={error ? error.message : 'Loading…'}>{null}</Shell>;
  const decide = (palletId: string, action: 'accept' | 'release' | 'return', label: string) => <Button small aria-label={`${label} ${palletId}`} disabled={resolve.isPending} onClick={() => resolve.mutate({ palletId, action })}>{label}</Button>;
  return (
    <Shell thumb={`pallet:${r.lines[0]?.look ?? 'carton'}`} eyebrow={withSite('Delivery', r.siteId)} title={r.id} subtitle={`From ${r.supplier}`} status={r.openIssues ? [`${r.openIssues} to decide`, 'warn'] : receiptStatus[r.status]}>
      <KeyValue rows={[['Truck', r.truckId], ['Shipment', <LinkButton key="s" onClick={() => select({ type: 'shipment', id: r.shipmentId })}>{r.shipmentId}</LinkButton>], ['Arrived', dateTime(r.arrivedAt)], ['Checked', dateTime(r.checkedAt)]]} />
      <Section title={`Pallets (${r.lines.length})`}>
        <ul className="divide-y divide-line">{r.lines.map((l) => (
          <li key={l.palletId} className="py-1.5 text-[13px]">
            <div className="flex items-center justify-between gap-2"><LinkButton onClick={() => select({ type: 'pallet', id: l.palletId })}>{l.palletId}</LinkButton><span className="min-w-0 flex-1 truncate">{l.sku}</span><span className="font-semibold tabular-nums">{l.counted === null ? l.expected : l.counted === l.expected ? l.counted : `${l.counted} of ${l.expected}`}</span></div>
            <div className="mt-0.5 flex items-center justify-between gap-2"><span className="text-xs text-ink-2">{lineState[l.state]}</span>{l.issue && <Badge tone={l.resolution ? 'neutral' : 'warn'}>{issueText[l.issue]}{l.resolution && `, ${l.resolution.replace('_', ' ')}`}</Badge>}</div>
            {operator && l.issue && !l.resolution && (l.issue !== 'damaged' ? <div className="mt-1 flex justify-end">{decide(l.palletId, 'accept', 'Accept count')}</div>
              : l.state === 'quarantined' && <div className="mt-1 flex justify-end gap-1.5">{decide(l.palletId, 'release', 'Release to stock')}{decide(l.palletId, 'return', 'Return')}</div>)}
          </li>
        ))}</ul>
      </Section>
    </Shell>
  );
}
