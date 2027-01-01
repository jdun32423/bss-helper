/* Підпис Ed25519, той самий, що в програмі й на сервері ключів. */
const P = (1n << 255n) - 19n, Q = (1n << 252n) + 27742317777372353535851937790883648493n;
const mod = (a, m = P) => (a % m + m) % m;
const pow = (a, e) => { let r = 1n; for (a = mod(a); e; e >>= 1n, a = a * a % P) if (e & 1n) r = r * a % P; return r; };
const D = mod(-121665n * pow(121666n, P - 2n)), ROOT = pow(2n, (P - 1n) / 4n);
const restore = (y, odd) => {
  const a = mod((y * y - 1n) * pow(D * y * y + 1n, P - 2n)); let x = pow(a, (P + 3n) / 8n);
  if (mod(x * x - a)) x = x * ROOT % P;
  if (y >= P || mod(x * x - a) || (x === 0n && odd)) throw new Error('bad point');
  return (x & 1n) !== odd ? P - x : x;
};
const add = (a, b) => {
  const A = mod((a[1] - a[0]) * (b[1] - b[0])), B = mod((a[1] + a[0]) * (b[1] + b[0])), C = mod(2n * a[3] * b[3] % P * D), E = mod(2n * a[2] * b[2]), e = B - A, f = E - C, g = E + C, h = B + A;
  return [mod(e * f), mod(g * h), mod(f * g), mod(e * h)];
};
const mul = (n, a) => { let r = [0n, 1n, 1n, 0n]; for (; n; n >>= 1n, a = add(a, a)) if (n & 1n) r = add(r, a); return r; };
const GY = mod(4n * pow(5n, P - 2n)), GX = restore(GY, 0n), G = [GX, GY, 1n, GX * GY % P];
const num = b => { let n = 0n; for (let k = b.length; k--;) n = n << 8n | BigInt(b[k]); return n; };
const bytes = n => Uint8Array.from({ length: 32 }, (_, k) => Number(n >> BigInt(8 * k) & 255n));
const pack = a => { const z = pow(a[2], P - 2n); return bytes(a[1] * z % P | (a[0] * z % P & 1n) << 255n); };
const open = b => { const n = num(b), y = n & (1n << 255n) - 1n, x = restore(y, n >> 255n); return [x, y, 1n, x * y % P]; };
export const hex = b => [...b].map(x => x.toString(16).padStart(2, '0')).join('');
export const unhex = s => Uint8Array.from(s.match(/../g) || [], x => parseInt(x, 16));
export const utf = s => new TextEncoder().encode(s);
const join = (...l) => { const r = new Uint8Array(l.reduce((n, x) => n + x.length, 0)); let k = 0; for (const x of l) { r.set(x, k); k += x.length; } return r; };
export const sha = async (b, n = 512) => new Uint8Array(await crypto.subtle.digest('SHA-' + n, b));
const secret = async seed => { const h = await sha(seed); return [num(h.slice(0, 32)) & (1n << 254n) - 8n | 1n << 254n, h.slice(32)]; };
export const pub = async seed => pack(mul((await secret(seed))[0], G));
export async function sign(seed, msg) {
  const [a, pre] = await secret(seed), A = pack(mul(a, G)), r = num(await sha(join(pre, msg))) % Q, R = pack(mul(r, G));
  return join(R, bytes((r + num(await sha(join(R, A, msg))) % Q * a) % Q));
}
export async function valid(key, msg, sig) {
  try {
    const R = sig.slice(0, 32), s = num(sig.slice(32));
    return sig.length === 64 && s < Q && hex(pack(mul(s, G))) === hex(pack(add(open(R), mul(num(await sha(join(R, key, msg))) % Q, open(key)))));
  } catch (e) { return false; }
}
