import assert from 'node:assert/strict';
import { access, mkdir, readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { randomUUID } from 'node:crypto';

const require = createRequire(import.meta.url);
const { chromium } = require(process.env.PLAYWRIGHT_MODULE || '../.local/browser/node_modules/playwright-core');
const edge = 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe';
const executablePath = process.env.BROWSER_EXECUTABLE || await access(edge).then(() => edge, () => undefined);
const browser = await chromium.launch({ executablePath, headless: true, args: ['--enable-unsafe-swiftshader'] });
const baseURL = process.env.SMOKE_ORIGIN || 'http://localhost:5173';
const screenshots = new URL('../.local/screenshots/', import.meta.url);
await mkdir(screenshots, { recursive: true });
const context = await browser.newContext({ baseURL, viewport: { width: 320, height: 850 }, colorScheme: 'dark', hasTouch: true });
const page = await context.newPage();
const errors = [];
page.on('pageerror', error => errors.push(error.message));
page.on('response', response => {
  if (response.url().includes('/api/') && response.status() >= 400 && response.status() !== 401 && !response.request().failure())
    console.log('API response ' + response.status() + ' ' + new URL(response.url()).pathname);
});

const screenshot = async name => page.screenshot({ path: new URL(name + '.png', screenshots).pathname.replace(/^\/(\w:)/, '$1'), fullPage: true });
const map = side => page.getByRole('group', { name: side + ' muscle map' });
const tapRegion = (side, id) => map(side).locator(`[data-region="${id}"] .anatomy-region-fill`).first().tap();
const artworkTestPoints = {
  Front: {
    'front-shoulder': [334, 323], chest: [449, 343], biceps: [325, 451], 'front-forearm': [248, 579],
    abs: [483, 447], oblique: [422, 537], quads: [407, 824], shins: [391, 1217],
  },
  Back: {
    'upper-traps': [463, 245], 'rear-shoulder': [351, 322], triceps: [326, 454], 'back-forearm': [252, 579],
    lats: [423, 445], 'lower-back': [494, 538], glutes: [445, 696], hamstrings: [427, 912], calves: [384, 1155],
  },
};

async function verifyArtwork(side) {
  const svg = map(side);
  await svg.locator('[data-region]').first().waitFor();
  assert.equal(await svg.getAttribute('viewBox'), '0 0 1024 1536');
  const image = svg.locator('image');
  assert.equal(await image.getAttribute('href'), `/GYMBRW_Muscle_Hologram_${side}.png`);
  const imageBounds = await image.boundingBox();
  const frameBounds = await svg.boundingBox();
  assert.ok(Math.abs(imageBounds.width / imageBounds.height - 2 / 3) < 0.002);
  assert.ok(imageBounds.x >= frameBounds.x - 1 && imageBounds.y >= frameBounds.y - 1 &&
    imageBounds.x + imageBounds.width <= frameBounds.x + frameBounds.width + 1 &&
    imageBounds.y + imageBounds.height <= frameBounds.y + frameBounds.height + 1);
}

async function pointOnArtwork(side, [x, y], pointer = 'touch') {
  const image = map(side).locator('image');
  const position = await image.evaluate((element, [x, y]) => {
    const point = new DOMPoint(x, y);
    const current = point.matrixTransform(element.getScreenCTM());
    window.scrollBy({ top: current.y - window.innerHeight / 2, behavior: 'instant' });
    const next = point.matrixTransform(element.getScreenCTM());
    return { x: next.x, y: next.y };
  }, [x, y]);
  if (pointer === 'mouse') await page.mouse.click(position.x, position.y);
  else await page.touchscreen.tap(position.x, position.y);
}

async function verifyAnatomyRegions(side) {
  await verifyArtwork(side);
  const regions = await map(side).locator('[data-region]').evaluateAll(nodes =>
    nodes.map(node => [node.dataset.region, node.getAttribute('aria-label')]));
  assert.equal(regions.length, Object.keys(artworkTestPoints[side]).length);
  for (const [id, name] of regions) {
    await pointOnArtwork(side, artworkTestPoints[side][id]);
    assert.equal(await map(side).getByRole('button', { name, exact: true }).getAttribute('aria-pressed'), 'true', `${side} ${name} is tappable`);
    await page.locator('.muscle-readout').getByRole('heading', { name, exact: true }).waitFor();
  }
}

async function verifyRecoveryPalette(workoutUrl) {
  const recoveryRoute = /\/api\/recovery\?days=7$/;
  const ready = { id: 'ready', label: 'Ready', color: 'rgb(43, 235, 113)', icon: 'check' };
  const recovering = { id: 'recovering', label: 'Recovering', color: 'rgb(168, 85, 255)', icon: 'clock3' };
  const fatigued = { id: 'fatigued', label: 'Fatigued', color: 'rgb(255, 65, 77)', icon: 'circle-alert' };
  const statuses = { chest: ready, shoulders: recovering, biceps: fatigued, back: ready, lats: recovering, triceps: fatigued };
  const regionIds = {
    Front: ['chest', 'front-shoulder', 'biceps'],
    Back: ['upper-traps', 'lats', 'triceps'],
  };

  async function verifyBadge(badge, status) {
    assert.equal(await badge.innerText(), status.label);
    assert.equal(await badge.evaluate(el => getComputedStyle(el).backgroundColor), status.color);
    assert.equal(await badge.locator('svg.lucide-' + status.icon).count(), 1);
    if (status === fatigued) assert.match(await badge.evaluate(el => getComputedStyle(el).backgroundImage), /repeating-linear-gradient/);
  }

  await page.route(recoveryRoute, async route => {
    const response = await route.fetch();
    const json = (await response.json()).map(muscle => ({ ...muscle, status: statuses[muscle.code]?.label || 'No Recent Data' }));
    await route.fulfill({ response, json });
  });
  try {
    for (const path of ['/today', '/exercises']) {
      await page.goto(path);
      const legend = page.getByRole('list', { name: 'Recovery status legend' });
      for (const status of [ready, recovering, fatigued]) await verifyBadge(legend.locator('.status.' + status.id), status);
      for (const side of ['Front', 'Back']) {
        if (side === 'Back') await page.getByRole('button', { name: 'Back', exact: true }).click();
        await verifyArtwork(side);
        for (const id of regionIds[side]) {
          const region = map(side).locator(`[data-region="${id}"]`);
          const status = statuses[await region.getAttribute('data-muscle')];
          await pointOnArtwork(side, artworkTestPoints[side][id]);
          const fill = await region.locator('.anatomy-region-fill').first().evaluate(el => [getComputedStyle(el).fill, Number(getComputedStyle(el).fillOpacity)]);
          assert.equal(fill[0], status.color);
          assert.ok(fill[1] > 0 && fill[1] < 1);
          assert.equal(await region.locator('.anatomy-region-edge').first().evaluate(el => getComputedStyle(el).stroke), status.color);
          const ring = region.locator('.anatomy-selection-ring').first();
          assert.equal(await ring.evaluate(el => getComputedStyle(el).stroke), 'rgb(242, 250, 255)');
          assert.match(await ring.getAttribute('mask'), /ring-mask/);
          assert.equal(await region.locator('path[fill$="-hatch)"]').count(), status === fatigued ? 2 : 0);
          await verifyBadge(page.locator('.muscle-readout .status'), status);
        }
      }
      if (path === '/exercises') {
        const picker = page.getByRole('group', { name: 'Muscle groups' });
        for (const [name, status] of [['Chest', ready], ['Lats', recovering], ['Triceps', fatigued]]) {
          const button = picker.getByRole('button', { name, exact: true });
          assert.equal(await button.getAttribute('aria-description'), status.label);
          assert.equal(await button.locator('.muscle-status-icon').evaluate(el => getComputedStyle(el).backgroundColor), status.color);
        }
        await picker.getByRole('button', { name: 'Core', exact: true }).click();
        await page.locator('.muscle-readout').getByText('No Recent Data', { exact: true }).waitFor();
        assert.equal(await map('Front').locator('[data-muscle="core"] .anatomy-region-edge').first().evaluate(el => getComputedStyle(el).stroke), 'rgb(148, 156, 171)');
      }
      await noOverflow();
    }

    await page.goto(workoutUrl);
    await page.getByRole('button', { name: 'Add Exercise', exact: true }).click();
    const dialog = page.getByRole('dialog', { name: 'Add Exercise' });
    for (const [name, status] of [['Push-up', ready], ['Single-Arm Cable Row', recovering], ['Rope Triceps Pushdown', fatigued]]) {
      const row = dialog.getByRole('listitem').filter({ has: page.getByText(name, { exact: true }) });
      await verifyBadge(row.locator('.status.' + status.id), status);
    }
  } finally {
    await page.unroute(recoveryRoute);
    await page.goto(workoutUrl);
    await page.getByRole('button', { name: 'Log Set', exact: true }).first().waitFor();
  }
}

const noOverflow = async () => {
  const overflow = await page.evaluate(() => [...document.querySelectorAll('body *')]
    .filter(element => element.getBoundingClientRect().right > innerWidth + 1)
    .slice(0, 8).map(element => element.tagName + '.' + Array.from(element.classList).join('.')));
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'Layout must fit viewport. Overflow: ' + overflow.join(', '));
};

