import {
  BufferGeometry, Color, CylinderGeometry, ExtrudeGeometry, Float32BufferAttribute, Group, Mesh,
  MeshStandardMaterial, PlaneGeometry, ShapeGeometry, SphereGeometry,
} from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { createOrientalPearl } from './oriental-pearl';
import { createJinMao, createShanghaiTower, createWorldFinancialCenter } from './lujiazui-towers';
import {
  createAstorHouse, createAuroraPlaza, createBroadwayMansions, createBundBank, createBundCustoms, createChinaArtMuseum,
  createConventionCentre, createExpoArena, createGeneralPostOffice, createPeaceHotel, createPudongArtMuseum,
  type LandmarkFootprint,
} from './shanghai-landmarks';
import { polygonShape, validPoint, validPolygon, type Point, type Rings } from './map-shape';
import { addElevatedRoads, validElevatedRoads, type ElevatedRoads } from './elevated-roads';
import { createCityWater, type WaterTime } from './city-water';
import { createAirportTerminal, isTerminalFinish, type TerminalFinish } from './airport-terminal';
import { TerrainGrid } from './terrain-grid';
import { SceneMesh } from './scene-mesh';
import { destinationLandmarks } from './shanghai-destinations';
import { createAiboBuildingGeometry, isAiboFinish, type AiboFinish } from './shanghai-aibo';
import {
  createLianghuaBuildingGeometry, createLianghuaCourt, isLianghuaFinish, validLianghuaCourt,
  type LianghuaCourt, type LianghuaFinish,
} from './shanghai-lianghua';
import { createWaterfrontEdges, validWaterfront, waterfrontFinishes, type Waterfront } from './shanghai-waterfront';
import { createSkylineBuilding, isSkylineFinish, isSlopedSkyline, type SkylineFinish } from './shanghai-skyline';
import { qiantanLandmarks } from './shanghai-qiantan';
import { southstationLandmarks } from './shanghai-southstation';
import { westBundLandmarks } from './shanghai-westbund';
import {
  bundProfiles, createBundSignalTower, createBundStreet, createChenYiStatue, createPeoplesHeroesMonument,
  type BundBuilding, type BundBuildingId,
} from './bund';

const createLandmark = {
  'oriental-pearl': createOrientalPearl,
  'shanghai-tower': createShanghaiTower,
  'world-financial-center': createWorldFinancialCenter,
  'jin-mao': createJinMao,
  'china-art-museum': createChinaArtMuseum,
  'expo-arena': createExpoArena,
  'peoples-heroes-monument': createPeoplesHeroesMonument,
  'bund-signal-tower': createBundSignalTower,
  'chen-yi-statue': createChenYiStatue,
};

const createFootprintLandmark = {
  ...destinationLandmarks,
  ...qiantanLandmarks,
  ...southstationLandmarks,
  ...westBundLandmarks,
  'bund-customs': createBundCustoms,
  'bund-bank': createBundBank,
  'peace-hotel': createPeaceHotel,
  'convention-centre': createConventionCentre,
  'pudong-art-museum': createPudongArtMuseum,
  'broadway-mansions': createBroadwayMansions,
  'astor-house': createAstorHouse,
  'general-post-office': createGeneralPostOffice,
  'aurora-plaza': createAuroraPlaza,
};

type FootprintLandmarkId = keyof typeof createFootprintLandmark;
type FootprintId = FootprintLandmarkId | BundBuildingId;
type LandmarkId = keyof typeof createLandmark | FootprintId;
const bundBuildingIds = Object.keys(bundProfiles) as BundBuildingId[];
const footprintIds: FootprintId[] = [...Object.keys(createFootprintLandmark) as FootprintLandmarkId[], ...bundBuildingIds];
type Building = {
  rings: Rings;
  height: number;
  tone: 0 | 1 | 2 | 3;
  baseDm?: number;
  finish?: AiboFinish | LianghuaFinish | SkylineFinish;
  terminal?: TerminalFinish;
  terminalWalls?: Rings[];
};
type Tree = readonly [x: number, z: number, height: number, radius: number];
type TerrainPatch = {
  cells: number[];
  surfaces: Rings[];
  openings: LianghuaCourt[];
};

