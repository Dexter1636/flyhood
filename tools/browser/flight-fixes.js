async page => {
  const origin = page.url().split('/').slice(0, 3).join('/');
  const context = await page.context().browser().newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 });
  const sample = await context.newPage();
  const errors = [], external = [];
  sample.on('pageerror', error => errors.push(error.message));
  sample.on('request', request => { if (!request.url().startsWith(origin + '/')) external.push(request.url()); });
  const assert = (condition, message) => { if (!condition) throw new Error(message); };
  const read = () => sample.evaluate(() => window.flyhoodFlight());
  const wait = (predicate, arg) => sample.waitForFunction(predicate, arg, { timeout: 15_000 });
  const click = id => sample.locator('#' + id).click();
  const mapDialog = sample.locator('#flight-full-map');
  const mapCanvas = mapDialog.locator('canvas');
  const degrees = radians => radians * 180 / Math.PI;
  const frame = () => sample.evaluate(() => new Promise(requestAnimationFrame));
  const choose = async value => {
    await click('flight-menu-toggle');
    await sample.locator('#flight-scenario').selectOption(value);
  };

  let checkpoint = 'overview';
  try {
    await sample.bringToFront();
    await sample.goto(origin + '/?mode=play&measure=1');
    await wait(() => window.flyhoodFlight?.().terrainReady);
    await sample.route('**/overview.json', route => route.fulfill({ json: { water: [null] } }), { times: 1 });
    await click('flight-map-open');
    await wait(() => document.querySelector('#flight-map-water').textContent.includes('重新打开地图'));
    assert(Number(await mapCanvas.getAttribute('data-labels')) >= 8, 'an invalid water layer blocked navigation');
    await sample.keyboard.press('Escape');
    await mapDialog.waitFor({ state: 'hidden' });
    await click('flight-map-open');
    await mapDialog.waitFor();
    const overview = await mapDialog.boundingBox();
    assert(overview.width === 1440 && overview.height === 900, 'map does not fill the game viewport');
    await wait(() => document.querySelector('#flight-map-water').textContent === '');
    const visible = Number(await mapCanvas.getAttribute('data-labels'));
    assert(visible >= 8, 'city overview does not identify enough places');
    assert((await sample.locator('#flight-map-location').textContent()).includes('航向'), 'current heading is missing');
    await sample.screenshot({ path: 'output/playwright/flight-fixes-map.png' });
    await click('flight-map-center');
    await click('flight-map-zoom-in');
    assert(Number(await mapCanvas.getAttribute('data-labels')) >= 5, 'local view lacks useful landmarks');
    await sample.screenshot({ path: 'output/playwright/flight-fixes-map-local.png' });
    await sample.keyboard.press('Escape');
    await mapDialog.waitFor({ state: 'hidden' });
    assert((await read()).paused && (await read()).steps === 0, 'closing a paused map started flight');

    checkpoint = 'map while flying';
    await click('flight-start');
    await wait(() => window.flyhoodFlight().steps >= 12);
    await sample.keyboard.press('v');
    assert((await read()).view === 'cockpit', 'cockpit view was not selected');
    await click('flight-map-open');
    const frozen = await read();
    await sample.keyboard.down('w');
    await sample.waitForTimeout(180);
    await sample.keyboard.up('w');
    assert(frozen.paused && (await read()).steps === frozen.steps, 'flight or input advanced under the map');
    await click('flight-map-close');
    await wait(steps => window.flyhoodFlight().steps > steps, frozen.steps);
    await click('flight-map-open');
    await sample.evaluate(() => window.dispatchEvent(new Event('blur')));
    await sample.keyboard.press('Escape');
    await mapDialog.waitFor({ state: 'hidden' });
    assert((await read()).paused, 'closing the map after focus loss resumed flight');

    checkpoint = 'camera and keyboard sensitivity';
    await sample.goto(origin + '/?mode=flight&measure=1');
    await wait(() => window.flyhoodFlight?.().render.eye);
    const initial = await read();
    await sample.mouse.move(690, 340);
    await sample.mouse.down();
    await sample.mouse.move(850, 395, { steps: 5 });
    await sample.mouse.up();
    await frame();
    const orbit = await read();
    assert(orbit.render.eye[0] > initial.render.eye[0] + 5 && orbit.render.eye[1] < initial.render.eye[1],
      'chase drag moves in the wrong direction');

    const pitches = {};
    for (const desired of [1, 5, 10]) {
      await choose('cruise');
      for (let n = 0; n < [1, 5, 10].indexOf(desired); n++) await click('flight-rate');
      await click('flight-pause');
      const before = await read();
      await sample.keyboard.down('w');
      await sample.waitForTimeout(105);
      await sample.keyboard.up('w');
      const after = await read();
      await click('flight-pause');
      assert(after.rate === desired && after.state.phase === 'airborne', 'cruise time rate was not active');
      pitches[desired] = { pitchDegrees: degrees(after.state.pitch - before.state.pitch), steps: after.steps - before.steps };
      assert(pitches[desired].pitchDegrees < -0.11 && pitches[desired].pitchDegrees > -1.8, 'short press caused an abrupt pitch change');
    }
    assert(pitches[10].steps >= pitches[1].steps * 5, '10× did not advance extra simulation time');

    checkpoint = 'arrow flight controls';
    const arrows = {};
    for (const key of ['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight']) {
      await choose('cruise');
      await click('flight-pause');
      const before = await read();
      await sample.keyboard.down(key);
      await sample.waitForTimeout(280);
      const after = await read();
      await sample.keyboard.up(key);
      await click('flight-pause');
      arrows[key] = {
        pitchDegrees: degrees(after.state.pitch - before.state.pitch),
        bankDegrees: degrees(after.state.bank - before.state.bank),
      };
    }
    assert(arrows.ArrowUp.pitchDegrees < -0.35 && arrows.ArrowDown.pitchDegrees > 0.35,
      'up and down did not control pitch like W and S');
    assert(arrows.ArrowLeft.bankDegrees < -0.5 && arrows.ArrowRight.bankDegrees > 0.5,
      'left and right did not control roll like A and D');

    checkpoint = 'low approach time rate';
    await choose('approach');
    await click('flight-rate');
    await click('flight-rate');
    await click('flight-pause');
    await wait(() => window.flyhoodFlight().steps >= 20);
    const approach = await read();
    assert(approach.rate === 10 && approach.readings.height < 24 && approach.state.phase === 'airborne', 'near ground did not run at 10×');

    checkpoint = 'Hongqiao taxi collision';
    await sample.goto(origin + '/?mode=play&activity=free&airport=ZSSS&spawn=taxi&measure=1');
    await wait(() => window.flyhoodFlight?.().terrainReady);
    if ((await read()).view === 'cockpit') await sample.keyboard.press('v');
    await click('flight-start');
    await sample.keyboard.down('r');
    await wait(() => window.flyhoodFlight().state.throttle === 1);
    await sample.keyboard.up('r');
    await wait(() => window.flyhoodFlight().readings.airspeed >= 7);
    // Turn toward the ordinary building north-west of the Hongqiao taxi spawn.
    await sample.keyboard.down('ArrowLeft');
    await wait(() => {
      const { state } = window.flyhoodFlight();
      const [x, , z] = state.position;
      const bearing = (Math.atan2(-16630 - x, z - 2850) + 2 * Math.PI) % (2 * Math.PI);
      return state.heading <= bearing;
    });
    await sample.keyboard.up('ArrowLeft');
    await click('flight-rate');
    await click('flight-rate');
    await wait(() => window.flyhoodFlight().rate === 10 && window.flyhoodFlight().state.phase === 'ground');
    await wait(() => window.flyhoodFlight().state.phase === 'impact');
    const impact = await read();
    assert(impact.paused && impact.state.impactCause === 'obstacle' && impact.readings.airspeed === 0, 'building did not stop the taxi');
    assert(impact.state.position[0] > -16690 && impact.state.position[0] < -16560 &&
      impact.state.position[2] > 2460 && impact.state.position[2] < 2965, 'impact was outside the expected building footprint');
    const collision = sample.locator('.flight-result[open]');
    assert(await collision.locator('h2').textContent() === '撞击建筑', 'result failed to report building collision');
    await sample.screenshot({ path: 'output/playwright/flight-fixes-collision.jpg', type: 'jpeg', quality: 84 });
    await click('result-retry');
    const restarted = await read();
    assert(restarted.state.phase === 'ground' && restarted.paused && restarted.steps === 0, 'taxi restart retained impact');
    assert(!errors.length && !external.length, JSON.stringify({ errors, external }));
    return {
      overviewLabels: visible, mapPausedAtStep: frozen.steps, pitches, arrows, nearGroundRate: approach.rate,
      impact: { rate: impact.rate, position: impact.state.position, cause: impact.state.impactCause },
      externalRequests: external.length, errors,
    };
  } catch (error) {
    throw new Error(checkpoint + ': ' + error.message + ' ' + JSON.stringify(await read().catch(() => null)));
  } finally {
    await context.close();
  }
}
