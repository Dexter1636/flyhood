import { readAirports, type Airport } from './airport.ts';
import type { Position } from './terrain-grid';

type Bounds = readonly [west: number, north: number, east: number, south: number];
export type TileEntry = { id: string; bounds: Bounds };
type Manifest = {
  version: 1 | 2;
  tileMetres: number;
  terrainSegments?: number;
  minimumHeightDm?: number;
  bounds?: Bounds;
  tiles: TileEntry[];
  airports?: unknown;
};

function validBounds(bounds: unknown): bounds is Bounds {
  return Array.isArray(bounds) && bounds.length === 4 && bounds.every(Number.isFinite) &&
    bounds[0] < bounds[2] && bounds[1] < bounds[3];
}

export function distanceToTile({ bounds: [west, north, east, south] }: TileEntry, { x, z }: Position): number {
  return Math.hypot(Math.max(west - x, x - east, 0), Math.max(north - z, z - south, 0));
}

/** Index for the complete rectangular v2 grid. v1 observation samples have sparse tiles. */
export class TileGrid {
  private readonly entries = new Map<string, TileEntry>();
  readonly tileMetres: number;
  readonly segments: number;
  readonly minimumHeight: number;
  private readonly bounds: Bounds;

  constructor(manifest: Manifest) {
    const { bounds, minimumHeightDm, terrainSegments, tileMetres, tiles } = manifest;
    if (!validBounds(bounds) || !Number.isSafeInteger(tileMetres) || tileMetres <= 0 ||
        !bounds.every(value => value % tileMetres === 0) ||
        terrainSegments === undefined || !Number.isInteger(terrainSegments) ||
        terrainSegments < 1 || terrainSegments > 256 ||
        minimumHeightDm === undefined || !Number.isSafeInteger(minimumHeightDm)) {
      throw new Error('Invalid city grid.');
    }
    this.bounds = bounds;
    this.tileMetres = tileMetres;
    this.segments = terrainSegments;
    this.minimumHeight = minimumHeightDm / 10;

    const [west, north, east, south] = bounds;
    for (const entry of tiles) {
      const [x, z, right, bottom] = entry.bounds;
      if (x < west || z < north || right > east || bottom > south ||
          right !== x + tileMetres || bottom !== z + tileMetres ||
          x % tileMetres !== 0 || z % tileMetres !== 0 ||
          entry.id !== `${x / tileMetres}_${z / tileMetres}` || this.entries.has(entry.id)) {
        throw new Error('Invalid or duplicate city tile.');
      }
      this.entries.set(entry.id, entry);
    }
    if (this.entries.size !== (east - west) * (south - north) / tileMetres ** 2) {
      throw new Error('Incomplete city grid.');
    }
  }

  private entry(column: number, row: number): TileEntry | undefined {
    return this.entries.get(`${column}_${row}`);
  }

  at(point: Position): TileEntry | undefined {
    return this.entry(Math.floor(point.x / this.tileMetres), Math.floor(point.z / this.tileMetres));
  }

  nearby(point: Position, radius: number): TileEntry[] {
    const size = this.tileMetres;
    const [west, north, east, south] = this.bounds;
    const firstCol = Math.max(west / size, Math.floor((point.x - radius) / size));
    const lastCol = Math.min(east / size - 1, Math.floor((point.x + radius) / size));
    const firstRow = Math.max(north / size, Math.floor((point.z - radius) / size));
    const lastRow = Math.min(south / size - 1, Math.floor((point.z + radius) / size));
    const results: TileEntry[] = [];
    for (let col = firstCol; col <= lastCol; col++) {
      for (let row = firstRow; row <= lastRow; row++) results.push(this.entry(col, row)!);
    }
    return results;
  }

  coversSegment(from: Position, to: Position, available: (id: string) => boolean): boolean {
    if (!this.at(from) || !this.at(to)) return false;
    const size = this.tileMetres;
    let column = Math.floor(from.x / size);
    let row = Math.floor(from.z / size);
    const lastColumn = Math.floor(to.x / size);
    const lastRow = Math.floor(to.z / size);
    const dx = to.x - from.x;
    const dz = to.z - from.z;
    const stepX = Math.sign(dx);
    const stepZ = Math.sign(dz);
    while (true) {
      const tile = this.entry(column, row);
      if (!tile || !available(tile.id)) return false;
      if (column === lastColumn && row === lastRow) return true;
      const crossX = column === lastColumn ? Infinity : ((column + Number(dx > 0)) * size - from.x) / dx;
      const crossZ = row === lastRow ? Infinity : ((row + Number(dz > 0)) * size - from.z) / dz;
      if (crossX <= crossZ) column += stepX;
      if (crossZ <= crossX) row += stepZ;
    }
  }
}

export function readMapIndex(value: unknown): { tiles: TileEntry[]; grid?: TileGrid; airports: ReadonlyMap<string, Airport> } {
  const manifest = value as Partial<Manifest> | null;
  if (!manifest || (manifest.version !== 1 && manifest.version !== 2) ||
      !Array.isArray(manifest.tiles) || !manifest.tiles.length ||
      !manifest.tiles.every(tile => tile && /^-?\d+_-?\d+$/.test(tile.id) && validBounds(tile.bounds))) {
    throw new Error('Unsupported map index.');
  }
  return {
    tiles: manifest.tiles,
    airports: readAirports(manifest.airports),
    grid: manifest.version === 2 ? new TileGrid(manifest as Manifest) : undefined,
  };
}
