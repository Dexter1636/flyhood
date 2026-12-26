async page => {
  const origin = page.url().split('/').slice(0, 3).join('/');
  const context = await page.context().browser().newContext({
    viewport: { width: 1920, height: 1080 },
    deviceScaleFactor: 1,
  });
  const sample = await context.newPage();
  const requests = new Set();
  const errors = [];
  sample.on('request', request => requests.add(request.url()));
  sample.on('pageerror', error => errors.push(error.message));
  sample.on('console', message => {
    if (['error', 'warning'].includes(message.type())) errors.push(message.text());
  });
  const wait = (predicate, arg) => sample.waitForFunction(predicate, arg, { timeout: 12000 });
  const read = () => sample.evaluate(() => window.flyhoodFlight());
  const choose = (id, value) => sample.locator(id).selectOption(value);
  const click = id => sample.locator(id).click();
  const assert = (condition, message) => { if (!condition) throw new Error(message); };
  const shot = name => sample.screenshot({
    path: `output/playwright/phase-03-${name}.jpg`, type: 'jpeg', quality: 84,
  });
  const eyeDistance = ({ render, state }) =>
    Math.hypot(...render.eye.map((axis, index) => axis - state.position[index]));
  const waitForView = expected => wait(view => {
    const { state, render, view: selected } = window.flyhoodFlight();
    const distance = Math.hypot(...render.eye.map((axis, i) => axis - state.position[i]));
    return view === selected && (view === 'cockpit' ? distance < 2.2 : distance > 12);
  }, expected);

  function sampleFrames(count) {
    return sample.evaluate(async count => {
      const intervals = [];
      let previous = await new Promise(requestAnimationFrame);
      let previousRotation = window.flyhoodFlight().render.rotation;
      let largestAngle = 0;
      let minEye = Infinity;
      let maxDrawCalls = 0;
      let maxTriangles = 0;
      for (let i = 0; i < count; i++) {
        const now = await new Promise(requestAnimationFrame);
        const { render } = window.flyhoodFlight();
        const dot = render.rotation.reduce((sum, value, axis) => sum + value * previousRotation[axis], 0);
        const angle = 2 * Math.acos(Math.min(1, Math.abs(dot))) * 180 / Math.PI;
        largestAngle = Math.max(largestAngle, angle);
        minEye = Math.min(minEye, render.eye[1]);
        maxDrawCalls = Math.max(maxDrawCalls, render.drawCalls);
        maxTriangles = Math.max(maxTriangles, render.triangles);
        intervals.push(now - previous);
        previous = now;
        previousRotation = render.rotation;
      }
      const sorted = intervals.toSorted((a, b) => a - b);
      const percentile = ratio => sorted[Math.ceil(sorted.length * ratio) - 1];
      return {
        frames: count, p50Ms: percentile(0.5), p95Ms: percentile(0.95), maxMs: sorted.at(-1),
        over50Ms: intervals.filter(ms => ms > 50).length, largestAngle, minEye, maxDrawCalls, maxTriangles,
      };
    }, count);
  }

  let checkpoint = 'load';
  try {
    await sample.bringToFront();
    await sample.goto(`${origin}/?mode=flight&measure=1`);
    await wait(() => window.flyhoodFlight?.().render.drawCalls > 0);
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
    assert(environment.visible === 'visible', 'page is hidden');
    const ground = await read();
    assert(ground.view === 'chase' && ground.paused && ground.audio.context === 'uninitialized',
      'cold start should be paused in chase with audio uninitialized');
    assert(eyeDistance(ground) > 18 && ground.render.fov === 58, 'chase camera is too tight on the aircraft');

    checkpoint = 'cockpit, ground roll and takeoff';
    await sample.keyboard.press('c');
    await waitForView('cockpit');
    await shot('takeoff');
    const cockpitGround = await read();
    assert(eyeDistance(cockpitGround) < 1.15 && cockpitGround.render.eye[1] > 1.5
      && cockpitGround.steps === 0, 'switch moved the airplane or misplaced its cockpit');
    await click('#flight-pause');
    await wait(() => window.flyhoodFlight().audio.context === 'running' && window.flyhoodFlight().audio.rms > 0.01);
    const idle = (await read()).audio;
    await sample.keyboard.down('r');
    await wait(() => window.flyhoodFlight().state.power > 0.90);
    await sample.keyboard.up('r');
    await wait(() => window.flyhoodFlight().audio.engineHz > 51);
    const powered = (await read()).audio;
    assert(powered.engineHz > idle.engineHz + 20 && powered.airGain > idle.airGain,
      'engine pitch and airflow did not respond during the roll');
    await wait(() => window.flyhoodFlight().readings.airspeed > 19);
    await sample.keyboard.down('s');
    await wait(() => window.flyhoodFlight().state.phase === 'airborne');
    await sample.keyboard.up('s');
    await wait(() => window.flyhoodFlight().readings.height > 4);

    checkpoint = 'airborne view switching, chase turn and instruments';
    await choose('#flight-scenario', 'cruise');
    assert((await read()).view === 'cockpit', 'reset changed the selected view');
    await click('#flight-view');
    await waitForView('chase');
    await click('#flight-pause');
    await sample.keyboard.down('d');
    const chase = await sampleFrames(150);
    await sample.keyboard.up('d');
    const turning = await read();
    assert(turning.state.bank > 0.5 && eyeDistance(turning) > 17 && chase.largestAngle < 4,
      'chase did not follow the bank continuously at the wider distance');
    assert(turning.state.turnPitch > 0.01 && turning.state.turnPitch < 0.04,
      'bank did not add partial back pressure');
    await shot('chase');
    await sample.keyboard.press('c');
    await waitForView('cockpit');
    const switched = await read();
    assert(eyeDistance(switched) < 2.2 && switched.steps >= turning.steps && switched.seconds > 2,
      'in-flight switch restarted the clock or misplaced the cockpit');
    await shot('cockpit-right');
    const cockpit = await sampleFrames(120);
    assert(cockpit.largestAngle < 4, 'cockpit flicked during roll-out');
    const hud = await sample.evaluate(() => Object.fromEntries(
      ['speed', 'height', 'vertical', 'heading', 'throttle'].map(id => [id, document.querySelector(`#flight-${id}`).value]),
    ));
    const inCruise = await read();
    assert(Math.abs(Number(hud.speed) - inCruise.readings.airspeed * 1.94384) < 3
      && Math.abs(Number(hud.height) - inCruise.readings.height) < 3
      && /^\d{3}$/.test(hud.heading), 'HUD does not reflect flight readings');
    await shot('cockpit');
    const compass = await sample.locator('.compass-strip').evaluate(strip => strip.style.transform);
    assert(compass.startsWith('translateX(') && parseFloat(compass.slice(11)) < -180,
      'heading tape did not follow the turn');
    await sample.keyboard.down('a');
    await wait(() => window.flyhoodFlight().state.bank < -0.42);
    await shot('cockpit-left');
    await sample.keyboard.up('a');
    await wait(() => Math.abs(window.flyhoodFlight().state.bank) < 0.025);

    checkpoint = 'mute, pause, and acceleration';
    await click('#flight-sound');
    await wait(() => window.flyhoodFlight().audio.muted && window.flyhoodFlight().audio.rms < 0.002);
    const muted = await read();
    assert(!muted.paused && muted.steps > inCruise.steps, 'mute paused the simulation');
    await click('#flight-sound');
    await wait(() => window.flyhoodFlight().audio.rms > 0.012);
    await choose('#flight-rate', '5');
    await wait(() => window.flyhoodFlight().rate === 5);
    const fast = await sampleFrames(120);
    const fastAudio = (await read()).audio;
    assert(fastAudio.engineHz < 61, 'time acceleration directly scaled the engine pitch');
    await sample.keyboard.press('Escape');
    await wait(() => window.flyhoodFlight().paused && window.flyhoodFlight().audio.rms < 0.002);
    const paused = await read();
    await click('#flight-view');
    await waitForView('chase');
    const cutWhilePaused = await read();
    assert(cutWhilePaused.steps === paused.steps && eyeDistance(cutWhilePaused) > 12,
      'cut while paused changed simulation state or failed to move the camera');

    checkpoint = 'cockpit approach, landing and full stop';
    await choose('#flight-scenario', 'approach');
    await sample.keyboard.press('c');
    await waitForView('cockpit');
    await shot('approach');
    await click('#flight-pause');
    await sample.keyboard.down('f');
    await wait(() => window.flyhoodFlight().state.throttle === 0);
    await sample.keyboard.up('f');
    const approach = await sampleFrames(120);
    await wait(() => window.flyhoodFlight().state.phase === 'ground');
    const landed = await read();
    assert(landed.audio.feedbackCount === 1 && landed.render.eye[1] > 1.5,
      'touchdown feedback was missing, repeated, or camera crossed the ground');
    await sample.keyboard.down('Space');
    await wait(() => window.flyhoodFlight().readings.airspeed === 0);
    await sample.keyboard.up('Space');
    assert((await read()).audio.feedbackCount === 1, 'touchdown audio repeated on the ground');
    await click('#flight-reset');
    const reset = await read();
    assert(reset.steps === 0 && reset.paused && reset.view === 'cockpit', 'reset lost the cockpit or failed to pause');

    checkpoint = 'compact cockpit framing';
    await sample.setViewportSize({ width: 1280, height: 720 });
    await wait(() => document.querySelector('canvas').width === 1280);
    const dockRight = await sample.locator('.flight-dock').evaluate(dock => dock.getBoundingClientRect().right);
    assert(dockRight < 360, 'compact cockpit controls cover the lower instruments');
    await shot('compact');

    const thirdParty = [...requests].filter(url => !url.startsWith(origin + '/'));
    assert(!errors.length && !thirdParty.length, JSON.stringify({ errors, thirdParty }));
    return {
      environment, chase, cockpit, fast, approach, hud,
      framing: { eyeDistance: eyeDistance(ground), verticalFov: ground.render.fov, compass, compactDockRight: dockRight },
      audio: {
        idle, powered, mutedRms: muted.audio.rms, pausedRms: paused.audio.rms,
        engineHzAt5x: fastAudio.engineHz, touchdowns: landed.audio.feedbackCount,
      },
      thirdParty, errors,
    };
  } catch (error) {
    const state = await read().catch(() => null);
    throw new Error(`${checkpoint}: ${error.message}\n${JSON.stringify(state)}\n${JSON.stringify(errors)}`);
  } finally {
    await context.close();
  }
}
