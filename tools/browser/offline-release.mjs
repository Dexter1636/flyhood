import assert from 'node:assert/strict';
import { mkdir, readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { runInThisContext } from 'node:vm';
import { chromium } from 'playwright';

const [artifact, ...flags] = process.argv.slice(2);
if (!artifact) throw new Error('Usage: node tools/browser/offline-release.mjs <offline.html> [--chrome] [--full]');
const file = resolve(artifact);
const entry = pathToFileURL(file).href;
const browser = await chromium.launch({
  channel: flags.includes('--chrome') ? 'chrome' : undefined,
  args: process.platform === 'linux' ? ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] : [],
});

try {
  const context = await browser.newContext({ offline: true, viewport: { width: 1024, height: 720 } });
  const page = await context.newPage();
  const external = [];
  const errors = [];
  page.on('request', request => {
    const url = request.url();
    if (url.split('?')[0] !== entry && !/^(data|blob):/.test(url)) external.push(url);
  });
  page.on('pageerror', error => errors.push(error.message));

  await page.goto(entry + '?measure=1');
  await page.locator('.home-offline-status').waitFor();
  assert.equal(await page.evaluate(() => navigator.onLine), false);
  assert.equal(await page.locator('.home-map').count(), 0);
  await page.waitForFunction(() => document.querySelector('.home-scenery img').naturalWidth > 0);
  const homeMs = await page.evaluate(() => Math.round(performance.now()));

  await page.locator('#home-start').click();
  await page.waitForFunction(() => window.flyhoodFlight?.().terrainReady);
  const flightMs = await page.evaluate(() => Math.round(performance.now()));
  await page.locator('#flight-start').click();
  await page.waitForFunction(() => window.flyhoodFlight().steps > 0);
  await page.locator('#flight-map-open').click();
  await page.waitForFunction(() => document.querySelector('#flight-map-water').textContent === '');
  await page.locator('#flight-map-close').click();
  await page.locator('#flight-menu-toggle').click();
  await page.locator('#flight-home').click();
  await page.locator('#home-start').waitFor();

  await page.getByRole('link', { name: /数据来源/ }).click();
  await page.getByRole('heading', { name: '数据与许可证' }).waitFor();
  const pending = page.waitForEvent('download');
  await page.locator('#offline-map-export').click();
  const download = await pending;
  assert.equal(download.suggestedFilename(), 'flyhood-shanghai-maps.zip');
  const zip = await readFile(await download.path());
  assert.equal(zip.readUInt32LE(0), 0x04034b50);
  assert.equal(zip.readUInt32LE(zip.length - 22), 0x06054b50);
  const html = await readFile(file, 'utf8');
  const embedded = html.match(/id="offline-map-archive">([A-Za-z0-9+/=]+)<\/script>/)?.[1];
  assert(embedded && zip.equals(Buffer.from(embedded, 'base64')), 'Exported map archive did not match the embedded map');
  await page.getByRole('link', { name: '返回 Flyhood' }).click();
  await page.locator('#home-start').waitFor();

  assert.deepEqual(external, []);
  assert.deepEqual(errors, []);
  console.log(JSON.stringify({ browser: browser.version(), homeMs, flightMs, exportedMapBytes: zip.length, external, errors }));

  if (flags.includes('--full')) {
    const source = await readFile(new URL('./phase-08.js', import.meta.url), 'utf8');
    const replay = runInThisContext(`(${source})`);
    await mkdir('output/playwright', { recursive: true });
    console.log(JSON.stringify(await replay(page), null, 2));
  }
  await context.close();
} finally {
  await browser.close();
}
