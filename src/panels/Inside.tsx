import { AREA_INFO, siteLayout } from '@warehoused/contracts';
import { cx, Panel } from '@warehoused/ui';
import { AREA_COLOUR, legendOf, MODES } from '../state/colours';
import { useStore, type ColourMode } from '../state/store';

/** How the racks are coloured, and what the colours mean. */
export function InsideTools() {
  const { inside, siteId, interior, colour, hall, openHall } = useStore();
  if (!inside || !siteId) return null;
  const legend = legendOf(colour);
  return (
    <>
    <Panel aria-label="Areas" className="pointer-events-auto mt-2 flex w-fit gap-1 self-start p-1">
      {siteLayout(siteId).halls.map((h) => (
        <button key={h.code} type="button" aria-pressed={h.code === hall} onClick={() => openHall(h.code)} className={cx('flex h-8 items-center gap-1.5 rounded-md px-2.5 text-[13px] font-semibold outline-none focus-visible:ring-2 focus-visible:ring-brand', h.code === hall ? 'bg-brand text-white' : 'hover:bg-sunken')}>
          <span aria-hidden className="size-2 rounded-full" style={{ background: AREA_COLOUR[h.area] }} />{AREA_INFO[h.area].name} <span className="font-medium opacity-80">{AREA_INFO[h.area].celsius} °C</span></button>
      ))}
    </Panel>
    <Panel aria-label="Rack colours" className="pointer-events-auto mt-2 w-52 self-start p-2.5 max-lg:hidden">
      <label className="block text-xs font-semibold text-ink-2" htmlFor="colour-mode">Colour pallets by</label>
      <select id="colour-mode" value={colour} onChange={(e) => useStore.setState({ colour: e.target.value as ColourMode })} className="mt-1 h-8 w-full rounded-lg border border-line bg-surface px-2 text-[13px] font-semibold outline-none focus-visible:ring-2 focus-visible:ring-brand">
        {MODES.map((m) => <option key={m.id} value={m.id}>{m.label}</option>)}
      </select>
      {legend.length > 0 && <ul className="mt-2 space-y-1">{legend.map(([label, c]) => <li key={label} className="flex items-center gap-2 text-xs"><span className="size-3 rounded-sm" style={{ background: c }} />{label}</li>)}</ul>}
      {interior?.siteId !== siteId && <p role="status" className="mt-2 text-xs text-ink-2">Loading the racks…</p>}
    </Panel>
    </>
  );
}
