#!/usr/bin/env node
/* SmartBox EDU: licence keys for the web version. Run it on the seller's computer only.
 *
 *   node tools/license.js keygen                       once: make the signing key pair
 *   node tools/license.js issue "Колледж №5" 2027-12-31        full licence until that date
 *   node tools/license.js issue "Колледж №5" 2027-01-31 trial  trial licence
 *   node tools/license.js verify SBX1....              check a key
 *
 * The private key is kept OUTSIDE the site folder: by default in %USERPROFILE%\SmartBox-license\private.pem
 * (or the path in the SBX_LICENSE_PRIVATE_KEY environment variable). Never put it into the site, the repo or a chat:
 * whoever has it can issue keys. Make a backup copy of it (a USB stick): without it you cannot issue new keys and
 * would have to change the key pair, which invalidates every key already sold.
 * keygen also writes the public half into js/license-key.js: that one is meant to be public. */
'use strict';
const fs = require('fs'), path = require('path'), os = require('os'), crypto = require('crypto');

const SITE = path.resolve(__dirname, '..');
const PRIV = process.env.SBX_LICENSE_PRIVATE_KEY || path.join(os.homedir(), 'SmartBox-license', 'private.pem');
const PUBJS = path.join(SITE, 'js', 'license-key.js');
const b64u = b => Buffer.from(b).toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const fromB64u = s => Buffer.from(s.replace(/-/g, '+').replace(/_/g, '/'), 'base64');
const SITE_URL = 'https://wikreufgh.github.io/smartbox-edu/';

function die(msg) { console.error('Ошибка: ' + msg); process.exit(1); }
function loadPriv() {
  if (!fs.existsSync(PRIV)) die('нет секретного ключа ' + PRIV + '. Сначала: node tools/license.js keygen');
  return crypto.createPrivateKey(fs.readFileSync(PRIV));
}
function pubOf(key) {
  const j = crypto.createPublicKey(key).export({ format: 'jwk' });
  return { x: fromB64u(j.x).toString('hex').padStart(64, '0'), y: fromB64u(j.y).toString('hex').padStart(64, '0') };
}
function writePubJs(pub) {
  fs.writeFileSync(PUBJS, '/* SmartBox EDU: the public half of the licence signing key (written by tools/license.js keygen).\n' +
    ' * It only checks keys and cannot make them, so it is safe to publish. */\n' +
    'window.SBX_LICENSE_PUB = ' + JSON.stringify(pub) + ';\n');
}

const [cmd, ...args] = process.argv.slice(2);
if (cmd === 'keygen') {
  if (fs.existsSync(PRIV)) die('ключ уже есть: ' + PRIV + '. Новый ключ сделает недействительными все выданные ключи. Если это точно нужно, сначала переместите старый файл сами.');
  const { privateKey } = crypto.generateKeyPairSync('ec', { namedCurve: 'prime256v1' });
  fs.mkdirSync(path.dirname(PRIV), { recursive: true });
  fs.writeFileSync(PRIV, privateKey.export({ type: 'pkcs8', format: 'pem' }), { mode: 0o600 });
  writePubJs(pubOf(privateKey));
  console.log('Готово.\n  Секретный ключ: ' + PRIV + '\n    Храните его только у себя и сделайте резервную копию (флешка).\n  Открытый ключ записан в ' + path.relative(process.cwd(), PUBJS) + ' (его нужно выложить вместе с сайтом).');
} else if (cmd === 'issue') {
  const [org, until, kind] = args;
  if (!org || !/^\d{4}-\d{2}-\d{2}$/.test(until || '')) die('пример: node tools/license.js issue "Колледж №5" 2027-12-31 [trial]');
  if (kind && kind !== 'trial') die('третий параметр может быть только trial');
  const key = loadPriv();
  const pubSite = fs.existsSync(PUBJS) ? fs.readFileSync(PUBJS, 'utf8') : '';
  const pub = pubOf(key);
  if (pubSite.indexOf(pub.x) < 0) console.warn('Внимание: js/license-key.js не от этого секретного ключа. Сайт такой ключ не примет.');
  const base = { o: org.slice(0, 120), u: until, t: kind === 'trial' ? 'trial' : 'full', i: new Date().toISOString().slice(0, 10), id: crypto.randomBytes(4).toString('hex') };
  const sign = payload => {
    const body = b64u(Buffer.from(JSON.stringify(payload)));
    return 'SBX1.' + body + '.' + b64u(crypto.sign('sha256', Buffer.from('SBX1.' + body), { key, dsaEncoding: 'ieee-p1363' }));
  };
  const student = sign(Object.assign({}, base, { r: 's' }));
  const teacher = sign(Object.assign({}, base, { r: 't', s: student }));
  console.log('Лицензия для: ' + base.o + '\nДействует до: ' + until + (base.t === 'trial' ? ' (пробная)' : '') +
    '\n\n1) ДЛЯ ПРЕПОДАВАТЕЛЯ (открывает всё, включая кабинет и решения). Отправьте только преподавателю:\n' + SITE_URL + '#license=' + teacher +
    '\n\n2) ДЛЯ СТУДЕНТОВ (все лабы, без кабинета и решений). Её же преподаватель найдёт у себя в кабинете:\n' + SITE_URL + '#license=' + student +
    '\n\nКлюч преподавателя отдельно (если вводить вручную):\n' + teacher + '\n');
} else if (cmd === 'verify') {
  const lic = (args[0] || '').trim();
  const m = lic.match(/^SBX1\.([A-Za-z0-9_-]+)\.([A-Za-z0-9_-]+)$/);
  if (!m) die('это не ключ SBX1.');
  const src = fs.readFileSync(PUBJS, 'utf8').match(/"x":"([0-9a-f]+)","y":"([0-9a-f]+)"/);
  if (!src) die('в js/license-key.js нет открытого ключа');
  const jwk = { kty: 'EC', crv: 'P-256', x: b64u(Buffer.from(src[1], 'hex')), y: b64u(Buffer.from(src[2], 'hex')) };
  const ok = crypto.verify('sha256', Buffer.from('SBX1.' + m[1]), { key: crypto.createPublicKey({ key: jwk, format: 'jwk' }), dsaEncoding: 'ieee-p1363' }, fromB64u(m[2]));
  console.log((ok ? 'Подпись верна. ' : 'ПОДПИСЬ НЕВЕРНА. ') + fromB64u(m[1]).toString('utf8'));
  process.exit(ok ? 0 : 2);
} else {
  console.log(fs.readFileSync(__filename, 'utf8').split('\n').slice(1, 12).join('\n').replace(/^ ?\* ?/gm, '').replace(/^\/\*/, ''));
}
