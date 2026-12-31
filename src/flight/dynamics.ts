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
  onRoadDeck?: boolean;
  impactCause?: 'obstacle' | 'bridge' | 'water' | 'hard-landing';
}>;

export type Touchdown = Readonly<{ position: Vector; velocity: Vector; onRoadDeck?: boolean }>;
export type SurfaceContact = { fraction: number; elevation: number };
export type RoadHeight = { elevation: number; gx: number; gz: number };
export type RoadContact = SurfaceContact & RoadHeight;
export interface RoadSurface {
  at(point: Vector, maxStep: number): RoadHeight | undefined;
  supportSweep(from: Vector, to: Vector, clearance: number): RoadContact | undefined;
  obstacleSweep(from: Vector, to: Vector, wheel: boolean): number | undefined;
}
export interface FlightSurface {
  elevationAt(position: Vector): number;
  extraRollingDeceleration?(position: Vector): number;
  isWater?(position: Vector): boolean;
  obstacleSweep?(from: Vector, to: Vector): number | undefined;
  bridgeSweep?(from: Vector, to: Vector): number | undefined;
  roadDecks?: RoadSurface;
  sweep(from: Vector, to: Vector, clearance: number): SurfaceContact | undefined;
}

// Steeper faces still collide. Fixed-clearance wheels support moderate grades.
export const maxRoadGrade = 0.18;
const maxRoadSlipRatio = Math.tan(Math.PI / 12);
const wheelHeightTolerance = 0.12;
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

function gradeIn(level: RoadHeight | undefined, direction: Vector): number {
  return level ? level.gx * direction[0] + level.gz * direction[2] : 0;
}

function surfaceDirection(direction: Vector, level?: RoadHeight): Vector {
  return level ? unit([direction[0], gradeIn(level, direction), direction[2]]) : direction;
}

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
    height: Math.max(0, state.position[1] - flightElevation(state, aircraft, surface) - aircraft.gear.height),
    stalled: state.phase === 'airborne' && Math.abs(angleOfAttack) >= aircraft.wing.criticalAngle,
  };
}

