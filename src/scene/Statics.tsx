import { useLayoutEffect, useMemo, useRef } from 'react';
import { InstancedMesh, Matrix4, Quaternion, Vector3 } from 'three';
import { paint, treeGeometry } from '@warehoused/ui/models';
import { buildGround, treeSpots } from './ground';

export function Statics() {
  const ground = useMemo(buildGround, []);
  const trees = useMemo(treeSpots, []);
  const ref = useRef<InstancedMesh>(null);
  useLayoutEffect(() => {
    const mesh = ref.current!, turn = new Quaternion();
    trees.forEach((t, i) => mesh.setMatrixAt(i, new Matrix4().compose(new Vector3(t.x, 0, t.z), turn.setFromAxisAngle(new Vector3(0, 1, 0), i), new Vector3(t.s, t.s, t.s))));
    mesh.instanceMatrix.needsUpdate = true;
    mesh.computeBoundingSphere();
  }, [trees]);
  return (
    <>
      <mesh geometry={ground} material={paint} receiveShadow castShadow />
      <instancedMesh ref={ref} args={[treeGeometry(), paint, trees.length]} castShadow receiveShadow />
    </>
  );
}
