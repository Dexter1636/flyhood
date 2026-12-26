import { BoxGeometry, CylinderGeometry, Group, Mesh, MeshStandardMaterial, SphereGeometry, Vector3 } from 'three';
import { createInstruments } from './instruments';

export function createCockpit() {
  const cockpit = new Group();
  const trim = new MeshStandardMaterial({ color: 0x303934, roughness: 0.82 });
  const panel = new MeshStandardMaterial({ color: 0x263b3a, roughness: 0.88 });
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
  fascia.position.set(0, 0.302, -1.92);
  fascia.rotation.x = -0.18;
  fascia.add(new Mesh(new BoxGeometry(1.54, 0.58, 0.13), panel));
  cockpit.add(fascia);

  for (const side of [-1, 1]) {
    // Windshield posts frame the panel and leave the runway open through the middle.
    const bottom = new Vector3(side * 0.77, 0.59, -1.95);
    const top = new Vector3(side * 0.74, 1.15, -0.84);
    const direction = top.clone().sub(bottom);
    const post = new Mesh(new CylinderGeometry(0.025, 0.037, direction.length(), 10), trim);
    post.quaternion.setFromUnitVectors(new Vector3(0, 1, 0), direction.normalize());
    post.position.copy(bottom).lerp(top, 0.5);
    cockpit.add(post);
  }

  return { cockpit, update: createInstruments(fascia) };
}
