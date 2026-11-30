import crypto from 'crypto';
import env from '../config/env.js';

// The QR on the lecturer screen changes every few seconds.
// Token = HMAC(session secret, current time window). A photo of the QR sent
// to a friend on WhatsApp stops working after the window passes.

export function newSecret() {
  return crypto.randomBytes(16).toString('hex');
}

function windowNow() {
  return Math.floor(Date.now() / 1000 / env.qrRotateSeconds);
}

function makeToken(secret, win) {
  return crypto.createHmac('sha256', secret).update(String(win)).digest('hex').slice(0, 16);
}

export function currentToken(secret) {
  const win = windowNow();
  const secondsLeft = env.qrRotateSeconds - (Math.floor(Date.now() / 1000) % env.qrRotateSeconds);
  return { token: makeToken(secret, win), secondsLeft };
}

// accept current and previous window, so slow phones still work
export function isValidToken(secret, token) {
  if (!secret || typeof token !== 'string' || token.length !== 16) return false;
  const win = windowNow();
  return [win, win - 1].some((w) =>
    crypto.timingSafeEqual(Buffer.from(makeToken(secret, w)), Buffer.from(token))
  );
}
