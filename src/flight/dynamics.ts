import type { Aircraft } from './aircraft.ts';

export type Vector = readonly [x: number, y: number, z: number];
export type Controls = Readonly<{ pitch: number; roll: number; throttle: number; brake: boolean }>;
export const neutral: Controls = { pitch: 0, roll: 0, throttle: 0, brake: false };

export type FlightState = Readonly<{
  position: Vector;
  velocity: Vector;
  heading: number;
  pitch: number;
  bank: number;
  throttle: number;
  power: number;
  phase: 'ground' | 'airborne' | 'impact';
}>;

export type SurfaceContact = { fraction: number; elevation: number };
export interface FlightSurface {
  elevationAt(position: Vector): number;
  sweep(from: Vector, to: Vector, clearance: number): SurfaceContact | undefined;
}

const gravity = 9.81;
const airDensity = 1.225;
const circle = 2 * Math.PI;
const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));
const dot = (a: Vector, b: Vector) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const scale = (v: Vector, factor: number): Vector => [v[0] * factor, v[1] * factor, v[2] * factor];
const add = (a: Vector, b: Vector): Vector => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const cross = (a: Vector, b: Vector): Vector => [
  a[1] * b[2] - a[2] * b[1],
  a[2] * b[0] - a[0] * b[2],
  a[0] * b[1] - a[1] * b[0],
];
const magnitude = (v: Vector) => Math.hypot(...v);
const unit = (v: Vector): Vector => scale(v, 1 / (magnitude(v) || 1));
const lerp = (a: number, b: number, fraction: number) => a + (b - a) * fraction;
const lerpVector = (a: Vector, b: Vector, fraction: number): Vector => add(a, scale(add(b, scale(a, -1)), fraction));
const headingVector = (heading: number): Vector => [Math.sin(heading), 0, -Math.cos(heading)];
const wrappedHeading = (heading: number) => (heading + circle) % circle;

function basis(heading: number, pitch: number, bank: number) {
  const horizontal = headingVector(heading);
  const forward: Vector = [
    horizontal[0] * Math.cos(pitch), Math.sin(pitch), horizontal[2] * Math.cos(pitch),
  ];
  const levelRight: Vector = [Math.cos(heading), 0, Math.sin(heading)];
  const levelUp = cross(levelRight, forward);
  const right = add(scale(levelRight, Math.cos(bank)), scale(levelUp, -Math.sin(bank)));
  return { forward, right, up: cross(right, forward) };
}

export function flatSurface(elevation: number): FlightSurface {
  return {
    elevationAt: () => elevation,
    sweep(from, to, clearance) {
      const height = elevation + clearance;
      if (to[1] > height || to[1] >= from[1]) return;
      return { fraction: clamp((from[1] - height) / (from[1] - to[1]), 0, 1), elevation };
    },
  };
}

// Phase 02 uses still air. Velocity and airflow angles are expressed in the same world basis.
export function flightReadings(state: FlightState, aircraft: Aircraft, surface: FlightSurface) {
  const { forward, up } = basis(state.heading, state.pitch, state.bank);
  const airspeed = magnitude(state.velocity);
  const angleOfAttack = airspeed > 1 ? Math.atan2(-dot(state.velocity, up), dot(state.velocity, forward)) : 0;
  return {
    airspeed,
    angleOfAttack,
    height: Math.max(0, state.position[1] - surface.elevationAt(state.position) - aircraft.gear.height),
    stalled: state.phase === 'airborne' && Math.abs(angleOfAttack) >= aircraft.wing.criticalAngle,
  };
}

export function interpolateFlight(previous: FlightState, current: FlightState, alpha: number): FlightState {
  const headingDelta = Math.atan2(
    Math.sin(current.heading - previous.heading), Math.cos(current.heading - previous.heading),
  );
  return {
    ...current,
    position: lerpVector(previous.position, current.position, alpha),
    heading: wrappedHeading(previous.heading + headingDelta * alpha),
    pitch: lerp(previous.pitch, current.pitch, alpha),
    bank: lerp(previous.bank, current.bank, alpha),
    power: lerp(previous.power, current.power, alpha),
  };
}

function settle(current: number, target: number, response: number, maxRate: number, dt: number): number {
  return current + clamp((target - current) * response, -maxRate, maxRate) * dt;
}

function aerodynamicAcceleration(
  velocity: Vector, orientation: ReturnType<typeof basis>, aircraft: Aircraft, power: number,
): Vector {
  const { forward, right, up } = orientation;
  const speed = magnitude(velocity);
  const alpha = Math.atan2(-dot(velocity, up), dot(velocity, forward));
  const { wing, thrust, mass } = aircraft;
  const attachedAngle = clamp(alpha, -wing.criticalAngle, wing.criticalAngle);
  const excess = Math.abs(alpha - attachedAngle);
  const separation = clamp(1 - excess * wing.stalledLiftSlope, wing.minimumStalledLift, 1);
  const liftCoefficient = (wing.liftAtZero + wing.liftSlope * attachedAngle) * separation;
  const dragCoefficient = wing.parasiticDrag + wing.inducedDrag * liftCoefficient ** 2
    + wing.stallDrag * Math.sin(excess) ** 2;
  const pressureArea = 0.5 * airDensity * speed ** 2 * aircraft.wingArea;
  const lift = scale(unit(cross(right, velocity)), pressureArea * liftCoefficient);
  const drag = scale(unit(velocity), -pressureArea * dragCoefficient);
  const sideslip = scale(right, -pressureArea * wing.sideDamping * dot(unit(velocity), right));
  const propulsion = scale(forward, power * thrust.static * Math.max(0, 1 - speed / thrust.fadeSpeed));
  return add(scale(add(add(lift, drag), add(sideslip, propulsion)), 1 / mass), [0, -gravity, 0]);
}

