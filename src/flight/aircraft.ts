export const radians = (degrees: number): number => degrees * Math.PI / 180;

export const trainer = {
  mass: 1050,
  wingArea: 16.2,
  thrust: { static: 2300, fadeSpeed: 102, spoolPerSecond: 2.5, leverPerSecond: 0.45 },
  wing: {
    liftAtZero: 0.24,
    liftSlope: 5.2,
    criticalAngle: radians(15),
    stalledLiftSlope: 2.6,
    minimumStalledLift: 0.35,
    parasiticDrag: 0.038,
    inducedDrag: 0.059,
    stallDrag: 0.48,
    sideDamping: 0.9,
  },
  controls: {
    maxBank: radians(38),
    maxPitchUp: radians(19),
    maxPitchDown: radians(15),
    maxRollRate: radians(27),
    maxPitchRate: radians(10),
    bankResponse: 2,
    angularDamping: 9,
    rollDamping: 8.2,
    turnPitchGain: radians(6),
    turnPitchResponse: 4,
    rudder: {
      rollMix: 0.070,
      trackAlignment: 4.5,
      damping: 8,
      maxYawRate: radians(23),
    },
    protectionBand: radians(3),
    stallRecoveryResponse: 3.5,
  },
  // Side, up and forward offsets in metres from the rendered airframe's origin.
  obstaclePoints: [
    [0, 0, 0], [0, 0.82, -3.18], [0, 0.13, 3.43], [0, 1.04, 3.16], [0, -0.78, 3.16],
    [-0.70, 0.05, 0], [0.70, 0.05, 0], [0, 0.84, 0.65],
    [-5.45, 0.91, 0.65], [-2.73, 0.92, 0.65], [2.73, 0.92, 0.65], [5.45, 0.91, 0.65],
    [-1.65, 0.34, -3.44], [1.65, 0.34, -3.44], [0, 0.42, -4.12], [0, 1.59, -3.59],
  ] as const,
  wheelPoints: [[-1.08, -1.15, -0.10], [1.08, -1.15, -0.10], [0, -1.15, 2.30]] as const,
  gear: {
    height: 1.18,
    rotationSpeed: 25,
    rotationPitch: radians(13),
    steeringRate: radians(30),
    rollingDeceleration: 0.21,
    brakingDeceleration: 3.2,
    maxSinkRate: 4,
    maxBank: radians(15),
    minPitch: radians(-8),
    maxPitch: radians(16),
  },
};

export type Aircraft = typeof trainer;
