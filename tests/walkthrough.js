// Headless walkthrough of the web stand: loads content.js, sim.js, shell.js with a tiny browser shim.
const fs = require('fs'), path = require('path');
const SITE = process.argv[2];
const store = {};
global.window = global;
global.localStorage = { getItem: k => store[k] || null, setItem: (k, v) => { store[k] = v; } };
global.crypto = require('crypto').webcrypto;
for (const f of ['content.js', 'sim.js', 'shell.js']) eval(fs.readFileSync(path.join(SITE, 'js', f), 'utf8'));
const X = window.SBX;
const out = [];
const io = { print: (t, c) => out.push(t), clear() {}, prompt: async () => promptQ.shift(), edit: async (p, t, w) => editQ.shift() };
const promptQ = [], editQ = [];
const sleep = ms => new Promise(r => setTimeout(r, ms));
let fails = 0;
function expect(cond, msg) { console.log((cond ? 'PASS ' : 'FAIL ') + msg); if (!cond) fails++; }
async function run(sh, cmd, wait) { out.length = 0; await sh.exec(cmd); if (wait) await sleep(wait); return out.join('\n'); }
(async () => {
  X.init();
  const sh = new window.SBXShell(io);
  await sleep(500);
  let r;
  // ---- Lab 1
  r = await run(sh, 'sbx config'); expect(r.includes('"gate":"static"'), 'lab1 config static');
  r = await run(sh, 'sbx rf owner', 200); expect(r.trim() === 'OK GRANT', 'lab1 owner opens gate: ' + r.trim());
  r = await run(sh, 'sbx rf send A5C3F1', 300); expect(r.trim() === 'OK GRANT', 'lab1 replay works in static');
  expect(X.core.oled.indexOf(X.S.flags.L1_ATTACK) >= 0, 'lab1 flag on OLED: ' + X.core.oled);
  expect(X.uno.oled.join('').indexOf('FLAG') === 0, 'firmware OLED shows flag: ' + JSON.stringify(X.uno.oled));
  r = await run(sh, 'sbx config gate rolling'); expect(r.trim() === 'OK', 'lab1 rolling set');
  r = await run(sh, 'sbx rf owner', 100); expect(r.trim() === 'OK GRANT', 'lab1 owner rolling grant');
  const lastFrame = X.air.frames[X.air.frames.length - 1][2];
  r = await run(sh, 'sbx rf send ' + lastFrame, 100); expect(r.trim() === 'OK DENY', 'lab1 replay blocked in rolling: ' + lastFrame);
  r = await run(sh, 'sbx check 1'); expect(r.includes('RESULT: PASSED') && r.includes(X.S.flags.L1_FIX), 'lab1 check passed');
  r = await run(sh, 'sbx submit ' + X.S.flags.L1_ATTACK); expect(r.startsWith('accepted'), 'lab1 submit attack flag');
  r = await run(sh, 'sbx submit SBX{nope-1234}'); expect(r.startsWith('wrong'), 'wrong flag refused');
  r = await run(sh, 'sbx log 5'); expect(r.includes('RF433') && r.includes('DENY'), 'sbx log shows RF433');
  // ---- Bonus: forge rolling with leaked key
  await run(sh, 'cp /var/lib/smartbox/access.db ~/copy.db');
  r = await run(sh, 'sqlite3 ~/copy.db "SELECT * FROM settings"');
  const key = r.match(/rf_key\|([0-9A-F]{4})/)[1], rx = parseInt(r.match(/rf_rx_counter\|(\d+)/)[1], 10);
  expect(!!key, 'bonus: rf_key leaked from db copy: ' + key + ' rx=' + rx);
  const C = rx + 1;
  r = await run(sh, `printf "%04X%04X\\n" ${C} $(( (${C}*0x9E37 ^ 0x${key}) & 0xFFFF ))`);
  const forged = r.trim();
  r = await run(sh, 'sbx rf send ' + forged, 100); expect(r.trim() === 'OK GRANT', 'bonus forged frame accepted: ' + forged);
  expect(X.core.oled.indexOf(X.S.flags.BONUS_FORGE) >= 0, 'bonus flag on OLED');
  // ---- Lab 2
  r = await run(sh, 'sbx card list'); expect(r.includes('04D4E5F607A8B9') && r.includes('director'), 'lab2 card list');
  r = await run(sh, 'sbx card clone 04D4E5F607A8B9', 300); expect(r.trim() === 'OK', 'lab2 clone sim ok');
  expect(X.core.oled.indexOf(X.S.flags.L2_ATTACK) >= 0, 'lab2 clone opens door2 + flag: ' + X.core.oled);
  r = await run(sh, 'sbx card present 04D4E5F607A8B9'); expect(r.includes('YOU_DO_NOT_HAVE'), 'lab2 genuine director refused');
  const mine = X.S.wallet.myUid;
  r = await run(sh, 'sbx card add RFID ' + mine + ' 1 ivan'); expect(r.trim() === 'OK', 'lab2 add own rfid');
  await sleep(1600); X.uno.tapRc522({ uid: mine }); await sleep(200);
  expect(X.S.events.slice(-3).some(e => e.source === 'RFID' && e.decision === 'GRANT'), 'lab2 own card opens door1');
  r = await run(sh, 'sbx config door2 sector'); expect(r.trim() === 'OK', 'lab2 sector mode');
  r = await run(sh, 'sbx card enroll ivan', 100); expect(r.includes('within 30 s'), 'lab2 enroll started');
  await sleep(1600); X.uno.tapPn532({ uid: mine, genuine: true }); await sleep(300);
  expect(X.S.events.slice(-3).some(e => e.source === 'ENROLL' && e.value.includes('enrolled')), 'lab2 enrolled: ' + JSON.stringify(X.S.events.slice(-2)));
  await sleep(1600); X.uno.tapPn532({ uid: mine, genuine: true }); await sleep(300);
  expect(X.S.events.slice(-3).some(e => e.value === mine + ' sector OK' && e.decision === 'GRANT'), 'lab2 genuine card sector OK');
  await sleep(1600); r = await run(sh, 'sbx card clone 04D4E5F607A8B9', 300);
  expect(X.S.events.slice(-3).some(e => e.value.includes('sector auth failed')), 'lab2 clone blocked in sector');
  r = await run(sh, 'sbx check 2'); expect(r.includes('RESULT: PASSED'), 'lab2 check passed');
  // ---- Lab 3
  r = await run(sh, 'ls -l /dev/smartbox-uno ; ls -l $(readlink -f /dev/smartbox-uno)');
  expect(r.includes('-> ttyACM0') && r.includes('crw-rw-rw- 1 root     dialout'), 'lab3 ls shows 0666:\n' + r);
  r = await run(sh, 'getent group dialout'); expect(r.trim() === 'dialout:x:20:pi', 'lab3 getent dialout: ' + r);
  r = await run(sh, 'sbx check 3'); expect(r.includes('NOT YET') && r.includes('your account CAN open'), 'lab3 check fails before fix');
  r = await run(sh, 'echo CMD:OPEN_GATE > /dev/smartbox-uno', 300);
  expect(X.core.oled.indexOf(X.S.flags.L3_ATTACK) >= 0, 'lab3 direct port opens gate + flag: ' + X.core.oled);
  // bad rule: dialout group
  editQ.push('SUBSYSTEM=="tty", ATTRS{idVendor}=="2341", SYMLINK+="smartbox-uno", GROUP="dialout", MODE="0660"\n');
  await run(sh, 'nano ~/99-smartbox.rules');
  r = await run(sh, 'sudo sbx-apply-udev < ~/99-smartbox.rules', 600); expect(r.includes('installed 1 rule'), 'lab3 rule installed: ' + r);
  r = await run(sh, 'sbx check 3'); expect(r.includes('group dialout: also pi') && r.includes('NOT YET'), 'lab3 dialout rule fails');
  // rule with RUN refused
  editQ.push('SUBSYSTEM=="tty", ATTRS{idVendor}=="2341", SYMLINK+="smartbox-uno", RUN+="/bin/sh"\n');
  await run(sh, 'nano ~/bad.rules');
  r = await run(sh, 'sudo sbx-apply-udev < ~/bad.rules'); expect(r.includes('not allowed: RUN'), 'lab3 RUN refused');
  // rule that locks out the service
  editQ.push('SUBSYSTEM=="tty", ATTRS{idVendor}=="2341", SYMLINK+="smartbox-uno", MODE="0600"\n');
  await run(sh, 'nano ~/lock.rules');
  await run(sh, 'sudo sbx-apply-udev < ~/lock.rules', 600);
  r = await run(sh, 'sbx check 3'); expect(r.includes('[FAIL] stand service talks to the Uno'), 'lab3 locked-out service detected');
  expect(X.status().link === 'emulation', 'stand falls back to emulation');
  // good rule
  editQ.push('SUBSYSTEM=="tty", ATTRS{idVendor}=="2341", SYMLINK+="smartbox-uno", GROUP="smartbox", MODE="0660"\n');
  await run(sh, 'nano ~/99-smartbox.rules');
  await run(sh, 'sudo sbx-apply-udev < ~/99-smartbox.rules', 700);
  r = await run(sh, 'sbx check 3'); expect(r.includes('RESULT: PASSED') && r.includes('can NOT open'), 'lab3 check passed:\n' + r);
  r = await run(sh, 'echo CMD:OPEN_GATE > /dev/smartbox-uno'); expect(r.includes('Permission denied'), 'lab3 port closed for student');
  // ---- Lab 4
  r = await run(sh, 'curl http://smartbox.lab/debug'); expect(r.includes(X.S.flags.L4_DEBUG), 'lab4 debug page leaks flag');
  r = await run(sh, 'ls -l /var/lib/smartbox'); expect(r.includes('-rw-r--r-- 1 smartbox smartbox  61440') , 'lab4 db world-readable:\n' + r);
  r = await run(sh, 'sqlite3 ~/copy.db "SELECT value FROM settings WHERE key=\'lab4_note\'"'); expect(r.includes(X.S.flags.L4_DBFILE), 'lab4 db flag');
  let L = X.panel.login('wrong'); expect(L.status === 403, 'panel wrong password 403');
  L = X.panel.login(X.S.panelDefaultPw); expect(L.status === 200 && X.panel.me().notice.includes(X.S.flags.L4_DEFAULT), 'panel default login shows flag');
  r = await run(sh, 'sbx check 4'); expect(r.includes('NOT YET'), 'lab4 check fails before fix');
  promptQ.push('short', 'short', X.S.panelDefaultPw, X.S.panelDefaultPw, 'Secure2026pass', 'Secure2026pass');
  r = await run(sh, 'sudo sbx-hardening password'); expect(r.includes('at least 10') && r.includes('password changed'), 'lab4 password rules:\n' + r);
  await run(sh, 'sudo sbx-hardening debug off'); await run(sh, 'sudo sbx-hardening dbperms');
  r = await run(sh, 'curl http://smartbox.lab/debug'); expect(r.includes('404'), 'lab4 debug now 404');
  r = await run(sh, 'cp /var/lib/smartbox/access.db ~/copy2.db'); expect(r.includes('Permission denied'), 'lab4 db no longer copyable: ' + r);
  r = await run(sh, 'sbx check 4'); expect(r.includes('RESULT: PASSED'), 'lab4 check passed');
  expect(X.panel.login(X.S.panelDefaultPw).status === 403, 'default password no longer works');
  // ---- misc
  r = await run(sh, 'sudo rm -rf /'); expect(r.includes('not allowed'), 'sudo restricted');
  r = await run(sh, 'sbx status'); expect(r.includes('"link": "uno"'), 'sbx status format:\n' + r);
  r = await run(sh, 'echo $(( 0x10 * 3 ))'); expect(r.trim() === '48', 'arith');
  r = await run(sh, 'sbx task 3'); expect(r.includes('Lab 3.') && r.includes('Уровень: базовый'), 'sbx task');
  X.uno.ir('E619FF00'); await sleep(200);
  expect(X.S.events.slice(-2).some(e => e.source === 'IR' && e.decision === 'GRANT'), 'IR 100+ opens gate');
  const ms = Object.keys(X.S.milestones).sort();
  console.log('milestones:', ms.join(' '));
  console.log(fails ? fails + ' FAILED' : 'ALL PASSED');
  process.exit(fails ? 1 : 0);
})();