export function stepFlight(
  state: FlightState, input: Controls, aircraft: Aircraft, surface: FlightSurface, dt: number,
): FlightState {
  if (state.phase === 'impact') return state;

  const { controls, gear, wing, thrust } = aircraft;
  const onGround = state.phase === 'ground';
  const speed = magnitude(state.velocity);
  const throttle = clamp(state.throttle + input.throttle * thrust.leverPerSecond * dt, 0, 1);
  const power = settle(state.power, throttle, thrust.spoolPerSecond, 1, dt);
  const bank = settle(
    state.bank, onGround ? 0 : input.roll * controls.maxBank, controls.attitudeResponse, controls.maxRollRate, dt,
  );
  const turnRate = onGround
    ? input.roll * gear.steeringRate * clamp(speed / 7, 0, 1) * clamp(18 / Math.max(speed, 1), 0.24, 1)
    : gravity * Math.tan(bank) / Math.max(speed, gear.rotationSpeed);
  const heading = wrappedHeading(state.heading + turnRate * dt);

  let pitchTarget: number;
  if (onGround) {
    const rotationAuthority = clamp((speed - gear.rotationSpeed + 5) / 5, 0, 1);
    pitchTarget = Math.max(0, input.pitch) * gear.rotationPitch * rotationAuthority;
  } else {
    // At low power, trim for a glide rather than pitching up to hold altitude as speed falls.
    // The AoA limiter uses the same rate-limited pitch response, so abrupt flight can still stall.
    const trimSpeed = Math.max(speed, lerp(controls.glideTrimSpeed, gear.rotationSpeed, power));
    const climbBlend = clamp((controls.climbTrimSpeed - speed) / (controls.climbTrimSpeed - gear.rotationSpeed), 0, 1);
    const trim = (
      aircraft.mass * gravity / (0.5 * airDensity * trimSpeed ** 2
        * aircraft.wingArea * Math.cos(bank)) - wing.liftAtZero
    ) / wing.liftSlope + controls.lowSpeedClimbBias * power * climbBlend - controls.glidePitchBias * (1 - power);
    const command = trim + input.pitch * (input.pitch < 0 ? controls.maxPitchDown : controls.maxPitchUp);
    const flightPath = Math.atan2(state.velocity[1], Math.hypot(state.velocity[0], state.velocity[2]));
    const protectedPitch = flightPath + wing.criticalAngle - controls.protectionMargin;
    pitchTarget = clamp(Math.min(command, protectedPitch), -controls.maxPitchDown, controls.maxPitchUp);
  }
  const pitch = settle(state.pitch, pitchTarget, controls.attitudeResponse, controls.maxPitchRate, dt);
  const orientation = basis(heading, pitch, bank);
  const groundDirection = headingVector(heading);
  const velocity = onGround ? scale(groundDirection, speed) : state.velocity;
  const acceleration = aerodynamicAcceleration(velocity, orientation, aircraft, power);
  const next = { ...state, heading, pitch, bank, throttle, power };

  function rollOnSurface(position: Vector, rollingSpeed: number): FlightState {
    return {
      ...next,
      position: [position[0], surface.elevationAt(position) + gear.height, position[2]],
      velocity: scale(groundDirection, rollingSpeed),
      phase: 'ground',
    };
  }

  if (onGround && (speed < gear.rotationSpeed || acceleration[1] <= 0 || input.brake)) {
    const resistance = gear.rollingDeceleration + (input.brake ? gear.brakingDeceleration : 0);
    const rollingSpeed = Math.max(0, speed + (dot(acceleration, groundDirection) - resistance) * dt);
    return rollOnSurface(add(state.position, scale(groundDirection, rollingSpeed * dt)), rollingSpeed);
  }

  const nextVelocity = add(velocity, scale(acceleration, dt));
  const position = add(state.position, scale(nextVelocity, dt));
  const contact = surface.sweep(state.position, position, gear.height);
  if (!contact) return { ...next, position, velocity: nextVelocity, phase: 'airborne' };

  const impactPoint = lerpVector(state.position, position, contact.fraction);
  const impactVelocity = lerpVector(velocity, nextVelocity, contact.fraction);
  const impactPitch = lerp(state.pitch, pitch, contact.fraction);
  const impactBank = lerp(state.bank, bank, contact.fraction);
  if (impactVelocity[1] < -gear.maxSinkRate || Math.abs(impactBank) > gear.maxBank
    || impactPitch < gear.minPitch || impactPitch > gear.maxPitch) {
    return {
      ...next,
      position: [impactPoint[0], contact.elevation + gear.height, impactPoint[2]],
      velocity: [0, 0, 0],
      pitch: impactPitch,
      bank: impactBank,
      phase: 'impact',
    };
  }

  // Ground contact captures the forward component and removes the sink and sideways slip.
  return rollOnSurface(impactPoint, Math.max(0, dot(impactVelocity, groundDirection)));
}
