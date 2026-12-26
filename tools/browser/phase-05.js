async page => {
  const origin = page.url().split('/').slice(0, 3).join('/');
  await page.setViewportSize({ width: 1920, height: 1080 });
  const firstUse = async sample => {
    await sample.waitForFunction(() => Number.isFinite(window.flyhoodMeasure?.().usableFrameMs));
    return sample.evaluate(() => {
      const { usableFrameMs } = window.flyhoodMeasure();
      return performance.getEntriesByType('navigation').concat(performance.getEntriesByType('resource'))
        .filter(entry => entry.responseEnd <= usableFrameMs)
        .reduce((sum, entry) => sum + entry.transferSize, 0);
    });
  };
  const settled = async (sample = page) => {
    await sample.waitForFunction(() => {
      const state = window.flyhoodMeasure?.();
      return state?.ready && state.missing === 0 && state.map.pending === 0;
    });
    return sample.evaluate(() => window.flyhoodMeasure());
  };
  const capture = name => page.screenshot({
    path: `output/playwright/flyhood-05-${name}.jpg`, type: 'jpeg', quality: 88,
  });
  const errors = [];
  const watchNetwork = sample => {
    const requests = new Set();
    sample.on('request', request => requests.add(request.url()));
    sample.on('response', response => {
      if (!response.ok() && response.status() !== 304) errors.push(`${response.status()} ${response.url()}`);
    });
    sample.on('pageerror', error => errors.push(error.message));
    return requests;
  };
  const fixedRequests = watchNetwork(page);

  const url = `${origin}/?map=city&measure=1`;
  await page.goto(url);
  const initialBytes = await firstUse(page);
  const initial = await settled();
  await capture('city-centre');
  for (const [button, name, tile] of [
    ['虹桥机场', 'hongqiao', '-17_4'], ['浦东机场', 'pudong', '30_11'], ['吴淞口', 'estuary', '2_-17'],
  ]) {
    await page.getByRole('button', { name: button, exact: true }).click();
    await page.waitForFunction(tile => window.flyhoodMeasure()?.map.tiles.includes(tile), tile);
    await settled();
    await capture(name);
  }

  const runs = [];
  for (const route of ['river', 'hongqiao', 'pudong']) {
    const context = await page.context().browser().newContext({
      viewport: { width: 1920, height: 1080 }, deviceScaleFactor: 1,
    });
    try {
      const sample = await context.newPage();
      const requests = watchNetwork(sample);
      await sample.bringToFront();
      await sample.goto(`${url}&route=${route}`);
      const firstUseBytes = await firstUse(sample);
      await sample.waitForFunction(route => window.flyhoodMeasure()?.run?.route === route, route, { timeout: 180000 });
      const { run, map, geometries } = await settled(sample);
      const measured = await sample.evaluate(() => {
        const gl = document.querySelector('canvas').getContext('webgl2');
        const debug = gl.getExtension('WEBGL_debug_renderer_info');
        return {
          gpu: debug ? gl.getParameter(debug.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER),
          visible: document.visibilityState === 'visible',
          totalTransferBytes: performance.getEntriesByType('navigation').concat(performance.getEntriesByType('resource'))
            .reduce((sum, entry) => sum + entry.transferSize, 0),
        };
      });
      const external = [...requests].filter(request => !request.startsWith(`${origin}/`));
      if (!measured.visible || run.uncoveredFrames || map.failed.length || map.peakPending > 2 ||
          map.releases === 0 || external.length) {
        throw new Error(JSON.stringify({ route, run, map, measured, external }));
      }
      runs.push({ ...run, firstUseBytes, ...measured, mapLoads: map.loads, mapReleases: map.releases,
        residentTiles: map.tiles.length, geometries });
    } finally {
      await context.close();
    }
  }

  await page.bringToFront();
  await page.getByRole('button', { name: '重置', exact: true }).click();
  await page.waitForFunction(() => window.flyhoodMeasure()?.map.tiles.includes('-2_0'));
  const restored = await settled();
  if ([...fixedRequests].some(request => !request.startsWith(`${origin}/`)) ||
      JSON.stringify(initial.map.tiles) !== JSON.stringify(restored.map.tiles) ||
      initial.geometries !== restored.geometries || initial.textures !== restored.textures || errors.length) {
    throw new Error(JSON.stringify({ initial, restored, errors }));
  }
  return { canvas: restored.canvas, initialBytes, runs, initialTiles: initial.map.tiles.length,
    initialGeometries: initial.geometries, restoredTiles: restored.map.tiles.length,
    restoredGeometries: restored.geometries, restoredTextures: restored.textures, errors,
    userAgent: await page.evaluate(() => navigator.userAgent) };
}
