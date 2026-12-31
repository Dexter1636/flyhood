async page => {
  const origin = await page.evaluate(() => location.origin);
  const context = await page.context().browser().newContext({ viewport: { width: 1440, height: 900 } });
  const sample = await context.newPage();
  const errors = [], external = new Set();
  sample.on('pageerror', error => errors.push(error.message));
  sample.on('request', request => {
    if (!request.url().startsWith(origin + '/')) external.add(request.url());
  });
  const assert = (condition, reason) => { if (!condition) throw new Error(reason); };
  const read = () => sample.evaluate(() => window.flyhoodFlight());
  const wait = (predicate, arg) => sample.waitForFunction(predicate, arg, { timeout: 30_000 });
  const nanpuAngle = Math.atan2(34.36, -15.13);
  const along = speed => [Math.sin(nanpuAngle) * speed, 0, -Math.cos(nanpuAngle) * speed];
  const cases = [
    { name: '南浦大桥侧撞', position: [55, 48.5, 3220], heading: 0, velocity: [0, 0, -45], cause: 'bridge',
      window: [3180, 3183], fast: true },
    { name: '南浦大桥桥下净空', position: [55, 31, 3220], heading: 0, velocity: [0, 0, -45], clearZ: 3130 },
    { name: '南浦大桥重着陆', position: [-72, 54, 3114], heading: nanpuAngle, velocity: [along(30)[0], -12, along(30)[2]],
      cause: 'hard-landing' },
    { name: '虹桥西侧高架桥墩', position: [-16950, 12, 4500.1], heading: Math.PI / 2,
      velocity: [38, 0, 0], cause: 'bridge', tile: '-17_4', pierWindow: [-16933, -16929] },
    { name: '南浦大桥接地滑跑再起飞', position: [-126.2, 51.70, 3087.6], heading: nanpuAngle, velocity: [along(24)[0], -1.6, along(24)[2]],
      land: true },
  ];

  let scene;
  await sample.route(/\/src\/flight\/scenarios\.ts(?:\?|$)/, async route => {
    const response = await route.fetch();
    const source = await response.text();
    const launch = {
      position: scene.position, heading: scene.heading, velocity: scene.velocity,
      throttle: scene.land ? 0 : 0.64, power: scene.land ? 0 : 0.64,
    };
    const updated = source.replace(/riverSpawn(?::\s*FlightState)?\s*=\s*\{[^}]+\}/,
      `riverSpawn = { ...spawns.cruise, ...${JSON.stringify(launch)} }`);
    assert(updated !== source, '测试起点注入失败');
    await route.fulfill({ response, body: updated });
  });

  const results = [];
  try {
    await sample.bringToFront();
    for (scene of cases) {
      await sample.goto(origin + '/?mode=play&measure=1');
      await wait(tiles => {
        const flight = window.flyhoodFlight?.();
        return flight?.terrainReady && tiles.every(tile => flight.map.tiles.includes(tile));
      }, scene.tile ? [scene.tile] : ['-1_3', '0_3']);
      const birth = await read();
      assert(birth.state.position.every((value, i) => value === scene.position[i]) &&
        birth.state.velocity.every((value, i) => value === scene.velocity[i]), '出生点错误');
      if (scene.fast) for (let i = 0; i < 2; i++) await sample.locator('#flight-rate').click();
      await sample.locator('#flight-start').click();
      if (scene.cause) {
        const dialog = sample.locator('.flight-result[open]');
        await dialog.waitFor({ timeout: 30_000 });
        const hit = await read();
        assert(hit.state.impactCause === scene.cause && hit.state.phase === 'impact' && hit.paused, '事故类型错误');
        assert(hit.state.power === 0 && hit.readings.airspeed === 0, '撞击后飞机未停机');
        if (scene.window) assert(hit.state.position[2] > scene.window[0] && hit.state.position[2] < scene.window[1],
          '接触位置与桥面不符');
        if (scene.pierWindow) assert(hit.state.position[0] > scene.pierWindow[0] && hit.state.position[0] < scene.pierWindow[1],
          '接触位置与桥墩不符');
        const title = await dialog.locator('h2').textContent();
        assert(title === (scene.cause === 'bridge' ? '撞击桥梁' : '重着陆'), '事故提示错误');
        await dialog.locator('#result-retry').click();
        await wait(() => window.flyhoodFlight().steps === 0 && !document.querySelector('.flight-result[open]'));
        results.push({ name: scene.name, title, rate: hit.rate, position: hit.state.position });
        continue;
      }
      if (scene.clearZ) {
        await wait(z => window.flyhoodFlight().state.position[2] < z, scene.clearZ);
        const clear = await read();
        assert(clear.state.phase === 'airborne' && !clear.paused, '桥下净空误撞');
        results.push({ name: scene.name, position: clear.state.position });
        continue;
      }
      await wait(() => window.flyhoodFlight().state.onRoadDeck);
      const landing = await read();
      assert(landing.state.phase === 'ground' && landing.readings.height < 0.01, '未接地在桥面标高');
      await sample.locator('canvas').first().click({ position: { x: 20, y: 20 } });
      await sample.keyboard.down('Space');
      await sample.locator('#flight-rate').click();
      await wait(() => window.flyhoodFlight().readings.airspeed < 0.01);
      await sample.keyboard.up('Space');
      const stopped = await read();
      assert(stopped.state.onRoadDeck && stopped.state.phase === 'ground' && !stopped.paused, '未在桥面停稳');
      await sample.locator('#flight-rate').click();
      await sample.locator('#flight-rate').click();
      await sample.keyboard.down('KeyR');
      await wait(() => window.flyhoodFlight().readings.airspeed >= 25);
      await sample.keyboard.down('KeyS');
      await wait(() => window.flyhoodFlight().state.phase !== 'ground');
      const lift = await read();
      assert(lift.state.phase === 'airborne' && !lift.state.onRoadDeck && !lift.paused, '飞机未通过正常抬轮离地');
      await sample.keyboard.up('KeyS');
      await sample.keyboard.up('KeyR');
      await wait(() => {
        const flight = window.flyhoodFlight();
        return flight.state.phase === 'impact' || (flight.state.velocity[1] > 0.1 && flight.readings.height > 2);
      });
      const climb = await read();
      assert(climb.state.phase === 'airborne' && !climb.paused, '离地后未能爬升');

      results.push({ name: scene.name, touchdown: landing.state.position, stopped: stopped.state.position,
        liftoff: lift.state.position, climb: climb.state.position, verticalSpeed: climb.state.velocity[1] });
    }
    assert(!errors.length && !external.size, JSON.stringify({ errors, external: [...external] }));
    return { browser: await sample.evaluate(() => navigator.userAgent), cases: results, errors, external: [...external] };
  } catch (error) {
    throw new Error(`${scene?.name} ${error.message} ${JSON.stringify((await read().catch(() => null))?.state)}`);
  } finally {
    await context.close();
  }
}
