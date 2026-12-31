import { MapControls } from '@react-three/drei';
import { useFrame, useThree } from '@react-three/fiber';
import { useEffect, useRef, type ComponentRef } from 'react';
import { MathUtils, Spherical, Vector3, type DirectionalLight } from 'three';
import { aisleX, dockX, parseDockId, parsePlace, placePoint, RACK, siteLayout, toWorld } from '@warehoused/contracts';
import { motion } from '../state/motion';
import { useStore, type Selection } from '../state/store';

type View = { target: Vector3; distance: number; polar: number; azimuth: number | null };
export type CameraAction = 'in' | 'out' | 'left' | 'right' | 'home';
const actions = new EventTarget();
export const moveCamera = (action: CameraAction) => actions.dispatchEvent(new CustomEvent('move', { detail: action }));

const AZIMUTH = MathUtils.degToRad(-36);
function siteView(id: string): View {
  const s = siteLayout(id), c = toWorld(s, { x: 9, z: 9 });
  return { target: new Vector3(c.x, 0, c.z), distance: 166, polar: 0.92, azimuth: AZIMUTH + (s.flipped ? Math.PI : 0) };
}
const network: View = { target: new Vector3(62, 0, 22), distance: 720, polar: 0.62, azimuth: AZIMUTH * 0.6 };

function hallView(id: string): View {
  const s = siteLayout(id), c = toWorld(s, { x: 5, z: -21 });
  return { target: new Vector3(c.x, 0, c.z), distance: 100 + s.building.width * 0.32, polar: 0.78, azimuth: AZIMUTH * 0.8 + (s.flipped ? Math.PI : 0) };
}
/** Looks along the aisle, so the racks beside it do not hide what is in it. */
function aisleView(siteId: string, letter: string, z: number, distance: number): View {
  const s = siteLayout(siteId), c = toWorld(s, { x: aisleX(s, letter), z });
  return { target: new Vector3(c.x, 0, c.z), distance, polar: 0.62, azimuth: (s.flipped ? Math.PI : 0) - 0.12 };
}
function viewOf(selection: Selection | null, siteId: string | null): View | null {
  const inside = useStore.getState().inside, home = inside ? hallView : siteView;
  if (!selection) return siteId ? home(siteId) : network;
  if (selection.type === 'site') return home(selection.id);
  if (selection.type === 'aisle') { const [, n, letter] = selection.id.split('-'); return aisleView(`WH-${n}`, letter!, RACK.frontZ - 7, 74); }
  if (selection.type === 'place') return placeView(selection.id);
  if (selection.type === 'count') { const at = useStore.getState().entities.count[selection.id]?.placeId; return at ? placeView(at) : null; }
  if (selection.type === 'receipt') return siteId ? home(siteId) : null;
  if (selection.type === 'truck' || selection.type === 'forklift') {
    const p = motion.latest(selection.id);
    return p && !p.hidden ? { target: new Vector3(p.x, 0, p.z), distance: selection.type === 'truck' ? 78 : 62, polar: 0.95, azimuth: null } : null;
  }
  if (selection.type === 'dock') {
    const { siteId: sid, index } = parseDockId(selection.id), s = siteLayout(sid), c = toWorld(s, { x: dockX(s, index), z: 8 });
    return { target: new Vector3(c.x, 0, c.z), distance: 74, polar: 0.95, azimuth: AZIMUTH + (s.flipped ? Math.PI : 0) };
  }
  if (selection.type === 'pallet') {
    const s = useStore.getState(), at = s.entities.pallet[selection.id]?.placeId ?? Object.values(s.interior?.places ?? {}).find((p) => p.palletId === selection.id && p.status === 'occupied')?.id;
    // A pallet in a rack can only be seen with the roof off.
    return at && (inside || parsePlace(at).kind === 'yard') ? placeView(at) : null;
  }
  return null;
}

function placeView(id: string): View {
  const place = parsePlace(id), s = siteLayout(place.siteId), p = placePoint(s, place), c = toWorld(s, p);
  if (place.kind === 'rack') return aisleView(place.siteId, place.aisle, p.z, 52);
  return { target: new Vector3(c.x, 0, c.z), distance: 46, polar: 0.85, azimuth: null };
}

