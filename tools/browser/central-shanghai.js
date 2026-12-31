async page => {
  const origin = page.url().split('/').slice(0, 3).join('/');
  const errors = [], external = [];
  page.on('pageerror', error => errors.push(error.message));
  page.on('console', entry => { if (entry.type() === 'error') errors.push(entry.text()); });
  page.on('request', request => { if (!request.url().startsWith(origin + '/')) external.push(request.url()); });
  page.on('response', response => { if (response.status() >= 400) errors.push(response.url()); });
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto(`${origin}/?map=city&measure=1`);
  const select = page.getByRole('combobox', { name: '城市地标机位' });
  const settle = async tile => {
    await page.waitForFunction(tile => {
      const state = window.flyhoodMeasure?.();
      return state?.ready && !state.missing && !state.map.pending && !state.map.failed.length &&
        state.map.tiles.includes(tile) && !document.querySelector('#status').textContent;
    }, tile);
    return page.evaluate(() => window.flyhoodMeasure());
  };
  const initial = await settle('-2_0');
  const views = [];
  for (const [name, id, tile] of [
    ['skyline', null, '-1_-1'],
    ['bund', '5', '-2_-1'],
    ['east', '11', '-1_-1'],
    ['museum', '41', '-1_-1'],
    ['green', '42', '0_-1'],
    ['bfc', '43', '-1_0'],
    ['podium-banks', '44', '-1_-1'],
    ['podium-towers', '45', '0_0'],
    ['podium-bund', '46', '-1_0'],
    ['pearl-base', '47', '-1_-1'],
    ['pearl-crown', '48', '-1_-1'],
    ['shanghai-tower', '49', '0_0'],
    ['world-financial-center', '50', '0_-1'],
    ['jin-mao', '51', '0_-1'],
    ['both-banks', '52', '0_1'],
    ['daylight-skyline', '53', '-2_-1'],
  ]) {
    if (id) await select.selectOption(id);
    await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
    const state = await settle(tile);
    views.push({ name, geometries: state.geometries, textures: state.textures });
    await page.screenshot({ path: `output/playwright/central-${name}.jpg`, type: 'jpeg', quality: 88 });
  }
  const routes = [];
  for (const [route, tile] of [['bund-waterfront', '-1_-1'], ['lujiazui-waterfront', '-1_-2']]) {
    await select.selectOption(route);
    await page.waitForFunction(route => window.flyhoodMeasure?.()?.run?.route === route, route, { timeout: 60000 });
    const { run } = await settle(tile);
    if (run.uncoveredFrames || run.p95Ms > 33.3) throw new Error(JSON.stringify(run));
    routes.push(run);
  }
  await page.getByRole('button', { name: '重置', exact: true }).click();
  const reset = await settle('-2_0');
  if (reset.geometries !== initial.geometries || reset.textures !== initial.textures) {
    throw new Error('Scene resources did not return to the starting counts.');
  }
  await page.goto(`${origin}/?mode=play&measure=1`);
  await page.waitForFunction(() => window.flyhoodFlight?.()?.terrainReady);
  const destination = page.locator('#flight-destination');
  await destination.selectOption({ label: '浦东美术馆' });
  if (!await page.locator('#flight-runway-distance').textContent()) throw new Error('Missing museum navigation.');
  const birth = await page.evaluate(() => window.flyhoodFlight().state.position);
  await page.locator('#flight-rate').click();
  await page.locator('#flight-rate').click();
  await page.locator('#flight-start').click();
  await page.waitForFunction(() => {
    const flight = window.flyhoodFlight?.();
    return flight?.terrainReady && flight.state.position[2] < 0;
  }, undefined, { timeout: 30_000 });
  const { state, terrainReady, rate, steps, map } = await page.evaluate(() => window.flyhoodFlight());
  if (!terrainReady || rate !== 10 || state.phase !== 'airborne' || map.failed.length) {
    throw new Error(JSON.stringify({ state, rate, map }));
  }
  await page.screenshot({ path: 'output/playwright/central-flight.jpg', type: 'jpeg', quality: 88 });
  const flight = { birth, position: state.position, rate, steps, tiles: map.tiles.length };
  if (errors.length || external.length) throw new Error(JSON.stringify({ errors, external }));
  return { browser: await page.evaluate(() => navigator.userAgent), viewport: reset.canvas,
    initialGeometries: initial.geometries, resetGeometries: reset.geometries, views, routes, flight, errors, external };
}
