async page => {
  const origin = page.url().split('/').slice(0, 3).join('/');
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  const assert = (condition, message) => { if (!condition) throw new Error(message); };
  const read = () => page.evaluate(() => window.flyhoodFlight());
  const pause = page.locator('#flight-pause');
  const rate = page.locator('#flight-rate');
  const alert = page.locator('#flight-alert');
  await page.setViewportSize({ width: 1366, height: 768 });
  await page.goto(`${origin}/?mode=play&activity=free&measure=1`);
  await page.locator('#flight-start').click();

  for (const expected of [5, 10, 1]) {
    await rate.click();
    await page.waitForFunction(expected => {
      const flight = window.flyhoodFlight();
      return flight.requested === expected && flight.rate === expected;
    }, expected);
  }
  await page.keyboard.press('v');
  await page.keyboard.down('d');
  await page.waitForFunction(() => window.flyhoodFlight().state.bank > 0.1);
  const lostAt = await page.evaluate(() => {
    const canvas = document.querySelector('#viewport canvas');
    const gl = canvas.getContext('webgl2');
    const extension = gl?.getExtension('WEBGL_lose_context');
    if (!extension) throw new Error('WEBGL_lose_context unavailable');
    window.restoreFlyhoodGraphics = () => extension.restoreContext();
    return new Promise(resolve => {
      canvas.addEventListener('webglcontextlost', () => resolve(window.flyhoodFlight().steps), { once: true });
      extension.loseContext();
    });
  });
  await page.waitForFunction(() => document.querySelector('#flight-alert').textContent.includes('画面中断'));
  assert(await pause.isDisabled(), 'resume control enabled while graphics were unavailable');
  await page.keyboard.press('Escape');
  await page.screenshot({ path: 'output/playwright/phase-09a-context-lost.jpg', type: 'jpeg', quality: 85 });
  const duringLoss = await read();
  assert(duringLoss.steps === lostAt && duringLoss.paused, 'simulation advanced while graphics were unavailable');

  await page.evaluate(() => window.restoreFlyhoodGraphics());
  await page.waitForFunction(() => {
    const gl = document.querySelector('#viewport canvas').getContext('webgl2');
    return !gl.isContextLost() && !document.querySelector('#flight-pause').disabled && window.flyhoodFlight().render.drawCalls > 0;
  });
  const restored = await read();
  assert(restored.steps === lostAt && restored.paused && restored.view === 'cockpit', 'restore changed flight state or view');
  assert(await alert.isHidden(), 'graphics warning persisted after restore');
  await pause.click();
  await page.waitForFunction(step => window.flyhoodFlight().steps >= step + 150, lostAt);
  const resumed = await read();
  assert(Math.abs(resumed.state.bank) < 0.03, 'steering input remained held across context loss');
  await page.keyboard.up('d');

  await page.keyboard.down('r');
  await page.waitForFunction(throttle => window.flyhoodFlight().state.throttle > throttle + 0.1, resumed.state.throttle);
  await page.evaluate(() => window.dispatchEvent(new Event('blur')));
  const blurred = await read();
  assert(blurred.paused, 'blur did not pause');
  await pause.click();
  await page.waitForFunction(step => window.flyhoodFlight().steps >= step + 30, blurred.steps);
  assert((await read()).state.throttle === blurred.state.throttle, 'throttle input remained held across blur');
  await page.keyboard.up('r');

  await page.locator('#flight-menu-toggle').click();
  await page.locator('#flight-reset').click();
  await page.waitForFunction(() => {
    const flight = window.flyhoodFlight();
    return flight.terrainReady && flight.steps === 0 && flight.map?.pending === 0;
  });
  const reset = await read();
  assert(reset.paused && reset.requested === 1 && reset.view === 'cockpit', 'reset did not restore flight readiness');
  assert(!errors.length, errors.join('\n'));
  return {
    rates: [5, 10, 1], lostAt, duringLoss: duringLoss.steps, restoredAt: restored.steps,
    resumedAt: resumed.steps, pausedOnBlur: blurred.paused, resetAt: reset.steps, errors,
  };
}