export function CameraRig() {
  const controls = useRef<ComponentRef<typeof MapControls>>(null), light = useRef<DirectionalLight>(null);
  const camera = useThree((s) => s.camera);
  const goal = useRef<View | null>(null), placed = useRef(false);
  const focus = useStore((s) => s.focus);

  useEffect(() => {
    const { selection, siteId } = useStore.getState();
    const found = viewOf(selection, siteId);
    if (!found) return;
    const view = { ...found, target: found.target.clone() };
    // Narrow screens need more distance to show the same yard.
    if (selection?.type === 'site' || !selection) view.distance *= Math.max(1, window.innerHeight / window.innerWidth);
    goal.current = view;
  }, [focus]);

  useEffect(() => {
    const onMove = (e: Event) => {
      const c = controls.current, action = (e as CustomEvent<CameraAction>).detail;
      if (!c) return;
      if (action === 'home') { const { siteId } = useStore.getState(); const view = viewOf(null, siteId)!; goal.current = { ...view, target: view.target.clone() }; useStore.setState({ follow: false }); return; }
      const from = goal.current ?? { target: c.target.clone(), distance: c.getDistance(), polar: c.getPolarAngle(), azimuth: c.getAzimuthalAngle() };
      goal.current = {
        ...from, azimuth: (from.azimuth ?? c.getAzimuthalAngle()) + (action === 'left' ? -Math.PI / 6 : action === 'right' ? Math.PI / 6 : 0),
        distance: MathUtils.clamp(from.distance * (action === 'in' ? 0.72 : action === 'out' ? 1.38 : 1), 22, 820),
      };
    };
    actions.addEventListener('move', onMove);
    return () => actions.removeEventListener('move', onMove);
  }, []);

  useFrame((_, delta) => {
    const c = controls.current;
    if (!c) return;
    const { follow, selection } = useStore.getState();
    const vehicle = follow && selection ? motion.sample(selection.id) : null;
    const view = goal.current;
    if (vehicle && !motion.latest(selection!.id)?.hidden) {
      const to = new Vector3(vehicle.x, 0, vehicle.z), step = to.sub(c.target).multiplyScalar(Math.min(1, delta * 6));
      c.target.add(step);
      camera.position.add(step);
      if (view) view.target.copy(c.target);
    }
    if (view) {
      const k = placed.current ? 1 - Math.exp(-delta * 4.2) : 1;
      placed.current = true;
      if (!vehicle) c.target.lerp(view.target, k);
      const at = new Spherical().setFromVector3(camera.position.clone().sub(c.target));
      const azimuth = view.azimuth ?? at.theta, turn = Math.atan2(Math.sin(azimuth - at.theta), Math.cos(azimuth - at.theta));
      at.theta += turn * k;
      at.phi += (view.polar - at.phi) * k;
      // Move in proportion, so zooming feels even at every height.
      at.radius *= (view.distance / at.radius) ** k;
      camera.position.setFromSpherical(at).add(c.target);
      if (c.target.distanceTo(view.target) < 0.08 && Math.abs(turn) < 0.002 && Math.abs(at.radius - view.distance) < 0.2) goal.current = null;
    }
    c.target.set(MathUtils.clamp(c.target.x, -310, 310), 0, MathUtils.clamp(c.target.z, -160, 160));
    c.update();
    const l = light.current;
    if (l) {
      // Shadows cover what is on screen and nothing more, which keeps them sharp.
      const reach = MathUtils.clamp(c.getDistance() * 0.62, 34, 420);
      l.position.set(c.target.x - 90, 170, c.target.z + 92);
      l.target.position.copy(c.target);
      l.target.updateMatrixWorld();
      const s = l.shadow.camera;
      if (Math.abs(s.right - reach) > reach * 0.04) { s.left = s.bottom = -reach; s.right = s.top = reach; s.updateProjectionMatrix(); }
    }
  });

  const fill = useRef<DirectionalLight>(null);
  useFrame(() => {
    // A little light from the viewer keeps walls that face away from the sun readable.
    if (fill.current && controls.current) { fill.current.position.copy(camera.position); fill.current.target.position.copy(controls.current.target); fill.current.target.updateMatrixWorld(); }
  });

  const stop = () => { goal.current = null; if (useStore.getState().follow) useStore.setState({ follow: false }); };
  return (
    <>
      <MapControls ref={controls} makeDefault enableDamping dampingFactor={0.12} minDistance={18} maxDistance={820} maxPolarAngle={1.32} zoomToCursor onStart={stop} />
      <directionalLight ref={fill} intensity={0.55} color="#eef3ff" />
      <directionalLight ref={light} intensity={1.3} color="#fff8ea" castShadow shadow-mapSize={[2048, 2048]} shadow-bias={-0.0004} shadow-normalBias={0.12} shadow-camera-near={10} shadow-camera-far={520} />
    </>
  );
}
