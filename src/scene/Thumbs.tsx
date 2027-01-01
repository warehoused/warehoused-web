import { Canvas, useFrame, useThree } from '@react-three/fiber';
import { useEffect, useRef, useState, type ReactElement } from 'react';
import { create } from 'zustand';
import { SITE_LAYOUTS } from '@warehoused/contracts';
import { Checker, Forklift, liveries, OrderPicker, PalletJack, ReachTruck, Pallet, Truck, Warehouse, type PalletLook } from '@warehoused/ui/models';

const useThumbs = create<{ images: Record<string, string> }>(() => ({ images: {} }));
const subjects: { key: string; scale: number; y: number; node: ReactElement }[] = [
  ...Object.keys(liveries).map((c) => ({ key: `truck:${c}`, scale: 0.98, y: 2.3, node: <Truck carrier={c} /> })),
  { key: 'forklift', scale: 2, y: 1.6, node: <Forklift carrying="carton" /> },
  { key: 'reach', scale: 1.75, y: 2, node: <ReachTruck carrying="white" /> },
  { key: 'picker', scale: 2, y: 1.7, node: <OrderPicker carrying="carton" /> },
  { key: 'jack', scale: 2.6, y: 1, node: <PalletJack carrying="carton" /> },
  { key: 'checker', scale: 3, y: 1.2, node: <Checker /> },
  ...(['carton', 'blue', 'white', 'crate', 'drum'] as PalletLook[]).map((l) => ({ key: `pallet:${l}`, scale: 3.9, y: 0.9, node: <Pallet look={l} /> })),
  ...SITE_LAYOUTS.map((s) => ({ key: `site:${s.id}`, scale: 0.145, y: 6, node: <Warehouse kind={s.kind} width={s.building.width} depth={s.building.depth} height={s.building.height} wallZ={s.building.depth / 2} doors={[-13, 0, 13]} open={[false, false, false]} /> })),
];

function Shoot({ name, next }: { name: string; next: () => void }) {
  const { gl, scene, camera } = useThree(), frames = useRef(0);
  useEffect(() => { frames.current = 0; camera.lookAt(0, 0, 0); }, [name, camera]);
  useFrame(() => {
    if (++frames.current !== 3) return;
    gl.render(scene, camera);
    const url = gl.domElement.toDataURL('image/png');
    useThumbs.setState((s) => ({ images: { ...s.images, [name]: url } }));
    next();
  });
  return null;
}
/** Photographs each model once for use in the panels, then frees its canvas. */
export function ThumbStudio() {
  const [i, set] = useState(0), s = subjects[i];
  if (!s) return null;
  return (
    <div aria-hidden className="pointer-events-none fixed top-0 -left-[999px] size-[160px]">
      <Canvas orthographic camera={{ zoom: 15, position: [40, 32, 40], near: 1, far: 200 }} gl={{ alpha: true, preserveDrawingBuffer: true }} dpr={1}>
        <hemisphereLight args={['#ffffff', '#b9c9f2', 2.3]} /><directionalLight position={[10, 30, 30]} intensity={2.2} />
        <group key={s.key} scale={s.scale}><group position-y={-s.y}>{s.node}</group></group>
        <Shoot name={s.key} next={() => set(i + 1)} />
      </Canvas>
    </div>
  );
}
export function Thumb({ name, size = 44 }: { name: string; size?: number }) {
  const src = useThumbs((s) => s.images[name]);
  return <span className="grid shrink-0 place-items-center" style={{ width: size, height: size }}>{src && <img src={src} alt="" width={size} height={size} />}</span>;
}
