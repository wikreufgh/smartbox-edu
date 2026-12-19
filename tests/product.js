/* SmartBox EDU web: checks for the product layer (licences, work reports). Run: node tests/product.js
 * Uses a throwaway key pair made in memory, never the seller's real key. */
'use strict';
const fs = require('fs'), path = require('path'), crypto = require('crypto'), vm = require('vm');
const SITE = path.resolve(__dirname, '..');
let fails = 0;
const ok = (c, name) => { console.log((c ? 'PASS ' : 'FAIL ') + name); if (!c) fails++; };

const store = {};
const ctx = { console, TextEncoder, TextDecoder, atob, btoa, Blob, Response, CompressionStream, DecompressionStream,
  localStorage: { getItem: k => (k in store ? store[k] : null), setItem: (k, v) => { store[k] = String(v); }, removeItem: k => { delete store[k]; } },
  location: { href: 'https://example.test/smartbox-edu/?x=1#y' } };
ctx.window = ctx; vm.createContext(ctx);
vm.runInContext(fs.readFileSync(path.join(SITE, 'js/license.js'), 'utf8'), ctx);
const { SBXLicense: L, SBXReport: R, SBXCrypto: Cr } = ctx;

(async () => {
  // hashes against node's own implementation
  let shaOk = true, hmacOk = true;
  for (const n of [0, 1, 55, 56, 63, 64, 65, 119, 1000, 5000]) {
    const m = crypto.randomBytes(n);
    if (Cr.hex(Cr.sha256(new Uint8Array(m))) !== crypto.createHash('sha256').update(m).digest('hex')) shaOk = false;
    const k = crypto.randomBytes(n % 100 + 1);
    if (Cr.hex(Cr.hmac(new Uint8Array(k), new Uint8Array(m))) !== crypto.createHmac('sha256', k).update(m).digest('hex')) hmacOk = false;
  }
  ok(shaOk, 'sha256 matches node');
  ok(hmacOk, 'hmac matches node');

  // licences
  const { privateKey } = crypto.generateKeyPairSync('ec', { namedCurve: 'prime256v1' });
  const j = crypto.createPublicKey(privateKey).export({ format: 'jwk' });
  const h = s => Buffer.from(s.replace(/-/g, '+').replace(/_/g, '/'), 'base64').toString('hex').padStart(64, '0');
  const b64u = b => Buffer.from(b).toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  const issue = (o, u, t, key, extra) => {
    const body = b64u(Buffer.from(JSON.stringify(Object.assign({ o, u, t: t || 'full', i: '2026-12-19', id: 'abcd1234' }, extra || {}))));
    return 'SBX1.' + body + '.' + b64u(crypto.sign('sha256', Buffer.from('SBX1.' + body), { key: key || privateKey, dsaEncoding: 'ieee-p1363' }));
  };
  ok(!L.parse(issue('A', '2099-01-01')).ok, 'no public key on the site: no key accepted');
  ctx.SBX_LICENSE_PUB = { x: h(j.x), y: h(j.y) };
  let t0 = Date.now(); const good = L.parse(issue('Колледж №5', '2099-12-31')); const ms = Date.now() - t0;
  ok(good.ok && good.org === 'Колледж №5' && good.until === '2099-12-31' && !good.trial, 'valid key accepted (' + ms + ' ms)');
  ok(ms < 1500, 'verification is fast enough');
  let allGood = true;
  for (let i = 0; i < 25; i++) if (!L.parse(issue('Org ' + i, '2099-01-0' + (1 + i % 9))).ok) allGood = false;
  ok(allGood, '25 random keys all verify');
  const k = issue('Колледж №5', '2099-12-31');
  const parts = k.split('.');
  const forged = 'SBX1.' + b64u(Buffer.from(JSON.stringify({ o: 'Колледж №5', u: '2199-12-31', t: 'full' }))) + '.' + parts[2];
  ok(!L.parse(forged).ok, 'edited payload rejected');
  const flip = parts[2].slice(0, 10) + (parts[2][10] === 'A' ? 'B' : 'A') + parts[2].slice(11);
  ok(!L.parse(parts[0] + '.' + parts[1] + '.' + flip).ok, 'edited signature rejected');
  const other = crypto.generateKeyPairSync('ec', { namedCurve: 'prime256v1' }).privateKey;
  ok(!L.parse(issue('X', '2099-12-31', 'full', other)).ok, 'key signed by someone else rejected');
  const old = L.parse(issue('X', '2020-01-01'));
  ok(!old.ok && old.expired, 'expired key reported as expired');
  ok(L.parse(issue('T', '2099-01-01', 'trial')).trial, 'trial flag read');
  ok(!L.parse('garbage').ok && !L.parse('SBX1.???.???').ok, 'garbage rejected');
  ok(!L.full() && L.labOpen(1) && !L.labOpen(2) && L.flagOpen('L1_FIX') && !L.flagOpen('L2_ATTACK'), 'demo: lab 1 only');
  const act = L.activate('  ' + k.slice(0, 40) + '\n' + k.slice(40) + ' ');
  ok(act.ok && L.full() && L.labOpen(4) && L.flagOpen('BONUS_FORGE'), 'activation (key pasted with line breaks)');
  ok(L.load() && L.full(), 'licence survives a reload');
  ok(L.teacher(), 'a key without a role counts as a teacher key');
  L.remove(); ok(!L.full(), 'licence removed');

  // teacher and student keys, like tools/license.js issue makes them
  const sk = issue('Колледж №5', '2099-12-31', 'full', null, { r: 's' });
  const tk = issue('Колледж №5', '2099-12-31', 'full', null, { r: 't', s: sk });
  L.activate(sk);
  ok(L.full() && !L.teacher() && L.labOpen(3), 'student key: labs open, no teacher cabinet');
  ok(L.link() === 'https://example.test/smartbox-edu/#license=' + sk, 'student shares the student link');
  L.activate(tk);
  ok(L.full() && L.teacher(), 'teacher key: everything');
  ok(L.link() === 'https://example.test/smartbox-edu/#license=' + sk, 'teacher link for the group carries the student key, not the teacher key');
  const tkBad = issue('Колледж №5', '2099-12-31', 'full', null, { r: 't', s: issue('Другой колледж', '2099-12-31', 'full', null, { r: 's' }) });
  ok(L.parse(tkBad).ok && L.parse(tkBad).studentKey === '', 'student key of another organisation is ignored');
  const tkForged = issue('Колледж №5', '2099-12-31', 'full', null, { r: 't', s: issue('Колледж №5', '2099-12-31', 'full', other, { r: 's' }) });
  ok(L.parse(tkForged).studentKey === '', 'student key with a foreign signature is ignored');
  L.remove();

  // reports
  const work = { v: 1, n: 'Иванов Иван', g: 'ИБ-21', notes: { '1-0': 'длинный ответ '.repeat(200) }, labs: { 1: { s: [5, 6], f: { L1_ATTACK: '2026-12-19 10:00:00' } } } };
  const code = await R.encode(work);
  ok(code.startsWith('SBXR1.z.'), 'report packed (' + code.length + ' chars for ' + JSON.stringify(work).length + ' bytes)');
  const back = await R.decode(code);
  ok(JSON.stringify(back) === JSON.stringify(work), 'report round trip');
  ok(R.find('Привет!\n' + code + '\nи ещё ' + code).length === 2, 'codes found inside a chat message');
  let tamperCaught = false;
  try { const p = code.split('.'); p[2] = p[2].slice(0, -3) + (p[2].slice(-3) === 'AAA' ? 'BBB' : 'AAA'); await R.decode(p.join('.')); } catch (e) { tamperCaught = true; }
  ok(tamperCaught, 'edited report rejected');
  let cutCaught = false;
  try { await R.decode(code.slice(0, code.length - 30)); } catch (e) { cutCaught = true; }
  ok(cutCaught, 'cut report rejected');

  console.log(fails ? fails + ' FAILED' : 'ALL PASSED');
  process.exit(fails ? 1 : 0);
})();
