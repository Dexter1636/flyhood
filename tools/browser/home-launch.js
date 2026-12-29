async page => {
  const origin = page.url().split('/').slice(0, 3).join('/');
  const context = await page.context().browser().newContext({ viewport: { width: 1280, height: 720 }, deviceScaleFactor: 1 });
  const sample = await context.newPage();
  const requests = [];
  const errors = [];
  const assert = (condition, message) => { if (!condition) throw new Error(message); };
  const start = sample.locator('#home-start');
  const probe = '**/-2_0.tile?probe=1';
  const quality = value => sample.waitForFunction(value => document.querySelector('.home-connection')?.dataset.quality === value, value);
  sample.on('request', request => requests.push(request.url()));
  sample.on('pageerror', error => errors.push(error.message));

  let checkpoint = 'early weak-network click';
  try {
    let delay = 850;
    const body = await (await context.request.get(origin + '/maps/shanghai-city-v2/-2_0.tile')).body();
    await sample.route(probe, async route => {
      if (delay) await sample.waitForTimeout(delay);
      await route.fulfill({ contentType: 'application/octet-stream', body }).catch(() => {});
    });
    await sample.bringToFront();
    await sample.goto(origin + '/');
    await start.waitFor();
    assert(await start.isDisabled(), 'start was available before the network check');
    await sample.evaluate(() => {
      const start = document.querySelector('#home-start');
      start.click();
      start.form.requestSubmit();
    });
    await quality('weak');
    assert(sample.url() === origin + '/', 'the early click took off after the probe');
    assert(await sample.locator('#home-connection-note').isVisible(), 'risk explanation is absent');
    assert(await start.textContent().then(value => value.includes('仍然起飞')) &&
      await sample.getByRole('button', { name: '下载地图', exact: true }).isVisible(), 'weak network choices are missing');
    assert(await start.evaluate(node => node.getBoundingClientRect().bottom <= innerHeight), 'start is below first screen');
    assert(!requests.some(url => url.includes('/download.json')), 'map download began automatically');
    await sample.screenshot({ path: 'output/playwright/home-launch-weak.jpg', type: 'jpeg', quality: 87 });

    checkpoint = 'timeout and retry';
    delay = 2800;
    const started = Date.now();
    await sample.reload();
    await quality('unknown');
    const timeoutMs = Date.now() - started;
    assert(timeoutMs < 2600 && await start.isEnabled(), 'unresponsive probe blocked flight after its deadline');
    assert(await start.textContent().then(value => value.includes('尝试起飞')), 'timeout is indistinguishable from a weak result');
    delay = 480;
    await sample.getByRole('button', { name: '重测', exact: true }).click();
    assert(await start.isDisabled(), 'retry did not check the connection again');
    await quality('fair');
    assert(await sample.getByRole('button', { name: '预下载地图', exact: true }).isVisible(), 'fair connection action missing');

    checkpoint = 'healthy connection and compact layout';
    delay = 0;
    await sample.setViewportSize({ width: 1680, height: 945 });
    await sample.reload();
    await quality('good');
    assert(!await sample.locator('#home-map-quick').isVisible() && await start.isEnabled(), 'healthy network received a download warning');
    await sample.evaluate(() => document.querySelector('.home-scenery img').decode());
    const panorama = await sample.locator('.home-scenery img').boundingBox();
    assert(panorama.x === 0 && panorama.y === 0 && panorama.width === 1680 && panorama.height >= 945,
      'scenery does not span the desktop viewport');
    await sample.screenshot({ path: 'output/playwright/home-launch-good.jpg', type: 'jpeg', quality: 88 });
    await sample.setViewportSize({ width: 540, height: 600 });
    const intact = await sample.evaluate(() => {
      const main = document.querySelector('main');
      return main.scrollWidth === main.clientWidth &&
        Array.from(document.querySelectorAll('.home-mode-list input')).every(radio => radio.getBoundingClientRect().width > 0);
    });
    assert(intact, 'narrow layout clipped controls or required horizontal scrolling');
    await sample.locator('.home-mode-list input:checked').focus();
    await sample.keyboard.press('ArrowRight');
    assert(await sample.locator('input[value="takeoff"]').isChecked(), 'keyboard could not choose takeoff');
    await start.focus();
    await sample.keyboard.press('Enter');
    await sample.waitForURL('**/?mode=play&activity=takeoff*');
    await sample.locator('#flight-start').waitFor();
    assert(errors.length === 0 && requests.every(url => url.startsWith(origin + '/')), 'page errors or external requests');
    return { weak: true, timeoutMs, retry: 'fair', good: true, compactWidth: 540, keyboard: true };
  } catch (error) {
    throw new Error(`${checkpoint}: ${error.message}`);
  } finally {
    await context.close();
  }
}
