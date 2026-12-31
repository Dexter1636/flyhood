export type Bounds = { west: number; north: number; east: number; south: number };

const cellSize = 64;

function* cells({ west, north, east, south }: Bounds) {
  for (let x = Math.floor(west / cellSize); x <= Math.floor(east / cellSize); x++) {
    for (let z = Math.floor(north / cellSize); z <= Math.floor(south / cellSize); z++) yield x + ':' + z;
  }
}

/** Index entries by their actual extent, including across the tile that owns them. */
export class SpatialBuckets<T extends Bounds> {
  private readonly buckets = new Map<string, Set<T>>();

  add(entries: readonly T[]): () => void {
    for (const entry of entries) {
      for (const key of cells(entry)) {
        let bucket = this.buckets.get(key);
        if (!bucket) this.buckets.set(key, bucket = new Set());
        bucket.add(entry);
      }
    }
    return () => {
      for (const entry of entries) {
        for (const key of cells(entry)) {
          const bucket = this.buckets.get(key);
          bucket?.delete(entry);
          if (bucket?.size === 0) this.buckets.delete(key);
        }
      }
    };
  }

  *near(x: number, z: number, endX = x, endZ = z): IterableIterator<T> {
    for (const key of cells({
      west: Math.min(x, endX), north: Math.min(z, endZ), east: Math.max(x, endX), south: Math.max(z, endZ),
    })) {
      yield* this.buckets.get(key) ?? [];
    }
  }
}
