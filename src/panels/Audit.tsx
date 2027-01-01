import { useQuery } from '@tanstack/react-query';
import { useEffect, useRef } from 'react';
import type { AuditDto } from '@warehoused/contracts';
import { Badge, Button } from '@warehoused/ui';
import { api } from '../api/client';
import { dateTime, whereName } from '../state/format';

const label = (action: string) => ({
  'truck.assign_dock': 'Sent truck to dock', 'forklift.dispatch': 'Sent a dock worker', 'forklift.recall': 'Recalled a worker', 'pallet.move': 'Moved pallet', 'shipment.hold': 'Held shipment', 'shipment.release': 'Released shipment',
  'alert.ack': 'Marked alert as seen', 'demo.speed': 'Changed demo speed', 'demo.reset': 'Restored demo data', 'demo.dock_blocked': 'Blocked a dock', 'demo.forklift_fault': 'Broke down a forklift', 'demo.truck_delay': 'Delayed a truck',
  'pallet.putaway': 'Chose a position', 'receipt.accept': 'Accepted a difference', 'receipt.release': 'Released from quarantine', 'receipt.return': 'Returned a damaged pallet', 'aisle.configure': 'Changed an aisle', 'task.expedite': 'Moved a task to the front',
  'device_key.create': 'Created device key', 'device_key.revoke': 'Revoked device key',
})[action] ?? action;
const detail = (a: AuditDto) => { const { dockId, to, speed, paused, title, placeId, palletId, area, levels, status } = a.detail as Record<string, unknown>; if (a.action === 'aisle.configure') return `${String(area)}, ${String(speed)}-moving, ${String(levels)} levels, ${String(status)}`; if (placeId) return whereName(String(placeId)); if (palletId) return String(palletId); return dockId ? String(dockId) : to !== undefined ? (to === 'storage' ? 'to storage' : `to slot Y-${String(Number(to) + 1).padStart(2, '0')}`) : speed ? `${speed}×` : paused !== undefined ? (paused ? 'paused' : 'running') : title ? String(title) : ''; };

export function Audit({ onClose }: { onClose: () => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  const { data, error, isLoading } = useQuery({ queryKey: ['audit'], queryFn: () => api<AuditDto[]>('admin/audit'), refetchInterval: 5000 });
  useEffect(() => { ref.current?.showModal(); }, []);
  return (
    <dialog ref={ref} onClose={onClose} aria-labelledby="audit-title" className="m-auto w-[min(820px,calc(100vw-2rem))] rounded-panel bg-surface p-5 text-ink shadow-panel backdrop:bg-ink/35">
      <div className="mb-3 flex items-center justify-between"><h2 id="audit-title" className="text-lg font-bold">Activity log</h2><Button onClick={() => ref.current?.close()}>Close</Button></div>
      <div className="max-h-[60vh] overflow-auto">
        {isLoading && <p className="text-sm text-ink-2">Loading…</p>}{error && <p className="text-sm text-bad">{error.message}</p>}
        {data && !data.length && <p className="text-sm text-ink-2">No one has changed anything yet.</p>}
        {!!data?.length && (
          <table className="w-full text-left text-[13px]"><thead className="sticky top-0 bg-surface text-ink-2"><tr>{['When', 'Who', 'What', 'Target', 'Site'].map((h) => <th key={h} className="py-1.5 pr-3 font-semibold">{h}</th>)}</tr></thead>
            <tbody className="divide-y divide-line">{data.map((a) => <tr key={a.id}><td className="py-1.5 pr-3 whitespace-nowrap tabular-nums">{dateTime(a.at)}</td><td className="pr-3">{a.actor.split('@')[0]}</td><td className="pr-3 font-semibold">{label(a.action)} <span className="font-normal text-ink-2">{detail(a)}</span></td><td className="max-w-40 truncate pr-3">{a.target}</td><td>{a.siteId && <Badge>{a.siteId}</Badge>}</td></tr>)}</tbody></table>
        )}
      </div>
    </dialog>
  );
}
