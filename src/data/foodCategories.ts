// The food categories of the home page and which dishes belong to each.
// Every dish on sale must be in at least one (tests/foodCategories.test.mjs),
// so no hotel's dishes are missing when a customer taps a category.

export const FOOD_CATEGORIES = [
  { id: 'combos', name: 'Combos', image: '/cut/lollipop.webp' },
  { id: 'chats', name: 'Chats', image: '/cut/panipuri.webp' },
  { id: 'biryani', name: 'Biryani', image: '/cut/biryani.webp' },
  { id: 'north_indian', name: 'North Indian', image: '/cut/dal.webp' },
  { id: 'south_indian', name: 'South Indian', image: '/cut/parota.webp' },
  { id: 'chinese', name: 'Chinese', image: '/cut/noodles.webp' },
  { id: 'rolls', name: 'Rolls', image: '/cut/shawarma.webp' },
  { id: 'cakes', name: 'Cakes', image: '/cut/cake.webp' },
  { id: 'drinks', name: 'Drinks', image: '/cut/drinks.webp' },
];

interface Dish { name: string; category?: string; price: number }

// Hotels spell it biryani and biriyani.
const BIRYANI = /bir[iy]*ani|kushka/;
const CHINESE = /fried rice|noodle|manchurian|chill[iy]\b|schezwan|momo|manchow|hot and sour/;
const SNACK = /pakoda|papad|finger chips|bhaji/;
const SOUTH = /parota|dosa|idli|\bvada\b|kori roti/;

export function inFoodCategory(id: string, dish: Dish): boolean {
  const name = dish.name.toLowerCase();
  const cat = (dish.category || '').toLowerCase();
  const combo = cat === 'combos';
  switch (id) {
    case 'combos': return combo;
    case 'chats': return cat === 'chats';
    case 'biryani': return cat.startsWith('biryani') || BIRYANI.test(name);
    case 'north_indian':
      if (combo) return /palak paneer|kaju masala/.test(name);
      return (/main course|gravy|tandoori|^roti$|^daal$|^mutton$/.test(cat) && !cat.startsWith('fish')) || /pula[ov]|khichdi/.test(name);
    case 'south_indian':
      if (combo || cat === 'fast food') return false;
      return /dosa|south indian|thali|coastal special|^fish/.test(cat) || SOUTH.test(name)
        || (cat === 'rice items' && !BIRYANI.test(name) && !CHINESE.test(name));
    case 'chinese':
      if (SNACK.test(name) && !combo) return false;
      return /starter|chinese|noodles|fried rice|rice special|soup/.test(cat) ? !/pula[ov]/.test(name) : CHINESE.test(name);
    case 'rolls': return ['fast food', 'burgers & rolls', 'snacks'].includes(cat) || SNACK.test(name) && !combo || /\broll\b|shawarma|burger|puffs/.test(name);
    case 'cakes': return /cake|party/.test(cat) || /\bcake\b/.test(name);
    case 'drinks': return cat === 'drinks' || /shake|\bcoke\b|mojito|cold coffee/.test(name);
    default: return true;
  }
}

/** 0 = the dish itself, 1 = an extra (balloons on the cakes page), 2 = a combo offer. */
const rank = (id: string, dish: Dish) => (id !== 'combos' && dish.category === 'Combos' ? 2 : id === 'cakes' && !/cake/i.test(dish.name) ? 1 : 0);

/** Cheapest first; extras after the dishes, combo offers last. */
export function byCategoryPrice(id: string) {
  return (a: Dish, b: Dish) => rank(id, a) - rank(id, b) || a.price - b.price;
}

/** The "From ₹.." on a card: the cheapest real dish, not a party cap. */
export function categoryFrom(id: string, dishes: Dish[]): number | null {
  const own = dishes.filter((d) => inFoodCategory(id, d) && rank(id, d) === 0);
  return own.length ? Math.min(...own.map((d) => d.price)) : null;
}
