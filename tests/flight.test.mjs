import assert from 'node:assert/strict';
import { test } from 'node:test';
import { radians, trainer } from '../src/flight/aircraft.ts';
import { FlightClock, fixedStep, maxStepsPerFrame } from '../src/flight/clock.ts';
import { flatSurface, flightReadings, interpolateFlight, neutral, stepFlight } from '../src/flight/dynamics.ts';
import { allowsAcceleration, spawns, surface } from '../src/flight/scenarios.ts';

function step(state, input = neutral, ground = surface) {
  return stepFlight(state, { ...neutral, ...input }, trainer, ground, fixedStep);
}

function fly(initial, seconds, controls = () => neutral) {
  let state = initial;
  for (let i = 0; i < seconds * 60; i++) state = step(state, controls(state, i * fixedStep));
  return state;
}

test('lever and propeller spool respond over time, with forward inertia after closing the throttle', () => {
  const initial = step(spawns.takeoff, { throttle: 1 });
  assert.ok(initial.throttle > 0 && initial.throttle < 0.01);
  assert.ok(initial.power > 0 && initial.power < initial.throttle);
  const rolling = fly(initial, 12, () => ({ throttle: 1 }));
  assert.equal(rolling.phase, 'ground');
  assert.equal(rolling.throttle, 1);
  assert.ok(rolling.velocity[2] < -14);
  const coasting = fly(rolling, 4, () => ({ throttle: -1 }));
  assert.equal(coasting.throttle, 0);
  assert.ok(coasting.velocity[2] < -10);
  const stopped = fly(coasting, 10, () => ({ brake: true }));
  assert.equal(Math.hypot(...stopped.velocity), 0);
  assert.equal(stopped.phase, 'ground');
});

test('keyboard steering turns a rolling airplane without turning it in place', () => {
  assert.equal(fly(spawns.takeoff, 2, () => ({ roll: 1 })).heading, 0);
  const rolling = { ...spawns.takeoff, velocity: [0, 0, -9] };
  const turned = fly(rolling, 3, () => ({ roll: 1 }));
  assert.equal(turned.bank, 0);
  assert.ok(turned.heading > radians(40));
  assert.ok(turned.position[0] > 5);
  assert.equal(turned.position[1], trainer.gear.height);
});

test('rotation lifts off and neutral input continues to climb without recapturing the ground', () => {
  let liftoff;
  const climbed = fly(spawns.takeoff, 39, (state, time) => {
    if (state.phase === 'airborne') liftoff ??= { state, time };
    if (liftoff) assert.equal(state.phase, 'airborne');
    return { throttle: 1, pitch: time >= 11 && !liftoff ? 1 : 0 };
  });
  assert.ok(liftoff.time > 15 && liftoff.time < 28);
  assert.ok(liftoff.state.position[2] > 0);
  assert.ok(climbed.position[1] > 16 && climbed.velocity[1] > 0.5);
});

test('idle glide trades height for sustained forward motion', () => {
  const initial = { ...spawns.cruise, throttle: 0, power: 0 };
  const gliding = fly(initial, 60);
  const readings = flightReadings(gliding, trainer, surface);
  const glideRatio = (initial.position[2] - gliding.position[2]) / (initial.position[1] - gliding.position[1]);
  assert.ok(glideRatio > 8 && glideRatio < 15);
  assert.ok(readings.airspeed > 30 && readings.airspeed < 43);
  assert.ok(gliding.velocity[1] < -1.5 && gliding.velocity[1] > -5);
  assert.equal(readings.stalled, false);
});

test('right and left bank steer both heading and track and recover toward wings level', () => {
  for (const side of [-1, 1]) {
    const turning = fly(spawns.cruise, 6, () => ({ roll: side }));
    assert.ok(turning.position[0] * side > 80);
    assert.ok(turning.velocity[0] * side > 20);
    assert.ok(turning.bank * side > radians(40));
    assert.ok(Math.sin(turning.heading) * side > 0.7);
    assert.ok(Math.abs(turning.position[1] - spawns.cruise.position[1]) < 15);
    assert.ok(Math.abs(fly(turning, 4).bank) < radians(0.5));
  }
});

test('stalled airflow loses lift, and lowering the nose with power recovers airspeed', () => {
  const initial = { ...spawns.cruise, pitch: radians(22), velocity: [0, -7, -23], power: 0, throttle: 0 };
  assert.equal(flightReadings(initial, trainer, surface).stalled, true);
  assert.ok(step(initial).velocity[1] < initial.velocity[1]);
  const recovered = fly(initial, 9, () => ({ pitch: -0.35, throttle: 1 }));
  const readings = flightReadings(recovered, trainer, surface);
  assert.equal(readings.stalled, false);
  assert.ok(readings.airspeed > 36);
  assert.ok(recovered.position[1] > 350);
});

