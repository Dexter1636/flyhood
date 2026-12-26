async page => {
  const origin = page.url().split('/').slice(0, 3).join('/');
  const errors = [];
  const external = [];
  page.on('pageerror', error => errors.push(error.message));
  page.on('console', message => { if (message.type() === 'error') errors.push(message.text()); });
  page.on('request', request => { if (!request.url().startsWith(`${origin}/`)) external.push(request.url()); });
  page.on('response', response => {
    if (!response.ok() && response.status() !== 304) errors.push(`${response.status()} ${response.url()}`);
  });
  await page.setViewportSize({ width: 1920, height: 1080 });
  await page.goto(`${origin}/?map=city&measure=1`);
  const settled = async tile => {
    await page.waitForFunction(id => {
      const state = window.flyhoodMeasure?.();
      return state?.ready && !state.missing && !state.map.pending &&
        !document.querySelector('#status').textContent && state.map.tiles.includes(id);
    }, tile);
    return page.evaluate(() => window.flyhoodMeasure());
  };
  const screenshot = name => page.screenshot({
    path: `output/playwright/flyhood-06-${name}.jpg`, type: 'jpeg', quality: 88,
  });
  const selector = page.getByRole('combobox', { name: '城市地标机位' });
  const groundProbes = {
    5: [
      { name: 'bund-customs', level: 5.4, points: [[-1383, -309], [-1394, -325], [-1373, -296]] },
      { name: 'bund-bank', level: 5.4, points: [[-1392, -237], [-1410, -269], [-1369, -209]] },
      { name: 'peace-hotel', level: 5.4, points: [[-1469, -586], [-1515, -607], [-1424, -575]] },
      { name: 'bund-bank-of-china', level: 5.4, points: [[-1385, -627], [-1395, -628]] },
      { name: 'bund-daily-news', level: 5.4, points: [[-1387, -480], [-1412, -473]] },
    ],
    6: [
      { name: 'china-art-museum', level: 4.4, points: [[-1034, 5476], [-1092, 5429], [-976, 5522]] },
      { name: 'expo-arena', level: 5.1, points: [[-1147, 4973], [-1204, 4970], [-1090, 4978]] },
    ],
    10: [
      { name: 'broadway-mansions', level: 5.4, points: [[-1369, -1148], [-1364, -1160], [-1391, -1167]] },
      { name: 'astor-house', level: 5.4, points: [[-1283, -1133], [-1295, -1142], [-1261, -1153]] },
      { name: 'general-post-office', level: 5.4, points: [[-1827, -1154], [-1840, -1173], [-1799, -1193]] },
    ],
    11: [
      { name: 'convention-centre', level: 5.2, points: [[-689, -590], [-696, -664], [-776, -566]] },
      { name: 'aurora-plaza', level: 5.2, points: [[-464, -67], [-449, -64], [-437, -52]] },
    ],
    13: [
      { name: 'peoples-heroes-monument', level: 5.4, points: [[-1229, -934], [-1241, -928], [-1219, -944]] },
      { name: 'bund-consulate', level: 5.4, points: [[-1463, -933], [-1487, -939]] },
      { name: 'chen-yi-statue', level: 5.4, points: [[-1329, -576]] },
    ],
    14: [
      { name: 'bund-asia', level: 5.4, points: [[-1243, 38], [-1262, 43]] },
      { name: 'bund-shanghai-club', level: 5.4, points: [[-1255, -1], [-1282, 6]] },
      { name: 'bund-signal-tower', level: 5.4, points: [[-1165, 77], [-1167, 82]] },
    ],
  };
  const initial = await settled('-2_0');
  await screenshot('city-centre');
  const views = [];
  const grounding = [];
  for (const [value, name, tile] of [
    ['5', 'bund', '-2_-1'], ['6', 'expo', '-2_5'], ['7', 'nanpu', '0_3'],
    ['8', 'yangpu', '3_-3'], ['9', 'interchange', '-4_1'],
    ['10', 'suzhou', '-2_-2'], ['11', 'lujiazui', '-1_-1'], ['12', 'viaduct', '-6_1'],
    ['13', 'bund-north', '-2_-1'], ['14', 'bund-south', '-2_0'], ['15', 'middle-ring', '-13_1'],
  ]) {
    await selector.selectOption(value);
    await page.evaluate(async () => {
      await new Promise(requestAnimationFrame);
      await new Promise(requestAnimationFrame);
    });
    const state = await settled(tile);
    await screenshot(name);
    views.push({ name, tile, residentTiles: state.map.tiles.length, geometries: state.geometries });
    if (groundProbes[value]) {
      const results = await page.evaluate(sites => sites.map(site => ({
        ...site, sampled: site.points.map(([x, z]) => window.flyhoodTerrain({ x, z }).heights[0]),
      })), groundProbes[value]);
      if (results.some(site => site.sampled.some(height => !Number.isFinite(height) || Math.abs(height - site.level) > 0.001))) {
        throw new Error(`Landmark surface mismatch: ${JSON.stringify(results)}`);
      }
      grounding.push(...results);
      await page.mouse.move(960, 540);
      await page.mouse.down();
      await page.mouse.move(960, 475, { steps: 8 });
      await page.mouse.up();
      await settled(tile);
      await screenshot(`${name}-ground`);
      if (name === 'bund') {
        await page.mouse.move(960, 405);
        await page.mouse.down();
        await page.mouse.move(960, 605, { steps: 10 });
        await page.mouse.up();
        await settled(tile);
        await screenshot('bund-plan');
      }
    }
  }
  const runs = [];
  for (const [route, tile] of [
    ['nanpu', '-1_3'], ['viaduct', '-4_1'], ['bund-waterfront', '-2_-2'], ['middle-ring', '-12_-1'],
  ]) {
    await selector.selectOption(route);
    await page.waitForFunction(id => window.flyhoodMeasure()?.run?.route === id, route, { timeout: 60000 });
    const { run } = await settled(tile);
    if (run.uncoveredFrames || run.p95Ms > 33.3) throw new Error(JSON.stringify(run));
    runs.push(run);
  }
  await page.getByRole('button', { name: '重置', exact: true }).click();
  const restored = await settled('-2_0');
  if (await selector.inputValue() ||
      JSON.stringify(initial.map.tiles) !== JSON.stringify(restored.map.tiles) ||
      initial.geometries !== restored.geometries || initial.textures !== restored.textures ||
      restored.map.failed.length || restored.map.peakPending > 2 || external.length || errors.length) {
    throw new Error(JSON.stringify({ runs, initial, restored, external, errors }));
  }
  return {
    canvas: restored.canvas, views, grounding, runs, residentTiles: restored.map.tiles.length,
    geometries: restored.geometries, textures: restored.textures, external, errors,
    userAgent: await page.evaluate(() => navigator.userAgent),
  };
}
