async page => {
  const origin = page.url().split('/').slice(0, 3).join('/');
  const city = '/maps/shanghai-city-v2/';
  const manifestUrl = origin + city + 'download.json';
  const context = await page.context().browser().newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 });
  const home = await context.newPage();
  const errors = [];
  context.on('weberror', event => errors.push(event.error().message));
  const assert = (condition, message) => { if (!condition) throw new Error(message); };
  const status = pattern => home.waitForFunction(text => document.querySelector('#home-map-status')?.textContent.includes(text), pattern);
  const button = name => home.getByRole('button', { name, exact: true });
  const manage = async () => {
    if (!await home.locator('.home-map').evaluate(details => details.open)) {
      await home.locator('.home-map summary').click();
    }
  };
  const activeVersion = () => home.evaluate(async city => {
    const response = await caches.match(city + '.download-active');
    return response && (await response.json()).version;
  }, city);

  let checkpoint = 'interrupted download';
  try {
    await home.goto(origin + '/');
    const manifest = await (await context.request.get(manifestUrl)).json();
    let attempts = 0;
    const attempted = [];
    await home.route('**/maps/shanghai-city-v2/*?map=*', route => {
      attempted.push(route.request().url());
      return ++attempts === 41 ? route.abort('internetdisconnected') : route.continue();
    });
    await manage();
    await button('下载上海地图').click();
    await status('下载未完成');
    const savedBefore = await home.evaluate(async () => {
      const [name] = await caches.keys();
      return (await (await caches.open(name)).keys()).map(key => key.url).filter(url => url.includes('?map='));
    });
    assert(savedBefore.length > 0 && !await activeVersion(), 'a partial map disappeared or was promoted');
    await home.reload();
    await status('已准备');
    await manage();
    attempted.length = 0;
    const resumeStart = Date.now();
    await button('继续下载地图').click();
    await status('本机地图可用');
    const resumeMs = Date.now() - resumeStart;
    assert(await activeVersion() === manifest.version, 'complete map did not become active');
    assert(attempted.length + savedBefore.length === manifest.files.length, 'resume downloaded the wrong number of files');
    assert(savedBefore.every(url => !attempted.includes(url)), 'resume re-downloaded an existing file');
    await home.unrouteAll();

    checkpoint = 'saved map bypasses the probe wait';
    await home.route('**/-2_0.tile?probe=1', async route => {
      await home.waitForTimeout(2400);
      await route.continue().catch(() => {});
    });
    await home.reload();
    await home.waitForFunction(() => !document.querySelector('#home-start')?.disabled &&
      document.querySelector('.home-connection')?.getAttribute('data-quality') === 'checking');
    await home.goto('about:blank');
    await home.unrouteAll({ behavior: 'ignoreErrors' });

    checkpoint = 'offline 10x flight';
    const flight = await context.newPage();
    let mapRequests = 0;
    flight.on('request', request => { if (request.url().includes(city)) mapRequests++; });
    await flight.bringToFront();
    await flight.goto(origin + '/?mode=play&measure=1');
    await flight.waitForFunction(() => window.flyhoodFlight?.().map?.tiles.length >= 18);
    await context.setOffline(true);
    await flight.locator('#flight-map-open').click();
    await flight.waitForFunction(() => document.querySelector('#flight-map-water').textContent === '');
    await flight.locator('#flight-map-close').click();
    await flight.locator('#flight-rate').click({ clickCount: 2 });
    const before = await flight.evaluate(() => window.flyhoodFlight());
    await flight.locator('#flight-start').click();
    await flight.waitForFunction(() => window.flyhoodFlight().seconds >= 55 || window.flyhoodFlight().paused,
      undefined, { timeout: 30_000 });
    const after = await flight.evaluate(() => window.flyhoodFlight());
    const distance = Math.hypot(after.state.position[0] - before.state.position[0], after.state.position[2] - before.state.position[2]);
    assert(after.rate === 10 && !after.paused && distance > 1950 && after.map.loads > before.map.loads && mapRequests === 0,
      `offline flight stopped or fetched map data: ${JSON.stringify({ distance, mapRequests, after })}`);
    await context.setOffline(false);

    checkpoint = 'automatic update and integrity check';
    await home.bringToFront();
    const overview = manifest.files.find(([name]) => name === 'overview.json');
    const changedBody = await (await context.request.get(origin + city + 'overview.json')).text() + '\n';
    const digest = await flight.evaluate(async body => {
      const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(body));
      return btoa(String.fromCharCode(...new Uint8Array(digest)));
    }, changedBody);
    const fixture = {
      ...manifest,
      version: 'a'.repeat(64),
      files: manifest.files.map(file => file === overview ? [file[0], file[1] + 1, digest] : file),
    };
    await home.route(manifestUrl, route => route.fulfill({ json: fixture }));
    let correct = false;
    const changedRequests = [];
    await home.route('**/maps/shanghai-city-v2/*?map=*', route => {
      changedRequests.push(route.request().url());
      return route.fulfill({ contentType: 'application/json', body: correct ? changedBody : '{}' });
    });
    await home.goto(origin + '/');
    await status('下载未完成');
    assert(changedRequests.length === 1, 'the invalid update did not request the changed resource');
    assert(await activeVersion() === manifest.version, 'an invalid update replaced the usable map');
    correct = true;
    const updatedResource = home.waitForResponse(response => response.url().includes('/overview.json?map=') && response.ok());
    await home.reload();
    await updatedResource;
    await home.waitForFunction(() => document.querySelector('.home-map-progress').hidden &&
      document.querySelector('#home-map-status').textContent === '✓ 本机地图可用');
    assert(await activeVersion() === fixture.version, 'the valid update did not become active');
    assert(changedRequests.length === 2 && changedRequests.every(url => url.includes('/overview.json?map=')),
      `automatic update transferred unexpected resources: ${JSON.stringify(changedRequests.slice(0, 10))}`);
    const oldOverview = origin + city + overview[0] + '?map=' + encodeURIComponent(overview[2]);
    assert(await home.evaluate(async url => !!await caches.match(url), oldOverview), 'update removed data used by a flight tab');

    checkpoint = 'delete and direct flight';
    const settings = JSON.stringify({ settings: { muted: true }, scores: { 'ZSSS:takeoff': 88 } });
    await home.evaluate(value => localStorage.setItem('flyhood.game.v1', value), settings);
    await manage();
    await button('删除本地地图').click();
    await status('地图正被其他标签页使用');
    await flight.close();
    await button('删除本地地图').click();
    await status('已删除本地地图');
    assert(!await activeVersion(), 'delete did not remove the active map');
    assert(await home.evaluate(() => localStorage.getItem('flyhood.game.v1')) === settings, 'delete reset scores or settings');
    await home.unrouteAll();

    checkpoint = 'download after deleting';
    await button('下载上海地图').click();
    await home.locator('.home-map-progress').waitFor();
    await button('暂停下载').click();
    await status('下载已暂停');
    assert(!await activeVersion(), 'canceling did not leave an incomplete download');
    await button('删除本地地图').click();
    await status('已删除本地地图');
    await home.getByRole('button', { name: '开始飞行' }).click();
    await home.locator('#flight-start').click();
    assert(errors.length === 0, `page errors: ${errors.join(', ')}`);
    return { files: manifest.files.length, resumedFrom: savedBefore.length, resumeMs, cachedLaunchDuringProbe: true,
      offline: { seconds: after.seconds, distance, newTiles: after.map.loads - before.map.loads, mapRequests },
      updateRequests: changedRequests.length, removed: true, directFlight: true };
  } catch (error) {
    throw new Error(`${checkpoint}: ${error.message}`);
  } finally {
    await context.close();
  }
}
