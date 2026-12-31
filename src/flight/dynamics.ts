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
  pitchRate: number;
  turnPitch: number;
  rollRate: number;
  yawRate: number;
  throttle: number;
  power: number;
  phase: 'ground' | 'airborne' | 'impact';
  impactCause?: 'obstacle' | 'water' | 'hard-landing';
}>;

export type Touchdown = Readonly<{ position: Vector; velocity: Vector }>;
export type SurfaceContact = { fraction: number; elevation: number };
export interface FlightSurface {
  elevationAt(position: Vector): number;
  extraRollingDeceleration?(position: Vector): number;
  isWater?(position: Vector): boolean;
  obstacleSweep?(from: Vector, to: Vector): number | undefined;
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
const angleDifference = (from: number, to: number) => Math.atan2(Math.sin(to - from), Math.cos(to - from));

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

function airflowAngle(velocity: Vector, { forward, up }: ReturnType<typeof basis>): number {
  return Math.atan2(-dot(velocity, up), dot(velocity, forward));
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
  const airspeed = magnitude(state.velocity);
  const angleOfAttack = airspeed > 1
    ? airflowAngle(state.velocity, basis(state.heading, state.pitch, state.bank))
    : 0;
  return {
    airspeed,
    angleOfAttack,
    height: Math.max(0, state.position[1] - surface.elevationAt(state.position) - aircraft.gear.height),
    stalled: state.phase === 'airborne' && Math.abs(angleOfAttack) >= aircraft.wing.criticalAngle,
  };
}

export function interpolateFlight(previous: FlightState, current: FlightState, alpha: number): FlightState {
  const headingDelta = angleDifference(previous.heading, current.heading);
  return {
    ...current,
    position: lerpVector(previous.position, current.position, alpha),
    velocity: lerpVector(previous.velocity, current.velocity, alpha),
    rollRate: lerp(previous.rollRate, current.rollRate, alpha),
    yawRate: lerp(previous.yawRate, current.yawRate, alpha),
    heading: wrappedHeading(previous.heading + headingDelta * alpha),
    pitch: lerp(previous.pitch, current.pitch, alpha),
    bank: lerp(previous.bank, current.bank, alpha),
    power: lerp(previous.power, current.power, alpha),
  };
}

function settle(current: number, target: number, response: number, maxRate: number, dt: number): number {
  return current + clamp((target - current) * response, -maxRate, maxRate) * dt;
}

function advanceAttitude(
  angle: number, rate: number, command: number, min: number, max: number, damping: number, dt: number,
) {
  const nextRate = lerp(rate, command, 1 - Math.exp(-damping * dt));
  const nextAngle = clamp(angle + nextRate * dt, min, max);
  return { angle: nextAngle, rate: (nextAngle - angle) / dt };
}

function aerodynamicAcceleration(
  velocity: Vector, orientation: ReturnType<typeof basis>, aircraft: Aircraft, power: number,
): Vector {
  const { forward, right } = orientation;
  const speed = magnitude(velocity);
  const alpha = airflowAngle(velocity, orientation);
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
  onTouchdown?: (touchdown: Touchdown) => void,
  inputStep = dt,
): FlightState {
  if (state.phase === 'impact') return state;

  const { controls, gear, wing, thrust } = aircraft;
  const onGround = state.phase === 'ground';
  const speed = magnitude(state.velocity);
  // Keyboard response runs on wall time. Forces, travel and contact still take a full simulation step.
  const throttle = clamp(state.throttle + input.throttle * thrust.leverPerSecond * inputStep, 0, 1);
  const power = settle(state.power, throttle, thrust.spoolPerSecond, 1, dt);
  const bankTarget = onGround ? 0 : input.roll * controls.maxBank;
  const rollCommand = clamp((bankTarget - state.bank) * controls.bankResponse, -controls.maxRollRate, controls.maxRollRate);
  const roll = advanceAttitude(
    state.bank, state.rollRate, rollCommand, -controls.maxBank, controls.maxBank, controls.rollDamping, inputStep,
  );
  const headingForForces = onGround
    ? wrappedHeading(state.heading + input.roll * gear.steeringRate
      * clamp(speed / 7, 0, 1) * clamp(18 / Math.max(speed, 1), 0.24, 1) * inputStep)
    : state.heading;

  let pitchCommand: number;
  let noseUpMargin = 0;
  if (onGround) {
    const rotationAuthority = clamp((speed - gear.rotationSpeed + 5) / 5, 0, 1);
    const target = Math.max(0, input.pitch) * gear.rotationPitch * rotationAuthority;
    pitchCommand = clamp((target - state.pitch) * controls.bankResponse, -controls.maxPitchRate, controls.maxPitchRate);
  } else {
    // Releasing the keys damps angular rate and holds the resulting attitude. Only
    // near the critical AoA does assistance oppose a worsening command or lower the AoA.
    const alpha = airflowAngle(state.velocity, basis(state.heading, state.pitch, state.bank));
    noseUpMargin = wing.criticalAngle - controls.protectionBand - alpha;
    const direction = alpha < 0 ? -1 : 1;
    const margin = wing.criticalAngle - Math.abs(alpha);
    const allowedRate = controls.maxPitchRate * clamp(margin / controls.protectionBand, 0, 1);
    const recoveryRate = clamp(-margin * controls.stallRecoveryResponse, 0, controls.maxPitchRate);
    pitchCommand = direction * Math.min(direction * input.pitch * controls.maxPitchRate, allowedRate - recoveryRate);
  }
  const pitchMotion = advanceAttitude(
    state.pitch, state.pitchRate, pitchCommand,
    -controls.maxPitchDown, controls.maxPitchUp, controls.angularDamping, inputStep,
  );
  const { angle: bank, rate: rollRate } = roll;
  const { rate: pitchRate } = pitchMotion;
  // In a bank the pilot normally adds some back pressure to offset the loss of
  // vertical lift. Apply a fraction of that correction and track it separately
  // from the pitch the player will return to on roll-out.
  const targetTurnPitch = onGround ? 0 : controls.turnPitchGain * (1 / Math.cos(bank) - 1);
  const desiredTurnPitch = settle(state.turnPitch, targetTurnPitch, controls.turnPitchResponse, controls.maxPitchRate / 2, dt);
  const remainingMargin = Math.max(0, noseUpMargin - Math.max(0, pitchMotion.angle - state.pitch));
  const turnDelta = Math.min(desiredTurnPitch - state.turnPitch, remainingMargin);
  const pitch = clamp(pitchMotion.angle + turnDelta, -controls.maxPitchDown, controls.maxPitchUp);
  const turnPitch = state.turnPitch + (pitch - pitchMotion.angle);
  const orientation = basis(headingForForces, pitch, bank);
  const velocity = onGround ? scale(headingVector(headingForForces), speed) : state.velocity;
  const acceleration = aerodynamicAcceleration(velocity, orientation, aircraft, power);
  let yawRate = 0;
  if (!onGround) {
    const [east, , south] = velocity;
    const horizontalSpeedSquared = east * east + south * south;
    const track = Math.atan2(east, -south);
    const { rudder } = controls;
    // A little pedal follows the ailerons. The banked lift supplies the actual
    // curvature, with the rudder keeping the nose close to the path.
    const trackRate = (east * acceleration[2] - south * acceleration[0]) / Math.max(horizontalSpeedSquared, 1);
    const yawCommand = rudder.rollMix * rollRate * (inputStep / dt) + trackRate
      + rudder.trackAlignment * angleDifference(state.heading, track);
    const authority = clamp(horizontalSpeedSquared / gear.rotationSpeed ** 2, 0, 1);
    const target = clamp(yawCommand, -rudder.maxYawRate, rudder.maxYawRate) * authority;
    yawRate = lerp(state.yawRate, target, 1 - Math.exp(-rudder.damping * dt));
  }
  const heading = wrappedHeading(headingForForces + yawRate * dt);
  const next = { ...state, heading, pitch, bank, pitchRate, turnPitch, rollRate, yawRate, throttle, power };

  const groundDirection = headingVector(heading);
  function impact(position: Vector, fraction: number, cause: NonNullable<FlightState['impactCause']>): FlightState {
    return {
      ...next,
      position,
      velocity: [0, 0, 0],
      heading: wrappedHeading(state.heading + angleDifference(state.heading, heading) * fraction),
      pitch: lerp(state.pitch, pitch, fraction),
      bank: lerp(state.bank, bank, fraction),
      pitchRate: 0,
      rollRate: 0,
      yawRate: 0,
      turnPitch: 0,
      throttle: 0,
      power: 0,
      phase: 'impact',
      impactCause: cause,
    };
  }

  function rollOnSurface(position: Vector, rollingSpeed: number, fraction: number): FlightState {
    if (surface.isWater?.(position)) return impact(position, fraction, 'water');
    return {
      ...next,
      position,
      velocity: scale(groundDirection, rollingSpeed),
      yawRate: 0,
      turnPitch: 0,
      phase: 'ground',
    };
  }

  function sweepObstacles(position: Vector): number | undefined {
    if (!surface.obstacleSweep) return;
    const before = basis(state.heading, state.pitch, state.bank);
    const after = basis(heading, pitch, bank);
    const offset = (point: Vector, axes: typeof before, [side, up, forward]: Vector): Vector => [
      point[0] + side * axes.right[0] + up * axes.up[0] + forward * axes.forward[0],
      point[1] + side * axes.right[1] + up * axes.up[1] + forward * axes.forward[1],
      point[2] + side * axes.right[2] + up * axes.up[2] + forward * axes.forward[2],
    ];
    let first: number | undefined;
    for (const point of aircraft.obstaclePoints) {
      const hit = surface.obstacleSweep(offset(state.position, before, point), offset(position, after, point));
      if (hit !== undefined) first = Math.min(first ?? 1, hit);
      if (first === 0) break;
    }
    return first;
  }

  if (onGround && (speed < gear.rotationSpeed || acceleration[1] <= 0 || input.brake)) {
    const resistance = gear.rollingDeceleration + (surface.extraRollingDeceleration?.(state.position) ?? 0)
      + (input.brake ? gear.brakingDeceleration : 0);
    const rollingSpeed = Math.max(0, speed + (dot(acceleration, groundDirection) - resistance) * dt);
    const position = add(state.position, scale(groundDirection, rollingSpeed * dt));
    const elevation = surface.elevationAt(position);
    const destination: Vector = [position[0], elevation + gear.height, position[2]];
    const obstacle = sweepObstacles(destination);
    if (obstacle !== undefined) return impact(lerpVector(state.position, destination, obstacle), obstacle, 'obstacle');
    return rollOnSurface(destination, rollingSpeed, 1);
  }

  const nextVelocity = add(velocity, scale(acceleration, dt));
  const position = add(state.position, scale(nextVelocity, dt));
  const contact = surface.sweep(state.position, position, gear.height);
  const obstacle = sweepObstacles(position);
  if (obstacle !== undefined && (!contact || obstacle <= contact.fraction)) {
    return impact(lerpVector(state.position, position, obstacle), obstacle, 'obstacle');
  }
  if (!contact) return { ...next, position, velocity: nextVelocity, phase: 'airborne' };

  const impactPoint = lerpVector(state.position, position, contact.fraction);
  const surfacePoint: Vector = [impactPoint[0], contact.elevation + gear.height, impactPoint[2]];
  const impactVelocity = lerpVector(velocity, nextVelocity, contact.fraction);
  const impactPitch = lerp(state.pitch, pitch, contact.fraction);
  const impactBank = lerp(state.bank, bank, contact.fraction);
  if (impactVelocity[1] < -gear.maxSinkRate || Math.abs(impactBank) > gear.maxBank
    || impactPitch < gear.minPitch || impactPitch > gear.maxPitch) {
    return impact(surfacePoint, contact.fraction, surface.isWater?.(surfacePoint) ? 'water' : 'hard-landing');
  }

  // Ground contact captures the forward component and removes the sink and sideways slip.
  const landed = rollOnSurface(surfacePoint, Math.max(0, dot(impactVelocity, groundDirection)), contact.fraction);
  if (landed.phase === 'ground') onTouchdown?.({ position: surfacePoint, velocity: impactVelocity });
  return landed;
}
