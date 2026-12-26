async page => {
  const browser = page.context().browser();
  const results = [];
  for (const [label, port] of [['before', 45974], ['after', 45972]]) {
    const context = await browser.newContext({ viewport: { width: 1920, height: 1080 }, deviceScaleFactor: 1 });
    const sample = await context.newPage();
    try {
      await sample.bringToFront();
      await sample.goto(`http://127.0.0.1:${port}/?mode=flight&measure=1`);
      const menu = sample.locator('#flight-menu-toggle');
      if (await menu.count()) await menu.click();
      await sample.locator('#flight-scenario').selectOption('approach');
      await sample.locator('#flight-pause').click();
      await sample.waitForFunction(() => window.flyhoodFlight?.().seconds > 0.65);
      await sample.screenshot({ path: `output/playwright/phase-02-${label}-motion-start.jpg`, type: 'jpeg', quality: 80 });
      const result = await sample.evaluate(async () => {
        const source = document.querySelector('#viewport canvas');
        const tile = document.createElement('canvas');
        tile.width = 240;
        tile.height = 80;
        const image = tile.getContext('2d', { willReadFrequently: true });
        const crop = [80, 396, 480, 160];
        let previous;
        let changed = 0;
        let sumDelta = 0;
        const frames = 100;
        const first = window.flyhoodFlight().seconds;
        const intervals = [];
        let last;
        for (let i = 0; i < frames; i++) {
          await new Promise(resolve => requestAnimationFrame(now => {
            image.drawImage(source, ...crop, 0, 0, tile.width, tile.height);
            const pixels = image.getImageData(0, 0, tile.width, tile.height).data;
            if (last !== undefined) intervals.push(now - last);
            last = now;
            if (previous) {
              for (let offset = 0; offset < pixels.length; offset += 4) {
                const delta = Math.abs(previous[offset] - pixels[offset])
                  + Math.abs(previous[offset + 1] - pixels[offset + 1])
                  + Math.abs(previous[offset + 2] - pixels[offset + 2]);
                if (delta >= 12) changed++;
                sumDelta += delta;
              }
            }
            previous = pixels;
            resolve();
          }));
        }
        if (!previous.some((value, index) => index % 4 === 0 && value > 25)) throw Error('missing sampled canvas');
        const samples = tile.width * tile.height * (frames - 1);
        intervals.sort((a, b) => a - b);
        return {
          crop, frames, firstSimSecond: first, lastSimSecond: window.flyhoodFlight().seconds,
          samples, changedPixelsAtRgbDelta12: changed, meanRgbChannelChange: sumDelta / samples / 3,
          p95WithReadbackMs: intervals[Math.ceil(intervals.length * 0.95) - 1],
        };
      });
      await sample.screenshot({ path: `output/playwright/phase-02-${label}-motion-end.jpg`, type: 'jpeg', quality: 80 });
      results.push({ label, ...result });
    } finally {
      await context.close();
    }
  }
  return results;
}
