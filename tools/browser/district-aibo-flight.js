async page => {
  await page.unrouteAll({ behavior: 'wait' });
  const errors = [], external = [];
  const origin = page.url().split('/').slice(0, 3).join('/');
  const approach = page.url().includes('approach=lianghua')
    ? { start: [-18358, 115, 2150], heading: 233, endZ: 2510, maxEndX: -18785, screenshot: 'district-lianghua-flight' }
    : { start: [-18720, 170, 1730], heading: 160, endZ: 2270, maxEndX: -18250, screenshot: 'district-aibo-flight' };
  page.on('pageerror', error => errors.push(error.message));
  page.on('console', message => { if (message.type() === 'error') errors.push(message.text()); });
  page.on('request', request => { if (!request.url().startsWith(`${origin}/`)) external.push(request.url()); });
  // Inject the flight start in the development preview.
  await page.route(/\/src\/flight\/scenarios\.ts(?:\?|$)/, async route => {
    const result = await route.fetch();
    const source = await result.text();
    const position = `position: [${approach.start.join(', ')}]`;
    const heading = `const riverHeading = radians(${approach.heading})`;
    const start = source.replace(/position:\s*\[\s*465,\s*345,\s*1725\s*\]/, position)
      .replace('const riverHeading = radians(324)', heading);
    if (!start.includes(position) || !start.includes(heading)) throw new Error('Temporary test spawn missing');
    await route.fulfill({ response: result, body: start });
  });
  await page.setViewportSize({ width: 1920, height: 1080 });
  await page.goto(`${origin}/?mode=play&measure=1`);
  await page.waitForFunction(() => window.flyhoodFlight?.().terrainReady && !document.querySelector('#flight-start')?.disabled);
  const start = await page.evaluate(() => window.flyhoodFlight());
  if (start.state.position[0] !== approach.start[0]) throw new Error('Aibo spawn not set');
  await page.locator('#flight-start').click();
  const timings = await page.evaluate(endZ => new Promise(resolve => {
    const intervals = [];
    let pending = 0, peakCalls = 0, peakTriangles = 0;
    let first, previous;
    function next(now) {
      const state = window.flyhoodFlight();
      first ??= now;
      if (previous) intervals.push(now - previous);
      previous = now;
      if (!state.terrainReady) pending++;
      peakCalls = Math.max(peakCalls, state.render.drawCalls ?? 0);
      peakTriangles = Math.max(peakTriangles, state.render.triangles ?? 0);
      if (state.state.position[2] < endZ && now - first < 25000) return requestAnimationFrame(next);
      intervals.sort((a, b) => a - b);
      resolve({ frames: intervals.length, p50Ms: intervals[Math.ceil(intervals.length * .5) - 1],
        p95Ms: intervals[Math.ceil(intervals.length * .95) - 1], maxMs: intervals.at(-1),
        over50Ms: intervals.filter(t => t > 50).length, pending, peakCalls, peakTriangles });
    }
    requestAnimationFrame(next);
  }), approach.endZ);
  const state = await page.evaluate(() => window.flyhoodFlight());
  if (state.state.position[2] < approach.endZ || state.state.position[0] > approach.maxEndX || state.state.phase !== 'airborne' ||
      state.map.failed.length || !state.map.tiles.includes('-19_2') || errors.length || external.length ||
      timings.pending || timings.p95Ms > 33.3) {
    throw new Error(JSON.stringify({ state, timings, errors, external }));
  }
  await page.screenshot({ path: `output/playwright/${approach.screenshot}.jpg`, type: 'jpeg', quality: 88 });
  return { start: start.state.position, end: state.state.position, phase: state.state.phase, seconds: state.seconds,
    loaded: state.map.tiles.length, camera: state.view, timings, errors, external };
}
