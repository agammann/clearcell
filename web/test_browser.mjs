// Run with Playwright installed: node --test web/test_browser.mjs
import assert from 'node:assert/strict';
import { test } from 'node:test';

const { chromium } = await import(process.env.CLEARCELL_PLAYWRIGHT || 'playwright');
const simulator = new URL('./index.html', import.meta.url).href;

async function inSimulator(check) {
  const browser = await chromium.launch({
    executablePath: process.env.CLEARCELL_CHROMIUM || undefined,
  });
  try {
    const page = await browser.newPage();
    await page.goto(simulator);
    await check(page);
  } finally {
    await browser.close();
  }
}

test('manual Stop replaces the Start live announcement', async () => {
  await inSimulator(async (page) => {
    const announcement = page.locator('#announcement[role="status"]');
    await page.waitForFunction(() => document.querySelector('#interlock').textContent === 'Ready');
    await page.getByRole('button', { name: 'Start', exact: true }).click();
    await page.waitForFunction(() => document.querySelector('#conveyor').textContent === 'Enabled', null, { timeout: 2500 });
    assert.match(await announcement.textContent(), /^Conveyor enabled\./);

    await page.getByRole('button', { name: 'Stop', exact: true }).click();
    await page.waitForFunction(() => document.querySelector('#conveyor').textContent === 'Stopped', null, { timeout: 2500 });
    assert.match(await page.locator('#event-rows tr').first().textContent(), /Stop accepted/);
    assert.equal(await announcement.textContent(),
      'Conveyor stopped. Stop accepted. Parcel positions are held.');
  });
});

test('fault demo retains recovery order and final announcement', async () => {
  await inSimulator(async (page) => {
    await page.getByRole('button', { name: 'Run fault demo' }).click();
    await page.waitForSelector('#demo-complete', { state: 'attached', timeout: 15_000 });
    const rows = await page.locator('#event-rows tr').allTextContents();
    const ordered = [
      /Interlock tripped/,
      /Start rejected/,
      /Reset rejected/,
      /Reset accepted\. The conveyor is still stopped/,
      /Start accepted\. Parcels can move/,
      /Stop accepted/,
      /Demo complete/,
    ];
    const chronological = rows.reverse().join('\n');
    let previous = -1;
    for (const pattern of ordered) {
      const offset = chronological.slice(previous + 1).search(pattern);
      assert.notEqual(offset, -1, `Missing or out-of-order: ${pattern}`);
      previous += offset + 1;
    }
    assert.equal(await page.locator('#conveyor').textContent(), 'Stopped');
    assert.equal(Number(await page.locator('#sorted').textContent()), 3);
    assert.match(await page.locator('#announcement').textContent(), /^Demo complete\./);
  });
});
