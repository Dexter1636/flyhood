import assert from 'node:assert/strict';
import { test } from 'node:test';
import { trainer } from '../src/flight/aircraft.ts';
import { fixedStep } from '../src/flight/clock.ts';
import { flightReadings, neutral, stepFlight } from '../src/flight/dynamics.ts';
import { spawns } from '../src/flight/scenarios.ts';
import { terrainSurface } from '../src/flight/terrain-contact.ts';
import { RoadDecks } from '../src/road-contact.ts';
import { createChallenge } from '../src/game/challenge.ts';

const east = Math.PI / 2;
const deck = (x0, x1, y0, y1 = y0, width = 16) =>
  [[[x0, y0, -width / 2], [x1, y1, -width / 2], [x1, y1, width / 2], [x0, y0, width / 2]], 2];

function island() {
  const roads = new RoadDecks();
  const surface = terrainSurface(() => 0, 10, { roughGround: () => true, water: () => true, roadDecks: roads });
  return { roads, surface };
}

test('deck volumes catch side and bottom hits while stacked spans leave usable air between them', () => {
  const { roads } = island();
  const release = roads.add({ decks: [deck(-8, 14, 14, 16), deck(-8, 14, 25)] }, 1000, 0);
  assert.equal(roads.obstacleSweep([995, 13.5, -20], [995, 13.5, 20], false), 0.3);
  assert.ok(roads.obstacleSweep([995, 11, 0], [995, 16, 0], true) < 0.5);
  assert.equal(roads.obstacleSweep([995, 18, -20], [995, 18, 20], false), undefined);
  assert.equal(roads.supportSweep([995, 18, 0], [995, 13, 0], trainer.gear.height)?.elevation, 14 + 3 * 2 / 22);
  assert.equal(roads.supportSweep([995, 13, 0], [995, 18, 0], 0), undefined);
  release();
  assert.equal(roads.obstacleSweep([995, 13.5, -20], [995, 13.5, 20], false), undefined);
  assert.equal(roads.at([995, 14, 0], 1), undefined);
});

test('safe touchdown over water can brake across a tile seam and take off again', () => {
  const { roads, surface } = island();
  roads.add({ decks: [deck(0, 100, 15, 16)] }, 0, 0);
  roads.add({ decks: [deck(0, 900, 16, 16)] }, 100, 0);
  let state = { ...spawns.approach, heading: east, position: [65, 16.85, 0], velocity: [29, -1.3, 0] };
  let touchdown;
  for (let step = 0; state.phase === 'airborne' && step < 100; step++) {
    state = stepFlight(state, neutral, trainer, surface, fixedStep, value => { touchdown = value; });
  }
  assert.equal(state.phase, 'ground');
  assert.equal(touchdown?.onRoadDeck, true);
  assert.ok(flightReadings(state, trainer, surface).height < 1e-8);
  for (let i = 0; i < 700; i++) state = stepFlight(state, { ...neutral, brake: true }, trainer, surface, fixedStep);
  assert.equal(state.phase, 'ground');
  assert.equal(state.onRoadDeck, true);
  assert.ok(state.position[0] > 100);
  assert.equal(state.position[1], 16 + trainer.gear.height);
  assert.equal(Math.hypot(...state.velocity), 0);
  for (let i = 0; i < 1800 && state.phase === 'ground'; i++) {
    const pitch = Math.hypot(...state.velocity) >= trainer.gear.rotationSpeed ? 1 : 0;
    state = stepFlight(state, { ...neutral, pitch, throttle: 1 }, trainer, surface, fixedStep);
  }
  assert.equal(state.phase, 'airborne');
  assert.ok(state.velocity[1] > 0 && state.position[0] < 1000);
  assert.equal(state.onRoadDeck, undefined);
});

test('unsafe bridge approaches distinguish hard touchdown, missed footing and structure hits', () => {
  const { roads, surface } = island();
  roads.add({ decks: [deck(0, 100, 15)], guideways: [deck(0, 100, 30, 30, 3)] }, 0, 0);
  const state = { ...spawns.approach, heading: east, position: [40, 16.2, 0], velocity: [29, -8, 0] };
  assert.equal(stepFlight(state, neutral, trainer, surface, fixedStep).impactCause, 'hard-landing');
  const edge = { ...state, position: [40, 16.2, 7.8], velocity: [29, -3, 0] };
  assert.equal(stepFlight(edge, neutral, trainer, surface, fixedStep).impactCause, 'bridge');
  const sideways = { ...state, velocity: [10, -3, 27] };
  assert.equal(stepFlight(sideways, neutral, trainer, surface, fixedStep).impactCause, 'bridge');
  const guideway = { ...state, position: [40, 32, 0], velocity: [29, -15, 0] };
  assert.equal(roads.supportSweep(guideway.position, [42, 28, 0], trainer.gear.height), undefined);
  assert.equal(stepFlight(guideway, neutral, trainer, surface, 0.1).impactCause, 'bridge');
});

test('running out of bridge at low speed starts a fall from bridge height', () => {
  const { roads, surface } = island();
  roads.add({ decks: [deck(0, 100, 15)] }, 0, 0);
  const start = { ...spawns.takeoff, heading: east, position: [99.97, 16.18, 0], velocity: [12, 0, 0], onRoadDeck: true };
  let state = stepFlight(start, neutral, trainer, surface, fixedStep);
  assert.equal(state.phase, 'airborne');
  assert.ok(state.position[1] > 16 && state.velocity[1] < 0);
  assert.equal(state.onRoadDeck, undefined);
  for (let i = 0; i < 240 && state.phase === 'airborne'; i++) state = stepFlight(state, neutral, trainer, surface, fixedStep);
  assert.equal(state.impactCause, 'water');
});

test('landing on roads above the runway remains ineligible for a challenge score', () => {
  const runway = { ends: [[0, 0], [0, -2000]], width: 45, refs: ['36', '18'] };
  const challenge = createChallenge('landing', { runway, end: 0 }, 0);
  const air = { ...spawns.approach, position: [0, 16.19, -500] };
  const ground = { ...air, phase: 'ground', onRoadDeck: true };
  assert.ok('failure' in challenge.step(air, ground, { position: ground.position, velocity: air.velocity, onRoadDeck: true }));
});
