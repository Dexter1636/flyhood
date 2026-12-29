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

    checkpoint = 'departure and spawn pickers';
    const airport = sample.getByLabel('出发地');
    const spawn = sample.getByLabel('出生点');
    await airport.click();
    const river = airport.getByRole('option', { name: '黄浦江观景' });
    const pudong = airport.getByRole('option', { name: '上海浦东' });
    const fieldBox = await airport.boundingBox();
    const optionBox = await pudong.boundingBox();
    assert(await airport.evaluate(node => node.matches(':open') && getComputedStyle(node, '::picker(select)').appearance === 'base-select') &&
      fieldBox && optionBox && optionBox.y + optionBox.height < fieldBox.y, 'themed picker did not open above the departure field');
    await sample.screenshot({ path: 'output/playwright/home-airport-picker-desktop.png' });
    await sample.getByRole('heading', { name: 'Flyhood' }).click();
    assert(!await airport.evaluate(node => node.matches(':open')), 'outside click did not close departure picker');
    await airport.click();
    await pudong.click();
    assert(await airport.inputValue() === 'ZSPD' && await spawn.isVisible(), 'pointer did not select Pudong or expose its spawns');

    checkpoint = 'compact keyboard selection and launch';
    await sample.setViewportSize({ width: 540, height: 600 });
    const intact = await sample.evaluate(() => {
      const main = document.querySelector('main');
      return main.scrollWidth === main.clientWidth &&
        Array.from(document.querySelectorAll('.home-mode-list input')).every(radio => radio.getBoundingClientRect().width > 0);
    });
    assert(intact, 'narrow layout clipped controls or required horizontal scrolling');
    await spawn.focus();
    await sample.keyboard.press('Space');
    await sample.keyboard.press('ArrowDown');
    await sample.keyboard.press('Escape');
    assert(await spawn.inputValue() === 'takeoff' && await spawn.evaluate(node => document.activeElement === node && !node.matches(':open')),
      'Escape did not keep the spawn selection and restore focus');
    await sample.keyboard.press('Space');
    await sample.keyboard.press('End');
    const cruise = spawn.getByRole('option', { name: '机场上空' });
    const cruiseBox = await cruise.boundingBox();
    assert(cruiseBox && cruiseBox.x >= 0 && cruiseBox.y >= 0 && cruiseBox.x + cruiseBox.width <= 540 &&
      cruiseBox.y + cruiseBox.height <= 600, 'spawn options overflowed the narrow viewport');
    await sample.screenshot({ path: 'output/playwright/home-spawn-picker-narrow.png' });
    await sample.keyboard.press('Enter');
    assert(await spawn.inputValue() === 'cruise' && sample.url() === origin + '/', 'Enter did not confirm the spawn in place');
    await sample.locator('.home-mode-list input:checked').focus();
    await sample.keyboard.press('ArrowRight');
    assert(await sample.locator('input[value="takeoff"]').isChecked(), 'keyboard could not choose takeoff');
    await sample.keyboard.press('Tab');
    await sample.keyboard.press('Space');
    assert(!await river.isVisible() && !await spawn.isVisible(), 'challenge picker exposed free flight choices');
    await sample.keyboard.press('ArrowDown');
    await sample.keyboard.press('Enter');
    assert(await airport.inputValue() === 'ZSPD' && await sample.locator('#home-runway').textContent() === '跑道 17L',
      'keyboard airport selection did not update the challenge runway');
    await start.focus();
    await sample.keyboard.press('Enter');
    await sample.waitForURL('**/?mode=play&activity=takeoff*');
    await sample.locator('#flight-start').waitFor();
    const launch = await sample.evaluate(() => Object.fromEntries(new URLSearchParams(location.search)));
    assert(launch.airport === 'ZSPD' && !('spawn' in launch), 'flight did not receive the selected challenge airport');
    assert(errors.length === 0 && requests.every(url => url.startsWith(origin + '/')), 'page errors or external requests');
    return { weak: true, timeoutMs, retry: 'fair', good: true, compactWidth: 540, pickers: true, keyboard: true };
  } catch (error) {
    throw new Error(`${checkpoint}: ${error.message}`);
  } finally {
    await context.close();
  }
}
