import { Panel } from '@warehoused/ui';
import { legendOf, MODES } from '../state/colours';
import { useStore, type ColourMode } from '../state/store';

/** How the racks are coloured, and what the colours mean. */
export function InsideTools() {
  const { inside, siteId, interior, colour } = useStore();
  if (!inside) return null;
  const legend = legendOf(colour);
  return (
    <Panel aria-label="Rack colours" className="pointer-events-auto mt-2 w-52 self-start p-2.5 max-lg:hidden">
      <label className="block text-xs font-semibold text-ink-2" htmlFor="colour-mode">Colour pallets by</label>
      <select id="colour-mode" value={colour} onChange={(e) => useStore.setState({ colour: e.target.value as ColourMode })} className="mt-1 h-8 w-full rounded-lg border border-line bg-surface px-2 text-[13px] font-semibold outline-none focus-visible:ring-2 focus-visible:ring-brand">
        {MODES.map((m) => <option key={m.id} value={m.id}>{m.label}</option>)}
      </select>
      {legend.length > 0 && <ul className="mt-2 space-y-1">{legend.map(([label, c]) => <li key={label} className="flex items-center gap-2 text-xs"><span className="size-3 rounded-sm" style={{ background: c }} />{label}</li>)}</ul>}
      {interior?.siteId !== siteId && <p role="status" className="mt-2 text-xs text-ink-2">Loading the racks…</p>}
    </Panel>
  );
}
