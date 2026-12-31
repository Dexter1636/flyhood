async page => {
  const origin = page.url().split('/').slice(0, 3).join('/');
  const context = await page.context().browser().newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 });
  const sample = await context.newPage();
  const errors = [];
  const external = new Set();
  sample.on('pageerror', error => errors.push(error.message));
  sample.on('request', request => {
    if (!request.url().startsWith(origin + '/')) external.add(request.url());
  });
  const assert = (condition, reason) => { if (!condition) throw new Error(reason); };
  const read = () => sample.evaluate(() => window.flyhoodFlight());
  const wait = (predicate, arg) => sample.waitForFunction(predicate, arg, { timeout: 25_000 });
  const cases = [
    { name: '普通高楼', position: [438, 185, -32], tile: '0_-1', cause: 'obstacle', title: '撞击建筑', window: [480, 510] },
    { name: '上海中心', position: [-25, 345, 51], tile: '0_0', cause: 'obstacle', title: '撞击建筑',
      window: [74, 120], fast: true },
    { name: '浦东美术馆临江立面', position: [-915, 19, -481], tile: '-1_-1', cause: 'obstacle', title: '撞击建筑',
      window: [-805, -797] },
    { name: '安全飞越', position: [-25, 660, 51], tile: '0_0', fast: true },
    { name: '虹桥塔台', position: [-15192, 39, 4143.5], tile: '-16_4', cause: 'obstacle', title: '撞击建筑',
      window: [-15171, -15161] },
    { name: '黄浦江触水', position: [465, 7, 1725], sink: -12, cause: 'water', title: '飞机触水' },
    { name: '虹桥跑道重着陆', landing: true, cause: 'hard-landing', title: '重着陆' },
  ];
  let scene;
  await sample.route(/\/src\/flight\/scenarios\.ts(?:\?|$)/, async route => {
    const response = await route.fetch();
    const source = await response.text();
    const updated = scene.landing
      ? source.replace(/0,\s*-2\.1,\s*-34/, '0, -12, -34').replace('approach: 34', 'approach: 3')
        .replace('?? 0) - 370', '?? 0) + 80')
      : source.replace(/position:\s*\[\s*465,\s*345,\s*1725\s*\]/, `position: [${scene.position.join(', ')}]`)
        .replace('const riverHeading = radians(324)', 'const riverHeading = radians(90)')
        .replace(/45 \* Math\.sin\(riverHeading\),\s*0,/, `45 * Math.sin(riverHeading), ${scene.sink ?? 0},`);
    assert(updated !== source, '测试起点注入失败');
    await route.fulfill({ response, body: updated });
  });

  const evidence = [];
  try {
    await sample.bringToFront();
    for (scene of cases) {
      await sample.goto(`${origin}/?mode=play&measure=1${scene.landing ? '&activity=landing&airport=ZSSS' : ''}`);
      await wait(tile => {
        const flight = window.flyhoodFlight?.();
        return flight?.terrainReady && (!tile || flight.map.tiles.includes(tile));
      }, scene.tile);
      const birth = await read();
      if (scene.position) assert(birth.state.position.every((value, index) => value === scene.position[index]), '出生点错误');
      if (scene.landing || scene.sink) assert(birth.state.velocity[1] === (scene.sink ?? -12), '事故测试下降率错误');
      if (scene.fast) {
        await sample.locator('#flight-rate').click();
        await sample.locator('#flight-rate').click();
      }
      await sample.locator('#flight-start').click();
      if (!scene.cause) {
        await wait(() => window.flyhoodFlight().state.position[0] > 195);
        const clear = await read();
        assert(clear.state.phase === 'airborne' && !clear.paused, '飞机在楼顶上方被误判撞击');
        evidence.push({ scene: scene.name, phase: clear.state.phase, position: clear.state.position, rate: clear.rate });
        continue;
      }
      const dialog = sample.locator('.flight-result[open]');
      await dialog.waitFor({ timeout: 25_000 });
      const hit = await read();
      assert(hit.paused && hit.state.phase === 'impact' && hit.state.impactCause === scene.cause, '撞击原因错误');
      assert(hit.state.power === 0 && hit.readings.airspeed === 0, '撞击后飞机未停机');
      assert(await dialog.locator('h2').textContent() === scene.title, '结果提示错误');
      assert(!await dialog.locator('#result-free').isVisible(), '事故后显示了继续飞行入口');
      if (scene.window) assert(hit.state.position[0] > scene.window[0] && hit.state.position[0] < scene.window[1],
        `撞击位置偏离预期 ${hit.state.position}`);
      if (scene.landing) assert(hit.challenge?.title === scene.title && !('score' in hit.challenge), '事故被记录为成绩');
      await sample.keyboard.press('Escape');
      assert(await dialog.isVisible() && (await read()).steps === hit.steps, '事故可通过 Escape 恢复飞行');
      if (scene.fast) await sample.screenshot({ path: 'output/playwright/building-impact.jpg', type: 'jpeg', quality: 86 });
      await dialog.locator('#result-retry').click();
      await wait(() => window.flyhoodFlight().steps === 0 && !document.querySelector('.flight-result[open]'));
      const retry = await read();
      assert(retry.paused && retry.state.phase === 'airborne' && retry.state.impactCause === undefined,
        '重新开始后仍保留事故状态');
      evidence.push({ scene: scene.name, rate: hit.rate, cause: hit.state.impactCause, position: hit.state.position,
        pausedAtStep: hit.steps, retry: retry.state.phase });
    }
    assert(!errors.length && !external.size, JSON.stringify({ errors, external: [...external] }));
    return { cases: evidence, errors, external: [...external] };
  } catch (error) {
    throw new Error(`${scene?.name} ${error.message} ${JSON.stringify((await read().catch(() => null))?.state)}`);
  } finally {
    await context.close();
  }
}
