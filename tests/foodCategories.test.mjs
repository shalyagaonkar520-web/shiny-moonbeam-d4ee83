// A category page must hold every dish of its kind, from every hotel.
import { build } from 'esbuild';
import { readFileSync } from 'node:fs';
const bundle = async (code) => {
  const out = await build({
    stdin: { contents: code, resolveDir: process.cwd(), loader: 'ts' },
    bundle: true, write: false, format: 'esm', platform: 'neutral', logLevel: 'silent',
    mainFields: ['module', 'main'], define: { 'import.meta.env': '{}' },
    loader: { '.webp': 'empty', '.png': 'empty', '.jpg': 'empty', '.svg': 'empty', '.css': 'empty' },
  });
  return import('data:text/javascript;base64,' + Buffer.from(out.outputFiles[0].text).toString('base64'));
};
const lib = await bundle(`
  export * from './src/data/foodCategories';
  export { PARTNER_HOTEL_PRODUCTS } from './src/data/partnerHotelItems';
  export { useMenuStore } from './src/store/menuStore';
`);
let failed = 0;
const check = (name, ok, extra = '') => { console.log(`${ok ? 'PASS' : 'FAIL'}  ${name} ${ok ? '' : extra}`); if (!ok) failed++; };
const all = [...lib.PARTNER_HOTEL_PRODUCTS, ...lib.useMenuStore.getState().menuItems];
const names = (id) => all.filter((d) => lib.inFoodCategory(id, d)).map((d) => d.name);

check('there are dishes to check', all.length > 200, String(all.length));
const lost = all.filter((d) => !lib.FOOD_CATEGORIES.some((c) => lib.inFoodCategory(c.id, d)));
check('every dish is in a category', lost.length === 0, lost.map((d) => `${d.name} [${d.category}]`).join(', '));
const spelled = all.filter((d) => /bir[iy]*ani/i.test(d.name));
check('Biryani has both spellings, from every hotel', spelled.length > 15 && spelled.every((d) => lib.inFoodCategory('biryani', d)));
for (const [id, want, not] of [
  ['south_indian', ['Masala Dosa', 'Idli (2 pcs)', 'South Thali', 'Neer Dosa', 'Lemon Rice'], ['Chicken Fried Rice', 'Butter Naan', 'Veg Biryani', 'Vada Pav']],
  ['north_indian', ['Chicken Handi', 'Palak Paneer', 'Butter Naan', 'Daal Tadka'], ['Dal Vada', 'Paneer Tikka Cheese Burger', 'Paneer Fried Rice', 'Masala Dosa']],
  ['chinese', ['Chicken Noodles', 'Gobi Manchurian', 'Chicken 65'], ['Onion Pakoda', 'Masala Papad', 'Veg Pulav']],
  ['rolls', ['Chicken Roll', 'Shawarma', 'Cheese Burger', 'Veg Puffs', 'Onion Pakoda'], ['Chicken Handi']],
  ['cakes', ['Red Velvet Cake', 'Party Cap'], ['Egg Puffs']],
  ['drinks', ['Coke 500ml', 'Cold Coffee'], ['Chicken Roll']],
]) {
  const has = names(id);
  check(`${id}: has its dishes`, want.every((n) => has.includes(n)), want.filter((n) => !has.includes(n)).join(', '));
  check(`${id}: nothing that belongs elsewhere`, not.every((n) => !has.includes(n)), not.filter((n) => has.includes(n)).join(', '));
}
for (const c of lib.FOOD_CATEGORIES) {
  const list = all.filter((d) => lib.inFoodCategory(c.id, d)).sort(lib.byCategoryPrice(c.id));
  const plain = list.filter((d) => d.category !== 'Combos');
  check(`${c.id}: combos come last (${list.length} dishes)`, c.id === 'combos' || list.slice(0, plain.length).every((d) => d.category !== 'Combos'));
}
check('a cake card never shows the price of a party cap', lib.categoryFrom('cakes', all) > 100, String(lib.categoryFrom('cakes', all)));
check('unit test is part of npm test', readFileSync('package.json', 'utf8').includes('foodCategories.test.mjs'));
console.log(failed ? `${failed} failed` : 'All passed');
process.exit(failed ? 1 : 0);
