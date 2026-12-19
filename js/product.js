/* SmartBox EDU web: the product layer. Start screen (student / teacher / presentation), licence activation
 * (key or link #license=...), "how to buy", the student's work report and the teacher's group table (no server:
 * codes and files), printable manuals, help, terms and privacy, offline mode (service worker). */
'use strict';
(function () {
  const X = window.SBX, U = window.SBXUI, C = window.SBX_CONTENT, L = window.SBXLicense, R = window.SBXReport;
  const V = window.SBX3D, H = window.SBXHands, PITCH = window.SBXPitch, CFG = window.SBX_CONFIG || {};
  const $ = s => document.querySelector(s), $$ = s => Array.from(document.querySelectorAll(s));
  const esc = U.esc, S = () => X.S;
  const PKEY = 'smartbox-edu-profile', RKEY = 'smartbox-edu-results', TKEY = 'smartbox-edu-time';
  const load = (k, d) => { try { return JSON.parse(localStorage.getItem(k) || 'null') || d; } catch (e) { return d; } };
  const save = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) { } };
  const profile = Object.assign({ name: '', group: '' }, load(PKEY, {}));
  const fmtTime = iso => { const d = new Date(iso); return isNaN(d) ? '' : d.toLocaleDateString('ru-RU') + ' ' + d.toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit' }); };
  const labName = Lb => (Lb.bonus ? 'Бонус' : 'Лаба ' + Lb.n) + '. ' + Lb.short;

  // ---------------------------------------------------------------- contacts and "how to buy"
  function contactsHtml() {
    const c = CFG.contacts || {}, out = [];
    if (c.email) out.push('<a href="mailto:' + esc(c.email) + '">✉ ' + esc(c.email) + '</a>');
    if (c.telegram) out.push('<a href="https://t.me/' + esc(c.telegram.replace(/^@/, '')) + '" target="_blank" rel="noopener">✈ Telegram @' + esc(c.telegram.replace(/^@/, '')) + '</a>');
    if (c.phone) out.push('<a href="tel:' + esc(c.phone.replace(/[^+\d]/g, '')) + '">☎ ' + esc(c.phone) + '</a>');
    if (c.site) out.push('<a href="' + esc(c.site) + '" target="_blank" rel="noopener">🌐 ' + esc(c.site.replace(/^https?:\/\//, '')) + '</a>');
    return out.length ? '<span class="contacts">' + out.join('') + '</span>' : '';
  }
  function openBuy() {
    const pr = CFG.prices || {}, ct = contactsHtml();
    U.modal('<h2>Полная версия SmartBox EDU</h2>' +
      '<table class="tbl cmpT"><thead><tr><th></th><th>Демо</th><th>Полная</th></tr></thead><tbody>' +
      [['Презентация и знакомство за 3 минуты', 1, 1], ['3D-стенд целиком: карты, пульты, радио, терминал, веб-панель', 1, 1], ['Лаба 1: повтор радиокадра', 1, 1],
        ['Лабы 2–4 и бонус', 0, 1], ['Флаги и автопроверка по всем лабам', 0, 1], ['Кабинет преподавателя: сбор работ, таблица для Excel', 0, 1],
        ['Ссылка, открывающая полную версию всей группе', 0, 1], ['Методички по всем лабам, решения и критерии оценки', 0, 1]]
        .map(r => '<tr><td>' + r[0] + '</td><td>' + (r[1] ? '✓' : '—') + '</td><td>✓</td></tr>').join('') + '</tbody></table>' +
      '<div class="buyGrid"><div><b>🌐 Веб-версия</b><span>лицензия на колледж, студентов сколько угодно</span><em>' + esc(pr.web || 'цена по запросу') + '</em></div>' +
      '<div><b>🔧 Стенд + веб-версия</b><span>настоящее железо и та же лаборатория в браузере</span><em>' + esc(pr.stand || 'цена по запросу') + '</em></div></div>' +
      '<p><b>Как это работает:</b> вы оставляете заявку, получаете счёт, после оплаты приходит ключ лицензии и ссылка для студентов. Преподавателю можно бесплатно получить пробный ключ.</p>' +
      (ct ? '<p><b>Связаться:</b> ' + ct + '</p>' : '<p class="muted">Контакты для заказа появятся здесь.</p>') +
      '<div class="actions"><button id="bKey">🔑 У меня есть ключ</button><button id="bClose" class="primary">Понятно</button></div>');
    $('#bClose').onclick = U.closeModal;
    $('#bKey').onclick = openLicense;
  }

  // ---------------------------------------------------------------- licence
  function licChip() {
    let b = $('#licBtn');
    if (!b) { b = document.createElement('button'); b.id = 'licBtn'; b.className = 'chip licChip'; b.onclick = openLicense; $('.me').insertBefore(b, $('#flagsBtn')); }
    const li = L.info();
    b.classList.toggle('full', L.full());
    b.innerHTML = L.full() ? '🔑<span class="lbl2"> ' + (L.teacher() ? 'Преподаватель' : 'Полная') + (li.trial ? ' · проба' : '') + '</span>' : (li && li.expired ? '⏳<span class="lbl2"> Лицензия истекла</span>' : '🎁<span class="lbl2"> Демо</span>');
    b.title = L.full() ? 'Лицензия: ' + li.org + ', до ' + L.ruDate(li.until) + (L.teacher() ? ' (ключ преподавателя)' : ' (ключ студента)') : 'Демо-версия: лаба 1. Нажмите, чтобы ввести ключ';
  }
  function openLicense() {
    const li = L.info();
    const status = L.full()
      ? '<div class="card licCard"><b>✓ Полная версия' + (li.trial ? ' (пробная)' : '') + '</b><span>' + esc(li.org) + ' · до ' + esc(L.ruDate(li.until)) + ' · ' + (L.teacher() ? 'ключ преподавателя: открыто всё' : 'ключ студента: все лабы, без кабинета преподавателя') + '</span></div>'
      : '<div class="card"><b>' + (li && li.expired ? '⏳ Срок лицензии закончился ' + esc(L.ruDate(li.until)) : '🎁 Сейчас демо-версия') + '</b><br><span class="muted">Открыты знакомство, весь стенд и лаба 1.</span></div>';
    U.modal('<h2>Лицензия SmartBox EDU</h2>' + status +
      '<label class="lbl" for="lKey">Ключ лицензии (начинается с SBX1.)</label><textarea id="lKey" rows="3" spellcheck="false" placeholder="SBX1.…"></textarea>' +
      '<div class="muted" style="font-size:12.5px">Ключ выдаёт продавец после оплаты. Студентам удобнее ссылка от преподавателя: она сама вводит ключ.</div>' +
      '<div class="actions">' + (L.full() ? '<button id="lLink">🔗 Ссылка для студентов</button><button id="lDel">Удалить с этого компьютера</button>' : '<button id="lBuy">Как получить</button>') +
      '<button id="lCancel">Закрыть</button><button id="lOk" class="primary">Активировать</button></div>');
    $('#lCancel').onclick = U.closeModal;
    if ($('#lBuy')) $('#lBuy').onclick = openBuy;
    if ($('#lLink')) $('#lLink').onclick = () => U.copy(L.link());
    if ($('#lDel')) $('#lDel').onclick = () => { L.remove(); U.closeModal(); U.toast('Ключ удалён с этого компьютера: снова демо-версия.', 'ok'); };
    $('#lOk').onclick = () => {
      const r = L.activate($('#lKey').value);
      if (!r.ok) { U.toast(esc(r.why), 'err'); return; }
      U.closeModal();
      U.toast('🔑 Полная версия открыта: ' + esc(r.org) + ', до ' + esc(L.ruDate(r.until)) + '.', 'ok');
    };
    setTimeout(() => $('#lKey') && $('#lKey').focus(), 40);
  }
  function fromHash() {          // #license=SBX1... (a link from the teacher) and #investors
    const h = decodeURIComponent(location.hash.slice(1));
    const m = h.match(/(?:^|&)license=([^&]+)/);
    let handled = false;
    if (m) {
      handled = true;
      const r = L.activate(m[1]);
      history.replaceState(null, '', location.pathname + location.search);       // the key does not stay in the address bar
      setTimeout(() => {
        if (r.ok) U.modal('<h2>🔑 Полная версия открыта</h2><p>Лицензия: <b>' + esc(r.org) + '</b>, действует до ' + esc(L.ruDate(r.until)) + (r.trial ? ' (пробная)' : '') + '.</p><p>Ключ сохранён в этом браузере. ' + (r.role === 'teacher' ? 'Открыто всё: лабораторные, бонус, методички, кабинет преподавателя с решениями и сбором работ.' : 'Открыты все лабораторные, бонус и методичка студента.') + '</p>' +
          '<div class="actions">' + (r.role === 'teacher' ? '<button id="hTeach">👩‍🏫 Как провести занятие</button>' : '') + '<button id="hTour">▶ Знакомство · 3 мин</button><button id="hLabs" class="primary">🎯 К лабораторным</button></div>');
        else U.modal('<h2>Ключ не подошёл</h2><p>' + esc(r.why) + '</p><p class="muted">Попросите у преподавателя новую ссылку.</p><div class="actions"><button id="hOk" class="primary">Понятно</button></div>');
        if ($('#hOk')) $('#hOk').onclick = U.closeModal;
        if ($('#hLabs')) $('#hLabs').onclick = () => { U.closeModal(); U.setTab('labs'); };
        if ($('#hTour')) $('#hTour').onclick = () => { U.closeModal(); U.setDock(false); H.startCoach(); };
        if ($('#hTeach')) $('#hTeach').onclick = () => { U.closeModal(); openTeacherGuide(); };
      }, 350);
    }
    if (/(^|&)investors\b/.test(h)) { handled = true; setTimeout(() => PITCH.open(0, { investors: true }), 300); }
    return handled;
  }

  // ---------------------------------------------------------------- start screen and help
  function startScreen() {
    U.modal('<div class="pitch"><div class="pitchTag">SmartBox EDU · ' + (L.full() ? 'полная версия' : 'демо-версия') + '</div>' +
      '<h2>Виртуальная лаборатория по безопасности систем доступа</h2>' +
      '<p class="pitchLead">Охраняемый объект в миниатюре: двери с пропусками, шлагбаум с радиопультом, ИК-управление и сервер с веб-панелью. Внутри те же уязвимости, что в реальных системах. Вы атакуете их своими руками, потом закрываете, а стенд сам проверяет результат.</p>' +
      '<div class="roles"><button id="rStudent"><b>🎓 Я студент</b><span>Знакомство за 3 минуты, потом лабораторные</span></button>' +
      '<button id="rTeacher"><b>👩‍🏫 Я преподаватель</b><span>Как провести занятие, сбор работ, лицензия</span></button>' +
      '<button id="rPitch"><b>▶ О продукте</b><span>Короткая презентация: зачем и как это работает</span></button></div>' +
      '<div class="row wrap" style="justify-content:space-between;margin-top:10px"><button id="rLook" class="linkish">Просто осмотреть стенд</button><button id="rKey" class="linkish">🔑 Ввести ключ лицензии</button></div></div>');
    $('#rStudent').onclick = () => { U.closeModal(); U.setTab('stand', true); U.setDock(false); H.startCoach(); };
    $('#rTeacher').onclick = openTeacherGuide;
    $('#rPitch').onclick = () => { U.closeModal(); PITCH.open(0); };
    $('#rLook').onclick = () => { U.closeModal(); U.setTab('stand'); };
    $('#rKey').onclick = openLicense;
  }
  const TEACHER_STEPS = [
    ['🔑 Получите ключ', 'После оплаты или для пробы продавец присылает две ссылки: для преподавателя и для студентов. Откройте свою: полная версия и кабинет включатся в этом браузере.'],
    ['🔗 Отправьте ссылку группе', 'Ссылку для студентов пришлите в чат группы (она же есть в кабинете: «Скопировать ссылку для студентов»). Она открывает все лабы, но не кабинет и не решения. Студентам ничего устанавливать не нужно.'],
    ['🎯 Студенты работают', 'Каждый выполняет лабораторные в своём браузере: в классе или дома. Шаги отмечаются сами, за атаку и за исправление стенд выдаёт флаги.'],
    ['📤 Студенты сдают работу', 'Кнопка «Сдать работу» на вкладке «Лабораторные» даёт код или файл с результатами и ответами на вопросы. Его присылают вам в чат или на почту.'],
    ['📥 Вы видите таблицу группы', 'В кабинете вставьте коды или выберите файлы: появится таблица по всем лабам. Кнопка «Скачать для Excel» выгружает её в журнал.'],
  ];
  function openTeacherGuide() {
    U.modal('<h2>👩‍🏫 Как провести занятие</h2><ol class="tSteps">' + TEACHER_STEPS.map(s => '<li><b>' + s[0] + '</b><span>' + s[1] + '</span></li>').join('') + '</ol>' +
      '<p class="muted">Со стендом: те же лабы на настоящем железе, а сайт для подготовки к занятию и домашней практики. Сервер не нужен: результаты хранятся у студентов и у вас в браузере, наружу ничего не уходит.</p>' +
      '<div class="actions">' + (L.teacher() ? '<button id="gCab" class="primary">Открыть кабинет преподавателя</button>' : '<button id="gBuy">Как получить полную версию</button><button id="gKey" class="primary">🔑 Ввести ключ</button>') + '<button id="gDemo">▶ Сначала знакомство</button></div>');
    if ($('#gCab')) $('#gCab').onclick = () => { U.closeModal(); U.setTab('teacher'); };
    if ($('#gBuy')) $('#gBuy').onclick = openBuy;
    if ($('#gKey')) $('#gKey').onclick = openLicense;
    $('#gDemo').onclick = () => { U.closeModal(); U.setTab('stand', true); U.setDock(false); H.startCoach(); };
  }
  const HELP = {
    use: () => '<ul class="plain">' +
      '<li><b>Модель.</b> Левая кнопка мыши крутит, правая (или ✋ в углу) двигает, колесо приближает, ⌂ показывает весь стенд. На телефоне: один палец крутит, два двигают.</li>' +
      '<li><b>Стол.</b> Карты перетаскивайте на считыватели, пульты берите в руку кликом. Что решил стенд, объясняет пузырь на модели.</li>' +
      '<li><b>Метки на модели</b> открывают действия: приложить карту, пульты, экран, порт Arduino, наклейку с паролем.</li>' +
      '<li><b>Лабораторные.</b> Шаги отмечаются сами. Команды кликабельны: вставляются в терминал. Флаги копируются с экрана стенда.</li>' +
      '<li><b>Терминал</b> это SSH на Raspberry Pi стенда: <code>sbx help</code>, Tab дополняет, ↑↓ история, Ctrl+C прерывает.</li>' +
      '<li><b>Сдать работу:</b> вкладка «Лабораторные», кнопка «Сдать работу».</li>' +
      '<li><b>Без интернета.</b> После первого открытия сайт работает и офлайн. В Chrome и Edge его можно установить как приложение (значок в адресной строке).</li></ul>',
    teacher: () => '<ol class="tSteps">' + TEACHER_STEPS.map(s => '<li><b>' + s[0] + '</b><span>' + s[1] + '</span></li>').join('') + '</ol>',
    terms: () => '<p><b>Только для обучения.</b> Все атаки в SmartBox EDU направлены на учебный стенд и его виртуальную копию. Применять эти приёмы к чужим системам, устройствам и сетям без письменного разрешения владельца запрещено: это преследуется по закону (в России статьи 272–274.1 УК РФ).</p>' +
      '<p><b>Демо-версия</b> бесплатна. <b>Полная версия</b> открывается ключом лицензии, который продавец выдаёт колледжу после оплаты. Ключ действует до даты, указанной в нём. Передавать ключ и ссылку с ключом можно только студентам и преподавателям организации, на которую выдана лицензия.</p>' +
      '<p>Программа предоставляется «как есть». Права на SmartBox EDU, его тексты, задания и 3D-модель принадлежат правообладателю' + (CFG.seller ? ': ' + esc(CFG.seller) : '') + '.</p>',
    privacy: () => '<p>Сайт <b>не собирает персональные данные</b> и не использует cookie и счётчики посещений. Всё, что вы делаете (прогресс, флаги, имя, ответы, ключ лицензии), хранится только в вашем браузере (localStorage) и никуда не отправляется.</p>' +
      '<p>Код «Сдать работу» вы передаёте преподавателю сами. В нём то, что вы ввели (ФИО, группа), результаты лабораторных и ответы на вопросы.</p>' +
      '<p>Сайт размещён на GitHub Pages: как любой хостинг, GitHub может записывать технические журналы (IP-адрес, время запроса) по своей политике конфиденциальности.</p>' +
      '<p>Чтобы стереть всё, очистите данные этого сайта в настройках браузера.</p>',
  };
  function openHelp(tab) {
    tab = tab || 'use';
    const tabs = [['use', 'Как пользоваться'], ['teacher', 'Преподавателю'], ['terms', 'Правила'], ['privacy', 'Конфиденциальность']];
    U.modal('<h2>SmartBox EDU <span class="muted" style="font-size:13px;font-weight:400">версия ' + esc(CFG.version || '') + '</span></h2>' +
      '<div class="seg helpTabs">' + tabs.map(t => '<button data-h="' + t[0] + '" class="' + (t[0] === tab ? 'on' : '') + '">' + t[1] + '</button>').join('') + '</div>' +
      '<div class="helpBody">' + HELP[tab]() + '</div>' +
      '<div class="actions"><button id="hStart">Стартовый экран</button><button id="hLic">🔑 Лицензия</button><button id="hPitch">▶ О продукте</button><button id="hClose" class="primary">Закрыть</button></div>');
    $$('.helpTabs [data-h]').forEach(b => b.onclick = () => openHelp(b.dataset.h));
    $('#hClose').onclick = U.closeModal; $('#hLic').onclick = openLicense; $('#hStart').onclick = startScreen;
    $('#hPitch').onclick = () => { U.closeModal(); PITCH.open(0); };
  }

  // ---------------------------------------------------------------- the student's profile
  function openProfile() {
    U.modal('<h2>👤 Профиль</h2><label class="lbl" for="pfName">Фамилия и имя (для преподавателя)</label><input id="pfName" maxlength="60" value="' + esc(profile.name) + '" placeholder="Иванов Иван">' +
      '<label class="lbl" for="pfGroup">Группа</label><input id="pfGroup" maxlength="24" value="' + esc(profile.group) + '" placeholder="ИБ-21">' +
      '<label class="lbl" for="pfUser">Логин на стенде (латиницей, его видно в журнале и терминале)</label><input id="pfUser" maxlength="24" value="' + esc(S().user) + '" spellcheck="false">' +
      '<div class="actions"><button id="pfCancel">Отмена</button><button id="pfOk" class="primary">Сохранить</button></div>');
    $('#pfCancel').onclick = U.closeModal;
    $('#pfOk').onclick = () => {
      const u = $('#pfUser').value.trim().toLowerCase();
      if (!/^[a-z][a-z0-9_-]{0,23}$/.test(u)) { U.toast('Логин: латинские буквы, цифры, _ и -, начинается с буквы.', 'err'); return; }
      profile.name = $('#pfName').value.trim(); profile.group = $('#pfGroup').value.trim(); save(PKEY, profile);
      U.setUser(u); U.closeModal(); U.toast('Профиль сохранён.', 'ok');
    };
  }

  // ---------------------------------------------------------------- active time (for the teacher's table)
  let lastInput = Date.now();
  ['pointerdown', 'keydown', 'wheel'].forEach(ev => document.addEventListener(ev, () => { lastInput = Date.now(); }, { passive: true }));
  setInterval(() => {
    if (document.visibilityState !== 'visible' || Date.now() - lastInput > 90000) return;
    const t = load(TKEY, {}); t[S().user] = (t[S().user] || 0) + 15; save(TKEY, t);
  }, 15000);

  // ---------------------------------------------------------------- the work report
  const mdone = m => { const ms = S().milestones; return (Array.isArray(m) ? m : [m]).every(x => !!ms[x]); };
  function collectWork() {
    const subs = (S().submissions[S().user]) || {}, notes = U.ui.notes || {}, li = L.info();
    const labs = {};
    C.LABS.forEach(Lb => {
      const steps = Lb.steps.filter(s => s.m);
      const q = {}; Lb.questions.forEach((x, i) => { const a = (notes[Lb.n + '-' + i] || '').trim(); if (a) q[i] = a.slice(0, 4000); });
      labs[Lb.n] = { s: [steps.filter(s => mdone(s.m)).length, steps.length], c: !!S().milestones['l' + Lb.n + '_check'], q };
    });
    const f = {}; Object.keys(subs).forEach(k => { f[k] = subs[k]; });
    return { v: 1, n: profile.name, g: profile.group, u: S().user, d: new Date().toISOString(), lic: L.full() ? { o: li.org, id: li.id } : null,
      labs, f, w: ((S().attempts || {})[S().user] || [0, 0])[1], t: load(TKEY, {})[S().user] || 0 };
  }
  function submitWork() {
    U.modal('<h2>📤 Сдать работу</h2><p>Код содержит ваши результаты по лабораторным, сданные флаги и ответы на вопросы. Его нужно отправить преподавателю: в чат, на почту или файлом.</p>' +
      '<label class="lbl" for="wN">Фамилия и имя</label><input id="wN" maxlength="60" value="' + esc(profile.name) + '" placeholder="Иванов Иван">' +
      '<label class="lbl" for="wG">Группа</label><input id="wG" maxlength="24" value="' + esc(profile.group) + '" placeholder="ИБ-21">' +
      '<div id="wSum" class="wSum"></div><div id="wOut"></div>' +
      '<div class="actions"><button id="wCancel">Закрыть</button><button id="wMake" class="primary">Получить код</button></div>');
    const work = collectWork();
    const nf = Object.keys(work.f).length, total = Object.keys(X.FLAG_KEYS).length;
    $('#wSum').innerHTML = '<b>Будет передано:</b> флагов ' + nf + ' из ' + total + ', ' + C.LABS.map(Lb => (Lb.bonus ? 'бонус' : 'Л' + Lb.n) + ' ' + work.labs[Lb.n].s[0] + '/' + work.labs[Lb.n].s[1]).join(', ') + ' шагов, ответов на вопросы: ' + C.LABS.reduce((a, Lb) => a + Object.keys(work.labs[Lb.n].q).length, 0) + '.' + (L.full() ? '' : ' <span class="muted">(демо-версия)</span>');
    $('#wCancel').onclick = U.closeModal;
    $('#wMake').onclick = async () => {
      const n = $('#wN').value.trim(), g = $('#wG').value.trim();
      if (n.length < 3) { U.toast('Напишите фамилию и имя: так преподаватель найдёт вашу работу.', 'err'); $('#wN').focus(); return; }
      profile.name = n; profile.group = g; save(PKEY, profile);
      const w = collectWork();
      let code;
      try { code = await R.encode(w); } catch (e) { U.toast('Не получилось собрать код: ' + esc(e.message), 'err'); return; }
      $('#wOut').innerHTML = '<label class="lbl">Ваш код (скопируйте целиком)</label><textarea id="wCode" rows="4" readonly spellcheck="false"></textarea>' +
        '<div class="row wrap"><button class="on" id="wCopy">📋 Скопировать код</button><button id="wFile">⬇ Скачать файлом</button><button id="wTxt">⬇ Отчёт .txt</button></div>';
      $('#wCode').value = code;
      $('#wCopy').onclick = () => U.copy(code);
      $('#wFile').onclick = () => download('SmartBox_' + safeName(n) + (g ? '_' + safeName(g) : '') + '.sbx', 'SmartBox EDU: работа студента\n' + n + (g ? ', ' + g : '') + '\n' + fmtTime(w.d) + '\n\n' + code + '\n', 'text/plain');
      $('#wTxt').onclick = () => download('SmartBox_отчёт_' + safeName(n) + '.txt', reportText(w), 'text/plain');
      $('#wMake').textContent = 'Обновить код';
    };
  }
  const safeName = s => String(s).replace(/[\\/:*?"<>|\s]+/g, '_').slice(0, 40);
  function download(name, text, type) {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([text], { type: (type || 'text/plain') + ';charset=utf-8' }));
    a.download = name; document.body.appendChild(a); a.click();
    setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 800);
  }
  function reportText(w) {
    let t = 'Отчёт по лабораторным SmartBox EDU\nСтудент: ' + w.n + (w.g ? '\nГруппа: ' + w.g : '') + '\nЛогин на стенде: ' + w.u + '\nДата: ' + fmtTime(w.d) + '\nВремени в работе: ' + Math.round(w.t / 60) + ' мин\n\n';
    C.LABS.forEach(Lb => {
      const lw = w.labs[Lb.n] || { s: [0, 0], q: {} };
      t += labName(Lb) + '\n  шагов выполнено: ' + lw.s[0] + ' из ' + lw.s[1] + (lw.c ? ', проверка исправления пройдена' : '') + '\n';
      Lb.flags.forEach(k => { t += '  флаг «' + X.FLAG_TITLES[k] + '»: ' + (w.f[k] ? 'сдан ' + w.f[k] : 'не сдан') + '\n'; });
      Lb.questions.forEach((q, i) => { t += '  Вопрос: ' + q + '\n  Ответ: ' + (lw.q[i] || '—') + '\n'; });
      t += '\n';
    });
    return t;
  }

  // ---------------------------------------------------------------- the teacher's group table
  let results = load(RKEY, []);
  const keyOf = w => (String(w.n).trim().toLowerCase() + '|' + String(w.g || '').trim().toLowerCase());
  async function importText(text) {
    const codes = R.find(text);
    let added = 0, updated = 0; const errors = [];
    for (const c of codes) {
      try {
        const w = await R.decode(c);
        if (!w || !w.labs || typeof w.n !== 'string') throw new Error('в коде нет результатов');
        const i = results.findIndex(r => keyOf(r) === keyOf(w));
        if (i < 0) { results.push(w); added++; }
        else if (String(w.d) >= String(results[i].d)) { results[i] = w; updated++; }
      } catch (e) { errors.push(e.message); }
    }
    save(RKEY, results);
    return { found: codes.length, added, updated, errors };
  }
  const labCell = (w, Lb) => {
    const got = Lb.flags.filter(k => w.f && w.f[k]).length, all = Lb.flags.length, lw = (w.labs || {})[Lb.n] || { s: [0, 0] };
    const cls = got === all ? 'y' : (got || lw.s[0] ? 'p' : 'n');
    return '<td class="' + cls + '" title="' + esc(labName(Lb)) + ': флагов ' + got + '/' + all + ', шагов ' + lw.s[0] + '/' + lw.s[1] + (lw.c ? ', проверка пройдена' : '') + '">' + got + '/' + all + '</td>';
  };
  function renderResults(el) {
    if (!el) return;
    const li = L.info(), orgNow = li ? li.org : '';
    const sorted = results.slice().sort((a, b) => (String(a.g).localeCompare(String(b.g), 'ru') || String(a.n).localeCompare(String(b.n), 'ru')));
    const total = Object.keys(X.FLAG_KEYS).length;
    el.innerHTML = '<p class="muted" style="margin-top:0">Студенты нажимают «Сдать работу» и присылают код или файл .sbx. Вставьте сюда сразу много кодов (можно целым сообщением из чата) или выберите файлы.</p>' +
      '<textarea id="rIn" rows="3" spellcheck="false" placeholder="SBXR1.…"></textarea>' +
      '<div class="row wrap"><button class="on" id="rAdd">📥 Добавить коды</button><label class="filebtn">📂 Выбрать файлы<input type="file" id="rFiles" accept=".sbx,.txt" multiple hidden></label>' +
      (results.length ? '<button id="rCsv">⬇ Скачать для Excel</button><button id="rClear">Очистить таблицу</button>' : '') + '</div>' +
      (results.length ? '<div class="tablewrap"><table class="tbl results"><thead><tr><th>Студент</th><th>Группа</th>' + C.LABS.map(Lb => '<th class="r" title="' + esc(labName(Lb)) + '">' + (Lb.bonus ? 'Б' : 'Л' + Lb.n) + '</th>').join('') + '<th>Флаги</th><th>Мин</th><th>Сдано</th><th></th></tr></thead><tbody>' +
        sorted.map(w => { const nf = Object.keys(w.f || {}).length; const warn = !w.lic ? 'демо-версия' : (orgNow && w.lic.o !== orgNow ? 'другая лицензия: ' + w.lic.o : '');
          return '<tr><td><button class="linkish" data-open="' + esc(keyOf(w)) + '">' + esc(w.n) + '</button>' + (warn ? ' <span class="wtag" title="' + esc(warn) + '">⚠</span>' : '') + '</td><td>' + esc(w.g || '') + '</td>' + C.LABS.map(Lb => labCell(w, Lb)).join('') +
            '<td><b>' + nf + '</b>/' + total + '</td><td>' + Math.round((w.t || 0) / 60) + '</td><td>' + esc(fmtTime(w.d)) + '</td><td><button class="x" data-del="' + esc(keyOf(w)) + '" title="Убрать из таблицы">×</button></td></tr>'; }).join('') +
        '</tbody></table></div><div class="muted" style="font-size:12px">Ячейка: сдано флагов в лабе. Зелёный: все, жёлтый: начата. ⚠: работа из демо-версии или по чужой лицензии. Клик по фамилии: ответы на вопросы.</div>'
        : '<div class="muted">Пока пусто.</div>');
    const after = r => {
      U.toast('Найдено кодов: ' + r.found + '. Новых: ' + r.added + ', обновлено: ' + r.updated + (r.errors.length ? '. Ошибок: ' + r.errors.length + ' (' + esc(r.errors[0]) + ')' : '') + '.', r.errors.length ? 'warn' : 'ok');
      renderResults(el);
    };
    $('#rAdd').onclick = async () => { const v = $('#rIn').value; if (!R.find(v).length) { U.toast('Кодов SBXR1… не найдено. Скопируйте код у студента целиком.', 'err'); return; } after(await importText(v)); };
    $('#rFiles').onchange = async e => { let all = ''; for (const f of e.target.files) all += '\n' + await f.text(); after(await importText(all)); };
    if ($('#rCsv')) $('#rCsv').onclick = () => exportCsv(sorted);
    if ($('#rClear')) $('#rClear').onclick = () => {
      U.modal('<h2>Очистить таблицу?</h2><p>Будут удалены все загруженные работы (' + results.length + '). Коды у студентов останутся, их можно загрузить снова.</p><div class="actions"><button id="cNo">Отмена</button><button id="cYes" class="primary">Очистить</button></div>');
      $('#cNo').onclick = U.closeModal; $('#cYes').onclick = () => { results = []; save(RKEY, results); U.closeModal(); renderResults(el); };
    };
    el.querySelectorAll('[data-del]').forEach(b => b.onclick = () => { results = results.filter(r => keyOf(r) !== b.dataset.del); save(RKEY, results); renderResults(el); });
    el.querySelectorAll('[data-open]').forEach(b => b.onclick = () => { const w = results.find(r => keyOf(r) === b.dataset.open); if (w) openWork(w); });
  }
  function openWork(w) {
    U.modal('<h2>' + esc(w.n) + (w.g ? ' · ' + esc(w.g) : '') + '</h2><p class="muted">Сдано ' + esc(fmtTime(w.d)) + ', логин ' + esc(w.u) + ', в работе ' + Math.round((w.t || 0) / 60) + ' мин, неверных флагов ' + (w.w || 0) + (w.lic ? ', лицензия: ' + esc(w.lic.o) : ', демо-версия') + '</p>' +
      '<div class="workView">' + C.LABS.map(Lb => { const lw = (w.labs || {})[Lb.n] || { s: [0, 0], q: {} };
        return '<details class="explain" open><summary>' + esc(labName(Lb)) + ' · шагов ' + lw.s[0] + '/' + lw.s[1] + (lw.c ? ' · проверка ✓' : '') + '</summary>' +
          '<div class="flagrow">' + Lb.flags.map(k => '<span class="chip ' + (w.f && w.f[k] ? 'got' : '') + '">' + (w.f && w.f[k] ? '✓ ' : '· ') + esc(X.FLAG_TITLES[k]) + '</span>').join('') + '</div>' +
          Lb.questions.map((q, i) => '<p><b>' + esc(q) + '</b><br>' + (lw.q && lw.q[i] ? esc(lw.q[i]).replace(/\n/g, '<br>') : '<span class="muted">нет ответа</span>') + '</p>').join('') + '</details>'; }).join('') + '</div>' +
      '<div class="actions"><button id="owTxt">⬇ Отчёт .txt</button><button id="owClose" class="primary">Закрыть</button></div>');
    $('#owClose').onclick = U.closeModal;
    $('#owTxt').onclick = () => download('SmartBox_отчёт_' + safeName(w.n) + '.txt', reportText(w), 'text/plain');
  }
  function exportCsv(rows) {
    const q = v => '"' + String(v === undefined || v === null ? '' : v).replace(/"/g, '""') + '"';
    const head = ['Студент', 'Группа'].concat(C.LABS.map(Lb => (Lb.bonus ? 'Бонус' : 'Лаба ' + Lb.n) + ' флаги')).concat(C.LABS.map(Lb => (Lb.bonus ? 'Бонус' : 'Лаба ' + Lb.n) + ' шаги'))
      .concat(['Флагов всего', 'Проверок пройдено', 'Неверных флагов', 'Минут в работе', 'Ответов на вопросы', 'Сдано', 'Лицензия']);
    const lines = [head.map(q).join(';')].concat(rows.map(w => {
      const labs = w.labs || {};
      return [w.n, w.g].concat(C.LABS.map(Lb => Lb.flags.filter(k => w.f && w.f[k]).length + '/' + Lb.flags.length))
        .concat(C.LABS.map(Lb => { const s = (labs[Lb.n] || {}).s || [0, 0]; return s[0] + '/' + s[1]; }))
        .concat([Object.keys(w.f || {}).length, C.LABS.filter(Lb => (labs[Lb.n] || {}).c).length, w.w || 0, Math.round((w.t || 0) / 60),
          C.LABS.reduce((a, Lb) => a + Object.keys((labs[Lb.n] || {}).q || {}).length, 0), fmtTime(w.d), w.lic ? w.lic.o : 'демо']).map(q).join(';');
    }));
    download('SmartBox_результаты_' + new Date().toISOString().slice(0, 10) + '.csv', '﻿' + lines.join('\r\n') + '\r\n', 'text/csv');
  }

  // ---------------------------------------------------------------- printable manuals
  function printManual(teacher) {
    const labs = C.LABS.filter(Lb => L.labOpen(Lb.n));
    if (teacher && !L.teacher()) { openBuy(); return; }
    const plain = s => esc(s).replace(/\n/g, '<br>');
    const html = '<!doctype html><html lang="ru"><head><meta charset="utf-8"><title>SmartBox EDU · ' + (teacher ? 'методичка преподавателя' : 'методичка студента') + '</title><style>' +
      'body{font:15px/1.55 system-ui,Segoe UI,Arial,sans-serif;color:#111;max-width:820px;margin:24px auto;padding:0 18px}h1{font-size:26px;margin:0 0 4px}h2{font-size:20px;margin:28px 0 6px;border-bottom:2px solid #222;padding-bottom:4px;page-break-before:always}' +
      'h2.first{page-break-before:auto}h3{font-size:16px;margin:14px 0 4px}code,pre{font-family:Consolas,monospace;font-size:13px;background:#f2f2f2;border-radius:4px;padding:1px 4px}pre{padding:8px;white-space:pre-wrap}' +
      '.box{border:1px solid #bbb;border-radius:8px;padding:8px 12px;margin:8px 0}.sol{background:#fff8e1;border-color:#e0b84d}.note{color:#555;font-size:13px}ol li{margin:3px 0}.lines{border-bottom:1px solid #999;height:26px}' +
      '.bar{position:sticky;top:0;background:#fff;padding:8px 0;border-bottom:1px solid #ddd;margin-bottom:12px}.bar button{font-size:15px;padding:6px 14px}@media print{.bar{display:none}}</style></head><body>' +
      '<h1>SmartBox EDU</h1><div>' + (teacher ? 'Методичка преподавателя: задания, теория, вопросы, решения и критерии' : 'Методичка студента: лабораторные работы по безопасности систем доступа') + '</div>' +
      '<p class="note">Все атаки выполняются только на учебном стенде SmartBox EDU и его веб-версии. Применять эти приёмы к чужим системам запрещено законом.</p>' +
      (teacher ? '<div class="box"><b>Критерии оценки (рекомендация).</b> «Удовлетворительно»: сдан флаг атаки и описан механизм уязвимости. «Хорошо»: плюс исправление (флаг исправления или PASSED в <code>sbx check</code>). «Отлично»: плюс ответы на все вопросы с объяснением, почему исправление работает и что ещё можно улучшить.</div>' : '') +
      labs.map((Lb, idx) => { const T = C.TASKS[Lb.n];
        return '<h2 class="' + (idx ? '' : 'first') + '">' + esc(labName(Lb)) + '</h2><p><b>Цель.</b> ' + esc(Lb.goal) + '</p>' +
          (T ? '<h3>Задание (базовый уровень)</h3><div class="box">' + plain(T.basic) + '</div><h3>Задание (продвинутый уровень)</h3><div class="box">' + plain(T.advanced) + '</div>' : '') +
          '<h3>Шаги</h3><ol>' + Lb.steps.map(s => '<li>' + esc(s.t) + (s.cmd ? ' <code>' + esc(s.cmd) + '</code>' : '') + '</li>').join('') + '</ol>' +
          '<h3>Теория</h3><div>' + Lb.theory + '</div>' +
          '<h3>Вопросы для отчёта</h3><ol>' + Lb.questions.map(q => '<li>' + esc(q) + (teacher ? '' : '<div class="lines"></div><div class="lines"></div>') + '</li>').join('') + '</ol>' +
          '<p class="note">Флаги: ' + Lb.flags.map(k => esc(X.FLAG_TITLES[k])).join(', ') + '.</p>' +
          (teacher ? '<h3>Решение</h3><div class="box sol">' + plain(Lb.teacher) + '</div>' : '');
      }).join('') +
      (!teacher && !L.full() ? '<h2>Лабы 2–4 и бонус</h2><p>Доступны в полной версии SmartBox EDU.</p>' : '') +
      '<p class="note" style="margin-top:30px">SmartBox EDU ' + esc(CFG.version || '') + (L.full() ? ' · лицензия: ' + esc(L.info().org) : ' · демо-версия') + '</p></body></html>';
    // shown on the page itself (no pop-up window: school browsers often block them), printed from an iframe
    let ov = $('#manualView');
    if (ov) ov.remove();
    ov = document.createElement('div'); ov.id = 'manualView'; ov.className = 'manualView';
    ov.innerHTML = '<div class="mvBar"><b>📘 ' + (teacher ? 'Методичка преподавателя' : 'Методичка студента') + '</b><span class="muted">Чтобы получить PDF, в окне печати выберите «Сохранить как PDF».</span>' +
      '<button class="on" id="mvPrint">🖨 Печать или PDF</button><button id="mvClose">✕ Закрыть</button></div><iframe id="mvFrame" title="Методичка"></iframe>';
    document.body.appendChild(ov);
    const fr = $('#mvFrame');
    fr.srcdoc = html;
    $('#mvClose').onclick = () => ov.remove();
    $('#mvPrint').onclick = () => { try { fr.contentWindow.focus(); fr.contentWindow.print(); } catch (e) { U.toast('Не получилось открыть печать: ' + esc(e.message), 'err'); } };
    const onKey = e => { if (e.key === 'Escape' && document.body.contains(ov)) { ov.remove(); document.removeEventListener('keydown', onKey); } };
    document.addEventListener('keydown', onKey);
  }

  // ---------------------------------------------------------------- wiring
  $('#helpBtn').onclick = () => openHelp();
  $('#helpBtn').title = 'Справка, правила, лицензия';
  $('#userBtn').onclick = openProfile;
  licChip(); L.onChange(licChip);
  // a print button next to "Сдать работу" (labs are re-rendered often, so delegate)
  document.addEventListener('click', e => { const b = e.target.closest && e.target.closest('[data-manual]'); if (b) printManual(false); });
  const handled = fromHash();
  window.addEventListener('hashchange', fromHash);
  if (!handled && U.firstVisit) setTimeout(startScreen, 300);
  if ('serviceWorker' in navigator && location.protocol === 'https:') {          // offline mode on the published site
    window.addEventListener('load', () => navigator.serviceWorker.register('sw.js').catch(() => { }));
  }
  if (U.ui.tab === 'teacher') setTimeout(U.renderTeacher, 0);        // the cabinet was drawn before this module loaded
  window.SBXProduct = { openLicense, openBuy, submitWork, renderResults, printManual, openHelp, startScreen, openTeacherGuide, contactsHtml, importText, collectWork };
})();
