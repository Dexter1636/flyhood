import { BoxGeometry, CylinderGeometry, ExtrudeGeometry, LatheGeometry, SphereGeometry, Vector2 } from 'three';
import { polygonShape, type Point, type Rings } from './map-shape';
import { SceneMesh } from './scene-mesh';

const stone = 0xb6a68e;
const trim = 0xd6c5a9;
const glass = 0x494d48;
const slate = 0x5f6964;
const copper = 0x46776a;
const red = 0xb63527;

export type LandmarkFootprint = {
  yaw: number;
  facadeWidth: number;
  rings: Rings;
  tower?: Point;
};

function footprintBlock(model: SceneMesh, rings: Rings, height: number, wallColor = stone, roofColor = slate) {
  const outline = polygonShape(rings);
  for (const [color, bottom, depth] of [[wallColor, 0, height], [roofColor, height, 0.65]] as const) {
    model.add(color, new ExtrudeGeometry(outline, { depth, bevelEnabled: false })
      .rotateX(-Math.PI / 2).translate(0, bottom, 0));
  }
}

function facade(model: SceneMesh, width: number, floors: number, bays: number,
  [x, z]: Point = [0, 0], yaw = 0) {
  function detail(color: number, offset: number, y: number, depth: number,
    dimensions: [number, number, number]) {
    model.add(color, new BoxGeometry(...dimensions).translate(offset, y, depth)
      .rotateY(yaw).translate(x, 0, z));
  }
  detail(trim, 0, 3, 0, [width, 0.8, 0.55]);
  detail(trim, 0, 5 + floors * 4, 0, [width, 1.4, 0.85]);
  for (let bay = 0; bay < bays; bay++) {
    const offset = (bay - (bays - 1) / 2) * (width - 2) / bays;
    detail(trim, offset, 12, 0, [2.8, 16, 0.85]);
    for (let floor = 0; floor < floors; floor++) {
      detail(glass, offset, 6.5 + floor * 4, 0.48, [1.75, 2.55, 0.14]);
    }
  }
}

function profile(model: SceneMesh, color: number, ring: [number, number][], z: number, widthRatio = 1, segments = 32) {
  const shell = new LatheGeometry(ring.map(([radius, height]) => new Vector2(radius, height)), segments);
  model.add(color, shell.scale(widthRatio, 1, 1).translate(0, 0, z));
}

export function createConventionCentre(layout: LandmarkFootprint) {
  const model = new SceneMesh();
  const limestone = 0xd5d0b8;
  const glazing = 0x71959e;
  footprintBlock(model, layout.rings, 18, limestone, 0xadaf9f);
  for (const [x, z, radius, y] of [[-31, 72, 19, 20], [87, 22, 25, 25]] as const) {
    model.add(glazing, new SphereGeometry(radius, 32, 20).translate(x, y, z));
    for (const fraction of [-0.4, 0, 0.4, 0.72]) {
      const level = y + fraction * radius;
      const ringRadius = radius * Math.sqrt(1 - fraction ** 2);
      const ring = [[ringRadius + 0.22, level - 0.21], [ringRadius + 0.22, level + 0.21]];
      model.add(limestone, new LatheGeometry(ring.map(([r, h]) => new Vector2(r, h)), 32).translate(x, 0, z));
    }
    model.add(limestone, new CylinderGeometry(radius * 0.83, radius * 0.88, 8, 32).translate(x, 4, z));
    model.add(limestone, new CylinderGeometry(radius * 0.91, radius * 0.91, 1.25, 32).translate(x, 8, z));
  }
  const riverFront = [[2.41, 83.46], [29.65, 78.12], [51.61, 68.86], [69.16, 57.02], [82.29, 42.85]] as const;
  for (let i = 1; i < riverFront.length; i++) {
    const [ax, az] = riverFront[i - 1]!;
    const [bx, bz] = riverFront[i]!;
    const yaw = Math.atan2(az - bz, bx - ax);
    const bays = Math.round(Math.hypot(bx - ax, bz - az) / 6);
    for (let bay = 0; bay < bays; bay++) {
      const along = (bay + 0.5) / bays;
      const x = ax + along * (bx - ax), z = az + along * (bz - az);
      model.add(glazing, new BoxGeometry(3, 9, 0.4).translate(0, 7.9, 0.38).rotateY(yaw).translate(x, 0, z));
      model.add(glazing, new CylinderGeometry(1.5, 1.5, 0.4, 12).rotateX(Math.PI / 2)
        .translate(0, 12.35, 0.38).rotateY(yaw).translate(x, 0, z));
      model.add(limestone, new BoxGeometry(0.7, 13, 0.8)
        .translate(-2.2, 8.3, 0.38).rotateY(yaw).translate(x, 0, z));
    }
  }
  model.box(0xc4c7b8, [8, 20.8, 31], [58, 5.6, 34]);
  model.box(glazing, [8, 23.8, 33], [46, 1.2, 21]);
  return model.build();
}

