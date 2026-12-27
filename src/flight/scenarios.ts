import { runwayAxis, type Airport, type RunwayDirection } from '../airport.ts';
import { radians, trainer } from './aircraft.ts';
import { flatSurface, type FlightState, type FlightSurface } from './dynamics.ts';

export const surface = flatSurface(0);
export const runway = { width: 28, length: 1800 };
export const scenarioNames = {
  takeoff: '跑道起飞',
  cruise: '空中巡航',
  approach: '短五边进近',
};
export type Scenario = keyof typeof scenarioNames;

const ground = trainer.gear.height;
export const spawns: Readonly<Record<Scenario, FlightState>> = {
  takeoff: {
    position: [0, ground, 675], velocity: [0, 0, 0],
    heading: 0, pitch: 0, bank: 0, pitchRate: 0, turnPitch: 0, rollRate: 0, yawRate: 0,
    throttle: 0, power: 0, phase: 'ground',
  },
  cruise: {
    position: [0, ground + 530, 675], velocity: [0, 0, -45],
    heading: 0, pitch: radians(3), bank: 0, pitchRate: 0, turnPitch: 0, rollRate: 0, yawRate: 0,
    throttle: 0.64, power: 0.64, phase: 'airborne',
  },
  approach: {
    position: [0, ground + 23, 480], velocity: [0, -2.1, -34],
    heading: 0, pitch: radians(3.5), bank: 0, pitchRate: 0, turnPitch: 0, rollRate: 0, yawRate: 0,
    throttle: 0.12, power: 0.12, phase: 'airborne',
  },
};

const riverHeading = radians(324);
export const riverSpawn: FlightState = {
  ...spawns.cruise,
  position: [465, 345, 1725],
  heading: riverHeading,
  velocity: [45 * Math.sin(riverHeading), 0, -45 * Math.cos(riverHeading)],
};

export function allowsAcceleration(state: FlightState, groundSurface: FlightSurface = surface): boolean {
  if (state.phase !== 'airborne') return false;
  const height = state.position[1] - groundSurface.elevationAt(state.position) - ground;
  return height + Math.min(0, state.velocity[1]) * 10 > 120;
}

export function airportSpawn(airport: Airport, direction: RunwayDirection, scenario: Scenario | 'taxi' | 'apron'): FlightState {
  if (scenario === 'taxi' || scenario === 'apron') {
    const apron = scenario === 'apron' ? airport.details?.apron : undefined;
    const [[x, z], [endX, endZ]] = apron?.axis ?? airport.taxi;
    return {
      ...spawns.takeoff,
      position: [x, airport.elevation + ground, z],
      heading: (Math.atan2(endX - x, z - endZ) + 2 * Math.PI) % (2 * Math.PI),
    };
  }

  const { x, z, dx, dz, heading } = runwayAxis(direction);
  const distance = scenario === 'approach' ? (direction.runway.thresholdInset ?? 0) - 370 : 125;
  const altitude = { takeoff: 0, cruise: 530, approach: 34 }[scenario];
  const initial = spawns[scenario];
  const forwardSpeed = -initial.velocity[2];
  return {
    ...initial,
    position: [x + distance * dx, airport.elevation + ground + altitude, z + distance * dz],
    velocity: [dx * forwardSpeed, initial.velocity[1], dz * forwardSpeed],
    heading,
  };
}
