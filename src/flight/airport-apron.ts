import {
  BoxGeometry, BufferGeometry, CanvasTexture, CylinderGeometry, Float32BufferAttribute, Group, Mesh,
  MeshStandardMaterial, SRGBColorSpace,
} from 'three';
import type { Airport } from '../airport';
import { SceneMesh } from '../scene-mesh';
import type { Point } from '../map-shape';

function frame([from, to]: readonly [Point, Point]) {
  const [x, z] = from;
  const dx = to[0] - x, dz = to[1] - z;
  const length = Math.hypot(dx, dz);
  const east = dx / length, south = dz / length;
  return {
    length, yaw: Math.atan2(-dz, dx),
    point: (along: number, cross: number): Point =>
      [x + along * east - cross * south, z + along * south + cross * east],
  };
}

export function createAirportApron(airport: Airport, anisotropy: number): Group {
  const group = new Group();
  const details = airport.details;
  const y = airport.elevation + 0.083;
  const paint: number[] = [];

  function quad(vertices: number[], a: Point, b: Point, c: Point, d: Point): void {
    vertices.push(a[0], y, a[1], b[0], y, b[1], c[0], y, c[1],
      b[0], y, b[1], d[0], y, d[1], c[0], y, c[1]);
  }

  function stripe(a: Point, b: Point, width: number): void {
    const axis = frame([a, b]);
    if (axis.length < 0.02) return;
    const half = width / 2;
    quad(paint, axis.point(0, half), axis.point(axis.length, half),
      axis.point(0, -half), axis.point(axis.length, -half));
  }

  function paintLines(lines: readonly (readonly Point[])[], width: number): void {
    for (const line of lines) {
      for (let index = 1; index < line.length; index++) stripe(line[index - 1]!, line[index]!, width);
    }
  }

  paintLines(airport.taxiLines, 0.34);
  if (details) {
    paintLines(details.parkingLines, 0.21);
    for (const { axis } of details.stands) {
      const { point } = frame(axis);
      stripe(point(0, -2.6), point(0, 2.6), 0.30);
      stripe(point(0.5, 0), point(6.5, 0), 0.25);
    }
    for (const { axis, width } of details.holds) {
      const { point } = frame(axis);
      for (const offset of [0.32, 0.78]) stripe(point(offset, -width / 2), point(offset, width / 2), 0.23);
      for (const offset of [-0.32, -0.78]) {
        for (let start = -width / 2; start < width / 2; start += 1.8) {
          stripe(point(offset, start), point(offset, Math.min(start + 0.9, width / 2)), 0.23);
        }
      }
    }
    addStandLabels();
    addJetBridges();
  }
  if (paint.length) {
    const geometry = new BufferGeometry();
    geometry.setAttribute('position', new Float32BufferAttribute(paint, 3));
    geometry.computeVertexNormals();
    group.add(new Mesh(geometry, new MeshStandardMaterial({
      color: 0xd9b260, roughness: 1, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1,
    })));
  }
  return group;

  function addStandLabels(): void {
    const stands = details?.stands;
    if (!stands?.length) return;
    const columns = 8, cellWidth = 80, cellHeight = 40;
    const rows = Math.ceil(stands.length / columns);
    const canvas = document.createElement('canvas');
    canvas.width = cellWidth * columns;
    canvas.height = cellHeight * rows;
    const context = canvas.getContext('2d');
    if (!context) throw new Error('Could not draw airport stand numbers.');
    const vertices: number[] = [];
    const uv: number[] = [];
    for (const [index, { axis, ref }] of stands.entries()) {
      const x = index % columns * cellWidth, z = Math.floor(index / columns) * cellHeight;
      context.fillStyle = '#353933';
      context.fillRect(x, z, cellWidth, cellHeight);
      context.strokeStyle = '#d3ac53';
      context.lineWidth = 2;
      context.strokeRect(x + 3, z + 3, cellWidth - 6, cellHeight - 6);
      context.fillStyle = '#eec76a';
      context.textAlign = 'center';
      context.textBaseline = 'middle';
      context.font = 'bold 26px monospace';
      context.fillText(ref, x + cellWidth / 2, z + cellHeight / 2, cellWidth - 10);

      const { point } = frame(axis);
      quad(vertices, point(3.4, 6.6), point(6.5, 6.6),
        point(3.4, 1), point(6.5, 1));
      const left = (x + 1) / canvas.width, right = (x + cellWidth - 1) / canvas.width;
      const top = 1 - (z + 1) / canvas.height, bottom = 1 - (z + cellHeight - 1) / canvas.height;
      uv.push(left, top, left, bottom, right, top, left, bottom, right, bottom, right, top);
    }
    const geometry = new BufferGeometry();
    geometry.setAttribute('position', new Float32BufferAttribute(vertices, 3));
    geometry.setAttribute('uv', new Float32BufferAttribute(uv, 2));
    geometry.computeVertexNormals();
    const texture = new CanvasTexture(canvas);
    texture.colorSpace = SRGBColorSpace;
    texture.anisotropy = anisotropy;
    group.add(new Mesh(geometry, new MeshStandardMaterial({
      map: texture, roughness: 0.96, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -4,
    })));
  }

  function addJetBridges(): void {
    const model = new SceneMesh();
    const ground = airport.elevation;
    for (const axis of details?.bridges ?? []) {
      const { point, length, yaw } = frame(axis);
      const [middleX, middleZ] = point(length / 2, 0);
      const [tipX, tipZ] = point(length - 1.6, 0);
      const [rootX, rootZ] = point(2, 0);
      model.add(0x8f9d9c, new BoxGeometry(length - 0.8, 2.7, 3).rotateY(yaw)
        .translate(middleX, ground + 5.9, middleZ));
      model.add(0xcbd2ce, new BoxGeometry(length, 0.42, 3.22).rotateY(yaw)
        .translate(middleX, ground + 7.33, middleZ));
      model.add(0x4a666e, new BoxGeometry(length - 7, 1.0, 3.04).rotateY(yaw)
        .translate(middleX, ground + 6.18, middleZ));
      model.add(0xadb8b3, new BoxGeometry(4, 3.15, 4.0).rotateY(yaw)
        .translate(rootX, ground + 5.9, rootZ));
      model.add(0x454d4e, new BoxGeometry(3.25, 2.55, 3.3).rotateY(yaw)
        .translate(tipX, ground + 5.8, tipZ));
      model.box(0x777e78, [tipX, ground + 2.3, tipZ], [0.86, 4.6, 0.82]);
      model.box(0x3c4140, [tipX, ground + 0.55, tipZ], [2.4, 1.1, 1.12]);
    }
    group.add(model.build());
  }
}

export function createAirportTower(airport: Airport): Group | undefined {
  const position = airport.details?.tower;
  if (!position) return;
  const [x, y, z] = position;
  const model = new SceneMesh();
  const tier = (color: number, top: number, bottom: number, height: number, offset: number) =>
    model.add(color, new CylinderGeometry(top, bottom, height, 8).translate(x, y + offset, z));
  tier(0xb5b9b1, 4.1, 5.1, 29, 14.45);
  tier(0xa4aeaa, 7.65, 4.1, 3.4, 30.6);
  tier(0x52666c, 7.15, 7.65, 3.8, 34.2);
  tier(0xbfc3ba, 7.2, 7.65, 1.25, 36.7);
  tier(0x8e9a95, 0.095, 0.14, 3.3, 38.6);
  return model.build();
}
