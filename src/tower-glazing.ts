import {
  DataTexture, LinearFilter, LinearMipmapLinearFilter, MeshStandardMaterial, RepeatWrapping,
} from 'three';

function repeatingDetail(sample: (x: number, y: number) => number): DataTexture {
  const size = 64;
  const pixels = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const value = sample(x, y);
      const index = (y * size + x) * 4;
      pixels.set([value, value, value, 255], index);
    }
  }
  const map = new DataTexture(pixels, size, size);
  map.wrapS = map.wrapT = RepeatWrapping;
  map.minFilter = LinearMipmapLinearFilter;
  map.magFilter = LinearFilter;
  map.generateMipmaps = true;
  map.needsUpdate = true;
  return map;
}

/** Four bays by four floors. Mipmaps soften mullions on a distant skyline. */
export function towerGlazing(options: {
  color?: number;
  column: number;
  sill: number;
  spandrel: number;
  variation: number;
  roughness: number;
  vertexColors?: boolean;
}): MeshStandardMaterial {
  const map = repeatingDetail((x, y) => {
    const column = x % 16;
    const floor = y % 16;
    const bay = Math.floor(x / 16);
    const level = Math.floor(y / 16);
    const shade = 238 - (bay * 11 + level * 7 + bay * level * 3) % options.variation;
    return column === 0 ? options.column
      : floor === 0 ? options.sill
      : floor <= 2 ? options.spandrel : shade;
  });
  return new MeshStandardMaterial({
    color: options.color ?? 0xffffff, vertexColors: options.vertexColors ?? false, roughness: options.roughness, map,
  });
}

export function pearlLattice(): DataTexture {
  return repeatingDetail((x, y) => {
    const row = y % 32;
    const diagonal = (x + row + 32) % 64;
    const opposite = (x - row + 32) % 64;
    if (row < 3 || diagonal < 4 || opposite < 4) return 255;
    return diagonal < opposite ? 157 : 197;
  });
}