export function createAuroraPlaza(layout: LandmarkFootprint) {
  const model = new SceneMesh();
  const outline = polygonShape(layout.rings);
  const bands = [
    [0, 8, 0x9c937d], [8, 144, 0xc8b581], [144, 153, 0x887e65],
    [153, 172, 0xbda570], [172, 185, 0xd6c69d],
  ] as const;
  for (const [bottom, top, color] of bands) {
    model.add(color, new ExtrudeGeometry(outline, { depth: top - bottom, bevelEnabled: false })
      .rotateX(-Math.PI / 2).translate(0, bottom, 0));
  }
  const perimeter = layout.rings[0]!;
  for (let i = 0; i < perimeter.length; i++) {
    const [ax, az] = perimeter[i]!, [bx, bz] = perimeter[(i + 1) % perimeter.length]!;
    const length = Math.hypot(bx - ax, bz - az);
    if (length < 3) continue;
    const yaw = Math.atan2(az - bz, bx - ax);
    const x = (ax + bx) / 2, z = (az + bz) / 2;
    const bays = Math.max(1, Math.round(length / 4.2));
    for (let bay = 0; bay < bays; bay++) {
      const offset = ((bay + 0.5) / bays - 0.5) * length;
      model.add(bay % 3 === 2 ? 0xae9560 : 0xd4bf8b, new BoxGeometry(length / bays * 0.52, 131, 0.22)
        .translate(offset, 76, 0).rotateY(yaw).translate(x, 0, z));
    }
    for (let y = 17; y < 141; y += 8.4) {
      model.add(0xa88e61, new BoxGeometry(length, 0.37, 0.27)
        .rotateY(yaw).translate(x, y, z));
    }
  }
  return model.build();
}

export function createBroadwayMansions(layout: LandmarkFootprint) {
  const model = new SceneMesh();
  const brick = 0xa77e58;
  const band = 0xbc9773;
  footprintBlock(model, layout.rings, 39, brick, 0x8e8b7a);
  const width = layout.facadeWidth;
  for (const [bottom, top, w, depth] of [[39, 49, 48, 27], [49, 58, 41, 23], [58, 67, 34, 21], [67, 77, 26, 16]] as const) {
    const centreZ = -17;
    model.box(brick, [1, (bottom + top) / 2, centreZ], [w, top - bottom, depth]);
    model.box(band, [1, top, centreZ], [w + 0.6, 0.65, depth + 0.6]);
    for (let x = -w / 2 + 3.5; x < w / 2 - 2; x += 5.1) {
      for (let y = bottom + 2.6; y < top - 1; y += 4) {
        model.box(glass, [x + 1, y, centreZ + depth / 2], [1.55, 2.45, 0.26]);
      }
    }
  }
  for (const y of [7, 20, 35]) model.box(band, [0, y, 0], [width, 0.6, 0.65]);
  for (let bay = -5; bay <= 5; bay++) {
    const x = bay * (width - 3) / 12;
    model.box(band, [x - 1.05, 22, 0.18], [0.42, 31, 0.62]);
    for (let y = 9; y < 38; y += 4) model.box(glass, [x, y, 0.21], [1.55, 2.45, 0.18]);
  }
  model.box(band, [-5, 77.5, -17], [10, 3.6, 8]);
  return model.build();
}

