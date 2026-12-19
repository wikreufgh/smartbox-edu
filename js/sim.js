/* SmartBox EDU web: the whole stand in the browser.
 * A faithful port of software/pi/app/core.py (access logic, flags, Labs 1-4, bonus), the Uno firmware
 * protocol (software/uno_firmware), the udev rule check (sbx-apply-udev), the panel (panel.py) and
 * sbx-hardening. Everything lives in localStorage; nothing is sent anywhere.
 * TRAINING WEAKNESSES are the same as on the real stand and are switched by the teacher (smartbox-lab). */
'use strict';
(function () {
  const FLAG_KEYS = {
    L1_ATTACK: 'l1-replay', L1_FIX: 'l1-rolling', L2_ATTACK: 'l2-uid-clone', L2_FIX: 'l2-sector',
    L3_ATTACK: 'l3-direct-uno', L3_FIX: 'l3-udev', L4_DEFAULT: 'l4-default-pass', L4_DEBUG: 'l4-debug',
    L4_DBFILE: 'l4-db-file', L4_FIX: 'l4-hardened', BONUS_FORGE: 'bonus-rolling-forge',
  };
  const FLAG_TITLES = {
    L1_ATTACK: 'Л1 повтор кадра', L1_FIX: 'Л1 rolling-код', L2_ATTACK: 'Л2 клон UID', L2_FIX: 'Л2 сектор',
    L3_ATTACK: 'Л3 прямой доступ к Uno', L3_FIX: 'Л3 udev', L4_DEFAULT: 'Л4 пароль по умолчанию',
    L4_DEBUG: 'Л4 отладка', L4_DBFILE: 'Л4 файл базы', L4_FIX: 'Л4 исправлено', BONUS_FORGE: 'Бонус: подделка rolling',
  };
  const FLAG_RE = /^SBX\{[a-z0-9-]{4,40}\}$/;
  const HEX_RE = /^[0-9A-F]+$/, UID_RE = /^[0-9A-F]{8,20}$/, OWNER_RE = /^[A-Za-z0-9_.-]{1,24}$/;
  const SIM_RE = /^(RFID|NFC|NFCCLONE):[0-9A-F]{8,20}$|^IR:[0-9A-F]{8}$/;
  const DIRECTOR_DEMO = '04D4E5F607A8B9';
  const OPEN_MS = 3000;          // firmware: a door or the gate stays open 3 s
  const MAX_OLED = 63;
  const STORE = 'smartbox-edu-web-v1';
  const UNO = { vendor: '2341', product: '0043', kernel: 'ttyACM0' };   // genuine Arduino Uno R3

  const WEAK_RULE = [
    '# SmartBox EDU: Arduino Uno -> /dev/smartbox-uno',
    '# TRAINING WEAKNESS (Lab 3, initial state set by smartbox-lab): MODE="0666" lets every local user open the',
    '# Uno port and send it commands directly, bypassing the access logic and the event log of the stand.',
    'SUBSYSTEM=="tty", ATTRS{idVendor}=="2341", SYMLINK+="smartbox-uno", MODE="0666"',
    'SUBSYSTEM=="tty", ATTRS{idVendor}=="2a03", SYMLINK+="smartbox-uno", MODE="0666"',
    'SUBSYSTEM=="tty", ATTRS{idVendor}=="1a86", ATTRS{idProduct}=="7523", SYMLINK+="smartbox-uno", MODE="0666"',
  ].join('\n') + '\n';
  const FIXED_RULE = [
    '# SmartBox EDU: Arduino Uno -> /dev/smartbox-uno',
    '# Reference fix for Lab 3: only the stand service account (group smartbox) may open the port.',
    'SUBSYSTEM=="tty", ATTRS{idVendor}=="2341", SYMLINK+="smartbox-uno", GROUP="smartbox", MODE="0660"',
    'SUBSYSTEM=="tty", ATTRS{idVendor}=="2a03", SYMLINK+="smartbox-uno", GROUP="smartbox", MODE="0660"',
    'SUBSYSTEM=="tty", ATTRS{idVendor}=="1a86", ATTRS{idProduct}=="7523", SYMLINK+="smartbox-uno", GROUP="smartbox", MODE="0660"',
  ].join('\n') + '\n';

  // ---------------------------------------------------------------- helpers
  function rnd(nHex) {
    const b = new Uint8Array(Math.ceil(nHex / 2));
    (window.crypto || window.msCrypto).getRandomValues(b);
    return Array.from(b, x => x.toString(16).padStart(2, '0')).join('').slice(0, nHex).toUpperCase();
  }
  const pad = (n, w) => String(n).padStart(w || 2, '0');
  function ts() {
    const d = new Date();
    return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()) + 'T' + pad(d.getHours()) + ':' +
      pad(d.getMinutes()) + ':' + pad(d.getSeconds()) + '.' + pad(d.getMilliseconds(), 3);
  }
  const hms = () => ts().slice(11, 19);
  function cleanText(t) { return Array.from(String(t)).filter(c => c.charCodeAt(0) >= 32 && c.charCodeAt(0) < 127).join('').slice(0, MAX_OLED); }
  function hashPw(pw, salt) {    // stand-in for PBKDF2: the browser keeps no plain passwords either
    salt = salt || rnd(16);
    let h1 = 0xdeadbeef, h2 = 0x41c6ce57;
    const s = salt + ':' + pw;
    for (let r = 0; r < 2000; r++) for (let i = 0; i < s.length; i++) {
      const c = s.charCodeAt(i) + r;
      h1 = Math.imul(h1 ^ c, 2654435761); h2 = Math.imul(h2 ^ c, 1597334677);
    }
    h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
    h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
    return 'sim_pbkdf2$' + salt + '$' + (h2 >>> 0).toString(16).padStart(8, '0') + (h1 >>> 0).toString(16).padStart(8, '0');
  }
  function verifyPw(pw, stored) {
    if (!stored) return false;
    const p = stored.split('$');
    return p.length === 3 && hashPw(pw, p[1]) === stored;
  }
  const octal = n => '0' + (n & 0o777).toString(8).padStart(3, '0');

  // ---------------------------------------------------------------- events bus
  const listeners = {};
  function on(type, fn) { (listeners[type] = listeners[type] || []).push(fn); return () => { listeners[type] = listeners[type].filter(f => f !== fn); }; }
  function emit(type, data) { (listeners[type] || []).forEach(fn => { try { fn(data); } catch (e) { console.error(e); } }); }

  // ---------------------------------------------------------------- persistent state
  let S = null;
  function freshState(user, teacherHash) {
    const flags = {};
    Object.keys(FLAG_KEYS).forEach(k => { flags[k] = 'SBX{' + FLAG_KEYS[k] + '-' + rnd(8).toLowerCase() + '}'; });
    const pw = 'lab-' + String(1000 + parseInt(rnd(4), 16) % 9000);
    return {
      v: 1,
      user: user || 'student01',
      teacherHash: teacherHash || null,
      flags,
      settings: {
        gate_mode: 'static', door2_mode: 'uid', rf_static_code: 'A5C3F1', rf_tx_counter: '0', rf_rx_counter: '0',
        nfc_key: 'FFFFFFFFFFFF', rf_key: rnd(4), lab4_note: 'maintenance flag ' + flags.L4_DBFILE,
      },
      cards: [
        { uid: '04A1B2C3', kind: 'RFID', owner: 'student-1', door: 1, active: 1, secret: null },
        { uid: DIRECTOR_DEMO, kind: 'NFC', owner: 'director', door: 2, active: 1, secret: null },
      ],
      ir_codes: { E619FF00: 'OPEN_GATE' },
      events: [], nextId: 1,
      submissions: {}, attempts: {},
      udevRule: WEAK_RULE, udevNote: 'weak',
      panel: { hash: hashPw(pw), default: true, debug: true },
      panelDefaultPw: pw,
      db: { dir: 0o755, file: 0o644 },
      wallet: { myUid: '5A' + rnd(6), magicUid: '' },
      cardBlocks: {},      // block 4 written on genuine physical cards: uid -> 32 hex
      milestones: {},
      home: {},            // student's files: name -> {content, kind, snapshot}
      started: Date.now(),
    };
  }
  function load() {
    try { const j = JSON.parse(localStorage.getItem(STORE) || 'null'); if (j && j.v === 1) return j; } catch (e) { }
    return null;
  }
  let saveTimer = 0;
  function save() { clearTimeout(saveTimer); saveTimer = setTimeout(() => { try { localStorage.setItem(STORE, JSON.stringify(S)); } catch (e) { } }, 150); }

  // ---------------------------------------------------------------- users, groups, files (for Labs 3 and 4)
  function groups() {
    return { root: ['root'], smartbox: ['smartbox'], dialout: ['pi'], users: ['pi', S.user], students: [S.user], sudo: ['pi'],
      plugdev: ['pi'], pi: ['pi'], [S.user]: [S.user] };
  }
  function primaryGroup(u) { return u === 'root' ? 'root' : u; }
  function groupsOf(u) { const g = groups(); return Object.keys(g).filter(k => g[k].includes(u) || k === primaryGroup(u)); }
  function canAccess(user, st, want) {     // want: 4 read, 2 write, 1 exec
    if (user === 'root') return true;
    let bits;
    if (st.owner === user) bits = (st.mode >> 6) & 7;
    else if (groupsOf(user).includes(st.group)) bits = (st.mode >> 3) & 7;
    else bits = st.mode & 7;
    return (bits & want) === want;
  }

  // udev: which rule lines match the Uno, and what /dev/smartbox-uno looks like afterwards
  function globMatch(pat, s) {
    const re = '^' + pat.replace(/[.+^${}()|\\]/g, '\\$&').replace(/\*/g, '.*').replace(/\?/g, '.') + '$';
    try { return new RegExp(re).test(s); } catch (e) { return false; }
  }
  function parseRule(text) {
    const lines = [];
    String(text).split('\n').forEach(raw => {
      const line = raw.trim();
      if (!line || line.startsWith('#')) return;
      lines.push(line.split(',').map(t => t.trim()).filter(Boolean));
    });
    return lines;
  }
  function udevDevice() {
    const st = { exists: false, owner: 'root', group: 'dialout', mode: 0o660, real: '/dev/' + UNO.kernel, lines: [] };
    parseRule(S.udevRule).forEach(tokens => {
      let match = true;
      const assign = [];
      tokens.forEach(t => {
        let m;
        if ((m = t.match(/^SUBSYSTEM=="(.*)"$/))) match = match && m[1] === 'tty';
        else if ((m = t.match(/^KERNEL=="(.*)"$/))) match = match && globMatch(m[1], UNO.kernel);
        else if ((m = t.match(/^ATTRS\{idVendor\}=="(.*)"$/))) match = match && m[1].toLowerCase() === UNO.vendor;
        else if ((m = t.match(/^ATTRS\{idProduct\}=="(.*)"$/))) match = match && m[1].toLowerCase() === UNO.product;
        else assign.push(t);
      });
      if (!match) return;
      st.lines.push(tokens.join(', '));
      assign.forEach(t => {
        let m;
        if (/^SYMLINK\+="smartbox-uno"$/.test(t)) st.exists = true;
        else if ((m = t.match(/^GROUP="(.*)"$/))) st.group = m[1];
        else if ((m = t.match(/^OWNER="(.*)"$/))) st.owner = m[1];
        else if ((m = t.match(/^MODE="(0[0-7]{3})"$/))) st.mode = parseInt(m[1], 8);
      });
    });
    return st;
  }
  function serviceHasUno() { const d = udevDevice(); return d.exists && canAccess('smartbox', d, 6); }

  // sbx-apply-udev validator (same rules as the real helper)
  const UDEV_ALLOWED = [/^SUBSYSTEM=="tty"$/, /^KERNEL=="tty(ACM|USB)[0-9*]*"$/, /^ATTRS\{idVendor\}=="[0-9a-f]{4}"$/,
    /^ATTRS\{idProduct\}=="[0-9a-f]{4}"$/, /^SYMLINK\+="smartbox-uno"$/, /^GROUP="[a-z_][a-z0-9_-]{0,31}"$/,
    /^OWNER="[a-z_][a-z0-9_-]{0,31}"$/, /^MODE="0[0-7]{3}"$/];
  function validateUdev(text) {
    if (text.length > 4096) return { error: 'rule file too large' };
    const rules = [];
    const lines = text.split('\n');
    for (let n = 1; n <= lines.length; n++) {
      const line = lines[n - 1].trim();
      if (!line || line.startsWith('#')) continue;
      const tokens = line.split(',').map(t => t.trim()).filter(Boolean);
      for (const t of tokens) {
        if (!UDEV_ALLOWED.some(p => p.test(t))) {
          return { error: 'line ' + n + ': not allowed: ' + t.slice(0, 60) + '\n  allowed: SUBSYSTEM=="tty", KERNEL==, ATTRS{idVendor}==, ATTRS{idProduct}==, SYMLINK+="smartbox-uno", GROUP=, OWNER=, MODE="0NNN"' };
        }
      }
      const keys = tokens.map(t => t.split('=')[0].replace(/[+!]+$/, ''));
      if (!keys.includes('SUBSYSTEM') || !keys.some(k => k.startsWith('ATTRS{idVendor}')))
        return { error: 'line ' + n + ': every rule must match SUBSYSTEM=="tty" and ATTRS{idVendor}' };
      if (!keys.includes('SYMLINK')) return { error: 'line ' + n + ': keep SYMLINK+="smartbox-uno", the stand service finds the Uno by this name' };
      if (new Set(keys).size !== keys.length) return { error: 'line ' + n + ': a key is repeated' };
      const g = groups();
      for (const t of tokens) {
        let m;
        if ((m = t.match(/^GROUP="(.*)"$/)) && !g[m[1]]) return { error: 'line ' + n + ': group ' + m[1] + ' does not exist' };
        if ((m = t.match(/^OWNER="(.*)"$/)) && !['root', 'smartbox', 'pi', S.user].includes(m[1])) return { error: 'line ' + n + ': user ' + m[1] + ' does not exist' };
      }
      rules.push(tokens.join(', '));
    }
    if (!rules.length) return { error: 'no rules in the input' };
    if (rules.length > 8) return { error: 'at most 8 rule lines' };
    return { rules };
  }

  // ---------------------------------------------------------------- the Uno (firmware behaviour)
  const uno = {
    oled: ['SmartBox EDU', '', ''],
    nfcAuth: false, nfcKey: 'FFFFFFFFFFFF', enrollPending: null,
    act: { gate: { open: false, t: null }, door1: { open: false, t: null }, door2: { open: false, t: null } },
    lastUid: '', lastUidT: 0,
    up(line) {                 // the Uno prints a line on its serial port
      emit('serial', { dir: 'up', line });
      if (core.linkKind() === 'uno') setTimeout(() => core.handleLine(line), 25 + Math.random() * 40);
      else emit('toast', { kind: 'warn', text: 'Uno отправила «' + line + '», но служба стенда не держит её порт (стенд в эмуляции).' });
    },
    setMsg(t) {
      const lines = ['', '', ''];
      for (let i = 0; i < 3 && t.length; i++) { lines[i] = t.slice(0, 21); t = t.slice(21); }
      this.oled = lines;
      emit('oled', lines);
    },
    actuate(name) {
      const a = this.act[name];
      clearTimeout(a.t);
      if (!a.open) { a.open = true; emit('actuator', { name, open: true }); }
      a.t = setTimeout(() => { a.open = false; emit('actuator', { name, open: false }); }, OPEN_MS + 350);
    },
    write(l) {                 // a line arrives on the Uno's serial port (from the stand service or anyone with the port)
      emit('serial', { dir: 'down', line: l });
      if (l === 'PING') return this.up('PONG');
      if (!l.startsWith('CMD:')) return this.up('ERR:SYNTAX');
      const c = l.slice(4);
      if (c === 'OPEN_GATE') this.actuate('gate');
      else if (c === 'OPEN_DOOR1') this.actuate('door1');
      else if (c === 'OPEN_DOOR2') this.actuate('door2');
      else if (c.startsWith('OLED_MSG:')) this.setMsg(c.slice(9));
      else if (c.startsWith('NFC_KEY:')) {
        if (/^[0-9A-Fa-f]{12}$/.test(c.slice(8))) { this.nfcKey = c.slice(8).toUpperCase(); return this.up('ACK:NFC_KEY'); }
        return this.up('ERR:BAD_KEY');
      } else if (c === 'NFC_MODE:AUTH' || c === 'NFC_MODE:UID') this.nfcAuth = c.endsWith('AUTH');
      else if (c.startsWith('NFC_ENROLL:')) {
        const tok = c.slice(11);
        this.enrollPending = /^[0-9A-Fa-f]{32}$/.test(tok) ? tok.toUpperCase() : null;
        return this.up(this.enrollPending ? 'ACK:NFC_ENROLL' : 'ERR:BAD_TOKEN');
      } else return this.up('ERR:UNKNOWN');
      this.up('ACK:' + (c.startsWith('OLED_MSG:') ? 'OLED_MSG' : c));
    },
    dedupe(uid) {
      if (uid === this.lastUid && Date.now() - this.lastUidT < 1500) return true;
      this.lastUid = uid; this.lastUidT = Date.now();
      return false;
    },
    // physical events (3D model, wallet, remote)
    tapRc522(card) {
      emit('tap', { reader: 'rc522', card }); milestone('l2_present');
      if (this.dedupe(card.uid)) return;
      this.up('RFID:' + card.uid);
    },
    tapPn532(card) {           // card: {uid, genuine}. Genuine MIFARE Classic keeps block 4 in S.cardBlocks
      emit('tap', { reader: 'pn532', card }); milestone('l2_present');
      if (this.dedupe(card.uid)) return;
      if (this.enrollPending) {
        const tok = this.enrollPending; this.enrollPending = null;
        if (card.genuine && this.nfcKey === 'FFFFFFFFFFFF') {
          S.cardBlocks[card.uid] = tok; save();
          return this.up('ACK:ENROLL:' + card.uid);
        }
        return this.up('ERR:ENROLL');
      }
      if (this.nfcAuth) {
        const blk = card.genuine && this.nfcKey === 'FFFFFFFFFFFF' ? S.cardBlocks[card.uid] : null;
        return this.up('NFC:' + card.uid + ':' + (blk || 'AUTHFAIL'));
      }
      this.up('NFC:' + card.uid);
    },
    ir(code) { emit('irbeam', { code }); this.up('IR:' + code); },
  };

  // ---------------------------------------------------------------- 433 MHz (rf433.py)
  function rollingPress(key, ctr) { ctr += 1; return { ctr, code: pad(ctr.toString(16).toUpperCase(), 4) + pad((((ctr * 0x9E37) ^ key) & 0xFFFF).toString(16).toUpperCase(), 4) }; }
  function rollingCheck(key, rx, code) {
    if (!/^[0-9A-Fa-f]{8}$/.test(code)) return { ok: false };
    const c = parseInt(code.slice(0, 4), 16), mac = parseInt(code.slice(4), 16);
    if (mac !== (((c * 0x9E37) ^ key) & 0xFFFF)) return { ok: false };
    if (!(rx < c && c <= rx + 16)) return { ok: false };
    return { ok: true, ctr: c };
  }
  const air = { frames: [], seq: 0, put(code) { this.seq++; const f = [this.seq, hms(), code]; this.frames.push(f); if (this.frames.length > 300) this.frames.shift(); emit('air', f); }, since(n) { return this.frames.filter(f => f[0] > n); } };

  // ---------------------------------------------------------------- core (core.py)
  const rfTimes = [];
  let enroll = null;           // [owner, token, deadline]
  const sent = {};
  let alive = false, lastPong = 0, since = Date.now();
  const emuLink = {            // EmulatedLink: answers when the service could not open the real port
    write(s) {
      let r = null;
      if (s === 'PING') r = 'PONG';
      else if (s.startsWith('CMD:OLED_MSG:')) r = 'ACK:OLED_MSG';
      else if (['CMD:OPEN_GATE', 'CMD:OPEN_DOOR1', 'CMD:OPEN_DOOR2', 'CMD:NFC_MODE:AUTH', 'CMD:NFC_MODE:UID'].includes(s)) r = 'ACK:' + s.slice(4);
      else if (s.startsWith('CMD:NFC_KEY:')) r = 'ACK:NFC_KEY';
      else if (s.startsWith('CMD:NFC_ENROLL:')) r = 'ACK:NFC_ENROLL';
      else r = s.startsWith('CMD:') ? 'ERR:UNKNOWN' : 'ERR:SYNTAX';
      setTimeout(() => core.handleLine(r), 20);
    },
  };
  const core = {
    oled: 'SmartBox EDU',
    linkKind() { return serviceHasUno() ? 'uno' : 'emulation'; },
    get(k) { return S.settings[k] !== undefined ? S.settings[k] : ''; },
    set(k, v) { S.settings[k] = String(v); save(); },
    event(source, value, decision) {
      const e = { id: S.nextId++, ts: ts(), source, value, decision };
      S.events.push(e);
      if (S.events.length > 1500) S.events.splice(0, S.events.length - 1500);
      save(); emit('event', e);
      return e;
    },
    send(line) {
      if (line.startsWith('CMD:OLED_MSG:')) this.oled = line.slice(13);
      else if (['CMD:OPEN_GATE', 'CMD:OPEN_DOOR1', 'CMD:OPEN_DOOR2'].includes(line)) sent[line.slice(4)] = Date.now();
      if (this.linkKind() === 'uno') uno.write(line); else emuLink.write(line);
    },
    grant(cmd, text) { this.send(cmd); this.send('CMD:OLED_MSG:' + cleanText(text)); },
    showFlag(key, why) { this.event('FLAG', why + ': flag shown on the stand screen', 'INFO'); this.send('CMD:OLED_MSG:FLAG ' + S.flags[key]); emit('flagshown', key); },
    syncNfc() { this.send('CMD:NFC_KEY:' + this.get('nfc_key')); this.send('CMD:NFC_MODE:' + (this.get('door2_mode') === 'sector' ? 'AUTH' : 'UID')); },
    handleLine(line) {
      if (!line) return;
      if (line.startsWith('HELLO')) { alive = true; lastPong = Date.now(); this.event('LINK', line, 'INFO'); this.syncNfc(); emit('state'); return; }
      if (line === 'PONG') { const was = alive; alive = true; lastPong = Date.now(); if (!was) emit('state'); return; }
      if (line.startsWith('ACK:ENROLL:')) return this.finishEnroll(line.slice(11).trim().toUpperCase());
      if (['ACK:OPEN_GATE', 'ACK:OPEN_DOOR1', 'ACK:OPEN_DOOR2'].includes(line)) {
        const what = line.slice(4);
        if (Date.now() - (sent[what] || 0) > 5000) {
          this.event('LAB3', 'the Uno executed ' + what + ' that the stand never sent (direct port access)', 'DENY');
          this.showFlag('L3_ATTACK', 'lab 3 direct port access');
          milestone('l3_direct');
          return;
        }
      }
      if (line.startsWith('ACK:') || line.startsWith('ERR:')) {
        if (line === 'ERR:ENROLL') { enroll = null; this.event('ENROLL', 'failed: not a MIFARE Classic card or wrong key', 'DENY'); return; }
        if (line === 'ACK:OLED_MSG' || line === 'ACK:NFC_KEY' || line.startsWith('ACK:NFC_MODE') || line === 'ACK:NFC_ENROLL') return;   // routine, kept out of the log for readability
        this.event('LINK', line.slice(0, 60), 'INFO');
        return;
      }
      if (line.indexOf(':') < 0) { this.event('LINK', 'garbage ' + cleanText(line).slice(0, 40), 'INFO'); return; }
      const i = line.indexOf(':'), kind = line.slice(0, i), val = line.slice(i + 1);
      if (kind === 'NFC') { const p = val.trim().toUpperCase().split(':'); this.card('NFC', p[0], p.length > 1 ? p[1] : null); }
      else if (kind === 'RFID') this.card('RFID', val.trim().toUpperCase(), null);
      else if (kind === 'IR') this.ir(val.trim().toUpperCase());
      else this.event('LINK', 'unknown ' + cleanText(line).slice(0, 40), 'INFO');
    },
    findCard(uid, kind) { return S.cards.find(c => c.uid === uid && c.kind === kind); },
    card(kind, uid, block) {
      const r = S.cards.find(c => c.uid === uid && c.kind === kind && c.active);
      const sector = kind === 'NFC' && this.get('door2_mode') === 'sector';
      emit('cardseen', { kind, uid });
      if (r && sector) {
        if (block && block !== 'AUTHFAIL' && r.secret && block === r.secret.toUpperCase()) {
          this.event(kind, uid + ' sector OK', 'GRANT');
          this.grant('CMD:OPEN_DOOR2', 'OK ' + r.owner);
          if (r.owner !== 'director') milestone('l2_sector_ok');
        } else {
          const why = !block ? 'no sector data' : (block === 'AUTHFAIL' ? 'sector auth failed' : (!r.secret ? 'card not enrolled' : 'sector data mismatch'));
          this.event(kind, uid + ' ' + why, 'DENY');
          this.send('CMD:OLED_MSG:DENIED ' + uid);
          if (r.owner === 'director') milestone('l2_clone_blocked');
        }
      } else if (r) {
        this.event(kind, uid, 'GRANT');
        this.grant('CMD:OPEN_DOOR' + (r.door === 2 ? 2 : 1), 'OK ' + r.owner);
        if (kind === 'NFC' && r.door === 2 && r.owner === 'director') {
          this.showFlag('L2_ATTACK', 'lab 2 door 2 opened with the director\'s UID');
          milestone('l2_clone_ok');
        }
        if (kind === 'RFID' && r.owner !== 'student-1') milestone('l2_own_card');
      } else {
        this.event(kind, uid, 'DENY');
        this.send('CMD:OLED_MSG:DENIED ' + uid);
      }
    },
    ir(code) {
      const a = S.ir_codes[code];
      if (a && ['OPEN_GATE', 'OPEN_DOOR1', 'OPEN_DOOR2'].includes(a)) { this.event('IR', code, 'GRANT'); this.grant('CMD:' + a, 'IR ' + code); }
      else { this.event('IR', code, a === undefined ? 'DENY' : 'INFO'); this.send('CMD:OLED_MSG:IR ' + code); }
    },
    rfReceive(code) {
      let ok;
      if (this.get('gate_mode') === 'rolling') {
        const r = rollingCheck(parseInt(this.get('rf_key'), 16), parseInt(this.get('rf_rx_counter'), 10), code);
        ok = r.ok; if (ok) this.set('rf_rx_counter', r.ctr);
      } else ok = code === this.get('rf_static_code');
      this.event('RF433', code, ok ? 'GRANT' : 'DENY');
      if (ok) this.grant('CMD:OPEN_GATE', 'GATE OPEN');
      return ok;
    },
    ownerPress() {
      let code;
      if (this.get('gate_mode') === 'rolling') {
        const r = rollingPress(parseInt(this.get('rf_key'), 16), parseInt(this.get('rf_tx_counter'), 10));
        this.set('rf_tx_counter', r.ctr); code = r.code;
      } else code = this.get('rf_static_code');
      emit('rfwave', { from: 'owner', code });
      air.put(code);
      milestone('l1_owner');
      return this.rfReceive(code);
    },
    transmit(code) {
      const now = Date.now();
      if (rfTimes.length === 4 && now - rfTimes[0] < 2000) return null;
      rfTimes.push(now); if (rfTimes.length > 4) rfTimes.shift();
      emit('rfwave', { from: 'student', code });
      air.put(code);
      const ok = this.rfReceive(code);
      if (ok) {
        if (this.get('gate_mode') === 'static') { this.showFlag('L1_ATTACK', 'lab 1 gate opened by a replayed frame'); milestone('l1_replay'); }
        else { this.showFlag('BONUS_FORGE', 'bonus: gate opened by a forged rolling frame'); milestone('bonus'); }
      } else if (this.get('gate_mode') === 'rolling') milestone('l1_replay_blocked');
      return ok;
    },
    startEnroll(owner) {
      const token = rnd(32);
      enroll = [owner, token, Date.now() + 30000];
      this.send('CMD:NFC_ENROLL:' + token);
      this.event('ENROLL', 'waiting for a card for ' + owner, 'INFO');
      emit('enroll', { owner, deadline: enroll[2] });
    },
    isDirector(uid, kind) { const r = this.findCard(uid, kind || 'NFC'); return !!r && r.owner.toLowerCase() === 'director'; },
    finishEnroll(uid) {
      if (!enroll || Date.now() > enroll[2] || !UID_RE.test(uid)) { this.event('ENROLL', 'unexpected card ' + uid.slice(0, 20), 'INFO'); enroll = null; return; }
      const owner = enroll[0], token = enroll[1];
      enroll = null; emit('enroll', null);
      if (this.isDirector(uid)) { this.event('ENROLL', 'refused: ' + uid + ' is the director\'s card', 'DENY'); return; }
      const ex = this.findCard(uid, 'NFC');
      if (ex) { ex.owner = owner; ex.door = 2; ex.active = 1; ex.secret = token; }
      else S.cards.push({ uid, kind: 'NFC', owner, door: 2, active: 1, secret: token });
      save();
      this.event('ENROLL', uid + ' enrolled for door 2 (' + owner + ')', 'INFO');
      this.send('CMD:OLED_MSG:ENROLLED ' + uid);
      milestone('l2_enroll');
    },
    expireEnroll() { if (enroll && Date.now() > enroll[2]) { enroll = null; emit('enroll', null); this.event('ENROLL', 'timeout: no card presented', 'INFO'); } },
    setMode(what, value) {
      if (what === 'gate' && (value === 'static' || value === 'rolling')) {
        if (value !== this.get('gate_mode')) { this.set('gate_mode', value); this.set('rf_tx_counter', 0); this.set('rf_rx_counter', 0); }
        this.event('CONFIG', 'gate_mode=' + value, 'INFO');
        if (value === 'rolling') milestone('l1_rolling');
        emit('state'); return true;
      }
      if (what === 'door2' && (value === 'uid' || value === 'sector')) {
        this.set('door2_mode', value);
        this.event('CONFIG', 'door2_mode=' + value, 'INFO');
        this.syncNfc();
        if (value === 'sector') milestone('l2_sector');
        emit('state'); return true;
      }
      return false;
    },
  };

  // ---------------------------------------------------------------- milestones (lab progress)
  function milestone(name) {
    if (!S.milestones[name]) { S.milestones[name] = Date.now(); save(); emit('milestone', name); }
  }

  // ---------------------------------------------------------------- service: status, checks, sockets
  function status() {
    return {
      version: '2.0-web', link: core.linkKind(), port: core.linkKind() === 'uno' ? '/dev/smartbox-uno' : null,
      alive: alive && Date.now() - lastPong < 15000, since: Math.floor(since / 1000),
      gate_mode: core.get('gate_mode'), door2_mode: core.get('door2_mode'), oled: core.oled, mode: 'lab',
    };
  }
  function check(n) {
    const lines = []; let ok = true;
    if (n === '1') {
      const mode = core.get('gate_mode'); ok = mode === 'rolling';
      lines.push('[' + (ok ? 'OK' : 'FAIL') + '] gate receiver mode: ' + mode);
    } else if (n === '2') {
      const mode = core.get('door2_mode');
      const enrolled = S.cards.filter(c => c.kind === 'NFC' && c.door === 2 && c.active && c.secret).length;
      ok = mode === 'sector' && enrolled > 0;
      lines.push('[' + (mode === 'sector' ? 'OK' : 'FAIL') + '] door 2 mode: ' + mode);
      lines.push('[' + (enrolled ? 'OK' : 'FAIL') + '] door 2 cards with a sector secret: ' + enrolled);
    } else if (n === '3') {
      const d = udevDevice();
      if (!d.exists) { ok = false; lines.push('[FAIL] /dev/smartbox-uno not found: the Uno must be connected to the Pi'); }
      else {
        const g = groups();
        const members = new Set((g[d.group] || []).concat(['root', 'smartbox', 'pi', S.user].filter(u => primaryGroup(u) === d.group)));
        const extra = d.mode & 0o060 ? Array.from(members).filter(u => u !== 'smartbox').sort() : [];
        lines.push('[' + (d.mode & 0o007 ? 'FAIL' : 'OK') + '] other users: mode ' + octal(d.mode));
        lines.push('[' + (extra.length ? 'FAIL' : 'OK') + '] group ' + d.group + ': ' + (extra.length ? 'also ' + extra.join(', ') : 'only the stand service'));
        const isAlive = serviceHasUno() && alive;
        lines.push('[' + (isAlive ? 'OK' : 'FAIL') + '] stand service talks to the Uno');
        ok = !(d.mode & 0o007) && !extra.length && isAlive;
      }
    } else if (n === '4') {
      const a = S.panel;
      const items = [[!a.default && !!a.hash, 'panel password changed from the default'], [!a.debug, 'panel debug mode off'],
        [!(S.db.dir & 0o007), 'database folder closed to other users (' + octal(S.db.dir) + ')'],
        [!(S.db.file & 0o007), 'database file closed to other users (' + octal(S.db.file) + ')']];
      ok = items.every(i => i[0]);
      items.forEach(i => lines.push('[' + (i[0] ? 'OK' : 'FAIL') + '] ' + i[1]));
    } else return { passed: false, lines: ['labs are 1, 2, 3, 4'] };
    const res = { passed: ok, lines };
    if (ok) { res.flag = S.flags['L' + n + '_FIX']; core.event('CHECK', 'lab ' + n + ' passed', 'INFO'); milestone('l' + n + '_check'); }
    return res;
  }
  function submit(text) {
    text = String(text).trim();
    const key = FLAG_RE.test(text) ? Object.keys(S.flags).find(k => S.flags[k] === text) : null;
    const u = S.user;
    S.attempts[u] = S.attempts[u] || [0, 0];
    S.attempts[u][key ? 0 : 1]++;
    if (key) {
      S.submissions[u] = S.submissions[u] || {};
      if (!S.submissions[u][key]) S.submissions[u][key] = ts().replace('T', ' ').slice(0, 19);
      core.event('SCORE', u + ' submitted a flag', 'INFO');
      milestone('flag_' + key);
      emit('score');
    }
    save();
    return key;
  }
  function getLog(n) { return S.events.slice(-Math.max(1, Math.min(n || 20, 200))).reverse().map(e => [e.id, e.ts, e.source, e.value, e.decision]); }

  // student socket (lab_command) — returns the same strings as the real stand
  function labCommand(line) {
    const p = line.trim().split(/\s+/).filter(Boolean);
    if (!p.length) return 'ERR:EMPTY';
    const c = p[0].toUpperCase();
    if (c === 'CHECK' && p.length === 2) return JSON.stringify(check(p[1]));
    if (c === 'SUBMIT' && p.length === 2) { const k = submit(p[1]); return k ? 'ACCEPTED ' + k : 'WRONG'; }
    if (c === 'WHOAMI') return S.user;
    if (c === 'STATUS') { const st = status(); return JSON.stringify({ link: st.link, alive: st.alive, gate_mode: st.gate_mode, door2_mode: st.door2_mode }); }
    if (c === 'LOG') return JSON.stringify(getLog(p[1] && /^\d+$/.test(p[1]) ? parseInt(p[1], 10) : 20));
    if (c === 'RF' && p.length >= 2) {
      const sub = p[1].toUpperCase();
      if (sub === 'FRAMES') return JSON.stringify(air.since(p[2] && /^\d+$/.test(p[2]) ? parseInt(p[2], 10) : 0));
      if (sub === 'OWNER') return core.ownerPress() ? 'OK GRANT' : 'OK DENY';
      if (sub === 'SEND' && p.length === 3) {
        const code = p[2].toUpperCase();
        if (!(HEX_RE.test(code) && code.length >= 4 && code.length <= 16)) return 'ERR:CODE_MUST_BE_4_TO_16_HEX';
        const r = core.transmit(code);
        return r === null ? 'ERR:TOO_FAST' : (r ? 'OK GRANT' : 'OK DENY');
      }
    }
    if (c === 'CONFIG') {
      if (p.length === 1) return JSON.stringify({ gate: core.get('gate_mode'), door2: core.get('door2_mode') });
      if (p.length === 3) return core.setMode(p[1].toLowerCase(), p[2].toLowerCase()) ? 'OK' : 'ERR:BAD_SETTING';
    }
    if (c === 'CARD' && p.length >= 2) {
      const sub = p[1].toUpperCase();
      if (sub === 'LIST') { milestone('l2_list'); return JSON.stringify(S.cards.slice().sort((a, b) => (a.kind + a.uid).localeCompare(b.kind + b.uid)).map(r => [r.uid, r.kind, r.owner, r.door, r.active, r.secret ? 1 : 0])); }
      if (sub === 'ADD' && p.length === 6) {
        const kind = p[2].toUpperCase(), uid = p[3].toUpperCase(), door = p[4], owner = p[5];
        if (!['RFID', 'NFC'].includes(kind) || !UID_RE.test(uid) || !['1', '2'].includes(door) || !OWNER_RE.test(owner)) return 'ERR:USAGE card add RFID|NFC <UID> 1|2 <owner>';
        if (owner.toLowerCase() === 'director' || core.isDirector(uid, kind)) return "ERR:RESERVED the director's card is managed by the teacher only";
        const ex = core.findCard(uid, kind);
        if (ex) { ex.owner = owner; ex.door = parseInt(door, 10); ex.active = 1; } else S.cards.push({ uid, kind, owner, door: parseInt(door, 10), active: 1, secret: null });
        save();
        core.event('CARD', kind + ' ' + uid + ' added for door ' + door + ' (' + owner + ')', 'INFO');
        milestone('l2_add');
        return 'OK';
      }
      if (sub === 'ENROLL' && p.length === 3 && OWNER_RE.test(p[2])) {
        if (p[2].toLowerCase() === 'director') return "ERR:RESERVED the director's card is managed by the teacher only";
        core.startEnroll(p[2]);
        return 'OK present the MIFARE Classic card to the PN532 within 30 s';
      }
    }
    if (c === 'SIM' && p.length === 2) {
      const sim = p[1].toUpperCase();
      if (!SIM_RE.test(sim)) return 'ERR:BAD_SIM_LINE';
      if (sim.startsWith('NFC:') && core.isDirector(sim.slice(4))) return "ERR:YOU_DO_NOT_HAVE_THE_DIRECTORS_CARD (it stays with the teacher; a UID clone is another matter)";
      simInject(sim);
      return 'OK';
    }
    return 'ERR:UNKNOWN (see: sbx help)';
  }
  // On the web stand the Uno is the 3D model, so present/clone act on it (the real stand allows them only in emulation)
  function simInject(sim) {
    const i = sim.indexOf(':'), kind = sim.slice(0, i), val = sim.slice(i + 1);
    if (kind === 'RFID') uno.tapRc522({ uid: val, label: 'RFID ' + val });
    else if (kind === 'NFC') uno.tapPn532({ uid: val, genuine: true, label: 'карта ' + val });
    else if (kind === 'NFCCLONE') uno.tapPn532({ uid: val, genuine: false, label: 'клон ' + val });
    else if (kind === 'IR') uno.ir(val);
  }

  // ---------------------------------------------------------------- panel (panel.py) and sbx-hardening
  const panelSession = { staff: false, default: false };
  const loginTries = [];
  const panel = {
    me() {
      const st = { staff: panelSession.staff };
      if (panelSession.staff && panelSession.default) st.notice = 'Вы вошли с паролем по умолчанию. Так входит любой, кто прочитал наклейку на стенде. ' + S.flags.L4_DEFAULT;
      return st;
    },
    login(pw) {
      if (loginTries.length === 5 && Date.now() - loginTries[0] < 60000) return { status: 429, reply: 'ERR:TOO_MANY_ATTEMPTS_WAIT_A_MINUTE' };
      pw = String(pw).slice(0, 128);
      if (S.panel.hash && verifyPw(pw, S.panel.hash)) {
        panelSession.staff = true; panelSession.default = S.panel.default;
        if (S.panel.default) milestone('l4_login');
        return { status: 200, reply: 'OK' };
      }
      loginTries.push(Date.now()); if (loginTries.length > 5) loginTries.shift();
      return { status: 403, reply: S.panel.hash ? 'ERR:WRONG_PASSWORD' : 'ERR:PANEL_PASSWORD_NOT_SET' };
    },
    logout() { panelSession.staff = false; panelSession.default = false; },
    debug() {
      if (!S.panel.debug) return null;
      milestone('l4_debug');
      return { service: 'smartbox-panel', debug: true, python: '3.11.2', database: '/var/lib/smartbox/access.db',
        core_socket: '/run/smartbox/core.sock', auth_file: '/etc/smartbox/panel-auth.json', listen: '10.42.0.1:80',
        note: 'diagnostics left enabled after commissioning', build_tag: S.flags.L4_DEBUG };
    },
    action(name) {
      if (!panelSession.staff) return { status: 401, reply: 'ERR:LOGIN_REQUIRED' };
      const map = { gate: 'CMD:OPEN_GATE', door1: 'CMD:OPEN_DOOR1', door2: 'CMD:OPEN_DOOR2' };
      if (name === 'owner') return { status: 200, reply: core.ownerPress() ? 'OK GRANT' : 'OK DENY' };
      if (!map[name]) return { status: 404, reply: 'ERR:NOT_FOUND' };
      core.event('PANEL', map[name], 'INFO'); core.send(map[name]);
      return { status: 200, reply: 'OK' };
    },
    oledText(text) {
      if (!panelSession.staff) return { status: 401, reply: 'ERR:LOGIN_REQUIRED' };
      text = cleanText(text);
      if (!text) return { status: 400, reply: 'ERR:EMPTY_OR_NON_LATIN' };
      core.send('CMD:OLED_MSG:' + text); core.event('PANEL', 'OLED ' + text, 'INFO');
      return { status: 200, reply: 'OK', text };
    },
    sim(line) {
      if (!panelSession.staff) return { status: 401, reply: 'ERR:LOGIN_REQUIRED' };
      line = String(line).trim().toUpperCase();
      if (!/^(RFID|NFC):[0-9A-F]{8,20}$|^IR:[0-9A-F]{8}$/.test(line)) return { status: 400, reply: 'ERR:BAD_SIM_LINE' };
      if (core.linkKind() !== 'emulation') return { status: 200, reply: 'ERR:SIM_ONLY_IN_EMULATION' };
      setTimeout(() => core.handleLine(line), 20);
      return { status: 200, reply: 'OK' };
    },
    events(limit) { return S.events.slice(-Math.max(1, Math.min(limit || 60, 500))).reverse(); },
  };
  const hardening = {
    state() {
      const a = S.panel;
      return [[!a.default && !!a.hash, 'panel password is not the training default', 'sudo sbx-hardening password'],
        [!a.debug, 'panel debug page is off', 'sudo sbx-hardening debug off'],
        [!(S.db.dir & 0o007) && !(S.db.file & 0o007), 'database closed to other users (folder ' + octal(S.db.dir) + ', access.db ' + octal(S.db.file) + ', access.db-wal ' + octal(S.db.file) + ')', 'sudo sbx-hardening dbperms']];
    },
    password(a, b) {
      if (a !== b) return 'does not match';
      if (a.length < 10 || /^\d+$/.test(a) || /^[A-Za-z]+$/.test(a) || !/^[\x20-\x7e]+$/.test(a)) return 'at least 10 characters, latin letters and digits mixed';
      if (a === S.panelDefaultPw) return 'this is the training default password, choose another';
      S.panel.hash = hashPw(a); S.panel.default = false; save();
      panelSession.staff = false;
      core.event('LAB', 'lab4 panel password changed by ' + S.user, 'INFO');
      milestone('l4_pw'); emit('state');
      return null;
    },
    debugOff() { S.panel.debug = false; save(); core.event('LAB', 'lab4 panel debug off by ' + S.user, 'INFO'); milestone('l4_dbg_off'); emit('state'); },
    dbperms() { S.db.dir = 0o750; S.db.file = 0o640; save(); core.event('LAB', 'lab4 database permissions closed by ' + S.user, 'INFO'); milestone('l4_perms'); emit('state'); },
  };

  // ---------------------------------------------------------------- Lab 3: rule install, direct port access
  function applyUdev(text) {
    const v = validateUdev(text);
    if (v.error) return { error: v.error };
    S.udevRule = '# SmartBox EDU Lab 3: rule installed by ' + S.user + ' at ' + ts().replace('T', ' ').slice(0, 19) + ' via sbx-apply-udev\n' + v.rules.join('\n') + '\n';
    S.udevNote = 'student'; save();
    restartCore();
    core.event('LAB', 'lab3 udev rule installed by ' + S.user, 'INFO');
    milestone('l3_rule'); emit('state');
    const d = udevDevice();
    return { rules: v.rules.length, device: d };
  }
  function portWrite(line) {   // a student writes straight into the Uno port (echo ... > /dev/smartbox-uno)
    const d = udevDevice();
    if (!d.exists) return 'No such file or directory';
    if (!canAccess(S.user, d, 2)) return 'Permission denied';
    String(line).split('\n').map(s => s.replace(/\r$/, '')).filter(Boolean).forEach(l => uno.write(l));
    return null;
  }
  function restartCore() {      // systemctl restart smartbox-core: the service reopens the port (or falls back to emulation)
    since = Date.now(); alive = false;
    const k = core.linkKind();
    core.event('LINK', 'connected ' + k, 'INFO');
    if (k === 'uno') setTimeout(() => uno.up('HELLO SMARTBOX 2'), 300);
    else setTimeout(() => core.handleLine('HELLO SMARTBOX 2'), 300);
  }

  // ---------------------------------------------------------------- teacher (smartbox-lab, smartbox-reset)
  const teacher = {
    hasPassword() { return !!S.teacherHash; },
    setPassword(pw) { S.teacherHash = hashPw(pw); save(); },
    login(pw) { return verifyPw(pw, S.teacherHash); },
    labState() {
      return { 1: core.get('gate_mode'), 2: core.get('door2_mode'), 3: S.udevNote,
        4: (S.panel.default ? 'TRAINING DEFAULT password' : 'password changed') + ', debug ' + (S.panel.debug ? 'ON' : 'off') + ', database folder ' + octal(S.db.dir) + ' file ' + octal(S.db.file) };
    },
    set(n, v) {
      if (n === 1) return core.setMode('gate', v);
      if (n === 2) return core.setMode('door2', v);
      if (n === 3) { S.udevRule = v === 'weak' ? WEAK_RULE : FIXED_RULE; S.udevNote = v; save(); restartCore(); core.event('LAB', 'lab3 udev rule set to ' + v + ' by teacher', 'INFO'); emit('state'); return true; }
      if (n === 4) {
        if (v === 'weak') { S.panel = { hash: hashPw(S.panelDefaultPw), default: true, debug: true }; S.db = { dir: 0o755, file: 0o644 }; }
        else { S.panel.debug = false; S.db = { dir: 0o750, file: 0o640 }; }
        save(); core.event('LAB', 'lab4 set to ' + v + ' by teacher', 'INFO'); emit('state'); return true;
      }
      return false;
    },
    director(uid) {
      uid = String(uid).trim().toUpperCase();
      if (!UID_RE.test(uid)) return false;
      S.cards = S.cards.filter(c => !(c.uid === uid && c.kind === 'NFC' && c.owner !== 'director'));
      S.cards.forEach(c => { if (c.owner === 'director' && c.kind === 'NFC') c.uid = uid; });
      save(); core.event('LAB', 'director card set by teacher', 'INFO'); emit('state'); return true;
    },
    reset(keepStudent) {
      const user = keepStudent ? S.user : 'student01', th = S.teacherHash;
      S = freshState(user, th);
      save(); boot();
      emit('reset');
    },
    flags() { return S.flags; },
    scoreboard() {
      const users = Object.keys(S.submissions);
      if (!users.includes(S.user)) users.push(S.user);
      return users.map(u => ({ user: u, solved: S.submissions[u] || {}, total: Object.keys(S.submissions[u] || {}).length, wrong: (S.attempts[u] || [0, 0])[1] }))
        .sort((a, b) => b.total - a.total || a.user.localeCompare(b.user));
    },
  };

  // ---------------------------------------------------------------- boot
  function boot() {
    uno.oled = ['SmartBox EDU', '', '']; uno.nfcAuth = false; uno.enrollPending = null;
    Object.values(uno.act).forEach(a => { clearTimeout(a.t); a.open = false; });
    emit('oled', uno.oled);
    ['gate', 'door1', 'door2'].forEach(n => emit('actuator', { name: n, open: false }));
    enroll = null; air.frames = []; air.seq = 0;
    core.oled = 'SmartBox EDU';
    restartCore();
    emit('state');
  }
  function init() {
    S = load() || freshState();
    save();
    boot();
    setInterval(() => {                // the service loop: PING every 5 s, enrolment timeout, link watchdog
      if (core.linkKind() === 'uno') uno.write('PING'); else emuLink.write('PING');
      core.expireEnroll();
      if (alive && Date.now() - lastPong > 15000) { alive = false; core.event('LINK', 'no answer from ' + core.linkKind(), 'INFO'); }
      emit('tick');
    }, 5000);
  }

  window.SBX = {
    init, on, emit, FLAG_KEYS, FLAG_TITLES, DIRECTOR_DEMO, WEAK_RULE, FIXED_RULE, UNO,
    get S() { return S; },
    core, uno, air, panel, hardening, teacher, status, check, submit, labCommand, getLog,
    udevDevice, serviceHasUno, validateUdev, applyUdev, portWrite, canAccess, groups, groupsOf, octal, milestone,
    setUser(u) { S.user = u; save(); emit('state'); },
    enrollActive() { return enroll ? { owner: enroll[0], deadline: enroll[2] } : null; },
    ownCards() {                // what the student physically has in the "wallet"
      const w = S.wallet;
      return [
        { id: 'student', uid: '04A1B2C3', genuine: true, label: 'Карта student-1', note: 'RFID, уже зарегистрирована для двери 1' },
        { id: 'mine', uid: w.myUid, genuine: true, label: 'Моя карта MIFARE Classic', note: 'настоящая карта, на неё можно записать секрет (enroll)' },
        { id: 'magic', uid: w.magicUid || '', genuine: false, label: 'Карта-болванка (Magic)', note: 'копирует только UID, секрет сектора не переносит' },
        { id: 'unknown', uid: '7C1E44A9', genuine: true, label: 'Чужая карта из кармана', note: 'не зарегистрирована нигде' },
      ];
    },
  };
})();
