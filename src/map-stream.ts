import { BufferGeometry, Group, Material, Mesh } from 'three';
import { createMapTile, readMapTile, type MapTile } from './map';
import { distanceToTile, readMapIndex, type TileEntry, type TileGrid } from './map-index';
import { TerrainGrid, type Position } from './terrain-grid';
import { terminalPrisms, type Airport } from './airport';
import type { Rings } from './map-shape';
import { containsPoint, insideRing } from './point-in-polygon';
import type { WaterTime } from './city-water';
import { GroundObstacles } from './obstacle-contact';
import type { MapReader } from './city-download';
import { offlineMapReader } from './offline-release';
import { qiantanComplexPrisms, qiantanObstacleHeights } from './shanghai-qiantan';
import { southstationGroundFootprints } from './shanghai-southstation';
import { westBundObstacleHeights } from './shanghai-westbund';

const defaultLoadRadius = 1350;
const retainMargin = 400;
const concurrency = 2;
const landmarkObstacleHeights: Readonly<Record<string, number | undefined>> = {
  ...qiantanObstacleHeights, ...westBundObstacleHeights,
};
type Tile = {
  group: Group;
  terrain?: TerrainGrid;
  openings?: NonNullable<MapTile['terrainPatch']>['openings'];
  surfaces: Pick<MapTile, 'water' | 'airportPavement'>;
  releaseObstacles?: () => void;
};
type MapOptions = { loadRadius?: number; waterTime?: WaterTime; groundCollision?: boolean; read?: MapReader };

function releaseTile(tile: Group): void {
  const geometries = new Set<BufferGeometry>();
  const materials = new Set<Material>();
  tile.traverse(object => {
    if (!(object instanceof Mesh)) return;
    geometries.add(object.geometry);
    for (const material of [object.material].flat()) materials.add(material);
  });
  tile.removeFromParent();
  for (const geometry of geometries) geometry.dispose();
  for (const material of materials) material.dispose();
}

export class MapStream {
  readonly group = new Group();
  private readonly loaded = new Map<string, Tile>();
  private readonly pending = new Map<string, AbortController>();
  private readonly failed = new Set<string>();
  private loadingPeak = 0;
  private loads = 0;
  private releases = 0;
  private activeFailures: string[] = [];
  private activeMissing = 0;
  private nearestId = '';

  private constructor(
    readonly readResource: MapReader,
    private readonly entries: TileEntry[],
    private readonly grid: TileGrid | undefined,
    private readonly loadRadius: number,
    readonly airports: ReadonlyMap<string, Airport>,
    readonly groundObstacles: GroundObstacles | undefined,
    private readonly waterTime?: WaterTime,
  ) {}

  static async open(base: URL, { loadRadius = defaultLoadRadius, waterTime, groundCollision,
    read = import.meta.env.MODE === 'offline' ? offlineMapReader(base)
      : (name, signal) => fetch(new URL(name, base), { signal }),
  }: MapOptions = {}): Promise<MapStream> {
    const response = await read('index.json');
    if (!response.ok) throw new Error(`Map index request failed (${response.status}).`);
    const { tiles, grid, airports } = readMapIndex(await response.json());
    return new MapStream(read, tiles, grid, loadRadius, airports, groundCollision ? new GroundObstacles() : undefined, waterTime);
  }

  get bounds() {
    return this.grid?.bounds;
  }

  update(eye: Position, focus?: Position): void {
    const retainRadius = this.loadRadius + retainMargin;
    const candidates = this.grid
      ? [...new Set([...this.grid.nearby(eye, retainRadius), ...(focus ? this.grid.nearby(focus, retainRadius) : [])])]
      : this.entries;
    const ranked = candidates.map(tile => {
      const eyeDistance = distanceToTile(tile, eye);
      const distance = focus ? Math.min(eyeDistance, distanceToTile(tile, focus)) : eyeDistance;
      return { tile, distance, eyeDistance };
    }).sort((a, b) => a.distance - b.distance || a.eyeDistance - b.eyeDistance);
    this.nearestId = (this.grid ? this.grid.at(eye) : ranked[0]?.tile)?.id ?? '';
    this.activeFailures = [];
    this.activeMissing = 0;

    const retained = new Set(ranked.filter(({ distance }) => distance <= retainRadius).map(({ tile }) => tile.id));
    for (const [id, pending] of this.pending) if (!retained.has(id)) pending.abort();
    for (const id of this.loaded.keys()) if (!retained.has(id)) this.release(id);
    for (const { tile, distance } of ranked) {
      const { id } = tile;
      if (distance > this.loadRadius || this.loaded.has(id)) continue;
      if (this.failed.has(id)) {
        this.activeFailures.push(id);
      } else {
        this.activeMissing++;
        if (!this.pending.has(id) && this.pending.size < concurrency) void this.load(tile);
      }
    }
  }

  get loadedCount(): number {
    return this.loaded.size;
  }

  get ready(): boolean {
    return this.loaded.has(this.nearestId);
  }

  get outside(): boolean {
    return this.grid !== undefined && this.nearestId === '';
  }

  get backdropHeight(): number {
    return this.grid ? this.grid.minimumHeight - 0.5 : 0;
  }

  terrainAt(point: Position): number | undefined {
    const entry = this.grid?.at(point);
    if (!entry) return undefined;
    const [west, north] = entry.bounds;
    const tile = this.loaded.get(entry.id);
    const x = point.x - west, z = point.z - north;
    const opening = tile?.openings?.find(({ outline }) => insideRing(outline, x, z));
    return opening ? opening.floorDm / 10 : tile?.terrain?.height(x, z);
  }

