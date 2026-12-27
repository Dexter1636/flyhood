export const fixedStep = 1 / 60;
export const maxStepsPerFrame = 24;
export type TimeRate = 1 | 5 | 10;

export class FlightClock {
  requested: TimeRate = 1;
  steps = 0;
  rate: TimeRate = 1;
  overloaded = false;
  private remainder = 0;

  get seconds(): number {
    return this.steps * fixedStep;
  }

  reset(): void {
    this.requested = 1;
    this.steps = 0;
    this.rate = 1;
    this.overloaded = false;
    this.remainder = 0;
  }

  advance(elapsed: number, simulate: (inputStep: number) => boolean | 'waiting' | void): number {
    // Wall time for hidden tabs and long interruptions does not advance simulation.
    if (elapsed <= 0.25) this.remainder += elapsed;
    this.rate = this.requested;
    this.overloaded = false;
    const inputStep = fixedStep / this.rate;
    let frameSteps = 0;

    while (this.remainder + 1e-10 >= inputStep && frameSteps < maxStepsPerFrame) {
      this.remainder = Math.max(0, this.remainder - inputStep);
      const keepGoing = simulate(inputStep);
      if (keepGoing !== 'waiting') this.steps++;
      if (keepGoing === 'waiting' || keepGoing === false) {
        this.remainder = 0;
        return 1;
      }
      frameSteps++;
    }

    if (this.remainder + 1e-10 >= inputStep) {
      this.overloaded = true;
      // Discard excess wall time without jumping simulation time or skipping collision steps.
      this.remainder = 0;
    }
    return this.remainder / inputStep;
  }
}
