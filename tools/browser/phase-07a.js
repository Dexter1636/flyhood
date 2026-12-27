async page => {
  const source = page.url();
  const origin = source.split('/').slice(0, 3).join('/');
  const code = source.match(/[?&]airport=([A-Z]{4})(?:&|$)/)?.[1] ?? 'ZSSS';
  const pudong = code === 'ZSPD';
  const takeoffRunway = pudong ? '17L' : '18L';
  const landingRunway = pudong ? '34R' : '36L';
  const url = `${origin}/?mode=flight&airport=${code}&measure=1`;
  const context = await page.context().browser().newContext({
    viewport: { width: 1920, height: 1080 }, deviceScaleFactor: 1,
  });
  const sample = await context.newPage();
  const external = new Set();
  const errors = [];
  const assert = (ok, message) => { if (!ok) throw new Error(message); };
  const read = () => sample.evaluate(() => window.flyhoodFlight());
  const wait = (predicate, arg) => sample.waitForFunction(predicate, arg, { timeout: 32_000 });
  const pause = () => sample.locator('#flight-pause').click();
  const openMenu = () => sample.locator('#flight-menu-toggle').click();
  const screenshot = name => sample.screenshot({ path: `output/playwright/${pudong ? 'phase-07b' : 'phase-07a'}-${name}.jpg`, type: 'jpeg', quality: 86 });
  let checkpoint = 'load';
  sample.on('request', request => {
    if (!request.url().startsWith(origin + '/')) external.add(request.url());
  });
  sample.on('pageerror', error => errors.push(error.message));
  sample.on('console', message => { if (message.type() === 'error') errors.push(message.text()); });
  async function choose(scenario) {
    await openMenu();
    await sample.locator('#flight-scenario').selectOption(scenario);
    await wait(() => window.flyhoodFlight?.().airport.ready);
  }

  async function frames(count) {
    return sample.evaluate(async count => {
      const times = [];
      let previous = await new Promise(requestAnimationFrame);
      let maxDrawCalls = 0, maxTriangles = 0, missingFrames = 0;
      for (let frame = 0; frame < count; frame++) {
        const now = await new Promise(requestAnimationFrame);
        const { airport, render } = window.flyhoodFlight();
        times.push(now - previous);
        previous = now;
        maxDrawCalls = Math.max(maxDrawCalls, render.drawCalls);
        maxTriangles = Math.max(maxTriangles, render.triangles);
        if (!airport.ready) missingFrames++;
      }
      times.sort((a, b) => a - b);
      return { count, p50Ms: times[Math.ceil(count * 0.5) - 1], p95Ms: times[Math.ceil(count * 0.95) - 1],
        maxMs: times.at(-1), over50Ms: times.filter(interval => interval > 50).length,
        maxDrawCalls, maxTriangles, missingFrames };
    }, count);
  }

  try {
    await sample.bringToFront();
    await sample.goto(url);
    await wait(() => window.flyhoodFlight?.().airport.ready);
    const first = await read();
    const environment = await sample.evaluate(() => {
      const gl = document.querySelector('#viewport canvas').getContext('webgl2');
      const gpu = gl.getExtension('WEBGL_debug_renderer_info');
      return {
        userAgent: navigator.userAgent, gpu: gl.getParameter(gpu ? gpu.UNMASKED_RENDERER_WEBGL : gl.RENDERER),
        viewport: [innerWidth, innerHeight], dpr: devicePixelRatio, visible: document.visibilityState,
        firstReadyMs: performance.now(),
        transferBytes: performance.getEntriesByType('navigation').concat(performance.getEntriesByType('resource'))
          .reduce((bytes, entry) => bytes + entry.transferSize, 0),
      };
    });
    assert(environment.visible === 'visible' && first.airport.onRunway && first.readings.height < 0.01,
      'initial runway is not available at the mapped grade');

    if (pudong) {
      checkpoint = 'Pudong runway selection and apron';
      await openMenu();
      const refs = await sample.locator('#flight-runway option').allTextContents();
      assert(refs.join(' ') === '17L 35R 17R 35L 16R 34L 16L 34R', 'unexpected Pudong runway layout');
      await sample.locator('#flight-scenario').selectOption('apron');
      await wait(() => window.flyhoodFlight().airport.ready);
      assert((await read()).airport.paved && !(await read()).airport.onRunway, 'Pudong apron spawn is not on its pavement');
      await screenshot('apron-chase');
      await sample.keyboard.press('v');
      await screenshot('apron-cockpit');
      await sample.keyboard.press('v');
    }

    checkpoint = 'taxi and brakes';
    await choose('taxi');
    await sample.keyboard.press('v');
    const taxiStart = await read();
    assert(taxiStart.view === 'cockpit' && taxiStart.airport.paved && !taxiStart.airport.onRunway, 'taxi spawn is not on its taxiway');
    await screenshot('taxi');
    await pause();
    await sample.keyboard.down('r');
    await wait(() => window.flyhoodFlight().state.throttle > 0.46);
    await sample.keyboard.up('r');
    await wait(() => window.flyhoodFlight().readings.airspeed > 5);
    await sample.keyboard.down('d');
    await wait(previous => {
      const turn = window.flyhoodFlight().state.heading - previous;
      return Math.atan2(Math.sin(turn), Math.cos(turn)) > 0.075;
    }, taxiStart.state.heading);
    await sample.keyboard.up('d');
    await sample.keyboard.down('f');
    await wait(() => window.flyhoodFlight().state.throttle === 0);
    await sample.keyboard.up('f');
    await sample.keyboard.down('Space');
    await wait(() => document.querySelector('#flight-brake').classList.contains('is-braking'));
    await wait(() => window.flyhoodFlight().readings.airspeed === 0);
    await sample.keyboard.up('Space');
    const taxiStop = await read();
    assert(taxiStop.state.phase === 'ground' && taxiStop.airport.paved, 'taxi did not stop on pavement');

    checkpoint = `${takeoffRunway} takeoff`;
    await choose('takeoff');
    await sample.keyboard.press('v');
    await sample.locator('#flight-rate').click();
    await sample.locator('#flight-rate').click();
    await pause();
    await sample.keyboard.down('r');
    await wait(() => window.flyhoodFlight().state.throttle === 1);
    await sample.keyboard.up('r');
    await wait(() => window.flyhoodFlight().readings.airspeed > 19);
    const rollFrames = await frames(120);
    assert((await read()).rate === 1, 'ground roll allowed 10×');
    await sample.keyboard.down('s');
    await wait(() => window.flyhoodFlight().state.phase === 'airborne');
    await sample.keyboard.up('s');
    const liftoff = await read();
    assert(liftoff.airport.onRunway && liftoff.rate === 1, 'liftoff was outside the runway or accelerated');
    await wait(() => window.flyhoodFlight().readings.height > 8);
    await screenshot('takeoff');
    const climb = await read();

    checkpoint = `${landingRunway} approach and stopping`;
    await openMenu();
    await sample.locator('#flight-runway').selectOption({ label: landingRunway });
    await sample.locator('#flight-scenario').selectOption('approach');
    await wait(() => window.flyhoodFlight().airport.ready);
    await sample.keyboard.press('v');
    const approach = await read();
    assert(approach.view === 'cockpit' && !approach.airport.onRunway && approach.readings.height > 20,
      'approach must start airborne and ahead of the threshold');
    await screenshot('approach');
    await sample.locator('#flight-rate').click();
    await pause();
    await sample.keyboard.down('f');
    await wait(() => window.flyhoodFlight().state.throttle === 0);
    await sample.keyboard.up('f');
    const approachFrames = await frames(180);
    await wait(() => window.flyhoodFlight().state.phase === 'ground');
    const touchdown = await read();
    assert(touchdown.readings.height < 0.01 && touchdown.airport.onRunway && touchdown.rate === 1, 'invalid touchdown');
    await sample.keyboard.down('Space');
    await wait(() => window.flyhoodFlight().readings.airspeed === 0);
    await sample.keyboard.up('Space');
    const stopped = await read();
    assert(stopped.airport.onRunway && stopped.state.phase === 'ground', 'landing rolled outside the runway');
    if (pudong) await screenshot('landing-stop');

    checkpoint = 'cruise and reset';
    await choose('cruise');
    await sample.locator('#flight-rate').click();
    await sample.locator('#flight-rate').click();
    await pause();
    await wait(() => window.flyhoodFlight().rate === 10);
    const cruiseFrames = await frames(150);
    await openMenu();
    await sample.locator('#flight-reset').click();
    const reset = await read();
    assert(reset.paused && reset.steps === 0 && reset.requested === 1, 'reset did not restore spawn and clock');
    assert(!external.size && !errors.length, JSON.stringify({ external: [...external], errors }));

    checkpoint = 'failed birth tile and retry';
    const fault = await context.newPage();
    try {
      let failures = 0;
      const [x, , z] = first.state.position;
      const birthTile = `${Math.floor(x / 1_000)}_${Math.floor(z / 1_000)}.tile`;
      await fault.route(`**/${birthTile}`, async route => {
        if (failures++ === 0) await route.fulfill({ status: 503, body: 'simulated unavailable tile' });
        else await route.continue();
      });
      await fault.goto(url);
      await fault.locator('#flight-retry').waitFor();
      const waiting = await fault.evaluate(() => window.flyhoodFlight());
      assert(!waiting.airport.ready && waiting.paused && waiting.steps === 0, 'flight used missing terrain');
      await fault.locator('#flight-retry').click();
      await fault.waitForFunction(() => window.flyhoodFlight().airport.ready);
      await fault.waitForFunction(() => !document.querySelector('#flight-pause').disabled);
      await fault.locator('#flight-pause').click();
      await fault.waitForFunction(() => window.flyhoodFlight().steps > 0);
    } finally {
      await fault.close();
    }

    const compact = data => ({
      position: data.state.position, heading: data.state.heading, speedMs: data.readings.airspeed,
      height: data.readings.height, steps: data.steps, rate: data.rate,
    });
    return {
      code, takeoffRunway, landingRunway, environment, rollFrames, approachFrames, cruiseFrames,
      taxi: { start: compact(taxiStart), stop: compact(taxiStop) },
      takeoff: { liftoff: compact(liftoff), climb: compact(climb) },
      landing: { approach: compact(approach), touchdown: compact(touchdown), stopped: compact(stopped) },
      reset: true, retry: true, external: [...external], errors,
    };
  } catch (error) {
    const state = await read().catch(() => null);
    throw new Error(`${checkpoint}: ${error.message}\n${JSON.stringify(state)}`);
  } finally {
    await context.close();
  }
}
