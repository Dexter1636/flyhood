import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { gunzipSync } from 'node:zlib';
import { papiWhiteCount, runwayAxis, runwayContains, terminalPrisms } from '../src/airport.ts';
import { trainer } from '../src/flight/aircraft.ts';
import { FlightClock, fixedStep } from '../src/flight/clock.ts';
import { neutral, stepFlight } from '../src/flight/dynamics.ts';
import { airportSpawn, riverSpawn } from '../src/flight/scenarios.ts';
import { BuildingObstacles } from '../src/obstacle-contact.ts';
import { createWorldFinancialCenter } from '../src/lujiazui-towers.ts';
import { Vector3 } from 'three';
import { terrainSurface, TerrainUnavailable } from '../src/flight/terrain-contact.ts';
import { readMapIndex } from '../src/map-index.ts';
import { containsPoint } from '../src/point-in-polygon.ts';
import { TerrainGrid } from '../src/terrain-grid.ts';

const base = new URL('../public/maps/shanghai-city-v2/', import.meta.url);

function terminalSweep(terminals) {
  const buildings = new BuildingObstacles();
  buildings.add(terminals.flatMap(terminalPrisms), 0, 0);
  return (from, to, clearance) => buildings.sweep(from, to, clearance);
}
const { grid, airports } = readMapIndex(JSON.parse(readFileSync(new URL('index.json', base), 'utf8')));
const airport = airports.get('ZSSS');
const pudong = airports.get('ZSPD');
const tiles = new Map();
function tileAt(x, z) {
  const entry = grid.at({ x, z });
  if (!entry) return;
  if (!tiles.has(entry.id)) {
    const tile = JSON.parse(gunzipSync(readFileSync(new URL(entry.id + '.tile', base))));
    tiles.set(entry.id, { ...tile, terrain: new TerrainGrid(grid.tileMetres, grid.segments, tile.terrainDm) });
  }
  return { tile: tiles.get(entry.id), x: x - entry.bounds[0], z: z - entry.bounds[1] };
}
function heightAt(x, z) {
  const local = tileAt(x, z);
  return local?.tile.terrain.height(local.x, local.z);
}
function includesSurface(x, z, surface) {
  const local = tileAt(x, z);
  return local?.tile[surface]?.some(rings => containsPoint(rings, local.x, local.z)) ?? false;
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

for (const [code, airport] of airports) {
  test(`${code} takeoffs and approaches stay on their strips through liftoff, touchdown and braking`, () => {
    const ground = terrainSurface(heightAt, grid.tileMetres / grid.segments, {
      roughGround: (x, z) => !airport.runways.some(runway => runwayContains(runway, x, z)) &&
        !includesSurface(x, z, 'airportPavement'),
      water: (x, z) => includesSurface(x, z, 'water'),
      obstacleSweep: terminalSweep(airport.terminals),
    });
    for (const runway of airport.runways) {
      for (const end of [0, 1]) {
        let departure = airportSpawn(airport, { runway, end }, 'takeoff');
        for (let step = 0; departure.phase === 'ground' && step < 1800; step++) {
          const pitch = Math.hypot(...departure.velocity) > 25 ? 1 : 0;
          departure = stepFlight(departure, { ...neutral, throttle: 1, pitch }, trainer, ground, fixedStep);
        }
        assert.equal(departure.phase, 'airborne');
        assert.ok(runwayContains(runway, departure.position[0], departure.position[2]));

        let state = airportSpawn(airport, { runway, end }, 'approach');
        for (let step = 0; state.phase === 'airborne' && step < 1200; step++) {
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
}

test('the city free-flight spawn and its opening path are over the Huangpu river', () => {
  for (const seconds of [0, 5, 10, 15]) {
    const x = riverSpawn.position[0] + seconds * riverSpawn.velocity[0];
    const z = riverSpawn.position[2] + seconds * riverSpawn.velocity[2];
    assert.ok(includesSurface(x, z, 'water'));
    assert.ok(riverSpawn.position[1] - heightAt(x, z) > 300);
  }
});

test('Pudong separates the coastal water from playable strips and paved practice spawns', () => {
  assert.deepEqual(pudong.runways.map(runway => runway.refs.join('/')), ['17L/35R', '17R/35L', '16R/34L', '16L/34R']);
  assert.equal(pudong.terminals.length, 4);
  assert.ok(pudong.details.stands.some(stand => stand.ref === pudong.details.apron.ref));
  for (const scenario of ['taxi', 'apron']) {
    const { position: [x, , z] } = airportSpawn(pudong, { runway: pudong.runways[0], end: 0 }, scenario);
    assert.equal(heightAt(x, z), pudong.elevation);
    assert.ok(includesSurface(x, z, 'airportPavement'));
    assert.ok(!includesSurface(x, z, 'water'));
  }
  for (const runway of pudong.runways) {
    assert.equal(runway.width, 60);
    for (const end of [0, 1]) {
      const axis = runwayAxis({ runway, end });
      const lighting = pudong.details.approaches[runway.refs[end]];
      for (const [x, y, z] of [...lighting.white, ...lighting.red ?? [], ...lighting.papi]) {
        assert.ok(Math.abs(heightAt(x, z) - y) < 0.03);
      }
      for (const along of [1, 125, 600, axis.length / 2, axis.length - 1]) {
        for (const side of [-29, 0, 29]) {
          const x = axis.x + axis.dx * along - axis.dz * side;
          const z = axis.z + axis.dz * along + axis.dx * side;
          assert.ok(Math.abs(heightAt(x, z) - pudong.elevation) < 0.01 && !includesSurface(x, z, 'water'));
        }
      }
    }
  }
  const coast = terrainSurface(heightAt, grid.tileMetres / grid.segments, {
    roughGround: () => false, water: (x, z) => includesSurface(x, z, 'water'),
  });
  const x = 35000, z = 11500;
  assert.ok(includesSurface(x, z, 'water'));
  const flight = airportSpawn(pudong, { runway: pudong.runways[3], end: 1 }, 'approach');
  const nearWater = { ...flight, position: [x, heightAt(x, z) + trainer.gear.height + 0.01, z] };
  assert.equal(stepFlight(nearWater, neutral, trainer, coast, fixedStep).impactCause, 'water');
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
  assert.equal(hard.impactCause, 'hard-landing');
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
  const taxi = { ...spawn, heading: Math.PI / 2, position: [-3.5, 4.18, 2], velocity: [9, 0, 0] };
  const collision = stepFlight(taxi, neutral, trainer, surface, fixedStep);
  assert.equal(collision.phase, 'impact');
  assert.equal(collision.impactCause, 'obstacle');
  assert.ok(Math.abs(collision.position[0] + 3.43) < 1e-8);
});

test('waiting for terrain consumes no simulation step or accumulated wall time', () => {
  const clock = new FlightClock();
  clock.requested = 10;
  assert.equal(clock.advance(0.2, () => 'waiting'), 1);
  assert.equal(clock.steps, 0);
  assert.equal(clock.rate, 10);
  assert.equal(clock.requested, 10);
  clock.advance(fixedStep, () => {});
  assert.equal(clock.steps, 10);
});

test('a covered terminal drive stays clear below the canopy and solid at the walls', () => {
  const sweep = terminalSweep([{
    rings: [[[0, 0], [20, 0], [20, 20], [0, 20]]], base: 3, roof: 18,
    walls: [[[[0, 0], [5, 0], [5, 20], [0, 20]]]],
  }]);
  assert.equal(sweep([12, 10, -5], [12, 10, 25], 0), undefined);
  assert.equal(sweep([12, 17, -5], [12, 17, 25], 0), 1 / 6);
  assert.equal(sweep([2, 10, -5], [2, 10, 25], 0), 1 / 6);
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

test('an indexed building stops a taxi before the nose enters, including across tile bounds', () => {
  const buildings = new BuildingObstacles();
  // The wall belongs to a tile east of x=1000 but its footprint extends west of the seam.
  const rings = [[[-4, -10], [18, -10], [18, 10], [-4, 10]]];
  const release = buildings.add([{ rings, base: 0, roof: 12 }], 1000, -10);
  const ground = terrainSurface(() => 0, 10, {
    roughGround: () => false,
    obstacleSweep: (from, to) => buildings.sweep(from, to),
  });
  const start = { ...airportSpawn(airport, { runway: airport.runways[0], end: 0 }, 'takeoff'),
    position: [992.55, trainer.gear.height, -10], heading: Math.PI / 2, velocity: [14, 0, 0] };
  const hit = stepFlight(start, neutral, trainer, ground, fixedStep, undefined, fixedStep / 10);
  assert.equal(hit.impactCause, 'obstacle');
  assert.equal(hit.phase, 'impact');
  assert.ok(Math.abs(hit.position[0] + 3.43 - 996) < 1e-8);
  assert.equal(buildings.sweep([980, 20, -10], [1020, 20, -10], 1), undefined);
  release();
  assert.equal(stepFlight(start, neutral, trainer, ground, fixedStep).phase, 'ground');
});

test('an airborne sweep catches a banked wingtip crossing a narrow building even at 10×', () => {
  const buildings = new BuildingObstacles();
  buildings.add([{ rings: [[[4.95, -0.95], [5.45, -0.95], [5.45, -0.9], [4.95, -0.9]]],
    base: 0, roof: 18.6 }], 0, 0);
  const ground = terrainSurface(() => 0, 10, {
    roughGround: () => false, obstacleSweep: (from, to) => buildings.sweep(from, to),
  });
  const start = { ...riverSpawn, position: [0, 20, 0], heading: 0, pitch: 0, bank: Math.PI / 6,
    velocity: [0, 0, -45] };
  const failTouchdown = () => assert.fail('a building impact must not count as a touchdown');
  const hit = stepFlight(start, neutral, trainer, ground, fixedStep, failTouchdown, fixedStep / 10);
  assert.equal(hit.impactCause, 'obstacle');
  assert.ok(Math.abs(hit.position[2] + 0.25) < 0.01);
  assert.deepEqual(hit.velocity, [0, 0, 0]);
  assert.equal(hit.power, 0);
  assert.equal(stepFlight(hit, neutral, trainer, ground, fixedStep), hit);
  assert.equal(stepFlight({ ...start, bank: 0 }, neutral, trainer, ground, fixedStep).phase, 'airborne');
});

test('the transformed landmark collides at its façade and roof, leaving the model opening clear', () => {
  const buildings = new BuildingObstacles();
  const model = createWorldFinancialCenter();
  model.position.set(1060, 4, -1220);
  const release = buildings.add([], 0, 0, [model]);
  const at = (x, y, z) => model.localToWorld(new Vector3(x, y, z)).toArray();
  const facade = buildings.sweep(at(0, 340, 48), at(0, 340, -48));
  assert.ok(facade > 0.25 && facade < 0.5);
  assert.equal(buildings.sweep(at(0, 450, 48), at(0, 450, -48)), undefined);
  assert.ok(buildings.sweep(at(24, 450, 48), at(24, 450, -48)) < 0.5);
  assert.ok(buildings.sweep(at(48, 450, 0), at(0, 450, 0)) < 0.5);
  assert.ok(Math.abs(buildings.sweep(at(0, 502, 0), at(0, 478, 0)) - 10 / 24) < 1e-9);
  release();
  assert.equal(buildings.sweep(at(0, 340, 48), at(0, 340, -48)), undefined);
});
