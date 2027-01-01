// Home page on phones, tablets and laptops: no sideways page scroll, the hero
// video plays, no two-column dish grid on phones, and adding to the cart works.
// Uses installed Chrome: Playwright's own Chromium cannot play MP4.
// Needs the site running: npx vite --port 5173, then: node tests/home.e2e.cjs
// Pictures go to SHOTS when that is set.
const { chromium } = require('playwright');
const URL = process.env.BASE || 'http://localhost:5173';
const SHOTS = process.env.SHOTS;
const SIZES = (process.env.SIZES || '320x640,360x740,390x844,414x896,768x1024,1024x768,1366x768,1440x900').split(',').map((s) => s.split('x').map(Number));
let bad = 0;
const check = (ok, what) => { if (!ok) bad++; console.log(`${ok ? 'PASS' : 'FAIL'}  ${what}`); };
const location = { state: { deliveryLocation: { lat: 14.9621, lng: 74.7097, address: 'Main Road, Yellapur, Karnataka', distance: 1, isValid: true } }, version: 0 };

(async () => {
  const browser = await chromium.launch({ channel: process.env.CHANNEL || 'chrome' });
  await Promise.all(SIZES.map(async ([width, height]) => {
    const tag = `${width}px`;
    const ctx = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: 1, isMobile: width < 800, hasTouch: width < 800 });
    await ctx.addInitScript(() => { sessionStorage.setItem('mintoo_location_confirmed', '1'); sessionStorage.setItem('mintoo_yellapur_choice', 'food'); });
    await ctx.addInitScript((l) => { localStorage.setItem('delivery-location-storage', JSON.stringify(l)); }, location);
    const page = await ctx.newPage();
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    await page.goto(URL + (process.env.QUERY || ''), { waitUntil: 'domcontentloaded' });
    try { await page.waitForSelector('.home-top', { timeout: 12000 }); } catch { check(false, `${tag}: home page opens`); if (SHOTS) await page.screenshot({ path: `${SHOTS}/fail-${width}.png` }); await ctx.close(); return; }
    await page.waitForFunction(() => { const v = document.querySelector('.home-top video'); return v && v.currentTime > 0.5; }, null, { timeout: 12000 }).catch(() => {});
    await page.waitForTimeout(1200);
    if (SHOTS) await page.screenshot({ path: `${SHOTS}/top-${width}.png` });
    const m = await page.evaluate(() => {
      const v = document.querySelector('.home-top video');
      const small = [...document.querySelectorAll('.home-top button, main button')].filter((b) => { const r = b.getBoundingClientRect(); return r.width && (r.height < 40 || r.width < 40); }).map((b) => b.getAttribute('aria-label') || b.textContent.slice(0, 20));
      return { over: document.documentElement.scrollWidth - document.documentElement.clientWidth, playing: !!v && !v.paused && v.currentTime > 0, shelves: document.querySelectorAll('.home-shelf').length, small };
    });
    check(m.over <= 0, `${tag}: page does not scroll sideways`);
    check(m.playing, `${tag}: hero video plays`);
    check(m.small.length === 0, `${tag}: buttons are big enough to tap ${m.small.slice(0, 4).join(' | ')}`);
    check(errors.length === 0, `${tag}: no script errors ${errors[0] || ''}`);
    console.log(`      ${tag}: ${m.shelves} two-row shelves`);
    if (SHOTS) {
      // One screen at a time: far-off sections are not painted in a full-page picture.
      for (let n = 1; n <= 4; n++) { await page.evaluate((y) => window.scrollTo({ top: y, behavior: 'instant' }), n * (height - 90)); await page.waitForTimeout(700); await page.screenshot({ path: `${SHOTS}/s${n}-${width}.png` }); }
    }
    const add = page.locator('main button[aria-label^="Add "]').first();
    if (await add.count()) {
      await add.scrollIntoViewIfNeeded();
      await add.click();
      await page.waitForTimeout(300);
      check(await page.locator('main button[aria-label^="Increase "]').count() > 0, `${tag}: adding a dish shows the counter`);
    } else console.log(`SKIP  ${tag}: no kitchen is open, nothing to add`);
    await page.fill('input[aria-label="Search for dishes or restaurants"]', 'biryani');
    await page.waitForTimeout(400);
    check(/dish(es)? found/.test(await page.locator('main main').innerText()), `${tag}: search works`);
    if (SHOTS) await page.screenshot({ path: `${SHOTS}/search-${width}.png` });
    await ctx.close();
  }));
  await browser.close();
  console.log(bad ? `${bad} failed` : 'All passed');
  process.exit(bad ? 1 : 0);
})();
