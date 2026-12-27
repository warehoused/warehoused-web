import { Html, Line } from '@react-three/drei';
import { useFrame } from '@react-three/fiber';
import { useMemo, useRef, type ReactNode } from 'react';
import type { Group } from 'three';
import { motion } from '../state/motion';

/** Corner brackets around a box standing on the ground. */
export function Brackets({ size: [w, h, d], color = '#1d5bee', offsetZ = 0 }: { size: [number, number, number]; color?: string; offsetZ?: number }) {
  const points = useMemo(() => {
    const out: [number, number, number][] = [], arm = Math.min(1.6, w * 0.3, d * 0.3, h * 0.5);
    for (const x of [-1, 1]) for (const y of [0, 1]) for (const z of [-1, 1]) {
      const c: [number, number, number] = [(x * w) / 2, 0.15 + y * h, (z * d) / 2 + offsetZ];
      out.push(c, [c[0] - x * arm, c[1], c[2]], c, [c[0], c[1] + (y ? -arm : arm), c[2]], c, [c[0], c[1], c[2] - z * arm]);
    }
    return out;
  }, [w, h, d, offsetZ]);
  return <Line points={points} segments color={color} lineWidth={2.2} />;
}

export function Label({ y, children }: { y: number; children: ReactNode }) {
  return (
    <Html position={[0, y, 0]} center zIndexRange={[5, 0]} style={{ pointerEvents: 'none' }}>
      <div className="rounded-md bg-brand px-2 py-1 text-xs font-semibold whitespace-nowrap text-white shadow-panel">{children}</div>
    </Html>
  );
}

/** The part of a planned route that is still ahead of the vehicle. */
export function RouteLine({ id }: { id: string }) {
  const route = motion.route(id);
  const points = useMemo(() => route?.map(([x, z]) => [x, 0.35, z] as [number, number, number]) ?? [], [route]);
  const end = points.at(-1);
  const pulse = useRef<Group>(null);
  useFrame(({ clock }) => { const s = 1 + Math.sin(clock.elapsedTime * 3) * 0.12; pulse.current?.scale.set(s, 1, s); });
  if (points.length < 2 || !end) return null;
  return (
    <>
      <Line points={points} color="#1d5bee" lineWidth={5} transparent opacity={0.55} depthWrite={false} />
      <group ref={pulse} position={end}><mesh rotation-x={-Math.PI / 2}><ringGeometry args={[1.5, 2.1, 32]} /><meshBasicMaterial color="#1d5bee" transparent opacity={0.8} /></mesh></group>
    </>
  );
}
