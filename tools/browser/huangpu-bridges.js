async page => {
  const origin = page.url().split('/').slice(0, 3).join('/');
  const errors = [], external = [];
  page.on('pageerror', error => errors.push(error.message));
  page.on('console', message => { if (message.type() === 'error') errors.push(message.text()); });
  page.on('request', request => { if (!request.url().startsWith(origin + '/')) external.push(request.url()); });
  page.on('response', response => {
    if (!response.ok() && response.status() !== 304) errors.push(response.status() + ' ' + response.url());
  });
  await page.setViewportSize({ width: 1920, height: 1080 });
  await page.goto(origin + '/?map=city&measure=1');
  const selector = page.getByRole('combobox', { name: '城市地标机位' });
  const settled = tile => page.waitForFunction(id => {
    const state = window.flyhoodMeasure?.();
    return state?.ready && !state.missing && !state.map.pending &&
      state.map.tiles.includes(id) && !document.querySelector('#status').textContent;
  }, tile);

  await settled('-2_0');
  const views = [];
  for (const [name, label, cameraTile, bridgeTile, screenshot] of [
    ['lupu', '卢浦大桥', '-2_5', '-3_4', true],
    ['xupu', '徐浦大桥', '-3_12', '-4_11', true],
    ['nanpu', '南浦大桥', '-1_3', '0_3', false],
    ['yangpu', '杨浦大桥', '4_-3', '3_-3', false],
  ]) {
    await selector.selectOption({ label });
    await settled(cameraTile);
    await settled(bridgeTile);
    const { map, geometries } = await page.evaluate(() => window.flyhoodMeasure());
    views.push({ name, cameraTile, bridgeTile, residentTiles: map.tiles.length, geometries });
    if (screenshot) await page.screenshot({
      path: 'output/playwright/huangpu-' + name + '.jpg', type: 'jpeg', quality: 88,
    });
  }

  await page.goto(origin + '/?mode=play&measure=1');
  await page.waitForFunction(() => window.flyhoodFlight?.().terrainReady);
  const navigation = [];
  const distance = page.locator('#flight-runway-distance');
  for (const label of ['杨浦大桥', '南浦大桥', '卢浦大桥', '徐浦大桥']) {
    const previous = await distance.textContent();
    await page.locator('#flight-destination').selectOption({ label });
    await page.waitForFunction(previous => {
      const next = document.querySelector('#flight-runway-distance').textContent;
      return next !== previous && /^\d{3}° · /.test(next);
    }, previous);
    navigation.push({ label, bearingAndDistance: await distance.textContent() });
  }
  await page.locator('#flight-map-open').click();
  await page.waitForFunction(() => window.flyhoodFlight().paused &&
    document.querySelector('#flight-map-water').textContent === '');
  await page.screenshot({ path: 'output/playwright/huangpu-flight-map.jpg', type: 'jpeg', quality: 88 });
  if (errors.length || external.length) throw new Error(JSON.stringify({ errors, external }));
  return { browser: await page.evaluate(() => navigator.userAgent), views, navigation, errors, external };
}
