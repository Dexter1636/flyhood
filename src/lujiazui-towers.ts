import {
  BoxGeometry, BufferGeometry, Color, CylinderGeometry, ExtrudeGeometry,
  Float32BufferAttribute, Group, Mesh, MeshStandardMaterial, Path, Shape, Vector2,
} from 'three';
import { VertexColorMesh } from './scene-mesh.ts';

export function createShanghaiTower(): Mesh {
  const section = new Shape();
  section.moveTo(0, -1);
  section.bezierCurveTo(0.48, -1, 1.03, 0.12, 0.86, 0.49);
  section.bezierCurveTo(0.64, 0.94, -0.64, 0.94, -0.86, 0.49);
  section.bezierCurveTo(-1.03, 0.12, -0.48, -1, 0, -1);

  const points = section.getSpacedPoints(36).slice(0, -1);
  const sides = points.length;
  const lobbyBands = [0.65, 4.4, 8.8, 13.2, 17.6, 21.8];
  const lobbyLevels = [0, ...lobbyBands.flatMap(top => [top - 0.38, top - 0.30, top, top + 0.08])];
  const towerLevels = Array.from({ length: 47 }, (_, floor) => (floor + 2) * 632 / 48);
  const levels = [...lobbyLevels, ...towerLevels];
  const positions: number[] = [];
  const colors: number[] = [];
  const triangles: number[] = [];
  const glass = new Color(0x739da9);
  const lightGlass = new Color(0xb0c5c6);
  const lobbyGlass = new Color(0x4b747f);
  const lobbyTrim = new Color(0xb0bfbd);

  for (const [floor, height] of levels.entries()) {
    const t = height / 632;
    const lobby = floor < lobbyLevels.length;
    const radius = 47 * (1 - 0.39 * t);
    const rotation = Math.PI / 8 - (2 * Math.PI / 3) * t;
    const crown = Math.max(0, (t - 0.94) / 0.06);
    for (const [side, point] of points.entries()) {
      const x = radius * (point.x * Math.cos(rotation) - point.y * Math.sin(rotation));
      const z = radius * (point.x * Math.sin(rotation) + point.y * Math.cos(rotation));
      positions.push(x, height - crown * (point.y + 1) * 13, z);

      // A pale strip follows the rotating skin. The wider cross bands suggest mechanical floors.
      const seam = side === 0 || side === 1 || side === sides - 1;
      const belt = (floor - lobbyLevels.length + 2) % 6 === 0;
      const lintel = floor % 4 === 2 || floor % 4 === 3;
      const color = lobby
        ? lobbyGlass.clone().lerp(lobbyTrim, lintel ? 0.82 : side % 3 === 0 ? 0.35 : 0.07)
        : glass.clone().lerp(lightGlass, seam ? 0.68 : belt ? 0.34 : 0.08);
      colors.push(color.r, color.g, color.b);

      if (floor < levels.length - 1) {
        const bottom = floor * sides + side;
        const next = floor * sides + (side + 1) % sides;
        triangles.push(bottom, bottom + sides, next, next, bottom + sides, next + sides);
      }
    }
  }
  const cap = positions.length / 3;
  positions.push(0, 619, 0);
  colors.push(lightGlass.r, lightGlass.g, lightGlass.b);
  const roof = (levels.length - 1) * sides;
  for (let side = 0; side < sides; side++) {
    triangles.push(cap, roof + (side + 1) % sides, roof + side);
  }

  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new Float32BufferAttribute(positions, 3));
  geometry.setAttribute('color', new Float32BufferAttribute(colors, 3));
  geometry.setIndex(triangles);
  geometry.computeVertexNormals();
  return new Mesh(geometry, new MeshStandardMaterial({ vertexColors: true, roughness: 0.52 }));
}

export function createWorldFinancialCenter(): Mesh {
  const facade = new Shape([
    new Vector2(-30, 0), new Vector2(30, 0), new Vector2(29, 358),
    new Vector2(25, 492), new Vector2(-25, 492), new Vector2(-29, 358),
  ]);
  facade.holes.push(new Path([
    new Vector2(-13.5, 426), new Vector2(-20.5, 472),
    new Vector2(20.5, 472), new Vector2(13.5, 426),
  ]));

  // Keep the actual opening in the mesh while the perpendicular faces taper toward the roof.
  const geometry = new ExtrudeGeometry(facade, { depth: 1, bevelEnabled: false });
  const positions = geometry.getAttribute('position');
  for (let index = 0; index < positions.count; index++) {
    const heightRatio = positions.getY(index) / 492;
    const depth = 60 * (1 - 0.78 * heightRatio ** 1.7);
    positions.setZ(index, depth * (positions.getZ(index) - 0.5));
  }
  geometry.computeVertexNormals();

  const tower = new Mesh(geometry, [
    new MeshStandardMaterial({ color: 0x68869a, roughness: 0.5 }),
    new MeshStandardMaterial({ color: 0x9db0b7, roughness: 0.6 }),
  ]);
  tower.rotation.y = -Math.PI / 4;
  return tower;
}

export function createJinMao(): Group {
  const tower = new Group();
  tower.rotation.y = Math.PI / 4;
  const stone = new MeshStandardMaterial({ color: 0xb1a28b, roughness: 0.75 });
  const glazing = new MeshStandardMaterial({ color: 0x75838a, roughness: 0.56 });
  const crown = new MeshStandardMaterial({ color: 0xbabdb2, roughness: 0.59 });
  const tiers = [
    [85, 59], [148, 52], [203, 46], [250, 40],
    [292, 34], [328, 29], [358, 24], [377, 19],
  ] as const;
  const corners = [[-1, -1], [-1, 1], [1, -1], [1, 1]] as const;

  function box(width: number, bottom: number, top: number, material: MeshStandardMaterial) {
    const mesh = new Mesh(new BoxGeometry(width, top - bottom, width), material);
    mesh.position.y = (top + bottom) / 2;
    tower.add(mesh);
  }

  box(77, 0, 0.75, stone);
  box(75.8, 0.75, 13.6, glazing);
  box(77, 13.6, 15, stone);
  const facade = new VertexColorMesh();
  for (let side = 0; side < 4; side++) {
    const angle = side * Math.PI / 2;
    for (let bay = -5; bay <= 5; bay++) {
      facade.add(0xb1a28b, new BoxGeometry(1.35, 12.85, 1.1).translate(bay * 7.1, 7.175, 37.94).rotateY(angle));
    }
    facade.add(0xb1a28b, new BoxGeometry(75.8, 0.52, 0.58).translate(0, 6.1, 38).rotateY(angle));
  }
  tower.add(new Mesh(facade.build(), new MeshStandardMaterial({ vertexColors: true, roughness: 0.75 })));
  let bottom = 0;
  for (const [top, width] of tiers) {
    box(width, bottom, top, glazing);
    box(width + 3.6, top - 4.5, top, stone);
    // Pale corner uprights break up the tower faces and continue through each setback.
    const columnGeometry = new BoxGeometry(2.8, top - bottom, 2.8);
    const corner = width / 2 - 1.3;
    for (const [x, z] of corners) {
      const column = new Mesh(columnGeometry, stone);
      column.position.set(x * corner, (top + bottom) / 2, z * corner);
      tower.add(column);
    }
    bottom = top;
  }

  box(15, 377, 385, crown);
  box(11, 385, 391, crown);
  const spire = new Mesh(new CylinderGeometry(0.65, 5.7, 29.5, 8), crown);
  spire.position.y = 405.75;
  tower.add(spire);
  return tower;
}
