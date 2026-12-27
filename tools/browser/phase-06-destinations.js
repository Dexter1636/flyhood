async page => {
  const origin = page.url().split('/').slice(0, 3).join('/');
  const before = page.url().includes('&before=1');
  const errors = [], external = [];
  page.on('pageerror', error => errors.push(error.message));
  page.on('console', message => { if (message.type() === 'error') errors.push(message.text()); });
  page.on('request', request => { if (!request.url().startsWith(`${origin}/`)) external.push(request.url()); });
  page.on('response', response => {
    if (!response.ok() && response.status() !== 304) errors.push(`${response.status()} ${response.url()}`);
  });
  await page.setViewportSize({ width: 1920, height: 1080 });
  await page.goto(`${origin}/?map=city&measure=1${before ? '&before=1' : ''}`);
  const settled = async tiles => {
    await page.waitForFunction(ids => {
      const state = window.flyhoodMeasure?.();
      return state?.ready && !state.missing && !state.map.pending &&
        !document.querySelector('#status').textContent && ids.every(id => state.map.tiles.includes(id));
    }, tiles);
    return page.evaluate(() => window.flyhoodMeasure());
  };
  const selector = page.getByRole('combobox', { name: '城市地标机位' });
  const initial = await settled(['-2_0']);
  const views = [];
  for (const [view, name, tiles, probes] of [
    ['16', 'oriental', ['-3_8'], [
      [-2527, 8450, 4.2], [-2500, 8505, 4.2], [-2652, 8678, 4.2], [-2698, 8726, 4.2], [-2940, 8530, 4.2],
    ]],
    ['17', 'hongqiao-station', ['-18_4', '-18_3'], [
      [-17574, 4225, 5.4], [-17748, 4185, 5.4], [-17410, 4100, 5.4],
      [-17575, 3995, 5.4], [-17575, 4365, 5.4],
    ]],
    ['18', 'disney', ['14_10'], [
      [14672, 10193, 2.6], [14663, 10187, 2.6], [14426, 10426, 2.6], [14324, 10351, 2.6],
    ]],
    ['19', 'xujiahui', ['-7_5'], [
      [-6047, 5742, 4.5], [-5969, 5708, 4.5], [-6397, 5749, 4.5], [-6437, 5746, 4.5],
    ]],
    ['20', 'exhibition', ['-20_4', '-20_5'], [
      [-19242, 4836, 2.9], [-19362, 4631, 2.9], [-19570, 4780, 2.9],
    ]],
    ['21', 'pudong-football', ['10_-1'], [[10206, -382, 3.2], [10187, -449, 3.2]]],
    ['22', 'hongkou-football', ['-3_-5'], [[-2197, -4168, 6.7], [-2250, -4170, 6.7]]],
  ]) {
    await selector.selectOption(view);
    await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
    const state = await settled(tiles);
    const heights = before ? [] : await page.evaluate(points => points.map(([x, z]) =>
      window.flyhoodTerrain({ x, z }).heights[0]), probes);
    if (!before && heights.some((height, i) => !Number.isFinite(height) || Math.abs(height - probes[i][2]) > 0.001)) {
      throw new Error(`Landmark site grade mismatch for ${name}: ${JSON.stringify({ probes, heights })}`);
    }
    await page.screenshot({ path: `output/playwright/phase-06-${name}-${before ? 'before' : 'after'}.jpg`,
      type: 'jpeg', quality: 88 });
    views.push({ name, tiles, residentTiles: state.map.tiles.length, geometries: state.geometries, probes, heights });
  }
  const runs = [];
  if (!before) {
    for (const [route, tile] of [
      ['sports-centre', '-4_8'], ['disney-resort', '14_10'], ['nanpu', '0_3'], ['bund-waterfront', '-2_-2'],
    ]) {
      await selector.selectOption(route);
      await page.waitForFunction(id => window.flyhoodMeasure()?.run?.route === id, route, { timeout: 60000 });
      const { run } = await settled([tile]);
      if (run.uncoveredFrames || run.p95Ms > 33.3) throw new Error(JSON.stringify(run));
      runs.push(run);
    }
  }
  await page.getByRole('button', { name: '重置', exact: true }).click();
  const restored = await settled(['-2_0']);
  if (await selector.inputValue() ||
      JSON.stringify(initial.map.tiles) !== JSON.stringify(restored.map.tiles) ||
      initial.geometries !== restored.geometries || initial.textures !== restored.textures ||
      restored.map.failed.length || external.length || errors.length) {
    throw new Error(JSON.stringify({ initial, restored, external, errors }));
  }
  return { canvas: restored.canvas, before, views, runs, external, errors,
    userAgent: await page.evaluate(() => navigator.userAgent) };
}
