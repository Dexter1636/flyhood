import {
  BoxGeometry, BufferGeometry, CanvasTexture, Float32BufferAttribute, Group, InstancedMesh, Mesh, MeshStandardMaterial, Object3D, PlaneGeometry, SRGBColorSpace,
} from 'three';
import { runwayAxis, type Airport, type Runway } from '../airport';

function runwayTexture(runway: Runway, length: number, anisotropy: number): CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 4096;
  const paint = canvas.getContext('2d');
  if (!paint) throw new Error('Could not create airport runway markings.');
  const { width, refs } = runway;
  paint.setTransform(canvas.width / width, 0, 0, canvas.height / length, canvas.width / 2, canvas.height / 2);
  paint.fillStyle = '#515957';
  paint.fillRect(-width / 2, -length / 2, width, length);
  // Concrete joints and slightly darker touchdown paths keep the long strip legible in motion.
  paint.fillStyle = '#48514f';
  for (let z = -length / 2 + 12; z < length / 2; z += 12) paint.fillRect(-width / 2, z, width, 0.18);
  for (const end of [-1, 1]) {
    for (const x of [-2.8, 2.8]) {
      paint.fillStyle = '#3e474554';
      paint.fillRect(x - 0.6, end * (length / 2 - 265) - 65, 1.2, 130);
    }
  }

  paint.fillStyle = '#e9e9dd';
  const mark = (x: number, z: number, w: number, l: number) => paint.fillRect(x - w / 2, z - l / 2, w, l);
  for (const side of [-1, 1]) mark(side * (width / 2 - 1.1), 0, 0.75, length - 5);
  for (let z = -length / 2 + 120; z < length / 2 - 110; z += 60) mark(0, z, 0.9, 30);
  for (const end of [-1, 1]) {
    const edge = end * length / 2;
    for (const side of [-1, 1]) {
      for (let index = 0; index < 6; index++) mark(side * (3.2 + index * 2.4), edge - end * 30, 1.4, 25);
      mark(side * 10, edge - end * 285, 3.4, 36);
      for (const distance of [155, 405, 555]) mark(side * 10, edge - end * distance, 1.8, 19);
    }
    paint.save();
    paint.translate(0, edge - end * 80);
    if (end === -1) paint.rotate(Math.PI);
    const ref = refs[end === 1 ? 0 : 1];
    paint.font = 'bold 12px sans-serif';
    paint.textAlign = 'center';
    paint.textBaseline = 'middle';
    paint.fillText(ref.slice(0, 2), 0, -7, 16);
    paint.fillText(ref.slice(2), 0, 6, 12);
    paint.restore();
  }

  const texture = new CanvasTexture(canvas);
  texture.colorSpace = SRGBColorSpace;
  texture.anisotropy = anisotropy;
  return texture;
}

export function createAirportRunways(airport: Airport, anisotropy: number): Group {
  const group = new Group();
  const lightGeometry = new BoxGeometry(0.33, 0.28, 0.36);
  const lightMaterial = new MeshStandardMaterial({ color: 0xe8e1c8, emissive: 0x625d4d, roughness: 0.8 });
  const marker = new Object3D();

  for (const runway of airport.runways) {
    const { x, z, dx, dz, length, heading } = runwayAxis({ runway, end: 0 });
    const strip = new Group();
    strip.position.set(x + dx * length / 2, airport.elevation, z + dz * length / 2);
    strip.rotation.y = -heading;
    const asphalt = new Mesh(new PlaneGeometry(runway.width, length), new MeshStandardMaterial({
      map: runwayTexture(runway, length, anisotropy), roughness: 1,
      polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1,
    }));
    asphalt.rotation.x = -Math.PI / 2;
    asphalt.position.y = 0.065;
    strip.add(asphalt);

    const intervals = Math.ceil(length / 60);
    const lights = new InstancedMesh(lightGeometry, lightMaterial, (intervals + 1) * 2);
    let count = 0;
    for (const side of [-1, 1]) {
      for (let index = 0; index <= intervals; index++) {
        marker.position.set(side * (runway.width / 2 + 1), 0.14, length * (index / intervals - 0.5));
        marker.updateMatrix();
        lights.setMatrixAt(count++, marker.matrix);
      }
    }
    strip.add(lights);
    group.add(strip);
  }
  const positions: number[] = [];
  const height = airport.elevation + 0.082;
  for (const line of airport.taxiLines) {
    for (let index = 1; index < line.length; index++) {
      const [x, z] = line[index - 1]!;
      const [endX, endZ] = line[index]!;
      const dx = endX - x, dz = endZ - z;
      const length = Math.hypot(dx, dz);
      if (length < 0.02) continue;
      const scale = 0.17 / length;
      const u = -dz * scale, v = dx * scale;
      positions.push(
        x + u, height, z + v, endX + u, height, endZ + v, x - u, height, z - v,
        endX + u, height, endZ + v, endX - u, height, endZ - v, x - u, height, z - v,
      );
    }
  }
  if (positions.length) {
    const geometry = new BufferGeometry();
    geometry.setAttribute('position', new Float32BufferAttribute(positions, 3));
    geometry.computeVertexNormals();
    group.add(new Mesh(geometry, new MeshStandardMaterial({
      color: 0xd9b260, roughness: 1, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1,
    })));
  }
  return group;
}
