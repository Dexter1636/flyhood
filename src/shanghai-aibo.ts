import {
  BoxGeometry, BufferGeometry, Color, ExtrudeGeometry, Float32BufferAttribute, PlaneGeometry, Shape,
} from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { polygonShape, type Rings } from './map-shape.ts';
import { containsPoint } from './point-in-polygon.ts';

export type AiboFinish = 'aibo-residential' | 'aibo-community';

export function isAiboFinish(value: unknown): value is AiboFinish {
  return value === 'aibo-residential' || value === 'aibo-community';
}

const palette = {
  plaster: new Color(0xcfc5ad),
  stone: new Color(0x8a7e71),
  trim: new Color(0xe2dcc9),
  glass: new Color(0x657677),
  deck: new Color(0xab7b66),
  tile: new Color(0x99664f),
  concrete: new Color(0xb9aa93),
  retail: new Color(0xada596),
  retailRoof: new Color(0xa09781),
};

export function createAiboBuildingGeometry(rings: Rings, height: number, base: number,
  finish: AiboFinish): BufferGeometry {
  const residential = finish === 'aibo-residential';
  const roof = base + height;
  const roofDeck = roof - Math.min(height * 0.16, residential ? 2.4 : 1.05);
  const plinth = base + Math.min(height * 0.24, residential ? 3.15 : 0.9);
  const pieces: BufferGeometry[] = [];

  function add(color: Color, source: BufferGeometry): void {
    const geometry = source.index ? source.toNonIndexed() : source;
    if (geometry !== source) source.dispose();
    const colors = new Float32Array(geometry.getAttribute('position').count * 3);
    for (let offset = 0; offset < colors.length; offset += 3) color.toArray(colors, offset);
    geometry.clearGroups();
    geometry.setAttribute('color', new Float32BufferAttribute(colors, 3));
    pieces.push(geometry);
  }

  function slab(color: Color, bottom: number, top: number): void {
    add(color, new ExtrudeGeometry(polygonShape(rings), { depth: top - bottom, bevelEnabled: false })
      .rotateX(-Math.PI / 2).translate(0, bottom, 0));
  }

  slab(palette.stone, base - 0.24, plinth);
  slab(residential ? palette.plaster : palette.retail, plinth, roofDeck);
  slab(residential ? palette.deck : palette.retailRoof, roofDeck - 0.34, roofDeck + 0.06);

  // Each facade follows its real edge, including courtyard sides. Window panes
  // use planes so the full residential block can share one tile draw call.
  for (const [ringIndex, ring] of rings.entries()) {
    const signedArea = ring.reduce((area, [x, z], index) => {
      const [nextX, nextZ] = ring[(index + 1) % ring.length]!;
      return area + x * nextZ - nextX * z;
    }, 0);
    const outward = (signedArea < 0) === (ringIndex === 0) ? 1 : -1;

    for (const [index, [x, z]] of ring.entries()) {
      const [endX, endZ] = ring[(index + 1) % ring.length]!;
      const dx = endX - x, dz = endZ - z;
      const length = Math.hypot(dx, dz);
      if (length < 3) continue;

      const alongX = dx / length, alongZ = dz / length;
      const normalX = -alongZ * outward, normalZ = alongX * outward;
      const yaw = Math.atan2(-dz, dx);
      const bays = Math.max(1, Math.round(length / (residential ? 3.55 : 4.6)));
      const bayWidth = length / bays;
      const floors = residential ? Math.max(1, Math.round((roofDeck - plinth) / 2.9)) : 1;
      const floorHeight = (roofDeck - plinth) / floors;
      const balconyFace = residential && normalZ > 0.65 && length > 16;

      function strip(color: Color, along: number, y: number, width: number, rise: number, depth: number): void {
        add(color, new BoxGeometry(width, rise, depth).rotateY(yaw)
          .translate(x + alongX * along + normalX * depth * 0.38, y, z + alongZ * along + normalZ * depth * 0.38));
      }

      function pane(color: Color, along: number, y: number, width: number, rise: number, offset: number): void {
        add(color, new PlaneGeometry(width, rise).rotateY(yaw + (outward < 0 ? Math.PI : 0))
          .translate(x + alongX * along + normalX * offset, y, z + alongZ * along + normalZ * offset));
      }

      strip(residential ? palette.trim : palette.concrete, length / 2, roofDeck + 0.3,
        length, 0.55, 0.27);

      if (residential && length > 16) {
        for (let bay = 1; bay < bays; bay++) {
          strip(palette.trim, bay * bayWidth, (plinth + roofDeck) / 2,
            bayWidth * 0.12, roofDeck - plinth, 0.2);
        }
      }

      for (let bay = 0; bay < bays; bay++) {
        const along = (bay + 0.5) * bayWidth;
        const balcony = balconyFace && bay % 3 !== 1;
        const glazingWidth = bayWidth * (balcony ? 0.79 : residential ? 0.51 : 0.78);
        for (let floor = 0; floor < floors; floor++) {
          const sill = plinth + floor * floorHeight + floorHeight * 0.24;
          const glazingHeight = floorHeight * (balcony ? 0.63 : 0.55);
          const inset = balcony ? 0.35 : 0.045;
          pane(palette.glass, along, sill + glazingHeight / 2, glazingWidth, glazingHeight, inset);
          if (balcony) {
            pane(palette.trim, along, sill + 0.22, glazingWidth + 0.16, 0.58, 0.61);
            add(palette.trim, new PlaneGeometry(glazingWidth + 0.16, 0.61)
              .rotateX(-Math.PI / 2).rotateY(yaw)
              .translate(x + alongX * along + normalX * 0.305, sill - 0.07,
                z + alongZ * along + normalZ * 0.305));
          }
        }
      }
    }
  }

  if (residential) {
    // The OSM housing bars are rectangles. Fit a roof frame to their long axis,
    // which also turns the roof of the diagonal row by the river.
    const outer = rings[0]!;
    let east = 1, south = 0, longest = 0;
    for (const [index, [x, z]] of outer.entries()) {
      const [endX, endZ] = outer[(index + 1) % outer.length]!;
      const dx = endX - x, dz = endZ - z;
      const length = Math.hypot(dx, dz);
      if (length <= longest) continue;
      const direction = dx < 0 ? -1 : 1;
      east = direction * dx / length;
      south = direction * dz / length;
      longest = length;
    }
    const along = outer.map(([x, z]) => east * x + south * z);
    const across = outer.map(([x, z]) => -south * x + east * z);
    const start = Math.min(...along);
    const length = Math.max(...along) - start;
    const centre = (Math.min(...across) + Math.max(...across)) / 2;
    const depth = Math.max(...across) - Math.min(...across);
    const rise = roof - roofDeck;

    function roofSection(color: Color, begin: number, end: number, width: number, peak: number): void {
      const left = start + length * begin;
      const right = start + length * end;
      const halfWidth = depth * width / 2;
      const inside = [left, right].every(u => [-halfWidth, halfWidth].every(offset => {
        const v = centre + offset;
        return containsPoint(rings, east * u - south * v, south * u + east * v);
      }));
      if (!inside) return;

      const section = new Shape();
      const eave = rise * peak * 0.28;
      section.moveTo(-halfWidth, 0);
      section.lineTo(-halfWidth, eave);
      section.lineTo(0, rise * peak);
      section.lineTo(halfWidth, eave);
      section.lineTo(halfWidth, 0);
      const yaw = Math.atan2(-south, east);
      add(color, new ExtrudeGeometry(section, { depth: right - left, bevelEnabled: false })
        .rotateY(yaw + Math.PI / 2)
        .translate(east * left - south * centre, roofDeck - 0.015,
          south * left + east * centre));
    }

    // A pale east roof section and short tile-coloured volumes sit over the
    // longer terracotta deck. The gaps leave the deck visible between sections.
    roofSection(palette.tile, 0.055, 0.19, 0.72, 0.84);
    roofSection(palette.tile, 0.30, 0.47, 0.74, 1);
    roofSection(palette.tile, 0.55, 0.65, 0.67, 0.76);
    roofSection(palette.trim, 0.68, 0.975, 0.89, 0.78);
  }

  const geometry = mergeGeometries(pieces);
  for (const piece of pieces) piece.dispose();
  if (!geometry) throw new Error('Incompatible Aibo building geometry.');
  return geometry;
}
