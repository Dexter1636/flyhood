import { BoxGeometry, BufferGeometry, Color, Float32BufferAttribute, Group, Mesh, MeshStandardMaterial } from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

type Point3 = readonly [x: number, y: number, z: number];

/** Batch static pieces of an object by finish so facade details cost only a few draw calls. */
export class SceneMesh {
  private readonly finishes = new Map<number, BufferGeometry[]>();

  add(color: number, geometry: BufferGeometry): void {
    const pieces = this.finishes.get(color) ?? [];
    if (geometry.index) {
      pieces.push(geometry.toNonIndexed());
      geometry.dispose();
    } else {
      pieces.push(geometry);
    }
    this.finishes.set(color, pieces);
  }

  box(color: number, [x, y, z]: Point3, [width, height, depth]: Point3): void {
    this.add(color, new BoxGeometry(width, height, depth).translate(x, y, z));
  }

  build(): Group {
    const group = new Group();
    for (const [color, pieces] of this.finishes) {
      const geometry = mergeGeometries(pieces);
      for (const piece of pieces) piece.dispose();
      if (!geometry) throw new Error('Incompatible static geometry.');
      group.add(new Mesh(geometry, new MeshStandardMaterial({ color, roughness: 0.78 })));
    }
    this.finishes.clear();
    return group;
  }
}

/** Merge detailed buildings into the tile's shared vertex-colored material. */
export class VertexColorMesh {
  private readonly pieces: BufferGeometry[] = [];

  add(color: number, source: BufferGeometry): void {
    const geometry = source.index ? source.toNonIndexed() : source;
    if (geometry !== source) source.dispose();
    const rgb = new Color(color);
    const colors = new Float32Array(geometry.getAttribute('position').count * 3);
    for (let offset = 0; offset < colors.length; offset += 3) rgb.toArray(colors, offset);
    geometry.clearGroups();
    geometry.setAttribute('color', new Float32BufferAttribute(colors, 3));
    this.pieces.push(geometry);
  }

  build(): BufferGeometry {
    const geometry = mergeGeometries(this.pieces);
    for (const piece of this.pieces) piece.dispose();
    this.pieces.length = 0;
    if (!geometry) throw new Error('Incompatible vertex-colored geometry.');
    return geometry;
  }
}
