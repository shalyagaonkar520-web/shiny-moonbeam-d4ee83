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
    // Dishes slide in from both sides, then rest in place.
    const slide = await page.evaluate(async () => {
      const strips = [...document.querySelectorAll('main .home-strip')].slice(0, 6);
      const seen = new Set();
      for (const s of strips) {
        s.scrollIntoView({ block: 'center', behavior: 'instant' });
        for (let i = 0; i < 12; i++) {
          await new Promise((r) => requestAnimationFrame(r));
          for (const t of strips) { const x = new DOMMatrix(getComputedStyle(t.parentElement).transform).m41; if (x > 5) seen.add('right'); if (x < -5) seen.add('left'); }
        }
      }
      await new Promise((r) => setTimeout(r, 1400));
      const stuck = strips.some((t) => t.scrollLeft > 0 || getComputedStyle(t.parentElement).opacity !== '1' || getComputedStyle(t.parentElement).transform !== 'none');
      return { sides: [...seen].sort().join(), stuck, over: document.documentElement.scrollWidth - document.documentElement.clientWidth };
    });
    check(slide.sides === 'left,right' && !slide.stuck && slide.over <= 0, `${tag}: dishes slide in from left and right ${JSON.stringify(slide)}`);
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
    if (width < 500) {
      const fit = await page.evaluate(() => [...document.querySelectorAll('.home-strip.home-row')].map((l) => { const b = l.parentElement.getBoundingClientRect(); l.scrollLeft = 0; return [...l.children].filter((c) => c.getBoundingClientRect().right <= b.right + 1).length - Math.min(3, l.children.length); }));
      check(fit.length > 10 && fit.every((n) => n === 0), `${tag}: every line shows three dishes (${fit.length} lines)`);
    }
    await page.evaluate(() => window.scrollTo({ top: 0, behavior: 'instant' }));
    for (const [name, mark] of [['Non-veg', 'Non-veg'], ['Veg', 'Veg']]) {
      await page.locator('.home-bar').getByRole('button', { name, exact: true }).click();
      await page.waitForTimeout(250);
      const marks = await page.evaluate(() => [...new Set([...document.querySelectorAll('main article [role="img"][aria-label$="eg"]')].map((e) => e.getAttribute('aria-label')))]);
      check(marks.length === 0 || (marks.length === 1 && marks[0] === mark), `${tag}: ${name} shows only ${name} dishes ${marks}`);
    }
    await page.locator('.home-bar').getByRole('button', { name: 'Veg', exact: true }).click();
    for (const cap of [99, 149, 299]) {
      await page.locator('.home-bar').getByRole('button', { name: `Under ₹${cap}`, exact: true }).click();
      await page.waitForTimeout(250);
      const top = await page.evaluate(() => Math.max(0, ...[...document.querySelectorAll('main article p')].map((p) => Number(p.textContent.match(/^₹(\d+)/)?.[1] || 0))));
      check(top <= cap, `${tag}: Under ₹${cap} shows nothing dearer (${top})`);
      if (SHOTS && cap === 99) await page.screenshot({ path: `${SHOTS}/cap-${width}.png` });
    }
    await page.locator('.home-bar').getByRole('button', { name: 'Under ₹299', exact: true }).click();
    const bar = await page.evaluate(async () => {
      window.scrollTo({ top: 1800, behavior: 'instant' });
      await new Promise((r) => setTimeout(r, 500));
      const b = document.querySelector('.home-bar').getBoundingClientRect(), n = document.querySelector('.home-names').getBoundingClientRect();
      return { top: n.top, gap: Math.round(b.top - n.bottom), photos: document.querySelectorAll('.home-bar img').length, names: getComputedStyle(document.querySelector('.home-names')).opacity, share: (b.bottom - n.top) / innerHeight, hotels: document.querySelectorAll('[data-hotel-card]').length };
    });
    check(bar.top === 0 && bar.gap === 0 && bar.photos === 0 && bar.names === '1' && bar.share < 0.2, `${tag}: names and filters stay on top, without photos ${JSON.stringify(bar)}`);
    // A category opens its own page with every dish: cheapest first, combos last.
    const before = await page.evaluate(() => scrollY);
    await page.locator('.home-names').getByRole('button', { name: 'Biryani', exact: true }).click();
    await page.waitForSelector('.category-page', { timeout: 6000 }).catch(() => {});
    await page.waitForTimeout(500);
    const readPage = async () => {
      for (let n = 0; n < 12 && await page.getByRole('button', { name: /^Show more dishes/ }).count(); n++) { await page.getByRole('button', { name: /^Show more dishes/ }).evaluate((b) => b.click()).catch(() => {}); await page.waitForTimeout(100); }
      return page.evaluate(() => ({
        path: location.pathname, h1: document.querySelector('h1')?.textContent, said: Number(document.querySelector('.category-page main').textContent.match(/(\d+) dish/)?.[1]),
        over: document.documentElement.scrollWidth - document.documentElement.clientWidth,
        small: [...document.querySelectorAll('.category-page button')].filter((b) => { const r = b.getBoundingClientRect(); return r.width && (r.height < 40 || r.width < 40); }).length,
        list: [...document.querySelectorAll('.category-page article')].map((a) => ({ combo: !!a.querySelector('button[aria-label*="Combo: "]'), price: Number(a.querySelector('p').textContent.match(/₹(\d+)/)[1]) })),
      }));
    };
    const top0 = await page.evaluate(() => scrollY);
    if (SHOTS) await page.screenshot({ path: `${SHOTS}/cat-${width}.png` });
    const bir = await readPage();
    const plain = bir.list.filter((d) => !d.combo);
    check(bir.path === '/category/biryani' && bir.h1 === 'Biryani' && top0 === 0 && bir.over <= 0 && !bir.small, `${tag}: Biryani opens its own page, from the top ${JSON.stringify({ ...bir, list: bir.list.length, top0 })}`);
    check(plain.length > 0 && bir.list.length === bir.said && plain.every((d, i) => !i || d.price >= plain[i - 1].price) && bir.list.slice(0, plain.length).every((d) => !d.combo), `${tag}: every dish is listed, cheapest first, combos last (${plain.length} from ₹${plain[0]?.price}, ${bir.list.length - plain.length} combos)`);
    await page.locator('.category-page main').getByRole('button', { name: 'Combos', exact: true }).click();
    await page.waitForTimeout(250);
    const off = await readPage();
    check(off.list.length > 0 && off.list.every((d) => d.combo) && off.list.length === bir.list.length - plain.length, `${tag}: Combos filter keeps only the biryani combos (${off.list.length})`);
    for (const [name, id] of width < 800 ? [['South Indian', 'south_indian'], ['Combos', 'combos'], ['All', 'all']] : [['Chinese', 'chinese']]) {
      await page.locator('.category-page header').getByRole('button', { name, exact: true }).click();
      await page.waitForFunction((want) => location.pathname === want && document.querySelectorAll('.category-page').length === 1, `/category/${id}`, { timeout: 5000 }).catch(() => {});
      await page.waitForTimeout(450);
      const p = await readPage();
      if (id !== 'all') { const m = p.list.filter((d) => !d.combo || id === 'combos'); check(m.every((d, i) => !i || d.price >= m[i - 1].price), `${tag}: ${name} page starts with the cheapest (₹${m[0]?.price})`); }
      check(p.path === `/category/${id}` && p.list.length > 0 && p.list.length === p.said && p.over <= 0, `${tag}: ${name} page lists all ${p.said} dishes`);
    }
    await page.evaluate(() => window.scrollTo({ top: 0, behavior: 'instant' }));
    await page.getByRole('button', { name: 'Back', exact: true }).click();
    await page.waitForSelector('.home-bar', { timeout: 6000 }).catch(() => {});
    await page.waitForTimeout(900);
    const back = await page.evaluate(() => ({ path: location.pathname, y: scrollY }));
    check(back.path === '/' && Math.abs(back.y - before) < 400, `${tag}: Back returns home to the same place ${JSON.stringify({ ...back, before })}`);
    await page.evaluate(() => window.scrollTo({ top: 0, behavior: 'instant' }));
    await page.waitForTimeout(300);
    const icons = await page.evaluate(() => { const r = [...document.querySelectorAll('.hotel-icon')]; const b = document.querySelector('.home-bar').getBoundingClientRect(); return { count: r.length, below: r[0]?.getBoundingClientRect().top - b.bottom, broken: r.filter((x) => { const i = x.querySelector('img'); return i.complete && !i.naturalWidth; }).length, namesHidden: getComputedStyle(document.querySelector('.home-names')).visibility, quickOver: innerWidth < 768 && getComputedStyle(document.querySelector('button[aria-label="Quick Order"]')).visibility !== 'hidden' }; });
    check(icons.count === 10 && icons.below >= 0 && icons.below < 90 && !icons.broken && !icons.quickOver && icons.namesHidden === 'hidden', `${tag}: round hotel icons sit just below the filters ${JSON.stringify(icons)}`);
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
