import { BoxGeometry, CylinderGeometry, Group, Mesh, MeshStandardMaterial, SphereGeometry, Vector3 } from 'three';
import { createInstruments } from './instruments';

export function createCockpit() {
  const cockpit = new Group();
  const trim = new MeshStandardMaterial({ color: 0x303934, roughness: 0.82 });
  const panel = new MeshStandardMaterial({ color: 0x263b3a, roughness: 0.88 });
  const lining = new MeshStandardMaterial({ color: 0x36423d, roughness: 0.92 });
  const cowling = new MeshStandardMaterial({ color: 0x246864, roughness: 0.54 });

  const nose = new Mesh(new SphereGeometry(1, 24, 16), cowling);
  nose.position.set(0, 0.18, -2.69);
  nose.scale.set(0.49, 0.36, 0.69);
  cockpit.add(nose);

  const dash = new Mesh(new SphereGeometry(1, 32, 16), trim);
  dash.position.set(0, 0.595, -2.08);
  dash.scale.set(0.80, 0.036, 0.30);
  const glareShield = new Mesh(new BoxGeometry(1.49, 0.021, 0.23), trim);
  glareShield.position.set(0, 0.579, -2.01);
  cockpit.add(dash, glareShield);

  const fascia = new Group();
  fascia.position.set(0, 0.391, -1.92);
  fascia.rotation.x = -0.18;
  const lowerPanel = new Mesh(new BoxGeometry(1.5, 0.25, 0.125), trim);
  lowerPanel.position.y = -0.295;
  fascia.add(new Mesh(new BoxGeometry(1.54, 0.35, 0.13), panel), lowerPanel);
  cockpit.add(fascia);

  // Overlap the floor with the doors and both end panels so low sightlines
  // stay inside the cabin even when the pilot looks down and to the side.
  const floor = new Mesh(new BoxGeometry(1.54, 0.07, 2.26), lining);
  floor.position.set(0, -0.16, -0.86);
  const mat = new Mesh(new BoxGeometry(1.24, 0.014, 1.8), trim);
  mat.position.set(0, -0.12, -0.86);
  const footwell = new Mesh(new BoxGeometry(1.52, 0.24, 0.14), panel);
  footwell.position.set(0, -0.066, -1.90);
  const aftPanel = new Mesh(new BoxGeometry(1.54, 0.64, 0.07), lining);
  aftPanel.position.set(0, 0.175, 0.246);
  cockpit.add(floor, mat, footwell, aftPanel);

  for (const side of [-1, 1]) {
    // Windshield posts frame the panel and leave the runway open through the middle.
    const bottom = new Vector3(side * 0.77, 0.59, -1.95);
    const top = new Vector3(side * 0.74, 1.15, -0.84);
    const direction = top.clone().sub(bottom);
    const post = new Mesh(new CylinderGeometry(0.025, 0.037, direction.length(), 10), trim);
    post.quaternion.setFromUnitVectors(new Vector3(0, 1, 0), direction.normalize());
    post.position.copy(bottom).lerp(top, 0.5);
    const door = new Mesh(new BoxGeometry(0.052, 0.56, 2.19), lining);
    door.position.set(side * 0.747, 0.14, -0.85);
    const sill = new Mesh(new BoxGeometry(0.077, 0.044, 2.19), trim);
    sill.position.set(side * 0.739, 0.419, -0.85);
    const rearPost = new Mesh(new BoxGeometry(0.047, 0.76, 0.053), trim);
    rearPost.position.set(side * 0.744, 0.79, 0.23);
    const header = new Mesh(new BoxGeometry(0.047, 0.044, 1.11), trim);
    header.position.set(side * 0.742, 1.149, -0.30);
    const armrest = new Mesh(new BoxGeometry(0.074, 0.046, 0.51), panel);
    armrest.position.set(side * 0.706, 0.226, -0.53);
    cockpit.add(post, door, sill, rearPost, header, armrest);
  }

  return { cockpit, update: createInstruments(fascia) };
}
