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

  advance(elapsed: number, canAccelerate: () => boolean, simulate: () => boolean | 'waiting' | void): number {
    // Wall time for hidden tabs and long interruptions does not advance simulation.
    if (elapsed <= 0.25) this.remainder += elapsed;
    this.rate = canAccelerate() ? this.requested : 1;
    let frameSteps = 0;

    while (this.remainder + 1e-10 >= fixedStep / this.rate && frameSteps < maxStepsPerFrame) {
      this.remainder = Math.max(0, this.remainder - fixedStep / this.rate);
      const keepGoing = simulate();
      if (keepGoing === 'waiting') {
        this.remainder = 0;
        this.rate = 1;
        return 1;
      }
      this.steps++;
      frameSteps++;
      if (keepGoing === false) {
        this.remainder = 0;
        this.rate = 1;
        return 1;
      }
      this.rate = canAccelerate() ? this.requested : 1;
    }

    if (this.remainder + 1e-10 >= fixedStep / this.rate) {
      this.requested = 1;
      this.rate = 1;
      this.overloaded = true;
      // Discard excess wall time without jumping simulation time or skipping collision steps.
      this.remainder = 0;
    }
    return this.remainder * this.rate / fixedStep;
  }
}
