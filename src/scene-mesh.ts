import { BoxGeometry, BufferGeometry, Group, Mesh, MeshStandardMaterial } from 'three';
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