export function createAstorHouse(layout: LandmarkFootprint) {
  const model = new SceneMesh();
  const masonry = 0xc1a783;
  footprintBlock(model, layout.rings, 22, masonry, 0x686963);
  facade(model, layout.facadeWidth, 4, 11);
  model.box(trim, [0, 4.9, 2], [12, 1.25, 5]);
  for (const x of [-4.4, 4.4]) model.box(masonry, [x, 2.2, 3.8], [0.85, 4.4, 0.85]);
  for (const x of [-8.3, 8.3]) model.box(0x8f443d, [x, 3.9, 1.1], [3.5, 0.85, 2.2]);
  for (const x of [-20, 0, 20]) {
    model.box(trim, [x, 23, -3.2], [7.5, 2.2, 6]);
    model.add(0x6b6a63, new CylinderGeometry(2, 4.4, 3.7, 4)
      .rotateY(Math.PI / 4).translate(x, 25.7, -3.2));
  }
  return model.build();
}

export function createGeneralPostOffice(layout: LandmarkFootprint) {
  const model = new SceneMesh();
  const masonry = 0xb6ad98;
  footprintBlock(model, layout.rings, 22, masonry, slate);
  facade(model, layout.facadeWidth, 4, 14);
  const x = 33, z = -7;
  model.box(masonry, [x, 28, z], [13, 16, 13]);
  model.box(trim, [x, 33.5, z], [14, 1.1, 14]);
  model.add(0x667268, new CylinderGeometry(1.7, 7, 8, 12).translate(x, 40, z));
  model.box(trim, [x, 45, z], [1.4, 2, 1.4]);
  for (let side = 0; side < 4; side++) {
    const angle = side * Math.PI / 2;
    model.add(0xede3ca, new CylinderGeometry(2.2, 2.2, 0.3, 20)
      .rotateX(Math.PI / 2).translate(0, 29.5, 6.6).rotateY(angle).translate(x, 0, z));
    model.add(glass, new BoxGeometry(0.4, 2.6, 0.2)
      .translate(0, 30, 6.8).rotateY(angle).translate(x, 0, z));
  }
  return model.build();
}

export function createBundCustoms(layout: LandmarkFootprint) {
  const model = new SceneMesh();
  const roof = 25;
  footprintBlock(model, layout.rings, roof);
  facade(model, layout.facadeWidth, 5, 7);
  if (!layout.tower) throw new Error('Missing Customs House clock tower position.');
  const [x, z] = layout.tower;
  model.box(stone, [x, 30.5, z], [11.5, 11, 11.5]);
  model.box(trim, [x, 40, z], [10, 30, 10]);
  model.box(stone, [x, 49, z], [9.3, 11, 9.3]);
  model.box(trim, [x, 55, z], [11.6, 1.4, 11.6]);
  model.box(slate, [x, 61, z], [4.4, 1.8, 4.4]);
  const cap = new CylinderGeometry(2.7, 5.1, 5.6, 4).rotateY(Math.PI / 4);
  model.add(slate, cap.translate(x, 58, z));
  model.box(trim, [x, 33, z], [11, 0.9, 11]);

  for (let side = 0; side < 4; side++) {
    const angle = side * Math.PI / 2;
    for (const [radius, depth, distance, color] of [[3.75, 0.35, 5.0, glass], [3.0, 0.17, 5.24, 0xf2e7c8]] as const) {
      model.add(color, new CylinderGeometry(radius, radius, depth, 24).rotateX(Math.PI / 2)
        .translate(0, 0, distance).rotateY(angle).translate(x, 49, z));
    }
    for (const [width, height, handX, y] of [[0.46, 3.4, 0, 0.8], [2.75, 0.46, -0.7, 0]] as const) {
      model.add(glass, new BoxGeometry(width, height, 0.14)
        .translate(handX, y, 5.39).rotateY(angle).translate(x, 49, z));
    }
  }
  for (const offset of [-13, 13]) model.box(trim, [offset, roof + 3.3, -3], [5, 5.6, 6]);
  return model.build();
}