export type MapTile = ElevatedRoads & Waterfront & {
  landmarks: Partial<Record<LandmarkId, Point>>;
  landmarkFootprints?: Partial<Record<FootprintId, LandmarkFootprint>>;
  buildings: Building[];
  water: Rings[];
  green: Rings[];
  roads: Rings[];
  bridges: Rings[];
  pavement?: Rings[];
  airportPavement?: Rings[];
  railway?: Rings[];
  trees?: Tree[];
  terrainDm?: number[];
  terrainPatch?: TerrainPatch;
};

function validTerrainPatch(patch: TerrainPatch, heights: unknown): boolean {
  const segments = Array.isArray(heights) ? Math.sqrt(heights.length) - 1 : 0;
  return !!patch && Number.isInteger(segments) && segments > 0 &&
    Array.isArray(patch.cells) && patch.cells.length > 0 && patch.cells.every(cell =>
      Number.isSafeInteger(cell) && cell >= 0 && cell < segments ** 2) &&
    Array.isArray(patch.surfaces) && patch.surfaces.every(validPolygon) &&
    Array.isArray(patch.openings) && patch.openings.length > 0 && patch.openings.every(validLianghuaCourt);
}

export function readMapTile(value: unknown): MapTile {
  const tile = value as Partial<MapTile> | null;
  if (!tile || !tile.landmarks || typeof tile.landmarks !== 'object' ||
      !Object.values(tile.landmarks).every(validPoint) || !validElevatedRoads(tile) || !validWaterfront(tile) ||
      footprintIds.some(id => {
        if (!tile.landmarks?.[id]) return false;
        const footprint = tile.landmarkFootprints?.[id];
        return !footprint || !Number.isFinite(footprint.yaw) ||
          !Number.isFinite(footprint.facadeWidth) || footprint.facadeWidth < 1 ||
          !validPolygon(footprint.rings) ||
          ((id === 'bund-customs' || footprint.tower !== undefined) && !validPoint(footprint.tower));
      }) ||
      ![tile.water, tile.green, tile.roads, tile.bridges].every(layer => Array.isArray(layer) && layer.every(validPolygon)) ||
      ![tile.pavement, tile.airportPavement, tile.railway].every(layer =>
        layer === undefined || (Array.isArray(layer) && layer.every(validPolygon))) ||
      (tile.terrainPatch !== undefined && !validTerrainPatch(tile.terrainPatch, tile.terrainDm)) ||
      (tile.trees !== undefined && (!Array.isArray(tile.trees) || !tile.trees.every(tree =>
        Array.isArray(tree) && tree.length === 4 && tree.every(Number.isFinite) &&
        tree[2] > 0 && tree[2] <= 40 && tree[3] > 0 && tree[3] <= 15))) ||
      !Array.isArray(tile.buildings) || !tile.buildings.every(building =>
        building && validPolygon(building.rings) && Number.isFinite(building.height) && building.height > 0 &&
        Number.isInteger(building.tone) && building.tone >= 0 && building.tone <= 3 &&
        (building.baseDm === undefined || Number.isSafeInteger(building.baseDm)) &&
        (building.finish === undefined ||
          building.terminal === undefined && (isAiboFinish(building.finish) || isLianghuaFinish(building.finish) ||
            isSkylineFinish(building.finish))) &&
        (building.terminal === undefined || isTerminalFinish(building.terminal)) &&
        (building.terminalWalls === undefined || building.terminal !== undefined &&
          Array.isArray(building.terminalWalls) && building.terminalWalls.length > 0 &&
          building.terminalWalls.every(validPolygon)))) {
    throw new Error('Invalid map tile geometry.');
  }
  return tile as MapTile;
}

function addBatch(map: Group, parts: BufferGeometry[], makeMaterial: () => MeshStandardMaterial,
  rotationX = -Math.PI / 2): Mesh | undefined {
  if (parts.length === 0) return;
  const geometry = mergeGeometries(parts);
  for (const part of parts) part.dispose();
  if (!geometry) throw new Error('Incompatible geometry in map tile.');
  const mesh = new Mesh(geometry, makeMaterial());
  mesh.rotation.x = rotationX;
  map.add(mesh);
  return mesh;
}

function groundLayer(
  map: Group, polygons: Rings[], color: number, y: number, terrain?: TerrainGrid,
  makeMaterial = () => new MeshStandardMaterial({ color, roughness: 0.92 }),
): Mesh | undefined {
  const parts = polygons.map(rings => {
    const geometry = new ShapeGeometry(polygonShape(rings));
    if (!terrain) return geometry.translate(0, 0, y);
    const vertices = geometry.getAttribute('position');
    for (let index = 0; index < vertices.count; index++) {
      vertices.setZ(index, y + terrain.height(vertices.getX(index), -vertices.getY(index)));
    }
    geometry.computeVertexNormals();
    return geometry;
  });
  return addBatch(map, parts, makeMaterial);
}

