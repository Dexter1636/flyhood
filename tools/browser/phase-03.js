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
  const renderFrame = () => sample.evaluate(() => new Promise(requestAnimationFrame));
  const click = id => sample.locator(id).click();
  async function openMenu() {
    if (!await sample.locator('#flight-menu').isVisible()) await click('#flight-menu-toggle');
  }
  async function chooseScenario(value) {
    await openMenu();
    await sample.locator('#flight-scenario').selectOption(value);
  }
  async function menuAction(id) {
    await openMenu();
    await click(id);
  }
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

  async function observeReturn(field, baseline, panned, releasedAt) {
    const result = await sample.evaluate(async ({ field, baseline, panned, releasedAt }) => {
      let movedAt;
      let middleFrames = 0;
      while (performance.now() - releasedAt < 4500) {
        const now = await new Promise(requestAnimationFrame);
        const values = window.flyhoodFlight().render[field];
        const distance = (a, b) => Math.hypot(...a.map((value, i) => value - b[i]));
        if (distance(values, panned) > 0.001) movedAt ??= now;
        if (distance(values, baseline) < 0.001) {
          return { holdMs: movedAt - releasedAt, returnMs: now - movedAt, middleFrames };
        }
        if (movedAt !== undefined) middleFrames++;
      }
      throw new Error('camera did not return to center');
    }, { field, baseline, panned, releasedAt });
    assert(result.holdMs >= 2850 && result.holdMs <= 3300, 'camera did not hold its view for about three seconds');
    assert(result.returnMs > 350 && result.returnMs < 850 && result.middleFrames > 5, 'camera did not return smoothly');
    return result;
  }

  async function sampleCabinBottom(screenshot = false) {
    const views = [['down', 0], ['left', 355], ['right', -355]];
    const results = [];
    for (const [name, dx] of views) {
      await sample.mouse.move(960, 535);
      await sample.mouse.down({ button: 'left' });
      await sample.mouse.move(960 + dx, 315, { steps: 7 });
      const rgba = await sample.evaluate(() => new Promise(resolve => requestAnimationFrame(() => {
        const source = document.querySelector('#viewport canvas');
        const canvas = document.createElement('canvas');
        canvas.width = 40;
        canvas.height = 20;
        const paint = canvas.getContext('2d');
        paint.drawImage(source, source.width * 0.35, source.height * 0.70, source.width * 0.30, source.height * 0.24,
          0, 0, canvas.width, canvas.height);
        resolve([...paint.getImageData(0, 0, canvas.width, canvas.height).data]);
      })));
      if (screenshot && name === 'down') await shot('cabin-bottom');
      results.push({ name, rgba });
      await sample.mouse.up({ button: 'left' });
      await sample.keyboard.press('v');
      await waitForView('chase');
      await sample.keyboard.press('v');
      await waitForView('cockpit');
    }
    return results;
  }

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

    checkpoint = 'chase mouse-look, north-up map and HUD controls';
    const map = () => sample.locator('#flight-minimap').evaluate(canvas => canvas.toDataURL());
    const firstMap = await map();
    const distance = () => sample.locator('#flight-runway-distance').evaluate(output => output.value);
    const runwayDistanceAtSpawn = await distance();
    assert(runwayDistanceAtSpawn === '680 m', 'runway distance does not match the takeoff spawn');
    assert(await sample.locator('#flight-pause').textContent() === '已暂停'
      && await sample.locator('#flight-rate').textContent() === '1×', 'paused session controls are not compact');

    await click('#flight-rate');
    assert((await read()).requested === 5 && (await read()).rate === 1
      && (await sample.locator('#flight-rate').getAttribute('title')).includes('实际为 1×'), 'missing ground speed limit');
    await click('#flight-rate');
    assert((await read()).requested === 10 && (await read()).rate === 1
      && await sample.locator('#flight-rate').textContent() === '10×', '10× was not available in a regular flight');
    await click('#flight-rate');
    assert((await read()).requested === 1, 'rate list did not wrap from 10× to 1×');

    await openMenu();
    assert(await sample.locator('#flight-menu-toggle').getAttribute('aria-expanded') === 'true', 'menu did not open');
    await sample.keyboard.press('Escape');
    assert(!await sample.locator('#flight-menu').isVisible() && (await read()).paused, 'Escape should close the menu first');
    await openMenu();
    await sample.mouse.click(960, 340);
    assert(!await sample.locator('#flight-menu').isVisible(), 'outside click did not close the menu');

    await sample.mouse.move(940, 400);
    await sample.mouse.down({ button: 'left' });
    await sample.mouse.move(1150, 470, { steps: 6 });
    await sample.mouse.up({ button: 'left' });
    const chaseReleasedAt = await sample.evaluate(() => performance.now());
    await renderFrame();
    const orbit = await read();
    assert(orbit.render.eye[0] < ground.render.eye[0] - 5
      && orbit.steps === 0 && await map() === firstMap, 'chase orbit changed flight or minimap heading');
    await sample.mouse.move(1300, 370);
    await renderFrame();
    assert(JSON.stringify((await read()).render.eye) === JSON.stringify(orbit.render.eye), 'unheld pointer moved the view');
    const chaseReturn = await observeReturn('eye', ground.render.eye, orbit.render.eye, chaseReleasedAt);
    assert((await read()).steps === 0 && await map() === firstMap, 'camera return advanced simulation or changed the map');

    checkpoint = 'cockpit mouse-look and takeoff';

    await sample.keyboard.press('v');
    await waitForView('cockpit');
    await shot('takeoff');
    const cockpitGround = await read();
    assert(eyeDistance(cockpitGround) < 1.15 && cockpitGround.render.eye[1] > 1.5
      && cockpitGround.steps === 0 && await map() === firstMap, 'switch moved the airplane, cockpit or map');
    await sample.mouse.move(940, 400);
    await sample.mouse.down({ button: 'left' });
    await sample.mouse.move(1110, 435, { steps: 6 });
    await sample.mouse.up({ button: 'left' });
    const cockpitReleasedAt = await sample.evaluate(() => performance.now());
    await renderFrame();
    const cockpitLook = await read();
    const yawDelta = cockpitLook.render.rotation[1] - cockpitGround.render.rotation[1];
    const pitchDelta = cockpitLook.render.rotation[0] - cockpitGround.render.rotation[0];
    assert(yawDelta > 0.20 && pitchDelta > 0.04
      && JSON.stringify(cockpitLook.render.eye) === JSON.stringify(cockpitGround.render.eye),
      'cockpit view did not follow the drag around the seat');
    await shot('mouse-look');
    const cockpitReturn = await observeReturn('rotation', cockpitGround.render.rotation, cockpitLook.render.rotation, cockpitReleasedAt);
    checkpoint = 'cabin bottom at runway spawn';
    const cabinOnGround = await sampleCabinBottom(true);

    checkpoint = 'cockpit takeoff';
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

    checkpoint = 'cabin bottom in cruise';
    await chooseScenario('cruise');
    assert((await read()).view === 'cockpit', 'reset changed the selected view');
    const cabinInAir = await sampleCabinBottom();
    // The two locations have different ground underneath. The footwell should
    // render almost the same, allowing for the slight change in aircraft pitch.
    const cabinBottom = cabinOnGround.map(({ name, rgba }, viewIndex) => {
      let differentPixels = 0;
      let visiblePixels = 0;
      const current = cabinInAir[viewIndex].rgba;
      for (let i = 0; i < rgba.length; i += 4) {
        if (rgba[i + 3] === 255 && current[i + 3] === 255 && rgba[i + 1] > 10) visiblePixels++;
        if (Math.max(Math.abs(rgba[i] - current[i]), Math.abs(rgba[i + 1] - current[i + 1]),
          Math.abs(rgba[i + 2] - current[i + 2])) > 12) differentPixels++;
      }
      const pixels = rgba.length / 4;
      assert(visiblePixels === pixels && differentPixels <= pixels * 0.01,
        `cabin bottom changed with terrain below when looking ${name}: ${differentPixels} / ${pixels}`);
      return { view: name, comparedPixels: pixels, differentPixels };
    });

    checkpoint = 'airborne view switching, chase turn and instruments';
    await menuAction('#flight-view');
    await waitForView('chase');
    await click('#flight-pause');
    await sample.keyboard.down('d');
    const chase = await sampleFrames(150);
    await sample.keyboard.up('d');
    const turning = await read();
    assert(await distance() !== runwayDistanceAtSpawn && await map() !== firstMap, 'flight did not update the map');
    assert(turning.state.bank > 0.5 && eyeDistance(turning) > 17 && chase.largestAngle < 4,
      'chase did not follow the bank continuously at the wider distance');
    assert(turning.state.turnPitch > 0.01 && turning.state.turnPitch < 0.04,
      'bank did not add partial back pressure');
    await shot('chase');
    await sample.keyboard.press('v');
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
    await menuAction('#flight-sound');
    await wait(() => window.flyhoodFlight().audio.muted && window.flyhoodFlight().audio.rms < 0.002);
    const muted = await read();
    assert(!muted.paused && muted.steps > inCruise.steps, 'mute paused the simulation');
    await menuAction('#flight-sound');
    await wait(() => window.flyhoodFlight().audio.rms > 0.012);
    await click('#flight-rate');
    assert((await read()).requested === 5, 'rate button did not select 5×');
    await wait(() => window.flyhoodFlight().rate === 5);
    const fast = await sampleFrames(120);
    const fastAudio = (await read()).audio;
    assert(fastAudio.engineHz < 61, 'time acceleration directly scaled the engine pitch');
    await sample.keyboard.press('Escape');
    await wait(() => window.flyhoodFlight().paused && window.flyhoodFlight().audio.rms < 0.002);
    const paused = await read();
    await menuAction('#flight-view');
    await waitForView('chase');
    const cutWhilePaused = await read();
    assert(cutWhilePaused.steps === paused.steps && eyeDistance(cutWhilePaused) > 12,
      'cut while paused changed simulation state or failed to move the camera');

    checkpoint = 'cockpit approach, landing and full stop';
    await chooseScenario('approach');
    await sample.keyboard.press('v');
    await waitForView('cockpit');
    await shot('approach');
    await click('#flight-pause');
    await sample.keyboard.down('f');
    await wait(() => window.flyhoodFlight().state.throttle === 0);
    await sample.keyboard.up('f');
    const brakeHint = sample.locator('#flight-brake');
    const brakeHighlighted = () => brakeHint.evaluate(hint => hint.classList.contains('is-braking'));
    const waitForBrake = active => wait(expected =>
      document.querySelector('#flight-brake').classList.contains('is-braking') === expected, active);

    await sample.keyboard.down('Space');
    await renderFrame();
    assert((await read()).state.phase === 'airborne' && !await brakeHighlighted(),
      'ground brake appeared active in the air');
    await sample.keyboard.up('Space');

    const approach = await sampleFrames(120);
    await wait(() => window.flyhoodFlight().state.phase === 'ground');
    const landed = await read();
    assert(landed.audio.feedbackCount === 1 && landed.render.eye[1] > 1.5,
      'touchdown feedback was missing, repeated, or camera crossed the ground');
    await sample.keyboard.down('Space');
    await waitForBrake(true);
    const brakeColor = await brakeHint.locator('kbd').evaluate(cap => getComputedStyle(cap).backgroundColor);
    assert(brakeColor === 'rgb(244, 205, 127)', 'the Space keycap did not show its active color');
    await wait(() => document.querySelector('#flight-pause').textContent === '地面');
    await shot('brake');
    await wait(() => window.flyhoodFlight().readings.airspeed === 0);
    await sample.keyboard.up('Space');
    await waitForBrake(false);
    assert((await read()).audio.feedbackCount === 1, 'touchdown audio repeated on the ground');

    checkpoint = 'brake clears on pause, blur and reset';
    await sample.keyboard.down('Space');
    await waitForBrake(true);
    await sample.keyboard.press('Escape');
    assert((await read()).paused && !await brakeHighlighted(), 'pause left the brake highlight lit');
    await sample.keyboard.up('Space');
    await click('#flight-pause');
    await sample.keyboard.down('Space');
    await waitForBrake(true);
    await sample.evaluate(() => window.dispatchEvent(new Event('blur')));
    assert((await read()).paused && !await brakeHighlighted(), 'blur left the brake highlight lit');
    await sample.keyboard.up('Space');
    await click('#flight-pause');
    await sample.keyboard.down('Space');
    await waitForBrake(true);
    await menuAction('#flight-reset');
    const reset = await read();
    assert(reset.steps === 0 && reset.paused && reset.view === 'cockpit' && !await brakeHighlighted(),
      'reset left the brake highlight lit, lost the cockpit or failed to pause');
    await sample.keyboard.up('Space');

    checkpoint = 'compact cockpit framing';
    await sample.setViewportSize({ width: 1280, height: 720 });
    await wait(() => document.querySelector('canvas').width === 1280);
    const geometry = await sample.evaluate(() => {
      const rect = selector => document.querySelector(selector).getBoundingClientRect();
      const center = selector => (rect(selector).left + rect(selector).right) / 2;
      return {
        dockHeight: rect('.flight-controls').height,
        dockCenterError: Math.abs(center('.flight-controls') - innerWidth / 2),
        bearingCenterError: Math.abs(center('#flight-heading') - center('.compass-readout')),
        mapWidth: rect('#flight-minimap').width,
      };
    });
    assert(geometry.dockHeight < 40 && geometry.dockCenterError < 1 && geometry.bearingCenterError < 1
      && geometry.mapWidth >= 144, 'compact HUD alignment or sizing failed');
    await shot('compact');
    await openMenu();
    await shot('menu');

    const thirdParty = [...requests].filter(url => !url.startsWith(origin + '/'));
    assert(!errors.length && !thirdParty.length, JSON.stringify({ errors, thirdParty }));
    return {
      environment, chase, cockpit, fast, approach, hud,
      framing: { eyeDistance: eyeDistance(ground), verticalFov: ground.render.fov, compass, ...geometry },
      navigation: {
        runwayDistanceAtSpawn, mouseLookInBothViews: true, mapIndependentOfMouseLook: true, chaseReturn, cockpitReturn,
        rateCycle: [1, 5, 10, 1],
      },
      cockpitDrag: { yawDelta, pitchDelta },
      cabinBottom,
      brakeFeedback: { brakeColor, groundOnly: true, clearsOnReleasePauseBlurAndReset: true },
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
