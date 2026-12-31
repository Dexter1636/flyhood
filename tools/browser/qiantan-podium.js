async page => {
  const origin = page.url().split('/').slice(0, 3).join('/');
  const errors = [], external = [], views = [];
  page.on('pageerror', error => errors.push(error.message));
  page.on('console', message => { if (message.type() === 'error') errors.push(message.text()); });
  page.on('request', request => { if (!request.url().startsWith(origin + '/')) external.push(request.url()); });
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto(origin + '/?map=city&measure=1');
  const selector = page.getByRole('combobox', { name: '城市地标机位' });
  for (const [name, label] of [
    ['south', '前滩中心与香格里拉 · 裙房'],
    ['north', '前滩中心 · 北侧步道'],
    ['existing', '前滩中心与太古里'],
  ]) {
    await selector.selectOption({ label });
    await page.waitForFunction(() => {
      const status = window.flyhoodMeasure?.();
      return status?.ready && !status.missing && !status.map.pending && !status.map.failed.length &&
        status.map.tiles.includes('-3_9') && !document.querySelector('#status').textContent;
    });
    await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
    const { geometries, map } = await page.evaluate(() => window.flyhoodMeasure());
    views.push({ label, geometries, tiles: map.tiles.length });
    await page.screenshot({ path: 'output/playwright/qiantan-podium-' + name + '.jpg', type: 'jpeg', quality: 88 });
  }
  const grades = await page.evaluate(() => {
    const sin = Math.sin(0.160907), cos = Math.cos(0.160907);
    return [[-94.5, -7], [77, -7], [0, -52], [0, -23], [24, -18.6]].map(([x, z]) => {
      const world = { x: -2286.31 + x * cos + z * sin, z: 9164.49 - x * sin + z * cos };
      return { world, ...window.flyhoodTerrain(world) };
    });
  });
  if (errors.length || external.length ||
      grades.some(({ covered, heights }) => !covered || heights.some(y => Math.abs(y - 4.2) > 0.05))) {
    throw new Error(JSON.stringify({ grades, errors, external }));
  }
  return { views, grades, errors, external, browser: await page.evaluate(() => navigator.userAgent) };
}
