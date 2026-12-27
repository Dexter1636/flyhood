async page => {
  const origin = page.url().split('/').slice(0, 3).join('/');
  const warnings = [];
  const requests = new Set();
  const responses = [];
  const stable = async () => {
    await page.waitForFunction(() => {
      const state = window.flyhoodMeasure?.();
      return state?.ready && state.missing === 0 && state.map.pending === 0 &&
        state.map.failed.length === 0 && state.geometries > 1;
    });
    return page.evaluate(() => window.flyhoodMeasure());
  };

  await page.setViewportSize({ width: 1920, height: 1080 });
  page.on('request', request => requests.add(request.url()));
  page.on('response', response => responses.push({ url: response.url(), status: response.status() }));
  page.on('pageerror', error => warnings.push(error.message));
  page.on('console', message => {
    if (['warning', 'error'].includes(message.type())) warnings.push(message.text());
  });

  const failedTile = '**/maps/shanghai-sample/-2_0.tile';
  await page.route(failedTile, route => route.fulfill({ status: 404, body: 'Not Found' }), { times: 1 });
  await page.goto(`${origin}/?map=sample&measure=1`);
  await page.getByRole('button', { name: '重试' }).waitFor();
  const failure = await page.evaluate(() => window.flyhoodMeasure());
  await page.getByRole('button', { name: '重试' }).click();
  await page.getByRole('button', { name: '重试' }).waitFor({ state: 'hidden' });
  const recovered = await stable();
  if (!failure.map.failed.includes('-2_0') || !recovered.map.tiles.includes('-2_0')) {
    throw new Error('The failed tile did not recover.');
  }

  // Reset after recovery to establish the same starting camera and retention set.
  await page.getByRole('button', { name: '重置' }).click();
  const start = await stable();
  function sameResources(a, b) {
    return JSON.stringify(a.map.tiles) === JSON.stringify(b.map.tiles)
      && a.geometries === b.geometries && a.textures === b.textures;
  }

  const passes = [];
  for (let i = 0; i < 2; i++) {
    await page.getByRole('button', { name: '沿江观察' }).click();
    await page.waitForFunction(() => window.flyhoodMeasure()?.run?.route === 'river', null, { timeout: 60000 });
    const far = await stable();
    await page.getByRole('button', { name: '视角一' }).click();
    await stable();
    await page.getByRole('button', { name: '重置' }).click();
    const back = await stable();
    if (far.map.releases <= (passes.at(-1)?.back ?? start).map.releases || !sameResources(start, back)) {
      throw new Error(JSON.stringify({ start, far, back }));
    }
    passes.push({ far, back });
  }

  await page.setViewportSize({ width: 1440, height: 900 });
  await page.screenshot({ path: 'output/playwright/flyhood-01b-view-1.jpg', type: 'jpeg', quality: 88 });
  await page.getByRole('button', { name: '重置' }).click();
  await page.getByRole('button', { name: '视角二' }).click();
  const viewTwo = await stable();
  for (const state of [start, viewTwo]) {
    if (!['-1_-1', '0_-1', '0_0'].every(id => state.map.tiles.includes(id))) {
      throw new Error('A fixed view is missing tiles that own landmark buildings.');
    }
  }
  await page.screenshot({ path: 'output/playwright/flyhood-01b-view-2.jpg', type: 'jpeg', quality: 88 });

  const missingStatus = await page.evaluate(async () => (await fetch('/maps/shanghai-sample/not-a-tile.tile')).status);
  const thirdParty = [...requests].filter(url => !url.startsWith(origin + '/'));
  if (missingStatus !== 404 || thirdParty.length) throw new Error(JSON.stringify({ missingStatus, thirdParty }));
  return {
    failure, recovered, start, passes, viewTwo, missingStatus, thirdParty, warnings,
    failedResponses: responses.filter(response => response.status >= 400),
  };
}
