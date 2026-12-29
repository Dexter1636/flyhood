async page => {
  const origin = page.url().split('/').slice(0, 3).join('/');
  const errors = [], external = [];
  page.on('pageerror', error => errors.push(error.message));
  page.on('console', message => { if (message.type() === 'error') errors.push(message.text()); });
  page.on('request', request => { if (!request.url().startsWith(origin + '/')) external.push(request.url()); });
  page.on('response', response => {
    if (!response.ok() && response.status() !== 304) errors.push(response.status() + ' ' + response.url());
  });
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto(origin + '/?map=city&measure=1');
  const selector = page.getByRole('combobox', { name: '城市地标机位' });
  const views = [];
  for (const [label, name, tile] of [
    ['上海虹桥火车站', 'hongqiao-station', '-18_4'],
    ['虹桥 T1 · 虹桥路', 'hongqiao-t1', '-16_4'],
    ['虹桥 T2 · 停车楼与匝道', 'hongqiao-t2', '-18_4'],
    ['浦东 T1/T2 · 航站楼接驳', 'pudong', '28_9'],
    ['浦东北侧 · 磁浮与迎宾大道', 'pudong-maglev', '27_7'],
  ]) {
    await selector.selectOption({ label });
    // Let the observation camera move and publish the new streaming state first.
    await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
    await page.waitForFunction(id => {
      const state = window.flyhoodMeasure?.();
      return state?.ready && !state.missing && !state.map.pending && state.map.tiles.includes(id) &&
        !document.querySelector('#status').textContent;
    }, tile);
    await page.screenshot({ path: 'output/playwright/airport-after-' + name + '.jpg', type: 'jpeg', quality: 88 });
    const state = await page.evaluate(() => window.flyhoodMeasure());
    views.push({ name, tile, residentTiles: state.map.tiles.length, geometries: state.geometries });
  }
  for (const airport of ['ZSSS', 'ZSPD']) {
    await page.goto(origin + '/?mode=flight&airport=' + airport + '&measure=1');
    await page.waitForFunction(() => window.flyhoodFlight?.().terrainReady);
  }
  if (errors.length || external.length) throw new Error(JSON.stringify({ errors, external }));
  return { browser: await page.evaluate(() => navigator.userAgent), views, errors, external };
}
