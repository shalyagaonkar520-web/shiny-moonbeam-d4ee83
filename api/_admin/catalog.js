// GET /api/admin/catalog -- what the Super Admin has published for customers.
//
// The storefront (website and the Play Store app, which is the same website)
// reads this once per open. It is public: everything in it is already shown
// to customers, and it carries no secrets.
//
// It reads Firestore through the public REST API, so it needs no admin key,
// and the response is cached at Vercel's edge. Firestore reads therefore
// depend on how often the cache refreshes (every 10 minutes at most), not on
// how many customers open the app. That keeps the free quota safe.
//
//   banners, announcements, homeSections  -> always included (active + in date)
//   menuItems                             -> only when system/storefront has
//                                            liveMenu === true. Off by default
//                                            so a price typed into the panel
//                                            never changes what customers pay
//                                            until the owner switches it on.

const PROJECT = process.env.FIREBASE_PROJECT_ID || 'momsmagic-d131a';
const BASE = `https://firestore.googleapis.com/v1/projects/${PROJECT}/databases/(default)/documents`;

/** One Firestore REST value -> plain JS. */
export function fromValue(v) {
  if (!v || typeof v !== 'object') return null;
  if ('stringValue' in v) return v.stringValue;
  if ('integerValue' in v) return Number(v.integerValue);
  if ('doubleValue' in v) return Number(v.doubleValue);
  if ('booleanValue' in v) return v.booleanValue;
  if ('timestampValue' in v) return v.timestampValue;
  if ('nullValue' in v) return null;
  if ('arrayValue' in v) return (v.arrayValue.values || []).map(fromValue);
  if ('mapValue' in v) return fromFields(v.mapValue.fields || {});
  return null;
}

export function fromFields(fields) {
  const out = {};
  for (const k of Object.keys(fields || {})) out[k] = fromValue(fields[k]);
  return out;
}

const idOf = (doc) => String(doc.name || '').split('/').pop();

export async function list(collection, fields = []) {
  const docs = [];
  let pageToken = '';
  for (let page = 0; page < 8; page++) {
    const qs = new URLSearchParams({ pageSize: '300' });
    if (pageToken) qs.set('pageToken', pageToken);
    const mask = fields.map((f) => `mask.fieldPaths=${encodeURIComponent(f)}`).join('&');
    const r = await fetch(`${BASE}/${collection}?${qs}${mask ? `&${mask}` : ''}`);
    if (r.status === 404 || r.status === 403) return null; // not readable: leave it out
    if (!r.ok) throw new Error(`firestore ${collection} ${r.status}`);
    const j = await r.json();
    for (const d of j.documents || []) docs.push({ id: idOf(d), ...fromFields(d.fields) });
    if (!j.nextPageToken) break;
    pageToken = j.nextPageToken;
  }
  return docs;
}

export async function getDoc(path) {
  const r = await fetch(`${BASE}/${path}`);
  if (!r.ok) return {};
  const j = await r.json();
  return fromFields(j.fields || {});
}

const asTime = (v) => {
  if (!v) return null;
  const t = new Date(v).getTime();
  return Number.isFinite(t) ? t : null;
};

/** active, and inside its start/end window. */
export function isLive(doc, now = Date.now()) {
  if (doc.active === false) return false;
  const start = asTime(doc.startAt);
  const end = asTime(doc.endAt);
  if (start !== null && now < start) return false;
  if (end !== null && now > end) return false;
  return true;
}

const str = (v, max = 300) => (typeof v === 'string' ? v.slice(0, max) : '');
const bySort = (a, b) => (Number(a.sortOrder) || 0) - (Number(b.sortOrder) || 0);

