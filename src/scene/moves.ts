import { useMemo, useSyncExternalStore } from 'react';
import type { TaskDto } from '@warehoused/contracts';
import { motion } from '../state/motion';
import { useRows } from '../state/store';

export interface Dropped { placeId: string; palletId: string; look: string }
/** Tasks whose pallet has been on the forks. */
const lifted = new Set<string>();
/** Position report during which a task was first seen. The forks may still show the previous pallet then. */
const seenAt = new Map<string, number>();

/**
 * The API learns about a pallet when it is scanned at the end of a task. In between, the
 * forks show where it really is: gone from its old place, and at the new one once set down.
 */
function phaseOf(t: TaskDto): 'waiting' | 'carried' | 'dropped' {
  if (!seenAt.has(t.id)) seenAt.set(t.id, motion.version());
  if (motion.latest(t.forkliftId ?? '')?.c && motion.version() > seenAt.get(t.id)! + 1) { lifted.add(t.id); return 'carried'; }
  return lifted.has(t.id) ? 'dropped' : 'waiting';
}
export function useMoves(siteId: string | null): { taken: Set<string>; dropped: Dropped[] } {
  const tasks = useRows('task');
  const mine = useMemo(() => Object.values(tasks).filter((t) => t.siteId === siteId && t.status === 'assigned' && t.kind !== 'check' && t.kind !== 'count'), [tasks, siteId]);
  const key = useSyncExternalStore(motion.subscribe, () => mine.map((t) => `${t.id}:${phaseOf(t)}`).join());
  return useMemo(() => {
    const taken = new Set<string>(), dropped: Dropped[] = [];
    for (const id of seenAt.keys()) if (!tasks[id]) { seenAt.delete(id); lifted.delete(id); }
    for (const t of mine) {
      const phase = phaseOf(t);
      // Cases leave the open pallet behind.
      if (phase !== 'waiting' && t.kind !== 'case' && t.from.type === 'place') taken.add(t.from.placeId);
      if (phase === 'dropped' && t.to?.type === 'place') dropped.push({ placeId: t.to.placeId, palletId: t.palletId, look: t.look });
    }
    return { taken, dropped };
    // `key` stands for the phases read above.
  }, [mine, key]);
}
