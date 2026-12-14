import { Server } from 'socket.io';
import { readCookies, verifyToken, STAFF_COOKIE, CUSTOMER_COOKIE } from './auth.js';
import { query } from './db.js';
import { config } from './config.js';

let io = null;
export const getIo = () => io;

export function initRealtime(httpServer) {
  io = new Server(httpServer, {
    serveClient: false,
    cors: config.allowedOrigins.length ? { origin: config.allowedOrigins, credentials: true } : undefined,
  });

  // Who is this socket? Same cookies as the HTTP API; checked against the database.
  io.use(async (socket, next) => {
    try {
      const cookies = readCookies(socket.handshake.headers.cookie);
      const s = cookies[STAFF_COOKIE] && verifyToken(cookies[STAFF_COOKIE]);
      if (s && (s.role === 'admin' || s.role === 'driver')) {
        const { rows } = await query(
          'SELECT u.id, u.role, u.active, u.must_change_password, d.id AS driver_id FROM users u LEFT JOIN drivers d ON d.user_id = u.id WHERE u.id = $1', [s.uid]);
        const u = rows[0];
        if (u && u.active && !u.must_change_password) { socket.data = { role: u.role, userId: u.id, driverId: u.driver_id }; return next(); }
      }
      const c = cookies[CUSTOMER_COOKIE] && verifyToken(cookies[CUSTOMER_COOKIE]);
      if (c && c.role === 'customer') { socket.data = { role: 'customer', customerId: c.cid }; return next(); }
      next(new Error('unauthorized'));
    } catch (e) { next(new Error('unauthorized')); }
  });

  io.on('connection', async (socket) => {
    const d = socket.data;
    if (d.role === 'admin') socket.join('admins');
    if (d.role === 'driver') { socket.join('drivers'); socket.join(`driver:${d.driverId}`); }
    if (d.role === 'customer') socket.join(`customer:${d.customerId}`);
  });
  return io;
}

export const emitTo = (room, event, payload) => io && io.to(room).emit(event, payload);
export const emitAll = (event, payload) => io && io.emit(event, payload);
