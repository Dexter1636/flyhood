import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { gunzipSync } from 'node:zlib';
import { papiWhiteCount, runwayAxis, runwayContains } from '../src/airport.ts';
import { trainer } from '../src/flight/aircraft.ts';
import { FlightClock, fixedStep } from '../src/flight/clock.ts';
import { neutral, stepFlight } from '../src/flight/dynamics.ts';
import { airportSpawn, allowsAcceleration } from '../src/flight/scenarios.ts';
import { terminalSweep } from '../src/flight/terminal-contact.ts';
import { terrainSurface, TerrainUnavailable } from '../src/flight/terrain-contact.ts';
import { readMapIndex } from '../src/map-index.ts';
import { TerrainGrid } from '../src/terrain-grid.ts';

const base = new URL('../public/maps/shanghai-city-v2/', import.meta.url);
const { grid, airports } = readMapIndex(JSON.parse(readFileSync(new URL('index.json', base), 'utf8')));
const airport = airports.get('ZSSS');
const tiles = new Map();
function heightAt(x, z) {
  const entry = grid.at({ x, z });
  if (!entry) return;
  if (!tiles.has(entry.id)) {
    const { terrainDm } = JSON.parse(gunzipSync(readFileSync(new URL(entry.id + '.tile', base))));
    tiles.set(entry.id, new TerrainGrid(grid.tileMetres, grid.segments, terrainDm));
  }
  return tiles.get(entry.id).height(x - entry.bounds[0], z - entry.bounds[1]);
}

test('mapped runway grade, directions, lateral edges and ends agree at both Hongqiao strips', () => {
  assert.equal(airport.runways.length, 2);
  const taxi = airportSpawn(airport, { runway: airport.runways[0], end: 0 }, 'taxi');
  assert.equal(heightAt(taxi.position[0], taxi.position[2]), airport.elevation);
  for (const runway of airport.runways) {
    for (const end of [0, 1]) {
      const axis = runwayAxis({ runway, end });
      assert.ok(axis.length > 3200 && axis.length < 3500);
      for (const along of [-1, 1, axis.length / 2, axis.length - 1, axis.length + 1]) {
        for (const side of [-runway.width / 2 - 1, -runway.width / 2 + 0.1, 0, runway.width / 2 + 1]) {
          const x = axis.x + axis.dx * along - axis.dz * side;
          const z = axis.z + axis.dz * along + axis.dx * side;
          assert.ok(Math.abs(heightAt(x, z) - airport.elevation) < 1e-8);
          assert.equal(runwayContains(runway, x, z), along > 0 && along < axis.length && Math.abs(side) < runway.width / 2);
        }
      }
      const spawn = airportSpawn(airport, { runway, end }, 'takeoff');
      assert.equal(spawn.heading, axis.heading);
      assert.equal(spawn.position[1], airport.elevation + trainer.gear.height);
    }
  }
});

test('all four approaches stay at 1×, touch down within their declared strips and brake to rest', () => {
  const ground = terrainSurface(heightAt, grid.tileMetres / grid.segments);
  for (const runway of airport.runways) {
    for (const end of [0, 1]) {
      let state = airportSpawn(airport, { runway, end }, 'approach');
      for (let step = 0; state.phase === 'airborne' && step < 1200; step++) {
        assert.equal(allowsAcceleration(state, ground), false);
        state = stepFlight(state, { ...neutral, throttle: -1 }, trainer, ground, fixedStep);
      }
      assert.equal(state.phase, 'ground');
      const axis = runwayAxis({ runway, end });
      const touchdown = (state.position[0] - axis.x) * axis.dx + (state.position[2] - axis.z) * axis.dz;
      assert.ok(touchdown > (runway.thresholdInset ?? 0), 'touchdown before the displaced threshold');
      assert.ok(runwayContains(runway, state.position[0], state.position[2]));
      for (let step = 0; step < 720; step++) {
        state = stepFlight(state, { ...neutral, brake: true }, trainer, ground, fixedStep);
      }
      assert.ok(runwayContains(runway, state.position[0], state.position[2]));
      assert.equal(Math.hypot(...state.velocity), 0);
    }
  }
});

test('swept terrain catches a diagonal ridge between two clear endpoints and rejects unloaded cells', () => {
  const grid = new TerrainGrid(10, 1, [0, 100, 100, 0]);
  const ground = terrainSurface((x, z) => x < 10 ? grid.height(x, z) : undefined, 10);
  const hit = ground.sweep([1, 7, 1], [9, 7, 9], 1);
  assert.equal(hit.fraction, 0.25);
  assert.equal(hit.elevation, 6);
  assert.throws(() => ground.sweep([8, 30, 8], [11, 30, 8], 1), TerrainUnavailable);
  assert.equal(ground.sweep([2, 3, 1], [2, 9, 1], 0), undefined);
});

