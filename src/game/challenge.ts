import { runwayAxis, runwayContains, type RunwayDirection } from '../airport.ts';
import { radians, trainer } from '../flight/aircraft.ts';
import { fixedStep } from '../flight/clock.ts';
import type { FlightState, Touchdown } from '../flight/dynamics.ts';
import type { ChallengeMode } from './config.ts';
import { impactFeedback } from './impact.ts';

const climbHeight = 22;
const stableSteps = Math.ceil(3 / fixedStep);
const rotationKnots = Math.ceil(trainer.gear.rotationSpeed * 1.94384);
const stopSpeed = 0.25;
const stopSteps = Math.ceil(0.6 / fixedStep);
const clamp = (value: number) => Math.max(0, Math.min(1, value));

type Component = { name: string; points: number; max: number; value: string };
export type ChallengeResult = { score: number; components: Component[]; feedback: string }
  | { failure: string; title?: string };

function component(name: string, max: number, quality: number, value: string): Component {
  return { name, max, points: Math.round(max * clamp(quality)), value };
}

function complete(components: Component[], feedback: string): ChallengeResult {
  return { components, score: components.reduce((total, item) => total + item.points, 0), feedback };
}

export function createChallenge(mode: ChallengeMode, direction: RunwayDirection, elevation: number) {
  const axis = runwayAxis(direction);
  const { runway } = direction;
  const halfWidth = runway.width / 2;
  const ref = runway.refs[direction.end];
  const lateral = ([x, , z]: FlightState['position']) => (z - axis.z) * axis.dx - (x - axis.x) * axis.dz;
  const along = ([x, , z]: FlightState['position']) => (x - axis.x) * axis.dx + (z - axis.z) * axis.dz;
  const onRunway = ([x, , z]: FlightState['position']) => runwayContains(runway, x, z);

  let result: ChallengeResult | undefined;
  let liftoffOffset: number | undefined;
  let climbSteps = 0;
  let climbQuality = 0;
  let touched: Touchdown | undefined;
  let stoppingSteps = 0;
  let rollingOffset = 0;

  return {
    get result() { return result; },
    prompt(state: FlightState): string {
      if (mode === 'takeoff') {
        if (state.phase === 'airborne') return `保持机翼平稳，爬升至跑道上方 ${climbHeight} m`;
        if (Math.hypot(...state.velocity) >= trainer.gear.rotationSpeed) return '按住 S 或 ↓ 抬头，离地后松开';
        return `按 R 加油，沿中心线加速至约 ${rotationKnots} kt`;
      }
      if (touched) return '按 F 收油、空格刹车，沿中心线停稳';
      const height = state.position[1] - elevation - trainer.gear.height;
      if (height < 5 && state.velocity[1] < -1.2 && onRunway(state.position)) {
        return '轻点 S 或 ↓ 抬头，减小接地下降率';
      }
      return `对准 ${ref}，保持平稳下降，接近跑道时用 F 收油`;
    },
    step(previous: FlightState, current: FlightState, contact?: Touchdown): ChallengeResult | undefined {
      if (result) return result;
      if (current.phase === 'impact') return result = impactFeedback(current.impactCause);
      if (mode === 'takeoff') {
        if (previous.phase === 'ground' && (previous.onRoadDeck || current.onRoadDeck || !onRunway(current.position))) {
          return result = { failure: `飞机偏出了 ${ref} 跑道，下一次加速时沿中心线滑跑` };
        }
        if (current.phase === 'ground') {
          if (liftoffOffset !== undefined) return result = { failure: '尚未稳定爬升就接地，请保持油门并轻柔抬头' };
          return;
        }
        liftoffOffset ??= Math.abs(lateral(current.position));
        const speed = Math.hypot(...current.velocity);
        const height = current.position[1] - elevation - trainer.gear.height;
        const bank = Math.abs(current.bank);
        const rise = current.velocity[1];
        if (rise < 0.5 || bank > radians(15) || speed < trainer.gear.rotationSpeed) {
          climbSteps = 0;
          climbQuality = 0;
          return;
        }
        climbSteps++;
        climbQuality += (clamp(1 - bank / radians(18)) + clamp(rise / 1.5)) / 2;
        if (climbSteps >= stableSteps && height >= climbHeight) {
          const center = component('离地对中', 40, 1 - liftoffOffset / halfWidth, `距中心线 ${liftoffOffset.toFixed(1)} m`);
          const climb = component('爬升稳定', 60, climbQuality / climbSteps, `连续爬升 ${(climbSteps * fixedStep).toFixed(1)} s`);
          return result = complete([center, climb], center.points < 34 ? '滑跑时沿中心线微调，离地后再转向。'
            : climb.points < 55 ? '离地后保持机翼水平，轻柔抬头并维持爬升速度。' : '对中和爬升都很稳定。下次可以在离地后继续保持这个姿态。');
        }
        return;
      }

      if (contact && !touched) {
        const distance = along(contact.position);
        if (contact.onRoadDeck || !onRunway(contact.position) || distance < (runway.thresholdInset ?? 0)
          || distance > axis.length - (runway.endInset ?? 0)) {
          return result = { failure: `首次接地在 ${ref} 的着陆范围外，请对准跑道入口后再接地` };
        }
        touched = contact;
      }
      if (!touched) return;
      if (current.phase !== 'ground') {
        return result = { failure: '接地后再次离地。请收油并沿跑道减速至停稳' };
      }
      if (current.onRoadDeck || !onRunway(current.position)) {
        return result = { failure: '接地后冲出跑道，请更早收油刹车并保持方向' };
      }
      rollingOffset = Math.max(rollingOffset, Math.abs(lateral(current.position)));
      stoppingSteps = Math.hypot(...current.velocity) <= stopSpeed ? stoppingSteps + 1 : 0;
      if (stoppingSteps < stopSteps) return;

      const sink = Math.max(0, -touched.velocity[1]);
      const speed = Math.hypot(...touched.velocity) * 1.94384;
      const offset = Math.abs(lateral(touched.position));
      const remaining = axis.length - along(current.position);
      const components = [
        component('接地下沉率', 35, 1 - Math.max(0, sink - 1.0) / 3, `${sink.toFixed(1)} m/s`),
        component('接地空速', 20, 1 - Math.max(0, 56 - speed, speed - 64) / 20, `${speed.toFixed(0)} kt`),
        component('接地对中', 30, 1 - offset / halfWidth, `距中心线 ${offset.toFixed(1)} m`),
        component('刹停控制', 15, (clamp(remaining / 300) + clamp(1 - rollingOffset / halfWidth)) / 2,
          `距跑道尽头 ${Math.round(remaining)} m`),
      ];
      const feedback = [
        '接地前轻柔抬头，减小下降率。',
        speed < 56 ? '进近时晚一些收油，避免接地前空速过低。' : '进近时早点收油，让飞机以较低速度接地。',
        '进近时更早对正中心线，小幅调整方向。',
        '接地后尽早收油和刹车，沿中心线滑跑。',
      ];
      const weakest = components.reduce((index, item, candidate) =>
        item.points / item.max < components[index]!.points / components[index]!.max ? candidate : index, 0);
      return result = complete(components, components[weakest]!.points === components[weakest]!.max
        ? '接地与停车都很平稳。下次可以保持同样的进近节奏。' : feedback[weakest]!);
    },
  };
}
