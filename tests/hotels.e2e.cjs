// Every hotel page on a phone and a laptop: one solid bar on top, category tabs
// that land on their category, lines that scroll on their own, Veg / Non-veg,
// search, and a dish that reaches the cart with the server's own id and price.
// Needs the site running: npx vite --port 5173, then: node tests/hotels.e2e.cjs
const { chromium } = require('playwright');
const catalog = require('../api/_catalog.json');
const URL = process.env.BASE || 'http://localhost:5173';
const SHOTS = process.env.SHOTS;
const SIZES = (process.env.SIZES || '360x740,1366x768').split(',').map((s) => s.split('x').map(Number));
const PAGES = (process.env.PAGES || 'al-amin,mumtaz,sankalpa,malabar,coastal-crown,chetana,alameen-veg-cafe,moidin-vadapav,moms-magic-kitchen,dev-bakery').split(',');
let bad = 0;
const check = (ok, what) => { if (!ok) bad++; console.log(`${ok ? 'PASS' : 'FAIL'}  ${what}`); };
const location = { state: { deliveryLocation: { lat: 14.9621, lng: 74.7097, address: 'Main Road, Yellapur, Karnataka', distance: 1, isValid: true } }, version: 0 };

(async () => {
  const browser = await chromium.launch({ channel: process.env.CHANNEL || 'chrome' });
  await Promise.all(SIZES.map(async ([width, height]) => {
    const ctx = await browser.newContext({ viewport: { width, height }, isMobile: width < 800, hasTouch: width < 800 });
    await ctx.addInitScript((l) => {
      sessionStorage.setItem('mintoo_location_confirmed', '1'); sessionStorage.setItem('mintoo_yellapur_choice', 'food');
      localStorage.setItem('delivery-location-storage', JSON.stringify(l));
    }, location);
    const page = await ctx.newPage();
    // SLOW=6 behaves like a cheap phone.
    if (process.env.SLOW) await (await ctx.newCDPSession(page)).send('Emulation.setCPUThrottlingRate', { rate: Number(process.env.SLOW) });
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    for (const slug of PAGES) {
      const tag = `${slug} ${width}px`;
      await page.goto(`${URL}/hotel-${slug}`, { waitUntil: 'domcontentloaded' });
      await page.waitForSelector('header h1', { timeout: 30000 });
      await page.waitForTimeout(900);
      if (SHOTS) await page.screenshot({ path: `${SHOTS}/h-${slug}-${width}.png` });
      const m = await page.evaluate(() => {
        const bar = getComputedStyle(document.querySelector('header')).backgroundColor;
        const small = [...document.querySelectorAll('header button, main button')].filter((b) => { const r = b.getBoundingClientRect(); return r.width && (r.height < 40 || r.width < 40); }).map((b) => b.getAttribute('aria-label') || b.textContent);
        const cover = document.querySelector('main img');
        return { over: document.documentElement.scrollWidth - document.documentElement.clientWidth, bar, small, cover: cover && cover.naturalWidth, stuck: [...document.querySelectorAll('main *')].filter((e) => e.tagName !== 'HEADER' && getComputedStyle(e).position === 'sticky').length };
      });
      check(m.over <= 0 && m.bar === 'rgb(225, 29, 72)' && m.stuck === 0 && m.cover > 600 && !m.small.length, `${tag}: clean top bar, picture, no sideways scroll ${JSON.stringify(m)}`);

      const tabs = page.locator('nav[aria-label="Menu categories"] button');
      const n = await tabs.count();
      if (n > 1) {
        const want = (await tabs.nth(n - 2).innerText()).trim();
        await tabs.nth(n - 2).click();
        await page.waitForFunction((t) => {
          const gap = [...document.querySelectorAll('main h2')].find((e) => e.textContent === t).getBoundingClientRect().top - document.querySelector('header').getBoundingClientRect().bottom;
          return (gap >= 0 && gap < 60) || scrollY + innerHeight >= document.documentElement.scrollHeight - 4;
        }, want, { timeout: 6000 }).catch(() => {});
        await page.waitForTimeout(500);
        const at = await page.evaluate((t) => {
          const h = [...document.querySelectorAll('main h2')].find((e) => e.textContent === t).getBoundingClientRect();
          return { gap: Math.round(h.top - document.querySelector('header').getBoundingClientRect().bottom), lit: document.querySelector('nav [aria-current="true"]')?.textContent };
        }, want);
        const end = await page.evaluate(() => scrollY + innerHeight >= document.documentElement.scrollHeight - 4);
        check(at.gap >= 0 && (end || (at.gap < 60 && at.lit === want)), `${tag}: the "${want}" tab lands below the bar ${JSON.stringify(at)}`);
        if (SHOTS) await page.screenshot({ path: `${SHOTS}/j-${slug}-${width}.png` });
        await page.evaluate(() => scrollTo({ top: 0, behavior: 'instant' }));
      }
      // Cheapest first, combo offers last, three dishes to a line on a phone.
      const order = await page.evaluate(() => [...document.querySelectorAll('[data-menu-section]')].map((sec) => {
        const strips = [...sec.querySelectorAll('.home-strip, .dish-grid')].map((t) => [...t.children].map((a) => Number(a.querySelector('p').textContent.match(/₹(\d+)/)[1])));
        const line = sec.querySelector('.home-strip, .dish-grid'); const box = line.parentElement.getBoundingClientRect();
        return { title: sec.dataset.menuSection, strips, min: Math.min(...strips.flat()), fit: [...line.children].filter((a) => { const r = a.getBoundingClientRect(); return r.top < line.children[0].getBoundingClientRect().top + 5 && r.right <= box.right + 1; }).length, n: line.children.length };
      }));
      const meals = order.filter((o) => o.title !== 'Combos'), at = order.findIndex((o) => o.title === 'Combos');
      const up = (a) => a.every((x, i) => !i || x >= a[i - 1]);
      check(up(meals.map((o) => o.min)) && order.every((o) => o.strips.every(up) && o.strips[0][0] === o.min) && (at < 0 || at === order.length - 1), `${tag}: cheapest first, combos last (${order.map((o) => `${o.title} ₹${o.min}`).join(', ').slice(0, 160)})`);
      if (width < 800) check(order.every((o) => o.fit === Math.min(3, o.n)), `${tag}: three dishes to a line ${JSON.stringify(order.map((o) => o.fit))}`);
      const combosChip = page.getByRole('group', { name: 'Filter dishes' }).getByRole('button', { name: 'Combos', exact: true });
      if (at >= 0 && order.length > 1) {
        await combosChip.click(); await page.waitForTimeout(150);
        const only = await page.evaluate(() => [...document.querySelectorAll('main article button[aria-label^="Add "]')].map((b) => b.ariaLabel));
        check(only.length > 0 && only.every((n) => n.startsWith('Add Combo: ')), `${tag}: Combos button shows only combos (${only.length})`);
        await combosChip.click();
      } else check(await combosChip.count() === 0, `${tag}: no Combos button where there are none`);
      for (const name of ['Non-veg', 'Veg']) {
        const b = page.locator('main').getByRole('button', { name, exact: true });
        if (!(await b.count())) continue;
        await b.click();
        await page.waitForTimeout(150);
        const marks = await page.evaluate(() => [...new Set([...document.querySelectorAll('main article [role="img"][aria-label$="eg"]')].map((e) => e.getAttribute('aria-label')))]);
        check(marks.length === 1 && marks[0] === name, `${tag}: ${name} button`);
        await b.click();
      }
      await page.locator('main').getByRole('button', { name: 'Under ₹99', exact: true }).click();
      await page.waitForTimeout(150);
      const top = await page.evaluate(() => Math.max(0, ...[...document.querySelectorAll('main article p')].map((p) => Number(p.textContent.match(/^₹(\d+)/)?.[1] || 0))));
      check(top <= 99, `${tag}: Under ₹99 shows nothing dearer (${top})`);
      await page.locator('main').getByRole('button', { name: 'Under ₹99', exact: true }).click();
      // The dish must reach the cart with the id and price the server knows.
      const add = page.locator('main article button[aria-label^="Add "]').first();
      if (!(await add.count())) { console.log(`SKIP  ${tag}: no dish on sale`); continue; }
      const dish = (await add.getAttribute('aria-label')).slice(4);
      const waiting = /Opens at|Not taking/.test(await page.locator('main [role="status"]').first().innerText());
      await add.evaluate((b) => b.scrollIntoView({ block: 'center', behavior: 'instant' }));
      // Tap once the line has finished sliding in, as a person would.
      await add.evaluate(async (b) => { await new Promise((r) => setTimeout(r, 200)); const line = b.closest('.home-strip')?.parentElement; await Promise.all((line?.getAnimations() || []).map((m) => m.finished)); });
      await add.click();
      await page.waitForTimeout(350);
      const counter = await page.locator(`main button[aria-label="Increase ${dish}"]`).count();
      if (waiting) check(counter === 0, `${tag}: closed, so the dish is not added`);
      else {
        check(counter > 0, `${tag}: adding a dish shows the counter`);
        const line = await page.evaluate((d) => { for (const k of Object.keys(localStorage)) { try { const i = JSON.parse(localStorage[k])?.state?.items; const f = Array.isArray(i) && i.find((x) => x.name === d); if (f) return f; } catch {} } return null; }, dish);
        if (line) {
          check(catalog[line.id]?.price === line.price, `${tag}: cart id ${line.id} and price match the server`);
          if (slug === 'moidin-vadapav') check(line.quantity === (line.id.startsWith('moidin-mirchi-bajji-plate') ? 1 : 2), `${tag}: minimum quantity (${line.quantity})`);
          check(!('note' in line) && !('hotelName' in line), `${tag}: only cart fields in the cart`);
        } else check(false, `${tag}: dish found in the saved cart`);
      }
    }
    check(!errors.length, `${width}px: no script errors ${errors[0] || ''}`);
    await ctx.close();
  }));
  await browser.close();
  console.log(bad ? `${bad} failed` : 'All passed');
  process.exit(bad ? 1 : 0);
})();
