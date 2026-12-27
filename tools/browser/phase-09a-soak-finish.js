async page => {
  const previous = await page.evaluate(() => ({
    finished: flyhoodSoak.finished,
    simSeconds: flyhoodFlight().seconds,
    paused: flyhoodFlight().paused,
  }));
  if (!previous.finished) {
    if (previous.paused || previous.simSeconds < 1500) throw new Error('continuity or duration not reached');
    await page.keyboard.press('Escape');
    await page.waitForFunction(() => flyhoodSoak.finished);
  }
  const evidence = await page.evaluate(async () => ({
    ...flyhoodSoak,
    playback: await flyhoodSoakNetwork(),
    beforeReset: flyhoodFlight().map,
  }));
  if (!previous.finished) {
    if (evidence.error !== 'interrupted flight') throw new Error(evidence.error ?? 'expected controlled stop');
    evidence.operatorStop = { simSeconds: previous.simSeconds, scriptStatus: evidence.error };
    delete evidence.error;
  } else if (evidence.error) {
    throw new Error(evidence.error);
  }
  if (evidence.playback.errors.length || evidence.playback.external.length) throw new Error('browser errors or third-party requests');
  const session = await page.context().newCDPSession(page);
  const resourceSnapshot = () => page.evaluate(() => {
    const flight = flyhoodFlight();
    return {
      tiles: flight.map.tiles, pending: flight.map.pending, peakPending: flight.map.peakPending,
      loads: flight.map.loads, releases: flight.map.releases, geometries: flight.render.geometries,
      textures: flight.render.textures, steps: flight.steps, paused: flight.paused, ready: flight.terrainReady,
    };
  });
  await session.send('HeapProfiler.collectGarbage');
  const preResetHeap = await session.send('Runtime.getHeapUsage');
  await page.locator('#flight-menu-toggle').click();
  await page.locator('#flight-reset').click();
  await page.waitForFunction(() => {
    const flight = flyhoodFlight();
    return flight.paused && flight.terrainReady && flight.steps === 0 && flight.map?.pending === 0;
  });
  await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
  evidence.reset = await resourceSnapshot();
  await session.send('HeapProfiler.collectGarbage');
  const postResetHeap = await session.send('Runtime.getHeapUsage');
  evidence.resetHeapAfterGc = { before: preResetHeap.usedSize, after: postResetHeap.usedSize };
  if (evidence.reset.loads - evidence.reset.releases !== evidence.reset.tiles.length) throw new Error('tile accounting mismatch');
  await session.detach();
  return evidence;
}