/** Only http(s) images and links the storefront can open safely. */
export const safeUrl = (u) => (typeof u === 'string' && /^https:\/\//i.test(u) ? u.slice(0, 600) : '');

export function shapeBanner(b) {
  return {
    id: b.id,
    title: str(b.title, 120),
    subtitle: str(b.subtitle, 200),
    image: safeUrl(b.image),
    link: str(b.link, 600),
    cityIds: Array.isArray(b.cityIds) ? b.cityIds.filter((x) => typeof x === 'string').slice(0, 20) : [],
  };
}

/** The video block at the top of the home page (a banner saved with kind "hero"). */
export function shapeHero(b) {
  const video = typeof b.video === 'string' && /^builtin:[a-z]{2,20}$/.test(b.video) ? b.video : safeUrl(b.video);
  return {
    id: b.id,
    title: str(b.smallTitle, 40),
    tiles: str(b.title, 60),
    subtitle: str(b.subtitle, 120),
    button: str(b.button, 24),
    link: str(b.link, 600),
    video,
    image: safeUrl(b.image),
    plates: b.plates !== false,
    cityIds: Array.isArray(b.cityIds) ? b.cityIds.filter((x) => typeof x === 'string').slice(0, 20) : [],
  };
}

export function shapeAnnouncement(a) {
  return {
    id: a.id,
    title: str(a.title, 120),
    message: str(a.subtitle || a.message, 400),
    tone: ['info', 'warning', 'success'].includes(a.tone) ? a.tone : 'info',
  };
}

const num = (v) => (typeof v === 'number' && Number.isFinite(v) ? v : undefined);

export function shapeItem(m) {
  const out = {
    id: m.id,
    hotelId: str(m.hotelId, 80),
    name: str(m.name, 120),
    price: num(m.price),
    salePrice: num(m.salePrice),
    image: safeUrl(m.image),
    description: str(m.description, 300),
    category: str(m.category, 80),
    isVeg: typeof m.isVeg === 'boolean' ? m.isVeg : undefined,
    available: m.available === false ? false : undefined,
    soldOut: m.soldOut === true ? true : undefined,
    // Only a price the owner actually typed into the panel overrides the
    // built-in menu; the rest of the dish stays as it is.
    priced: !!m.priceUpdatedAt,
  };
  for (const k of Object.keys(out)) if (out[k] === undefined || out[k] === '') delete out[k];
  return out;
}

export async function buildCatalog(read = { list, getDoc }, now = Date.now()) {
  const settings = await read.getDoc('system/storefront');
  const liveMenu = settings.liveMenu === true;
  const [banners, announcements, sections, items] = await Promise.all([
    read.list('banners'),
    read.list('announcements'),
    read.list('homeSections'),
    liveMenu
      ? read.list('menuItems', ['hotelId', 'name', 'price', 'salePrice', 'image', 'description', 'category', 'isVeg', 'available', 'soldOut', 'priceUpdatedAt'])
      : Promise.resolve(null),
  ]);
  return {
    v: 1,
    at: now,
    liveMenu,
    banners: (banners || []).filter((b) => b.kind !== 'hero' && isLive(b, now)).sort(bySort).slice(0, 12).map(shapeBanner),
    heroes: (banners || []).filter((b) => b.kind === 'hero' && isLive(b, now)).sort(bySort).slice(0, 3).map(shapeHero),
    announcements: (announcements || []).filter((a) => isLive(a, now)).sort(bySort).slice(0, 3).map(shapeAnnouncement),
    sections: (sections || []).filter((s) => isLive(s, now)).sort(bySort).slice(0, 12).map((s) => ({
      id: s.id,
      title: str(s.title, 120),
      kind: str(s.kind, 20),
      refIds: Array.isArray(s.refIds) ? s.refIds.filter((x) => typeof x === 'string').slice(0, 30) : [],
    })),
    items: (items || []).filter((m) => m.name).map(shapeItem),
  };
}

export default async function handler(req, res) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  if (req.method === 'OPTIONS') return res.status(204).end();
  if (req.method !== 'GET') return res.status(405).json({ error: 'Use GET.' });
  try {
    const body = await buildCatalog();
    res.setHeader('Cache-Control', 'public, s-maxage=600, stale-while-revalidate=3600');
    return res.status(200).json(body);
  } catch (e) {
    // Customers must never be blocked by this: the app keeps its built-in menu.
    res.setHeader('Cache-Control', 'public, s-maxage=30');
    return res.status(200).json({ v: 1, at: Date.now(), liveMenu: false, banners: [], heroes: [], announcements: [], sections: [], items: [], error: 'unavailable' });
  }
}
