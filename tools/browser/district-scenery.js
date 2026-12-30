async page => {
  const origin = page.url().split('/').slice(0, 3).join('/');
  const errors = [], external = [];
  page.on('pageerror', error => errors.push(error.message));
  page.on('console', message => { if (message.type() === 'error') errors.push(message.text()); });
  page.on('request', request => {
    if (!request.url().startsWith(`${origin}/`)) external.push(request.url());
  });
  page.on('response', response => {
    if (!response.ok() && response.status() !== 304) errors.push(`${response.status()} ${response.url()}`);
  });
  await page.setViewportSize({ width: 1920, height: 1080 });
  await page.goto(`${origin}/?map=city&measure=1`);
  const selector = page.getByRole('combobox', { name: '城市地标机位' });
  const settled = async tile => {
    await page.waitForFunction(id => {
      const state = window.flyhoodMeasure?.();
      return state?.ready && !state.missing && !state.map.pending && !state.map.failed.length &&
        state.map.tiles.includes(id) && !document.querySelector('#status').textContent;
    }, tile);
    return page.evaluate(() => window.flyhoodMeasure());
  };
  const initial = await settled('-2_0');
  const views = [];
  for (const [name, label, tile] of [
    ['qiantan', '前滩天际线', '-3_9'],
    ['taikoo', '前滩中心与太古里', '-3_9'],
    ['westbund', '西岸美术馆', '-4_7'],
    ['southstation', '上海南站', '-8_8'],
  ]) {
    await selector.selectOption({ label });
    await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
    const { map, geometries } = await settled(tile);
    views.push({ label, tile, residentTiles: map.tiles.length, geometries });
    await page.screenshot({ path: `output/playwright/district-${name}-production.jpg`, type: 'jpeg', quality: 88 });
  }

  const routes = [];
  for (const [id, tile] of [['west-bund', '-4_8'], ['sports-centre', '-3_8']]) {
    await selector.selectOption(id);
    await page.waitForFunction(id => window.flyhoodMeasure()?.run?.route === id, id, { timeout: 60000 });
    const { run } = await settled(tile);
    if (run.uncoveredFrames || run.p95Ms > 33.3) throw new Error(JSON.stringify(run));
    routes.push(run);
  }
  await page.getByRole('button', { name: '重置', exact: true }).click();
  const reset = await settled('-2_0');
  if (reset.geometries !== initial.geometries || reset.textures !== initial.textures) {
    throw new Error('District geometry or textures stayed live after reset.');
  }

  await page.goto(`${origin}/?mode=play&measure=1`);
  await page.waitForFunction(() => window.flyhoodFlight?.().terrainReady);
  const destination = page.locator('#flight-destination');
  const distance = page.locator('#flight-runway-distance');
  const navigation = [];
  for (const label of ['上海南站', '前滩中心', '西岸美术馆']) {
    const previous = await distance.textContent();
    await destination.selectOption({ label });
    await page.waitForFunction(previous => {
      const next = document.querySelector('#flight-runway-distance').textContent;
      return next !== previous && /^\d{3}° · /.test(next);
    }, previous);
    navigation.push({ label, bearingAndDistance: await distance.textContent() });
  }
  if (await destination.locator('option').filter({ hasText: '爱博三村' }).count()) {
    throw new Error('Aibo is a destination.');
  }
  await page.locator('#flight-map-open').click();
  await page.waitForFunction(() => window.flyhoodFlight().paused &&
    document.querySelector('#flight-map-water').textContent === '');
  if (errors.length || external.length) throw new Error(JSON.stringify({ errors, external }));
  return { browser: await page.evaluate(() => navigator.userAgent), viewport: reset.canvas,
    views, routes, navigation, resetGeometries: reset.geometries, errors, external };
}
