import { io, Socket } from 'socket.io-client';

let socket: Socket | null = null;

/** One socket per page. Call reset() after login/logout so it reconnects with the new cookie. */
export function getSocket(): Socket {
  if (!socket) socket = io({ transports: ['websocket', 'polling'], withCredentials: true });
  return socket;
}
export function resetSocket() {
  if (socket) { socket.disconnect(); socket = null; }
}
