export type Position = Readonly<{ x: number; z: number }>;

/** Elevation grid in tile-local metres. Rows increase toward projected south. */
export class TerrainGrid {
  readonly segments: number;
  readonly step: number;
  private readonly heights: readonly number[];

  constructor(size: number, segments: number, heights: unknown) {
    if (!Array.isArray(heights) || heights.length !== (segments + 1) ** 2 ||
        !heights.every(Number.isSafeInteger)) throw new Error('Invalid tile elevation grid.');
    this.heights = heights;
    this.segments = segments;
    this.step = size / segments;
  }

  vertex(column: number, row: number): number {
    return this.heights[row * (this.segments + 1) + column]! / 10;
  }

  height(x: number, z: number): number {
    const east = Math.min(Math.max(x / this.step, 0), this.segments);
    const south = Math.min(Math.max(z / this.step, 0), this.segments);
    const column = Math.min(Math.floor(east), this.segments - 1);
    const row = Math.min(Math.floor(south), this.segments - 1);
    const u = east - column;
    const v = south - row;
    const ne = this.vertex(column + 1, row);
    const sw = this.vertex(column, row + 1);
    // Both render and contact split cells from north-east to south-west.
    return u + v <= 1
      ? this.vertex(column, row) * (1 - u - v) + ne * u + sw * v
      : this.vertex(column + 1, row + 1) * (u + v - 1) + ne * (1 - v) + sw * (1 - u);
  }
}
