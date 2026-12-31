import { Canvas } from '@react-three/fiber';
import { NoToneMapping, PCFSoftShadowMap } from 'three';
import { useStore } from '../state/store';
import { CameraRig } from './Camera';
import { Interior } from './Interior';
import { Pace } from './Pace';
import { Sites } from './Sites';
import { Statics } from './Statics';
import { Vehicles } from './Vehicles';

export function Scene() {
  return (
    <Canvas shadows={{ type: PCFSoftShadowMap }} dpr={[1, 1.75]} camera={{ fov: 28, near: 4, far: 2200, position: [-100, 120, 130] }}
      gl={{ antialias: true, toneMapping: NoToneMapping, powerPreference: 'high-performance' }}
      onPointerMissed={(e) => { if (e.type === 'click') { const { siteId } = useStore.getState(); useStore.getState().select(siteId ? { type: 'site', id: siteId } : null, false); } }}
      aria-label="3D view of the warehouse yards" role="group">
      <color attach="background" args={['#dfe8fb']} />
      <fog attach="fog" args={['#dfe8fb', 760, 1500]} />
      <hemisphereLight args={['#ffffff', '#d3ddfa', 1.85]} />
      <Pace />
      <CameraRig />
      <Statics />
      <Sites />
      <Interior />
      <Vehicles />
    </Canvas>
  );
}
