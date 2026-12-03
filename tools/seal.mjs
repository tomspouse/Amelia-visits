#!/usr/bin/env node
// Locks and unlocks the schedule data with the family passcode.
//   node tools/seal.mjs encrypt   data/schedule.json -> data.enc.json
//   node tools/seal.mjs decrypt   data.enc.json -> data/schedule.json
// Passcode comes from the AMELIA_PASSCODE env var or a .passcode file (never committed).
import { readFileSync, writeFileSync, existsSync, mkdirSync } from 'node:fs';
import { webcrypto as c } from 'node:crypto';

const ITER = 600000, PLAIN = 'data/schedule.json', ENC = 'data.enc.json';
const b64 = u => Buffer.from(u).toString('base64');
const unb64 = s => new Uint8Array(Buffer.from(s, 'base64'));
const norm = s => s.toLowerCase().replace(/[^a-z0-9]/g, '');

function passcode() {
  const p = process.env.AMELIA_PASSCODE || (existsSync('.passcode') ? readFileSync('.passcode', 'utf8') : '');
  if (!norm(p)) { console.error('No passcode. Set AMELIA_PASSCODE or create a .passcode file.'); process.exit(1); }
  return norm(p);
}
async function key(pass, salt, iter) {
  const base = await c.subtle.importKey('raw', new TextEncoder().encode(pass), 'PBKDF2', false, ['deriveKey']);
  return c.subtle.deriveKey({ name: 'PBKDF2', hash: 'SHA-256', salt, iterations: iter }, base, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
}
const mode = process.argv[2];
if (mode === 'encrypt') {
  const plain = readFileSync(PLAIN, 'utf8'); JSON.parse(plain); // refuse to seal broken JSON
  // Keep the same salt between updates so phones that are already unlocked stay unlocked.
  const old = existsSync(ENC) && !process.argv.includes('--new-salt') ? JSON.parse(readFileSync(ENC, 'utf8')) : null;
  const salt = old ? unb64(old.salt) : c.getRandomValues(new Uint8Array(16));
  const iv = c.getRandomValues(new Uint8Array(12));
  const ct = await c.subtle.encrypt({ name: 'AES-GCM', iv }, await key(passcode(), salt, ITER), new TextEncoder().encode(plain));
  writeFileSync(ENC, JSON.stringify({ v: 1, kdf: 'PBKDF2-SHA256', iter: ITER, salt: b64(salt), iv: b64(iv), ct: b64(new Uint8Array(ct)) }) + '\n');
  console.log('Sealed ' + PLAIN + ' -> ' + ENC);
} else if (mode === 'decrypt') {
  const e = JSON.parse(readFileSync(ENC, 'utf8'));
  try {
    const pt = await c.subtle.decrypt({ name: 'AES-GCM', iv: unb64(e.iv) }, await key(passcode(), unb64(e.salt), e.iter), unb64(e.ct));
    mkdirSync('data', { recursive: true });
    writeFileSync(PLAIN, new TextDecoder().decode(pt));
    console.log('Opened ' + ENC + ' -> ' + PLAIN);
  } catch { console.error('Wrong passcode.'); process.exit(1); }
} else { console.error('Usage: node tools/seal.mjs encrypt|decrypt'); process.exit(1); }
