import { BoxGeometry, CylinderGeometry, type Object3D } from 'three';
import { SceneMesh } from './scene-mesh';
import { validPoint, validPolygon, type Point, type Rings } from './map-shape';
import type { TerrainGrid } from './terrain-grid';

export const waterfrontFinishes = {
  bund: { color: 0xb0a69c, rise: 0.72 },
  'bund-edge': { color: 0xcac0b7, rise: 1.42 },
  east: { color: 0xaca597, rise: 0.57 },
  'east-edge': { color: 0xbcb9a9, rise: 0.88 },
  park: { color: 0xb3ab98, rise: 0.43 },
  cycle: { color: 0x9b7368, rise: 0.46 },
  plaza: { color: 0xbab7a9, rise: 0.54 },
  gallery: { color: 0xc9c9bf, rise: 0.71 },
  pier: { color: 0x9e9280, rise: 1.04 },
  walkway: { color: 0xb5bfb9, rise: 13.2 },
} as const;

type DeckStyle = keyof typeof waterfrontFinishes;
const edgeStyles = ['bund', 'east', 'walkway', 'bund-edge', 'east-edge', 'pier'] as const;
type EdgeStyle = typeof edgeStyles[number];
type Link = readonly [axis: Point[], width: number, style: 'stairs' | 'bridge'];
export type Waterfront = {
  waterfrontDecks?: Partial<Record<DeckStyle, Rings[]>>;
  waterfrontShores?: Partial<Record<EdgeStyle, Point[][]>>;
  waterfrontSupports?: Point[];
  waterfrontLinks?: Link[];
};

export function validWaterfront(tile: Waterfront): boolean {
  return (tile.waterfrontDecks === undefined || !!tile.waterfrontDecks &&
    // Accept the removed pavement layers in cached tiles. Rendering uses the shared road layer.
    Object.entries(tile.waterfrontDecks).every(([style, rings]) =>
      (Object.hasOwn(waterfrontFinishes, style) || style === 'boulevard' || style === 'lane-mark') &&
      Array.isArray(rings) && rings.every(validPolygon))) &&
    (tile.waterfrontShores === undefined || !!tile.waterfrontShores &&
      Object.entries(tile.waterfrontShores).every(([style, lines]) =>
        edgeStyles.includes(style as EdgeStyle) &&
        Array.isArray(lines) && lines.every(line =>
          Array.isArray(line) && line.length >= 2 && line.every(validPoint)))) &&
    (tile.waterfrontSupports === undefined ||
      Array.isArray(tile.waterfrontSupports) && tile.waterfrontSupports.every(validPoint)) &&
    (tile.waterfrontLinks === undefined || Array.isArray(tile.waterfrontLinks) && tile.waterfrontLinks.every(link =>
      Array.isArray(link) && link.length === 3 && Array.isArray(link[0]) &&
      link[0].length >= 2 && link[0].every(validPoint) && Number.isFinite(link[1]) && link[1] > 0 &&
      (link[2] === 'stairs' || link[2] === 'bridge')));
}

