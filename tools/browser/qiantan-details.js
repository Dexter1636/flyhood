async page => {
  const origin = page.url().split('/').slice(0, 3).join('/');
  const errors = [], external = [];
  page.on('pageerror', error => errors.push(error.message));
  page.on('console', message => { if (message.type() === 'error') errors.push(message.text()); });
  page.on('request', request => {
    if (!request.url().startsWith(`${origin}/`)) external.push(request.url());
  });
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto(`${origin}/?map=city&measure=1`);
  const selector = page.getByRole('combobox', { name: '城市地标机位' });
  const ready = () => page.waitForFunction(() => {
    const s = window.flyhoodMeasure?.();
    return s?.ready && !s.missing && !s.map.pending && !s.map.failed.length &&
      s.map.tiles.includes('-2_9') && s.map.tiles.includes('-3_9') &&
      !document.querySelector('#status').textContent;
  });
  const views = [];
  for (const [name, label] of [
    ['shuntak', '前滩信德中心'], ['theatre', '前滩31演艺中心'],
    ['campus', '上海纽约大学前滩校区'], ['campus-court', '上海纽约大学 · 内庭院'],
  ]) {
    await selector.selectOption({ label });
    await ready();
    await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
    const { geometries, map } = await page.evaluate(() => window.flyhoodMeasure());
    views.push({ name, label, geometries, tiles: map.tiles.length });
    await page.screenshot({ path: `output/playwright/qt3-${name}-after.jpg`, type: 'jpeg', quality: 89 });
  }
  const ground = await page.evaluate(() => [
    [-2087.87, 9205.31], [-1960, 9218], [-1947.74, 9290.56],
    [-2375.39, 9444.7], [-2319.12, 9418.71],
  ].map(([x, z]) => ({ x, z, ...window.flyhoodTerrain({ x, z }) })));
  if (ground.some(({ heights, covered }) => !covered || heights.some(y => Math.abs(y - 4.2) > 0.03))) {
    throw new Error(`Uneven site grade: ${JSON.stringify(ground)}`);
  }
  if (errors.length || external.length) throw new Error(JSON.stringify({ errors, external }));
  return { browser: await page.evaluate(() => navigator.userAgent), views, ground, errors, external };
}
