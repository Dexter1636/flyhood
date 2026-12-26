async page => {
  const origin = page.url().split('/').slice(0, 3).join('/');
  const context = await page.context().browser().newContext({
    viewport: { width: 1920, height: 1080 },
    deviceScaleFactor: 1,
  });
  const sample = await context.newPage();
  const requests = new Set();
  const errors = [];
  let checkpoint = 'launch';
  sample.on('request', request => requests.add(request.url()));
  sample.on('pageerror', error => errors.push(error.message));
  sample.on('console', message => {
    if (['error', 'warning'].includes(message.type())) errors.push(message.text());
  });
  const read = () => sample.evaluate(() => window.flyhoodFlight());
  const wait = (predicate, arg, timeout = 14000) => sample.waitForFunction(predicate, arg, { timeout });
  const openMenu = () => sample.locator('#flight-menu-toggle').click();
  async function chooseScenario(value) {
    await openMenu();
    await sample.locator('#flight-scenario').selectOption(value);
  }
  async function chooseRate(value) {
    const rate = sample.locator('#flight-rate');
    if (await rate.textContent() !== `${value}×`) await rate.click();
    assert(await rate.textContent() === `${value}×`, 'diagnostic rate cycle is incorrect');
  }
  const pause = () => sample.locator('#flight-pause').click();
  const assert = (condition, reason) => { if (!condition) throw new Error(reason); };
  const turnSample = ({ state }) => {
    const track = Math.atan2(state.velocity[0], -state.velocity[2]);
    const slip = state.heading - track;
    return {
      bankDegrees: state.bank * 180 / Math.PI,
      headingDegrees: state.heading * 180 / Math.PI,
      headingTrackErrorDegrees: Math.atan2(Math.sin(slip), Math.cos(slip)) * 180 / Math.PI,
      yawDegreesPerSecond: state.yawRate * 180 / Math.PI,
    };
  };

  async function sampleFrames(frames) {
    return sample.evaluate(async count => {
      const intervals = [];
      let last = await new Promise(requestAnimationFrame);
      const before = window.flyhoodFlight();
      let maxSteps = 0;
      let maxDrawCalls = 0;
      let maxTriangles = 0;
      let previous = before.steps;
      for (let frame = 0; frame < count; frame++) {
        const now = await new Promise(requestAnimationFrame);
        const { steps, render } = window.flyhoodFlight();
        maxSteps = Math.max(maxSteps, steps - previous);
        maxDrawCalls = Math.max(maxDrawCalls, render.drawCalls);
        maxTriangles = Math.max(maxTriangles, render.triangles);
        intervals.push(now - last);
        last = now;
        previous = steps;
      }
      const after = window.flyhoodFlight();
      const sorted = intervals.slice().sort((a, b) => a - b);
      const percentile = ratio => sorted[Math.ceil(sorted.length * ratio) - 1];
      return {
        frames: count, rate: after.rate, steps: after.steps - before.steps, maxSteps, maxDrawCalls, maxTriangles,
        p50Ms: percentile(0.5), p95Ms: percentile(0.95), maxMs: sorted.at(-1),
        over50Ms: intervals.filter(frame => frame > 50).length,
      };
    }, frames);
  }

  try {
    await sample.bringToFront();
    await sample.goto(`${origin}/?mode=flight&measure=1&stress=1`);
    await wait(() => window.flyhoodFlight?.().paused);
    const environment = await sample.evaluate(() => {
      const gl = document.querySelector('canvas').getContext('webgl2');
      const debug = gl.getExtension('WEBGL_debug_renderer_info');
      return {
        userAgent: navigator.userAgent,
        gpu: gl.getParameter(debug ? debug.UNMASKED_RENDERER_WEBGL : gl.RENDERER),
        visible: document.visibilityState,
        viewport: [innerWidth, innerHeight],
        dpr: devicePixelRatio,
        transferBytes: [...performance.getEntriesByType('navigation'), ...performance.getEntriesByType('resource')]
          .reduce((bytes, entry) => bytes + entry.transferSize, 0),
      };
    });
    assert(environment.visible === 'visible', 'Chrome page must be visible during measurement');
    assert(await sample.locator('#viewport canvas').count() === 1, 'missing flight canvas');

    // Ground restriction keeps selected 5× at actual 1× during the takeoff roll.
    checkpoint = 'takeoff';
    await chooseRate('5');
    await pause();
    await sample.keyboard.down('r');
    await wait(() => window.flyhoodFlight().state.throttle === 1);
    await sample.keyboard.up('r');
    const throttleUp = await read();
    assert(throttleUp.rate === 1 && throttleUp.requested === 5, 'ground rate limiter failed');
    await wait(() => window.flyhoodFlight().readings.airspeed > 19);
    await sample.keyboard.down('s');
    await wait(() => window.flyhoodFlight().state.phase === 'airborne');
    await sample.keyboard.up('s');
    await wait(() => window.flyhoodFlight().readings.height > 4);
    const takeoff = await read();
    assert(takeoff.rate === 1 && takeoff.state.velocity[1] > 0, 'takeoff did not keep climbing at 1×');

    checkpoint = 'turn and recover';
    await chooseScenario('cruise');
    const resetCruise = await read();
    assert(resetCruise.paused && resetCruise.steps === 0 && resetCruise.requested === 1, 'scenario reset failed');
    await pause();
    const normal = await sampleFrames(180);
    await sample.keyboard.down('d');
    await wait(() => window.flyhoodFlight().state.bank > 0.12);
    const entering = turnSample(await read());
    assert(entering.yawDegreesPerSecond > 0.5 && entering.headingDegrees > 0.1, 'rudder did not assist turn entry');
    await wait(() => window.flyhoodFlight().state.bank > 0.45 && window.flyhoodFlight().state.heading > 0.3);
    const turning = turnSample(await read());
    assert(Math.abs(turning.headingTrackErrorDegrees) < 1.5, 'heading lagged behind the turn');
    await sample.keyboard.up('d');
    await wait(() => window.flyhoodFlight().state.bank < 0.015 && Math.abs(window.flyhoodFlight().state.yawRate) < 0.005);
    const level = turnSample(await read());
    assert(level.headingDegrees > turning.headingDegrees && Math.abs(level.headingTrackErrorDegrees) < 0.5,
      'roll-out did not retain the new track');
    await sample.keyboard.down('a');
    await wait(() => window.flyhoodFlight().state.bank < -0.2 && window.flyhoodFlight().state.yawRate < -0.02);
    const left = turnSample(await read());
    await sample.keyboard.up('a');

    checkpoint = 'Escape and blur';
    await sample.keyboard.press('Escape');
    const paused = await read();
    assert(paused.paused, 'Escape did not pause');
    await sampleFrames(18);
    assert((await read()).steps === paused.steps, 'simulation advanced while paused');
    await sample.keyboard.press('Escape');
    await sample.keyboard.down('w');
    // Playwright keeps the target focused when another automated page opens.
    await sample.evaluate(() => window.dispatchEvent(new Event('blur')));
    await wait(() => window.flyhoodFlight().paused);
    await pause();
    await sampleFrames(30);
    assert((await read()).state.pitch > -0.1, 'blur left the pitch key held');
    await sample.keyboard.up('w');

    checkpoint = 'pitch hold during speed changes';
    await chooseScenario('cruise');
    await pause();
    await sample.keyboard.down('s');
    await wait(() => window.flyhoodFlight().state.pitch > 0.145);
    await sample.keyboard.up('s');
    await wait(() => Math.abs(window.flyhoodFlight().state.pitchRate) < 0.0002);
    const raised = await read();
    await sample.keyboard.down('f');
    await wait(() => window.flyhoodFlight().state.throttle === 0);
    await sample.keyboard.up('f');
    await wait(speed => window.flyhoodFlight().readings.airspeed < speed - 3, raised.readings.airspeed);
    const slowed = await read();
    assert(Math.abs(slowed.state.pitch - raised.state.pitch) < 0.003, 'nose angle drifted with airspeed');
    await sample.keyboard.down('w');
    await wait(pitch => window.flyhoodFlight().state.pitch < pitch - 0.075, slowed.state.pitch);
    await sample.keyboard.up('w');
    await wait(() => Math.abs(window.flyhoodFlight().state.pitchRate) < 0.0002);
    const lowered = await read();
    assert(lowered.state.pitch < raised.state.pitch - 0.075, 'nose-down input did not hold after release');

    checkpoint = 'time acceleration';
    await chooseScenario('cruise');
    await chooseRate('5');
    await pause();
    await wait(() => window.flyhoodFlight().rate === 5);
    const fast = await sampleFrames(150);
    await chooseRate('10');
    await wait(() => window.flyhoodFlight().rate === 10);
    const stress = await sampleFrames(180);
    assert(stress.rate === 10 && stress.maxSteps <= 24, '10× did not sustain the step budget');
    await chooseRate('1');
    await wait(() => window.flyhoodFlight().rate === 1);
    await sample.screenshot({ path: 'output/playwright/phase-02-cruise.jpg', type: 'jpeg', quality: 82 });

    checkpoint = 'approach and braking';
    await chooseScenario('approach');
    await chooseRate('5');
    await sample.screenshot({ path: 'output/playwright/phase-02-approach.jpg', type: 'jpeg', quality: 82 });
    await pause();
    await sample.keyboard.down('f');
    await wait(() => window.flyhoodFlight().state.throttle === 0);
    await sample.keyboard.up('f');
    const approachFrames = await sampleFrames(120);
    await sample.screenshot({ path: 'output/playwright/phase-02-approach-moving.jpg', type: 'jpeg', quality: 82 });
    await wait(() => window.flyhoodFlight().state.phase === 'ground');
    const touchdown = await read();
    assert(touchdown.rate === 1 && touchdown.state.velocity[2] < -25, 'unexpected touchdown state');
    await sample.keyboard.down('Space');
    await wait(() => window.flyhoodFlight().readings.airspeed === 0);
    await sample.keyboard.up('Space');
    const stopped = await read();
    assert(stopped.state.position[2] > -900, 'airplane did not stop within the runway');
    await openMenu();
    await sample.locator('#flight-reset').click();
    assert((await read()).steps === 0 && (await read()).paused, 'reset did not clear the clock');

    checkpoint = 'return to Shanghai';
    await openMenu();
    await sample.getByRole('link', { name: '上海观察' }).click();
    await sample.locator('#views').waitFor({ state: 'visible' });
    await sample.waitForFunction(() => document.querySelector('#status').textContent === '');
    assert(await sample.locator('#viewport canvas').count() === 1, 'Shanghai observation did not reopen');
    assert(await sample.getByRole('link', { name: '进入试飞场' }).count() === 1, 'return link missing');

    const thirdParty = [...requests].filter(url => !url.startsWith(origin + '/'));
    assert(!thirdParty.length && !errors.length, JSON.stringify({ thirdParty, errors }));
    return {
      environment, normal, fast, stress, approachFrames,
      turn: { entering, turning, level, left },
      pitch: {
        raised: { angle: raised.state.pitch, airspeed: raised.readings.airspeed },
        slowed: { angle: slowed.state.pitch, airspeed: slowed.readings.airspeed },
        lowered: { angle: lowered.state.pitch, airspeed: lowered.readings.airspeed },
      },
      takeoff: { seconds: takeoff.seconds, ...takeoff.readings },
      touchdown: { seconds: touchdown.seconds, position: touchdown.state.position, ...touchdown.readings },
      stopped: { seconds: stopped.seconds, position: stopped.state.position },
      pausedAndInjectedBlurCleared: true, resetAndShanghaiVerified: true, thirdParty, errors,
    };
  } catch (failure) {
    const state = await sample.evaluate(() => window.flyhoodFlight?.()).catch(() => null);
    throw new Error(`${checkpoint}: ${failure.message}\n${JSON.stringify(state)}`);
  } finally {
    await context.close();
  }
}
