// The video at the top of the home page.
//
// What the owner publishes in the panel (Home content > Top video) always
// wins. When nothing is published for today, the festival calendar below picks
// one by date (India time), and on an ordinary day the food video plays.
//
// To look at any of them on a computer: add ?hero=holi (any id below) to the
// address.

export interface Hero {
  id: string;
  /** Small line above the tiles, e.g. HELLO. */
  title: string;
  /** Drawn as flip tiles, one letter each. Long text becomes a plain heading. */
  tiles: string;
  /** {from} becomes the lowest dish price on sale right now. */
  subtitle: string;
  button: string;
  /** "", "category:<id>", "restaurant:<id>" or "url:https://..." */
  link: string;
  /** "builtin:<name>" or an https .mp4 address. */
  video: string;
  /** Photo shown before the video plays. Empty: the built-in video's own. */
  image: string;
  /** Food plates at the two sides. */
  plates: boolean;
  cityIds?: string[];
}

/** Ready-made clips in public/videos (each has a .mp4 and a .webp). Keep in step with the panel's list. */
export const HERO_VIDEOS = ['dishes', 'burger', 'grill', 'fireworks', 'thali', 'lamps', 'colours', 'flag', 'christmas', 'birthday', 'rain'];

interface Festival extends Omit<Hero, 'image' | 'plates'> {
  /** First and last day, India time. MM-DD repeats every year; YYYY-MM-DD is one year only. */
  from: string;
  to: string;
}

const from = 'Dishes starting at ₹{from}';

// Festivals that follow the moon move every year, so those carry 2027 dates.
// Later years: publish them from the panel, or add a line here.
export const FESTIVALS: Festival[] = [
  { id: 'new-year', from: '12-31', to: '01-07', title: 'Hello', tiles: '{year}', subtitle: from, button: 'Order now', link: '', video: 'builtin:fireworks' },
  { id: 'sankranti', from: '2027-01-13', to: '2027-01-15', title: 'Happy', tiles: 'Sankranti', subtitle: from, button: 'Order now', link: '', video: 'builtin:thali' },
  { id: 'republic-day', from: '01-25', to: '01-26', title: 'Happy', tiles: 'Republic Day', subtitle: from, button: 'Order now', link: '', video: 'builtin:flag' },
  { id: 'eid', from: '2027-03-09', to: '2027-03-11', title: 'Eid', tiles: 'Mubarak', subtitle: 'Biryani and kababs for the family', button: 'Order biryani', link: 'category:biryani', video: 'builtin:lamps' },
  { id: 'holi', from: '2027-03-21', to: '2027-03-23', title: 'Happy', tiles: 'Holi', subtitle: from, button: 'Order now', link: '', video: 'builtin:colours' },
  { id: 'ugadi', from: '2027-04-06', to: '2027-04-07', title: 'Happy', tiles: 'Ugadi', subtitle: from, button: 'Order now', link: '', video: 'builtin:thali' },
  { id: 'independence-day', from: '08-14', to: '08-15', title: 'Happy', tiles: 'Independence Day', subtitle: from, button: 'Order now', link: '', video: 'builtin:flag' },
  { id: 'ganesh', from: '2027-09-03', to: '2027-09-06', title: 'Happy', tiles: 'Ganesh Chaturthi', subtitle: from, button: 'Order now', link: '', video: 'builtin:thali' },
  { id: 'dasara', from: '2027-10-08', to: '2027-10-10', title: 'Happy', tiles: 'Dasara', subtitle: from, button: 'Order now', link: '', video: 'builtin:lamps' },
  { id: 'diwali', from: '2027-10-27', to: '2027-10-31', title: 'Happy', tiles: 'Diwali', subtitle: from, button: 'Order now', link: '', video: 'builtin:thali' },
  { id: 'rajyotsava', from: '11-01', to: '11-01', title: 'Kannada', tiles: 'Rajyotsava', subtitle: from, button: 'Order now', link: '', video: 'builtin:lamps' },
  { id: 'christmas', from: '12-24', to: '12-26', title: 'Merry', tiles: 'Christmas', subtitle: from, button: 'Order now', link: '', video: 'builtin:christmas' },
];

export const EVERYDAY_HERO: Hero = {
  id: 'everyday', title: 'Hungry?', tiles: 'Minto', subtitle: from, button: 'Order now', link: '', video: 'builtin:dishes', image: '', plates: true,
};

/** YYYY-MM-DD in India. */
export function istDay(now: number): string {
  return new Date(now + 5.5 * 3600 * 1000).toISOString().slice(0, 10);
}

function onToday(f: Festival, day: string): boolean {
  if (f.from.length === 10) return day >= f.from && day <= f.to;
  const md = day.slice(5);
  // A window such as 31 Dec to 7 Jan runs across the new year.
  return f.from <= f.to ? md >= f.from && md <= f.to : md >= f.from || md <= f.to;
}

function toHero(f: Festival, day: string): Hero {
  // On 31 December the greeting is already for the year that starts tomorrow.
  const year = Number(day.slice(0, 4)) + (day.slice(5, 7) === '12' ? 1 : 0);
  const { from: _from, to: _to, ...rest } = f;
  return { ...rest, tiles: f.tiles.replace('{year}', String(year)), image: '', plates: true };
}

export function builtInHero(now: number): Hero {
  const day = istDay(now);
  const f = FESTIVALS.find((x) => onToday(x, day));
  return f ? toHero(f, day) : EVERYDAY_HERO;
}

export function pickHero(published: Hero[] | undefined, now: number, preview = ''): Hero {
  if (preview) {
    const f = FESTIVALS.find((x) => x.id === preview);
    if (f) return toHero(f, istDay(now));
    if (preview === EVERYDAY_HERO.id) return EVERYDAY_HERO;
  }
  return published?.[0] || builtInHero(now);
}

/** Clips filmed against black: laid over the pink as light, so they glow pink instead of dark red. */
const ON_BLACK = ['fireworks', 'colours', 'birthday', 'lamps'];

export function heroMedia(hero: Hero): { video: string; poster: string; glow?: boolean } {
  const name = hero.video.startsWith('builtin:') ? hero.video.slice(8) : '';
  if (name && HERO_VIDEOS.includes(name)) {
    return { video: `/videos/${name}.mp4`, poster: hero.image || `/videos/${name}.webp`, glow: !hero.image && ON_BLACK.includes(name) };
  }
  const own = /^https:\/\//.test(hero.video) ? hero.video : '';
  // A published photo without a video is fine; with neither, play the food video.
  if (!own && !hero.image) return { video: '/videos/dishes.mp4', poster: '/videos/dishes.webp' };
  return { video: own, poster: hero.image };
}