export function createBundBank(layout: LandmarkFootprint) {
  const model = new SceneMesh();
  const roof = 21;
  footprintBlock(model, layout.rings, roof);
  facade(model, layout.facadeWidth, 4, 13);
  model.box(trim, [0, 16.8, 0.85], [31, 1.7, 3]);
  model.box(stone, [0, 14.4, 0.95], [29, 3.2, 2.7]);
  model.box(trim, [0, 12.9, 0.85], [31, 0.9, 2.5]);
  for (const x of [-11, -6.6, -2.2, 2.2, 6.6, 11]) {
    model.add(trim, new CylinderGeometry(0.83, 1.12, 11.9, 10).translate(x, 6.8, 1.55));
    model.box(trim, [x, 0.8, 1.55], [2.5, 1.8, 2.6]);
  }
  profile(model, stone, [[12, roof], [12, 30], [12.4, 31]], -13);
  profile(model, 0x61877e, [[12.4, 31], [11.8, 36], [9.6, 40.3], [6.1, 43.1], [2.6, 44.8]], -13);
  profile(model, trim, [[2.6, 44.5], [2.6, 47], [0.3, 49]], -13, 1, 16);
  return model.build();
}

export function createPeaceHotel(layout: LandmarkFootprint) {
  const model = new SceneMesh();
  footprintBlock(model, layout.rings, 34);
  facade(model, layout.facadeWidth, 7, 5);
  const outer = layout.rings[0]!;
  for (const [index, [x, z]] of outer.entries()) {
    const [nextX, nextZ] = outer[(index + 1) % outer.length]!;
    if (x < 0 && nextX < 0 && nextZ - z > 50) {
      const width = Math.hypot(nextX - x, nextZ - z);
      facade(model, width, 7, Math.round(width / 6), [(x + nextX) / 2, (z + nextZ) / 2],
        Math.atan2(z - nextZ, nextX - x));
    }
  }
  // The crown occupies the river end on the Nanjing Road side of the footprint.
  const x = -2;
  const z = -11;
  model.box(stone, [x, 37, z], [18, 8, 18]);
  model.box(trim, [x, 41, z], [18.5, 1.3, 18.5]);
  model.box(stone, [x, 42, z], [15, 4, 15]);
  model.box(trim, [x, 44, z], [15.5, 1.4, 15.5]);
  model.add(copper, new CylinderGeometry(1.4, 11.0, 29, 4).rotateY(Math.PI / 4)
    .translate(x, 58.5, z));
  model.box(trim, [x, 74, z], [1.6, 2.8, 1.6]);
  return model.build();
}

export function createChinaArtMuseum() {
  const model = new SceneMesh();
  model.box(0x868579, [0, 1.5, 0], [130, 3, 130]);
  model.box(0xa34d3c, [0, 4.6, 0], [104, 4, 104]);
  for (const x of [-28, 28]) {
    for (const z of [-28, 28]) model.box(0x9b3025, [x, 19.5, z], [13, 29, 13]);
  }
  for (let level = 0; level < 5; level++) {
    const width = 74 + level * 12;
    const y = 35.5 + level * 7;
    model.box(0x73342e, [0, y, 0], [width - 5, 6, width - 5]);
    for (let bay = -3; bay <= 3; bay++) {
      const offset = bay * width / 8;
      model.box(red, [offset, y - 1, 0], [3.3, 4.7, width]);
      model.box(0xb94131, [0, y + 1.8, offset], [width, 4.6, 3.3]);
    }
    for (const sign of [-1, 1]) {
      model.box(red, [0, y + 2, sign * (width / 2 - 1.1)], [width, 3.7, 2.2]);
      model.box(red, [sign * (width / 2 - 1.1), y + 2, 0], [2.2, 3.7, width]);
    }
  }
  model.box(0xa13b32, [0, 67, 0], [117, 1.4, 117]);
  const landmark = model.build();
  landmark.rotation.y = 0.17;
  return landmark;
}

export function createExpoArena() {
  const model = new SceneMesh();
  profile(model, 0x919a94, [[0.1, -0.15], [62, -0.15], [62, 1], [65, 7], [61, 12]], 0, 1.22, 48);
  profile(model, 0xb3b9b2, [[61, 12], [70, 15], [79, 21], [85, 27], [84, 30]], 0, 1.22, 48);
  profile(model, 0x52676a, [[84, 30], [83, 36], [84, 38]], 0, 1.22, 48);
  profile(model, 0xbfc5bd, [[86, 38], [84, 41], [68, 47], [40, 50], [0.05, 51]], 0, 1.22, 48);
  profile(model, 0x8c9b99, [[42, 50], [35, 51.1], [0.05, 52]], 0, 1.22, 48);
  const landmark = model.build();
  landmark.rotation.y = 0.74;
  return landmark;
}
