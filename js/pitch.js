/* SmartBox EDU web: the investor presentation. Slides on the left, the live 3D stand on the right moving
 * to whatever the slide talks about. Facts and figures come from docs/investors/SmartBox_для_инвесторов.html.
 * The last slide hands over to the 3-minute hands-on demo (hands.js). */
'use strict';
(function () {
  const V = window.SBX3D, U = window.SBXUI, H = window.SBXHands;
  const $ = s => document.querySelector(s);
  const box = document.createElement('div'); box.className = 'pitchDeck'; box.hidden = true; document.body.appendChild(box);

  const LABS = [
    ['📡', 'Перехват радиосигнала', 'Записать кадр пульта шлагбаума и открыть его без пульта. Исправление: плавающий код.', 'шлагбаумы, ворота, гаражи'],
    ['💳', 'Клонирование карты', 'Подделать пропуск директора по UID. Исправление: проверка секрета в секторе карты.', 'пропуска в офисах и общежитиях'],
    ['🔌', 'Обход контроллера', 'Управлять замками напрямую, мимо журнала и проверок. Исправление: права доступа в Linux.', 'IoT и промышленные контроллеры'],
    ['🌐', 'Слабые пароли и настройки', 'Войти в веб-панель паролем с наклейки, найти забытую отладку и открытую базу с ключами.', 'камеры, роутеры, «умные» устройства'],
  ];
  const SLIDES = [
    { cam: () => { V.view('iso'); V.setSpin(true); }, html: () => `
      <div class="pTag">${inv ? 'Для инвесторов · 2 минуты' : 'О продукте · 2 минуты'}</div>
      <h1>SmartBox EDU</h1>
      <p class="pBig">Настольный стенд и виртуальная лаборатория, на которых будущие специалисты по кибербезопасности учатся <b>взламывать и защищать «умные» системы доступа</b>: безопасно, легально и на настоящем железе.</p>
      <div class="pFacts"><div><b>35×17 см</b><span>макет охраняемого объекта</span></div><div><b>4 лабы</b><span>готовый курс</span></div>${inv ? '<div><b>55–75 тыс. ₽</b><span>цена для колледжа</span></div>' : '<div><b>Веб-версия</b><span>то же самое в браузере, без железа</span></div>'}</div>
      <p class="pNote">Справа живая 3D-модель стенда: левая кнопка мыши крутит, правая двигает, колесо приближает.</p>` },
    { cam: () => { V.setSpin(false); V.view('front'); }, html: () => `
      <div class="pTag">Проблема</div>
      <h2>Специалистов по кибербезопасности учат по слайдам</h2>
      <ul class="pList">
        <li><b>Нет практики на реальных устройствах.</b> Студент читает про уязвимости, но ни разу не видел, как открывается чужая дверь.</li>
        <li><b>Тренироваться на настоящих системах охраны нельзя:</b> это незаконно и опасно.</li>
        <li><b>Готовые учебные стенды стоят от 100 до 300+ тыс. ₽</b>, громоздкие и часто идут без готовых занятий.</li>
      </ul>` },
    { cam: () => V.view('iso'), html: () => `
      <div class="pTag">Решение</div>
      <h2>Охраняемый объект в миниатюре</h2>
      <p>Шлагбаум с парковкой, здание с двумя дверями на электрозамках, считыватели карт, радиобрелок, ИК-пульт и экран. Внутри Raspberry Pi и Arduino.</p>
      <p>Стенд раздаёт свою <b>закрытую Wi-Fi сеть</b> без выхода в интернет. Студенты подключаются ноутбуками и выполняют задания: всё легально и безопасно.</p>
      <div class="pFacts"><div><b>3D-печать</b><span>корпус на Bambu Lab A1</span></div><div><b>≈ 20 тыс. ₽</b><span>себестоимость</span></div><div><b>Из коробки</b><span>включил и работает</span></div></div>` },
    { cam: () => { V.view('top'); V.select('ghost_pi4'); }, html: () => `
      <div class="pTag">Как это работает</div>
      <h2>Настоящая система доступа с учебными уязвимостями</h2>
      <div class="pFlow">
        <div><b>💻 Ноутбук студента</b><span>браузер и SSH</span></div><i>→ Wi-Fi стенда →</i>
        <div><b>🧠 Raspberry Pi</b><span>решает, кого пустить, ведёт журнал, проверяет задания, выдаёт флаги</span></div><i>→ USB →</i>
        <div><b>⚙ Arduino</b><span>читает карты, ИК и радио, открывает двери и шлагбаум, пишет на экран</span></div>
      </div>
      <p>В систему намеренно встроены типичные ошибки реальных продуктов. Студент <b>находит дыру, атакует её, а затем закрывает</b>. Стенд сам проверяет и атаку, и исправление.</p>` },
    { cam: () => V.view('front'), html: () => `
      <div class="pTag">Курс внутри</div>
      <h2>4 готовые лабораторные</h2>
      <div class="pLabs">${LABS.map(l => '<div><b>' + l[0] + ' ' + l[1] + '</b><span>' + l[2] + '</span><em>в жизни: ' + l[3] + '</em></div>').join('')}</div>
      <p>Каждая в двух уровнях сложности, с методичками. За атаку и за исправление студент получает флаг: оценка ставится автоматически.</p>` },
    { cam: () => V.view('iso'), html: () => `
      <div class="pTag">Клиенты</div>
      <h2>Кому продаём и что они получают</h2>
      <div class="pTwo"><div><h3>Для кого</h3><ul class="pList">
        <li>Колледжи и вузы: информационная безопасность, IT, сети, электроника.</li>
        <li>Школы с IT-профилем, «Кванториумы», IT-кубы, кружки.</li>
        <li>Учебные центры и курсы по кибербезопасности.</li></ul></div>
      <div><h3>Преподаватель получает</h3><ul class="pList">
        <li>Решения и критерии оценки.</li>
        <li>Автоматическую проверку ответов и таблицу результатов группы.</li>
        <li>Сброс стенда одной кнопкой.</li></ul></div></div>` },
    { only: 'cust', cam: () => V.view('iso'), html: () => {
      const CFG = window.SBX_CONFIG || {}, pr = CFG.prices || {};
      return `
      <div class="pTag">Для колледжей</div>
      <h2>Что получает колледж</h2>
      <div class="pTwo"><div><h3>🌐 Веб-версия</h3><ul class="pList">
        <li>Вся лаборатория в браузере: компьютерный класс или дома, без установки.</li>
        <li>4 лабораторные и бонус, два уровня сложности, автопроверка и флаги.</li>
        <li>Кабинет преподавателя: сбор работ группы и таблица для Excel.</li>
        <li>Лицензия на колледж: число студентов не ограничено.</li></ul>
        <p class="pPrice">${esc(pr.web || 'Цена по запросу')}</p></div>
      <div><h3>🔧 Стенд + веб-версия</h3><ul class="pList">
        <li>Настоящее железо: Raspberry Pi, Arduino, считыватели, радио, ИК, серво.</li>
        <li>Те же лабы на стенде: сайт для подготовки и домашней практики.</li>
        <li>Методички, решения и критерии оценки.</li>
        <li>Сброс стенда одной кнопкой.</li></ul>
        <p class="pPrice">${esc(pr.stand || 'Цена по запросу')}</p></div></div>
      <p><b>Как купить:</b> оплата по счёту, после оплаты приходит ключ лицензии. Пробный ключ для преподавателя бесплатно. ${window.SBXProduct ? window.SBXProduct.contactsHtml() : ''}</p>`; } },
    { only: 'inv', cam: () => { V.view('iso'); V.setSpin(true); }, html: () => `
      <div class="pTag">Экономика и статус</div>
      <h2>Экономика одного стенда</h2>
      <table class="pTable"><tr><td>Себестоимость (детали, печать, сборка)</td><td>17–24 тыс. ₽</td></tr>
        <tr><td>Цена для колледжа</td><td>55–75 тыс. ₽</td></tr>
        <tr class="hl"><td>Прибыль с одного стенда</td><td>≈ 30–45 тыс. ₽</td></tr>
        <tr><td>Через госзакупки (с обучением и гарантией)</td><td>90–150 тыс. ₽</td></tr></table>
      <p>Плюс веб-версия по лицензии на колледж и подписка на новые лабораторные: повторный доход без новой сборки.</p>
      <p><b>Статус.</b> Прототип готов: 3D-модель и файлы для печати, ПО на Raspberry Pi, 4 лабораторные и документация. Идёт сборка и проверка на железе. Этот сайт: работающая копия стенда.</p>
      <p><b>Следующий шаг.</b> Первая партия 10 стендов (материалы ≈ 200 тыс. ₽) и пилот в 2–3 колледжах.</p>` },
    { cam: () => { V.setSpin(false); V.view('iso'); }, last: true, html: () => `
      <div class="pTag">Попробуйте сами</div>
      <h2>3 минуты в роли студента</h2>
      <p>Сначала стенд покажет, как он устроен внутри. Потом вы откроете дверь пропуском, найдёте кнопку на ИК-пульте, запишете и повторите сигнал пульта шлагбаума, взломаете веб-панель паролем с наклейки, посмотрите журнал в терминале, закроете дыру, и стенд сам проверит защиту. Всё мышкой, как руками.</p>
      <div class="pFacts"><div><b>🧭 → 💳 → 📺 → 📡</b><span>устройство, карты, ИК, радио</span></div><div><b>🖥 → 🛡</b><span>взлом сервера, защита и автопроверка</span></div><div><b>≈ 3 мин</b><span>11 коротких шагов</span></div></div>` },
  ];
  const esc = U.esc;
  let i = 0, inv = false, LIST = SLIDES;
  function show(n) {
    i = Math.max(0, Math.min(LIST.length - 1, n));
    const s = LIST[i];
    box.innerHTML = '<button class="pClose" id="pX" title="Закрыть презентацию">×</button><div class="pSlide">' + s.html() + '</div>' +
      '<div class="pNav"><button id="pPrev" ' + (i === 0 ? 'disabled' : '') + '>←</button><div class="pDots">' + LIST.map((x, k) => '<i class="' + (k === i ? 'c' : k < i ? 'd' : '') + '" data-k="' + k + '"></i>').join('') + '</div>' +
      (s.last ? '<button class="pGo" id="pDemo">▶ Начать демо</button><button id="pFree">Осмотреть стенд</button>' : '<button class="pGo" id="pNext">Далее →</button>') + '</div>';
    $('#pX').onclick = close;
    $('#pPrev').onclick = () => show(i - 1);
    if ($('#pNext')) $('#pNext').onclick = () => show(i + 1);
    if ($('#pDemo')) $('#pDemo').onclick = () => { close(); H.startCoach(); };
    if ($('#pFree')) $('#pFree').onclick = close;
    box.querySelectorAll('.pDots i').forEach(d => d.onclick = () => show(+d.dataset.k));
    if (V.ready) try { V.select(null); V.setSpin(false); s.cam(); } catch (e) { }
    box.dataset.mode = inv ? 'investors' : 'customers';
  }
  function open(n, opts) {
    inv = !!(opts && opts.investors);
    LIST = SLIDES.filter(s => !s.only || s.only === (inv ? 'inv' : 'cust'));
    U.closePop(); if (H.stopCoach) H.stopCoach();
    document.body.classList.add('presenting'); U.setDock(false);
    box.hidden = false; show(n || 0);
    setTimeout(() => { if (V.ready) { V.resize(); try { LIST[i].cam(); } catch (e) { } } }, 260);   // frame again for the narrower canvas
  }
  function close() {
    box.hidden = true; document.body.classList.remove('presenting');
    if (V.ready) { V.setSpin(false); V.resize(); V.view('iso'); }
  }
  document.addEventListener('keydown', e => {
    if (box.hidden || /INPUT|TEXTAREA/.test((document.activeElement || {}).tagName || '')) return;
    if (e.key === 'ArrowRight' || e.key === 'PageDown' || e.key === ' ') { e.preventDefault(); if (i < LIST.length - 1) show(i + 1); }
    if (e.key === 'ArrowLeft' || e.key === 'PageUp') { e.preventDefault(); show(i - 1); }
    if (e.key === 'Escape') close();
  });
  window.SBXPitch = { open, close };
  // header button and first visit
  const btn = document.createElement('button'); btn.className = 'chip pitchBtn'; btn.id = 'pitchBtn'; btn.innerHTML = '▶<span class="lbl2"> Презентация</span>';
  btn.title = 'Презентация продукта'; btn.onclick = () => open(0);
  $('.me').insertBefore(btn, $('.me').firstChild);
  // the first visit and the help button are handled by product.js; investors get the link with #investors
})();
