/* SmartBox EDU web: "as if with your hands, only with a mouse".
 * A table with real objects: cards you drag to a reader, an IR remote and a 433 MHz remote copier you hold,
 * the car owner who presses his remote. Every attempt ends with a plain-language bubble on the model:
 * opened or not, and why. "Первые шаги" walks a newcomer through it step by step. */
'use strict';
(function () {
  const X = window.SBX, V = window.SBX3D, U = window.SBXUI, C = window.SBX_CONTENT;
  const $ = s => document.querySelector(s);
  const esc = U.esc;
  const S = () => X.S;

  // ------------------------------------------------------------------ the table with objects
  const ITEMS = [
    { id: 'student', kind: 'card', label: 'Карта student-1', sub: 'есть в базе, дверь 1' },
    { id: 'mine', kind: 'card', label: 'Моя карта', sub: 'настоящая MIFARE' },
    { id: 'magic', kind: 'card', clone: true, label: 'Болванка', sub: 'копия только UID' },
    { id: 'unknown', kind: 'card', label: 'Чужая карта', sub: 'нигде не записана' },
    { id: 'irremote', kind: 'tool', icon: '📺', label: 'ИК-пульт', sub: 'взять в руку' },
    { id: 'copier', kind: 'tool', icon: '📟', label: 'Копировщик пультов', sub: '433 МГц' },
    { id: 'owner', kind: 'npc', icon: '🚗', label: 'Владелец машины', sub: 'нажмёт свой пульт' },
  ];
  const table = document.createElement('div');
  table.className = 'table'; table.id = 'table';
  table.innerHTML = '<div class="tableTitle"><span>Стол · <b>зажмите карту и перетащите на считыватель</b>, пульты берите в руку кликом</span><button id="coachBtn">▶ Знакомство · 3 мин</button></div><div class="tableItems" id="tableItems"></div>';
  document.body.appendChild(table);
  function cardOf(id) { return X.ownCards().find(c => c.id === id); }
  function drawTable() {
    const box = $('#tableItems');
    box.innerHTML = ITEMS.map(it => {
      if (it.kind === 'card') {
        const c = cardOf(it.id);
        return '<div class="titem tcard ' + (it.clone ? 'clone' : '') + '" data-id="' + it.id + '" title="Перетащите на считыватель">' +
          '<div class="plastic"><span class="chip"></span><span class="nfc">)))</span><b>' + esc(it.label) + '</b><i>' + (c.uid ? 'UID ' + c.uid : 'UID пуст') + '</i></div>' +
          (it.clone ? '<button class="progBtn" data-prog="1" title="Записать UID на болванку">✏ UID</button>' : '') + '</div>';
      }
      return '<button class="titem ttool" data-id="' + it.id + '"><span class="ticon">' + it.icon + '</span><b>' + esc(it.label) + '</b><i>' + esc(it.sub) + '</i></button>';
    }).join('');
    box.querySelectorAll('.tcard').forEach(el => el.addEventListener('pointerdown', e => { if (e.target.closest('[data-prog]')) return; startDrag(e, el.dataset.id, el); }));
    box.querySelectorAll('[data-prog]').forEach(b => b.onclick = e => { e.stopPropagation(); programMagic(b); });
    box.querySelectorAll('.ttool').forEach(b => b.onclick = () => useTool(b.dataset.id));
    if (coach.on) highlight(coach.step);
  }

  // ------------------------------------------------------------------ dragging a card
  let drag = null, lastTap = { uid: '', t: 0 };
  const READERS = { rc522: { face: 'rc522face', name: 'RC522 (дверь 1)' }, pn532: { face: 'pn532face', name: 'PN532 (дверь 2)' } };
  const hint = document.createElement('div'); hint.className = 'dropHint'; hint.hidden = true; document.body.appendChild(hint);
  function startDrag(e, id, el) {
    e.preventDefault();
    const ghost = el.querySelector('.plastic').cloneNode(true);
    ghost.className = 'plastic ghost' + (cardOf(id).genuine ? '' : ' cloneG');
    document.body.appendChild(ghost);
    el.classList.add('lifted');
    drag = { id, el, ghost, target: null, sx: e.clientX, sy: e.clientY, moved: false };
    move(e);
    document.addEventListener('pointermove', move);
    document.addEventListener('pointerup', up, { once: true });
    document.addEventListener('pointercancel', cancel, { once: true });
  }
  function targetAt(x, y) {
    const el = document.elementFromPoint(x, y);
    const hs = el && el.closest && el.closest('.hs');
    if (hs && READERS[hs.dataset.id]) return hs.dataset.id;
    let best = null, bd = 120;
    Object.keys(READERS).forEach(r => {
      const p = V.ready && V.projectHot(READERS[r].face);
      if (!p) return;
      const d = Math.hypot(p.x - x, p.y - y);
      if (d < bd) { bd = d; best = r; }
    });
    return best;
  }
  function move(e) {
    if (!drag) return;
    const tip = $('#tip'); if (tip) tip.hidden = true;
    if (Math.hypot(e.clientX - drag.sx, e.clientY - drag.sy) > 6) drag.moved = true;
    drag.ghost.style.left = e.clientX + 'px'; drag.ghost.style.top = e.clientY + 'px';
    const t = drag.moved ? targetAt(e.clientX, e.clientY) : null;
    if (t !== drag.target) {
      if (drag.target && V.ready) V.glow(drag.target, false);
      document.querySelectorAll('.hs.drop').forEach(h => h.classList.remove('drop'));
      drag.target = t;
      if (t) { if (V.ready) V.glow(t, true); const h = document.querySelector('.hs[data-id=' + t + ']'); if (h) h.classList.add('drop'); }
    }
    drag.ghost.classList.toggle('over', !!t);
    if (t) { hint.hidden = false; hint.textContent = 'Отпустите: приложить к ' + READERS[t].name; hint.style.left = e.clientX + 'px'; hint.style.top = (e.clientY - 70) + 'px'; }
    else hint.hidden = true;
  }
  function finish() {
    document.removeEventListener('pointermove', move);
    setTimeout(() => { const tip = $('#tip'); if (tip) tip.hidden = true; }, 30);
    if (drag && drag.target && V.ready) V.glow(drag.target, false);
    document.querySelectorAll('.hs.drop').forEach(h => h.classList.remove('drop'));
    hint.hidden = true;
  }
  function cancel() { if (!drag) return; finish(); drag.ghost.remove(); drag.el.classList.remove('lifted'); drag = null; }
  function up(e) {
    if (!drag) return;
    finish();
    const d = drag; drag = null;
    d.el.classList.remove('lifted');
    if (!d.moved) { d.ghost.remove(); bubbleAt(null, 'info', 'Возьмите карту мышкой', 'Зажмите карту и тащите её к считывателю на модели: RC522 у двери 1 или PN532 у двери 2. Отпустите над ним.'); return; }
    if (!d.target) {           // fly back to the table
      const r = d.el.getBoundingClientRect();
      d.ghost.style.transition = 'left .3s, top .3s, opacity .3s'; d.ghost.style.left = (r.left + r.width / 2) + 'px'; d.ghost.style.top = (r.top + r.height / 2) + 'px'; d.ghost.style.opacity = '0';
      setTimeout(() => d.ghost.remove(), 320);
      bubbleAt(null, 'info', 'Мимо считывателя', 'Поднесите карту ближе к считывателю: он подсветится синим, тогда отпускайте.');
      return;
    }
    d.ghost.classList.add('tapped'); setTimeout(() => d.ghost.remove(), 380);
    tapCard(d.id, d.target);
  }
  let pending = null;
  function tapCard(id, reader) {
    const c = cardOf(id);
    const face = READERS[reader].face;
    if (!c.uid) { bubbleAt(face, 'warn', 'Считыватель молчит', 'Болванка пустая: на ней нет никакого UID. Сначала запишите UID кнопкой ✏ на карте.'); return; }
    if (c.uid === lastTap.uid && Date.now() - lastTap.t < 1600) { bubbleAt(face, 'info', 'Подождите секунду', 'Считыватель только что прочитал эту карту и пока её игнорирует (защита от двойного срабатывания).'); return; }
    lastTap = { uid: c.uid, t: Date.now() };
    pending = { reader, face, card: c, t: Date.now() };
    clearTimeout(pending.timer);
    pending.timer = setTimeout(() => { if (pending && pending.card === c) { bubbleAt(face, 'warn', 'Ответа нет', 'Считыватель прочитал карту, но служба стенда не слышит Uno (порт закрыт для неё, стенд в эмуляции). Проверьте правило udev.'); pending = null; } }, 1500);
    if (reader === 'rc522') X.uno.tapRc522({ uid: c.uid, label: c.label });
    else X.uno.tapPn532({ uid: c.uid, genuine: c.genuine, label: c.label });
  }
  function programMagic(btn) {
    const seen = [];
    S().events.slice(-200).forEach(e => { const m = String(e.value).match(/\b([0-9A-F]{8,20})\b/); if ((e.source === 'NFC' || e.source === 'RFID' || e.source === 'CARD') && m && !seen.includes(m[1])) seen.push(m[1]); });
    S().cards.forEach(c => { if (!seen.includes(c.uid)) seen.push(c.uid); });
    const p = U.openPop('<h3>Записать UID на болванку <button class="x" aria-label="Закрыть">×</button></h3>' +
      '<p>Magic-карта принимает любой UID. Секрет из сектора карты она не копирует. Где взять чужой UID? Его видно в журнале стенда и в <code>sbx card list</code>: UID не секрет.</p>' +
      '<form class="row" id="mgF"><input id="mgUid" placeholder="UID, 8–20 hex" value="' + esc(S().wallet.magicUid || '') + '" spellcheck="false"><button>Записать</button></form>' +
      (seen.length ? '<div class="muted" style="font-size:12px;margin:6px 0 4px">UID, которые видны на стенде:</div><div class="uidchips">' + seen.slice(0, 8).map(u => '<button data-u="' + u + '">' + u + '</button>').join('') + '</div>' : ''),
      { clientX: btn.getBoundingClientRect().left, clientY: btn.getBoundingClientRect().top - 200 });
    p.querySelectorAll('[data-u]').forEach(b => b.onclick = () => { $('#mgUid').value = b.dataset.u; });
    $('#mgF').onsubmit = e => {
      e.preventDefault();
      const v = $('#mgUid').value.trim().toUpperCase();
      if (!/^[0-9A-F]{8,20}$/.test(v)) { U.toast('UID: от 8 до 20 символов 0–9 и A–F.', 'err'); return; }
      S().wallet.magicUid = v; X.emit('state');
      try { localStorage.setItem('smartbox-edu-web-v1', JSON.stringify(S())); } catch (er) { }
      U.closePop(); drawTable();
      U.toast('На болванку записан UID ' + v + '. Теперь перетащите её на считыватель.', 'ok');
    };
  }

  // ------------------------------------------------------------------ tools in the hand
  const hand = document.createElement('div'); hand.className = 'hand'; hand.hidden = true; document.body.appendChild(hand);
  let held = null, copierRec = false, copierFrames = [], copierSel = -1;
  function useTool(id) {
    if (id === 'owner') return ownerPress();
    if (held === id) return drop();
    held = id; hand.hidden = false; updateReserve();
    document.querySelectorAll('.ttool').forEach(b => b.classList.toggle('on', b.dataset.id === held));
    if (id === 'irremote') drawIr(); else drawCopier();
    if (V.ready) V.focusHot(id === 'irremote' ? 'ir' : 'remote433');
  }
  function drop() { held = null; hand.hidden = true; document.querySelectorAll('.ttool').forEach(b => b.classList.remove('on')); updateReserve(); }
  // keep the stand out from under the panels: a remote in hand on the left, the tour box on the right
  function updateReserve() {
    if (!V.ready) return;
    const cr = $('#c').getBoundingClientRect();
    if (U.isMobile()) {             // phone: the tour box sits on top, frame the stand below it
      const on = coach.on && !coachBox.hidden && !coachBox.classList.contains('final');
      V.reserve(0, 0, on ? Math.max(0, coachBox.getBoundingClientRect().bottom - cr.top + 6) : 0);
      return;
    }
    const left = !hand.hidden ? Math.max(0, hand.getBoundingClientRect().right - cr.left + 10) : 0;
    let right = 0, top = 0;
    if (coach.on && !coachBox.hidden && !coachBox.classList.contains('final')) {
      const b = coachBox.getBoundingClientRect();
      right = Math.max(0, cr.right - b.left + 10);
      if (cr.width - left - right < 300) { right = 0; top = Math.max(0, b.bottom - cr.top + 10); }   // narrow screen: below the box
    }
    V.reserve(left, right, top);
  }
  setInterval(updateReserve, 300);
  function drawIr() {
    hand.innerHTML = '<div class="handHead"><b>📺 ИК-пульт в руке</b><span class="muted">Направлен на ИК-приёмник стенда</span><button class="x" id="hx">×</button></div>' +
      '<div class="remote"><span class="led" id="irLed"></span><div class="rkeys">' + C.IR_KEYS.map(k => '<button data-c="' + k[1] + '">' + esc(k[0]) + '</button>').join('') + '</div><div class="brand2">Car MP3</div></div>' +
      '<div class="handHint">Одна из кнопок записана в базе стенда и открывает шлагбаум. Найдите её. Остальные стенд не знает.</div>';
    $('#hx').onclick = drop;
    hand.querySelectorAll('.rkeys button').forEach(b => b.onclick = () => {
      const led = $('#irLed'); led.classList.add('on'); setTimeout(() => led.classList.remove('on'), 160);
      pendingIr = Date.now();
      X.uno.ir(b.dataset.c);
    });
  }
  let pendingIr = 0;
  function drawCopier() {
    const list = copierFrames.slice(-6).map((f, i, a) => {
      const idx = copierFrames.length - a.length + i;
      return '<button class="cframe ' + (idx === copierSel ? 'sel' : '') + '" data-i="' + idx + '"><span>' + f[1] + '</span><b>' + esc(f[2]) + '</b></button>';
    }).join('');
    hand.innerHTML = '<div class="handHead"><b>📟 Копировщик пультов 433 МГц</b><span class="muted">как SDR или «дубликатор» с рынка</span><button class="x" id="hx">×</button></div>' +
      '<div class="copier"><div class="cscreen"><div class="cstat ' + (copierRec ? 'rec' : '') + '">' + (copierRec ? '● ЗАПИСЬ: слушаю эфир' : 'запись выключена') + '</div>' +
      (list || '<div class="cempty">' + (copierRec ? 'Пусто. Позовите владельца: пусть нажмёт свой пульт.' : 'Нажмите ⏺, чтобы записывать кадры из эфира.') + '</div>') + '</div>' +
      '<div class="cbtns"><button id="cRec" class="' + (copierRec ? 'on' : '') + '">⏺ ' + (copierRec ? 'Стоп' : 'Запись') + '</button><button id="cPlay" ' + (copierSel < 0 ? 'disabled' : '') + '>▶ Воспроизвести</button><button id="cOwner">🚗 Позвать владельца</button></div>' +
      '<form class="row" id="cManual"><input id="cCode" placeholder="или введите кадр вручную (hex)" spellcheck="false" autocomplete="off"><button>📡 Передать</button></form></div>' +
      '<div class="handHint">Записали кадр владельца? Выберите его и нажмите ▶: копировщик передаст точно такой же кадр.</div>';
    $('#hx').onclick = drop;
    $('#cRec').onclick = () => { copierRec = !copierRec; if (copierRec) X.milestone('l1_listen'); drawCopier(); };
    $('#cOwner').onclick = ownerPress;
    $('#cPlay').onclick = () => { if (copierSel >= 0) transmit(copierFrames[copierSel][2]); };
    hand.querySelectorAll('.cframe').forEach(b => b.onclick = () => { copierSel = +b.dataset.i; drawCopier(); });
    $('#cManual').onsubmit = e => { e.preventDefault(); const v = $('#cCode').value.trim(); if (v) transmit(v); };
  }
  X.on('air', f => {
    if (!copierRec || lastRfFrom === 'student') return;     // the copier does not record its own transmissions
    copierFrames.push(f); copierSel = copierFrames.length - 1;
    X.milestone('l1_captured');
    if (held === 'copier') drawCopier();
    U.toast('📟 Копировщик записал кадр <code>' + esc(f[2]) + '</code>', 'ok');
  });
  function transmit(code) {
    const r = X.labCommand('RF SEND ' + code);
    if (r === 'ERR:TOO_FAST') bubbleAt('gate', 'warn', 'Не так часто', 'Передатчик стенда отправляет не больше 2 кадров в секунду. Подождите секунду.');
    else if (r.startsWith('ERR')) bubbleAt('gate', 'warn', 'Кадр не отправлен', 'Кадр это 4–16 шестнадцатеричных символов (0–9, A–F), например A5C3F1.');
  }
  function ownerPress() {
    X.core.ownerPress();
  }

  // ------------------------------------------------------------------ result bubbles on the model
  const bubbles = [];
  function bubbleAt(anchor, kind, title, text, extra) {
    const b = document.createElement('div');
    b.className = 'bubble ' + kind;
    b.innerHTML = '<b>' + title + '</b><span>' + text + '</span>' + (extra || '') + '<button class="bx" aria-label="Закрыть">×</button>';
    document.body.appendChild(b);
    const item = { el: b, anchor, born: Date.now() };
    bubbles.forEach(o => { if (o.anchor === anchor) remove(o); });
    bubbles.push(item);
    b.querySelector('.bx').onclick = () => remove(item);
    setTimeout(() => remove(item), kind === 'ok' || kind === 'info' ? 6000 : 9000);
    placeBubbles();
  }
  function remove(o) { const i = bubbles.indexOf(o); if (i >= 0) bubbles.splice(i, 1); o.el.remove(); }
  function placeBubbles() {
    const cr = $('#c').getBoundingClientRect();
    bubbles.forEach(o => {
      let p = o.anchor && V.ready ? V.projectHot(o.anchor) : null;
      if (!p) p = { x: cr.left + cr.width / 2, y: cr.top + cr.height * 0.45 };
      const w = o.el.offsetWidth, h = o.el.offsetHeight;
      const x = Math.max(cr.left + 8, Math.min(p.x - w / 2, cr.right - w - 8));
      const below = p.y - h - 22 < cr.top + cr.height * 0.32;     // upper part of the view: put it under the reader
      const y = below ? p.y + 26 : p.y - h - 22;
      o.el.classList.toggle('below', below);
      o.el.style.left = x + 'px'; o.el.style.top = Math.max(cr.top + 8, y) + 'px';
    });
  }
  (function loop() { if (bubbles.length) placeBubbles(); requestAnimationFrame(loop); })();

  // what the stand decided, in plain words
  let lastRfFrom = null;
  X.on('rfwave', w => { lastRfFrom = w.from; });
  const ownerOf = (uid, kind) => { const c = S().cards.find(x => x.uid === uid && x.kind === kind); return c ? c.owner : null; };
  X.on('event', e => {
    const v = String(e.value), uid = (v.match(/^[0-9A-F]{8,20}/) || [''])[0];
    if (e.source === 'RFID' || e.source === 'NFC') {
      const face = e.source === 'RFID' ? 'rc522face' : 'pn532face';
      if (pending) { clearTimeout(pending.timer); pending = null; }
      const owner = ownerOf(uid, e.source);
      const card = S().cards.find(x => x.uid === uid && x.kind === e.source);
      const doorN = card ? card.door : (e.source === 'RFID' ? 1 : 2);
      const sector = X.core.get('door2_mode') === 'sector';
      if (e.decision === 'GRANT') {
        if (v.indexOf('sector OK') > 0) bubbleAt(face, 'ok', '✓ Дверь 2 открыта', 'Карта ' + uid + ' прошла проверку сектора: секрет на карте совпал с записанным в базе. Клон так не сможет.');
        else if (owner === 'director' && e.source === 'NFC') bubbleAt(face, 'ok', '✓ Дверь 2 открыта… клоном!', 'Стенд сверил только UID ' + uid + ', а он такой же, как у карты директора. Настоящая карта директора у преподавателя: дверь открыла подделка. Это слабость лабы 2.', '<em>Исправление: sbx config door2 sector</em>');
        else bubbleAt(face, 'ok', '✓ Дверь ' + doorN + ' открыта', 'Карта ' + uid + ' есть в базе стенда (владелец ' + esc(owner || '?') + ').' + (e.source === 'NFC' && !sector ? ' Проверялся только UID.' : ''));
      } else {
        let why = 'Карты ' + uid + ' нет в базе стенда для ' + (e.source === 'RFID' ? 'двери 1 (RC522)' : 'двери 2 (PN532)') + '.';
        let fix = e.source === 'RFID' ? 'Зарегистрировать: sbx card add RFID ' + uid + ' 1 &lt;имя&gt;' : (sector ? 'Для двери 2 в режиме sector: sbx card enroll &lt;имя&gt;' : 'Зарегистрировать: sbx card add NFC ' + uid + ' 2 &lt;имя&gt;');
        if (v.indexOf('sector auth failed') > 0) { why = 'Дверь 2 проверяет сектор карты. ' + (owner === 'director' ? 'Это клон: UID директора он скопировал, а секрета в секторе у него нет.' : 'Ключ к сектору не подошёл или секрета на карте нет.'); fix = owner === 'director' ? 'Атака клоном больше не работает: так и должно быть.' : 'Запишите секрет: sbx card enroll &lt;имя&gt; и приложите карту.'; }
        else if (v.indexOf('card not enrolled') > 0) { why = 'Дверь 2 проверяет сектор, а на эту карту секрет ещё не записан.'; fix = 'sbx card enroll &lt;имя&gt;, затем приложите эту карту к PN532.'; }
        else if (v.indexOf('sector data mismatch') > 0) { why = 'Секрет в секторе карты не совпал с базой.'; fix = 'Перезапишите секрет: sbx card enroll &lt;имя&gt;.'; }
        bubbleAt(face, 'bad', '✗ Не открывается', why, '<em>' + fix + '</em>');
      }
    } else if (e.source === 'IR') {
      if (e.decision === 'GRANT') bubbleAt('irface', 'ok', '✓ Шлагбаум открыт ИК-пультом', 'Код ' + v + ' записан в базе стенда как «открыть шлагбаум».');
      else bubbleAt('irface', 'bad', '✗ Ничего не произошло', 'ИК-приёмник поймал код ' + v + ', но в базе стенда такой кнопки нет. Попробуйте другую.');
    } else if (e.source === 'RF433') {
      const rolling = X.core.get('gate_mode') === 'rolling';
      if (lastRfFrom === 'owner') {
        if (e.decision === 'GRANT') bubbleAt('gate', 'ok', '✓ Владелец открыл шлагбаум', 'Его пульт отправил кадр ' + v + ' в эфир. ' + (rolling ? 'Это плавающий код: в следующий раз кадр будет другим.' : 'Это статический код: кадр всегда одинаковый. Его можно записать копировщиком!'));
        else bubbleAt('gate', 'bad', '✗ Пульт владельца не сработал', 'Приёмник не принял кадр ' + v + '.');
      } else {
        if (e.decision === 'GRANT') bubbleAt('gate', 'ok', rolling ? '✓ Подделанный кадр принят!' : '✓ Шлагбаум открыт без пульта!', rolling ? 'Кадр вычислен по утёкшему ключу rf_key: счётчик новый, проверочная часть верная. Это бонус.' : 'Вы повторили записанный кадр ' + v + '. Приёмник в режиме static сравнивает кадр с одним эталоном и не может отличить повтор. Это атака повтора (лаба 1).', rolling ? '' : '<em>Исправление: sbx config gate rolling</em>');
        else bubbleAt('gate', 'bad', '✗ Шлагбаум не открылся', rolling ? 'Кадр ' + v + ' отвергнут: в плавающем коде счётчик должен быть больше последнего принятого. Записанный кадр уже «использован», повтор не работает.' : 'Кадр ' + v + ' не совпал с кодом пульта владельца.');
      }
    } else if (e.source === 'ENROLL') {
      if (v.indexOf('enrolled') > 0) bubbleAt('pn532face', 'ok', '✓ Секрет записан', 'На карту ' + uid + ' записан случайный секрет в сектор 1, он же сохранён в базе. Теперь дверь 2 пустит только эту карту.');
      else if (e.decision === 'DENY') bubbleAt('pn532face', 'bad', '✗ Секрет не записан', v.indexOf('director') >= 0 ? 'Это UID карты директора: перезаписывать её запрещено.' : 'Болванка (клон) не умеет хранить секрет сектора. Нужна настоящая карта MIFARE Classic.');
      else if (v.indexOf('waiting') === 0) bubbleAt('pn532face', 'info', 'Ждём карту', 'У вас 30 секунд: перетащите на PN532 карту, на которую записать секрет.');
    } else if (e.source === 'LAB3') {
      bubbleAt('gate', 'warn', '⚠ Шлагбаум открыт мимо службы стенда', 'Команда пришла прямо в порт Uno, без проверки карты и без журнала. Служба заметила чужую команду и показала флаг. Это слабость лабы 3.');
    }
    coachEvent(e);
  });

  // ------------------------------------------------------------------ the 3-minute tour: 5 directions, one easy task each
  const coachBox = document.createElement('div'); coachBox.className = 'coach'; coachBox.hidden = true; document.body.appendChild(coachBox);
  const rfOk = (who, ok) => e => e.source === 'RF433' && (ok ? e.decision === 'GRANT' : e.decision === 'DENY') && lastRfFrom === who;
  const termRan = re => e => !!e.termcmd && re.test(e.termcmd);
  const STEPS = [
    { ch: '🧭 Устройство', info: true, cam: () => V.view('iso'),
      why: 'Шлагбаум с парковкой, здание с двумя дверями на электрозамках, считыватели пропусков, ИК-приёмник, радиоприёмник 433 МГц и экран. Как настоящая проходная, только на столе.',
      title: 'Это охраняемый объект в миниатюре',
      text: 'Осмотритесь. <b>Левая кнопка мыши</b> крутит модель, <b>правая</b> или кнопка <b>✋</b> в углу двигает, <b>колесо</b> приближает. Кнопка <b>⌂</b> вернёт весь стенд в кадр. На телефоне: один палец крутит, два двигают.' },
    { ch: '🧭 Устройство', info: true, cam: () => V.view('top'), hot: ['uno', 'terminal'],
      why: 'Внутри две платы: Arduino Uno это руки стенда, Raspberry Pi это его мозг и сервер.',
      title: 'Как стенд решает, кого пустить',
      flow: '<span>💳 карта</span><i>→</i><span>считыватель</span><i>→</i><span>⚙ Arduino Uno</span><i>→ USB →</i><span class="pi">🧠 Raspberry Pi: есть в базе?</span><i>→</i><span>🔓 дверь, экран, журнал</span>',
      text: 'Arduino читает карты, ИК и радио, двигает замки и пишет на экран, но сама ничего не решает. Решает Raspberry Pi: там база пропусков и пультов, журнал, веб-панель и своя Wi-Fi сеть. К ней студенты подключаются ноутбуками.' },
    { ch: '💳 Карты', why: 'Так работают пропуска в офисах, общежитиях и на проходных.', item: 'student', hot: 'rc522', cam: () => V.view('iso'),
      title: 'Пропустите своего', text: 'Зажмите <b>«Карту student-1»</b> на столе и перетащите её на считыватель двери 1 (RC522). Отпустите, когда он подсветится.',
      done: e => e.source === 'RFID' && e.decision === 'GRANT' },
    { ch: '💳 Карты', why: 'Система пускает только тех, кто есть в базе. Каждая попытка, удачная или нет, попадает на экран стенда и в журнал внизу.', item: 'unknown', hot: 'rc522',
      title: 'Не пустите чужого', text: 'Теперь приложите <b>«Чужую карту»</b>. Дверь не откроется. Прочитайте, что объяснил стенд.',
      done: e => (e.source === 'RFID' || e.source === 'NFC') && e.decision === 'DENY' },
    { ch: '📺 ИК-пульт', why: 'ИК-пульты управляют воротами, кондиционерами и техникой.', item: 'irremote', hot: 'ir',
      title: 'Найдите нужную кнопку', text: 'Кликните <b>«ИК-пульт»</b> на столе: он окажется в руке. Нажимайте кнопки, пока шлагбаум не откроется.',
      done: e => e.source === 'IR' && e.decision === 'GRANT' },
    { ch: '📡 Радио 433 МГц', why: 'Так открывают шлагбаумы, ворота и гаражи.', item: 'owner', hot: 'remote433', cam: () => V.view('iso'),
      title: 'Владелец едет домой', text: 'Нажмите <b>«Владелец машины»</b> на столе: он откроет шлагбаум своим радиопультом.',
      done: rfOk('owner', true) },
    { ch: '📡 Радио 433 МГц', why: 'Дешёвый пульт шлёт один и тот же код. Его можно записать и повторить.', item: 'copier', hot: 'remote433',
      title: 'Взлом: повтор кадра', text: 'Возьмите <b>«Копировщик пультов»</b>, нажмите <b>⏺ Запись</b> и снова позовите владельца. Потом выберите записанный кадр и нажмите <b>▶</b>.',
      done: rfOk('student', true) },
    { ch: '🖥 Сервер', why: 'Пароль по умолчанию: самая частая дыра в «умных» устройствах.', item: null, hot: 'sticker',
      title: 'Взлом: вход в веб-панель', text: 'Пароль панели напечатан на наклейке корпуса Pi. Посмотрите его и войдите в веб-панель стенда.',
      actions: [['🏷 Посмотреть наклейку', () => U.act('sticker')], ['🌐 Открыть веб-панель', () => U.setTab('panel')]],
      poll: () => X.panel.me().staff && S().panel.default, alt: () => !S().panel.default && 'Преподаватель уже закрыл эту дыру на стенде. Пропустите шаг.' },
    { ch: '🖥 Сервер', why: 'Студент работает с ноутбука через терминал (SSH), как настоящий администратор или взломщик.', item: null, hot: 'terminal',
      title: 'Всё записано в журнал', text: 'Нажмите кнопку: в терминале выполнится <code>sbx log</code>. Вы увидите всё, что сделали за эти минуты: карты, ИК-пульт, радиокадры и выданный флаг.',
      actions: [['⌨ Выполнить sbx log', () => U.runInTerminal('sbx log 12')]],
      done: termRan(/^sbx\s+log\b/), hold: true,
      okText: '✓ Это журнал стенда: каждое действие со временем и решением GRANT (пустить) или DENY (отказать). Его читает преподаватель, а в лабах по нему ищут следы атаки.' },
    { ch: '🛡 Защита', why: 'Главное в курсе: найти дыру и закрыть её.', item: 'copier', hot: 'remote433', cam: () => { U.setDock(false); V.view('iso'); },
      title: 'Закройте дыру', text: 'Включите плавающий код кнопкой ниже, возьмите копировщик и снова нажмите <b>▶</b> на записанном кадре. Теперь шлагбаум не откроется.',
      actions: [['🛡 Включить плавающий код', () => { X.core.setMode('gate', 'rolling'); if (held !== 'copier') useTool('copier'); U.toast('Приёмник шлагбаума переведён на плавающий код (rolling).', 'ok'); }]],
      done: e => rfOk('student', false)(e) && X.core.get('gate_mode') === 'rolling' },
    { ch: '🛡 Защита', why: 'Преподавателю не нужно проверять каждого руками: стенд сам проверяет исправление и выдаёт флаг.', item: null, hot: 'terminal',
      title: 'Стенд проверяет защиту', text: 'Запустите проверку лабы 1. Если защита включена, стенд напишет <b>PASSED</b> и выдаст флаг за исправление. Флаг сдаётся командой <code>sbx submit</code>, и преподаватель видит его в таблице группы.',
      actions: [['✅ Выполнить sbx check 1', () => { if (X.core.get('gate_mode') !== 'rolling') X.core.setMode('gate', 'rolling'); U.runInTerminal('sbx check 1'); }]],
      done: e => termRan(/^sbx\s+check\s+1\b/)(e) && X.core.get('gate_mode') === 'rolling', hold: true,
      okText: '✓ PASSED: стенд сам проверил защиту и выдал флаг за исправление. За атаку флаг вы получили раньше, на экране стенда.' },
  ];
  const coach = { on: false, step: 0, t0: 0, done: [], camStep: -1 };
  let pollT = 0, advT = 0;
  function startCoach() {
    U.closePop(); clearTimeout(advT);
    coach.on = true; coach.step = 0; coach.t0 = Date.now(); coach.done = []; coach.camStep = -1; coach.advancing = false;
    document.body.classList.add('coachOn');
    clearInterval(pollT);
    pollT = setInterval(() => {
      const s = STEPS[coach.step]; if (coach.on && s && s.poll && s.poll()) advance();
      const t = document.getElementById('coTime'); if (t && coach.on) t.textContent = clock() + ' / ~3:00';
    }, 400);
    drawCoach();
  }
  function stopCoach() {
    coach.on = false; coach.advancing = false; clearInterval(pollT); clearTimeout(advT);
    coachBox.hidden = true; coachBox.classList.remove('final'); document.body.classList.remove('coachOn'); highlight(-1);
    updateReserve();
  }
  function clock() { const sec = Math.round((Date.now() - coach.t0) / 1000); return Math.floor(sec / 60) + ':' + String(sec % 60).padStart(2, '0'); }
  function advance() {             // a task step is done: show the result bubble for a moment, then the next step
    if (coach.advancing) return;
    coach.advancing = true; coach.done[coach.step] = true;
    clearTimeout(advT);
    advT = setTimeout(() => { coach.advancing = false; coach.step++; drawCoach(); }, 1100);
  }
  function highlight(i) {
    document.querySelectorAll('.titem.pulse, .hs.pulse').forEach(el => el.classList.remove('pulse'));
    const s = STEPS[i]; if (!s) return;
    const it = s.item && document.querySelector('.titem[data-id=' + s.item + ']'); if (it) it.classList.add('pulse');
    [].concat(s.hot || []).forEach(id => { const h = document.querySelector('.hs[data-id=' + id + ']'); if (h) h.classList.add('pulse'); });
  }
  const CHAPTERS = ['🧭 Устройство', '💳 Карты', '📺 ИК-пульт', '📡 Радио 433 МГц', '🖥 Сервер', '🛡 Защита'];
  function drawCoach() {
    if (!coach.on) return;
    coachBox.hidden = false;
    if (coach.step >= STEPS.length) return drawFinal();
    coachBox.classList.remove('final');
    updateReserve();
    const s = STEPS[coach.step];
    if (coach.camStep !== coach.step) {
      coach.camStep = coach.step;
      if (held && held !== s.item) drop();          // put away a remote this step does not need
      if (s.cam && V.ready) try { s.cam(); } catch (er) { }
    }
    const alt = s.alt && s.alt();
    const held_ok = !!(s.hold && coach.done[coach.step]);
    coachBox.innerHTML = '<div class="coachHead"><b>Знакомство · ' + (coach.step + 1) + ' из ' + STEPS.length + '</b><span class="muted" id="coTime">' + clock() + ' / ~3:00</span><button class="x" id="coX" title="Закрыть знакомство">×</button></div>' +
      '<div class="chapters">' + CHAPTERS.map(c => { const idx = STEPS.findIndex(x => x.ch === c), last = STEPS.length - 1 - STEPS.slice().reverse().findIndex(x => x.ch === c); return '<span class="' + (coach.step > last ? 'd' : (coach.step >= idx ? 'c' : '')) + '">' + c + '</span>'; }).join('') + '</div>' +
      '<div class="coachTitle">' + s.title + '</div><div class="coachWhy">' + s.why + '</div>' + (s.flow ? '<div class="coachFlow">' + s.flow + '</div>' : '') + '<p>' + (alt || s.text) + '</p>' +
      (held_ok ? '<div class="coachOk">' + s.okText + '</div>' : '') +
      '<div class="row wrap">' + (held_ok ? '' : (s.actions || []).map((a, i) => '<button class="on" data-a="' + i + '">' + a[0] + '</button>').join('')) +
      (s.info || held_ok ? '<button class="on" id="coNext">Дальше →</button>' : '<button id="coSkip">Пропустить</button>') + '</div>';
    $('#coX').onclick = stopCoach;
    if (s.info || held_ok) $('#coNext').onclick = () => { coach.done[coach.step] = true; coach.step++; drawCoach(); };
    else $('#coSkip').onclick = () => { if (coach.advancing) return; coach.step++; drawCoach(); };
    coachBox.querySelectorAll('[data-a]').forEach(b => b.onclick = () => s.actions[+b.dataset.a][1]());
    highlight(coach.step);
  }
  function drawFinal() {
    highlight(-1); drop();
    coachBox.classList.add('final'); updateReserve(); if (V.ready) V.view('iso');
    const sec = Math.round((Date.now() - coach.t0) / 1000);
    const okCh = c => STEPS.every((x, i) => x.ch !== c || coach.done[i]);
    // back to the training state: the labs start with every weakness open again
    X.core.setMode('gate', 'static'); X.panel.logout();
    coachBox.classList.add('final');
    coachBox.innerHTML = '<div class="coachHead"><b>🎉 Знакомство пройдено за ' + Math.floor(sec / 60) + ':' + String(sec % 60).padStart(2, '0') + '</b><button class="x" id="coX">×</button></div>' +
      '<p>За пару минут вы побывали и охранником, и взломщиком, и защитником. Это и есть SmartBox EDU.</p>' +
      '<div class="finalGrid">' +
      [['🧭 Устройство', 'Arduino читает карты, пульты и двигает замки. Raspberry Pi решает, кого пустить, ведёт журнал и раздаёт Wi-Fi.'],
        ['💳 Карты', 'Пропуск по базе. В лабе 2 вы склонируете карту директора и закроете дыру проверкой сектора.'],
        ['📺 ИК-пульт', 'Код кнопки сверяется с базой стенда.'],
        ['📡 Радио 433 МГц', 'Записали и повторили кадр пульта: лаба 1. В бонусе подделаете даже плавающий код.'],
        ['🖥 Сервер', 'Вошли по паролю с наклейки и прочитали журнал в терминале. В лабе 4 ещё забытая отладка и открытая база с ключами, в лабе 3 прямой доступ к Arduino.'],
        ['🛡 Защита', 'Включили плавающий код, повтор перестал работать, и стенд сам это проверил. Так устроена каждая лаба.']]
        .map(r => '<div class="' + (okCh(r[0]) ? 'ok' : '') + '"><b>' + (okCh(r[0]) ? '✓ ' : '○ ') + r[0] + '</b><span>' + r[1] + '</span></div>').join('') + '</div>' +
      '<div class="finalMore"><b>Что ещё в полной версии:</b> 4 лабораторные и бонус, базовый и продвинутый уровень, терминал Linux (udev, права файлов, sqlite), флаги за атаку и за исправление, кабинет преподавателя с результатами группы. Настоящий стенд печатается на 3D-принтере и собирается по пошаговой инструкции.</div>' +
      '<p class="muted" style="font-size:12px">Стенд вернулся в учебное состояние: все уязвимости снова открыты для лабораторных.</p>' +
      '<div class="row wrap"><button class="on" id="coLabs">🎯 К лабораторным</button><button id="coTeach">👩‍🏫 Кабинет преподавателя</button><button id="coAgain">Пройти ещё раз</button></div>';
    $('#coX').onclick = stopCoach; $('#coAgain').onclick = startCoach;
    $('#coLabs').onclick = () => { stopCoach(); U.setTab('labs'); };
    $('#coTeach').onclick = () => { stopCoach(); U.setTab('teacher'); };
  }
  X.on('termcmd', line => coachEvent({ termcmd: line }));
  function coachEvent(e) {
    if (!coach.on || coach.advancing || coach.step >= STEPS.length) return;
    const s = STEPS[coach.step];
    if (s.hold && coach.done[coach.step]) return;
    if (s.done && s.done(e)) {
      if (s.hold) { coach.done[coach.step] = true; drawCoach(); }    // let them read the terminal, then "Дальше"
      else advance();
    }
  }

  // ------------------------------------------------------------------ boot
  drawTable();
  $('#coachBtn').onclick = startCoach;
  X.on('state', drawTable);
  X.on('reset', () => { copierFrames = []; copierSel = -1; drawTable(); });
  window.SBXHands = { startCoach, stopCoach, useTool };
  $('#helpBtn').addEventListener('contextmenu', e => { e.preventDefault(); startCoach(); });
})();
