import { BoxGeometry, CylinderGeometry, ExtrudeGeometry, LatheGeometry, SphereGeometry, TorusGeometry, Vector2 } from 'three';
import { polygonShape, type Point, type Rings } from './map-shape';
import { SceneMesh } from './scene-mesh';

const stone = 0xb6a68e;
const trim = 0xd6c5a9;
const glass = 0x494d48;
const slate = 0x5f6964;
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

export function createPudongArtMuseum({ rings, facadeWidth }: LandmarkFootprint) {
  const model = new SceneMesh();
  const limestone = 0xe3e1d7;
  const coping = 0xc7c9c2;
  const glazing = 0x36505e;
  const mullion = 0x83959f;
  const deck = 22.2;
  footprintBlock(model, rings, deck - 0.65, limestone, coping);

  // Two Mirror Halls read as a deep, continuous glass opening framed in pale stone.
  const width = facadeWidth - 6.4;
  model.box(0xbac8c9, [0, 11.6, 0.23], [width + 1.0, 18.8, 0.55]);
  for (const [y, height] of [[5.0, 4.8], [14.1, 10.6]] as const) {
    model.box(glazing, [0, y, 0.55], [width, height, 0.16]);
    for (let bay = 1; bay < 20; bay++) {
      const x = (bay / 20 - 0.5) * width;
      model.box(mullion, [x, y, 0.66], [0.105, height, 0.13]);
    }
  }
  model.box(limestone, [0, 8.15, 0.65], [width, 0.65, 0.22]);
  model.box(limestone, [0, 20.4, 0.70], [facadeWidth, 1.34, 1.18]);
  for (const x of [-facadeWidth / 2 + 1.3, facadeWidth / 2 - 1.3]) {
    model.box(limestone, [x, 11.1, 0.36], [2.6, 21.6, 0.82]);
  }

  // Terrace pavilions and roof parapet sit inside the mapped outline.
  for (const [x, z, w, d, h] of [[-29, -34, 19, 18, 7.8], [17, -28, 25, 19, 4.3], [7, -63, 24, 19, 6.2]] as const) {
    model.box(limestone, [x, deck + h / 2, z], [w, h, d]);
    model.box(coping, [x, deck + h - 0.15, z], [w - 0.95, 0.31, d - 0.95]);
    model.box(glazing, [x, deck + 1.5, z + d / 2], [w * 0.71, 2.8, 0.18]);
  }
  const exterior = rings[0]!;
  for (let i = 0; i < exterior.length; i++) {
    const [ax, az] = exterior[i]!;
    const [bx, bz] = exterior[(i + 1) % exterior.length]!;
    const length = Math.hypot(bx - ax, bz - az);
    const yaw = Math.atan2(az - bz, bx - ax);
    const x = (ax + bx) / 2, z = (az + bz) / 2;
    model.add(limestone, new BoxGeometry(length, 1.08, 0.38).rotateY(yaw).translate(x, deck + 0.20, z));
    if (x > 35 && length > 9) {
      model.add(glazing, new BoxGeometry(length * 0.8, 14.6, 0.24).rotateY(yaw).translate(x, 10.3, z));
    }
  }
  return model.build();
}

