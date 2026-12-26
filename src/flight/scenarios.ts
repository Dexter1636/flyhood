import { radians, trainer } from './aircraft.ts';
import { flatSurface, type FlightState } from './dynamics.ts';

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

export function allowsAcceleration(state: FlightState): boolean {
  const height = state.position[1] - surface.elevationAt(state.position) - ground;
  return state.phase === 'airborne' && height + Math.min(0, state.velocity[1]) * 10 > 120;
}
