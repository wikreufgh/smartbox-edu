/* SmartBox EDU web: product settings. Fill in your own contacts and prices here: they appear on the
 * "Для колледжей" slide, in "Как купить" and in the help. An empty field is simply not shown. */
window.SBX_CONFIG = {
  product: 'SmartBox EDU',
  version: '1.0.0',
  // who sells: shown in the terms of use, e.g. 'ИП Иванов И. И., ИНН 000000000000'
  seller: '',
  // how to order and ask questions (any of them; empty ones are hidden)
  contacts: {
    email: '',          // 'sales@example.ru'
    telegram: '',       // 'smartbox_edu' (without @)
    phone: '',          // '+7 900 000-00-00'
    site: '',           // 'https://smartbox-edu.ru'
  },
  // prices as text, e.g. '30 000 ₽ в год за колледж'; empty: "по запросу"
  prices: {
    web: '',            // web version licence
    stand: '',          // hardware stand (the web version is included)
  },
};