export function createWaterfrontEdges(tile: Waterfront, terrain?: TerrainGrid, bridgeModels?: Object3D[]) {
  const model = new SceneMesh();
  const elevated = new SceneMesh();
  const earth = (x: number, z: number) => terrain?.height(x, z) ?? 0;
  const rail = 0x586b68;
  const stone = 0x8d8b80;
  const metal = 0xb0b8a9;
  for (const style of edgeStyles) {
    const rise = waterfrontFinishes[style === 'bund' ? 'bund-edge' : style === 'east' ? 'east-edge' : style].rise;
    const raised = style === 'walkway';
    const retaining = style === 'bund-edge' || style === 'east-edge' || style === 'pier';
    const crest = (x: number, z: number) => raised ? rise : earth(x, z) + rise;
    for (const line of tile.waterfrontShores?.[style] ?? []) {
      let sincePost = 0;
      let sinceLight = 0;
      for (let i = 1; i < line.length; i++) {
        const [ax, az] = line[i - 1]!, [bx, bz] = line[i]!;
        const length = Math.hypot(bx - ax, bz - az);
        if (length < 0.04) continue;
        const y1 = crest(ax, az), y2 = crest(bx, bz);
        const depth = raised ? 0.60 : rise + 0.65;
        const slant = Math.atan2(y2 - y1, length);
        const yaw = Math.atan2(az - bz, bx - ax);
        const x = (ax + bx) / 2, z = (az + bz) / 2, y = (y1 + y2) / 2;
        function beam(color: number, offset: number, height: number, width: number) {
          (raised ? elevated : model).add(color, new BoxGeometry(Math.hypot(length, y2 - y1) + 0.03, height, width)
            .rotateZ(slant).rotateY(yaw).translate(x, y + offset, z));
        }
        beam(raised ? metal : stone, -depth / 2 + 0.04, depth, raised || retaining ? 0.38 : 0.72);
        if (retaining) continue;
        beam(style === 'bund' ? stone : rail, 0.82, style === 'bund' ? 0.20 : 0.13, style === 'bund' ? 0.42 : 0.18);
        if (style !== 'bund') beam(rail, 0.45, 0.08, 0.10);
        for (; sincePost < length; sincePost += style === 'bund' ? 3.3 : 3.8) {
          const t = sincePost / length;
          model.box(rail, [ax + (bx - ax) * t, y1 + (y2 - y1) * t + 0.39, az + (bz - az) * t],
            style === 'bund' ? [0.34, 0.85, 0.34] : [0.14, 0.86, 0.14]);
        }
        sincePost -= length;
        if (!raised) {
          for (; sinceLight < length; sinceLight += style === 'bund' ? 35 : 45) {
            const t = sinceLight / length, x = ax + (bx - ax) * t, z = az + (bz - az) * t;
            const grade = y1 + (y2 - y1) * t;
            model.add(rail, new CylinderGeometry(0.10, 0.16, 4.8, 6).translate(x, grade + 2.4, z));
            model.box(0xded6b6, [x, grade + 4.76, z], [0.54, 0.23, 0.38]);
          }
          sinceLight -= length;
        }
      }
    }
  }
  for (const [axis, width, style] of tile.waterfrontLinks ?? []) {
    const ringHeight = waterfrontFinishes.walkway.rise;
    const landing = earth(...axis[axis.length - 1]!) + 0.21;
    const spans = axis.slice(1).map(([x, z], i) => Math.hypot(x - axis[i]![0], z - axis[i]![1]));
    const length = spans.reduce((sum, span) => sum + span, 0);
    const descent = style === 'bridge' ? Math.min(length, 61.8) : length;
    const heightAt = (offset: number) => ringHeight + (landing - ringHeight) *
      Math.max(0, (offset - length + descent) / descent);
    let offset = 0;
    for (const [i, span] of spans.entries()) {
      const [ax, az] = axis[i]!, [bx, bz] = axis[i + 1]!;
      if (span < 0.04) continue;
      const yaw = Math.atan2(az - bz, bx - ax);
      const count = Math.max(1, Math.ceil(span / (style === 'stairs' ? 0.62 : 7)));
      for (let j = 0; j < count; j++) {
        const t = (j + 0.5) / count;
        const x = ax + (bx - ax) * t, z = az + (bz - az) * t;
        const step = span / count;
        const distance = offset + span * t;
        const y = heightAt(distance);
        const dy = heightAt(distance + step / 2) - heightAt(distance - step / 2);
        const slant = Math.atan2(dy, step);
        elevated.add(metal, new BoxGeometry(step + 0.10, style === 'stairs' ? 0.58 : 0.48, width)
          .rotateZ(style === 'stairs' ? 0 : slant).rotateY(yaw).translate(x, y - 0.25, z));
        for (const side of [-1, 1]) {
          const across = side * (width / 2 - 0.10);
          elevated.add(rail, new BoxGeometry(Math.hypot(step, dy) + 0.05, 0.11, 0.11)
            .rotateZ(slant).translate(0, 0, across).rotateY(yaw).translate(x, y + 0.87, z));
          if (style === 'bridge' || j % 4 === 0) {
            elevated.add(rail, new BoxGeometry(0.12, 0.91, 0.12)
              .translate(0, 0, across).rotateY(yaw).translate(x, y + 0.44, z));
          }
        }
      }
      if (style === 'stairs' && i > 0) {
        const bottom = earth(ax, az);
        const height = heightAt(offset) - bottom;
        if (height > 1) elevated.add(metal, new CylinderGeometry(0.29, 0.38, height, 6)
          .translate(ax, bottom + height / 2 - 0.23, az));
      }
      offset += span;
    }
  }
  for (const [x, z] of tile.waterfrontSupports ?? []) {
    const ground = earth(x, z);
    const height = waterfrontFinishes.walkway.rise - ground;
    if (height > 0.4) elevated.add(metal, new CylinderGeometry(0.46, 0.64, height, 8)
      .translate(x, ground + height / 2 - 0.18, z));
  }
  const group = model.build();
  const walkway = elevated.build();
  if (walkway.children.length) {
    group.add(walkway);
    bridgeModels?.push(walkway);
  }
  return group;
}
