import crypto from 'node:crypto';
import { config } from './config.js';

const key = crypto.createHash('sha256').update('otp-enc:' + config.otpSecret).digest();

export const newOtp = () => String(crypto.randomInt(0, 10000)).padStart(4, '0');

export const otpHash = (bookingId, otp) =>
  crypto.createHmac('sha256', config.otpSecret).update(`${bookingId}:${otp}`).digest('hex');

export function otpMatches(bookingId, otp, storedHash) {
  const a = Buffer.from(otpHash(bookingId, String(otp)), 'hex');
  const b = Buffer.from(storedHash, 'hex');
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

// Reversible copy, used only to show the code on the customer's own screen.
export function otpEncrypt(otp) {
  const iv = crypto.randomBytes(12);
  const c = crypto.createCipheriv('aes-256-gcm', key, iv);
  const enc = Buffer.concat([c.update(otp, 'utf8'), c.final()]);
  return [iv, c.getAuthTag(), enc].map((b) => b.toString('base64')).join('.');
}
export function otpDecrypt(blob) {
  const [iv, tag, enc] = blob.split('.').map((s) => Buffer.from(s, 'base64'));
  const d = crypto.createDecipheriv('aes-256-gcm', key, iv);
  d.setAuthTag(tag);
  return Buffer.concat([d.update(enc), d.final()]).toString('utf8');
}
