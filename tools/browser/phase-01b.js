async page => {
  const origin = page.url().split('/').slice(0, 3).join('/');
  const usingPipeline = /[?&]map=pipeline(?:&|$)/.test(page.url());
  const browser = page.context().browser();
  const runs = [];
  const viewport = { width: 1920, height: 1080 };

  // Fresh contexts prevent HTTP cache reuse between cold starts.
  for (const route of ['skyline', 'river']) {
    for (let number = 1; number <= 3; number++) {
      const context = await browser.newContext({ viewport, deviceScaleFactor: 1 });
      try {
        const sample = await context.newPage();
        const warnings = [];
        const requests = new Set();
        sample.on('request', request => requests.add(request.url()));
        sample.on('pageerror', error => warnings.push(error.message));
        sample.on('console', message => {
          if (['warning', 'error'].includes(message.type())) warnings.push(message.text());
        });
        await sample.bringToFront();
        await sample.goto(`${origin}/?measure=1&route=${route}${usingPipeline ? '&map=pipeline' : ''}`);
        await sample.waitForFunction(() => window.flyhoodMeasure?.().run, null, { timeout: 60000 });
        await sample.waitForFunction(() => window.flyhoodMeasure().map.pending === 0);
        const result = await sample.evaluate(() => {
          const stats = window.flyhoodMeasure();
          const entries = [
            ...performance.getEntriesByType('navigation'),
            ...performance.getEntriesByType('resource'),
          ];
          const transfer = entries.filter(entry => entry.responseEnd <= stats.usableFrameMs)
            .reduce((bytes, entry) => bytes + entry.transferSize, 0);
          const gl = document.querySelector('canvas').getContext('webgl2');
          const debug = gl.getExtension('WEBGL_debug_renderer_info');
          return {
            ...stats,
            earlyTransferBytes: transfer,
            totalTransferBytes: entries.reduce((bytes, entry) => bytes + entry.transferSize, 0),
            visibility: document.visibilityState,
            dpr: devicePixelRatio,
            userAgent: navigator.userAgent,
            gpu: debug ? gl.getParameter(debug.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER),
          };
        });
        const urls = [...requests];
        runs.push({
          number, ...result, warnings,
          requestPaths: urls.map(url => url.slice(origin.length).split('?')[0]).sort(),
          thirdParty: urls.filter(url => !url.startsWith(origin + '/')),
        });
        if (!result.ready || warnings.length || result.map.failed.length || runs.at(-1).thirdParty.length) {
          throw new Error(JSON.stringify(runs.at(-1)));
        }
      } finally {
        await context.close();
      }
    }
  }
  return runs;
}
