import { BufferGeometry, Group, Material, Mesh } from 'three';
import { createMapTile, type MapTile } from './map';

type TileEntry = {
  id: string;
  bounds: readonly [west: number, north: number, east: number, south: number];
};

type Manifest = {
  version: number;
  tiles: TileEntry[];
};

const loadRadius = 1350;
const retainRadius = 1750;
const concurrency = 2;
type Position = Readonly<{ x: number; z: number }>;

function distanceToTile({ bounds: [west, north, east, south] }: TileEntry, { x, z }: Position): number {
  return Math.hypot(Math.max(west - x, x - east, 0), Math.max(north - z, z - south, 0));
}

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
  private readonly loaded = new Map<string, Group>();
  private readonly pending = new Map<string, AbortController>();
  private readonly failed = new Set<string>();
  private loadingPeak = 0;
  private loads = 0;
  private releases = 0;
  private activeFailures: string[] = [];
  private activeMissing = 0;
  private nearestId = '';

  private constructor(private readonly base: URL, private readonly manifest: Manifest) {}

  static async open(base: URL): Promise<MapStream> {
    const response = await fetch(new URL('index.json', base));
    if (!response.ok) throw new Error(`Map index request failed (${response.status}).`);
    const manifest: Manifest = await response.json();
    if (manifest.version !== 1 || !manifest.tiles.length) throw new Error('Unsupported map index.');
    return new MapStream(base, manifest);
  }

  update(eye: Position, focus?: Position): void {
    const ranked = this.manifest.tiles.map(tile => {
      const eyeDistance = distanceToTile(tile, eye);
      const distance = focus ? Math.min(eyeDistance, distanceToTile(tile, focus)) : eyeDistance;
      return { id: tile.id, distance, eyeDistance };
    }).sort((a, b) => a.distance - b.distance || a.eyeDistance - b.eyeDistance);
    this.nearestId = ranked[0]?.id ?? '';
    this.activeFailures = [];
    this.activeMissing = 0;

    for (const { id, distance } of ranked) {
      if (distance > retainRadius) {
        this.pending.get(id)?.abort();
        this.release(id);
      }
      if (distance > loadRadius || this.loaded.has(id)) continue;
      if (this.failed.has(id)) {
        this.activeFailures.push(id);
      } else {
        this.activeMissing++;
        if (!this.pending.has(id) && this.pending.size < concurrency) void this.load(id);
      }
    }
  }

  get ready(): boolean {
    return this.loaded.has(this.nearestId);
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
    releaseTile(tile);
    this.loaded.delete(id);
    this.releases++;
  }

  private async load(id: string): Promise<void> {
    const request = new AbortController();
    this.pending.set(id, request);
    this.loadingPeak = Math.max(this.loadingPeak, this.pending.size);
    try {
      const response = await fetch(new URL(`${id}.tile`, this.base), { signal: request.signal });
      if (!response.ok || !response.body) throw new Error(`Tile ${id} request failed (${response.status}).`);
      const decoded = response.body.pipeThrough(new DecompressionStream('gzip'));
      const tile: MapTile = await new Response(decoded).json();
      if (request.signal.aborted) return;
      const group = createMapTile(tile);
      this.group.add(group);
      this.loaded.set(id, group);
      this.loads++;
    } catch {
      if (!request.signal.aborted) this.failed.add(id);
    } finally {
      this.pending.delete(id);
    }
  }
}
