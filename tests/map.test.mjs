import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import assert from 'node:assert/strict';
import test from 'node:test';

import { readMapIndex } from '../src/map-index.ts';
import { TerrainGrid } from '../src/terrain-grid.ts';

const packageUrl = new URL('../public/maps/shanghai-pipeline-v2/', import.meta.url);
const manifest = JSON.parse(readFileSync(new URL('index.json', packageUrl), 'utf8'));
const { tiles, grid } = readMapIndex(manifest);

test('terrain query uses the visible triangle on each side of its diagonal', () => {
  const terrain = new TerrainGrid(100, 1, [0, 100, 200, 500]);
  assert.equal(terrain.height(25, 25), 7.5);
  assert.equal(terrain.height(75, 75), 32.5);
  assert.equal(terrain.height(100, 100), 50);
  assert.throws(() => new TerrainGrid(100, 1, [0, 100, null, 500]), /elevation grid/);
});

test('city index rejects holes, duplicate tiles and misplaced IDs', () => {
  assert.throws(() => readMapIndex({ ...manifest, tiles: tiles.slice(1) }), /Incomplete/);
  assert.throws(() => readMapIndex({ ...manifest, tiles: [...tiles, tiles[0]] }), /duplicate/);
  assert.throws(() => readMapIndex({ ...manifest, tiles: [{ ...tiles[0], id: '1_0' }, ...tiles.slice(1)] }), /Invalid/);
});

test('cross-tile terrain readiness requires every intervening tile', () => {
  const first = { x: -1500, z: 500 };
  const last = { x: 1500, z: 600 };
  assert.equal(grid.at(first).id, '-2_0');
  assert.equal(grid.at(last).id, '1_0');
  assert.equal(grid.coversSegment(first, last, id => id !== '0_0'), false);
  assert.equal(grid.coversSegment(first, last, () => true), true);
  assert.equal(grid.coversSegment(last, first, () => true), true);
  assert.equal(grid.coversSegment(first, { x: 2000, z: 500 }, () => true), false);
  const diagonal = [];
  assert.equal(grid.coversSegment({ x: -1500, z: -1500 }, { x: 1500, z: 1500 }, id => {
    diagonal.push(id);
    return true;
  }), true);
  assert.deepEqual(diagonal, ['-2_-2', '-1_-1', '0_0', '1_1']);
});

test('every east/west and north/south pair of packaged terrain tiles shares exact edge heights', () => {
  const decoded = new Map(tiles.map(({ id }) => {
    const payload = JSON.parse(gunzipSync(readFileSync(new URL(`${id}.tile`, packageUrl))));
    return [id, new TerrainGrid(grid.tileMetres, grid.segments, payload.terrainDm)];
  }));
  const { segments } = grid;
  let seams = 0;
  for (const [id, terrain] of decoded) {
    const [col, row] = id.split('_').map(Number);
    const east = decoded.get(`${col + 1}_${row}`);
    const south = decoded.get(`${col}_${row + 1}`);
    for (let i = 0; i <= segments; i++) {
      if (east) assert.equal(terrain.vertex(segments, i), east.vertex(0, i));
      if (south) assert.equal(terrain.vertex(i, segments), south.vertex(i, 0));
    }
    seams += Number(Boolean(east)) + Number(Boolean(south));
  }
  assert.equal(seams, 24);
});
