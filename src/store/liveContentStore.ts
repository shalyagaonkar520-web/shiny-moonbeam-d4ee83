// What the Super Admin publishes for customers: banners, announcements, home
// sections and (when switched on) dish prices and photos.
//
// One cached request per app open (/api/admin/catalog is cached at the edge,
// so this costs no Firestore reads per customer). The last good copy is kept
// in localStorage and applied before the first screen draws, so the app is
// already up to date offline and never waits on the network.

import { create } from 'zustand';
import { applyLiveMenu, livePriceFor, type LiveItem } from '../lib/liveMenuApply';
import { useCartStore } from './cartStore';
import type { Hero } from '../data/heroes';

export interface LiveBanner { id: string; title: string; subtitle: string; image: string; link: string; cityIds: string[] }
export interface LiveAnnouncement { id: string; title: string; message: string; tone: 'info' | 'warning' | 'success' }
export interface LiveSection { id: string; title: string; kind: string; refIds: string[] }

interface Catalog {
  v: number;
  at: number;
  liveMenu: boolean;
  banners: LiveBanner[];
  /** Top video, newest choice first. Missing in copies saved by older versions. */
  heroes: Hero[];
  announcements: LiveAnnouncement[];
  sections: LiveSection[];
  items: LiveItem[];
}

const KEY = 'minto_live_catalog_v1';
const MAX_AGE_MS = 14 * 24 * 60 * 60 * 1000;

const EMPTY: Catalog = { v: 1, at: 0, liveMenu: false, banners: [], heroes: [], announcements: [], sections: [], items: [] };

function readCache(): Catalog {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return EMPTY;
    const c = JSON.parse(raw) as Catalog;
    if (!c || c.v !== 1 || Date.now() - (c.at || 0) > MAX_AGE_MS) return EMPTY;
    return { ...EMPTY, ...c };
  } catch {
    return EMPTY;
  }
}

interface LiveContentState {
  catalog: Catalog;
  /** Bumps when the menu data changed, so screens that read it redraw. */
  menuVersion: number;
  load: () => Promise<void>;
}

/** Re-price cart lines whose dish the owner has re-priced. */
function repriceCart(c: Catalog) {
  const cart = useCartStore.getState();
  let changed = false;
  const items = cart.items.map((line) => {
    const p = livePriceFor(c.items, c.liveMenu, line);
    if (p !== null && p !== line.price) {
      changed = true;
      return { ...line, price: p };
    }
    return line;
  });
  if (changed) {
    useCartStore.setState({ items, total: items.reduce((s, i) => s + i.price * i.quantity, 0) });
  }
}

const initial = readCache();
// Applied at module load, before anything renders.
applyLiveMenu(initial.items, initial.liveMenu);

export const useLiveContentStore = create<LiveContentState>((set, get) => ({
  catalog: initial,
  menuVersion: 0,

  load: async () => {
    try {
      const ctrl = new AbortController();
      const timer = setTimeout(() => ctrl.abort(), 8000);
      const r = await fetch('/api/admin/catalog', { signal: ctrl.signal });
      clearTimeout(timer);
      if (!r.ok) return;
      const next = (await r.json()) as Catalog;
      if (!next || next.v !== 1 || (next as any).error) return;
      const prev = get().catalog;
      const menuSame = JSON.stringify([prev.liveMenu, prev.items]) === JSON.stringify([next.liveMenu, next.items]);
      const same = menuSame && JSON.stringify([prev.banners, prev.heroes, prev.announcements, prev.sections]) === JSON.stringify([next.banners, next.heroes, next.announcements, next.sections]);
      if (same) return;
      try { localStorage.setItem(KEY, JSON.stringify(next)); } catch { /* storage full: still apply for this visit */ }
      if (!menuSame) applyLiveMenu(next.items, next.liveMenu);
      set({ catalog: next, menuVersion: menuSame ? get().menuVersion : get().menuVersion + 1 });
      if (!menuSame) repriceCart(next);
    } catch {
      /* offline or blocked: keep what the app already has */
    }
  },
}));

// Also keeps a cart restored from storage in step with the cached prices.
repriceCart(initial);
