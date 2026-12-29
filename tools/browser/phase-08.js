async page => {
  const url = await page.evaluate(() => ({
    protocol: location.protocol,
    origin: location.origin,
    offlineReplay: new URLSearchParams(location.search).has('offline-replay'),
  }));
  const standalone = url.protocol === 'file:';
  const entry = standalone ? page.url().split('?')[0] : `${url.origin}/`;
  const home = `${entry}?measure=1`;
  const offline = standalone || url.offlineReplay;
  const isLocal = request => standalone
    ? request.split('?')[0] === entry || /^(data|blob):/.test(request)
    : request.startsWith(entry);
  const context = await page.context().browser().newContext({
    viewport: { width: 1920, height: 1080 }, deviceScaleFactor: 1, offline: standalone,
  });
  if (offline && !standalone) await context.route('**/*', route => isLocal(route.request().url())
    ? route.continue() : route.abort('internetdisconnected'));
  const sample = await context.newPage();
  const problems = [];
  const external = new Set();
  const mapManagement = [];
  const assert = (condition, reason) => { if (!condition) throw new Error(reason); };
  const wait = (predicate, arg) => sample.waitForFunction(predicate, arg, { timeout: 55_000 });
  const read = () => sample.evaluate(() => window.flyhoodFlight());
  const start = () => sample.locator('#flight-start').click();
  const menu = () => sample.locator('#flight-menu-toggle').click();
  const screenshot = name => sample.screenshot({ path: `output/playwright/phase-08-${offline ? 'offline-' : ''}${name}.jpg`, type: 'jpeg', quality: 86 });
  const transferred = () => sample.evaluate(() => performance.getEntriesByType('navigation')
    .concat(performance.getEntriesByType('resource')).reduce((sum, entry) => sum + entry.transferSize, 0));
  let checkpoint = 'home';
  sample.on('request', request => {
    if (!isLocal(request.url())) external.add(request.url());
    if (request.url().includes('/maps/shanghai-city-v2/') && /download\.json|[?&](probe|map)=/.test(request.url())) {
      mapManagement.push(request.url());
    }
  });
  sample.on('pageerror', error => problems.push(error.message));
  sample.on('console', message => { if (message.type() === 'error') problems.push(message.text()); });

  async function launch() {
    await sample.getByRole('button', { name: '开始飞行' }).click();
    await sample.locator('#flight-start').waitFor();
    await wait(() => !document.querySelector('#flight-start').disabled);
    assert((await read()).steps === 0, 'simulation advanced before start');
  }

  async function openMode(mode, airport, spawn) {
    await sample.goto(home);
    await sample.locator(`input[name="activity"][value="${mode}"]`).check();
    if (airport) await sample.locator('#home-airport').selectOption(airport);
    if (spawn) await sample.locator('#home-spawn').selectOption(spawn);
    await launch();
  }

  async function frames(count) {
    return sample.evaluate(async count => {
      const times = [];
      let previous = await new Promise(requestAnimationFrame);
      let maxDrawCalls = 0, maxTriangles = 0, missing = 0;
      for (let index = 0; index < count; index++) {
        const now = await new Promise(requestAnimationFrame);
        const data = window.flyhoodFlight();
        times.push(now - previous);
        previous = now;
        maxDrawCalls = Math.max(maxDrawCalls, data.render.drawCalls);
        maxTriangles = Math.max(maxTriangles, data.render.triangles);
        if (!data.terrainReady) missing++;
      }
      times.sort((a, b) => a - b);
      return { frames: count, p50Ms: times[Math.ceil(count * 0.5) - 1], p95Ms: times[Math.ceil(count * 0.95) - 1],
        maxMs: times.at(-1), over50Ms: times.filter(interval => interval > 50).length,
        maxDrawCalls, maxTriangles, missing };
    }, count);
  }

  try {
    await sample.bringToFront();
    await sample.goto(home);
    await sample.locator('.home-start').waitFor();
    assert(await sample.locator('input[value="free"]').isChecked(), 'default must be free flight');
    assert(await sample.locator('#home-airport').inputValue() === '', 'default must be the river');
    if (offline) {
      const status = await sample.locator('.home-offline-status').textContent();
      assert(status?.includes('地图已就绪'), 'offline map status missing');
      assert(await sample.locator('#home-start').isEnabled() && !await sample.locator('.home-map').count(),
        'offline package should allow immediate takeoff without download controls');
    }
    await screenshot('home');
    const homeBytes = await transferred();

    checkpoint = 'river view, flight and navigation';
    await launch();
    const riverBytes = await transferred();
    const environment = await sample.evaluate(() => {
      const gl = document.querySelector('#viewport canvas').getContext('webgl2');
      const gpu = gl.getExtension('WEBGL_debug_renderer_info');
      return { userAgent: navigator.userAgent, gpu: gl.getParameter(gpu ? gpu.UNMASKED_RENDERER_WEBGL : gl.RENDERER),
        viewport: [innerWidth, innerHeight], dpr: devicePixelRatio };
    });
    const birth = await read();
    assert(birth.state.phase === 'airborne' && birth.readings.height > 300, 'city must start airborne');
    const previousDestination = await sample.locator('#flight-runway-distance').textContent();
    await sample.locator('#flight-destination').selectOption({ label: '上海迪士尼' });
    await wait(previous => {
      const value = document.querySelector('#flight-runway-distance').value;
      return value.includes('km') && value !== previous;
    }, previousDestination);
    const selectedDestination = await sample.locator('#flight-runway-distance').textContent();
    await sample.locator('#flight-destination').selectOption({ label: '陆家嘴' });
    await start();
    const cityFrames = await frames(180);
    await screenshot('river-chase');
    await sample.keyboard.press('v');
    assert((await read()).view === 'cockpit', 'cockpit toggle failed');
    await screenshot('river-cockpit');
    await sample.locator('#flight-rate').click();
    await wait(() => window.flyhoodFlight().rate === 5 && window.flyhoodFlight().state.position[0] < 0);
    await sample.keyboard.press('Escape');
    const pausedSteps = (await read()).steps;
    const stopped = await frames(30);
    assert((await read()).steps === pausedSteps && !stopped.missing, 'simulation steps advanced during pause');

    let offlineFlight;
    if (offline) {
      checkpoint = 'offline full map and 10x cross-tile flight';
      await sample.locator('#flight-map-open').click();
      await wait(() => document.querySelector('#flight-map-water').textContent === '');
      await sample.locator('#flight-map-close').click();
      const before = await read();
      await sample.locator('#flight-rate').click();
      await sample.keyboard.press('Escape');
      await wait(seconds => window.flyhoodFlight().seconds >= seconds + 55, before.seconds);
      const after = await read();
      offlineFlight = { seconds: after.seconds - before.seconds,
        distance: Math.hypot(after.state.position[0] - before.state.position[0], after.state.position[2] - before.state.position[2]),
        newTiles: after.map.loads - before.map.loads };
      assert(after.rate === 10 && !after.paused && offlineFlight.distance > 1950 && offlineFlight.newTiles > 0,
        `offline flight failed: ${JSON.stringify(offlineFlight)}`);
    }

    checkpoint = 'free flight airport spawns and home';
    await menu();
    await sample.locator('#flight-home').click();
    await sample.locator('.home-start').waitFor();
    const airportSpawns = {};
    for (const airport of ['ZSSS', 'ZSPD']) {
      await openMode('free', airport, 'apron');
      const state = await read();
      assert(state.airport.paved && !state.airport.onRunway && state.view === 'cockpit', 'airport apron or saved camera failed');
      airportSpawns[airport] = state.state.position;
      await menu();
      await sample.locator('#flight-home').click();
    }

    const results = [];
    for (const airport of ['ZSSS', 'ZSPD']) {
      for (const mode of ['takeoff', 'landing']) {
        checkpoint = `${airport} ${mode}`;
        await openMode(mode, airport);
        const initial = await read();
        const runway = initial.airport.runway.runway.refs[initial.airport.runway.end];
        assert(initial.mode === mode, 'selected challenge did not start');
        if (airport === 'ZSSS' && mode === 'takeoff') {
          await menu();
          await sample.locator('#flight-home').click();
          await sample.getByRole('heading', { name: '放弃本次挑战？' }).waitFor();
          await sample.getByRole('button', { name: '留在挑战' }).click();
          assert((await read()).steps === 0, 'canceling exit changed flight state');
          await menu();
          await sample.locator('.flight-menu details summary').click();
          await sample.locator('#flight-hints').uncheck();
          await sample.locator('#flight-sound').click();
          await sample.locator('#flight-continue').click();
          await sample.locator('#flight-guidance').waitFor({ state: 'hidden' });
        } else {
          assert(initial.audio.muted, 'sound setting missing after restart');
          await start();
        }
        const sampleFrames = await frames(120);
        if (mode === 'takeoff') {
          await sample.keyboard.down('r');
          await wait(() => window.flyhoodFlight().state.throttle === 1);
          await sample.keyboard.up('r');
          await wait(() => window.flyhoodFlight().readings?.airspeed >= 25);
          await sample.keyboard.down('s');
          await wait(() => window.flyhoodFlight().state.phase === 'airborne');
          await sample.keyboard.up('s');
        } else {
          await sample.keyboard.down('f');
          await wait(() => window.flyhoodFlight().state.throttle === 0);
          await sample.keyboard.up('f');
          if (airport === 'ZSPD') {
            await wait(() => window.flyhoodFlight().readings?.height < 5);
            await sample.keyboard.down('s');
            await wait(step => window.flyhoodFlight().steps >= step + 15, (await read()).steps);
            await sample.keyboard.up('s');
          }
          await wait(() => window.flyhoodFlight().state.phase === 'ground');
          await sample.keyboard.down('Space');
        }
        await sample.locator('.flight-result[open]').waitFor({ timeout: 55_000 });
        if (mode === 'landing') await sample.keyboard.up('Space');
        const finished = await read();
        assert(finished.paused && finished.challenge?.score >= 75, 'challenge did not finish with a valid result');
        assert(await sample.locator('.flight-result[data-result="success"]').isVisible(), 'success dialog missing');
        await screenshot(`${airport.toLowerCase()}-${runway.toLowerCase()}`);
        results.push({ airport, mode, runway, challenge: finished.challenge, simSeconds: finished.seconds, sampleFrames });
        if (mode === 'takeoff') {
          const position = finished.state.position;
          await sample.locator('#result-free').click();
          const continued = await read();
          assert(continued.mode === 'free' && !continued.paused
            && Math.hypot(...continued.state.position.map((value, index) => value - position[index])) < 10, 'continue free flight respawned');
        } else {
          await sample.locator('#result-retry').click();
          await wait(() => window.flyhoodFlight().steps === 0 && !document.querySelector('#flight-start').disabled);
        }
      }
    }
    checkpoint = 'reloaded home score';
    await sample.goto(`${home}&choose=landing&airport=ZSPD`);
    const best = await sample.locator('#home-runway').textContent();
    assert(/个人最佳/.test(best), 'personal best did not reload');

    checkpoint = 'runway excursion, failure and restart';
    await openMode('takeoff', 'ZSSS');
    await start();
    await sample.keyboard.down('r');
    await sample.keyboard.down('d');
    await sample.locator('.flight-result[data-result="failure"]').waitFor();
    await sample.keyboard.up('r');
    await sample.keyboard.up('d');
    assert(/偏出了/.test(await sample.locator('.flight-score-feedback').textContent()), 'failure reason missing');
    await sample.locator('#result-retry').click();
    await wait(() => window.flyhoodFlight().steps === 0 && !window.flyhoodFlight().challenge);

    checkpoint = 'legacy airport and flat test links';
    for (const airport of ['ZSSS', 'ZSPD', '']) {
      await sample.goto(`${entry}?mode=flight&measure=1${airport ? `&airport=${airport}` : ''}`);
      await wait(() => window.flyhoodFlight?.().terrainReady);
      const lab = await read();
      assert(lab.mode === 'lab' && lab.state.phase === 'ground' && (lab.airport?.onRunway ?? true), 'legacy spawn failed');
    }
    assert(!external.size && !problems.length, JSON.stringify({ external: [...external], problems }));

    if (!standalone) {
      checkpoint = 'blocked birth tile and resume';
      const fault = await context.newPage();
      try {
        let requests = 0;
        const [x, , z] = birth.state.position;
        await fault.route(`**/${Math.floor(x / 1000)}_${Math.floor(z / 1000)}.tile`, async route => {
          if (requests++ === 0) await route.fulfill({ status: 503, body: 'temporary test fault' });
          else await route.continue();
        });
        await fault.goto(`${entry}?mode=play&activity=free&measure=1`);
        await fault.locator('#flight-retry').waitFor();
        const waiting = await fault.evaluate(() => window.flyhoodFlight());
        assert(waiting.paused && waiting.steps === 0 && !waiting.terrainReady, 'birth fault advanced game');
        await fault.locator('#flight-retry').click();
        await fault.waitForFunction(() => !document.querySelector('#flight-start').disabled);
        await fault.locator('#flight-start').click();
        await fault.waitForFunction(() => window.flyhoodFlight().steps > 0);
      } finally {
        await fault.close();
      }
    }
    if (offline) {
      checkpoint = 'offline city observation and direct map reads';
      await sample.goto(`${entry}?map=city&measure=1`);
      await wait(() => window.flyhoodMeasure?.().ready);
      assert(!mapManagement.length && (await sample.evaluate(() => globalThis.caches?.keys() ?? [])).length === 0,
        `offline build used map download or cache management: ${JSON.stringify(mapManagement)}`);
      assert(!external.size && !problems.length, JSON.stringify({ external: [...external], problems }));
    }
    return { environment, homeBytes, riverBytes, cityFrames, selectedDestination, airportSpawns, results,
      personalBest: best, excursion: true, legacyLinks: true, reset: true, continued: true, retry: true,
      offlineFlight, external: [...external], errors: problems };
  } catch (error) {
    const state = await read().catch(() => null);
    throw new Error(`${checkpoint}: ${error.message}\n${JSON.stringify(state)}`);
  } finally {
    await context.close();
  }
}
