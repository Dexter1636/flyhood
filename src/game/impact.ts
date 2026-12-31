import type { FlightState } from '../flight/dynamics.ts';

export function impactFeedback(cause: FlightState['impactCause']) {
  if (cause === 'obstacle') return {
    title: '撞击建筑',
    failure: '飞机撞到建筑，飞行已结束。低空飞行时请给机翼留出余量。',
  };
  if (cause === 'water') return {
    title: '飞机触水',
    failure: '飞机接触水面，飞行已结束。留意离地高度和下降率。',
  };
  return {
    title: '重着陆',
    failure: '接地过重或姿态超限。接地前请减小下降率、放平机翼并轻抬机头。',
  };
}
