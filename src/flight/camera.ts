import { Euler, PerspectiveCamera, Quaternion, Vector3 } from 'three';
import { radians } from './aircraft';
import type { Position } from '../terrain-grid';
import type { FlightState } from './dynamics';

export type FlightView = 'chase' | 'cockpit';
const returnDelayMs = 3000;
const returnDurationMs = 600;

export function createFlightCamera() {
  const camera = new PerspectiveCamera(58, 1, 1.5, 10000);
  const rig = new Quaternion();
  const target = new Quaternion();
  const angles = new Euler(0, 0, 0, 'YXZ');
  const focus = new Vector3();
  const eye = new Vector3(0, 0.82, -0.72);
  const look = new Quaternion();
  const lookAngles = new Euler(0, 0, 0, 'YXZ');
  let yaw = 0;
  let pitch = 0;
  let activeView: FlightView = 'chase';
  let returning: { start: number; yaw: number; pitch: number } | undefined;

  function center(): void {
    yaw = 0;
    pitch = 0;
    returning = undefined;
  }

  return {
    camera,
    pan(dx: number, dy: number, view: FlightView) {
      // In the cockpit the world follows the drag. Chase controls move the orbit.
      const dragScale = view === 'cockpit' ? -0.004 : 0.004;
      const nextYaw = yaw - dx * dragScale;
      yaw = view === 'cockpit' ? Math.max(radians(-82), Math.min(radians(82), nextYaw))
        : Math.atan2(Math.sin(nextYaw), Math.cos(nextYaw));
      pitch = Math.max(radians(-45), Math.min(radians(view === 'cockpit' ? 32 : 16), pitch - dy * dragScale));
    },
    center,
    beginLook() {
      returning = undefined;
    },
    endLook(now: number) {
      if (yaw !== 0 || pitch !== 0) returning = { start: now + returnDelayMs, yaw, pitch };
    },
    update(state: FlightState, position: Vector3, attitude: Quaternion, view: FlightView, elapsed: number, snap: boolean, now: number, groundAt?: (point: Position) => number | undefined) {
      // Use wall time so the return also works while paused and at accelerated rates.
      if (returning && now >= returning.start) {
        const t = Math.min(1, (now - returning.start) / returnDurationMs);
        const remaining = 1 - t * t * (3 - 2 * t);
        yaw = returning.yaw * remaining;
        pitch = returning.pitch * remaining;
        if (t === 1) center();
      }

      const switched = view !== activeView;
      if (switched) {
        activeView = view;
        camera.fov = view === 'cockpit' ? 66 : 58;
        camera.near = view === 'cockpit' ? 0.24 : 1.5;
        camera.updateProjectionMatrix();
      }

      if (view === 'cockpit') {
        camera.position.copy(eye).applyQuaternion(attitude).add(position);
        look.setFromEuler(lookAngles.set(pitch - 0.055, yaw, 0));
        camera.quaternion.copy(attitude).multiply(look);
        return;
      }

      target.setFromEuler(angles.set(state.pitch * 0.25, -state.heading, -state.bank * 0.10));
      if (snap || switched) rig.copy(target);
      else rig.slerp(target, 1 - Math.exp(-Math.min(elapsed, 0.1) * 3.2));

      look.setFromEuler(lookAngles.set(pitch, yaw, 0));
      camera.position.set(0, 5.5, 18).applyQuaternion(look).applyQuaternion(rig).add(position);
      camera.position.y = Math.max((groundAt?.(camera.position) ?? 0) + 1.5, camera.position.y);
      const lookAhead = 5.5 * (1 + Math.cos(yaw));
      focus.set(0, 0.8, -lookAhead).applyQuaternion(rig).add(position);
      camera.up.set(0, 1, 0).applyQuaternion(rig);
      camera.lookAt(focus);
    },
  };
}
