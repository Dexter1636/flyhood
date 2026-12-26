async page => {
  const origin = page.url().split('/').slice(0, 3).join('/');
  const url = `${origin}/?map=pipeline&measure=1`;
  const warnings = [];
  const requests = new Set();
  await page.setViewportSize({ width: 1920, height: 1080 });
  page.on('request', request => requests.add(request.url()));
  page.on('pageerror', error => warnings.push(error.message));

  const left = { x: -1000.001, z: 50 };
  const right = { x: -999.999, z: 50 };
  const waitStable = async () => {
    await page.waitForFunction(() => {
      const state = window.flyhoodMeasure?.();
      return state?.ready && state.missing === 0 && state.map.pending === 0 && state.map.failed.length === 0;
    });
    return page.evaluate(() => window.flyhoodMeasure());
  };
  const terrain = () => page.evaluate(([left, right]) => window.flyhoodTerrain(left, right), [left, right]);

  await page.route('**/shanghai-pipeline-v2/-2_0.tile', route =>
    route.fulfill({ status: 200, body: 'Invalid gzip payload' }), { times: 1 });
  await page.goto(url);
  await page.getByRole('button', { name: '重试' }).waitFor();
  const failure = await page.evaluate(() => window.flyhoodMeasure());
  const unavailable = await terrain();
  if (failure.map.failed[0] !== '-2_0' || unavailable.covered || unavailable.heights[0] !== undefined) {
    throw new Error('A corrupted tile was incorrectly available for ground queries.');
  }
  await page.getByRole('button', { name: '重试' }).click();
  await waitStable();
  const restored = await terrain();
  if (!restored.covered || restored.heights.some(height => !Number.isFinite(height)) ||
      Math.abs(restored.heights[0] - restored.heights[1]) > 0.01) {
    throw new Error('The recovered tiles did not provide a continuous ground surface.');
  }

  await page.getByRole('button', { name: '重置' }).click();
  const start = await waitStable();
  await page.getByRole('button', { name: '沿江观察' }).click();
  await page.waitForFunction(() => window.flyhoodMeasure()?.run?.route === 'river', null, { timeout: 60000 });
  const far = await waitStable();
  await page.getByRole('button', { name: '重置' }).click();
  const back = await waitStable();
  if (far.map.releases <= start.map.releases || far.map.peakPending > 2 ||
      JSON.stringify(start.map.tiles) !== JSON.stringify(back.map.tiles) ||
      start.geometries !== back.geometries || start.textures !== back.textures) {
    throw new Error(JSON.stringify({ start, far, back }));
  }
  const outside = await page.evaluate(() => window.flyhoodTerrain({ x: 2000, z: 0 }));
  const thirdParty = [...requests].filter(request => !request.startsWith(origin + '/'));
  if (outside.covered || outside.heights.some(height => height !== undefined) || warnings.length || thirdParty.length) {
    throw new Error(JSON.stringify({ outside, warnings, thirdParty }));
  }
  await page.screenshot({ path: 'output/playwright/flyhood-04-bund.jpg', type: 'jpeg', quality: 88 });
  await page.getByRole('button', { name: '视角二' }).click();
  await waitStable();
  await page.screenshot({ path: 'output/playwright/flyhood-04-river.jpg', type: 'jpeg', quality: 88 });
  return { failure, unavailable, restored, start, far, back, outside, warnings, thirdParty };
}