test('simulated approach can land, roll and brake to a stop', () => {
  let touchdown;
  const landed = fly(spawns.approach, 19, state => {
    if (state.phase === 'ground') touchdown ??= state;
    assert.notEqual(state.phase, 'impact');
    return { throttle: -1, brake: state.phase === 'ground' };
  });
  assert.ok(touchdown.position[2] < 290 && touchdown.position[2] > 100);
  assert.ok(touchdown.velocity[2] < -25);
  assert.equal(landed.position[1], trainer.gear.height);
  assert.equal(Math.hypot(...landed.velocity), 0);
});

test('sweep catches a fast descent at the contact point, including on an elevated surface', () => {
  const platform = flatSurface(430);
  const state = {
    ...spawns.cruise, position: [0, 431.7, 40], velocity: [0, -80, -110], pitch: -0.5,
  };
  const hit = step(state, neutral, platform);
  assert.equal(hit.phase, 'impact');
  assert.equal(hit.position[1], 430 + trainer.gear.height);
  assert.ok(hit.position[2] < 40 && hit.position[2] > 39);
  assert.equal(step(hit, neutral, platform), hit);
  assert.equal(platform.sweep([0, 431, 1], [0, 433, -1], trainer.gear.height), undefined);
});

test('render interpolation crosses north by the shorter angle without altering simulation state', () => {
  const before = { ...spawns.cruise, heading: radians(359) };
  const after = { ...spawns.cruise, heading: radians(1), position: [0, 600, 100] };
  const display = interpolateFlight(before, after, 0.5);
  assert.ok(Math.abs(Math.sin(display.heading)) < 1e-10 && Math.cos(display.heading) > 0.99);
  assert.equal(display.position[2], (before.position[2] + 100) / 2);
  assert.equal(before.heading, radians(359));
});

test('1×, 5× and 10× produce identical states at identical step counts across frame rates', () => {
  const expected = fly(spawns.cruise, 10, (_, time) => ({ roll: time < 3 ? 1 : 0 }));
  for (const [rate, frameRate] of [[1, 144], [5, 30], [10, 60]]) {
    const clock = new FlightClock();
    clock.requested = rate;
    let state = spawns.cruise;
    for (let i = 0; i < 10 / rate * frameRate; i++) {
      clock.advance(1 / frameRate, () => allowsAcceleration(state), () => {
        state = step(state, { roll: clock.seconds < 3 ? 1 : 0 });
      });
    }
    assert.equal(clock.steps, 600);
    assert.deepEqual(state, expected);
    assert.equal(clock.overloaded, false);
  }
});

test('acceleration is reevaluated within a frame and restricted near the ground or during descent', () => {
  const clock = new FlightClock();
  clock.requested = 10;
  assert.equal(allowsAcceleration(spawns.takeoff), false);
  assert.equal(allowsAcceleration(spawns.approach), false);
  assert.equal(allowsAcceleration({ ...spawns.cruise, position: [0, 200, 0], velocity: [0, -9, -45] }), false);
  assert.equal(allowsAcceleration(spawns.cruise), true);
  clock.advance(1 / 60, () => clock.steps < 3, () => {});
  assert.equal(clock.steps, 3);
  assert.equal(clock.rate, 1);
  assert.equal(clock.requested, 10);
  clock.advance(1 / 60, () => false, () => {});
  assert.equal(clock.steps, 4);
});

test('frame gaps, overload, impact and reset do not skip or replay simulation steps', () => {
  const clock = new FlightClock();
  clock.requested = 10;
  clock.advance(1.1, () => true, () => assert.fail('long-gap time must not be simulated'));
  clock.advance(0.1, () => true, () => {});
  assert.equal(clock.steps, maxStepsPerFrame);
  assert.equal(clock.seconds, maxStepsPerFrame * fixedStep);
  assert.equal(clock.requested, 1);
  assert.equal(clock.overloaded, true);
  clock.advance(0.1, () => true, () => false);
  assert.equal(clock.steps, maxStepsPerFrame + 1);
  clock.reset();
  assert.equal(clock.seconds, 0);
  assert.equal(clock.overloaded, false);
  assert.equal(clock.advance(0, () => true, () => assert.fail('reset must clear wall time')), 0);
});
