#!/usr/bin/env node
/**
 * Review Room contract: /umpire loads without the game or Flagsmith SDK, the three
 * scenarios render, the human gate unlocks on the exact environment name, and pasted
 * JSON becomes a fourth tab.
 */
import { devices, launchChrome, startGame } from './harness.mjs';

const checks = [];
const check = (name, ok, detail = '') => {
  checks.push({ name, ok: !!ok, detail });
  console.log(`${ok ? '✓' : '✗'} ${name}${detail ? ` — ${detail}` : ''}`);
};

const game = await startGame({ port: 5199, env: { VITE_FLAGSMITH_ENVIRONMENT_KEY: '' } });
const browser = await launchChrome();
const ctx = await browser.newContext(devices.desktop);
const page = await ctx.newPage();
const pageErrors = [];
page.on('pageerror', (e) => pageErrors.push(e.message));

try {
  await page.goto(`${game.url}/umpire`);
  await page.waitForSelector('.room-title');
  check('loads /umpire', await page.locator('.room-title').isVisible());
  check('no Flagsmith SDK on the Review Room', !(await page.evaluate(() => 'flagsmith' in window || !!document.querySelector('script[src*="flagsmith"]'))));
  check('nav pill links both ways', (await page.locator('.room-nav a[href="/"]').count()) === 1 && (await page.locator('.room-nav a[href="/umpire"]').count()) === 1);

  for (const id of ['live', 'planted', 'healthy']) {
    await page.click(`#tab-${id}`);
    await page.waitForSelector(`.scene-${id}`);
    check(`scenario #${id} mounts`, await page.locator(`.scene-${id}`).isVisible());
  }

  await page.click('#tab-live');
  await page.waitForSelector('.scene-live .verdict');
  check('live #3024 is DON\'T SHIP', (await page.locator('.scene-live .stamp-out').innerText()).includes("DON'T SHIP"));
  check('live labels simulated traffic', (await page.locator('.scene-live').innerText()).includes('sim_'));
  check('live cites Rule 5', (await page.locator('.scene-live .gate').innerText()).toLowerCase().includes('rule 5'));

  await page.click('#tab-planted');
  await page.waitForSelector('.scene-planted .gun.srm');
  check('planted highlights silent SRM', (await page.locator('.scene-planted .versus').innerText()).includes('silent'));
  check('planted shows FAIL checks', (await page.locator('.scene-planted .check.fail').count()) >= 3);

  await page.click('#tab-healthy');
  await page.waitForSelector('.scene-healthy .gate.open');
  const gate = page.locator('.scene-healthy .gate');
  check('healthy starts locked', await gate.locator('.approve-btn').isDisabled());
  await gate.locator('input').fill('Staging');
  check('wrong env keeps Approve disabled', await gate.locator('.approve-btn').isDisabled());
  await gate.locator('input').fill('Production');
  check('exact env unlocks Approve', await gate.locator('.approve-btn').isEnabled());
  await gate.locator('.approve-btn').click();
  check('approval shows simulated preview', await gate.locator('.confirmation').isVisible());
  check('preview notes CLI executes the write', (await gate.locator('.confirmation').innerText()).includes('third-umpire review'));

  await page.click('.room-paste-btn');
  await page.waitForSelector('.drawer.visible');
  await page.click('[data-sample]');
  await page.click('[data-render]');
  await page.waitForSelector('.scene-pasted');
  check('pasted JSON becomes tab 04', await page.locator('#tab-pasted').isVisible());
  check('pasted scenario mounts', await page.locator('.scene-pasted').isVisible());

  await page.click('.room-nav a[href="/"]');
  await page.waitForSelector('.title-screen');
  check('Play link returns to the game', await page.locator('.play-btn').isVisible());
  check('game shows nav pill', await page.locator('.game-nav a[href="/umpire"]').isVisible());
  await page.click('.game-nav a[href="/umpire"]');
  await page.waitForSelector('.room-title');
  check('Third Umpire link returns to the room', await page.locator('.room-title').isVisible());

  check('no page errors', pageErrors.length === 0, pageErrors.join('; '));
} finally {
  await browser.close();
  await game.close();
}

const failed = checks.filter((c) => !c.ok);
console.log(`\n${checks.length - failed.length}/${checks.length} checks passed`);
if (failed.length) {
  for (const f of failed) console.error(`FAIL ${f.name}${f.detail ? `: ${f.detail}` : ''}`);
  process.exit(1);
}
