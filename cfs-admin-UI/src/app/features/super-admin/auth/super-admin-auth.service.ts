import { Injectable, signal } from '@angular/core';

/**
 * Demo-only sign-in for the Super Admin prototype.
 * ponytail: credentials are checked in the browser against a SHA-256 hash, so this is a gate, not security.
 * Replace with the real auth API once a backend account exists.
 */
const ACCOUNT = {
  username: 'superadmin@prosper',
  // sha256('Prosper@2026')
  passwordHash: '304fd74f5ae06caf314d32561592fb78f34b8295a5f357e59ccde142cc617e72',
  name: 'Super Admin',
  role: 'Super Admin',
};
const KEY = 'sa_session';

/** Plain SHA-256, used when crypto.subtle is unavailable (non-https, non-localhost origins). */
function sha256Fallback(text: string): string {
  // First 64 primes' cube-root fractions, computed instead of hard-coded.
  const primes: number[] = [];
  for (let n = 2; primes.length < 64; n++) if (primes.every((p) => n % p)) primes.push(n);
  const frac = (x: number) => Math.floor((x - Math.floor(x)) * 2 ** 32) >>> 0;
  const k = primes.map((p) => frac(Math.cbrt(p)));
  const h = primes.slice(0, 8).map((p) => frac(Math.sqrt(p)));
  const bytes = Array.from(new TextEncoder().encode(text));
  const bitLen = bytes.length * 8;
  bytes.push(0x80);
  while (bytes.length % 64 !== 56) bytes.push(0);
  for (let i = 7; i >= 0; i--) bytes.push(i >= 4 ? 0 : (bitLen >>> (i * 8)) & 0xff);
  const rotr = (x: number, n: number) => (x >>> n) | (x << (32 - n));
  for (let off = 0; off < bytes.length; off += 64) {
    const w = new Array<number>(64);
    for (let i = 0; i < 16; i++) w[i] = (bytes[off + 4 * i] << 24) | (bytes[off + 4 * i + 1] << 16) | (bytes[off + 4 * i + 2] << 8) | bytes[off + 4 * i + 3];
    for (let i = 16; i < 64; i++) {
      const s0 = rotr(w[i - 15], 7) ^ rotr(w[i - 15], 18) ^ (w[i - 15] >>> 3);
      const s1 = rotr(w[i - 2], 17) ^ rotr(w[i - 2], 19) ^ (w[i - 2] >>> 10);
      w[i] = (w[i - 16] + s0 + w[i - 7] + s1) | 0;
    }
    let [a, b, c, d, e, f, g, hh] = h;
    for (let i = 0; i < 64; i++) {
      const t1 = (hh + (rotr(e, 6) ^ rotr(e, 11) ^ rotr(e, 25)) + ((e & f) ^ (~e & g)) + k[i] + w[i]) | 0;
      const t2 = ((rotr(a, 2) ^ rotr(a, 13) ^ rotr(a, 22)) + ((a & b) ^ (a & c) ^ (b & c))) | 0;
      [hh, g, f, e, d, c, b, a] = [g, f, e, (d + t1) | 0, c, b, a, (t1 + t2) | 0];
    }
    [a, b, c, d, e, f, g, hh].forEach((v, i) => (h[i] = (h[i] + v) | 0));
  }
  return h.map((v) => (v >>> 0).toString(16).padStart(8, '0')).join('');
}

const sha256 = async (text: string): Promise<string> =>
  globalThis.crypto?.subtle
    ? Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text))))
        .map((b) => b.toString(16).padStart(2, '0'))
        .join('')
    : sha256Fallback(text);

@Injectable({ providedIn: 'root' })
export class SuperAdminAuthService {
  readonly user = signal<{ username: string; name: string; role: string } | null>(this.restore());

  isLoggedIn(): boolean {
    return this.user() !== null;
  }

  async login(username: string, password: string): Promise<boolean> {
    if (username.trim().toLowerCase() !== ACCOUNT.username) return false;
    try {
      if ((await sha256(password)) !== ACCOUNT.passwordHash) return false;
    } catch {
      return false; // crypto.subtle needs https or localhost
    }
    const { username: u, name, role } = ACCOUNT;
    this.user.set({ username: u, name, role });
    try { sessionStorage.setItem(KEY, '1'); } catch { /* storage unavailable: session lasts until reload */ }
    return true;
  }

  logout(): void {
    this.user.set(null);
    try { sessionStorage.removeItem(KEY); } catch { /* ignore */ }
  }

  private restore() {
    try {
      if (sessionStorage.getItem(KEY)) return { username: ACCOUNT.username, name: ACCOUNT.name, role: ACCOUNT.role };
    } catch { /* ignore */ }
    return null;
  }
}
