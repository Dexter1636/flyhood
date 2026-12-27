import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { readAirports } from '../src/airport.ts';
import { trainer } from '../src/flight/aircraft.ts';
import { FlightClock, fixedStep } from '../src/flight/clock.ts';
import { flatSurface, neutral, stepFlight } from '../src/flight/dynamics.ts';
import { airportSpawn, spawns } from '../src/flight/scenarios.ts';
import { createChallenge } from '../src/game/challenge.ts';
import { readGame, shanghaiAirports } from '../src/game/config.ts';
import { gameStore } from '../src/game/storage.ts';

const index = new URL('../public/maps/shanghai-city-v2/index.json', import.meta.url);
const airports = readAirports(JSON.parse(readFileSync(index, 'utf8')).airports);
const strip = { runway: { ends: [[0, 0], [0, -2600]], refs: ['36', '18'], width: 45, thresholdInset: 60 }, end: 0 };
const air = { ...spawns.approach, position: [0, 3, -150] };
const ground = { ...spawns.takeoff, position: [0, trainer.gear.height, -150] };
const contact = { position: ground.position, velocity: [0, -1.5, -31] };

function replay(code, mode, hz, rate, flare = false) {
  const airport = airports.get(code);
  const ref = shanghaiAirports[code][mode];
  const runway = airport.runways.find(runway => runway.refs.includes(ref));
  const direction = { runway, end: runway.refs.indexOf(ref) };
  const challenge = createChallenge(mode, direction, airport.elevation);
  const surface = flatSurface(airport.elevation);
  const clock = new FlightClock();
  clock.requested = rate;
  let state = airportSpawn(airport, direction, mode === 'takeoff' ? 'takeoff' : 'approach');
  let flareSteps = 0;
  for (let frame = 0; frame < hz * 55 && !challenge.result; frame++) {
    clock.advance(1 / hz, () => true, () => {
      const flareNow = flare && state.phase === 'airborne' && flareSteps < 15
        && state.position[1] - airport.elevation - trainer.gear.height < 5;
      flareSteps += Number(flareNow);
      const controls = mode === 'takeoff'
        ? { ...neutral, throttle: 1, pitch: state.phase === 'ground' && Math.hypot(...state.velocity) >= 25 ? 1 : 0 }
        : { ...neutral, pitch: Number(flareNow), throttle: -1, brake: state.phase === 'ground' };
      let touchdown;
      const next = stepFlight(state, controls, trainer, surface, fixedStep, sample => { touchdown = sample; });
      challenge.step(state, next, touchdown);
      state = next;
      return !challenge.result;
    });
  }
  return { result: challenge.result, steps: clock.steps };
}

for (const code of Object.keys(shanghaiAirports)) {
  test(`${code} challenges complete and score consistently across frame rates and simulation step batching`, () => {
    for (const mode of ['takeoff', 'landing']) {
      const normal = replay(code, mode, 60, 1);
      assert.ok(normal.result?.score >= 75, JSON.stringify(normal));
      assert.deepEqual(replay(code, mode, 30, 5), normal);
      assert.deepEqual(replay(code, mode, 120, 10), normal);
    }
  });
}

test('flaring a few metres above the runway improves the touchdown score', () => {
  const basic = replay('ZSPD', 'landing', 60, 1).result;
  const flared = replay('ZSPD', 'landing', 60, 1, true).result;
  assert.ok(flared.score >= 90 && flared.score > basic.score);
  assert.ok(flared.components[0].points > basic.components[0].points);
});

test('actual sweep reports touchdown sink before ground motion removes it; impact emits no touchdown', () => {
  const start = { ...air, position: [3, trainer.gear.height + 0.012, -150], velocity: [0, -1.6, -31] };
  let touchdown;
  const next = stepFlight(start, neutral, trainer, flatSurface(0), fixedStep, value => { touchdown = value; });
  assert.equal(next.phase, 'ground');
  assert.equal(next.velocity[1], 0);
  assert.deepEqual(touchdown.position, next.position);
  assert.ok(touchdown.velocity[1] < -1.5 && touchdown.velocity[1] > -1.8);

  const hit = stepFlight({ ...start, velocity: [0, -6, -31] }, neutral, trainer, flatSurface(0), fixedStep,
    () => assert.fail('a hard impact must not register as a landing'));
  assert.equal(hit.phase, 'impact');
});

