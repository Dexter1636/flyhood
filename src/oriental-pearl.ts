import {
  BoxGeometry, Color, CylinderGeometry, Float32BufferAttribute, Group, Matrix4, Mesh, MeshStandardMaterial, Quaternion, SphereGeometry, Vector3,
} from 'three';
import { VertexColorMesh } from './scene-mesh.ts';
import { pearlLattice, towerGlazing } from './tower-glazing.ts';

export function createOrientalPearl(): Group {
  const tower = new Group();
  const concrete = 0xa8aaad, trim = 0xbec4ca, steel = 0x929ea9, dark = 0x42515e;
  const rose = 0xae4879;
  const structure = new VertexColorMesh();
  const glass = new MeshStandardMaterial({ vertexColors: true, roughness: 0.35, map: pearlLattice() });

  function drum(y: number, height: number, radius: number, finish: number, topRadius = radius, sides = 32) {
    structure.add(finish, new CylinderGeometry(topRadius, radius, height, sides).translate(0, y, 0));
  }

  function column(start: Vector3, end: Vector3, radius: number, topRadius: number, finish = concrete) {
    const axis = end.clone().sub(start);
    const rotation = new Quaternion().setFromUnitVectors(new Vector3(0, 1, 0), axis.clone().normalize());
    const middle = start.clone().lerp(end, 0.5);
    structure.add(finish, new CylinderGeometry(topRadius, radius, axis.length(), 16)
      .applyMatrix4(new Matrix4().makeRotationFromQuaternion(rotation)).translate(middle.x, middle.y, middle.z));
  }

  function sphere(y: number, radius: number, panels: number, glassRange: readonly [number, number],
    bands: readonly (readonly [number, number, number])[]) {
    const geometry = new SphereGeometry(radius, 48, 28);
    const vertices = geometry.getAttribute('position');
    const uv = geometry.getAttribute('uv');
    const colors: number[] = [];
    const cladding = new Color(0xafb8c2), pink = new Color(rose), reflection = new Color(0xc66c98);
    const [glassBottom, glassTop] = glassRange;
    for (let index = 0; index < vertices.count; index++) {
      const latitude = vertices.getY(index) / radius;
      // Each globe has its own latitude limits for the rose glazing and silver shell.
      const distanceOutsideGlass = Math.max(glassBottom - latitude, latitude - glassTop, 0);
      const silver = Math.min(1, distanceOutsideGlass / 0.1);
      const angle = 2 * Math.PI * uv.getX(index);
      const shell = pink.clone().lerp(reflection, 0.23 + 0.10 * Math.cos(angle * 3));
      shell.lerp(cladding, silver);
      colors.push(shell.r, shell.g, shell.b);
      uv.setXY(index, uv.getX(index) * panels, uv.getY(index) * panels / 1.5);
    }
    geometry.setAttribute('color', new Float32BufferAttribute(colors, 3));
    const globe = new Mesh(geometry, glass);
    globe.position.y = y;
    tower.add(globe);
    for (const [offset, height, finish] of bands) {
      const edge = (dy: number) => Math.sqrt(radius ** 2 - dy ** 2) + 0.6;
      drum(y + offset, height, edge(offset - height / 2), finish, edge(offset + height / 2), 48);
    }
  }

  drum(0.65, 1.3, 39, concrete);
  drum(8.65, 1.7, 38, trim, 36);
  drum(11.4, 4.1, 36, concrete, 29);
  const lobby = new CylinderGeometry(35.6, 36.7, 6.5, 48);
  const uv = lobby.getAttribute('uv');
  for (let index = 0; index < uv.count; index++) uv.setXY(index, uv.getX(index) * 23, uv.getY(index) * 0.56);
  tower.add(new Mesh(lobby.translate(0, 4.55, 0), towerGlazing({
    color: 0x547480, column: 238, sill: 228, spandrel: 183, variation: 21, roughness: 0.53,
  })));
  for (let i = 0; i < 3; i++) {
    const angle = (i / 3) * Math.PI * 2;
    const axis = new Vector3(Math.cos(angle), 0, Math.sin(angle));
    const shaft = axis.clone().multiplyScalar(10);
    column(shaft, shaft.clone().setY(270), 5.25, 4.65);
    const foot = axis.clone().multiplyScalar(52);
    const joint = foot.clone().lerp(shaft.clone().setY(88), 0.44);
    column(foot, joint, 5.8, 5.65);
    column(joint, shaft.clone().setY(88), 5.65, 5.15);
    structure.add(steel, new SphereGeometry(6.7, 16, 12).translate(joint.x, joint.y, joint.z));
    column(joint, shaft.clone().setY(17), 3.4, 3.3);
    column(foot, foot.clone().setY(4.4), 7.2, 6.3);
  }

  sphere(93, 25, 17, [-0.30, 0.37], [[-1.2, 2.6, dark], [0.3, 0.56, trim], [11, 0.55, steel], [-10.5, 0.66, steel]]);
  for (const y of [123, 145, 168, 192, 215, 237]) {
    drum(y - 2, 3.2, 3.4, dark, 7.2, 18);
    drum(y, 2.5, 7.2, rose, 7.2, 24);
    drum(y + 1.46, 0.55, 7.35, trim, 7, 24);
  }
  sphere(275, 22.5, 16, [-0.42, 0.88], [[-11.4, 2.3, dark], [-12.8, 0.55, trim], [-9.8, 0.9, trim], [18.6, 0.65, steel]]);

  drum(308, 27, 6.7, concrete, 4.35, 18);
  drum(332, 23, 4.65, dark, 4.1, 16);
  for (const y of [321, 328, 336, 343]) drum(y, 0.88, 4.95, steel, 4.8, 20);
  sphere(352, 8, 9, [-0.27, 0.22], [[1.75, 1.4, dark], [2.62, 0.38, steel]]);
  drum(361, 6, 4.2, steel, 3.1, 16);
  for (let low = 364; low < 468; low += 8) {
    const high = Math.min(468, low + 8);
    const radius = (height: number) => {
      if (height < 400) return 3.05 - (height - 364) * 0.029;
      if (height < 433) return 1.62 - (height - 400) * 0.012;
      return 0.86 - (height - 433) * 0.013;
    };
    const finish = low >= 436 ? trim : low % 16 === 4 ? 0x786b6c : 0x68717a;
    drum((low + high) / 2, high - low, radius(low), finish, radius(high - 0.001), 12);
  }
  for (const [y, radius] of [[364, 4.5], [399.5, 2.85], [432.5, 1.8], [452, 1.1]] as const) {
    structure.add(steel, new CylinderGeometry(radius, radius * 0.8, 1.25, 16).translate(0, y, 0));
    for (let i = 0; i < 4; i++) {
      const angle = i * Math.PI / 2;
      structure.add(0xb04b50, new BoxGeometry(0.38, 0.48, 0.38)
        .translate(radius * Math.sin(angle), y + 0.85, radius * Math.cos(angle)));
    }
  }
  tower.add(new Mesh(structure.build(), new MeshStandardMaterial({ vertexColors: true, roughness: 0.68 })));
  return tower;
}
