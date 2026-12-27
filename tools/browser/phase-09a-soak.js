async page => {
  const origin = page.url().split('/').slice(0, 3).join('/');
  const minutes = Number(/[?&]soakMinutes=([^&]+)/.exec(page.url())?.[1] ?? 25);
  if (!Number.isFinite(minutes) || minutes <= 0) throw new Error('Invalid soakMinutes');
  const problems = new Set();
  const external = new Set();
  page.on('pageerror', error => problems.add(error.message));
  page.on('console', message => { if (message.type() === 'error') problems.add(message.text()); });
  page.on('request', request => {
    if (!request.url().startsWith(origin + '/')) external.add(request.url());
  });
  await page.exposeFunction('flyhoodSoakNetwork', () => ({ errors: [...problems], external: [...external] }));
  await page.setViewportSize({ width: 1920, height: 1080 });
  await page.goto(`${origin}/?mode=play&activity=free&measure=1`);
  const start = page.locator('#flight-start');
  await start.click();
  await page.evaluate(minutes => {
    const read = () => window.flyhoodFlight();
    const waypoints = [
      [-2400, -1600], [-13200, -1300], [-12400, 8200],
      [12000, 8200], [12400, -3000], [1800, -3200],
    ];
    const clamp = (value, min, max) => Math.max(min, Math.min(max, value));
    const degrees = Math.PI / 180;
    const keys = new Set();
    const frameBins = new Map();
    const began = performance.now();
    const initial = read();
    const stats = window.flyhoodSoak = { waypoints, durationMinutes: minutes, checkpoints: [], passes: [], finished: false };
    let target = 0;
    let lastFrame = began;
    let lastControl = began;
    let lastSample = began;
    let frames = 0;
    let over50 = 0;
    let maxFrame = 0;
    let maxDrawCalls = 0;
    let maxTriangles = 0;
    let maxTiles = 0;
    let maxGeometries = 0;
    let distance = 0;
    let previousPosition = initial.state.position;
    let minHeight = initial.readings.height;
    let maxHeight = minHeight;
    const gl = document.querySelector('#viewport canvas').getContext('webgl2');
    const debug = gl.getExtension('WEBGL_debug_renderer_info');
    stats.environment = {
      browser: navigator.userAgent, gpu: gl.getParameter(debug ? debug.UNMASKED_RENDERER_WEBGL : gl.RENDERER),
      viewport: [innerWidth, innerHeight], dpr: devicePixelRatio,
    };

    function setKey(code, pressed) {
      if (pressed === keys.has(code)) return;
      if (pressed) keys.add(code);
      else keys.delete(code);
      // Use the same key handlers as a player without mutating flight state.
      window.dispatchEvent(new KeyboardEvent(pressed ? 'keydown' : 'keyup', { code, bubbles: true }));
    }

    function snapshot(now, flight) {
      const { state, readings, map, render } = flight;
      return {
        wallSeconds: Math.round((now - began) / 1000), simSeconds: Math.floor(flight.seconds),
        tile: map.tiles.length, loads: map.loads, releases: map.releases, pending: map.pending,
        geometries: render.geometries, textures: render.textures,
        heapMiB: Math.round((performance.memory?.usedJSHeapSize ?? 0) / 2 ** 20) || null,
        position: state.position.map(Math.round), height: Math.round(readings?.height ?? -1),
      };
    }

    function percentile(fraction) {
      let cumulative = 0;
      for (const [interval, count] of [...frameBins].sort(([a], [b]) => a - b)) {
        cumulative += count;
        if (cumulative >= Math.ceil(frames * fraction)) return interval / 10;
      }
    }

    function finish(now, flight, error) {
      for (const key of [...keys]) setKey(key, false);
      Object.assign(stats, {
        finished: true, error, end: snapshot(now, flight), distanceMetres: Math.round(distance),
        minHeight, maxHeight, frames, over50, p50Ms: percentile(0.5), p95Ms: percentile(0.95),
        maxFrame, maxDrawCalls, maxTriangles, maxTiles, maxGeometries,
      });
      if (!flight.paused) window.dispatchEvent(new KeyboardEvent('keydown', { code: 'Escape' }));
    }

    function fly(now) {
      const interval = now - lastFrame;
      lastFrame = now;
      const bucket = Math.round(interval * 10);
      frameBins.set(bucket, (frameBins.get(bucket) ?? 0) + 1);
      frames++;
      if (interval > 50) over50++;
      maxFrame = Math.max(maxFrame, interval);
      const flight = read();
      const { state, readings, map, render } = flight;
      if (flight.paused || !readings || state.phase !== 'airborne' || flight.rate !== 1
        || !state.position.every(Number.isFinite) || document.hidden || gl.isContextLost()) {
        finish(now, flight, document.querySelector('#flight-alert')?.textContent || 'interrupted flight');
        return;
      }
      maxDrawCalls = Math.max(maxDrawCalls, render.drawCalls);
      maxTriangles = Math.max(maxTriangles, render.triangles);
      maxTiles = Math.max(maxTiles, map.tiles.length);
      maxGeometries = Math.max(maxGeometries, render.geometries);
      minHeight = Math.min(minHeight, readings.height);
      maxHeight = Math.max(maxHeight, readings.height);
      if (now - lastSample >= 60_000) {
        stats.checkpoints.push(snapshot(now, flight));
        lastSample = now;
      }
      if (now - began >= minutes * 60_000 && flight.seconds >= minutes * 60) {
        finish(now, flight);
        return;
      }
      if (now - lastControl >= 50) {
        lastControl = now;
        const [x, y, z] = state.position;
        distance += Math.hypot(x - previousPosition[0], z - previousPosition[2]);
        previousPosition = state.position;
        let [east, south] = waypoints[target];
        if (Math.hypot(east - x, south - z) < 220) {
          stats.passes.push({ waypoint: target, ...snapshot(now, flight) });
          target = (target + 1) % waypoints.length;
          [east, south] = waypoints[target];
          if (target === 0) window.dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyV' }));
        }
        const desiredHeading = Math.atan2(east - x, z - south);
        const headingError = desiredHeading - state.heading - state.yawRate * 1.1;
        const steering = Math.atan2(Math.sin(headingError), Math.cos(headingError));
        setKey('KeyD', steering > 2 * degrees);
        setKey('KeyA', steering < -2 * degrees);

        const climb = clamp((345 - y) / 18, -4, 4);
        const liftAngle = clamp((10300 / (9.92 * readings.airspeed ** 2 * Math.cos(state.bank)) - 0.24) / 5.2, 0, 0.18);
        const desiredPitch = liftAngle + Math.atan2(climb + 0.75 * (climb - state.velocity[1]), readings.airspeed);
        const pitchError = desiredPitch - state.pitch - state.pitchRate * 0.15;
        setKey('KeyS', pitchError > 0.75 * degrees);
        setKey('KeyW', pitchError < -0.75 * degrees);
      }
      requestAnimationFrame(fly);
    }

    stats.start = snapshot(began, initial);
    requestAnimationFrame(fly);
  }, minutes);
  // The browser keeps flying between CLI calls. This function only launches the scenario.
  return page.evaluate(() => window.flyhoodSoak.start);
}
