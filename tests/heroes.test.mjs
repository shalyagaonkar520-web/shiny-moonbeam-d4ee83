// The top video: right festival on the right day (India time), owner's choice first.
import assert from 'node:assert';
import { existsSync, statSync } from 'node:fs';
import { builtInHero, pickHero, heroMedia, FESTIVALS, HERO_VIDEOS, EVERYDAY_HERO } from '../src/data/heroes.ts';
import { buildCatalog } from '../api/_admin/catalog.js';

const at = (s) => new Date(`${s}+05:30`).getTime();
const on = (s) => builtInHero(at(s)).id;

assert.equal(on('2026-12-30T23:59:59'), 'everyday');
assert.equal(on('2026-12-31T00:00:00'), 'new-year');
assert.equal(builtInHero(at('2026-12-31T12:00:00')).tiles, '2027');
assert.equal(builtInHero(at('2027-01-01T12:00:00')).tiles, '2027');
assert.equal(on('2027-01-07T23:59:59'), 'new-year');
assert.equal(on('2027-01-08T00:00:00'), 'everyday');
assert.equal(on('2027-01-26T10:00:00'), 'republic-day');
assert.equal(on('2027-03-22T10:00:00'), 'holi');
assert.equal(on('2028-03-22T10:00:00'), 'everyday', 'moon festivals do not repeat on the same date');
assert.equal(on('2027-10-29T10:00:00'), 'diwali');
assert.equal(on('2027-11-01T10:00:00'), 'rajyotsava');
assert.equal(on('2027-12-25T10:00:00'), 'christmas');
assert.equal(builtInHero(at('2027-12-31T12:00:00')).tiles, '2028');

for (const v of HERO_VIDEOS) for (const ext of ['mp4', 'webp']) assert(existsSync(`public/videos/${v}.${ext}`), `${v}.${ext} missing`);
for (const v of HERO_VIDEOS) assert(statSync(`public/videos/${v}.mp4`).size < 1.3e6, `${v} is too heavy for phones`);
for (const f of FESTIVALS) assert(heroMedia({ ...EVERYDAY_HERO, ...f, image: '' }).video.startsWith('/videos/'));

const now = at('2027-03-22T10:00:00');
const docs = [
  { id: 'b', title: 'Old banner', image: 'https://x/y.jpg', active: true },
  { id: 'h2', kind: 'hero', title: 'Second', video: 'builtin:lamps', active: true, sortOrder: 2 },
  { id: 'h1', kind: 'hero', title: 'Mango Mela', smallTitle: 'Hello', video: 'https://cdn.x/a.mp4', active: true, sortOrder: 1, plates: false },
  { id: 'h3', kind: 'hero', title: 'Later', video: 'builtin:flag', active: true, startAt: '2027-04-01T00:00:00Z' },
  { id: 'h4', kind: 'hero', title: 'Bad', video: 'javascript:alert(1)', active: true, sortOrder: 3 },
];
const cat = await buildCatalog({ list: async (c) => (c === 'banners' ? docs : []), getDoc: async () => ({}) }, now);
assert.deepEqual(cat.banners.map((b) => b.id), ['b'], 'top videos are not shown as banners');
assert.deepEqual(cat.heroes.map((h) => h.id), ['h1', 'h2', 'h4']);
assert.equal(cat.heroes[2].video, '', 'unsafe addresses are dropped');
assert.equal(pickHero(cat.heroes, now).tiles, 'Mango Mela', "the owner's video beats the calendar");
assert.equal(pickHero([], now).id, 'holi');
assert.equal(pickHero(undefined, now).id, 'holi', 'catalog saved by an older version');
assert.equal(pickHero(cat.heroes, now, 'diwali').id, 'diwali', 'preview');
assert.equal(heroMedia(cat.heroes[2]).video, '/videos/dishes.mp4', 'never an empty block');
console.log('heroes: all passed');
