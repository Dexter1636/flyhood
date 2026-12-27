import assert from 'node:assert/strict';
import { test } from 'node:test';
import { radians, trainer } from '../src/flight/aircraft.ts';
import { FlightClock, fixedStep, maxStepsPerFrame } from '../src/flight/clock.ts';
import { flatSurface, flightReadings, interpolateFlight, neutral, stepFlight } from '../src/flight/dynamics.ts';
import { spawns, surface } from '../src/flight/scenarios.ts';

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

test('mixed rudder turns the nose during bank-in and stays coordinated through roll-out', () => {
  const trackError = state => {
    const error = state.heading - Math.atan2(state.velocity[0], -state.velocity[2]);
    return Math.atan2(Math.sin(error), Math.cos(error));
  };
  for (const side of [-1, 1]) {
    const record = state => {
      assert.ok(Math.abs(trackError(state)) < radians(1.5));
    };
    const firstStep = step(spawns.cruise, { roll: side });
    assert.ok(firstStep.rollRate * side > 0 && firstStep.rollRate * side < trainer.controls.maxRollRate / 4);
    assert.ok(firstStep.yawRate * side > 0 && firstStep.yawRate * side < radians(0.5));
    const entry = fly(spawns.cruise, 0.5, () => ({ roll: side }));
    assert.ok(entry.bank * side > radians(7) && entry.bank * side < radians(13));
    assert.ok(Math.sin(entry.heading) * side > radians(0.4));
    assert.ok(Math.sin(entry.heading) * side < radians(1));
    const turning = fly(spawns.cruise, 6, state => {
      record(state);
      return { roll: side };
    });
    assert.ok(turning.position[0] * side > 50);
    assert.ok(turning.velocity[0] * side > 20);
    assert.ok(turning.bank * side > radians(34));
    assert.ok(Math.sin(turning.heading) * side > 0.5);
    assert.ok(turning.position[1] < spawns.cruise.position[1]);
    assert.ok(spawns.cruise.position[1] - turning.position[1] < 22);
    assert.ok(Math.abs(trackError(turning)) < radians(0.5));
    const rolledOut = fly(turning, 3, state => {
      record(state);
      assert.ok(state.yawRate * side > 0);
      return neutral;
    });
    assert.ok(Math.abs(rolledOut.bank) < radians(0.5));
    assert.ok(Math.abs(rolledOut.yawRate) < radians(0.1));
    assert.ok(Math.sin(rolledOut.heading) * side > Math.sin(turning.heading) * side);
  }
});

test('short taps and reversals limit yaw without a flat spin across north', () => {
  const tapped = fly(spawns.cruise, 0.25, () => ({ roll: -1 }));
  const settled = fly(tapped, 3, state => {
    assert.ok(state.yawRate < radians(0.2));
    return neutral;
  });
  assert.ok(Math.sin(settled.heading) < -Math.sin(radians(0.5)));
  assert.ok(settled.heading > radians(357));

  const right = fly(spawns.cruise, 3, () => ({ roll: 1 }));
  const crossover = fly(right, 1, () => ({ roll: -1 }));
  assert.ok(crossover.bank > 0 && crossover.yawRate > 0);
  const reversed = fly(crossover, 2.5, state => {
    assert.ok(Math.abs(state.yawRate) <= trainer.controls.rudder.maxYawRate);
    return { roll: -1 };
  });
  assert.ok(reversed.bank < radians(-30) && reversed.yawRate < radians(-4));
  assert.ok(reversed.heading < right.heading);
});

test('a bank adds partial back pressure and releases it on roll-out without changing pitch trim', () => {
  const turn = { ...neutral, roll: 1 };
  const bareAircraft = { ...trainer, controls: { ...trainer.controls, turnPitchGain: 0 } };
  let bare = spawns.cruise;
  for (let i = 0; i < 360; i++) bare = stepFlight(bare, turn, bareAircraft, surface, fixedStep);

  const banked = fly(spawns.cruise, 6, () => turn);
  assert.ok(banked.pitch > bare.pitch + radians(1) && banked.pitch < bare.pitch + radians(2));
  assert.ok(banked.position[1] > bare.position[1] + 2 && banked.position[1] < spawns.cruise.position[1]);
  assert.ok(Math.abs(fly(banked, 4).pitch - spawns.cruise.pitch) < radians(0.03));
  const pressed = fly(banked, 0.5, () => ({ roll: 1, pitch: -1 }));
  assert.ok(pressed.pitch < banked.pitch - radians(3));

  const alreadyNearStall = { ...banked, velocity: [0, -5, -22], pitch: radians(14), turnPitch: 0 };
  assert.equal(step(alreadyNearStall, turn).turnPitch, 0);
});