test('hard descent, water contact and terminal crossing record different impacts', () => {
  const ground = terrainSurface(heightAt, grid.tileMetres / grid.segments);
  const runway = airport.runways[0];
  const spawn = airportSpawn(airport, { runway, end: 0 }, 'takeoff');
  const state = { ...spawn, position: [spawn.position[0], spawn.position[1] + 0.1, spawn.position[2]],
    phase: 'airborne', velocity: [0, -50, 0] };
  const hard = stepFlight(state, neutral, trainer, ground, fixedStep);
  assert.equal(hard.phase, 'impact');
  assert.equal(hard.position[1], spawn.position[1]);
  assert.equal(hard.impactCause, undefined);
  const water = terrainSurface(heightAt, grid.tileMetres / grid.segments, {
    roughGround: () => false, water: () => true, obstacleSweep: () => undefined,
  });
  assert.equal(stepFlight(state, neutral, trainer, water, fixedStep).impactCause, 'water');

  const terminal = { rings: [[[0, 0], [5, 0], [5, 5], [0, 5]]], base: 3, roof: 18 };
  const obstacleSweep = terminalSweep([terminal]);
  assert.equal(obstacleSweep([-5, 4, 2], [10, 4, 2], 1), 1 / 3);
  assert.equal(obstacleSweep([-5, 30, 2], [10, 30, 2], 1), undefined);
  assert.equal(obstacleSweep([2, 24, 2], [2, 4, 2], 1), 0.25);
  const surface = terrainSurface(() => 3, 10, { roughGround: () => false, obstacleSweep });
  const taxi = { ...spawn, heading: Math.PI / 2, position: [-0.05, 4.18, 2], velocity: [9, 0, 0] };
  const collision = stepFlight(taxi, neutral, trainer, surface, fixedStep);
  assert.equal(collision.phase, 'impact');
  assert.equal(collision.impactCause, 'obstacle');
  assert.ok(Math.abs(collision.position[0]) < 1e-8);
});

test('waiting for terrain consumes no simulation step or accumulated wall time', () => {
  const clock = new FlightClock();
  clock.requested = 10;
  assert.equal(clock.advance(0.2, () => true, () => 'waiting'), 1);
  assert.equal(clock.steps, 0);
  assert.equal(clock.rate, 1);
  assert.equal(clock.requested, 10);
  clock.advance(fixedStep, () => false, () => {});
  assert.equal(clock.steps, 1);
});

test('Hongqiao preserves chart thresholds and keeps the apron and approach assets on the city terrain', () => {
  assert.deepEqual(airport.runways.map(({ refs, width, thresholdInset, endInset }) =>
    [refs.join('/'), width, thresholdInset, endInset]), [
    ['18L/36R', 45, 100, 100],
    ['18R/36L', 60, 300, 150],
  ]);
  const { apron, approaches, stands, bridges, holds, tower } = airport.details;
  assert.equal(apron.ref, '263');
  assert.ok(stands.some(stand => stand.ref === apron.ref));
  assert.ok(bridges.length >= 8 && holds.length >= 30);
  const state = airportSpawn(airport, { runway: airport.runways[0], end: 0 }, 'apron');
  assert.ok(Math.abs(state.heading - 1.5 * Math.PI) < 0.08);
  assert.ok(Math.abs(heightAt(state.position[0], state.position[2]) - airport.elevation) < 0.01);

  for (const runway of airport.runways) {
    for (const end of [0, 1]) {
      const axis = runwayAxis({ runway, end });
      const entry = approaches[runway.refs[end]];
      assert.ok(entry.white.length > 45 && entry.papi.length === 4);
      const first = entry.white[1];
      const along = (first[0] - axis.x) * axis.dx + (first[2] - axis.z) * axis.dz;
      assert.ok(Math.abs(along - runway.thresholdInset + 30) < 0.02);
      for (const [x, y, z] of [...entry.white, ...entry.red ?? [], ...entry.papi]) {
        assert.ok(Math.abs(heightAt(x, z) - y) < 0.03);
      }
    }
  }
  assert.ok(Math.abs(heightAt(tower[0], tower[2]) - tower[1]) < 0.03);
  assert.equal(papiWhiteCount(100 * Math.tan(2 * Math.PI / 180), 100), 0);
  assert.equal(papiWhiteCount(100 * Math.tan(3 * Math.PI / 180), 100), 2);
  assert.equal(papiWhiteCount(100 * Math.tan(4 * Math.PI / 180), 100), 4);
});
