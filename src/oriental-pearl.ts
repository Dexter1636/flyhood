import {
  CylinderGeometry, Group, Mesh, MeshStandardMaterial, SphereGeometry, Vector3,
} from 'three';

export function createOrientalPearl(): Group {
  const tower = new Group();
  const concrete = new MeshStandardMaterial({ color: 0xb8b6a9, roughness: 0.9 });
  const pearl = new MeshStandardMaterial({ color: 0xa73e58, roughness: 0.45 });
  const belt = new MeshStandardMaterial({ color: 0xd0a69a, roughness: 0.55 });

  function column(start: Vector3, end: Vector3, radius: number, topRadius = radius) {
    const member = new Mesh(
      new CylinderGeometry(topRadius, radius, start.distanceTo(end), 12), concrete,
    );
    member.position.copy(start).lerp(end, 0.5);
    member.quaternion.setFromUnitVectors(new Vector3(0, 1, 0), end.clone().sub(start).normalize());
    tower.add(member);
  }

  function sphere(y: number, radius: number) {
    const globe = new Mesh(new SphereGeometry(radius, 24, 16), pearl);
    globe.position.y = y;
    const band = new Mesh(new CylinderGeometry(radius * 1.007, radius * 1.007, 3, 24), belt);
    band.position.y = y;
    tower.add(globe, band);
  }

  column(new Vector3(0, 0, 0), new Vector3(0, 12, 0), 39, 29);
  for (let i = 0; i < 3; i++) {
    const angle = (i / 3) * Math.PI * 2;
    const axis = new Vector3(Math.cos(angle), 0, Math.sin(angle));
    const shaft = axis.clone().multiplyScalar(10);
    column(shaft, shaft.clone().setY(270), 4.8, 3.7);
    column(axis.clone().multiplyScalar(52), shaft.clone().setY(105), 5.4);
  }
  column(new Vector3(0, 270, 0), new Vector3(0, 350, 0), 6.5, 4);
  sphere(93, 25);
  sphere(268, 22.5);
  sphere(350, 8);
  column(new Vector3(0, 354, 0), new Vector3(0, 405, 0), 3.2, 1.6);
  column(new Vector3(0, 405, 0), new Vector3(0, 468, 0), 1.6, 0.5);
  return tower;
}