test('short pitch commands set a new nose angle, which survives speed and vertical velocity changes', () => {
  for (const direction of [-1, 1]) {
    const firstStep = step(spawns.cruise, { pitch: direction });
    assert.ok(Math.abs(firstStep.pitchRate) < trainer.controls.maxPitchRate / 4);
    const commanded = fly(spawns.cruise, 0.6, () => ({ pitch: direction }));
    const settled = fly(commanded, 1);
    const later = fly(settled, 8, () => ({ throttle: direction === 1 ? -1 : 1 }));
    assert.ok((settled.pitch - spawns.cruise.pitch) * direction > radians(4));
    assert.ok(Math.abs(settled.pitchRate) < radians(0.01));
    assert.ok(Math.abs(later.pitch - settled.pitch) < radians(0.01));
    assert.ok(Math.abs(later.velocity[2] - settled.velocity[2]) > 3);
    assert.ok((later.position[1] - spawns.cruise.position[1]) * direction > 8);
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
  const after = { ...spawns.cruise, heading: radians(1), position: [0, 600, 100], velocity: [4, -2, -41],
    rollRate: 0.2, yawRate: 0.1 };
  const display = interpolateFlight(before, after, 0.5);
  assert.ok(Math.abs(Math.sin(display.heading)) < 1e-10 && Math.cos(display.heading) > 0.99);
  assert.equal(display.position[2], (before.position[2] + 100) / 2);
  assert.deepEqual(display.velocity, [2, -1, -43]);
  assert.equal(display.rollRate, 0.1);
  assert.equal(display.yawRate, 0.05);
  assert.equal(before.heading, radians(359));
});

test('1×, 5× and 10× produce identical states at identical step counts across frame rates', () => {
  const expected = fly(spawns.cruise, 10, (_, time) => ({ roll: time < 3 ? 1 : 0 }));
  for (const [rate, frameRate] of [[1, 144], [5, 30], [10, 60]]) {
    const clock = new FlightClock();
    clock.requested = rate;
    let state = spawns.cruise;
    for (let i = 0; i < 10 / rate * frameRate; i++) {
      clock.advance(1 / frameRate, () => {
        state = step(state, { roll: clock.seconds < 3 ? 1 : 0 });
      });
    }
    assert.equal(clock.steps, 600);
    assert.deepEqual(state, expected);
    assert.equal(clock.overloaded, false);
  }
});

test('ground and low approach run at 10× and can switch rates mid-flight', () => {
  for (const spawn of [spawns.takeoff, spawns.approach]) {
    let state = spawn;
    const clock = new FlightClock();
    const advance = () => clock.advance(1 / 60, inputStep => {
      state = stepFlight(state, neutral, trainer, surface, fixedStep, undefined, inputStep);
    });
    clock.requested = 10;
    advance();
    assert.equal(clock.steps, 10);
    assert.equal(clock.rate, 10);
    clock.requested = 5;
    advance();
    assert.equal(clock.steps, 15);
    clock.requested = 1;
    advance();
    assert.equal(clock.steps, 16);
  }
});

test('short keyboard input and release retain their wall-clock sensitivity at every rate', () => {
  function tap(rate) {
    const clock = new FlightClock();
    clock.requested = rate;
    let state = spawns.cruise;
    for (let frame = 0; frame < 24; frame++) {
      const input = frame < 6 ? { ...neutral, pitch: -1, roll: 1, throttle: -1 } : neutral;
      clock.advance(1 / 60, inputStep => {
        state = stepFlight(state, input, trainer, surface, fixedStep, undefined, inputStep);
      });
    }
    return { state, seconds: clock.seconds };
  }
  const normal = tap(1);
  for (const rate of [5, 10]) {
    const fast = tap(rate);
    assert.equal(fast.seconds, normal.seconds * rate);
    assert.ok(Math.abs(fast.state.pitch - normal.state.pitch) < radians(0.25));
    assert.ok(Math.abs(fast.state.bank - normal.state.bank) < radians(0.3));
    assert.ok(Math.abs(fast.state.throttle - normal.state.throttle) < 1e-8);
    assert.ok(fast.state.position[2] < normal.state.position[2] - 40);
  }
});

test('frame gaps, overload, impact and reset do not skip or replay simulation steps', () => {
  const clock = new FlightClock();
  clock.requested = 10;
  clock.advance(1.1, () => assert.fail('long-gap time must not be simulated'));
  clock.advance(0.1, () => {});
  assert.equal(clock.steps, maxStepsPerFrame);
  assert.equal(clock.seconds, maxStepsPerFrame * fixedStep);
  assert.equal(clock.requested, 10);
  assert.equal(clock.overloaded, true);
  clock.advance(0.1, () => false);
  assert.equal(clock.steps, maxStepsPerFrame + 1);
  clock.reset();
  assert.equal(clock.seconds, 0);
  assert.equal(clock.overloaded, false);
  assert.equal(clock.advance(0, () => assert.fail('reset must clear wall time')), 0);
});
