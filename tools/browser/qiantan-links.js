async page => {
  await page.unrouteAll({ behavior: 'wait' });
  const origin = new URL(page.url()).origin;
  const errors = [], external = [], views = [];
  await page.route(origin + '/**', route => route.continue());
  page.on('pageerror', error => errors.push(error.message));
  page.on('console', message => { if (message.type() === 'error') errors.push(message.text()); });
  page.on('request', request => { if (!request.url().startsWith(origin + '/')) external.push(request.url()); });
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto(origin + '/?map=city&measure=1');
  const selector = page.getByRole('combobox', { name: '城市地标机位' });
  for (const [name, label] of [
    ['overview', '前滩31 · 街区俯瞰'],
    ['plaza', '前滩31 · 广场与连廊'],
    ['theatre', '前滩31演艺中心'],
    ['campus', '上海纽约大学前滩校区'],
  ]) {
    await selector.selectOption({ label });
    await page.waitForFunction(() => {
      const s = window.flyhoodMeasure?.();
      return s?.ready && !s.missing && !s.map.pending && !s.map.failed.length &&
        s.map.tiles.includes('-2_9') && s.map.tiles.includes('-3_9') &&
        !document.querySelector('#status').textContent;
    });
    await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
    const { geometries, map } = await page.evaluate(() => window.flyhoodMeasure());
    views.push({ label, geometries, tiles: map.tiles.length });
    await page.screenshot({ path: 'output/playwright/qi31-' + name + '.jpg', type: 'jpeg', quality: 90 });
  }
  const ground = await page.evaluate(() => {
    const world = (x, z) => ({
      x: -1947.74 + x * Math.cos(0.081308) + z * Math.sin(0.081308),
      z: 9290.56 - x * Math.sin(0.081308) + z * Math.cos(0.081308),
    });
    return [[-98, -132], [-62, -112], [-74, -71], [-91, -57], [-18, -138]].map(([x, z]) => {
      const point = world(x, z);
      return { point, ...window.flyhoodTerrain(point) };
    });
  });
  if (ground.some(({ covered, heights }) => !covered || heights.some(y => Math.abs(y - 4.2) > 0.05))) {
    throw new Error('Site grade: ' + JSON.stringify(ground));
  }
  if (errors.length || external.length) throw new Error(JSON.stringify({ errors, external }));
  return { views, ground, errors, external, browser: await page.evaluate(() => navigator.userAgent) };
}
