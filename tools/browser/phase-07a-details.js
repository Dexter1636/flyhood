async page => {
  const origin = page.url().split('/').slice(0, 3).join('/');
  const errors = [], external = [];
  page.on('pageerror', error => errors.push(error.message));
  page.on('request', request => { if (!request.url().startsWith(origin + '/')) external.push(request.url()); });
  await page.setViewportSize({ width: 1920, height: 1080 });
  await page.goto(`${origin}/?mode=flight&airport=ZSSS&measure=1`);
  const wait = () => page.waitForFunction(() => {
    const data = window.flyhoodFlight?.();
    return data?.airport.ready && data.airport.tiles >= 24;
  });
  const read = () => page.evaluate(() => window.flyhoodFlight());
  const menu = () => page.locator('#flight-menu-toggle').click();
  const shot = name => page.screenshot({ path: `output/playwright/phase-07a-detail-${name}.jpg`, type: 'jpeg', quality: 86 });
  const next = () => page.evaluate(() => new Promise(requestAnimationFrame));
  async function scenario(id) {
    await menu();
    await page.locator('#flight-scenario').selectOption(id);
    await wait();
  }
  async function pose(dx, dy) {
    await page.mouse.move(945, 350);
    await page.mouse.down();
    await page.mouse.move(945 + dx, 350 + dy, { steps: 6 });
    await page.mouse.up();
    await next();
  }
  await wait();
  const stats = await page.evaluate(async () => {
    const frames = [];
    let last = await new Promise(requestAnimationFrame);
    const agent = navigator.userAgent;
    for (let frame = 0; frame < 90; frame++) {
      const time = await new Promise(requestAnimationFrame);
      frames.push(time - last);
      last = time;
    }
    frames.sort((a, b) => a - b);
    return { userAgent: agent, viewport: [innerWidth, innerHeight], dpr: devicePixelRatio, scene: window.flyhoodFlight().render,
      p50Ms: frames[Math.ceil(frames.length * 0.5) - 1], p95Ms: frames[Math.ceil(frames.length * 0.95) - 1] };
  });

  await wait();
  await scenario('apron');
  await shot('apron-chase');
  const apron = await read();
  if (!apron.airport.paved || apron.airport.onRunway || apron.state.phase !== 'ground') throw new Error('Invalid apron position');
  await page.keyboard.press('v');
  await shot('apron-cockpit');

  await menu();
  await page.locator('#flight-runway').selectOption({ label: '36L' });
  await page.locator('#flight-scenario').selectOption('approach');
  await wait();
  await next();
  await pose(0, -42);
  await shot('approach-cockpit');
  const approach = await read();
  if (approach.airport.runway.runway.thresholdInset !== 300 || approach.state.phase !== 'airborne') throw new Error('Missing 36L threshold');
  await page.keyboard.press('v');
  await pose(0, 92);
  await shot('approach-chase');

  await menu();
  await page.locator('#flight-runway').selectOption({ label: '18L' });
  await page.locator('#flight-scenario').selectOption('cruise');
  await wait();
  await pose(415, 130);
  await shot('airport-overview');
  if (errors.length || external.length) throw new Error(JSON.stringify({ errors, external }));
  return { stats, apron: apron.state.position, approach: approach.state.position, errors, external };
}
