/* SmartBox EDU web: the student's SSH session on the stand Pi (student01@smartbox).
 * sbx (identical output to software/pi/app/sbx.py), sudo sbx-apply-udev / sbx-hardening, and the Linux
 * commands the labs need: ls -l, cat, cp, readlink, id, getent, ps, nano, echo > /dev/smartbox-uno,
 * printf and $(( )) arithmetic (bonus), sqlite3 (Lab 4), curl (panel /debug). Virtual files only. */
'use strict';
(function () {
  const S = () => window.SBX.S;
  const X = () => window.SBX;
  const home = () => '/home/' + S().user;
  const DATE = 'Dec 19 10:02';

  const RF433_SRC = `"""433 MHz receiver interface for the barrier (Lab 1). Real CC1101 driver is NOT included: wiring is on SPI0, /dev/spidev0.0
(see docs/SmartBox_Сборка_и_пайка.pdf) but a driver (e.g. via spidev) is a student task. RfSim reproduces the lab behaviour in software."""
import queue


class StaticRemote:
    """Fixed code: replay always works."""
    def __init__(self, code="A5C3F1"): self.code = code
    def press(self): return self.code


class RollingRemote:
    """Toy rolling code: HMAC-less counter + keyed mix (teaching model, not real KeeLoq)."""
    def __init__(self, key=0x5EED, counter=0): self.key, self.ctr = key, counter
    def press(self):
        self.ctr += 1
        return "%04X%04X" % (self.ctr, (self.ctr * 0x9E37 ^ self.key) & 0xFFFF)


class RollingVerifier:
    WINDOW = 16
    def __init__(self, key=0x5EED, counter=0): self.key, self.ctr = key, counter
    def check(self, code):
        try: c, mac = int(code[:4], 16), int(code[4:], 16)
        except ValueError: return False
        if mac != ((c * 0x9E37 ^ self.key) & 0xFFFF): return False
        if not (self.ctr < c <= self.ctr + self.WINDOW): return False   # replay of an old frame fails here
        self.ctr = c
        return True
`;
  const CONF = `# SmartBox EDU stand configuration (smartbox-mode, smartbox-lab read it)
LAB_IFACE=wlan0
MGMT_IFACE=eth0
LAB_SSID=SmartBox-LAB
LAB_ADDR=10.42.0.1
LAB_DOMAIN=smartbox.lab
PANEL_PORT_LAB=80
TEACHER_PORT_LAB=8088
UNO_DEVICE=/dev/smartbox-uno
UNO_BAUD=115200
# Lab 2: UID of the teacher's real MIFARE card "director" (door 2); empty = demo UID 04D4E5F607A8B9
DIRECTOR_UID=
STUDENT_PREFIX=student
STUDENT_COUNT=12
`;
  const README = () => `Добро пожаловать на стенд SmartBox EDU, ${S().user}.

  sbx help          все команды стенда
  sbx task 1        задание лабораторной 1 (2, 3, 4; --advanced для продвинутого уровня)
  sbx status        связь с Uno и режимы лабораторных
  help              команды этого терминала

Файлы стенда: /opt/smartbox (программы), /var/lib/smartbox (база), /etc/smartbox (настройки),
правило udev для Uno: /etc/udev/rules.d/99-smartbox.rules
`;

  // ------------------------------------------------------------ virtual file system
  function dbFile(name) {
    return { type: 'file', owner: 'smartbox', group: 'smartbox', get mode() { return S().db.file; }, size: name === 'access.db' ? 61440 : (name === 'access.db-wal' ? 0 : 32768), db: name === 'access.db' };
  }
  function node(path) {
    const s = S(), h = home();
    if (path === h || path.startsWith(h + '/')) {
      if (path === h) return { type: 'dir', owner: s.user, group: s.user, mode: 0o750 };
      const name = path.slice(h.length + 1);
      if (name === 'README.txt') return { type: 'file', owner: s.user, group: s.user, mode: 0o644, text: README() };
      const f = s.home[name];
      if (!f) return null;
      return f.snapshot ? { type: 'file', owner: s.user, group: s.user, mode: 0o644, size: 61440, snapshot: f.snapshot, home: name }
        : { type: 'file', owner: s.user, group: s.user, mode: 0o644, text: f.content, home: name };
    }
    const dev = X().udevDevice();
    const T = {
      '/': { type: 'dir', owner: 'root', group: 'root', mode: 0o755 },
      '/home': { type: 'dir', owner: 'root', group: 'root', mode: 0o755 },
      '/home/pi': { type: 'dir', owner: 'pi', group: 'pi', mode: 0o700 },
      '/etc': { type: 'dir', owner: 'root', group: 'root', mode: 0o755 },
      '/etc/hostname': { type: 'file', owner: 'root', group: 'root', mode: 0o644, text: 'smartbox\n' },
      '/etc/udev': { type: 'dir', owner: 'root', group: 'root', mode: 0o755 },
      '/etc/udev/rules.d': { type: 'dir', owner: 'root', group: 'root', mode: 0o755 },
      '/etc/udev/rules.d/99-smartbox.rules': { type: 'file', owner: 'root', group: 'root', mode: 0o644, text: s.udevRule },
      '/etc/smartbox': { type: 'dir', owner: 'root', group: 'smartbox', mode: 0o755 },
      '/etc/smartbox/smartbox.conf': { type: 'file', owner: 'root', group: 'root', mode: 0o644, text: CONF },
      '/etc/smartbox/panel-auth.json': { type: 'file', owner: 'root', group: 'smartbox', mode: 0o640, text: '' },
      '/etc/smartbox/lab4-default.hash': { type: 'file', owner: 'root', group: 'root', mode: 0o600, text: '' },
      '/etc/smartbox/teacher.hash': { type: 'file', owner: 'root', group: 'smartbox', mode: 0o640, text: '' },
      '/etc/smartbox/secrets.env': { type: 'file', owner: 'root', group: 'root', mode: 0o600, text: '' },
      '/var': { type: 'dir', owner: 'root', group: 'root', mode: 0o755 },
      '/var/lib': { type: 'dir', owner: 'root', group: 'root', mode: 0o755 },
      '/var/lib/smartbox': { type: 'dir', owner: 'smartbox', group: 'smartbox', mode: s.db.dir },
      '/var/lib/smartbox/access.db': dbFile('access.db'),
      '/var/lib/smartbox/access.db-wal': dbFile('access.db-wal'),
      '/var/lib/smartbox/access.db-shm': dbFile('access.db-shm'),
      '/var/lib/smartbox/flags.json': { type: 'file', owner: 'smartbox', group: 'smartbox', mode: 0o600, text: '' },
      '/var/lib/smartbox/score.db': { type: 'file', owner: 'smartbox', group: 'smartbox', mode: 0o600, text: '', size: 12288 },
      '/opt': { type: 'dir', owner: 'root', group: 'root', mode: 0o755 },
      '/opt/smartbox': { type: 'dir', owner: 'root', group: 'root', mode: 0o755 },
      '/opt/smartbox/app': { type: 'dir', owner: 'root', group: 'root', mode: 0o755 },
      '/opt/smartbox/app/rf433.py': { type: 'file', owner: 'root', group: 'root', mode: 0o644, text: RF433_SRC },
      '/opt/smartbox/labs': { type: 'dir', owner: 'root', group: 'root', mode: 0o755 },
      '/opt/smartbox/labs/udev-weak.rules': { type: 'file', owner: 'root', group: 'root', mode: 0o644, text: X().WEAK_RULE },
      '/run': { type: 'dir', owner: 'root', group: 'root', mode: 0o755 },
      '/run/smartbox': { type: 'dir', owner: 'smartbox', group: 'smartbox', mode: 0o755 },
      '/run/smartbox/status.json': { type: 'file', owner: 'smartbox', group: 'smartbox', mode: 0o644, get text() { return JSON.stringify(X().status()); } },
      '/run/smartbox/lab.sock': { type: 'sock', owner: 'smartbox', group: 'smartbox', mode: 0o666 },
      '/run/smartbox/core.sock': { type: 'sock', owner: 'smartbox', group: 'smartbox', mode: 0o660 },
      '/dev': { type: 'dir', owner: 'root', group: 'root', mode: 0o755 },
      '/dev/ttyACM0': { type: 'char', owner: dev.owner, group: dev.group, mode: dev.mode, major: '166, 0' },
    };
    if (dev.exists) T['/dev/smartbox-uno'] = { type: 'link', owner: 'root', group: 'root', mode: 0o777, target: 'ttyACM0' };
    return T[path] || null;
  }
  function children(path) {
    const s = S(), h = home();
    if (path === h) return ['README.txt'].concat(Object.keys(s.home)).sort();
    const all = ['/home/pi', h, '/etc/hostname', '/etc/udev', '/etc/udev/rules.d', '/etc/udev/rules.d/99-smartbox.rules', '/etc/smartbox', '/etc/smartbox/smartbox.conf',
      '/etc/smartbox/panel-auth.json', '/etc/smartbox/lab4-default.hash', '/etc/smartbox/teacher.hash', '/etc/smartbox/secrets.env',
      '/var/lib', '/var/lib/smartbox', '/var/lib/smartbox/access.db', '/var/lib/smartbox/access.db-wal', '/var/lib/smartbox/access.db-shm',
      '/var/lib/smartbox/flags.json', '/var/lib/smartbox/score.db', '/opt/smartbox', '/opt/smartbox/app', '/opt/smartbox/app/rf433.py',
      '/opt/smartbox/labs', '/opt/smartbox/labs/udev-weak.rules', '/run/smartbox', '/run/smartbox/status.json', '/run/smartbox/lab.sock',
      '/run/smartbox/core.sock', '/dev/ttyACM0', '/dev/smartbox-uno', '/home', '/etc', '/var', '/opt', '/run', '/dev'];
    const pref = path === '/' ? '/' : path + '/';
    return all.filter(p => p.startsWith(pref) && p.slice(pref.length).indexOf('/') < 0 && node(p)).map(p => p.slice(pref.length)).sort();
  }
  function norm(path, cwd) {
    if (!path) return cwd;
    if (path === '~') path = home(); else if (path.startsWith('~/')) path = home() + path.slice(1);
    if (!path.startsWith('/')) path = (cwd === '/' ? '' : cwd) + '/' + path;
    const out = [];
    path.split('/').forEach(p => { if (!p || p === '.') return; if (p === '..') out.pop(); else out.push(p); });
    return '/' + out.join('/');
  }
  function resolve(path) {        // follow /dev/smartbox-uno -> /dev/ttyACM0
    const n = node(path);
    if (n && n.type === 'link') return '/dev/' + n.target;
    return path;
  }
  function parentOk(path, user) {  // every directory on the way needs x
    const parts = path.split('/').filter(Boolean);
    let p = '';
    for (let i = 0; i < parts.length - 1; i++) {
      p += '/' + parts[i];
      const n = node(p);
      if (!n) return 'No such file or directory';
      if (!X().canAccess(user, n, 1)) return 'Permission denied';
    }
    return null;
  }
  const lsChar = { dir: 'd', file: '-', link: 'l', char: 'c', sock: 's' };
  function perm(n) {
    const m = n.mode, r = [];
    for (let i = 2; i >= 0; i--) { const b = (m >> (i * 3)) & 7; r.push((b & 4 ? 'r' : '-') + (b & 2 ? 'w' : '-') + (b & 1 ? 'x' : '-')); }
    return (lsChar[n.type] || '-') + r.join('');
  }
  function sizeOf(n) { if (n.type === 'char') return n.major; if (n.type === 'dir') return '4096'; if (n.type === 'link') return String(n.target.length); if (n.size !== undefined) return String(n.size); return String((n.text || '').length); }

  // database view (Lab 4): what sqlite3 sees in access.db
  function dbTables(snap) {
    const s = snap || S();
    return {
      cards: { cols: ['uid', 'kind', 'owner', 'door', 'active', 'secret'], rows: s.cards.map(c => [c.uid, c.kind, c.owner, c.door, c.active, c.secret || '']) },
      ir_codes: { cols: ['code', 'action'], rows: Object.keys(s.ir_codes).map(k => [k, s.ir_codes[k]]) },
      events: { cols: ['id', 'ts', 'source', 'value', 'decision'], rows: s.events.map(e => [e.id, e.ts, e.source, e.value, e.decision]) },
      settings: { cols: ['key', 'value'], rows: Object.keys(s.settings).map(k => [k, s.settings[k]]) },
    };
  }
  const SCHEMA = `CREATE TABLE cards (
  uid    TEXT NOT NULL,
  kind   TEXT NOT NULL CHECK (kind IN ('RFID','NFC')),
  owner  TEXT NOT NULL,
  door   INTEGER NOT NULL DEFAULT 1,
  active INTEGER NOT NULL DEFAULT 1,
  secret TEXT,
  PRIMARY KEY (uid, kind)
);
CREATE TABLE ir_codes (code TEXT PRIMARY KEY, action TEXT NOT NULL);
CREATE TABLE events (id INTEGER PRIMARY KEY AUTOINCREMENT, ts TEXT NOT NULL, source TEXT NOT NULL, value TEXT, decision TEXT NOT NULL);
CREATE TABLE settings (key TEXT PRIMARY KEY, value TEXT NOT NULL);`;
  function runSql(snap, sql) {
    const t = dbTables(snap);
    sql = sql.trim().replace(/;\s*$/, '');
    if (sql === '.tables') return 'cards     events    ir_codes  settings';
    if (sql === '.schema') return SCHEMA;
    if (/^\.schema\s+\w+$/.test(sql)) { const n = sql.split(/\s+/)[1]; return SCHEMA.split(';').filter(x => x.indexOf('TABLE ' + n + ' ') >= 0).map(x => x.trim() + ';').join('\n'); }
    if (sql === '.help') return '.tables   .schema [table]   SELECT ... FROM table [WHERE col=\'value\'] [ORDER BY col [DESC]] [LIMIT n]';
    const m = sql.match(/^select\s+(.+?)\s+from\s+(\w+)(?:\s+where\s+(\w+)\s*=\s*'?([^']*?)'?)?(?:\s+order\s+by\s+(\w+)(\s+desc|\s+asc)?)?(?:\s+limit\s+(\d+))?$/i);
    if (!m) return { err: 'Error: in prepare, this web stand understands: SELECT <cols|*> FROM <table> [WHERE col=\'v\'] [ORDER BY col [DESC]] [LIMIT n], .tables, .schema' };
    const tab = t[m[2].toLowerCase()];
    if (!tab) return { err: 'Error: in prepare, no such table: ' + m[2] };
    let cols = m[1].trim() === '*' ? tab.cols : m[1].split(',').map(c => c.trim().toLowerCase());
    if (/^count\(\*\)$/i.test(m[1].trim())) cols = ['count'];
    for (const c of cols) if (c !== 'count' && tab.cols.indexOf(c) < 0) return { err: 'Error: in prepare, no such column: ' + c };
    let rows = tab.rows.slice();
    if (m[3]) { const ci = tab.cols.indexOf(m[3].toLowerCase()); if (ci < 0) return { err: 'Error: no such column: ' + m[3] }; rows = rows.filter(r => String(r[ci]) === m[4]); }
    if (m[5]) { const ci = tab.cols.indexOf(m[5].toLowerCase()); if (ci >= 0) { rows.sort((a, b) => (a[ci] > b[ci] ? 1 : a[ci] < b[ci] ? -1 : 0)); if (m[6] && /desc/i.test(m[6])) rows.reverse(); } }
    if (m[7]) rows = rows.slice(0, parseInt(m[7], 10));
    if (cols[0] === 'count') return String(rows.length);
    return rows.map(r => cols.map(c => r[tab.cols.indexOf(c)]).join('|')).join('\n');
  }

  // ------------------------------------------------------------ arithmetic $(( )) with BigInt
  function arith(expr) {
    const toks = [];
    const re = /\s*(0[xX][0-9a-fA-F]+|\d+|<<|>>|\*\*|[-+*\/%^&|~()!])/y;
    let i = 0;
    expr = expr.trim();
    while (i < expr.length) {
      re.lastIndex = i;
      const m = re.exec(expr);
      if (!m) throw new Error('syntax error in expression (error token is "' + expr.slice(i) + '")');
      toks.push(m[1]); i = re.lastIndex;
      while (i < expr.length && expr[i] === ' ') i++;
    }
    let p = 0;
    const peek = () => toks[p], take = () => toks[p++];
    function prim() {
      const t = take();
      if (t === undefined) throw new Error('syntax error: operand expected');
      if (t === '(') { const v = bor(); if (take() !== ')') throw new Error('syntax error: ")" expected'); return v; }
      if (t === '-') return -prim();
      if (t === '+') return prim();
      if (t === '~') return ~prim();
      if (t === '!') return prim() === 0n ? 1n : 0n;
      if (/^0[xX]/.test(t)) return BigInt(t);
      if (/^\d+$/.test(t)) return BigInt(t);
      throw new Error('syntax error: operand expected (error token is "' + t + '")');
    }
    function mul() { let v = prim(); while (['*', '/', '%'].includes(peek())) { const o = take(), r = prim(); if (o !== '*' && r === 0n) throw new Error('division by 0'); v = o === '*' ? v * r : o === '/' ? v / r : v % r; } return v; }
    function add() { let v = mul(); while (['+', '-'].includes(peek())) { const o = take(), r = mul(); v = o === '+' ? v + r : v - r; } return v; }
    function sh() { let v = add(); while (['<<', '>>'].includes(peek())) { const o = take(), r = add(); v = o === '<<' ? v << r : v >> r; } return v; }
    function band() { let v = sh(); while (peek() === '&') { take(); v = v & sh(); } return v; }
    function bxor() { let v = band(); while (peek() === '^') { take(); v = v ^ band(); } return v; }
    function bor() { let v = bxor(); while (peek() === '|') { take(); v = v | bxor(); } return v; }
    const v = bor();
    if (p < toks.length) throw new Error('syntax error in expression (error token is "' + toks.slice(p).join(' ') + '")');
    return BigInt.asIntN(64, v).toString();
  }
  function printf(fmt, args) {
    fmt = fmt.replace(/\\n/g, '\n').replace(/\\t/g, '\t').replace(/\\\\/g, '\\');
    let out = '', ai = 0, first = true;
    while (first || ai < args.length) {
      first = false;
      const before = ai;
      out += fmt.replace(/%(-?0?\d*)([sdiXx%])/g, (all, w, c) => {
        if (c === '%') return '%';
        const a = args[ai++];
        let v;
        if (c === 's') v = a === undefined ? '' : String(a);
        else {
          let n = 0n;
          try { n = a === undefined || a === '' ? 0n : BigInt(a); } catch (e) { throw new Error('printf: ' + a + ': invalid number'); }
          v = c === 'X' ? BigInt.asUintN(64, n).toString(16).toUpperCase() : c === 'x' ? BigInt.asUintN(64, n).toString(16) : n.toString();
        }
        const width = parseInt(w.replace('-', ''), 10) || 0;
        if (w.startsWith('-')) return v.padEnd(width);
        return v.padStart(width, w.startsWith('0') && c !== 's' ? '0' : ' ');
      });
      if (ai === before) break;
    }
    return out;
  }

  // ------------------------------------------------------------ tokenizer and expansion
  function tokenize(line) {
    const out = []; let cur = '', q = null, has = false;
    for (let i = 0; i < line.length; i++) {
      const c = line[i];
      if (q) {
        if (c === q) { q = null; continue; }
        if (q === '"' && c === '\\' && i + 1 < line.length && '$`"\\'.indexOf(line[i + 1]) >= 0) { cur += line[++i]; continue; }
        if (q === '"' && c === '$' && line[i + 1] === '(') {   // keep $(...) for later expansion
          const end = matchParen(line, i + 1); cur += line.slice(i, end + 1); i = end; continue;
        }
        cur += c; continue;
      }
      if (c === "'" || c === '"') { q = c; has = true; continue; }
      if (c === '\\' && i + 1 < line.length) { cur += line[++i]; has = true; continue; }
      if (c === '$' && line[i + 1] === '(') { const end = matchParen(line, i + 1); cur += line.slice(i, end + 1); i = end; has = true; continue; }
      if (c === ' ' || c === '\t') { if (cur || has) { out.push(cur); cur = ''; has = false; } continue; }
      if (c === '|' || c === ';' || c === '<' || c === '>' || c === '&') {
        if (cur || has) { out.push(cur); cur = ''; has = false; }
        if (c === '>' && line[i + 1] === '>') { out.push({ op: '>>' }); i++; }
        else if (c === '&' && line[i + 1] === '&') { out.push({ op: '&&' }); i++; }
        else if (c === '&') out.push({ op: '&' });
        else out.push({ op: c });
        continue;
      }
      cur += c;
    }
    if (q) throw new Error('unexpected EOF while looking for matching `' + q + "'");
    if (cur || has) out.push(cur);
    return out;
  }
  function matchParen(s, i) {   // s[i] === '('
    let d = 0;
    for (let j = i; j < s.length; j++) { if (s[j] === '(') d++; else if (s[j] === ')') { d--; if (d === 0) return j; } }
    throw new Error('unexpected EOF while looking for matching `)\'');
  }

  // ------------------------------------------------------------ the shell
  function Shell(io) {
    this.io = io;          // {print(text, cls), clear(), prompt(q, hidden): Promise<string>, edit(name, text): Promise<string|null>, open(tab)}
    this.cwd = home();
    this.history = [];
    this.abort = null;
  }
  Shell.prototype.promptText = function () {
    const c = this.cwd === home() ? '~' : (this.cwd.startsWith(home() + '/') ? '~' + this.cwd.slice(home().length) : this.cwd);
    return S().user + '@smartbox:' + c + '$ ';
  };
  Shell.prototype.expand = async function (word) {
    if (typeof word !== 'string') return word;
    let out = '', i = 0;
    while (i < word.length) {
      if (word[i] === '$' && word[i + 1] === '(' && word[i + 2] === '(') {
        const end = matchParen(word, i + 1);
        out += arith(word.slice(i + 3, end - 1));
        i = end + 1; continue;
      }
      if (word[i] === '$' && word[i + 1] === '(') {
        const end = matchParen(word, i + 1);
        const r = await this.run(word.slice(i + 2, end), true);
        out += r.replace(/\n+$/, '').replace(/\n/g, ' ');
        i = end + 1; continue;
      }
      if (word[i] === '$') {
        const m = word.slice(i).match(/^\$(\w+)/);
        if (m) { out += ({ USER: S().user, HOME: home(), PWD: this.cwd, SHELL: '/bin/bash', HOSTNAME: 'smartbox' })[m[1]] || ''; i += m[0].length; continue; }
      }
      out += word[i++];
    }
    if (out === '~') out = home(); else if (out.startsWith('~/')) out = home() + out.slice(1);
    return out;
  };
  Shell.prototype.exec = async function (line) {
    line = line.trim();
    if (!line) return;
    this.history.push(line);
    try { await this.run(line, false); }
    catch (e) { this.io.print('bash: ' + e.message, 'err'); }
  };
  // run a command line; capture=true returns stdout instead of printing it
  Shell.prototype.run = async function (line, capture) {
    const toks = tokenize(line);
    const seqs = [[]];
    const joins = [];
    toks.forEach(t => { if (t && (t.op === ';' || t.op === '&&')) { seqs.push([]); joins.push(t.op); } else seqs[seqs.length - 1].push(t); });
    let captured = '', lastOk = true;
    for (let k = 0; k < seqs.length; k++) {
      if (k > 0 && joins[k - 1] === '&&' && !lastOk) continue;
      const seq = seqs[k];
      if (!seq.length) continue;
      const stages = [[]];
      seq.forEach(t => { if (t && t.op === '|') stages.push([]); else stages[stages.length - 1].push(t); });
      let stdin = null; lastOk = true;
      for (let si = 0; si < stages.length; si++) {
        const st = stages[si];
        let words = [], outFile = null, append = false, inFile = null;
        for (let i = 0; i < st.length; i++) {
          const t = st[i];
          if (t && (t.op === '>' || t.op === '>>')) { outFile = await this.expand(st[++i]); append = t.op === '>>'; continue; }
          if (t && t.op === '<') { inFile = await this.expand(st[++i]); continue; }
          if (t && t.op === '&') continue;
          words.push(await this.expand(t));
        }
        if (!words.length && !outFile) continue;
        if (inFile !== null) {
          const r = this.readFile(norm(inFile, this.cwd));
          if (r.err) { this.io.print('bash: ' + inFile + ': ' + r.err, 'err'); lastOk = false; break; }
          stdin = r.text;
        }
        const last = si === stages.length - 1;
        const stream = last && !outFile && !capture;
        const res = await this.cmd(words, stdin, stream);
        let out = res.out || '';
        if (res.err) this.io.print(res.err, 'err');
        lastOk = !res.err || res.ok === true;
        if (outFile === '/dev/null') { stdin = ''; continue; }
        if (outFile !== null) {
          const e = this.writeFile(norm(outFile, this.cwd), out, append);
          if (e) { this.io.print('bash: ' + outFile + ': ' + e, 'err'); lastOk = false; }
          stdin = ''; continue;
        }
        if (last) {
          if (capture) captured += out;
          else if (out) this.io.print(out.replace(/\n$/, ''), res.cls);
        } else stdin = out;
      }
    }
    return captured;
  };
  Shell.prototype.readFile = function (path) {
    const user = S().user;
    const pe = parentOk(path, user); if (pe) return { err: pe };
    const n = node(path);
    if (!n) return { err: 'No such file or directory' };
    if (n.type === 'dir') return { err: 'Is a directory' };
    const real = resolve(path), rn = node(real);
    if (rn.type === 'char') return { err: 'binary device: use cat to read it for a few seconds' };
    if (!X().canAccess(user, rn, 4)) return { err: 'Permission denied' };
    if (rn.db) return { err: 'binary file (SQLite database): use sqlite3' };
    if (rn.snapshot) return { err: 'binary file (SQLite database): use sqlite3' };
    return { text: rn.text || '' };
  };
  Shell.prototype.writeFile = function (path, text, append) {
    const real = resolve(path), n = node(real);
    if (n && n.type === 'char') {   // writing into the Uno port (Lab 3)
      const e = X().portWrite(text);
      if (!e) X().milestone('l3_port_write');
      return e;
    }
    const h = home();
    if (!path.startsWith(h + '/') || path.slice(h.length + 1).indexOf('/') >= 0) {
      if (node(path)) return 'Permission denied';
      const pe = parentOk(path, S().user); if (pe) return pe;
      return 'Permission denied';
    }
    const name = path.slice(h.length + 1);
    if (name === 'README.txt') return 'Permission denied';
    const f = S().home[name];
    S().home[name] = { content: (append && f && !f.snapshot ? f.content : '') + text };
    X().emit('state');
    try { localStorage.setItem('smartbox-edu-web-v1', JSON.stringify(S())); } catch (e) { }
    return null;
  };

  // ------------------------------------------------------------ commands
  const HELP = `Команды терминала стенда (виртуальный Raspberry Pi, учётка студента):
  sbx ...                       инструмент стенда (sbx help)
  ls [-l] [путь]  cd  pwd  cat  cp  rm  nano <файл>  readlink -f
  id  whoami  groups  getent group <имя>  ps -o user,cmd -C python3
  echo <текст> [> файл]   printf <формат> <аргументы>   echo $(( выражение ))
  sqlite3 <база> "<SQL>"        только чтение: .tables, .schema, SELECT ...
  curl http://smartbox.lab/<путь>
  sudo sbx-apply-udev < файл    sudo sbx-hardening status|password|debug off|dbperms
  grep  head  tail  wc -l (в конвейере |)   clear  history  date  hostname
Клавиши: Tab дополняет, ↑/↓ история, Ctrl+C прерывает (например sbx rf listen).`;

  Shell.prototype.cmd = async function (w, stdin, stream) {
    const c = w[0], a = w.slice(1);
    const io = this.io, user = S().user, cwd = this.cwd;
    const ok = out => ({ out: out === undefined ? '' : out + (out && !out.endsWith('\n') ? '\n' : '') });
    const fail = err => ({ err });
    switch (c) {
      case undefined: return ok('');
      case 'help': return ok(HELP);
      case 'clear': io.clear(); return ok('');
      case 'history': return ok(this.history.map((h, i) => String(i + 1).padStart(5) + '  ' + h).join('\n'));
      case 'pwd': return ok(cwd);
      case 'whoami': return ok(user);
      case 'hostname': return ok('smartbox');
      case 'date': return ok(new Date().toString());
      case 'uname': return ok(a.includes('-a') ? 'Linux smartbox 6.6.31+rpt-rpi-v8 #1 SMP PREEMPT Debian aarch64 GNU/Linux' : 'Linux');
      case 'exit': case 'logout': return ok('Это окно и есть ваша SSH-сессия: просто переключитесь на другую вкладку.');
      case 'id': {
        const gs = X().groupsOf(user);
        const gid = { root: 0, smartbox: 990, dialout: 20, users: 100, students: 1100, sudo: 27, plugdev: 46, pi: 1000 };
        const g = x => (gid[x] !== undefined ? gid[x] : 1101) + '(' + x + ')';
        return ok('uid=1101(' + user + ') gid=' + g(user) + ' groups=' + [user].concat(gs.filter(x => x !== user)).map(g).join(','));
      }
      case 'groups': return ok((a[0] ? a[0] + ' : ' : '') + X().groupsOf(a[0] || user).join(' '));
      case 'getent': {
        if (a[0] !== 'group') return fail('getent: this stand supports only: getent group <name>');
        const g = X().groups(), ids = { root: 0, smartbox: 990, dialout: 20, users: 100, students: 1100, sudo: 27, plugdev: 46, pi: 1000 };
        const names = a[1] ? [a[1]] : Object.keys(g);
        const lines = names.filter(n => g[n]).map(n => n + ':x:' + (ids[n] !== undefined ? ids[n] : 1101) + ':' + g[n].filter(m => m !== n).join(','));
        if (!lines.length) return { err: '', ok: false, out: '' };
        X().milestone('l3_groups');
        return ok(lines.join('\n'));
      }
      case 'ps': {
        X().milestone('l3_ps');
        const procs = [['root', '/sbin/init'], ['smartbox', 'python3 /opt/smartbox/app/core.py'], ['smartbox', 'python3 /opt/smartbox/app/panel.py'],
          ['smartbox', 'python3 /opt/smartbox/app/teacher.py'], [user, '-bash']];
        if (a.join(' ').indexOf('-C python3') >= 0 || a.includes('python3')) return ok('USER     CMD\n' + procs.filter(p => p[1].startsWith('python3')).map(p => p[0].padEnd(8) + ' ' + p[1]).join('\n'));
        return ok('USER       PID COMMAND\n' + procs.map((p, i) => p[0].padEnd(9) + String(1 + i * 211).padStart(5) + ' ' + p[1]).join('\n'));
      }
      case 'cd': {
        const p = norm(a[0] || '~', cwd), n = node(p);
        if (!n) return fail('bash: cd: ' + (a[0] || '') + ': No such file or directory');
        if (n.type !== 'dir') return fail('bash: cd: ' + a[0] + ': Not a directory');
        const pe = parentOk(p + '/x', user); if (pe || !X().canAccess(user, n, 1)) return fail('bash: cd: ' + a[0] + ': Permission denied');
        this.cwd = p; return ok('');
      }
      case 'ls': {
        const long = a.some(x => /^-\w*l/.test(x)), all = a.some(x => /^-\w*a/.test(x));
        const dirOnly = a.some(x => /^-\w*d/.test(x));
        const paths = a.filter(x => !x.startsWith('-'));
        if (!paths.length) paths.push('.');
        const out = [];
        for (const raw of paths) {
          const p = norm(raw, cwd), pe = parentOk(p, user), n = node(p);
          if (pe && pe !== 'Permission denied' || !n) { out.push({ err: "ls: cannot access '" + raw + "': No such file or directory" }); continue; }
          if (pe) { out.push({ err: "ls: cannot access '" + raw + "': Permission denied" }); continue; }
          if (p === '/dev/smartbox-uno' || p === '/dev/ttyACM0') X().milestone('l3_ls');
          if (p.startsWith('/var/lib/smartbox')) X().milestone('l4_ls');
          const fmt = (name, nn) => long ? perm(nn) + ' 1 ' + nn.owner.padEnd(8) + ' ' + nn.group.padEnd(8) + ' ' + sizeOf(nn).padStart(6) + ' ' + DATE + ' ' + name + (nn.type === 'link' ? ' -> ' + nn.target : '') : name;
          if (n.type !== 'dir' || dirOnly) { out.push(fmt(raw, n)); continue; }
          if (!X().canAccess(user, n, 4)) { out.push({ err: "ls: cannot open directory '" + raw + "': Permission denied" }); continue; }
          const kids = children(p);
          if (paths.length > 1) out.push(raw + ':');
          if (long) out.push('total ' + kids.length * 4);
          kids.forEach(k => { const kn = node((p === '/' ? '' : p) + '/' + k); if (kn && (all || !k.startsWith('.'))) out.push(fmt(k, kn)); });
        }
        const errs = out.filter(x => typeof x !== 'string').map(x => x.err), lines = out.filter(x => typeof x === 'string');
        return { out: lines.length ? (long ? lines.join('\n') : lines.join('  ')) + '\n' : '', err: errs.join('\n') || undefined, ok: !errs.length };
      }
      case 'readlink': {
        const p = norm(a.filter(x => !x.startsWith('-'))[0] || '', cwd), n = node(p);
        if (!n) return { out: '', err: undefined, ok: false };
        return ok(n.type === 'link' ? (a.includes('-f') ? '/dev/' + n.target : n.target) : (a.includes('-f') ? p : ''));
      }
      case 'cat': case 'less': case 'more': case 'head': case 'tail': {
        let lines = null;
        const nArg = a.indexOf('-n') >= 0 ? parseInt(a[a.indexOf('-n') + 1], 10) : 10;
        const files = a.filter((x, i) => !x.startsWith('-') && a[i - 1] !== '-n');
        let text = '';
        if (!files.length) { if (stdin === null) return fail(c + ': reading the keyboard is not supported here, give a file'); text = stdin; }
        for (const f of files) {
          const p = norm(f, cwd), real = resolve(p), rn = node(real);
          if (rn && rn.type === 'char') {          // reading the Uno port for 3 seconds
            const pe = parentOk(p, user);
            if (pe || !X().canAccess(user, rn, 4)) return fail(c + ': ' + f + ': Permission denied');
            if (!X().udevDevice().exists && p === '/dev/smartbox-uno') return fail(c + ': ' + f + ': No such file or directory');
            io.print('(читаю порт Uno 3 секунды... Ctrl+C прервёт)', 'dim');
            const got = [];
            const off = X().on('serial', e => { if (e.dir === 'up') got.push(e.line); });
            await this.sleep(3000);
            off();
            return ok(got.length ? got.join('\n') : '(тишина: Uno ничего не прислала)');
          }
          const r = this.readFile(p);
          if (r.err) return fail(c + ': ' + f + ': ' + r.err);
          if (p === '/etc/udev/rules.d/99-smartbox.rules') X().milestone('l3_rule_read');
          if (p === '/opt/smartbox/app/rf433.py') X().milestone('rf433_read');
          text += r.text;
        }
        lines = text.replace(/\n$/, '').split('\n');
        if (c === 'head') lines = lines.slice(0, nArg);
        if (c === 'tail') lines = lines.slice(-nArg);
        return ok(lines.join('\n'));
      }
      case 'grep': {
        const inv = a.includes('-v'), icase = a.includes('-i');
        const args = a.filter(x => !x.startsWith('-'));
        const pat = args[0];
        if (pat === undefined) return fail('usage: grep [-iv] PATTERN [FILE]');
        let text = stdin;
        if (args[1]) { const r = this.readFile(norm(args[1], cwd)); if (r.err) return fail('grep: ' + args[1] + ': ' + r.err); text = r.text; }
        if (text === null) return fail('grep: give a file or use it in a pipe: ... | grep PATTERN');
        let re; try { re = new RegExp(pat, icase ? 'i' : ''); } catch (e) { re = { test: s => s.indexOf(pat) >= 0 }; }
        const lines = text.split('\n').filter(l => l && re.test(l) !== inv);
        return { out: lines.join('\n') + (lines.length ? '\n' : ''), ok: lines.length > 0 };
      }
      case 'wc': { const t = stdin || ''; const n = t ? t.replace(/\n$/, '').split('\n').length : 0; return ok(String(a.includes('-l') ? n : n + ' ' + t.split(/\s+/).filter(Boolean).length + ' ' + t.length)); }
      case 'echo': {
        const nonl = a[0] === '-n', e = a[0] === '-e';
        const words = a.filter((x, i) => !(i === 0 && (x === '-n' || x === '-e')));
        let t = words.join(' ');
        if (e) t = t.replace(/\\n/g, '\n').replace(/\\t/g, '\t');
        return { out: t + (nonl ? '' : '\n') };
      }
      case 'printf': {
        if (!a.length) return fail('printf: usage: printf format [arguments]');
        try { return { out: printf(a[0], a.slice(1)) }; } catch (e) { return fail(e.message); }
      }
      case 'expr': { try { return ok(arith(a.join(' ').replace(/\\\*/g, '*'))); } catch (e) { return fail('expr: ' + e.message); } }
      case 'cp': {
        const args = a.filter(x => !x.startsWith('-'));
        if (args.length !== 2) return fail('cp: usage: cp SOURCE DEST');
        const src = norm(args[0], cwd);
        let dst = norm(args[1], cwd);
        if (node(dst) && node(dst).type === 'dir') dst = dst + '/' + src.split('/').pop();
        const pe = parentOk(src, user), n = node(src);
        if (pe) return fail("cp: cannot stat '" + args[0] + "': " + pe);
        if (!n) return fail("cp: cannot stat '" + args[0] + "': No such file or directory");
        if (n.type === 'dir') return fail("cp: -r not specified; omitting directory '" + args[0] + "'");
        if (!X().canAccess(user, resolve(src) === src ? n : node(resolve(src)), 4)) return fail("cp: cannot open '" + args[0] + "' for reading: Permission denied");
        const h = home();
        if (!dst.startsWith(h + '/') || dst.slice(h.length + 1).indexOf('/') >= 0) return fail("cp: cannot create regular file '" + args[1] + "': Permission denied");
        const name = dst.slice(h.length + 1);
        if (n.db) {
          const s = S();
          S().home[name] = { snapshot: JSON.parse(JSON.stringify({ cards: s.cards, ir_codes: s.ir_codes, events: s.events.slice(-60), settings: s.settings })) };
          X().milestone('l4_db');
        } else if (n.snapshot) S().home[name] = { snapshot: n.snapshot };
        else S().home[name] = { content: n.text || '' };
        try { localStorage.setItem('smartbox-edu-web-v1', JSON.stringify(S())); } catch (e) { }
        X().emit('state');
        return ok('');
      }
      case 'rm': {
        const files = a.filter(x => !x.startsWith('-'));
        for (const f of files) {
          const p = norm(f, cwd), h = home();
          if (p.startsWith(h + '/') && S().home[p.slice(h.length + 1)]) delete S().home[p.slice(h.length + 1)];
          else if (node(p)) return fail("rm: cannot remove '" + f + "': Permission denied");
          else return fail("rm: cannot remove '" + f + "': No such file or directory");
        }
        X().emit('state'); return ok('');
      }
      case 'touch': { for (const f of a) { const e = this.writeFile(norm(f, cwd), '', true); if (e) return fail("touch: cannot touch '" + f + "': " + e); } return ok(''); }
      case 'chmod': case 'chown': case 'chgrp': return fail(c + ': changing system files needs root. Lab 3: sudo sbx-apply-udev; Lab 4: sudo sbx-hardening');
      case 'nano': case 'vi': case 'vim': {
        if (!a[0]) return fail(c + ': give a file name, e.g. nano ~/99-smartbox.rules');
        const p = norm(a[0], cwd), n = node(p);
        let text = '';
        if (n) { const r = this.readFile(p); if (r.err && r.err !== 'Is a directory') text = ''; else if (r.err) return fail(c + ': ' + r.err); else text = r.text; }
        const h = home();
        const writable = p.startsWith(h + '/') && p.slice(h.length + 1).indexOf('/') < 0 && p !== h + '/README.txt';
        const res = await io.edit(p, text, writable);
        if (res !== null && writable) { const e = this.writeFile(p, res, false); if (e) return fail(c + ': ' + e); if (p.endsWith('.rules')) X().milestone('l3_edit'); }
        return ok(res === null ? '' : (writable ? '[ сохранено ' + p + ' ]' : ''));
      }
      case 'stty': {
        const f = a[a.indexOf('-F') + 1];
        if (f) { const rn = node(resolve(norm(f, cwd))); if (!rn) return fail('stty: ' + f + ': No such file or directory'); if (!X().canAccess(user, rn, 6)) return fail('stty: ' + f + ': Permission denied'); }
        return ok('');
      }
      case 'screen': case 'minicom': case 'picocom': case 'cu':
        return fail(c + ': not installed on this stand. To write to the port: echo CMD:PING > /dev/smartbox-uno ; to read it: cat /dev/smartbox-uno');
      case 'python3': case 'python':
        return fail('python3: the interactive interpreter is not available in the web stand. For hex maths use: printf "%04X" $(( 0x10 * 3 ))');
      case 'systemctl': {
        if (a[0] === 'status') return ok('● smartbox-core.service - SmartBox EDU core\n     Active: active (running)\n   Main PID: 212 (python3)\n     Link: ' + X().status().link);
        return fail('systemctl: ' + (a[0] || '') + ': needs root (Interactive authentication required)');
      }
      case 'curl': case 'wget': return this.curl(a);
      case 'sqlite3': return this.sqlite(a);
      case 'sudo': return this.sudo(a, stdin);
      case 'sbx': return this.sbx(a, stream);
      case 'su': return fail('su: Authentication failure');
      default:
        if (/^\.?\//.test(c)) return fail('bash: ' + c + ': Permission denied');
        return fail('bash: ' + c + ': command not found (список команд: help)');
    }
  };
  Shell.prototype.sleep = function (ms) {
    return new Promise(res => { const t = setTimeout(res, ms); this.abort = () => { clearTimeout(t); res(); }; });
  };
  Shell.prototype.interrupt = function () { if (this.abort) { const f = this.abort; this.abort = null; f(); this.io.print('^C', 'dim'); } };

  Shell.prototype.curl = function (a) {
    const url = a.filter(x => !x.startsWith('-'))[0];
    if (!url) return { err: 'curl: try \'curl http://smartbox.lab/debug\'' };
    const m = url.match(/^(?:https?:\/\/)?(smartbox\.lab|10\.42\.0\.1|localhost|127\.0\.0\.1)(?::\d+)?(\/[^?#]*)?/);
    if (!m) return { err: 'curl: (6) Could not resolve host: ' + url.replace(/^https?:\/\//, '').split('/')[0] + ' (the stand Wi-Fi has no internet)' };
    const path = m[2] || '/';
    const P = window.SBX.panel;
    if (path === '/debug') { const d = P.debug(); return d ? { out: JSON.stringify(d) + '\n' } : { out: '<!doctype html><title>404 Not Found</title><h1>Not Found</h1>\n' }; }
    if (path === '/api/status') return { out: JSON.stringify(window.SBX.status()) + '\n' };
    if (path === '/api/me') return { out: JSON.stringify({ staff: false }) + '\n' };
    if (path === '/api/events') return { out: JSON.stringify({ events: P.events(20) }) + '\n' };
    if (path === '/') return { out: '<!doctype html><html lang="ru"><head><title>SmartBox EDU</title>... (веб-панель: откройте вкладку «Веб-панель»)\n' };
    return { out: '<!doctype html><title>404 Not Found</title><h1>Not Found</h1>\n' };
  };
  Shell.prototype.sqlite = function (a) {
    const file = a.filter(x => !x.startsWith('-'))[0], sql = a.filter(x => !x.startsWith('-')).slice(1).join(' ');
    if (!file) return { err: 'sqlite3: usage: sqlite3 FILE "SQL"' };
    const p = norm(file, this.cwd), user = S().user;
    const pe = parentOk(p, user);
    if (pe) return { err: 'Error: unable to open database "' + file + '": unable to open database file' };
    const n = node(p);
    if (!n) return { err: 'Error: unable to open database "' + file + '": file does not exist (this stand never creates new databases)' };
    if (!n.db && !n.snapshot) return { err: 'Error: file is not a database' };
    if (!window.SBX.canAccess(user, n, 4)) return { err: 'Error: unable to open database "' + file + '": unable to open database file' };
    if (!sql) return { err: 'sqlite3: give the SQL as an argument, e.g.  sqlite3 ' + file + ' ".tables"' };
    const snap = n.snapshot || null;
    const r = runSql(snap, sql);
    if (r && r.err) return { err: r.err };
    if (/settings/i.test(sql)) window.SBX.milestone('l4_settings');
    return { out: r + (r ? '\n' : '') };
  };
  Shell.prototype.sudo = async function (a, stdin) {
    const user = S().user, io = this.io, X = window.SBX;
    if (a[0] === '-l') return { out: 'User ' + user + ' may run the following commands on smartbox:\n    (root) NOPASSWD: /usr/local/sbin/sbx-apply-udev\n    (root) NOPASSWD: /usr/local/sbin/sbx-hardening\n' };
    if (a[0] === 'sbx-apply-udev') {
      if (a.length > 1) return { err: 'sbx-apply-udev: no arguments: give the rule on standard input' };
      if (stdin === null) return { err: 'sbx-apply-udev: give the rule on standard input: sudo sbx-apply-udev < ~/99-smartbox.rules' };
      const r = X.applyUdev(stdin);
      if (r.error) return { err: 'sbx-apply-udev: ' + r.error };
      const d = r.device;
      return { out: 'installed ' + r.rules + ' rule line(s) into /etc/udev/rules.d/99-smartbox.rules, smartbox-core restarted\n' +
        (d.exists ? 'now: /dev/smartbox-uno -> ' + d.real + ' mode ' + X.octal(d.mode) + ' group ' + d.group : 'now: /dev/smartbox-uno does not exist (Uno unplugged, or the rule does not match it)') + '\ncheck it: sbx check 3\n' };
    }
    if (a[0] === 'sbx-hardening') {
      const H = X.hardening, sub = a.slice(1).join(' ');
      if (sub === 'status') return { out: H.state().map(s => '[' + (s[0] ? 'x' : ' ') + '] ' + s[1] + (s[0] ? '' : '   ->  ' + s[2])).join('\n') + '\n' };
      if (sub === 'debug off') { H.debugOff(); return { out: 'panel debug page is off (/debug answers 404)\n' }; }
      if (sub === 'dbperms') { H.dbperms(); return { out: 'database folder 0750, files 0640: only the stand service reads them\n' }; }
      if (sub === 'password') {
        for (let i = 0; i < 3; i++) {
          const p1 = await io.prompt('new panel password: ', true);
          if (p1 === null) return { err: 'sbx-hardening: password not changed' };
          const p2 = await io.prompt('repeat: ', true);
          if (p2 === null) return { err: 'sbx-hardening: password not changed' };
          const e = H.password(p1, p2);
          if (!e) return { out: 'panel password changed (stored as a PBKDF2 hash). Log in again in the panel.\n' };
          io.print(e);
        }
        return { err: 'sbx-hardening: password not changed' };
      }
      return { out: 'Lab 4 helper: fix the web panel configuration by the checklist.\n\n  sudo sbx-hardening status        the checklist with the current state\n  sudo sbx-hardening password      set a new panel password (asked twice, not shown, not stored in clear)\n  sudo sbx-hardening debug off     turn the panel debug page off\n  sudo sbx-hardening dbperms       close the stand database to other users (folder 0750, files 0640)\n' };
    }
    return { err: 'Sorry, user ' + user + ' is not allowed to execute \'' + a.join(' ') + '\' as root on smartbox.\n(allowed: sudo -l)' };
  };

  // ------------------------------------------------------------ sbx (software/pi/app/sbx.py)
  const SBX_DOC = `sbx: SmartBox EDU student tool (Labs 1-4). Talks to the stand core through /run/smartbox/lab.sock.

  sbx task <1|2|3|4> [--advanced]   the lab task: basic level with hints, or advanced (one goal)
  sbx status                        link and current lab modes
  sbx log [N]                       last N events of the stand
  sbx rf listen [SECONDS]           listen to the 433 MHz air (Lab 1)
  sbx rf send <HEX>                 transmit a frame on 433 MHz (Lab 1)
  sbx rf owner                      the gate owner presses the real remote (Lab 1)
  sbx config                        show modes
  sbx config gate static|rolling    gate receiver mode (Lab 1)
  sbx config door2 uid|sector       door 2 check mode (Lab 2)
  sbx card list                     registered cards
  sbx card add RFID|NFC <UID> 1|2 <owner>
  sbx card enroll <owner>           write a secret to a MIFARE Classic card for door 2 (Lab 2, sector mode)
  sbx card present <UID>            present the genuine NFC card (web stand: works always; real stand: emulation only)
  sbx card clone <UID>              present a card that copies only the UID
  sbx check <1|2|3|4>               check your fix (the stand checks it; a passed check gives a flag)
  sbx submit SBX{...}               hand in a flag (the stand knows which account sent it)`;

  Shell.prototype.sbx = async function (a, stream) {
    const X = window.SBX, req = l => X.labCommand(l), io = this.io;
    const c = a[0];
    if (!c || c === '-h' || c === '--help' || c === 'help') return { out: SBX_DOC + '\n' };
    // demo mode (no licence): lab 1 only. No licence module (tests): everything open
    const LIC = window.SBXLicense;
    const LOCKED = n => 'sbx: лаба ' + n + ' открыта в полной версии SmartBox EDU (лицензия колледжа). В демо доступна лаба 1.';
    if ((c === 'task' || c === 'check') && a[1] && LIC && /^[2-4]$/.test(a[1]) && !LIC.labOpen(a[1])) return { err: LOCKED(a[1]) };
    if (c === 'submit' && a.length === 2 && LIC) {
      const fk = Object.keys(X.S.flags).find(k => X.S.flags[k] === a[1]);
      if (fk && !LIC.flagOpen(fk)) return { err: 'sbx: этот флаг засчитывается в полной версии SmartBox EDU (лицензия колледжа). В демо сдаются флаги лабы 1.' };
    }
    if (c === 'task' && a.length >= 2) {
      const t = window.SBX_CONTENT.TASKS[a[1]];
      if (!t) return { err: 'sbx: tasks are 1, 2, 3, 4' };
      const adv = a.includes('--advanced');
      return { out: t.title + '\nУровень: ' + (adv ? 'продвинутый' : 'базовый') + '\n\n' + (adv ? t.advanced : t.basic) + '\n' };
    }
    if (c === 'status') { const j = JSON.parse(req('STATUS')); return { out: '{\n' + Object.keys(j).map(k => ' "' + k + '": ' + JSON.stringify(j[k])).join(',\n') + '\n}\n' }; }
    if (c === 'log') {
      X.milestone('log');
      const rows = JSON.parse(req('LOG ' + (a[1] && /^\d+$/.test(a[1]) ? a[1] : 20)));
      return { out: rows.reverse().map(r => String(r[0]).padStart(5) + '  ' + r[1].replace('T', ' ').slice(0, 19) + '  ' + r[2].padEnd(7) + ' ' + r[4].padEnd(6) + ' ' + r[3]).join('\n') + '\n' };
    }
    if (c === 'rf' && a[1] === 'listen') {
      const secs = a[2] && /^\d+$/.test(a[2]) ? parseInt(a[2], 10) : 30;
      const frames = JSON.parse(req('RF FRAMES 0'));
      let last = frames.length ? frames[frames.length - 1][0] : 0;
      io.print('listening to 433 MHz for ' + secs + ' s (Ctrl+C to stop)...');
      X.milestone('l1_listen');
      const end = Date.now() + secs * 1000;
      let stopped = false;
      const ab = () => { stopped = true; };
      while (Date.now() < end && !stopped) {
        await new Promise(res => { const t = setTimeout(res, 500); this.abort = () => { clearTimeout(t); ab(); res(); }; });
        JSON.parse(req('RF FRAMES ' + last)).forEach(f => { io.print(f[1] + '  frame ' + f[2], 'hl'); last = f[0]; X.milestone('l1_captured'); });
      }
      this.abort = null;
      return { out: '' };
    }
    if (c === 'rf' && a.length === 3 && a[1] === 'send') return { out: req('RF SEND ' + a[2]) + '\n' };
    if (c === 'rf' && a.length === 2 && a[1] === 'owner') return { out: req('RF OWNER') + '\n' };
    if (c === 'config' && a.length === 1) X.milestone('cfg');
    if (c === 'config' && (a.length === 1 || a.length === 3)) return { out: req('CONFIG' + (a.length === 1 ? '' : ' ' + a[1] + ' ' + a[2])) + '\n' };
    if (c === 'card' && a[1] === 'list') {
      const rows = JSON.parse(req('CARD LIST'));
      const pad = (s, n) => String(s).padEnd(n);
      return { out: pad('UID', 16) + ' ' + pad('KIND', 5) + ' ' + pad('OWNER', 16) + ' ' + pad('DOOR', 5) + ' ' + pad('ACTIVE', 7) + ' SECTOR SECRET\n' +
        rows.map(r => pad(r[0], 16) + ' ' + pad(r[1], 5) + ' ' + pad(r[2], 16) + ' ' + pad(r[3], 5) + ' ' + pad(r[4] ? 'yes' : 'no', 7) + ' ' + (r[5] ? 'yes' : '-')).join('\n') + '\n' };
    }
    if (c === 'card' && a.length === 6 && a[1] === 'add') return { out: req('CARD ADD ' + a.slice(2, 6).join(' ')) + '\n' };
    if (c === 'card' && a.length === 3 && a[1] === 'enroll') return { out: req('CARD ENROLL ' + a[2]) + '\n' };
    if (c === 'card' && a.length === 3 && (a[1] === 'present' || a[1] === 'clone')) return { out: req('SIM ' + (a[1] === 'present' ? 'NFC' : 'NFCCLONE') + ':' + a[2].toUpperCase()) + '\n' };
    if (c === 'check' && a.length === 2 && ['1', '2', '3', '4'].includes(a[1])) {
      let pre = '';
      if (a[1] === '3') {
        const d = X.udevDevice();
        if (d.exists) {
          pre = '[INFO] /dev/smartbox-uno -> ' + d.real + '  mode ' + X.octal(d.mode) + '  group ' + d.group + '\n';
          const can = X.canAccess(S().user, d, 6);
          pre += '[' + (can ? 'FAIL' : 'OK') + '] your account ' + (can ? 'CAN' : 'can NOT') + ' open the port\n';
        }
      }
      const r = JSON.parse(req('CHECK ' + a[1]));
      return { out: pre + r.lines.join('\n') + '\n\nRESULT: ' + (r.passed ? 'PASSED' : 'NOT YET') + '\n' + (r.flag ? 'flag: ' + r.flag + '   (hand it in: sbx submit ' + r.flag + ')\n' : ''), cls: r.passed ? 'ok' : undefined };
    }
    if (c === 'submit' && a.length === 2) {
      const reply = req('SUBMIT ' + a[1]);
      return { out: (reply.startsWith('ACCEPTED') ? 'accepted' : 'wrong flag') + ' (account: ' + req('WHOAMI') + ')\n', cls: reply.startsWith('ACCEPTED') ? 'ok' : 'err' };
    }
    return { out: SBX_DOC + '\n', err: undefined };
  };

  const COMPLETE = ['sbx', 'help', 'ls', 'cd', 'pwd', 'cat', 'cp', 'rm', 'nano', 'readlink', 'id', 'whoami', 'groups', 'getent', 'ps', 'echo', 'printf',
    'sqlite3', 'curl', 'sudo', 'grep', 'head', 'tail', 'clear', 'history', 'date', 'systemctl', 'stty'];
  const SBX_SUB = ['task', 'status', 'log', 'rf', 'config', 'card', 'check', 'submit', 'help'];
  Shell.prototype.complete = function (line) {
    const parts = line.split(' ');
    const last = parts[parts.length - 1];
    let pool;
    if (parts.length === 1) pool = COMPLETE;
    else if (parts[0] === 'sbx' && parts.length === 2) pool = SBX_SUB;
    else if (parts[0] === 'sbx' && parts[1] === 'rf' && parts.length === 3) pool = ['listen', 'send', 'owner'];
    else if (parts[0] === 'sbx' && parts[1] === 'card' && parts.length === 3) pool = ['list', 'add', 'enroll', 'present', 'clone'];
    else if (parts[0] === 'sbx' && parts[1] === 'config' && parts.length === 3) pool = ['gate', 'door2'];
    else if (parts[0] === 'sudo' && parts.length === 2) pool = ['sbx-apply-udev', 'sbx-hardening', '-l'];
    else if (parts[0] === 'sudo' && parts[1] === 'sbx-hardening' && parts.length === 3) pool = ['status', 'password', 'debug', 'dbperms'];
    else {          // paths
      const dir = last.indexOf('/') >= 0 ? last.slice(0, last.lastIndexOf('/') + 1) : '';
      const base = norm(dir || '.', this.cwd);
      const n = node(base);
      if (!n || n.type !== 'dir') return line;
      pool = children(base).map(k => dir + k + (node((base === '/' ? '' : base) + '/' + k).type === 'dir' ? '/' : ''));
    }
    const m = pool.filter(p => p.startsWith(last));
    if (m.length === 1) { parts[parts.length - 1] = m[0] + (m[0].endsWith('/') ? '' : ' '); return parts.join(' '); }
    if (m.length > 1) {
      let pre = m[0];
      m.forEach(x => { while (!x.startsWith(pre)) pre = pre.slice(0, -1); });
      if (pre.length > last.length) { parts[parts.length - 1] = pre; return parts.join(' '); }
      this.io.print(m.join('  '), 'dim');
    }
    return line;
  };

  window.SBXShell = Shell;
  window.SBXShellUtil = { arith, printf, tokenize, runSql };
})();
