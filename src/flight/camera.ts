import { Euler, PerspectiveCamera, Quaternion, Vector3 } from 'three';
import type { FlightState } from './dynamics';

export type FlightView = 'chase' | 'cockpit';

export function createFlightCamera() {
  const camera = new PerspectiveCamera(54, 1, 1.5, 10000);
  const rig = new Quaternion();
  const target = new Quaternion();
  const angles = new Euler(0, 0, 0, 'YXZ');
  const focus = new Vector3();
  const eye = new Vector3(0, 0.82, -0.72);
  const eyesDown = new Quaternion().setFromEuler(new Euler(-0.055, 0, 0));
  let activeView: FlightView = 'chase';

  return {
    camera,
    update(state: FlightState, position: Vector3, attitude: Quaternion, view: FlightView, elapsed: number, snap: boolean) {
      const switched = view !== activeView;
      if (switched) {
        activeView = view;
        camera.fov = view === 'cockpit' ? 66 : 54;
        camera.near = view === 'cockpit' ? 0.24 : 1.5;
        camera.updateProjectionMatrix();
      }

      if (view === 'cockpit') {
        camera.position.copy(eye).applyQuaternion(attitude).add(position);
        camera.quaternion.copy(attitude).multiply(eyesDown);
        return;
      }

      target.setFromEuler(angles.set(state.pitch * 0.38, -state.heading, -state.bank * 0.18));
      if (snap || switched) rig.copy(target);
      else rig.slerp(target, 1 - Math.exp(-Math.min(elapsed, 0.1) * 5));

      camera.position.set(0, 4.3, 12.8).applyQuaternion(rig).add(position);
      camera.position.y = Math.max(1.5, camera.position.y);
      focus.set(0, 0.95, -11).applyQuaternion(rig).add(position);
      camera.up.set(0, 1, 0).applyQuaternion(rig);
      camera.lookAt(focus);
    },
  };
}
