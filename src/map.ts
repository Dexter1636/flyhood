import {
  BufferGeometry, ExtrudeGeometry, Float32BufferAttribute, Group, Mesh,
  MeshStandardMaterial, Path, PlaneGeometry, Shape, ShapeGeometry, Vector2,
} from 'three';
import { createOrientalPearl } from './oriental-pearl';
import { createJinMao, createShanghaiTower, createWorldFinancialCenter } from './lujiazui-towers';

const createLandmark = {
  'oriental-pearl': createOrientalPearl,
  'shanghai-tower': createShanghaiTower,
  'world-financial-center': createWorldFinancialCenter,
  'jin-mao': createJinMao,
};
type LandmarkId = keyof typeof createLandmark;

type Point = readonly [x: number, z: number];
type Rings = readonly (readonly Point[])[];
type Building = {
  rings: Rings;
  height: number;
  source: 'tag' | 'levels' | 'estimated';
};
type Road = {
  line: readonly Point[];
  width: number;
  bridge: boolean;
};

export type MapSample = {
  bounds: [west: number, north: number, east: number, south: number];
  landmarks: Record<LandmarkId, Point>;
  buildings: Building[];
  water: Rings[];
  green: Rings[];
  roads: Road[];
};

function polygonShape([outer, ...holes]: Rings): Shape {
  if (!outer?.length) throw new Error('Empty polygon in map sample.');
  const outline = (ring: readonly Point[]) => ring.map(([x, z]) => new Vector2(x, -z));
  const shape = new Shape(outline(outer));
  for (const hole of holes) shape.holes.push(new Path(outline(hole)));
  return shape;
}

function groundLayer(map: Group, polygons: Rings[], color: number, y: number): void {
  const material = new MeshStandardMaterial({ color, roughness: 0.92 });
  for (const rings of polygons) {
    const mesh = new Mesh(new ShapeGeometry(polygonShape(rings)), material);
    mesh.rotation.x = -Math.PI / 2;
    mesh.position.y = y;
    map.add(mesh);
  }
}

function roadLayer(map: Group, roads: Road[], bridge: boolean): void {
  const vertices: number[] = [];
  const y = bridge ? 5 : 0.26;

  for (const road of roads) {
    if (road.bridge !== bridge) continue;
    for (let i = 1; i < road.line.length; i++) {
      const start = road.line[i - 1];
      const end = road.line[i];
      if (!start || !end) continue;
      const dx = end[0] - start[0];
      const dz = end[1] - start[1];
      const length = Math.hypot(dx, dz);
      if (length === 0) continue;
      const scale = road.width / (2 * length);
      const widthX = -dz * scale;
      const widthZ = dx * scale;
      const a = [start[0] + widthX, y, start[1] + widthZ];
      const b = [start[0] - widthX, y, start[1] - widthZ];
      const c = [end[0] + widthX, y, end[1] + widthZ];
      const d = [end[0] - widthX, y, end[1] - widthZ];
      vertices.push(...a, ...c, ...b, ...b, ...c, ...d);
    }
  }

  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new Float32BufferAttribute(vertices, 3));
  geometry.computeVertexNormals();
  map.add(new Mesh(geometry, new MeshStandardMaterial({ color: bridge ? 0x9faba3 : 0xb2b5a7 })));
}

export function createMap(sample: MapSample): Group {
  const map = new Group();
  const ground = new Mesh(
    new PlaneGeometry(20_000, 20_000),
    new MeshStandardMaterial({ color: 0xa1aa93, roughness: 1 }),
  );
  ground.rotation.x = -Math.PI / 2;
  map.add(ground);
  groundLayer(map, sample.green, 0x748e69, 0.18);
  roadLayer(map, sample.roads, false);
  groundLayer(map, sample.water, 0x527d82, 0.45);
  roadLayer(map, sample.roads, true);

  const roof = new MeshStandardMaterial({ color: 0xc2c1ad, roughness: 0.95 });
  const facades = [0xadb5b0, 0x9d9d91, 0xb6afa0, 0x9caeab].map(
    color => new MeshStandardMaterial({ color, roughness: 0.9 }),
  );
  const towers = new MeshStandardMaterial({ color: 0x8ba6ad, roughness: 0.58 });
  for (const [index, building] of sample.buildings.entries()) {
    const geometry = new ExtrudeGeometry(polygonShape(building.rings), {
      depth: building.height, bevelEnabled: false,
    });
    const facade = building.height > 90 ? towers : facades[index % facades.length] ?? roof;
    const mesh = new Mesh(geometry, [roof, facade]);
    mesh.rotation.x = -Math.PI / 2;
    map.add(mesh);
  }

  for (const id of Object.keys(createLandmark) as LandmarkId[]) {
    const [x, z] = sample.landmarks[id];
    const landmark = createLandmark[id]();
    landmark.position.set(x, 0, z);
    map.add(landmark);
  }
  return map;
}
