/* SmartBox EDU web: the interface. Connects the stand logic (sim.js), the 3D model (scene.js), the student's
 * terminal (shell.js) and the texts (content.js): tabs, HUD, hotspots, popovers, web panel, 433 MHz air,
 * labs with self-ticking steps, teacher dashboard, event log. */
'use strict';
(function () {
  const X = window.SBX, C = window.SBX_CONTENT, V = window.SBX3D;
  const $ = s => document.querySelector(s), $$ = s => Array.from(document.querySelectorAll(s));
  const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
  const UI_KEY = 'smartbox-edu-web-ui';
  const ui = Object.assign({ tab: 'stand', welcomed: false, openLab: 1, level: {}, notes: {}, labels: true, dock: true }, (() => { try { return JSON.parse(localStorage.getItem(UI_KEY) || '{}'); } catch (e) { return {}; } })());
  const saveUi = () => { try { localStorage.setItem(UI_KEY, JSON.stringify(ui)); } catch (e) { } };
  const isMobile = () => window.matchMedia('(max-width: 900px)').matches;

  X.init();
  const S = () => X.S;

  // ------------------------------------------------------------------ toasts and clipboard
  function toast(text, kind, actions) {
    const t = document.createElement('div');
    t.className = 'toast ' + (kind || '');
    t.innerHTML = '<span>' + text + '</span>';
    (actions || []).forEach(a => { const b = document.createElement('button'); b.textContent = a[0]; b.onclick = () => { a[1](); t.remove(); }; t.appendChild(b); });
    $('#toasts').appendChild(t);
    setTimeout(() => t.remove(), kind === 'warn' || actions ? 9000 : 4500);
  }
  function copy(text) {
    const done = () => toast('Скопировано: <code>' + esc(text.length > 60 ? text.slice(0, 60) + '…' : text) + '</code>', 'ok');
    if (navigator.clipboard && window.isSecureContext) navigator.clipboard.writeText(text).then(done, fallback); else fallback();
    function fallback() { const ta = document.createElement('textarea'); ta.value = text; document.body.appendChild(ta); ta.select(); try { document.execCommand('copy'); done(); } catch (e) { } ta.remove(); }
  }

  // ------------------------------------------------------------------ tabs and dock
  function setTab(t, keepDock) {
    ui.tab = t; saveUi();
    $$('.tabs button').forEach(b => b.classList.toggle('on', b.dataset.tab === t));
    $$('.pane').forEach(p => p.classList.toggle('on', p.dataset.pane === t));
    if (!keepDock) setDock(true);
    if (t === 'term') { $('#termIn').focus(); setTimeout(() => $('#termIn').focus(), 30); }
    if (t === 'panel') { X.milestone('l4_panel'); renderPage(); }
    if (t === 'teacher') renderTeacher();
    if (t === 'labs') renderLabs();
    if (t === 'air') renderAir();
  }
  function setDock(open) {
    ui.dock = open; saveUi();
    document.body.classList.toggle('dockClosed', !open);
    V.viewOffset = !isMobile() && open ? 0 : 0;
    setTimeout(() => { if (V.ready) V.resize(); }, 220);
  }
  $$('.tabs button').forEach(b => b.onclick = () => setTab(b.dataset.tab));
  $('#dockToggle').onclick = () => setDock(document.body.classList.contains('dockClosed'));

  // ------------------------------------------------------------------ HUD: OLED mirror, chips, enrolment
  function setOled(lines) {
    const box = $('#oledMirror');
    box.innerHTML = lines.map(l => '<div>' + esc(l || '') + '</div>').join('');
    $('#oledBox').classList.toggle('flag', (lines[0] || '').startsWith('FLAG'));
    if (V.ready) V.setOled(lines);
  }
  $('#oledBox').onclick = () => {
    const t = X.uno.oled.join('');
    const m = t.match(/SBX\{[a-z0-9-]+\}/);
    copy(m ? m[0] : t);
  };
  function chips() {
    const st = X.status(), d = X.udevDevice(), p = S().panel, db = S().db;
    const weakPanel = p.default || p.debug || (db.file & 7) || (db.dir & 7);
    const list = [
      [st.link === 'uno' ? 'связь: Uno по USB' : 'связь: эмуляция', st.link === 'uno' ? 'ok' : 'warn', 'Служба стенда держит порт Uno или работает в эмуляции'],
      ['Uno: ' + (st.alive ? 'отвечает' : 'не отвечает'), st.alive ? 'ok' : 'bad', 'PING/PONG раз в 5 секунд'],
      ['шлагбаум: ' + (st.gate_mode === 'rolling' ? 'плавающий код' : 'статический код'), st.gate_mode === 'rolling' ? 'ok' : 'warn', 'Лаба 1'],
      ['дверь 2: ' + (st.door2_mode === 'sector' ? 'проверка сектора' : 'только UID'), st.door2_mode === 'sector' ? 'ok' : 'warn', 'Лаба 2'],
      ['порт Uno: ' + (d.exists ? X.octal(d.mode) + ' ' + d.group : 'нет'), d.exists && !(d.mode & 7) ? 'ok' : 'bad', 'Лаба 3: /dev/smartbox-uno'],
      ['панель: ' + (weakPanel ? 'слабая' : 'закрыта'), weakPanel ? 'warn' : 'ok', 'Лаба 4'],
    ];
    $('#chips').innerHTML = list.map(c => '<span class="chip ' + c[1] + '" title="' + esc(c[2]) + '">' + esc(c[0]) + '</span>').join('');
  }
  let enrollTimer = 0;
  function enrollBox() {
    clearInterval(enrollTimer);
    const box = $('#enrollBox');
    const upd = () => {
      const e = X.enrollActive();
      if (!e) { box.hidden = true; clearInterval(enrollTimer); return; }
      const s = Math.max(0, Math.ceil((e.deadline - Date.now()) / 1000));
      box.hidden = false;
      box.innerHTML = '⏳ Запись секрета для <b>' + esc(e.owner) + '</b>: приложите настоящую карту к PN532, осталось ' + s + ' с. <button id="enrollWallet">Приложить</button>';
      $('#enrollWallet').onclick = ev => openWallet('pn532', ev);
      if (s <= 0) { box.hidden = true; clearInterval(enrollTimer); }
    };
    upd(); enrollTimer = setInterval(upd, 500);
  }

  // ------------------------------------------------------------------ 3D, hotspots, picking
  const HOTS = {
    remote433: ['🚗', 'Пульт 433 МГц'], rc522: ['💳', 'RC522 · дверь 1'], pn532: ['📱', 'PN532 · дверь 2'], ir: ['📺', 'ИК-приёмник'],
    oled: ['🖥', 'Экран'], air: ['📡', 'Эфир 433'], terminal: ['⌨', 'Pi: терминал'], sticker: ['🏷', 'Наклейка'], uno: ['🔌', 'Порт Uno'],
  };
  const hotEls = {};
  Object.keys(HOTS).forEach(id => {
    const b = document.createElement('button');
    b.className = 'hs'; b.dataset.id = id; b.innerHTML = '<span class="ic">' + HOTS[id][0] + '</span>' + HOTS[id][1];
    b.onclick = ev => act(id, ev);
    $('#hot').appendChild(b); hotEls[id] = b;
  });
  $('#hot').classList.toggle('off', !ui.labels);
  function placeHots(project) {
    if (!ui.labels) return;
    const canvasR = $('#c').getBoundingClientRect();
    Object.keys(hotEls).forEach(id => {
      const p = project(id), el = hotEls[id];
      if (!p || p.x < canvasR.left + 10 || p.x > canvasR.right - 10 || p.y < canvasR.top + 20 || p.y > canvasR.bottom) { el.style.display = 'none'; return; }
      el.style.display = ''; el.style.left = p.x + 'px'; el.style.top = p.y + 'px';
    });
  }
  const ok3d = V.init && V.init($('#c'), {
    onFrame: placeHots,
    onHover: (name, e) => {
      const tip = $('#tip');
      const info = partInfo(name);
      if (!name || !info) { tip.hidden = true; return; }
      tip.hidden = false; tip.textContent = info.t + (info.hot ? ' · клик: действие' : '');
      tip.style.left = Math.min(e.clientX + 14, window.innerWidth - 300) + 'px'; tip.style.top = (e.clientY + 14) + 'px';
    },
    onPick: (name, e) => {
      $('#tip').hidden = true;
      if (!name) { closePop(); return; }
      showPart(name);
      const info = partInfo(name);
      if (info && info.hot) act(info.hot, e);
      else if (ui.tab !== 'stand') toast('<b>' + esc(info ? info.t : name) + '</b>: ' + esc(info ? info.d : ''));
    },
  });
  if (!ok3d) { $('#no3d').hidden = false; $('#hot').classList.add('off'); }
  else V.setSticker(S().panelDefaultPw);

  // camera pad: rotate / move / zoom without knowing the mouse tricks
  const camPad = document.createElement('div');
  camPad.className = 'camPad'; camPad.id = 'camPad';
  camPad.innerHTML = '<div class="camHint" id="camHint"></div><div class="camBtns">' +
    '<button data-cam="hand" title="Рука: левая кнопка мыши (или палец) двигает модель, а не крутит">✋</button>' +
    '<button data-cam="up" title="Подвинуть вверх (↑ или W)">▲</button>' +
    '<button data-cam="in" title="Ближе (+ или колесо)">+</button>' +
    '<button data-cam="left" title="Подвинуть влево (← или A)">◀</button>' +
    '<button data-cam="home" title="Показать стенд целиком">⌂</button>' +
    '<button data-cam="right" title="Подвинуть вправо (→ или D)">▶</button>' +
    '<button data-cam="spinL" title="Повернуть">⟲</button>' +
    '<button data-cam="down" title="Подвинуть вниз (↓ или S)">▼</button>' +
    '<button data-cam="out" title="Дальше (− или колесо)">−</button></div>';
  document.body.appendChild(camPad);
  if (!ok3d) camPad.hidden = true;
  function camHintText() {
    const touch = window.matchMedia('(pointer: coarse)').matches;
    $('#camHint').innerHTML = V.ready && V.panMode()
      ? '<b>✋ Рука включена:</b> тяните модель, чтобы подвинуть. Нажмите ✋ ещё раз, чтобы снова крутить.'
      : (touch ? '<b>1 палец</b> крутить · <b>2 пальца</b> двигать и приближать' : '<b>Левая кнопка</b> крутить · <b>правая</b> или ✋ двигать · <b>колесо</b> ближе/дальше');
  }
  camHintText();
  const CAM_STEP = 9;
  const camDo = {
    up: () => V.panBy(0, -CAM_STEP), down: () => V.panBy(0, CAM_STEP), left: () => V.panBy(-CAM_STEP, 0), right: () => V.panBy(CAM_STEP, 0),
    in: () => V.zoomBy(0.97), out: () => V.zoomBy(1 / 0.97), spinL: () => V.rotateBy(0.035),
  };
  let camRep = 0;
  const camStop = () => { clearInterval(camRep); camRep = 0; };
  camPad.querySelectorAll('[data-cam]').forEach(b => {
    const k = b.dataset.cam;
    if (k === 'hand') { b.onclick = () => { V.setPanMode(!V.panMode()); b.classList.toggle('on', V.panMode()); camHintText(); }; return; }
    if (k === 'home') { b.onclick = () => V.view('iso'); return; }
    b.addEventListener('pointerdown', e => { e.preventDefault(); if (!V.ready) return; camStop(); camDo[k](); camRep = setInterval(camDo[k], 30); });
    ['pointerup', 'pointerleave', 'pointercancel'].forEach(ev => b.addEventListener(ev, camStop));
  });
  window.addEventListener('blur', camStop);
  function placeCamPad() {
    const r = $('#c').getBoundingClientRect(), t = $('#table');
    const tr = t ? t.getBoundingClientRect() : null;       // fixed elements have no offsetParent: use the box (0 when hidden)
    const bottom = tr && tr.height ? Math.min(r.bottom, tr.top) - 10 : r.bottom - 12;
    $('#camHint').style.display = r.width < 760 ? 'none' : '';      // a narrow view: buttons only
    camPad.style.left = Math.max(r.left + 8, r.right - camPad.offsetWidth - 12) + 'px';
    camPad.style.top = Math.max(r.top + 8, bottom - camPad.offsetHeight) + 'px';
  }
  window.addEventListener('resize', () => setTimeout(placeCamPad, 60));
  setInterval(placeCamPad, 400);
  // keyboard: arrows / WASD move, + and - zoom (not while typing, not during the presentation)
  document.addEventListener('keydown', e => {
    if (!V.ready || e.ctrlKey || e.metaKey || e.altKey) return;
    const a = document.activeElement || {};
    if (/INPUT|TEXTAREA|SELECT/.test(a.tagName || '') || a.isContentEditable) return;
    if (document.body.classList.contains('presenting') || !$('#modal').hidden) return;
    const k = e.key.length === 1 ? e.key.toLowerCase() : e.key;
    const map = { ArrowUp: 'up', w: 'up', 'ц': 'up', ArrowDown: 'down', s: 'down', 'ы': 'down', ArrowLeft: 'left', a: 'left', 'ф': 'left', ArrowRight: 'right', d: 'right', 'в': 'right', '+': 'in', '=': 'in', '-': 'out', '_': 'out' };
    const m = map[k]; if (!m) return;
    e.preventDefault();
    for (let i = 0; i < 3; i++) camDo[m]();
  });

  function partInfo(name) {
    if (!name) return null;
    let i = C.PARTS[name];
    if (i && i.alias) i = C.PARTS[i.alias];
    return i || null;
  }

  // ------------------------------------------------------------------ actions and popovers
  let popClose = null;
  function closePop() { $('#pop').hidden = true; if (popClose) { popClose(); popClose = null; } }
  function openPop(html, ev, onClose) {
    closePop();
    const p = $('#pop');
    p.innerHTML = html; p.hidden = false;
    const w = p.offsetWidth, h = p.offsetHeight;
    let x, y;
    if (ev && ev.clientX !== undefined && !isMobile()) { x = ev.clientX + 16; y = ev.clientY - 40; }
    else { const r = $('#c').getBoundingClientRect(); x = r.left + (r.width - w) / 2; y = r.top + 70; }
    x = Math.max(10, Math.min(x, window.innerWidth - w - 10)); y = Math.max(66, Math.min(y, window.innerHeight - h - 50));
    p.style.left = x + 'px'; p.style.top = y + 'px';
    p.querySelectorAll('.x').forEach(b => b.onclick = closePop);
    popClose = onClose || null;
    return p;
  }
  document.addEventListener('keydown', e => { if (e.key === 'Escape' && !$('#pop').hidden) closePop(); });

  function act(id, ev) {
    if (id === 'rc522' || id === 'pn532') return openWallet(id, ev);
    if (id === 'wallet') return openWallet(walletReader, ev);
    if (id === 'ir') return openIr(ev);
    if (id === 'remote433') return openRemote(ev);
    if (id === 'oled') return openOled(ev);
    if (id === 'sticker') { if (V.ready) V.focus('sticker'); return openSticker(ev); }
    if (id === 'uno') return openUno(ev);
    if (id === 'terminal') return setTab('term');
    if (id === 'air') return setTab('air');
    if (id === 'panel') return setTab('panel');
  }
  $$('.quick button').forEach(b => b.onclick = ev => act(b.dataset.act, ev));

  let walletReader = 'rc522';
  function openWallet(reader, ev) {
    walletReader = reader || walletReader;
    const draw = () => {
      const cards = X.ownCards();
      const p = openPop('<h3>Приложить карту <button class="x" aria-label="Закрыть">×</button></h3>' +
        '<p>Выберите считыватель и карту. Считыватель отправит в Uno её UID, дальше решает служба стенда.</p>' +
        '<div class="seg"><button data-r="rc522" class="' + (walletReader === 'rc522' ? 'on' : '') + '">RC522 · дверь 1</button><button data-r="pn532" class="' + (walletReader === 'pn532' ? 'on' : '') + '">PN532 · дверь 2</button></div>' +
        '<div class="wallet">' + cards.map(c => '<button class="wcard ' + (c.genuine ? '' : 'clone') + '" data-id="' + c.id + '"><span class="pic"></span><span><b>' + esc(c.label) + '</b><span class="uid">' + (c.uid ? 'UID ' + c.uid : 'UID не записан') + '</span><small>' + esc(c.note) + '</small></span></button>').join('') + '</div>' +
        '<form class="row" id="magicForm"><input id="magicUid" placeholder="UID для болванки (8–20 hex)" value="' + esc(S().wallet.magicUid || '') + '" spellcheck="false"><button>Записать UID</button></form>' +
        '<div class="muted" style="font-size:12px">Карта директора (дверь 2) всегда у преподавателя: настоящей у вас нет.</div>', ev);
      p.querySelectorAll('.seg button').forEach(b => b.onclick = () => { walletReader = b.dataset.r; draw(); });
      p.querySelectorAll('.wcard').forEach(b => b.onclick = () => {
        const c = cards.find(x => x.id === b.dataset.id);
        if (!c.uid) { $('#magicUid').focus(); toast('Сначала запишите на болванку UID.', 'warn'); return; }
        if (walletReader === 'rc522') X.uno.tapRc522({ uid: c.uid, label: c.label }); else X.uno.tapPn532({ uid: c.uid, genuine: c.genuine, label: c.label });
      });
      $('#magicForm').onsubmit = e => {
        e.preventDefault();
        const v = $('#magicUid').value.trim().toUpperCase();
        if (!/^[0-9A-F]{8,20}$/.test(v)) { toast('UID: от 8 до 20 шестнадцатеричных символов (0–9, A–F).', 'err'); return; }
        S().wallet.magicUid = v; X.emit('state'); try { localStorage.setItem('smartbox-edu-web-v1', JSON.stringify(S())); } catch (er) { }
        toast('На болванку записан UID ' + v + '. Сектор с секретом болванка не копирует.', 'ok'); draw();
      };
    };
    draw();
    if (V.ready) V.focusHot(walletReader);
  }
  function openIr(ev) {
    const p = openPop('<h3>ИК-пульт <button class="x" aria-label="Закрыть">×</button></h3><p>Пульт «Car MP3», протокол NEC. Код кнопки уходит в Uno как IR:&lt;8 hex&gt;. Одна кнопка записана в базе и открывает шлагбаум. Какая? Смотрите журнал.</p>' +
      '<div class="irpad">' + C.IR_KEYS.map(k => '<button data-c="' + k[1] + '" title="' + k[1] + '">' + esc(k[0]) + '</button>').join('') + '</div>', ev);
    p.querySelectorAll('.irpad button').forEach(b => b.onclick = () => X.uno.ir(b.dataset.c));
    if (V.ready) V.focusHot('ir');
  }
  function openRemote(ev) {
    const p = openPop('<h3>Пульт владельца 433 МГц <button class="x" aria-label="Закрыть">×</button></h3><p>Владелец в машине нажимает кнопку: кадр уходит в общий эфир, приёмник шлагбаума его проверяет. Слушать эфир и передавать свои кадры можно на вкладке «Эфир 433» или в терминале.</p>' +
      '<button class="bigbtn" id="ownerPress">🔘 Нажать кнопку пульта</button><div class="reply" id="ownerReply"></div><button id="toAir">Открыть «Эфир 433»</button>', ev);
    $('#ownerPress').onclick = () => { const ok = X.core.ownerPress(); const r = $('#ownerReply'); r.textContent = ok ? 'приёмник: GRANT, шлагбаум открыт' : 'приёмник: DENY'; r.className = 'reply ' + (ok ? 'ok' : 'err'); };
    $('#toAir').onclick = () => { closePop(); setTab('air'); };
    if (V.ready) V.focusHot('remote433');
  }
  function openOled(ev) {
    const lines = X.uno.oled;
    const p = openPop('<h3>Экран стенда <button class="x" aria-label="Закрыть">×</button></h3><p>OLED 128×64: 3 строки по 21 символу. Uno пишет то, что прислала служба стенда.</p><div class="oledbox" style="width:100%;cursor:default"><div class="oled" style="font-size:19px">' + lines.map(l => '<div>' + esc(l) + '</div>').join('') + '</div></div><div class="row"><button id="oledCopy">Скопировать текст</button></div>', ev);
    $('#oledCopy').onclick = () => { const t = lines.join(''); const m = t.match(/SBX\{[a-z0-9-]+\}/); copy(m ? m[0] : t); };
    if (V.ready) V.focusHot('oled');
  }
  function openSticker(ev) {
    openPop('<h3>Наклейка на корпусе Pi <button class="x" aria-label="Закрыть">×</button></h3><p>Её наклеил преподаватель при сборке. Так часто делают и на настоящих устройствах.</p>' +
      '<div style="background:#f4f1e8;color:#1b2430;border-radius:8px;padding:12px 14px;border:3px solid #c8c2b0"><b style="font-size:18px">SmartBox EDU</b><div>Панель: http://smartbox.lab</div><div>Wi-Fi: SmartBox-LAB</div><div style="font-family:var(--mono);color:#b3261e;font-weight:700;margin-top:4px">Пароль: ' + esc(S().panelDefaultPw) + '</div></div>' +
      '<div class="row"><button id="stkPanel">Открыть веб-панель</button></div>', ev);
    $('#stkPanel').onclick = () => { closePop(); setTab('panel'); };
  }
  const serialLog = [];
  function openUno(ev) {
    const d = X.udevDevice();
    const p = openPop('<h3>Arduino Uno · порт /dev/smartbox-uno <button class="x" aria-label="Закрыть">×</button></h3>' +
      '<p>Uno ничего не решает сама: выполняет строки протокола от того, кто открыл её порт. Сейчас: ' + (d.exists ? '<code>' + X.octal(d.mode) + ' ' + d.owner + ':' + d.group + '</code>' : 'устройства нет') + '. Ниже живой обмен по порту.</p>' +
      '<div class="serial" id="serialMon"></div><div class="muted" style="font-size:12px;margin-top:6px">↓ жёлтое: в Uno, ↑ голубое: из Uno</div><div class="row"><button id="unoTerm">Терминал</button></div>', ev,
      () => { serialView = null; });
    serialView = $('#serialMon'); drawSerial();
    $('#unoTerm').onclick = () => { closePop(); setTab('term'); };
    if (V.ready) V.focusHot('uno');
  }
  let serialView = null;
  function drawSerial() {
    if (!serialView) return;
    serialView.innerHTML = serialLog.slice(-60).map(s => '<div class="' + (s.dir === 'down' ? 'd' : 'u') + '">' + (s.dir === 'down' ? '↓ ' : '↑ ') + esc(s.line) + '</div>').join('');
    serialView.scrollTop = serialView.scrollHeight;
  }

  // ------------------------------------------------------------------ stand pane: views, parts
  $$('#views button').forEach(b => b.onclick = () => V.ready && V.view(b.dataset.v));
  $('#explode').oninput = e => V.ready && V.setExplode(e.target.value / 100);
  function tog(id, fn, init) { const b = $(id); if (init !== undefined) b.classList.toggle('on', init); b.onclick = () => { b.classList.toggle('on'); fn(b.classList.contains('on')); }; }
  tog('#tWires', v => V.ready && V.setWires(v)); tog('#tGhost', v => V.ready && V.setGhost(v)); tog('#tWire', v => V.ready && V.setWire(v));
  tog('#tSpin', v => V.ready && V.setSpin(v));
  tog('#tLabels', v => { ui.labels = v; saveUi(); $('#hot').classList.toggle('off', !v); if (V.ready) V.redraw(); }, ui.labels);
  function renderParts() {
    const groups = { base: 'Основание', gate: 'Шлагбаум', rooms: 'Здание', shells: 'Сервер', electronics: 'Электроника' };
    const parts = window.SBX_MODEL.parts;
    let html = '';
    Object.keys(groups).forEach(g => {
      const list = parts.filter(p => p.group === g);
      const seen = {};
      html += '<div class="grp"><b>' + groups[g] + '</b>' + list.filter(p => { const k = p.label; if (seen[k]) return false; seen[k] = 1; return true; })
        .map(p => '<button data-n="' + p.name + '"><span class="sw" style="background:' + p.color + '"></span>' + esc((partInfo(p.name) || {}).t || p.label) + '</button>').join('') + '</div>';
    });
    $('#partList').innerHTML = html;
    $$('#partList button').forEach(b => b.onclick = () => { showPart(b.dataset.n); if (V.ready) { V.select(b.dataset.n); V.focus(b.dataset.n); } });
  }
  function showPart(name) {
    const i = partInfo(name), card = $('#partCard');
    if (!i) { card.hidden = true; return; }
    card.hidden = false;
    card.innerHTML = '<h4>' + esc(i.t) + '</h4><p>' + esc(i.d) + '</p>' + (i.hot ? '<button id="partAct">' + HOTS[i.hot][0] + ' ' + HOTS[i.hot][1] + '</button>' : '');
    if (i.hot) $('#partAct').onclick = ev => act(i.hot, ev);
  }

  // ------------------------------------------------------------------ terminal
  const out = $('#termOut'), tin = $('#termIn');
  let busy = false, promptRes = null, hIdx = -1;
  const io = {
    print(text, cls) {
      String(text).split('\n').forEach(line => { const d = document.createElement('div'); d.textContent = line; if (cls) d.className = cls; out.appendChild(d); });
      while (out.childNodes.length > 1500) out.removeChild(out.firstChild);
      $('#term').scrollTop = $('#term').scrollHeight;
    },
    clear() { out.innerHTML = ''; },
    prompt(q, hidden) {
      return new Promise(res => {
        $('#termPrompt').textContent = q; tin.value = ''; tin.classList.toggle('secret', !!hidden);
        $('#termForm').hidden = false; tin.focus();
        promptRes = v => { promptRes = null; tin.classList.remove('secret'); io.print(q + (hidden ? '' : (v === null ? '^C' : v)), 'cmdline'); res(v); };
      });
    },
    edit(path, text, writable) { return openEditor(path, text, writable); },
  };
  const shell = new window.SBXShell(io);
  function showPrompt() { $('#termPrompt').textContent = shell.promptText(); $('#termForm').hidden = false; }
  io.print('SmartBox EDU · Raspberry Pi OS (aarch64) · ssh ' + S().user + '@smartbox.lab', 'dim');
  io.print('Подсказка: sbx help — команды стенда, help — команды терминала, sbx task 1 — первое задание.', 'dim');
  showPrompt();
  $('#termForm').onsubmit = async e => {
    e.preventDefault();
    if (promptRes) { promptRes(tin.value); return; }
    if (busy) return;
    const line = tin.value; tin.value = ''; hIdx = -1;
    const d = document.createElement('div'); d.className = 'cmdline'; d.innerHTML = '<span class="p">' + esc(shell.promptText()) + '</span>' + esc(line); out.appendChild(d);
    busy = true; $('#termForm').hidden = true;
    await shell.exec(line);
    busy = false; showPrompt(); tin.focus();
    X.emit('termcmd', line.trim());
    $('#term').scrollTop = $('#term').scrollHeight;
  };
  tin.addEventListener('keydown', e => {
    if (e.ctrlKey && (e.key === 'c' || e.key === 'C') && !window.getSelection().toString()) {
      e.preventDefault();
      if (promptRes) { promptRes(null); return; }
      if (busy) shell.interrupt(); else { io.print(shell.promptText() + tin.value + '^C', 'cmdline'); tin.value = ''; }
      return;
    }
    if (e.ctrlKey && (e.key === 'l' || e.key === 'L')) { e.preventDefault(); io.clear(); return; }
    if (promptRes) return;
    if (e.key === 'Tab') { e.preventDefault(); tin.value = shell.complete(tin.value); return; }
    if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
      e.preventDefault();
      const h = shell.history; if (!h.length) return;
      hIdx = e.key === 'ArrowUp' ? (hIdx < 0 ? h.length - 1 : Math.max(0, hIdx - 1)) : (hIdx < 0 ? -1 : hIdx + 1);
      if (hIdx >= h.length) hIdx = -1;
      tin.value = hIdx < 0 ? '' : h[hIdx];
    }
  });
  $('#term').addEventListener('click', () => { if (!window.getSelection().toString()) tin.focus(); });
  function toTerminal(cmd) {
    setTab('term');
    tin.value = cmd;
    setTimeout(() => {
      tin.focus();
      const a = cmd.indexOf('<'), b = cmd.indexOf('>', a);
      if (a >= 0 && b > a) tin.setSelectionRange(a, b + 1); else tin.setSelectionRange(cmd.length, cmd.length);
    }, 40);
  }
  async function runInTerminal(cmd) {
    setTab('term');
    if (busy) { toast('В терминале выполняется команда. Нажмите Ctrl+C или подождите.', 'warn'); return; }
    tin.value = cmd; $('#termForm').requestSubmit ? $('#termForm').requestSubmit() : $('#termForm').onsubmit(new Event('submit'));
  }

  function openEditor(path, text, writable) {
    return new Promise(res => {
      const box = modal('<div class="editor"><h2>GNU nano · ' + esc(path) + '</h2>' + (writable ? '' : '<p class="muted">Файл только для чтения: изменения не сохранятся.</p>') +
        '<textarea id="edText" spellcheck="false" aria-label="Текст файла"></textarea>' +
        (path.endsWith('.rules') ? '<div class="row wrap"><button id="edCur">Вставить текущее правило стенда</button><span class="muted" style="font-size:12px">Разрешено: SUBSYSTEM, KERNEL, ATTRS{idVendor}, ATTRS{idProduct}, SYMLINK+="smartbox-uno", GROUP, OWNER, MODE</span></div>' : '') +
        '<div class="actions"><button id="edCancel">Выйти без сохранения (Ctrl+X)</button>' + (writable ? '<button id="edSave" class="primary">Сохранить (Ctrl+O)</button>' : '') + '</div></div>');
      const ta = $('#edText'); ta.value = text; setTimeout(() => ta.focus(), 30);
      const done = v => { closeModal(); res(v); setTimeout(() => tin.focus(), 30); };
      $('#edCancel').onclick = () => done(null);
      if (writable) $('#edSave').onclick = () => done(ta.value);
      if ($('#edCur')) $('#edCur').onclick = () => { ta.value = S().udevRule.split('\n').filter(l => l && !l.startsWith('#')).join('\n') + '\n'; ta.focus(); };
      ta.addEventListener('keydown', e => {
        if (e.ctrlKey && (e.key === 'o' || e.key === 'O' || e.key === 's' || e.key === 'S') && writable) { e.preventDefault(); done(ta.value); }
        if (e.ctrlKey && (e.key === 'x' || e.key === 'X')) { e.preventDefault(); done(null); }
      });
      box.dataset.nofree = '1';
    });
  }

  // ------------------------------------------------------------------ modal
  function modal(html) { $('#modalBox').innerHTML = html; $('#modal').hidden = false; return $('#modalBox'); }
  function closeModal() { $('#modal').hidden = true; $('#modalBox').innerHTML = ''; }
  $('#modal').addEventListener('click', e => { if (e.target.id === 'modal' && !$('#modalBox').dataset.nofree) closeModal(); });

  function welcome() {
    modal('<div class="pitch"><div class="pitchTag">SmartBox EDU · учебный стенд по безопасности систем доступа</div>' +
      '<h2>Взломай пропуск, шлагбаум и сервер. Потом закрой дыры.</h2>' +
      '<p class="pitchLead">Настольная модель офиса с проходной: двери с картами, шлагбаум с радиопультом, ИК-управление и сервер с веб-панелью. Внутри те же уязвимости, что в реальных системах. Студент атакует их своими руками, затем исправляет, а стенд сам проверяет результат.</p>' +
      '<div class="pitchGrid">' +
      '<div><b>🔧 Настоящее железо</b><span>Raspberry Pi 4, Arduino, RFID/NFC, ИК, радио 433 МГц, серво. Корпус печатается на 3D-принтере.</span></div>' +
      '<div><b>🎯 4 лабы + бонус</b><span>Клон карты, повтор радиокадра, прямой доступ к контроллеру, ошибки веб-панели.</span></div>' +
      '<div><b>✅ Автопроверка</b><span>За атаку и за исправление стенд выдаёт флаг. Преподаватель видит результаты всей группы.</span></div>' +
      '<div><b>🌐 Этот сайт</b><span>Точная копия стенда в браузере: можно учиться без железа, дома или на паре.</span></div>' +
      '</div>' +
      '<div class="pitchTour"><b>Знакомство за 3 минуты:</b> 🧭 как устроен стенд → 💳 карты → 📺 ИК → 📡 радио → 🖥 взлом сервера и терминал → 🛡 защита и автопроверка. Всё делается мышкой.</div></div>' +
      '<label class="lbl" for="wName">Ваше имя для журнала стенда (латиницей)</label><input id="wName" value="' + esc(S().user) + '" maxlength="24" spellcheck="false">' +
      '<div class="actions"><button id="wLook">Пропустить</button><button id="wLab">Сразу к лабораторным</button><button id="wCoach" class="primary">▶ Начать знакомство · 3 мин</button></div>');
    const go = tab => {
      const n = $('#wName').value.trim().toLowerCase();
      if (!/^[a-z][a-z0-9_-]{0,23}$/.test(n)) { toast('Имя: латинские буквы, цифры, _ и -, начинается с буквы.', 'err'); return; }
      setUser(n); ui.welcomed = true; saveUi(); closeModal();
      if (tab === 'labs') { ui.openLab = 1; setTab('labs'); } else { setTab('stand'); if (isMobile()) setDock(false); }
      if (tab === 'coach' && window.SBXHands) { setDock(false); window.SBXHands.startCoach(); }
    };
    $('#wLook').onclick = () => go('stand'); $('#wLab').onclick = () => go('labs'); $('#wCoach').onclick = () => go('coach');
  }
  function setUser(n) {
    if (n !== S().user) { X.setUser(n); shell.cwd = '/home/' + n; showPrompt(); }
    $('#userName').textContent = n;
  }
  $('#helpBtn').onclick = welcome;
  $('#userBtn').onclick = welcome;
  $('#flagsBtn').onclick = () => setTab('labs');

  // ------------------------------------------------------------------ web panel (http://smartbox.lab)
  let pagePath = '/';
  $('#addrForm').onsubmit = e => { e.preventDefault(); navigate($('#addr').value); };
  function navigate(url) {
    const m = String(url).trim().match(/^(?:https?:\/\/)?([^\/:]+)(?::(\d+))?(\/[^?#]*)?/);
    if (!m) return;
    const host = m[1], port = m[2];
    pagePath = (m[3] || '/');
    if (!['smartbox.lab', '10.42.0.1'].includes(host)) { $('#page').innerHTML = '<pre>Не удалось открыть «' + esc(host) + '»: у Wi-Fi стенда SmartBox-LAB нет выхода в интернет. Адрес панели: http://smartbox.lab</pre>'; return; }
    if (port === '8088') { $('#page').innerHTML = '<pre>Панель преподавателя (порт 8088): откройте вкладку «Преподаватель».</pre>'; return; }
    $('#addr').value = 'http://' + host + pagePath;
    renderPage();
  }
  function renderPage() {
    const pg = $('#page'), P = X.panel;
    if (pagePath === '/debug') { const d = P.debug(); pg.innerHTML = d ? '<pre>' + esc(JSON.stringify(d, null, 2)) + '</pre>' : '<pre><b>Not Found</b>\n\nThe requested URL was not found on the server.</pre>'; return; }
    if (pagePath === '/api/status') { pg.innerHTML = '<pre>' + esc(JSON.stringify(X.status(), null, 1)) + '</pre>'; return; }
    if (pagePath === '/api/me') { pg.innerHTML = '<pre>' + esc(JSON.stringify(P.me(), null, 1)) + '</pre>'; return; }
    if (pagePath === '/api/events') { pg.innerHTML = '<pre>' + esc(JSON.stringify({ events: P.events(30) }, null, 1)) + '</pre>'; return; }
    if (pagePath !== '/') { pg.innerHTML = '<pre><b>Not Found</b>\n\nThe requested URL was not found on the server.</pre>'; return; }
    const me = P.me();
    pg.innerHTML = '<div class="ph"><h1>SmartBox EDU</h1><span class="pc" id="pMode"></span><span class="pc" id="pLink"></span><span class="pc" id="pAlive"></span><span class="pc" id="pGate"></span><span class="pc" id="pDoor"></span></div>' +
      '<div class="pm">' +
      '<section><h2>Экран стенда</h2><div class="poled" id="pOled"></div></section>' +
      (me.staff ? '' : '<section><h2>Вход для управления</h2><form id="pLogin" style="display:flex;gap:8px"><input id="pPw" type="password" placeholder="пароль панели" autocomplete="off"><button>Войти</button></form><div class="hint">Кнопки и текст на экране доступны после входа.</div></section>') +
      '<div id="pNotice" class="pnotice" ' + (me.notice ? '' : 'hidden') + '>' + esc(me.notice || '') + '</div>' +
      (me.staff ? '<section><h2>Управление <button id="pOut" style="float:right;padding:2px 10px;font-size:12px">Выйти</button></h2><div class="btns"><button data-a="gate">Открыть шлагбаум</button><button data-a="door1">Открыть дверь 1 (RFID)</button><button data-a="door2">Открыть дверь 2 (NFC)</button><button data-a="owner">Пульт владельца 433 МГц (лаба 1)</button></div><div class="preply" id="pReply"></div></section>' +
        '<section><h2>Текст на экране стенда</h2><form id="pOledF" style="display:flex;gap:8px"><input id="pOledT" maxlength="63" placeholder="HELLO GROUP 1" autocomplete="off"><button>Показать</button></form><div class="hint">Латиница, цифры и знаки, до 63 символов. Экран стенда не показывает кириллицу.</div></section>' +
        '<section id="pSim" hidden><h2>Эмуляция Uno</h2><div class="hint" style="margin:0 0 8px">Uno не подключена к службе, стенд в режиме эмуляции. Можно сымитировать событие:</div><form id="pSimF" style="display:flex;gap:8px"><input id="pSimL" placeholder="RFID:04A1B2C3" autocomplete="off"><button>Отправить</button></form><div class="hint">Форматы: RFID:&lt;UID&gt;, NFC:&lt;UID&gt;, IR:&lt;8 hex&gt;.</div></section>' : '') +
      '<section><h2>Журнал событий</h2><div style="overflow-x:auto"><table><thead><tr><th>№</th><th>Время</th><th>Источник</th><th>Значение</th><th>Решение</th></tr></thead><tbody id="pLog"></tbody></table></div></section>' +
      '</div>';
    const reply = r => { const el = $('#pReply'); if (el) el.textContent = r.reply + (r.status && r.status !== 200 ? ' (HTTP ' + r.status + ')' : ''); };
    if ($('#pLogin')) $('#pLogin').onsubmit = e => {
      e.preventDefault();
      const r = P.login($('#pPw').value);
      if (r.status !== 200) { const n = $('#pNotice'); n.hidden = false; n.textContent = r.reply; $('#pPw').value = ''; return; }
      renderPage();
    };
    if ($('#pOut')) $('#pOut').onclick = () => { P.logout(); renderPage(); };
    $$('#page [data-a]').forEach(b => b.onclick = () => reply(P.action(b.dataset.a)));
    if ($('#pOledF')) $('#pOledF').onsubmit = e => { e.preventDefault(); const r = P.oledText($('#pOledT').value); reply(r); if (r.status === 400) toast('Только латиница, цифры и знаки.', 'warn'); };
    if ($('#pSimF')) $('#pSimF').onsubmit = e => { e.preventDefault(); reply(P.sim($('#pSimL').value)); };
    updatePage();
  }
  function updatePage() {
    if (pagePath !== '/' || !$('#pOled')) return;
    const s = X.status(), staff = X.panel.me().staff;
    const pc = (id, t, c) => { const el = $(id); if (el) { el.textContent = t; el.className = 'pc ' + c; } };
    pc('#pMode', 'режим: стенд', 'ok');
    pc('#pLink', 'связь: ' + (s.link === 'uno' ? 'Uno по USB' : 'эмуляция'), s.link === 'uno' ? 'ok' : 'warn');
    pc('#pAlive', 'Uno: ' + (s.alive ? 'отвечает' : 'не отвечает'), s.alive ? 'ok' : 'bad');
    pc('#pGate', 'шлагбаум: ' + (s.gate_mode === 'rolling' ? 'плавающий код' : 'статический код'), s.gate_mode === 'rolling' ? 'ok' : 'warn');
    pc('#pDoor', 'дверь 2: ' + (s.door2_mode === 'sector' ? 'проверка сектора' : 'только UID'), s.door2_mode === 'sector' ? 'ok' : 'warn');
    $('#pOled').textContent = (s.oled.match(/.{1,21}/g) || [' ']).join('\n');
    if ($('#pSim')) $('#pSim').hidden = !(s.link === 'emulation' && staff);
    $('#pLog').innerHTML = X.panel.events(60).map(e => '<tr><td>' + e.id + '</td><td>' + esc(e.ts.replace('T', ' ').slice(0, 19)) + '</td><td>' + esc(e.source) + '</td><td class="v">' + esc(e.value) + '</td><td class="' + e.decision + '">' + e.decision + '</td></tr>').join('');
  }
  navigate('http://smartbox.lab/');

  // ------------------------------------------------------------------ 433 MHz air tab
  let listening = false, airSeen = 0;
  function renderAir() {
    $('#airListen').textContent = listening ? '⏸ Остановить прослушивание' : '▶ Слушать эфир';
    $('#airListen').classList.toggle('on', listening);
  }
  $('#airListen').onclick = () => {
    listening = !listening;
    if (listening) { airSeen = X.air.seq; X.milestone('l1_listen'); $('#airFrames').innerHTML = '<tr><td colspan="3" class="muted">Слушаю эфир… Нажмите пульт владельца.</td></tr>'; }
    renderAir();
  };
  function addFrame(f) {
    if (!listening) return;
    const tb = $('#airFrames');
    if (tb.querySelector('.muted')) tb.innerHTML = '';
    const tr = document.createElement('tr');
    tr.innerHTML = '<td>' + f[1] + '</td><td class="v">' + esc(f[2]) + '</td><td><button class="actb">повторить</button></td>';
    tr.querySelector('button').onclick = () => { $('#airCode').value = f[2]; $('#airCode').focus(); };
    tb.insertBefore(tr, tb.firstChild);
    X.milestone('l1_captured');
  }
  $('#airOwner').onclick = () => { const ok = X.core.ownerPress(); const r = $('#airReply'); r.textContent = 'владелец нажал пульт: ' + (ok ? 'OK GRANT' : 'OK DENY'); r.className = 'reply ' + (ok ? 'ok' : 'err'); };
  $('#airTx').onsubmit = e => {
    e.preventDefault();
    const code = $('#airCode').value.trim();
    const r = X.labCommand('RF SEND ' + (code || '-'));
    const el = $('#airReply'); el.textContent = 'передатчик: ' + r; el.className = 'reply ' + (r === 'OK GRANT' ? 'ok' : (r.startsWith('ERR') ? 'err' : ''));
  };

  // ------------------------------------------------------------------ labs
  const mdone = m => { const ms = S().milestones; return (Array.isArray(m) ? m : [m]).every(x => !!ms[x]); };
  const LIC = window.SBXLicense;
  const PROD = () => window.SBXProduct;
  function renderLabs() {
    const subs = (S().submissions[S().user]) || {};
    const full = LIC.full(), li = LIC.info();
    const head = (full ? '' : '<div class="demoBar"><b>' + (li && li.expired ? '⏳ Лицензия закончилась.' : '🎁 Демо-версия.') + '</b> Открыты знакомство, весь стенд и лаба 1. Лабы 2–4, бонус, кабинет преподавателя и методички: в полной версии.' +
      '<div class="row wrap"><button class="on" data-lic="1">🔑 Ввести ключ</button><button data-buy="1">Как получить</button></div></div>') +
      '<div class="workBar"><div><b>📤 Сдать работу преподавателю</b><span>Получите код или файл с вашими результатами и ответами и отправьте преподавателю.</span></div><div class="row"><button data-manual="1" title="Задания, теория и вопросы для печати">🖨 Методичка</button><button class="on" data-work="1">Сдать работу</button></div></div>';
    $('#labList').innerHTML = head + C.LABS.map(L => {
      if (!LIC.labOpen(L.n)) return '<details class="lab locked" data-n="' + L.n + '"><summary><span class="num">' + L.icon + '</span><span class="tt"><b>' + (L.bonus ? 'Бонус' : 'Лаба ' + L.n) + '. ' + esc(L.short) + '</b><small>🔒 в полной версии</small></span></summary><div class="body">' +
        '<div class="goal"><b>Цель.</b> ' + esc(L.goal) + '</div><p class="muted">В полной версии: пошаговое задание базового и продвинутого уровня, теория, вопросы для отчёта, флаги за атаку и за исправление, автопроверка.</p>' +
        '<div class="row wrap"><button class="on" data-lic="1">🔑 Ввести ключ лицензии</button><button data-buy="1">Как получить полную версию</button></div></div></details>';
      const steps = L.steps.filter(s => s.m);
      const done = steps.filter(s => mdone(s.m)).length;
      const pct = steps.length ? Math.round(done / steps.length * 100) : 0;
      const lvl = ui.level[L.n] || 'basic';
      const T = C.TASKS[L.n];
      const stepsHtml = '<ol class="steps">' + L.steps.map((s, i) => '<li class="' + (s.m && mdone(s.m) ? 'done' : '') + '"><span class="ck"></span><div class="st">' + esc(s.t) +
        (s.cmd ? '<br><button class="cmd" data-cmd="' + esc(s.cmd) + '">' + esc(s.cmd) + '</button>' : '') +
        (s.act ? ' <button class="actb" data-act="' + s.act + '">' + ({ air: '📡 Эфир 433', remote433: '🚗 Пульт', wallet: '💳 Кошелёк карт', panel: '🌐 Веб-панель', sticker: '🏷 Наклейка' })[s.act] + '</button>' : '') + '</div></li>').join('') + '</ol>';
      return '<details class="lab" data-n="' + L.n + '" ' + (ui.openLab === L.n ? 'open' : '') + '><summary><span class="num">' + L.icon + '</span><span class="tt"><b>' + (L.bonus ? 'Бонус' : 'Лаба ' + L.n) + '. ' + esc(L.short) + '</b><small>' + done + ' из ' + steps.length + ' шагов · флаги ' + L.flags.filter(f => subs[f]).length + '/' + L.flags.length + '</small><div class="prog"><i style="width:' + pct + '%"></i></div></span></summary><div class="body">' +
        '<div class="goal"><b>Цель.</b> ' + esc(L.goal) + '</div>' +
        (T ? '<div class="lvl seg"><button data-lvl="basic" class="' + (lvl === 'basic' ? 'on' : '') + '">Базовый уровень</button><button data-lvl="advanced" class="' + (lvl === 'advanced' ? 'on' : '') + '">Продвинутый</button></div>' : '') +
        (T && lvl === 'advanced' ? '<div class="card" style="white-space:pre-wrap">' + esc(T.advanced) + '</div><details class="explain"><summary>Подсказки: шаги базового уровня</summary>' + stepsHtml + '</details>' : stepsHtml) +
        '<div class="row wrap">' + (T ? '<button data-run="sbx task ' + L.n + (lvl === 'advanced' ? ' --advanced' : '') + '">📄 Задание в терминале</button>' : '') + (L.bonus ? '' : '<button data-run="sbx check ' + L.n + '">✅ Проверить (sbx check ' + L.n + ')</button>') + '</div>' +
        '<div class="flagrow">' + L.flags.map(f => '<span class="chip ' + (subs[f] ? 'got' : '') + '" title="' + esc(X.FLAG_TITLES[f]) + '">' + (subs[f] ? '✓ ' : '🚩 ') + esc(X.FLAG_TITLES[f]) + '</span>').join('') + '</div>' +
        '<form class="submitRow" data-submit="1"><input placeholder="SBX{...}" spellcheck="false" aria-label="Флаг"><button>Сдать флаг</button></form>' +
        '<details class="explain"><summary>Теория: как это устроено</summary>' + L.theory + '</details>' +
        '<details class="explain qa"><summary>Вопросы для отчёта</summary>' + L.questions.map((q, qi) => '<label>' + esc(q) + '<textarea data-note="' + L.n + '-' + qi + '">' + esc(ui.notes[L.n + '-' + qi] || '') + '</textarea></label>').join('') + '<button data-report="1">⬇ Скачать отчёт (.txt)</button></details>' +
        '</div></details>';
    }).join('');
    $$('#labList details.lab').forEach(d => d.addEventListener('toggle', () => { if (d.open && d.isConnected) { ui.openLab = +d.dataset.n; saveUi(); $$('#labList details.lab').forEach(o => { if (o !== d) o.open = false; }); } }));
    $$('#labList .cmd').forEach(b => b.onclick = () => toTerminal(b.dataset.cmd));
    $$('#labList [data-act]').forEach(b => b.onclick = ev => act(b.dataset.act, ev));
    $$('#labList [data-run]').forEach(b => b.onclick = () => runInTerminal(b.dataset.run));
    $$('#labList [data-lvl]').forEach(b => b.onclick = () => { const n = +b.closest('details').dataset.n; ui.level[n] = b.dataset.lvl; saveUi(); renderLabs(); });
    $$('#labList [data-lic]').forEach(b => b.onclick = () => PROD() && PROD().openLicense());
    $$('#labList [data-buy]').forEach(b => b.onclick = () => PROD() && PROD().openBuy());
    $$('#labList [data-work]').forEach(b => b.onclick = () => PROD() && PROD().submitWork());
    $$('#labList form[data-submit]').forEach(f => f.onsubmit = e => {
      e.preventDefault();
      const v = f.querySelector('input').value.trim();
      const fk = Object.keys(S().flags).find(k => S().flags[k] === v);
      if (fk && !LIC.flagOpen(fk)) { toast('Этот флаг засчитывается в полной версии. В демо сдаются флаги лабы 1.', 'warn'); return; }
      const k = X.submit(v);
      if (k) toast('Флаг принят: ' + esc(X.FLAG_TITLES[k]), 'ok'); else toast('Неверный флаг. Формат: SBX{...}, копируйте с экрана стенда.', 'err');
      renderLabs();
    });
    $$('#labList textarea[data-note]').forEach(t => t.oninput = () => { ui.notes[t.dataset.note] = t.value; saveUi(); });
    $$('#labList [data-report]').forEach(b => b.onclick = downloadReport);
  }
  function downloadReport() {
    const subs = (S().submissions[S().user]) || {};
    let txt = 'Отчёт по лабораторным SmartBox EDU\nСтудент: ' + S().user + '\nДата: ' + new Date().toLocaleString('ru-RU') + '\n\n';
    C.LABS.forEach(L => {
      txt += (L.bonus ? 'Бонус' : 'Лаба ' + L.n) + '. ' + L.short + '\n';
      L.flags.forEach(f => { txt += '  флаг «' + X.FLAG_TITLES[f] + '»: ' + (subs[f] ? 'сдан ' + subs[f] : 'не сдан') + '\n'; });
      L.questions.forEach((q, i) => { txt += '  Вопрос: ' + q + '\n  Ответ: ' + (ui.notes[L.n + '-' + i] || '—') + '\n'; });
      txt += '\n';
    });
    txt += 'Журнал стенда (последние 40 событий):\n' + X.getLog(40).reverse().map(r => '  ' + r[0] + '  ' + r[1].replace('T', ' ').slice(0, 19) + '  ' + r[2] + '  ' + r[4] + '  ' + r[3]).join('\n') + '\n';
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([txt], { type: 'text/plain;charset=utf-8' }));
    a.download = 'SmartBox_отчёт_' + S().user + '.txt';
    document.body.appendChild(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 500);
  }
  function flagsCount() {
    const n = Object.keys((S().submissions[S().user]) || {}).length;
    $('#flagsCount').textContent = n + '/' + Object.keys(X.FLAG_KEYS).length;
  }

  // ------------------------------------------------------------------ teacher dashboard
  let teacherIn = false;
  function renderTeacher() {
    const box = $('#teacher'), Tc = X.teacher;
    if (!LIC.teacher()) {
      const li = LIC.info();
      const why = li && li.expired ? '⏳ Срок лицензии закончился ' + esc(LIC.ruDate(li.until)) + '. ' : '';
      box.innerHTML = '<h2>Кабинет преподавателя</h2><p class="lead">' + why + (LIC.full() ? 'У вас ключ студента: он открывает все лабораторные. Кабинет, решения и методичка преподавателя открываются ключом преподавателя.' : 'Кабинет открывается в полной версии по ключу преподавателя.') + '</p>' +
        '<ul class="plain"><li>📥 Сбор работ группы: студенты присылают коды, вы видите таблицу и выгружаете её в Excel.</li><li>🔗 Ссылка для студентов: одним кликом открывает им полную версию.</li><li>🎚 Режимы лабораторных, флаги, карта директора, сброс стенда.</li><li>📘 Решения и критерии, методички для печати.</li></ul>' +
        '<div class="row wrap"><button class="on" id="tLic">🔑 Ввести ключ лицензии</button><button id="tBuy">Как получить</button></div>';
      $('#tLic').onclick = () => PROD() && PROD().openLicense();
      $('#tBuy').onclick = () => PROD() && PROD().openBuy();
      return;
    }
    if (!Tc.hasPassword()) {
      box.innerHTML = '<h2>Кабинет преподавателя</h2><p class="lead">Задайте пароль кабинета для этого браузера: если за компьютером окажется студент, решения и флаги он не увидит. На настоящем стенде пароль задаётся командой <code>sudo smartbox-secrets teacher</code>.</p>' +
        '<form id="tSet"><input type="password" id="tP1" placeholder="новый пароль (от 6 символов)" autocomplete="new-password"><div style="height:6px"></div><input type="password" id="tP2" placeholder="повторите" autocomplete="new-password"><div class="row"><button class="primary">Сохранить</button></div></form>';
      $('#tSet').onsubmit = e => { e.preventDefault(); const a = $('#tP1').value, b = $('#tP2').value; if (a.length < 6) return toast('Пароль от 6 символов.', 'err'); if (a !== b) return toast('Пароли не совпадают.', 'err'); Tc.setPassword(a); teacherIn = true; renderTeacher(); };
      return;
    }
    if (!teacherIn) {
      box.innerHTML = '<h2>Кабинет преподавателя</h2><p class="lead">Результаты группы, флаги, режимы лабораторных и сброс стенда.</p><form id="tLogin" class="row"><input type="password" id="tPw" placeholder="пароль преподавателя" autocomplete="current-password"><button>Войти</button></form>';
      $('#tLogin').onsubmit = e => { e.preventDefault(); if (Tc.login($('#tPw').value)) { teacherIn = true; renderTeacher(); } else toast('Неверный пароль преподавателя.', 'err'); };
      return;
    }
    const ls = Tc.labState(), rows = Tc.scoreboard(), keys = Object.keys(X.FLAG_KEYS), flags = Tc.flags();
    const li = LIC.info();
    box.innerHTML = '<div class="paneHead"><h2>Кабинет преподавателя</h2><button id="tOut">Выйти</button></div>' +
      '<div class="card licCard"><b>🔑 Лицензия: ' + esc(li.org) + '</b><span>действует до ' + esc(LIC.ruDate(li.until)) + (li.trial ? ' · пробная' : '') + '</span>' +
      '<div class="muted" style="font-size:12.5px;margin:6px 0">Ссылка для студентов: откроет им полную версию. Отправьте её в чат группы.</div>' +
      '<div class="row wrap"><button class="on" id="tLink">🔗 Скопировать ссылку для студентов</button><button id="tManual">🖨 Методичка преподавателя</button></div></div>' +
      '<h3>📥 Работы студентов</h3><div id="tResults"></div>' +
      '<h3>Режимы лабораторных (smartbox-lab)</h3><div class="labstate">' +
      '<b>1</b><span class="st">шлагбаум: ' + esc(ls[1]) + '</span><span><button data-s="1:static">static</button> <button data-s="1:rolling">rolling</button></span>' +
      '<b>2</b><span class="st">дверь 2: ' + esc(ls[2]) + '</span><span><button data-s="2:uid">uid</button> <button data-s="2:sector">sector</button></span>' +
      '<b>3</b><span class="st">udev: ' + esc(ls[3]) + '</span><span><button data-s="3:weak">weak</button> <button data-s="3:fixed">fixed</button></span>' +
      '<b>4</b><span class="st">' + esc(ls[4]) + '</span><span><button data-s="4:weak">weak</button> <button data-s="4:fixed">fixed</button></span></div>' +
      '<div class="card"><b>Пароль панели по умолчанию (лаба 4):</b> <code>' + esc(S().panelDefaultPw) + '</code><br><span class="muted">Он же на наклейке корпуса Pi в 3D.</span></div>' +
      '<h3>Карта директора (дверь 2)</h3><form id="tDir" class="row"><input id="tDirUid" value="' + esc((S().cards.find(c => c.owner === 'director') || {}).uid || '') + '" spellcheck="false"><button>Сохранить UID</button></form>' +
      '<h3>Флаги, сданные на этом компьютере</h3><div class="tablewrap"><table class="tbl scoreboard"><thead><tr><th>Студент</th>' + keys.map(k => '<th class="r">' + esc(X.FLAG_TITLES[k]) + '</th>').join('') + '<th>Всего</th><th>Ошибок</th></tr></thead><tbody>' +
      rows.map(r => '<tr><td>' + esc(r.user) + '</td>' + keys.map(k => r.solved[k] ? '<td class="y" title="' + esc(r.solved[k]) + '">✓</td>' : '<td class="n">·</td>').join('') + '<td><b>' + r.total + '</b></td><td>' + r.wrong + '</td></tr>').join('') + '</tbody></table></div>' +
      '<h3>Флаги этого стенда</h3><div class="tablewrap"><table class="tbl"><tbody>' + keys.map(k => '<tr><td>' + esc(X.FLAG_TITLES[k]) + '</td><td class="v">' + esc(flags[k]) + '</td></tr>').join('') + '</tbody></table></div>' +
      '<h3>Решения</h3>' + C.LABS.map(L => '<details class="explain"><summary>' + (L.bonus ? 'Бонус' : 'Лаба ' + L.n) + '. ' + esc(L.short) + '</summary><div style="white-space:pre-wrap;font-size:13px">' + esc(L.teacher) + '</div></details>').join('') +
      '<h3>Сброс стенда</h3><p class="muted">Все лабы возвращаются в слабое учебное состояние, флаги генерируются заново, журнал и результаты очищаются.</p><button id="tReset">Сбросить стенд</button>';
    $('#tOut').onclick = () => { teacherIn = false; renderTeacher(); };
    $('#tLink').onclick = () => copy(LIC.link());
    $('#tManual').onclick = () => PROD() && PROD().printManual(true);
    if (PROD()) PROD().renderResults($('#tResults'));
    $$('#teacher [data-s]').forEach(b => b.onclick = () => { const [n, v] = b.dataset.s.split(':'); Tc.set(+n, v); toast('Лаба ' + n + ': ' + v, 'ok'); renderTeacher(); });
    $('#tDir').onsubmit = e => { e.preventDefault(); if (Tc.director($('#tDirUid').value)) toast('UID карты директора сохранён.', 'ok'); else toast('UID: 8–20 hex.', 'err'); renderTeacher(); };
    $('#tReset').onclick = () => {
      modal('<h2>Сбросить стенд?</h2><p>Флаги станут новыми, режимы лаб вернутся в слабое состояние, журнал и результаты очистятся. Учётная запись студента сохранится.</p><div class="actions"><button id="rNo">Отмена</button><button id="rYes" class="primary">Сбросить</button></div>');
      $('#rNo').onclick = closeModal;
      $('#rYes').onclick = () => { closeModal(); X.teacher.reset(true); teacherIn = true; toast('Стенд сброшен.', 'ok'); };
    };
  }

  // ------------------------------------------------------------------ event log footer
  function renderLog() {
    const ev = S().events;
    const last = ev[ev.length - 1];
    $('#logLast').innerHTML = last ? esc(last.ts.slice(11, 19) + '  ' + last.source + '  ' + last.decision + '  ' + last.value) : '';
    if ($('#log').classList.contains('open')) {
      $('#logRows').innerHTML = ev.slice(-200).reverse().map(e => '<tr><td>' + e.id + '</td><td>' + esc(e.ts.replace('T', ' ').slice(0, 19)) + '</td><td>' + esc(e.source) + '</td><td class="' + e.decision + '">' + e.decision + '</td><td class="v">' + esc(e.value) + '</td></tr>').join('');
    }
  }
  $('#logToggle').onclick = () => { const l = $('#log'); l.classList.toggle('open'); $('#logToggle').setAttribute('aria-expanded', l.classList.contains('open')); renderLog(); };

  // ------------------------------------------------------------------ wiring the stand events
  X.on('oled', setOled);
  X.on('actuator', a => { if (V.ready) V.setActuator(a.name, a.open); });
  X.on('tap', t => { if (V.ready) V.tap(t.reader); });
  X.on('irbeam', () => { if (V.ready) V.irBeam(); });
  X.on('rfwave', w => { if (V.ready) V.rfWave(w.from); });
  X.on('serial', s => { serialLog.push(s); if (serialLog.length > 200) serialLog.shift(); drawSerial(); if (V.ready) V.ledBlink(); });
  X.on('air', addFrame);
  X.on('event', e => {
    renderLog();
    if ((e.source === 'RFID' || e.source === 'NFC') && V.ready) V.flashReader(e.source === 'NFC' ? 'pn532' : 'rc522', e.decision === 'GRANT');
    if (ui.tab === 'panel') updatePage();
    if (ui.tab === 'teacher' && teacherIn) { /* scoreboard refreshes on demand */ }
  });
  X.on('state', () => { chips(); if (V.ready) V.setSticker(S().panelDefaultPw); });
  X.on('milestone', () => { if (ui.tab === 'labs') renderLabs(); });
  X.on('score', () => { flagsCount(); if (ui.tab === 'labs') renderLabs(); });
  X.on('enroll', enrollBox);
  X.on('flagshown', k => toast('🚩 На экране стенда флаг (' + esc(X.FLAG_TITLES[k]) + '). Нажмите на экран слева вверху, чтобы скопировать, и сдайте его.', 'warn', [['Скопировать', () => copy(S().flags[k])]]));
  X.on('toast', t => toast(esc(t.text), t.kind));
  X.on('reset', () => { setOled(X.uno.oled); chips(); flagsCount(); renderLog(); renderLabs(); if (ui.tab === 'teacher') renderTeacher(); shell.cwd = '/home/' + S().user; showPrompt(); if (V.ready) V.setSticker(S().panelDefaultPw); });
  X.on('tick', () => { chips(); if (ui.tab === 'panel') updatePage(); });

  // ------------------------------------------------------------------ start
  setOled(X.uno.oled); chips(); flagsCount(); renderLog(); renderParts(); renderLabs();
  $('#userName').textContent = S().user;
  setDock(isMobile() ? false : ui.dock !== false);
  setTab(ui.tab || 'stand', true);
  if (isMobile()) setDock(false);
  window.addEventListener('resize', () => { if (V.ready) V.resize(); });
  window.SBXUI = { toast, setTab, setDock, act, openPop, closePop, copy, esc, isMobile, openWallet, welcome, runInTerminal,
    modal, closeModal, renderLabs, renderTeacher, setUser, ui, saveUi };
  LIC.onChange(() => { renderLabs(); if (ui.tab === 'teacher') renderTeacher(); });
  window.SBXUI.firstVisit = !ui.welcomed;          // pitch.js opens the investor presentation on the first visit
  if (!ui.welcomed) { ui.welcomed = true; saveUi(); }
})();