/** AGL uses the ground or a road deck already beneath the landing gear. */
export function flightElevation(state: FlightState, aircraft: Aircraft, surface: FlightSurface): number {
  const ground = surface.elevationAt(state.position);
  const wheelLevel = state.position[1] - aircraft.gear.height;
  const road = surface.roadDecks?.supportSweep(
    [state.position[0], wheelLevel + 0.001, state.position[2]],
    [state.position[0], Math.min(ground - 0.001, wheelLevel - 0.002), state.position[2]], 0,
  );
  return Math.max(ground, road?.elevation ?? ground);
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
  const roads = surface.roadDecks;
  const groundHeight = state.position[1] - gear.height;
  const road = state.onRoadDeck ? roads?.at([state.position[0], groundHeight, state.position[2]], 0.01) : undefined;
  const speed = magnitude(state.velocity);
  // Keyboard response runs on wall time. Forces, travel and contact still take a full simulation step.
  const throttle = clamp(state.throttle + input.throttle * thrust.leverPerSecond * inputStep, 0, 1);
  const power = settle(state.power, throttle, thrust.spoolPerSecond, 1, dt);
  const bankTarget = onGround ? -Math.atan(gradeIn(road, [Math.cos(state.heading), 0, Math.sin(state.heading)]))
    : input.roll * controls.maxBank;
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
    const surfacePitch = Math.atan(gradeIn(road, headingVector(headingForForces)));
    const target = surfacePitch + Math.max(0, input.pitch) * gear.rotationPitch * rotationAuthority;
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
  const velocity = onGround ? scale(surfaceDirection(headingVector(headingForForces), road), speed) : state.velocity;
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

  function rollOnSurface(position: Vector, rollingSpeed: number, fraction: number, level?: RoadHeight): FlightState {
    if (!level && surface.isWater?.(position)) return impact(position, fraction, 'water');
    return {
      ...next,
      position,
      velocity: scale(surfaceDirection(groundDirection, level), rollingSpeed),
      yawRate: 0,
      turnPitch: 0,
      phase: 'ground',
      onRoadDeck: level ? true : undefined,
    };
  }

  function sweepObstacles(position: Vector) {
    if (!surface.obstacleSweep && !surface.bridgeSweep && !roads) return;
    const before = basis(state.heading, state.pitch, state.bank);
    const after = basis(heading, pitch, bank);
    const offset = (point: Vector, axes: typeof before, [side, up, forward]: Vector): Vector => [
      point[0] + side * axes.right[0] + up * axes.up[0] + forward * axes.forward[0],
      point[1] + side * axes.right[1] + up * axes.up[1] + forward * axes.forward[1],
      point[2] + side * axes.right[2] + up * axes.up[2] + forward * axes.forward[2],
    ];
    let first: { fraction: number; cause: 'bridge' | 'obstacle' } | undefined;
    function supportedWheel(point: Vector): Vector {
      if (!road) return point;
      const dx = point[0] - state.position[0], dz = point[2] - state.position[2];
      const y = road.elevation + road.gx * dx + road.gz * dz;
      const level = roads?.at([point[0], y, point[2]], wheelHeightTolerance);
      return level && point[1] < level.elevation + 0.03 ? [point[0], level.elevation + 0.03, point[2]] : point;
    }
    function check(point: Vector, wheel: boolean): void {
      const from = offset(state.position, before, point), to = offset(position, after, point);
      const building = surface.obstacleSweep?.(from, to);
      const bridge = surface.bridgeSweep?.(from, to);
      // Keep wheel probes above their supporting surface during a roll so minor
      // pose differences cannot register a strike at a joint between slabs.
      const slab = wheel && road ? roads?.obstacleSweep(supportedWheel(from), supportedWheel(to), true)
        : roads?.obstacleSweep(from, to, wheel);
      if (building !== undefined && (!first || building < first.fraction)) first = { fraction: building, cause: 'obstacle' };
      const raised = Math.min(bridge ?? Infinity, slab ?? Infinity);
      if (raised < (first?.fraction ?? Infinity)) first = { fraction: raised, cause: 'bridge' };
    }
    for (const point of aircraft.obstaclePoints) {
      check(point, false);
      if (first?.fraction === 0) return first;
    }
    for (const point of aircraft.wheelPoints) {
      check(point, true);
      if (first?.fraction === 0) return first;
    }
    return first;
  }

  const normalAcceleration = acceleration[1] - gradeIn(road, acceleration);
  if (onGround && (speed < gear.rotationSpeed || normalAcceleration <= 0 || input.brake)) {
    const resistance = gear.rollingDeceleration + (road ? 0 : (surface.extraRollingDeceleration?.(state.position) ?? 0))
      + (input.brake ? gear.brakingDeceleration : 0);
    const tangent = surfaceDirection(groundDirection, road);
    const rollingSpeed = Math.max(0, speed + (dot(acceleration, tangent) - resistance) * dt);
    const position = add(state.position, scale(tangent, rollingSpeed * dt));
    const terrain = surface.elevationAt(position);
    const joinTolerance = 0.03 + rollingSpeed * dt * maxRoadGrade;
    const level = roads?.at([position[0], position[1] - gear.height, position[2]], joinTolerance);
    const supported = level && level.elevation >= terrain - 0.01 && (road || !surface.isWater?.(state.position))
      ? level : undefined;
    const overEdge = state.onRoadDeck && !supported && terrain < position[1] - gear.height - joinTolerance;
    const destination: Vector = overEdge ? add(position, [0, -gravity * dt ** 2, 0])
      : [position[0], (supported?.elevation ?? terrain) + gear.height, position[2]];
    const hit = sweepObstacles(destination);
    if (hit) return impact(lerpVector(state.position, destination, hit.fraction), hit.fraction, hit.cause);
    if (overEdge) {
      return { ...next, position: destination, velocity: add(scale(tangent, rollingSpeed), [0, -gravity * dt, 0]),
        phase: 'airborne', onRoadDeck: undefined };
    }
    return rollOnSurface(destination, rollingSpeed, 1, supported);
  }

  const nextVelocity = add(velocity, scale(acceleration, dt));
  const position = add(state.position, scale(nextVelocity, dt));
  const terrainContact = surface.sweep(state.position, position, gear.height);
  const deckContact = roads?.supportSweep(state.position, position, gear.height);
  const level = deckContact && (!terrainContact || deckContact.fraction < terrainContact.fraction) ? deckContact : undefined;
  const contact = level ?? terrainContact;
  const hit = sweepObstacles(position);
  if (hit && (!contact || hit.fraction <= contact.fraction)) {
    return impact(lerpVector(state.position, position, hit.fraction), hit.fraction, hit.cause);
  }
  if (!contact) return { ...next, position, velocity: nextVelocity, phase: 'airborne', onRoadDeck: undefined };

  const impactPoint = lerpVector(state.position, position, contact.fraction);
  const surfacePoint: Vector = [impactPoint[0], contact.elevation + gear.height, impactPoint[2]];
  const impactVelocity = lerpVector(velocity, nextVelocity, contact.fraction);
  const impactHeading = wrappedHeading(state.heading + angleDifference(state.heading, heading) * contact.fraction);
  const forward = headingVector(impactHeading);
  const right: Vector = [Math.cos(impactHeading), 0, Math.sin(impactHeading)];
  const impactPitch = lerp(state.pitch, pitch, contact.fraction) - Math.atan(gradeIn(level, forward));
  const impactBank = lerp(state.bank, bank, contact.fraction) + Math.atan(gradeIn(level, right));
  const sink = (impactVelocity[1] - gradeIn(level, impactVelocity)) / Math.hypot(1, level?.gx ?? 0, level?.gz ?? 0);
  if (sink < -gear.maxSinkRate || Math.abs(impactBank) > gear.maxBank
    || impactPitch < gear.minPitch || impactPitch > gear.maxPitch) {
    return impact(surfacePoint, contact.fraction, !level && surface.isWater?.(surfacePoint) ? 'water' : 'hard-landing');
  }
  if (level) {
    const aligned = dot(impactVelocity, forward) >= 0 &&
      Math.abs(dot(impactVelocity, right)) <= Math.max(1, dot(impactVelocity, forward) * maxRoadSlipRatio);
    const wheelsSupported = aircraft.wheelPoints.every(([side, , along]) => {
      const x = surfacePoint[0] + side * right[0] + along * forward[0];
      const z = surfacePoint[2] + side * right[2] + along * forward[2];
      const height = level.elevation + side * gradeIn(level, right) + along * gradeIn(level, forward);
      return roads?.at([x, height, z], wheelHeightTolerance) !== undefined;
    });
    if (!aligned || !wheelsSupported) return impact(surfacePoint, contact.fraction, 'bridge');
  }

  // Ground contact captures the forward component and removes the sink and sideways slip.
  const landed = rollOnSurface(surfacePoint,
    Math.max(0, dot(impactVelocity, surfaceDirection(groundDirection, level))), contact.fraction, level);
  if (landed.phase === 'ground') onTouchdown?.({ position: surfacePoint, velocity: impactVelocity, onRoadDeck: landed.onRoadDeck });
  return landed;
}