test('wrong runway, displaced threshold and runway exit prevent completion, and a new run starts clean', () => {
  for (const position of [[50, trainer.gear.height, -150], [0, trainer.gear.height, -25]]) {
    const challenge = createChallenge('landing', strip, 0);
    challenge.step(air, { ...ground, position }, { ...contact, position });
    assert.match(challenge.result.failure, /着陆范围/);
  }
  const landing = createChallenge('landing', strip, 0);
  landing.step(air, ground, contact);
  landing.step(ground, { ...ground, position: [25, trainer.gear.height, -150] });
  assert.match(landing.result.failure, /冲出跑道/);
  const departure = createChallenge('takeoff', strip, 0);
  departure.step(ground, { ...ground, position: [25, trainer.gear.height, -150] });
  assert.match(departure.result.failure, /偏出了/);
  assert.equal(createChallenge('landing', strip, 0).result, undefined);
});

test('a go-around and mid-roll pause leave landing pending until steady stop; result is terminal', () => {
  const challenge = createChallenge('landing', strip, 0);
  for (let i = 0; i < 120; i++) {
    assert.equal(challenge.step(air, { ...air, velocity: [0, 4, -36] }), undefined);
  }
  const rolling = { ...ground, velocity: [0, 0, -5] };
  challenge.step(air, rolling, contact);
  challenge.step(rolling, ground);
  const clock = new FlightClock();
  assert.equal(clock.advance(0.26, () => true, () => assert.fail('paused time must not score')), 0);
  clock.advance(0.1, () => true, () => 'waiting');
  assert.equal(clock.steps, 0);
  assert.equal(challenge.result, undefined);
  for (let i = 0; i < 36; i++) challenge.step(ground, ground);
  const result = challenge.result;
  assert.ok(result.score > 80);
  assert.match(result.components[0].value, /1\.5 m\/s/);
  assert.equal(challenge.step(ground, { ...ground, phase: 'impact', impactCause: 'water' }), result);
});

test('impact reasons are specific and cannot save a score', () => {
  for (const [impactCause, message] of [[undefined, /硬着陆/], ['water', /触水/], ['obstacle', /撞到航站楼/]]) {
    const challenge = createChallenge('landing', strip, 0);
    assert.match(challenge.step(air, { ...air, phase: 'impact', impactCause }).failure, message);
  }
});

test('settings and four independent bests persist; corrupt or blocked storage uses in-memory defaults', () => {
  let value = '{bad JSON';
  const readWrite = () => ({ getItem: () => value, setItem: (_, text) => { value = text; } });
  const store = gameStore(readWrite);
  assert.deepEqual(store.settings, { view: 'chase', muted: false, hints: true });
  store.update({ view: 'cockpit', muted: true, hints: false });
  assert.equal(store.record('ZSSS', 'takeoff', 91), true);
  assert.equal(store.record('ZSSS', 'takeoff', 85), false);
  assert.equal(store.record('ZSSS', 'landing', 75), true);
  assert.equal(store.record('ZSPD', 'takeoff', 80), true);
  const loaded = gameStore(readWrite);
  assert.deepEqual(loaded.settings, { view: 'cockpit', muted: true, hints: false });
  assert.equal(loaded.best('ZSSS', 'takeoff'), 91);
  assert.equal(loaded.best('ZSSS', 'landing'), 75);
  assert.equal(loaded.best('ZSPD', 'takeoff'), 80);
  assert.equal(loaded.best('ZSPD', 'landing'), undefined);
  const blocked = gameStore(() => { throw new Error('blocked'); });
  assert.equal(blocked.record('ZSPD', 'landing', 80), true);
  assert.equal(blocked.best('ZSPD', 'landing'), 80);
});

test('launch accepts valid selections and falls back safely for stale links', () => {
  assert.deepEqual(readGame(new URLSearchParams()), { mode: 'free', airport: undefined, spawn: 'river' });
  assert.deepEqual(readGame(new URLSearchParams('activity=free&airport=ZSPD&spawn=apron')),
    { mode: 'free', airport: 'ZSPD', spawn: 'apron' });
  assert.deepEqual(readGame(new URLSearchParams('activity=landing&airport=bad&spawn=bad')),
    { mode: 'landing', airport: 'ZSSS', spawn: 'takeoff' });
});