export function createConventionCentre(layout: LandmarkFootprint) {
  const model = new SceneMesh();
  const limestone = 0xd5d0b8;
  const glazing = 0x508491;
  const globeFrame = 0xa4baba;
  footprintBlock(model, layout.rings, 18, limestone, 0xadaf9f);
  for (const [x, z, radius, y] of [[-31, 72, 19, 20], [87, 22, 25, 25]] as const) {
    model.add(glazing, new SphereGeometry(radius, 32, 20).translate(x, y, z));
    for (const fraction of [-0.82, -0.68, -0.52, -0.35, -0.18, 0, 0.18, 0.35, 0.52, 0.68, 0.82, 0.93]) {
      const level = y + fraction * radius;
      const ringRadius = radius * Math.sqrt(1 - fraction ** 2);
      model.add(globeFrame, new TorusGeometry(ringRadius + 0.12, 0.095, 4, 40)
        .rotateX(Math.PI / 2).translate(x, level, z));
    }
    for (let i = 0; i < 12; i++) {
      model.add(globeFrame, new TorusGeometry(radius + 0.14, 0.105, 4, 48)
        .rotateY(i * Math.PI / 12).translate(x, y, z));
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
      model.add(limestone, new BoxGeometry(0.92, 13, 0.93)
        .translate(-2.2, 8.3, 0.38).rotateY(yaw).translate(x, 0, z));
    }
  }
  for (let i = 1; i < riverFront.length; i++) {
    const [ax, az] = riverFront[i - 1]!, [bx, bz] = riverFront[i]!;
    const yaw = Math.atan2(az - bz, bx - ax);
    const width = Math.hypot(bx - ax, bz - az);
    for (const [y, h, depth] of [[2.5, 0.55, 0.65], [14.5, 0.68, 0.72], [17.65, 1.1, 1.03]] as const) {
      model.add(limestone, new BoxGeometry(width + 0.10, h, depth)
        .rotateY(yaw).translate((ax + bx) / 2, y, (az + bz) / 2));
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
  const roof = 29;
  const width = layout.facadeWidth;
  const bay = width / 7;
  const bronze = 0x726650;
  footprintBlock(model, layout.rings, roof, 0xb7a890);
  for (const [y, h, d] of [[6.3, 1.2, 0.95], [10.4, 0.55, 0.79], [26.5, 0.85, 1.24], [28.5, 0.95, 1.6]] as const) {
    model.box(trim, [0, y, 0.18], [width, h, d]);
  }
  model.box(glass, [0, 2.9, 0.20], [bay * 4.2, 5.75, 0.37]);
  for (let i = -2; i <= 2; i++) {
    const x = i * bay * 0.80;
    model.add(trim, new CylinderGeometry(0.39, 0.48, 5.7, 10).translate(x, 2.93, 0.54));
    model.box(trim, [x, 0.30, 0.58], [1.16, 0.56, 1.02]);
    model.box(trim, [x, 5.72, 0.58], [1.18, 0.41, 1.04]);
  }
  for (let i = -3; i <= 3; i++) {
    const x = i * bay;
    model.box(bronze, [x, 18.5, 0.13], [bay * 0.53, 14.7, 0.36]);
    for (const y of [8.3, 12.5, 16.2, 19.9, 23.6]) {
      model.box(glass, [x, y, 0.34], [bay * 0.48, 2.16, 0.16]);
      model.box(bronze, [x, y, 0.46], [0.15, 2.16, 0.16]);
    }
  }
  for (let x = -width / 2 + 0.85; x < width / 2; x += 1.74) {
    model.box(stone, [x, 27.42, 0.63], [0.51, 0.65, 0.69]);
  }
  if (!layout.tower) throw new Error('Missing Customs House clock tower position.');
  const [x, z] = layout.tower;
  for (const [bottom, top, size, color] of [
    [27, 36, 13.5, stone], [36, 37.2, 14.1, trim], [37.2, 46, 11.6, stone],
    [46, 47.0, 12.1, trim], [47, 56.7, 10.4, stone], [56.7, 57.7, 11.1, trim],
    [57.7, 59.4, 8.6, stone], [59.4, 62.6, 5.2, 0xa18b59],
  ] as const) model.box(color, [x, (top + bottom) / 2, z], [size, top - bottom, size]);
  model.add(0x8d8673, new CylinderGeometry(0.08, 0.13, 7.1, 8).translate(x, 66.15, z));

  for (let side = 0; side < 4; side++) {
    const angle = side * Math.PI / 2;
    for (const [radius, depth, distance, color] of [[3.02, 0.23, 5.20, glass], [2.82, 0.16, 5.34, 0xe6e4d5]] as const) {
      model.add(color, new CylinderGeometry(radius, radius, depth, 32).rotateX(Math.PI / 2)
        .translate(0, 0, distance).rotateY(angle).translate(x, 51.65, z));
    }
    for (let tick = 0; tick < 12; tick++) {
      const hand = tick * Math.PI / 6;
      model.add(glass, new BoxGeometry(0.11, 0.40, 0.07).translate(0, 2.53, 0).rotateZ(hand)
        .translate(0, 51.65, 5.45).rotateY(angle).translate(x, 0, z));
    }
    for (const [length, hand] of [[2.18, -0.27], [1.56, 2.1]] as const) {
      model.add(glass, new BoxGeometry(0.17, length, 0.11).translate(0, length / 2, 0).rotateZ(hand)
        .translate(0, 51.65, 5.47).rotateY(angle).translate(x, 0, z));
    }
    for (const offset of [-2.45, 0, 2.45]) {
      model.add(glass, new BoxGeometry(1.12, 4.9, 0.16)
        .translate(offset, 41.5, 5.81).rotateY(angle).translate(x, 0, z));
    }
  }
  for (const side of [-1, 1]) {
    const offset = side * width * 0.38;
    model.box(stone, [offset, roof + 2.6, -4.4], [7.8, 5.2, 7.6]);
    model.box(trim, [offset, roof + 5.3, -4.4], [8.3, 0.85, 8.1]);
    model.box(glass, [offset, roof + 2.2, -0.6], [1.75, 2.3, 0.16]);
  }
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
  profile(model, 0x77847d, [[12.4, 31], [11.8, 36], [9.6, 40.3], [6.1, 43.1], [2.6, 44.8]], -13);
  for (let i = 0; i < 14; i++) {
    model.add(glass, new BoxGeometry(1.0, 3.2, 0.17).translate(0, 26.3, 12.02)
      .rotateY(i * Math.PI / 7).translate(0, 0, -13));
  }
  profile(model, trim, [[2.6, 44.5], [2.6, 47], [0.3, 49]], -13, 1, 16);
  return model.build();
}

export function createPeaceHotel(layout: LandmarkFootprint) {
  const model = new SceneMesh();
  const roof = 40.5;
  const width = layout.facadeWidth;
  footprintBlock(model, layout.rings, roof, 0xb6ab91);
  facade(model, width, 8, 7);
  const outer = layout.rings[0]!;
  for (const [index, [x, z]] of outer.entries()) {
    const [nextX, nextZ] = outer[(index + 1) % outer.length]!;
    if (x < 0 && nextX < 0 && nextZ - z > 50) {
      const width = Math.hypot(nextX - x, nextZ - z);
      const yaw = Math.atan2(z - nextZ, nextX - x);
      const east = (x + nextX) / 2, south = (z + nextZ) / 2;
      facade(model, width, 8, Math.round(width / 4.8), [east, south], yaw);
      model.add(trim, new BoxGeometry(width, 1.08, 1.25).rotateY(yaw).translate(east, roof - 1.1, south));
      for (let i = 0; i < 7; i++) {
        model.add(glass, new BoxGeometry(2.65, 3.65, 0.19).translate((i - 3) * width / 8, 2.8, 0.13)
          .rotateY(yaw).translate(east, 0, south));
      }
    }
  }
  // The crown occupies the river end on the Nanjing Road side of the footprint.
  const x = -2;
  const z = -11;
  for (const [bottom, top, size, color] of [
    [39.6, 46.6, 24.5, stone], [46.6, 47.7, 25.4, trim], [47.7, 53.2, 20.9, stone],
    [53.2, 54.6, 21.6, trim], [54.6, 57.3, 17.9, 0x427166],
  ] as const) model.box(color, [x, (bottom + top) / 2, z], [size, top - bottom, size]);
  model.add(0x35786c, new CylinderGeometry(3.3, 12.9, 15.2, 4).rotateY(Math.PI / 4)
    .translate(x, 64.9, z));
  model.box(0x3f6b60, [x, 73.7, z], [3.35, 2.4, 3.35]);
  model.box(trim, [x, 75.4, z], [2.3, 1.0, 2.3]);
  for (const [y, span, size] of [[43.5, 24.8, 1.4], [50.4, 21.1, 1.0]] as const) {
    for (const offset of [-0.30, -0.16, 0, 0.16, 0.30]) {
      model.box(glass, [x + offset * span, y, z + span / 2], [size, 2.15, 0.15]);
    }
  }
  model.box(trim, [0, roof - 0.85, 0.22], [width, 1.2, 1.32]);
  for (let i = -1; i <= 1; i++) {
    const px = i * width / 4;
    model.box(glass, [px, 2.3, 0.16], [3.1, 4.2, 0.22]);
    model.add(glass, new CylinderGeometry(1.55, 1.55, 0.25, 16).rotateX(Math.PI / 2)
      .translate(px, 4.2, 0.16));
  }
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
