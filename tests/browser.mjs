// Boots the built site in Chromium and walks every page. DEMO_URL names the site under test.
import assert from 'node:assert/strict';
import { chromium } from 'playwright';

const base = process.env.DEMO_URL || 'http://127.0.0.1:4173/ruby-kaigi-kaigi-2027-nautra/';
const browser = await chromium.launch({ channel: process.env.BROWSER_CHANNEL || undefined });
const errors = [];
const failed = [];

async function ready(page) {
  await page.waitForFunction(() => window.guideApp?.ready || window.guideApp?.error, null, { timeout: 600000 });
  assert.equal(await page.evaluate(() => window.guideApp.error), null);
}

try {
  const page = await browser.newPage({ viewport: { width: 1360, height: 1000 } });
  page.on('pageerror', error => errors.push(error.message));
  page.on('response', r => r.status() >= 400 && r.url().startsWith(base) && failed.push(`${r.status()} ${r.url()}`));
  const started = Date.now();
  await page.goto(base);
  await ready(page);
  console.log(`ready in ${((Date.now() - started) / 1000).toFixed(1)} s`);

  const proof = await page.evaluate(() => ({ ...window.guideApp.lastResponse, released: window.guideApp.runtimeReleased }));
  assert.equal(proof.headers['x-ruby-platform'], 'aarch64-linux-musl');
  assert.equal(proof.headers['x-rails-version'], '8.1.4');
  assert.equal(proof.released, true);
  assert.equal(page.workers().length, 0, 'the Nautra worker is released once the pages are rendered');
  await page.waitForFunction(() => window.guideApp.mapReady || window.guideApp.mapError, null, { timeout: 30000 });
  assert.equal(await page.evaluate(() => window.guideApp.mapReady), true);

  const links = await page.locator('#site-navigation a').evaluateAll(all =>
    [...new Set(all.map(a => a.href))].filter(href => href.startsWith(location.origin))
  );
  assert.ok(links.length >= 4, `navigation links: ${links}`);
  for (const href of links) {
    await page.locator(`#site-navigation a[href="${new URL(href).pathname}"]`).first().click();
    await page.waitForFunction(h => location.href.split('#')[0] === h, href);
    const heading = await page.locator('#rails-root main :is(h1, h2)').first().textContent();
    assert.ok(heading.trim());
    console.log(`ok ${new URL(href).pathname} ${heading.trim()}`);
  }

  await page.goto(`${base}restaurants`);
  await ready(page);
  assert.equal(new URL(page.url()).pathname, `${new URL(base).pathname}restaurants`);
  console.log('ok a deep link opens');
  assert.deepEqual(errors, []);
  // GitHub Pages answers a deep link with 404.html and the status 404.
  assert.deepEqual(failed.filter(f => !f.endsWith('/restaurants')), []);
} finally {
  await browser.close();
}
