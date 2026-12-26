import { BoxGeometry, CylinderGeometry, LatheGeometry, Vector2 } from 'three';
import { SceneMesh } from './scene-mesh';

const stone = 0xb6a68e;
const trim = 0xd6c5a9;
const glass = 0x494d48;
const slate = 0x5f6964;
const copper = 0x46776a;
const red = 0xb63527;

function cornicedBlock(model: SceneMesh, width: number, depth: number, floors: number, bays: number, y = 0) {
  const height = 5 + floors * 4;
  const face = depth / 2;
  model.box(stone, [0, y + height / 2, 0], [width, height, depth]);
  model.box(trim, [0, y + 3, 0], [width + 0.8, 0.8, depth + 0.8]);
  model.box(trim, [0, y + height, 0], [width + 1.5, 1.5, depth + 1.5]);
  model.box(slate, [0, y + height + 1, 0], [width - 2, 1, depth - 2]);
  for (const side of [-1, 1]) {
    for (let bay = 0; bay < bays; bay++) {
      const x = (bay - (bays - 1) / 2) * (width - 2) / bays;
      model.box(trim, [x, y + 12, side * face], [2.8, 16, 0.85]);
      for (let floor = 0; floor < floors; floor++) {
        model.box(glass, [x, y + 6.5 + floor * 4, side * (face + 0.48)], [1.75, 2.55, 0.14]);
      }
    }
  }
  return height;
}

function profile(model: SceneMesh, color: number, ring: [number, number][], z: number, widthRatio = 1, segments = 32) {
  const shell = new LatheGeometry(ring.map(([radius, height]) => new Vector2(radius, height)), segments);
  model.add(color, shell.scale(widthRatio, 1, 1).translate(0, 0, z));
}

export function createBundCustoms() {
  const model = new SceneMesh();
  const roof = cornicedBlock(model, 36, 24, 5, 7);
  model.box(stone, [0, 19, -3], [14, 38, 14]);
  model.box(trim, [0, 40, 5.6], [11.8, 30, 11.8]);
  model.box(stone, [0, 49, 5.6], [10.7, 11, 10.7]);
  model.box(trim, [0, 55, 5.6], [13.4, 1.4, 13.4]);
  model.box(slate, [0, 61, 5.6], [4.4, 1.8, 4.4]);
  const cap = new CylinderGeometry(2.7, 6.1, 5.6, 4).rotateY(Math.PI / 4);
  model.add(slate, cap.translate(0, 58, 5.6));
  model.box(trim, [0, 33, 5.6], [12.8, 0.9, 12.8]);

  for (let side = 0; side < 4; side++) {
    const angle = side * Math.PI / 2;
    for (const [radius, depth, distance, color] of [[4, 0.35, 5.44, glass], [3.15, 0.17, 5.68, 0xf2e7c8]] as const) {
      model.add(color, new CylinderGeometry(radius, radius, depth, 24).rotateX(Math.PI / 2)
        .translate(0, 0, distance).rotateY(angle).translate(0, 49, 5.6));
    }
    for (const [width, height, x, y] of [[0.46, 3.4, 0, 0.8], [2.75, 0.46, -0.7, 0]] as const) {
      model.add(glass, new BoxGeometry(width, height, 0.14)
        .translate(x, y, 5.83).rotateY(angle).translate(0, 49, 5.6));
    }
  }
  for (const x of [-13, 13]) model.box(trim, [x, roof + 3.3, 8], [5, 5.6, 6]);
  const landmark = model.build();
  landmark.rotation.y = 1.46;
  return landmark;
}

export function createBundBank() {
  const model = new SceneMesh();
  const roof = cornicedBlock(model, 84, 57, 4, 13);
  model.box(trim, [0, 16.8, 29.5], [31, 1.7, 3]);
  model.box(stone, [0, 14.4, 29.6], [29, 3.2, 2.7]);
  model.box(trim, [0, 12.9, 29.4], [31, 0.9, 2.5]);
  for (const x of [-11, -6.6, -2.2, 2.2, 6.6, 11]) {
    model.add(trim, new CylinderGeometry(0.83, 1.12, 11.9, 10).translate(x, 6.8, 30.8));
    model.box(trim, [x, 0.8, 30.8], [2.5, 1.8, 2.6]);
  }
  profile(model, stone, [[14.8, roof], [14.8, 30], [15.2, 31]], 12);
  profile(model, 0x61877e, [[15.2, 31], [14.45, 36], [11.7, 40.3], [7.5, 43.1], [2.6, 44.8]], 12);
  profile(model, trim, [[2.6, 44.5], [2.6, 47], [0.3, 49]], 12, 1, 16);
  const landmark = model.build();
  landmark.rotation.y = 1.41;
  return landmark;
}

export function createPeaceHotel() {
  const model = new SceneMesh();
  cornicedBlock(model, 69, 110, 6, 11);
  model.box(stone, [0, 17, -43], [68, 34, 45]);
  model.box(slate, [0, 35, -43], [66, 1, 43]);
  const towerX = -17;
  const towerZ = 46;
  model.box(stone, [towerX, 19, towerZ], [29, 38, 23]);
  model.box(trim, [towerX, 31, towerZ], [30.5, 1.25, 24.5]);
  model.box(trim, [towerX, 38, towerZ], [30.5, 1.3, 24.5]);
  model.box(stone, [towerX, 40, towerZ], [19, 5, 19]);
  model.box(trim, [towerX, 43, towerZ], [19.5, 1.4, 19.5]);
  for (let floor = 0; floor < 7; floor++) {
    for (const bay of [-1, 0, 1]) {
      model.box(glass, [towerX + bay * 6.4, 6 + floor * 4.2, 57.55], [2.3, 2.4, 0.22]);
    }
  }
  model.add(copper, new CylinderGeometry(1.4, 13.3, 30, 4).rotateY(Math.PI / 4)
    .translate(towerX, 58.2, towerZ));
  model.box(trim, [towerX, 73.8, towerZ], [1.6, 2.8, 1.6]);
  const landmark = model.build();
  landmark.rotation.y = 1.39;
  return landmark;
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