const roof = new Color(0xc2c1ad);
const facades = [
  new Color(0xadb5b0), new Color(0x9d9d91), new Color(0xb6afa0), new Color(0x9caeab),
] as const;
const towerFacade = new Color(0x8ba6ad);

function coloredBuilding(building: Building, facade: Color): ExtrudeGeometry {
  const geometry = new ExtrudeGeometry(polygonShape(building.rings), {
    depth: building.height, bevelEnabled: false,
  });
  const colors = new Float32Array(geometry.getAttribute('position').count * 3);
  for (const { start, count, materialIndex } of geometry.groups) {
    const color = materialIndex === 0 ? roof : facade;
    for (let i = start; i < start + count; i++) color.toArray(colors, i * 3);
  }
  geometry.setAttribute('color', new Float32BufferAttribute(colors, 3));
  return geometry;
}

export function createGround(height = 0): Mesh {
  const ground = new Mesh(
    new PlaneGeometry(20_000, 20_000),
    new MeshStandardMaterial({ color: 0xa1aa93, roughness: 1 }),
  );
  ground.rotation.x = -Math.PI / 2;
  ground.position.y = height;
  return ground;
}

function createTerrain(grid: TerrainGrid, patch?: TerrainPatch): Mesh {
  const { segments, step } = grid;
  const vertices: number[] = [];
  const indices: number[] = [];
  const replaced = patch && new Set(patch.cells);
  for (let row = 0; row <= segments; row++) {
    for (let column = 0; column <= segments; column++) {
      vertices.push(column * step, grid.vertex(column, row), row * step);
      if (row === segments || column === segments || replaced?.has(row * segments + column)) continue;
      const nw = row * (segments + 1) + column;
      const ne = nw + 1;
      const sw = nw + segments + 1;
      const se = sw + 1;
      indices.push(nw, sw, ne, ne, sw, se);
    }
  }
  for (const rings of patch?.surfaces ?? []) {
    const shape = new ShapeGeometry(polygonShape(rings));
    const points = shape.getAttribute('position');
    const triangles = shape.getIndex()!;
    const start = vertices.length / 3;
    for (let i = 0; i < points.count; i++) {
      const x = points.getX(i), z = -points.getY(i);
      vertices.push(x, grid.height(x, z), z);
    }
    for (let i = 0; i < triangles.count; i++) indices.push(start + triangles.getX(i));
    shape.dispose();
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new Float32BufferAttribute(vertices, 3));
  geometry.setIndex(indices);
  return new Mesh(geometry, new MeshStandardMaterial({ color: 0xa1aa93, roughness: 1, flatShading: true }));
}

function createTrees(trees: readonly Tree[], terrain?: TerrainGrid): Group {
  const model = new SceneMesh();
  const foliage = [0x536f42, 0x597747, 0x64834e];
  for (const [x, z, height, radius] of trees) {
    const ground = terrain?.height(x, z) ?? 0;
    const trunk = Math.min(0.3, radius * 0.1);
    model.add(0x756658, new CylinderGeometry(trunk * 0.7, trunk, height * 0.65, 5)
      .translate(x, ground + height * 0.325, z));
    const color = foliage[Math.floor(Math.abs(x + z)) % foliage.length]!;
    model.add(color, new SphereGeometry(1, 7, 5).scale(radius, height * 0.31, radius * 0.9)
      .translate(x, ground + height * 0.69, z));
  }
  return model.build();
}

