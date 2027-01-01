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
      return { over: document.documentElement.scrollWidth - document.documentElement.clientWidth, playing: !!v && !v.paused && v.currentTime > 0, small };
    });
    check(m.over <= 0, `${tag}: page does not scroll sideways`);
    check(m.playing, `${tag}: hero video plays`);
    check(m.small.length === 0, `${tag}: buttons are big enough to tap ${m.small.slice(0, 4).join(' | ')}`);
    check(errors.length === 0, `${tag}: no script errors ${errors[0] || ''}`);
    // The two lines of a shelf scroll separately.
    const lines = await page.evaluate(async () => {
      const s = document.querySelector('section[aria-label^="Tasty picks"]');
      if (!s) return null;
      s.scrollIntoView({ block: 'center', behavior: 'instant' });
      await new Promise((r) => setTimeout(r, 400));
      const strips = s.querySelectorAll('.home-strip');
      if (strips.length !== 2) return { count: strips.length };
      strips[0].scrollTo({ left: 300, behavior: 'instant' });
      await new Promise((r) => setTimeout(r, 300));
      return { count: 2, a: strips[0].scrollLeft, b: strips[1].scrollLeft, room: strips[0].scrollWidth - strips[0].clientWidth };
    });
    if (!lines) console.log(`SKIP  ${tag}: nothing under 149 on sale`);
    else check(lines.count === 2 && lines.b === 0 && (lines.a > 100 || lines.room <= 0), `${tag}: each line of dishes scrolls on its own ${JSON.stringify(lines)}`);
    await page.evaluate(() => window.scrollTo({ top: 0, behavior: 'instant' }));
    for (const [name, mark] of [['Non-veg', 'Non-veg'], ['Veg', 'Veg']]) {
      await page.locator('.home-top').getByRole('button', { name, exact: true }).click();
      await page.waitForTimeout(250);
      const marks = await page.evaluate(() => [...new Set([...document.querySelectorAll('main article [role="img"][aria-label$="eg"]')].map((e) => e.getAttribute('aria-label')))]);
      check(marks.length === 0 || (marks.length === 1 && marks[0] === mark), `${tag}: ${name} shows only ${name} dishes ${marks}`);
    }
    await page.locator('.home-top').getByRole('button', { name: 'All', exact: true }).click();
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
  // Phones in battery saver: motion is reduced and play() is refused until a touch.
  {
    const ctx = await browser.newContext({ viewport: { width: 360, height: 740 }, isMobile: true, hasTouch: true, reducedMotion: 'reduce' });
    await ctx.addInitScript((l) => {
      sessionStorage.setItem('mintoo_location_confirmed', '1'); sessionStorage.setItem('mintoo_yellapur_choice', 'food');
      localStorage.setItem('delivery-location-storage', JSON.stringify(l));
      let touched = false;
      window.addEventListener('touchend', () => { touched = true; }, true);
      const play = HTMLMediaElement.prototype.play;
      HTMLMediaElement.prototype.play = function () { return touched ? play.call(this) : Promise.reject(new DOMException('refused', 'NotAllowedError')); };
    }, location);
    const page = await ctx.newPage();
    await page.goto(URL + (process.env.QUERY || ''), { waitUntil: 'domcontentloaded' });
    await page.waitForSelector('.home-top video', { timeout: 20000 }).catch(() => {});
    await page.waitForTimeout(800);
    const time = () => page.evaluate(() => document.querySelector('.home-top video')?.currentTime ?? -1);
    check(await time() === 0, 'battery saver: the phone refuses the video at first');
    await page.touchscreen.tap(180, 560);
    await page.waitForFunction(() => (document.querySelector('.home-top video')?.currentTime || 0) > 0.3, null, { timeout: 8000 }).catch(() => {});
    check(await time() > 0.3, 'battery saver: the video starts on the first touch');
    await ctx.close();
  }
  await browser.close();
  console.log(bad ? `${bad} failed` : 'All passed');
  process.exit(bad ? 1 : 0);
})();
