import { io as ioc } from 'socket.io-client';

// A tiny browser stand-in: keeps cookies, speaks JSON, opens a socket.
export const allClients = [];
export class Client {
  constructor(base) { this.base = base; this.jar = new Map(); this.sockets = []; allClients.push(this); }
  cookieHeader() { return [...this.jar].map(([k, v]) => `${k}=${v}`).join('; '); }
  async req(method, path, body) {
    const res = await fetch(this.base + path, {
      method,
      headers: { 'Content-Type': 'application/json', Cookie: this.cookieHeader() },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    for (const c of res.headers.getSetCookie?.() || []) {
      const [pair] = c.split(';');
      const i = pair.indexOf('=');
      const k = pair.slice(0, i), v = pair.slice(i + 1);
      if (v === '' || /max-age=0|expires=thu, 01 jan 1970/i.test(c)) this.jar.delete(k); else this.jar.set(k, v);
    }
    let json = null;
    try { json = await res.json(); } catch {}
    return { status: res.status, body: json };
  }
  get(p) { return this.req('GET', p); }
  post(p, b = {}) { return this.req('POST', p, b); }
  put(p, b) { return this.req('PUT', p, b); }
  del(p) { return this.req('DELETE', p); }
  patch(p, b) { return this.req('PATCH', p, b); }
  connect() {
    const s = ioc(this.base, { extraHeaders: { Cookie: this.cookieHeader() }, transports: ['websocket'], reconnection: false });
    this.sockets.push(s);
    const events = [];
    for (const ev of ['booking:update', 'ride:new', 'ride:gone', 'driver:location', 'booking:arrived', 'driver:status']) s.on(ev, (p) => events.push({ ev, p }));
    s.events = events;
    s.waitFor = (ev, pred = () => true, ms = 4000) => new Promise((resolve, reject) => {
      const found = events.find((e) => e.ev === ev && pred(e.p));
      if (found) return resolve(found.p);
      const t = setTimeout(() => reject(new Error(`timeout waiting for ${ev}`)), ms);
      const on = (p) => { if (pred(p)) { clearTimeout(t); s.off(ev, on); resolve(p); } };
      s.on(ev, on);
    });
    return new Promise((resolve, reject) => { s.on('connect', () => resolve(s)); s.on('connect_error', (e) => reject(e)); });
  }
  close() { this.sockets.forEach((s) => s.close()); }
}