export function createMapTile(tile: MapTile, terrain?: TerrainGrid, waterTime?: WaterTime,
  landmarkModels?: (Group | Mesh)[], bridgeModels?: (Group | Mesh)[]): Group {
  const map = new Group();
  if (terrain) map.add(createTerrain(terrain, tile.terrainPatch));
  groundLayer(map, tile.green, 0x748e69, 0.18, terrain);
  groundLayer(map, tile.roads, 0xb2b5a7, 0.26, terrain);
  if (tile.pavement) groundLayer(map, tile.pavement, 0x707976, 0.38, terrain);
  if (tile.airportPavement) groundLayer(map, tile.airportPavement, 0x868987, 0.04, terrain,
    () => new MeshStandardMaterial({
      color: 0x868987, roughness: 0.92, polygonOffset: true, polygonOffsetFactor: -0.5, polygonOffsetUnits: -2,
    }));
  if (tile.railway) groundLayer(map, tile.railway, 0x555959, 0.33, terrain);
  groundLayer(map, tile.water, 0x527d82, 0.45, terrain, waterTime && (() => createCityWater(waterTime)));
  const bridges = groundLayer(map, tile.bridges, 0x9faba3, 5, terrain);
  if (bridges) bridgeModels?.push(bridges);
  addElevatedRoads(map, tile, terrain, bridgeModels);
  if (tile.waterfrontDecks) {
    for (const [style, { color, rise }] of Object.entries(waterfrontFinishes)) {
      const polygons = tile.waterfrontDecks[style as keyof typeof waterfrontFinishes];
      if (!polygons) continue;
      const deck = groundLayer(map, polygons, color, rise, style === 'walkway' ? undefined : terrain);
      if (style === 'walkway' && deck) bridgeModels?.push(deck);
    }
  }
  if (tile.waterfrontShores || tile.waterfrontSupports || tile.waterfrontLinks) map.add(createWaterfrontEdges(tile, terrain, bridgeModels));
  if (tile.trees?.length) map.add(createTrees(tile.trees, terrain));

  const low: BufferGeometry[] = [];
  const tall: BufferGeometry[] = [];
  const openings = tile.terrainPatch?.openings ?? [];
  const detailed = openings.map(opening => createLianghuaCourt(opening,
    (x, z) => terrain?.height(x, z) ?? 0));
  const skyline: BufferGeometry[] = [];
  const skylineMaterial = () => new MeshStandardMaterial({ vertexColors: true, roughness: 0.68 });
  for (const building of tile.buildings) {
    const { rings, height, finish } = building;
    const base = (building.baseDm ?? 0) / 10;
    if (isSkylineFinish(finish)) {
      const geometry = createSkylineBuilding(rings, height, base, finish);
      if (landmarkModels && isSlopedSkyline(finish)) {
        const tower = new Mesh(geometry, skylineMaterial());
        map.add(tower);
        landmarkModels.push(tower);
      } else {
        skyline.push(geometry);
      }
      continue;
    }
    if (finish !== undefined) {
      detailed.push(isAiboFinish(finish) ? createAiboBuildingGeometry(rings, height, base, finish)
        : createLianghuaBuildingGeometry(rings, height, base, finish));
      continue;
    }
    if (building.terminal !== undefined) {
      map.add(createAirportTerminal(building.rings, (building.baseDm ?? 0) / 10, building.height,
        building.terminal, building.terminalWalls));
      continue;
    }
    const isTall = building.height > 90;
    const geometry = coloredBuilding(building, isTall ? towerFacade : facades[building.tone]);
    if (building.baseDm) geometry.translate(0, 0, building.baseDm / 10);
    (isTall ? tall : low).push(geometry);
  }
  addBatch(map, low, () => new MeshStandardMaterial({ vertexColors: true, roughness: 0.9 }));
  addBatch(map, tall, () => new MeshStandardMaterial({ vertexColors: true, roughness: 0.58 }));
  addBatch(map, skyline, skylineMaterial, 0);
  addBatch(map, detailed, () => new MeshStandardMaterial({ vertexColors: true, roughness: 0.88 }), 0);

  function place(landmark: Group | Mesh, point: Point) {
    landmark.position.set(point[0], terrain?.height(...point) ?? 0, point[1]);
    map.add(landmark);
    landmarkModels?.push(landmark);
  }
  for (const id of Object.keys(createLandmark) as (keyof typeof createLandmark)[]) {
    const point = tile.landmarks[id];
    if (point) place(createLandmark[id](), point);
  }
  for (const id of Object.keys(createFootprintLandmark) as FootprintLandmarkId[]) {
    const point = tile.landmarks[id];
    const footprint = tile.landmarkFootprints?.[id];
    if (!point || !footprint) continue;
    const landmark = createFootprintLandmark[id](footprint);
    landmark.rotation.y = footprint.yaw;
    place(landmark, point);
  }
  const bund: BundBuilding[] = [];
  for (const id of bundBuildingIds) {
    const location = tile.landmarks[id];
    const footprint = tile.landmarkFootprints?.[id];
    if (location && footprint) bund.push({ id, location, footprint, elevation: terrain?.height(...location) ?? 0 });
  }
  if (bund.length) {
    const street = createBundStreet(bund);
    map.add(street);
    landmarkModels?.push(street);
  }
  return map;
}
