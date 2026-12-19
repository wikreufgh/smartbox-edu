/* SmartBox EDU web: licences and student work reports, no server.
 *
 * Licence key: "SBX1.<payload>.<signature>". The payload is base64url JSON {o: organisation, u: valid until YYYY-MM-DD,
 * t: "full" | "trial", r: "t" teacher | "s" student, i: issued, id, s: the student key (inside a teacher key)}.
 * The teacher key opens everything; the student key (sent to the group as a link) opens the labs but not the teacher's
 * cabinet, the solutions and the teacher's manual. The signature is ECDSA P-256 / SHA-256 (r||s) made by tools/license.js with the
 * seller's private key, which never leaves the seller's computer. The site only knows the public key (js/license-key.js),
 * so a key cannot be forged by editing a key. Everything is verified here in plain JS (BigInt), so it also works when
 * index.html is opened as a file.
 *
 * Work report: "SBXR1.<z|p>.<payload>.<mac>": what the student did, packed for the teacher. The MAC only stops casual
 * editing: a client-side secret can be read from the code, so it is not proof against a determined student. */
'use strict';
(function (root) {
  // ---------------------------------------------------------------- bytes and base64url
  const enc = s => new TextEncoder().encode(s);
  const dec = b => new TextDecoder().decode(b);
  function b64u(bytes) {
    let s = ''; for (let i = 0; i < bytes.length; i++) s += String.fromCharCode(bytes[i]);
    return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  }
  function unb64u(str) {
    if (!/^[A-Za-z0-9_-]*$/.test(str)) throw new Error('bad base64url');
    const s = atob(str.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((str.length + 3) % 4));
    const u = new Uint8Array(s.length); for (let i = 0; i < s.length; i++) u[i] = s.charCodeAt(i);
    return u;
  }
  const hex = b => Array.from(b, x => x.toString(16).padStart(2, '0')).join('');

  // ---------------------------------------------------------------- SHA-256 and HMAC
  const K = new Uint32Array([
    0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5, 0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3,
    0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174, 0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
    0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967, 0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13,
    0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85, 0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
    0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3, 0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208,
    0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2]);
  function sha256(msg) {
    const l = msg.length, nb = ((l + 9 + 63) >> 6) << 6, m = new Uint8Array(nb);
    m.set(msg); m[l] = 0x80;
    const dv = new DataView(m.buffer);
    dv.setUint32(nb - 4, (l * 8) >>> 0); dv.setUint32(nb - 8, Math.floor(l / 0x20000000));
    const H = new Uint32Array([0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a, 0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19]);
    const W = new Uint32Array(64);
    const r = (x, n) => (x >>> n) | (x << (32 - n));
    for (let o = 0; o < nb; o += 64) {
      for (let i = 0; i < 16; i++) W[i] = dv.getUint32(o + i * 4);
      for (let i = 16; i < 64; i++) {
        const s0 = r(W[i - 15], 7) ^ r(W[i - 15], 18) ^ (W[i - 15] >>> 3), s1 = r(W[i - 2], 17) ^ r(W[i - 2], 19) ^ (W[i - 2] >>> 10);
        W[i] = (W[i - 16] + s0 + W[i - 7] + s1) >>> 0;
      }
      let [a, b, c, d, e, f, g, h] = H;
      for (let i = 0; i < 64; i++) {
        const t1 = (h + (r(e, 6) ^ r(e, 11) ^ r(e, 25)) + ((e & f) ^ (~e & g)) + K[i] + W[i]) >>> 0;
        const t2 = ((r(a, 2) ^ r(a, 13) ^ r(a, 22)) + ((a & b) ^ (a & c) ^ (b & c))) >>> 0;
        h = g; g = f; f = e; e = (d + t1) >>> 0; d = c; c = b; b = a; a = (t1 + t2) >>> 0;
      }
      H[0] += a; H[1] += b; H[2] += c; H[3] += d; H[4] += e; H[5] += f; H[6] += g; H[7] += h;
    }
    const out = new Uint8Array(32), ov = new DataView(out.buffer);
    for (let i = 0; i < 8; i++) ov.setUint32(i * 4, H[i]);
    return out;
  }
  function hmac(key, msg) {
    if (key.length > 64) key = sha256(key);
    const k = new Uint8Array(64); k.set(key);
    const ip = new Uint8Array(64 + msg.length), op = new Uint8Array(96);
    for (let i = 0; i < 64; i++) { ip[i] = k[i] ^ 0x36; op[i] = k[i] ^ 0x5c; }
    ip.set(msg, 64); op.set(sha256(ip), 64);
    return sha256(op);
  }

  // ---------------------------------------------------------------- ECDSA P-256 verification (Jacobian coordinates)
  const P = 0xffffffff00000001000000000000000000000000ffffffffffffffffffffffffn;
  const N = 0xffffffff00000000ffffffffffffffffbce6faada7179e84f3b9cac2fc632551n;
  const B = 0x5ac635d8aa3a93e7b3ebbd55769886bc651d06b0cc53b0f63bce3c3e27d2604bn;
  const GX = 0x6b17d1f2e12c4247f8bce6e563a440f277037d812deb33a0f4a13945d898c296n;
  const GY = 0x4fe342e2fe1a7f9b8ee7eb4a7c0f9e162bce33576b315ececbb6406837bf51f5n;
  const md = (a, m) => { const r = a % m; return r < 0n ? r + m : r; };
  function inv(a, m) {
    let [o, r] = [md(a, m), m], [x0, x1] = [1n, 0n];
    while (r) { const q = o / r; [o, r] = [r, o - q * r]; [x0, x1] = [x1, x0 - q * x1]; }
    if (o !== 1n) throw new Error('no inverse');
    return md(x0, m);
  }
  const INF = [0n, 1n, 0n];
  function dbl(p) {
    const [X, Y, Z] = p; if (!Z || !Y) return INF;
    const YY = md(Y * Y, P), S = md(4n * X * YY, P), ZZ = md(Z * Z, P);
    const M = md(3n * (X - ZZ) * (X + ZZ), P);           // a = -3
    const X3 = md(M * M - 2n * S, P);
    return [X3, md(M * (S - X3) - 8n * YY * YY, P), md(2n * Y * Z, P)];
  }
  function add(p, q) {
    if (!p[2]) return q; if (!q[2]) return p;
    const Z1Z1 = md(p[2] * p[2], P), Z2Z2 = md(q[2] * q[2], P);
    const U1 = md(p[0] * Z2Z2, P), U2 = md(q[0] * Z1Z1, P);
    const S1 = md(p[1] * q[2] * Z2Z2, P), S2 = md(q[1] * p[2] * Z1Z1, P);
    if (U1 === U2) return S1 === S2 ? dbl(p) : INF;
    const H = md(U2 - U1, P), R = md(S2 - S1, P), HH = md(H * H, P), HHH = md(H * HH, P), V = md(U1 * HH, P);
    const X3 = md(R * R - HHH - 2n * V, P);
    return [X3, md(R * (V - X3) - S1 * HHH, P), md(p[2] * q[2] * H, P)];
  }
  function mul2(k1, A, k2, Bp) {      // k1*A + k2*B (Shamir's trick)
    const AB = add(A, Bp);
    let R = INF;
    for (let i = 255; i >= 0; i--) {
      R = dbl(R);
      const a = (k1 >> BigInt(i)) & 1n, b = (k2 >> BigInt(i)) & 1n;
      if (a && b) R = add(R, AB); else if (a) R = add(R, A); else if (b) R = add(R, Bp);
    }
    return R;
  }
  const big = bytes => BigInt('0x' + (hex(bytes) || '0'));
  function onCurve(x, y) { return md(y * y - (x * x * x - 3n * x + B), P) === 0n; }
  function ecdsaVerify(pub, msgBytes, sig) {
    if (!pub || sig.length !== 64) return false;
    const qx = BigInt('0x' + pub.x), qy = BigInt('0x' + pub.y);
    if (!onCurve(qx, qy)) return false;
    const r = big(sig.subarray(0, 32)), s = big(sig.subarray(32));
    if (r <= 0n || r >= N || s <= 0n || s >= N) return false;
    const e = big(sha256(msgBytes)), w = inv(s, N);
    const X = mul2(md(e * w, N), [GX, GY, 1n], md(r * w, N), [qx, qy, 1n]);
    if (!X[2]) return false;
    const zi = inv(X[2], P), x = md(X[0] * zi * zi, P);
    return md(x, N) === r;
  }

  // ---------------------------------------------------------------- licences
  const LKEY = 'smartbox-edu-license';
  const today = () => { const d = new Date(); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); };
  function parseKey(key, pub) {
    key = String(key || '').trim().replace(/\s+/g, '');
    const m = key.match(/^SBX1\.([A-Za-z0-9_-]+)\.([A-Za-z0-9_-]+)$/);
    if (!m) return { ok: false, why: 'Это не ключ SmartBox EDU: он начинается с SBX1.' };
    let data, sig;
    try { data = JSON.parse(dec(unb64u(m[1]))); sig = unb64u(m[2]); } catch (e) { return { ok: false, why: 'Ключ повреждён: скопируйте его целиком.' }; }
    if (!pub) return { ok: false, why: 'На этом сайте ещё не настроена проверка ключей.' };
    let good = false;
    try { good = ecdsaVerify(pub, enc('SBX1.' + m[1]), sig); } catch (e) { good = false; }
    if (!good) return { ok: false, why: 'Подпись ключа не сходится: ключ изменён или выдан не нами.' };
    if (!data || typeof data.o !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(data.u || '')) return { ok: false, why: 'В ключе нет нужных полей.' };
    const expired = data.u < today();
    const role = data.r === 's' ? 'student' : 'teacher';
    let studentKey = '';
    if (role === 'teacher' && typeof data.s === 'string') {          // the group's key travels inside the teacher's key
      const sk = parseKey(data.s, pub);
      if (sk.role === 'student' && sk.org === data.o && (sk.ok || sk.expired)) studentKey = sk.key;
    }
    return { ok: !expired, expired, why: expired ? 'Срок лицензии закончился ' + ruDate(data.u) + '.' : '', key,
      org: data.o, until: data.u, trial: data.t === 'trial', role, studentKey, id: String(data.id || ''), issued: data.i || '' };
  }
  const ruDate = s => { const m = String(s).match(/^(\d{4})-(\d{2})-(\d{2})$/); return m ? m[3] + '.' + m[2] + '.' + m[1] : s; };
  const listeners = [];
  let current = null;
  const L = {
    pub: () => root.SBX_LICENSE_PUB || null,
    parse: key => parseKey(key, L.pub()),
    load() {
      let k = null; try { k = localStorage.getItem(LKEY); } catch (e) { }
      current = k ? L.parse(k) : null;
      return current;
    },
    info: () => current,                         // null: demo; {ok:false, expired:true}: ran out
    full: () => !!(current && current.ok),
    teacher: () => !!(current && current.ok && current.role === 'teacher'),
    activate(key) {
      const r = L.parse(key);
      if (r.ok) { try { localStorage.setItem(LKEY, r.key); } catch (e) { } current = r; listeners.forEach(f => f(r)); }
      return r;
    },
    remove() { try { localStorage.removeItem(LKEY); } catch (e) { } current = null; listeners.forEach(f => f(null)); },
    onChange: f => listeners.push(f),
    // what the demo includes: the presentation, the tour, the whole stand and lab 1
    labOpen: n => L.full() || +n === 1,
    flagOpen: key => L.full() || /^L1_/.test(key),
    // the link for the group: always the student key (from a teacher key: the one inside it)
    link(key) {
      const u = location.href.split('#')[0].split('?')[0];
      const k = key || (current && (current.role === 'teacher' ? current.studentKey : current.key)) || '';
      return k ? u + '#license=' + k : '';
    },
    ruDate,
  };

  // ---------------------------------------------------------------- work reports
  const RSALT = enc('smartbox-edu/report/v1/только-для-учебных-целей');
  async function pack(bytes) {
    if (typeof CompressionStream === 'undefined') return { z: 'p', bytes };
    const cs = new Blob([bytes]).stream().pipeThrough(new CompressionStream('deflate-raw'));
    return { z: 'z', bytes: new Uint8Array(await new Response(cs).arrayBuffer()) };
  }
  async function unpack(z, bytes) {
    if (z === 'p') return bytes;
    if (typeof DecompressionStream === 'undefined') throw new Error('Этот браузер не умеет распаковывать коды. Откройте кабинет в свежем Chrome, Edge, Firefox или Safari.');
    const ds = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('deflate-raw'));
    return new Uint8Array(await new Response(ds).arrayBuffer());
  }
  const R = {
    async encode(obj) {
      const p = await pack(enc(JSON.stringify(obj)));
      const body = p.z + '.' + b64u(p.bytes);
      return 'SBXR1.' + body + '.' + b64u(hmac(RSALT, enc(body)).subarray(0, 12));
    },
    async decode(code) {
      code = String(code || '').replace(/\s+/g, '');
      const m = code.match(/^SBXR1\.([zp])\.([A-Za-z0-9_-]+)\.([A-Za-z0-9_-]{16})$/);
      if (!m) throw new Error('Это не код работы SmartBox EDU (он начинается с SBXR1.).');
      const body = m[1] + '.' + m[2];
      if (b64u(hmac(RSALT, enc(body)).subarray(0, 12)) !== m[3]) throw new Error('Код изменён или скопирован не полностью.');
      return JSON.parse(dec(await unpack(m[1], unb64u(m[2]))));
    },
    find: text => (String(text || '').match(/SBXR1\.[zp]\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]{16}/g) || []),
  };

  L.load();
  root.SBXLicense = L;
  root.SBXReport = R;
  root.SBXCrypto = { sha256, hmac, ecdsaVerify, b64u, unb64u, hex };
})(typeof window !== 'undefined' ? window : globalThis);