try {
  for (const width of [320, 768, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    await page.goto('/');
    await page.getByRole('heading', { name: /your workouts/i }).waitFor();
    await page.evaluate(() => document.fonts.ready);
    await noOverflow();
    await screenshot('landing-' + width);
    await page.keyboard.press('Tab');
    assert.equal(await page.evaluate(() => document.activeElement.getAttribute('aria-label')), 'GYMBRW Elite home');
  }

  await page.setViewportSize({ width: 320, height: 850 });
  await page.goto('/signup');
  const email = 'browser-' + Date.now() + '@example.test';
  const password = 'Gymbrw-' + randomUUID();
  await page.getByLabel('Full name').fill('Browser Trainee');
  await page.getByLabel('Email address').fill(email);
  await page.getByLabel('Password', { exact: true }).fill(password);
  await page.getByRole('button', { name: 'Show password' }).click();
  assert.equal(await page.getByLabel('Password', { exact: true }).getAttribute('type'), 'text');
  await page.getByRole('button', { name: 'Create Account', exact: true }).click();
  await page.getByRole('heading', { name: 'Fitness Assessment' }).waitFor();
  await page.getByLabel('Height (cm)').fill('176');
  await page.getByLabel('Weight (kg)').fill('75');
  await page.getByRole('button', { name: 'Save Assessment' }).click();
  await page.getByRole('button', { name: 'Generate Plan' }).click();
  await page.getByRole('button', { name: 'Save Routine' }).click();
  await page.getByRole('button', { name: 'Save Session' }).click();
  await page.getByRole('dialog').waitFor({ state: 'hidden' });
  await page.getByRole('navigation', { name: 'Main navigation' }).getByRole('link', { name: 'Today' }).click();
  await page.getByRole('button', { name: 'Start Workout' }).waitFor();
  assert.equal(await page.getByRole('navigation', { name: 'Main navigation' }).evaluate(el => getComputedStyle(el).position), 'fixed');
  await verifyArtwork('Front');
  assert.equal(await map('Front').getByRole('button').count(), 8);
  assert.equal(await map('Front').getByRole('button', { name: 'Chest', exact: true }).getAttribute('aria-pressed'), 'true');
  await map('Front').screenshot({ path: new URL('muscle-chest-320.png', screenshots).pathname.replace(/^\/(\w:)/, '$1') });
  await verifyAnatomyRegions('Front');
  await pointOnArtwork('Front', [1024 - 325, 451]);
  assert.equal(await map('Front').locator('[data-muscle="biceps"][aria-pressed="true"] .anatomy-region-fill').count(), 2);
  await tapRegion('Front', 'quads');
  await page.getByRole('heading', { name: 'Quads', exact: true }).waitFor();
  assert.equal(await map('Front').getByRole('button', { name: 'Quads' }).getAttribute('aria-pressed'), 'true');
  assert.equal(await map('Front').locator('[data-muscle="quads"] .anatomy-region-fill').count(), 2);
  assert.equal(await page.getByRole('list', { name: 'Recovery status legend' }).getByRole('listitem').count(), 3);
  await noOverflow();
  await page.evaluate(() => window.scrollTo(0, 0));
  await screenshot('muscle-today-front-320');
  await page.getByRole('button', { name: 'Back', exact: true }).click();
  await verifyAnatomyRegions('Back');
  await page.setViewportSize({ width: 1440, height: 1000 });
  await verifyArtwork('Back');
  await pointOnArtwork('Back', artworkTestPoints.Back.lats, 'mouse');
  await page.locator('.muscle-readout').getByRole('heading', { name: 'Lats', exact: true }).waitFor();
  await page.getByRole('button', { name: 'Front', exact: true }).click();
  await verifyArtwork('Front');
  await pointOnArtwork('Front', artworkTestPoints.Front.chest, 'mouse');
  await page.locator('.muscle-readout').getByRole('heading', { name: 'Chest', exact: true }).waitFor();
  await page.setViewportSize({ width: 320, height: 850 });
  await page.getByRole('button', { name: 'Back', exact: true }).click();
  await tapRegion('Back', 'hamstrings');
  await page.getByRole('heading', { name: 'Hamstrings', exact: true }).waitFor();
  await noOverflow();
  await page.evaluate(() => window.scrollTo(0, 0));
  await screenshot('today-320');
  await page.getByRole('link', { name: 'View Full Recovery' }).click();
  await verifyArtwork('Back');
  const picker = page.getByRole('group', { name: 'Muscle groups' });
  assert.equal(await picker.getByRole('button', { name: 'Hamstrings' }).getAttribute('aria-pressed'), 'true');
  await page.getByLabel('Find a muscle').fill('shin');
  assert.equal(await picker.getByRole('button').count(), 1);
  await page.getByLabel('Find a muscle').press('Tab');
  await page.keyboard.press('Enter');
  await verifyArtwork('Front');
  assert.equal(await map('Front').getByRole('button', { name: 'Shins' }).getAttribute('aria-pressed'), 'true');
  await page.getByRole('button', { name: 'Wall Tibialis Raise' }).waitFor();
  await tapRegion('Front', 'oblique');
  await page.getByRole('heading', { name: 'Obliques' }).waitFor();
  assert.equal(await map('Front').locator('[data-muscle="core"][aria-pressed="true"]').count(), 2);
  assert.equal(await picker.getByRole('button', { name: 'Core' }).getAttribute('aria-pressed'), 'true');
  await tapRegion('Front', 'front-forearm');
  await page.getByRole('button', { name: 'Back', exact: true }).click();
  await verifyArtwork('Back');
  assert.equal(await map('Back').getByRole('button', { name: 'Forearms' }).getAttribute('aria-pressed'), 'true');
  await map('Back').getByRole('button', { name: 'Lower back', exact: true }).press('Space');
  assert.equal(await picker.getByRole('button', { name: 'Lower back', exact: true }).getAttribute('aria-pressed'), 'true');
  await page.getByRole('button', { name: 'Bird Dog' }).waitFor();
  await page.getByRole('button', { name: '30 days' }).click();
  await page.getByText('No working sets in the last 30 days.').waitFor();
  assert.equal(await map('Back').getByRole('button', { name: 'Lower back', exact: true }).getAttribute('aria-pressed'), 'true');
  assert.equal(await page.getByRole('list', { name: 'Recovery status legend' }).getByRole('listitem').count(), 4);
  await noOverflow();
  assert.equal(await page.locator('.anatomy-connector').isVisible(), false);
  const mobileMap = await map('Back').boundingBox();
  const mobileReadout = await page.locator('.muscle-readout').boundingBox();
  assert.ok(mobileReadout.y >= mobileMap.y + mobileMap.height, 'The mobile readout belongs below the anatomy');
  await page.evaluate(() => window.scrollTo(0, 0));
  await screenshot('muscle-explorer-320');
  await page.setViewportSize({ width: 1440, height: 1000 });
  const connector = page.locator('.anatomy-connector path');
  await connector.waitFor();
  const desktopMap = await map('Back').boundingBox();
  const desktopReadout = await page.locator('.muscle-readout').boundingBox();
  assert.ok(desktopReadout.x >= desktopMap.x + desktopMap.width, 'The desktop readout belongs beside the anatomy');
  const firstLine = await connector.getAttribute('d');
  await verifyArtwork('Back');
  await pointOnArtwork('Back', artworkTestPoints.Back.calves, 'mouse');
  await page.locator('.muscle-readout').getByRole('heading', { name: 'Calves', exact: true }).waitFor();
  await page.waitForFunction(previous => document.querySelector('.anatomy-connector path')?.getAttribute('d') !== previous, firstLine);
  await page.getByRole('button', { name: 'Front', exact: true }).click();
  await verifyArtwork('Front');
  await pointOnArtwork('Front', artworkTestPoints.Front.biceps, 'mouse');
  await page.locator('.muscle-readout').getByRole('heading', { name: 'Biceps', exact: true }).waitFor();
  await page.setViewportSize({ width: 320, height: 850 });
  await page.getByRole('navigation', { name: 'Main navigation' }).getByRole('link', { name: 'Today' }).click();
  await page.getByRole('button', { name: 'Start Workout' }).click();
  await page.getByRole('button', { name: 'Log Set', exact: true }).first().waitFor();
  await verifyRecoveryPalette(page.url());

  if (process.env.SMOKE_OFFLINE_RELOAD === 'true') {
    await page.evaluate(async () => { await navigator.serviceWorker.ready; });
    await page.waitForFunction(() => Boolean(navigator.serviceWorker.controller));
    await page.waitForFunction(async () => {
      const shell = await caches.match('/');
      if (!shell) return false;
      const html = await shell.text();
      const entry = html.match(/src="(\/assets\/[^"]+\.js)"/)?.[1];
      return Boolean(entry && await caches.match(entry));
    });
  }
  await context.setOffline(true);
  await page.getByRole('button', { name: 'Log Set', exact: true }).first().click();
  await page.getByRole('button', { name: 'Save Set' }).click();
  await page.getByText(/Queued · 1 queued/).waitFor();
  if (process.env.SMOKE_OFFLINE_RELOAD === 'true') {
    await page.reload({ waitUntil: 'domcontentloaded' });
    await page.getByText(/Queued · 1 queued/).waitFor();
  }
  await context.setOffline(false);
  await page.getByText('Synced', { exact: true }).waitFor();
  await page.getByRole('button', { name: 'Complete Workout', exact: true }).click();
  await page.getByRole('button', { name: 'Save & View Summary' }).click();
  await page.getByRole('heading', { name: 'Logged Exercises' }).waitFor();
  const summaryUrl = page.url();
  await page.reload();
  await page.getByRole('heading', { name: 'Logged Exercises' }).waitFor();
  assert.equal(page.url(), summaryUrl);
  assert.ok(await page.getByText(/0 kg × 8/).count());
  await noOverflow();
  await screenshot('summary-320');

  await page.goto('/exercises?muscle=quads');
  await map('Front').locator('[data-muscle="quads"][data-status="recovering"]').waitFor();
  await page.locator('.muscle-readout time[datetime]').waitFor();
  await page.getByText('1 direct', { exact: true }).waitFor();
  await page.getByRole('button', { name: '30 days' }).click();
  await page.getByText('1 direct', { exact: true }).waitFor();
  assert.equal(await map('Front').getByRole('button', { name: 'Quads' }).getAttribute('aria-pressed'), 'true');

  await page.goto('/exercises/scan');
  await page.getByLabel('Enter equipment code').fill('DACS-001');
  await page.getByRole('button', { name: 'Look Up Equipment' }).click();
  await page.getByRole('heading', { name: 'Dual Adjustable Cable Station' }).waitFor();
  assert.equal(await page.getByRole('button', { name: 'View Exercise' }).count(), 4);
  await page.goto('/progress');
  await page.getByRole('button', { name: 'Log Measurements' }).click();
  await page.getByLabel('Waist (cm)').fill('82');
  await page.getByRole('button', { name: 'Save Measurements' }).click();
  await page.getByRole('dialog').waitFor({ state: 'hidden' });
  await page.getByText('82 cm', { exact: true }).waitFor();
  await noOverflow();
  await page.goto('/calendar');
  const selected = page.getByRole('button', { name: /, \d+ scheduled/ }).filter({ visible: true });
  await selected.first().waitFor();
  await selected.first().click();
  await page.getByRole('dialog', { name: 'Session & Check-ins' }).waitFor();
  await page.keyboard.press('Escape');
  await page.getByRole('dialog', { name: 'Session & Check-ins' }).waitFor({ state: 'hidden' });

  await page.goto('/settings');
  await page.getByLabel('Theme').selectOption('light');
  await page.getByLabel('Reduce motion').check();
  await page.getByLabel('Reduce transparency').check();
  await page.reload();
  assert.equal(await page.locator('html').getAttribute('data-theme'), 'light');
  assert.equal(await page.locator('html').getAttribute('data-motion'), 'reduced');
  assert.equal(await page.locator('html').getAttribute('data-transparency'), 'reduced');
  await page.goto('/reviews');
  await page.getByRole('heading', { name: 'Reviewer access required' }).waitFor();

  for (const width of [320, 768, 1440]) {
    await page.setViewportSize({ width, height: 850 });
    await page.goto('/leaderboards');
    await page.locator('.place-1').waitFor();
    await noOverflow();
    const one = await page.locator('.place-1').boundingBox();
    const two = await page.locator('.place-2').boundingBox();
    const three = await page.locator('.place-3').boundingBox();
    assert.ok(width === 320 ? one.y < two.y && two.y === three.y : two.x < one.x && one.x < three.x);
    assert.ok(await page.locator('.leaderboard-list li').count() >= 4);
    await screenshot('leaderboard-' + width);
  }
  await page.goto('/settings');
  await page.getByRole('button', { name: 'Sign Out' }).click();
  await page.getByRole('heading', { name: 'Welcome back.' }).waitFor();
  const demo = JSON.parse(await readFile(new URL('../.local/demo-credentials.json', import.meta.url), 'utf8'));
  await page.getByLabel('Email address').fill('reviewer@gymbrw.test');
  await page.getByLabel('Password', { exact: true }).fill(demo.reviewer);
  await page.getByRole('button', { name: 'Sign In', exact: true }).click();
  await page.getByRole('heading', { name: /Welcome back, Demo/ }).waitFor();
  await page.goto('/reviews');
  await page.getByRole('heading', { name: 'Flagged Activity Queue' }).waitFor();
  await page.getByRole('button', { name: 'Approve XP' }).first().waitFor();
  assert.deepEqual(errors, []);
  console.log('Passed all 17 taps at traced PNG positions, paired highlighting, keyboard access, artwork registration at 320 px and desktop widths, and live recovery and volume. Also passed account, workout, scanner, measurements, theme, and reviewer checks.');
} catch (error) {
  console.error('Browser stopped at ' + page.url() + '\n' + (await page.locator('body').innerText()).slice(0, 1000));
  if (errors.length) console.error(errors);
  await screenshot('browser-failure').catch(() => {});
  throw error;
} finally {
  await browser.close();
}