  get terrainStep(): number {
    if (!this.grid) throw new Error('Flight requires a terrain grid.');
    return this.grid.tileMetres / this.grid.segments;
  }

  surfaceIncludes(x: number, z: number, kind: 'water' | 'airportPavement'): boolean {
    const entry = this.grid?.at({ x, z });
    if (!entry) return false;
    const [west, north] = entry.bounds;
    return this.loaded.get(entry.id)?.surfaces[kind]?.some(rings => containsPoint(rings, x - west, z - north)) ?? false;
  }

  visitWater(point: Position, radius: number, visit: (west: number, north: number, polygons: readonly Rings[]) => void): void {
    for (const entry of this.grid?.nearby(point, radius) ?? []) {
      const tile = this.loaded.get(entry.id);
      if (tile?.surfaces.water.length) visit(entry.bounds[0], entry.bounds[1], tile.surfaces.water);
    }
  }

  outsideTerrain(point: Position): boolean {
    return !this.grid?.at(point);
  }

  coversTerrain(from: Position, to: Position): boolean {
    return this.grid?.coversSegment(from, to, id => this.loaded.get(id)?.terrain !== undefined) ?? false;
  }

  get missing(): number {
    return this.activeMissing;
  }

  get failures(): readonly string[] {
    return this.activeFailures;
  }

  retry(): void {
    this.failed.clear();
  }

  reset(): void {
    for (const pending of this.pending.values()) pending.abort();
    for (const id of this.loaded.keys()) this.release(id);
    this.failed.clear();
    this.activeFailures = [];
    this.activeMissing = 0;
  }

  diagnostics() {
    return {
      tiles: [...this.loaded.keys()].sort(),
      pending: this.pending.size,
      peakPending: this.loadingPeak,
      failed: [...this.failed].sort(),
      loads: this.loads,
      releases: this.releases,
    };
  }

  private release(id: string): void {
    const tile = this.loaded.get(id);
    if (!tile) return;
    tile.releaseObstacles?.();
    releaseTile(tile.group);
    this.loaded.delete(id);
    this.releases++;
  }

  private async load({ id, bounds }: TileEntry): Promise<void> {
    const request = new AbortController();
    this.pending.set(id, request);
    this.loadingPeak = Math.max(this.loadingPeak, this.pending.size);
    try {
      const response = await this.readResource(`${id}.tile`, request.signal);
      if (!response.ok || !response.body) throw new Error(`Tile ${id} request failed (${response.status}).`);
      const decoded = response.body.pipeThrough(new DecompressionStream('gzip'));
      const value: unknown = await new Response(decoded).json();
      if (request.signal.aborted) return;
      const tile = readMapTile(value);
      const terrain = this.grid && new TerrainGrid(this.grid.tileMetres, this.grid.segments, tile.terrainDm);
      const group = createMapTile(tile, terrain, this.waterTime);
      if (terrain) group.position.set(bounds[0], 0, bounds[1]);
      const releaseObstacles = this.groundObstacles?.add(groundPrisms(tile, terrain), bounds[0], bounds[1]);
      this.group.add(group);
      this.loaded.set(id, { group, terrain, openings: tile.terrainPatch?.openings,
        surfaces: { water: tile.water, airportPavement: tile.airportPavement }, releaseObstacles });
      this.loads++;
    } catch {
      if (!request.signal.aborted) this.failed.add(id);
    } finally {
      this.pending.delete(id);
    }
  }
}

function groundPrisms(tile: MapTile, terrain: TerrainGrid | undefined) {
  const prisms = tile.buildings.flatMap(({ rings, height, terminalWalls, baseDm = 0 }) =>
    terminalPrisms({ rings, walls: terminalWalls, base: baseDm / 10, roof: baseDm / 10 + height }));
  for (const { outline } of tile.terrainPatch?.openings ?? []) {
    // Aircraft cannot roll through the guardrails or down the pedestrian stairways.
    const levels = outline.map(p => terrain?.height(...p) ?? 0);
    prisms.push({ rings: [outline], base: Math.min(...levels) - 0.12, roof: Math.max(...levels) + 1.04 });
  }
  for (const key of Object.keys(tile.landmarkFootprints ?? {}) as (keyof NonNullable<MapTile['landmarkFootprints']>)[]) {
    // Platform canopies have open sides and are passable at ground level.
    if (key === 'hongqiao-canopy-north' || key === 'hongqiao-canopy-south' ||
        key === 'south-station-canopy-north' || key === 'south-station-canopy-south') continue;
    const footprint = tile.landmarkFootprints?.[key];
    const anchor = tile.landmarks[key];
    if (!anchor || !footprint) continue;
    const [x, z] = anchor;
    const cos = Math.cos(footprint.yaw), sin = Math.sin(footprint.yaw);
    const elevation = terrain?.height(x, z) ?? 0;
    const wallHeight = landmarkObstacleHeights[key] ?? 8;
    const walls = key === 'shanghai-south-station' ? southstationGroundFootprints(footprint) : [footprint.rings];
    const pieces = qiantanComplexPrisms(key, footprint) ?? walls.map(rings => ({ rings, base: 0, roof: wallHeight }));
    for (const piece of pieces) {
      const rings = piece.rings.map(ring => ring.map(([px, pz]) =>
        [x + px * cos + pz * sin, z - px * sin + pz * cos] as const));
      prisms.push({ rings, base: elevation + piece.base, roof: elevation + piece.roof });
    }
  }
  return prisms;
}
