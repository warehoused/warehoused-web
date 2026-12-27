import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import { ROLE_RANK, type Role } from '@warehoused/contracts';
import { motion } from './motion';
import { useStore } from './store';

/** Latest telemetry of one vehicle, refreshed twice a second. */
export function useTelemetry(id: string | null) {
  const [, tick] = useState(0);
  useEffect(() => { const t = setInterval(() => tick((n) => n + 1), 500); return () => clearInterval(t); }, []);
  return id ? motion.latest(id) : null;
}
export function useClock(every = 1000) {
  const [now, set] = useState(() => motion.clock());
  useEffect(() => { const t = setInterval(() => set(motion.clock()), every); return () => clearInterval(t); }, [every]);
  return now;
}
export const useCan = (role: Role) => useStore((s) => !!s.user && ROLE_RANK[s.user.role] >= ROLE_RANK[role]);

/** Runs an operator command and reports the outcome. The screen itself updates from the live feed. */
export function useCommand<A, R>(run: (args: A) => Promise<R>, done: (result: R, args: A) => string) {
  const toast = useStore((s) => s.toast), client = useQueryClient();
  return useMutation({
    mutationFn: run,
    onSuccess: (r, a) => { toast('good', done(r, a)); void client.invalidateQueries(); },
    onError: (e) => toast('bad', e.message),
  });
}
