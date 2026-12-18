// admin-js/analytics.js: раздел «Аналитика» — сводка визитов, живых визитов и кликов.
// Загружается при клике на пункт меню «Аналитика» (как monitoring.js).

let analyticsDays = 7;
let analyticsState = null;

function anEsc(s) {
  return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
    return ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c];
  });
}

async function loadAnalytics() {
  try {
    analyticsState = await apiGet('/api/admin/analytics?days=' + analyticsDays);
    renderAnalytics();
  } catch (e) {
    if (String(e.message) !== '401') showToast('Не удалось загрузить аналитику: ' + e.message, 'err');
  }
}

function setAnalyticsDays(d) {
  analyticsDays = d;
  loadAnalytics();
}

function renderAnalytics() {
  if (!analyticsState) return;
  var st = analyticsState;

  // Три карточки
  var visits = st.visits || 0;
  var alive = st.alive_visits || 0;
  var pct = st.alive_percent || 0;
  var elV = document.getElementById('anVisits');
  if (elV) elV.textContent = visits.toLocaleString('ru');
  var elA = document.getElementById('anAlive');
  if (elA) elA.textContent = alive.toLocaleString('ru');
  var elP = document.getElementById('anPercent');
  if (elP) elP.textContent = pct + '%';

  // Периоды: подсветка активной кнопки
  document.querySelectorAll('.an-period').forEach(function (b) {
    var active = Number(b.dataset.days) === analyticsDays;
    b.classList.toggle('btn-primary', active);
    b.classList.toggle('btn-ghost', !active);
  });

  // Столбик по дням
  renderAnalyticsChart(st.by_day || []);

  // Таблицы
  renderAnalyticsByProp(st.by_property || []);
  renderAnalyticsByEvent(st.by_event_type || []);
}

function renderAnalyticsChart(byDay) {
  var el = document.getElementById('anChart');
  if (!el) return;
  if (!byDay.length) {
    el.innerHTML = '<div style="color:var(--text-muted);font-size:12px;padding:20px;text-align:center">Нет данных</div>';
    return;
  }
  var maxV = 1;
  byDay.forEach(function (d) {
    if (d.visits > maxV) maxV = d.visits;
    if (d.alive > maxV) maxV = d.alive;
  });

  var bars = byDay.map(function (d) {
    var vh = (d.visits / maxV) * 100;
    var ah = d.visits > 0 ? (d.alive / d.visits) * 100 : 0;
    return '<div style="flex:1;display:flex;flex-direction:column;align-items:center;justify-content:flex-end;height:100%;padding:0 2px" title="' + anEsc(d.date) + ': визитов ' + d.visits + ', живых ' + d.alive + '">' +
      '<div style="width:100%;height:100%;display:flex;flex-direction:column;justify-content:flex-end">' +
        '<div style="width:100%;background:var(--black-border);height:' + vh.toFixed(1) + '%;position:relative;min-height:2px">' +
          '<div style="position:absolute;bottom:0;left:0;right:0;background:var(--gold);height:' + ah.toFixed(1) + '%"></div>' +
        '</div>' +
      '</div>' +
    '</div>';
  }).join('');

  var step = Math.max(1, Math.ceil(byDay.length / 10));
  var labels = byDay.map(function (d, i) {
    if (i % step !== 0 && i !== byDay.length - 1) return '<div style="flex:1"></div>';
    var day = d.date.slice(8);
    return '<div style="flex:1;text-align:center;font-size:10px;color:var(--text-muted);padding-top:4px">' + day + '</div>';
  }).join('');

  el.innerHTML =
    '<div style="display:flex;align-items:stretch;height:160px;gap:2px">' + bars + '</div>' +
    '<div style="display:flex;gap:2px">' + labels + '</div>';
}

function renderAnalyticsByProp(rows) {
  var el = document.getElementById('anByProp');
  if (!el) return;
  if (!rows.length) {
    el.innerHTML = '<tr><td colspan="4" style="text-align:center;padding:20px;color:var(--text-muted)">Нет данных</td></tr>';
    return;
  }
  el.innerHTML = rows.map(function (r) {
    var visits = r.visits || 0;
    var alive = r.alive || 0;
    var pct = visits > 0 ? Math.round(alive * 100 / visits) : 0;
    var label = r.property_id === 0 ? 'Общее' : 'Объект №' + r.property_id;
    return '<tr>' +
      '<td>' + anEsc(label) + '</td>' +
      '<td>' + visits + '</td>' +
      '<td>' + alive + '</td>' +
      '<td>' + pct + '%</td>' +
    '</tr>';
  }).join('');
}

function renderAnalyticsByEvent(rows) {
  var el = document.getElementById('anByEvent');
  if (!el) return;
  if (!rows.length) {
    el.innerHTML = '<tr><td colspan="2" style="text-align:center;padding:20px;color:var(--text-muted)">Нет данных</td></tr>';
    return;
  }
  var labels = {
    'booking': 'Нажатие «Забронировать»',
    'gallery': 'Открытие галереи фото',
    'gallery_nav': 'Листание фото',
    'gallery_close': 'Закрытие окна фото',
    'calendar_day': 'Клик по дню календаря',
    'calendar_nav': 'Переключение месяца',
    'nav': 'Навигация по меню',
    'contacts': 'Контактные ссылки',
    'footer': 'Ссылки в подвале',
    'promo': 'Промокод',
    'extras': 'Доп. услуги',
    'search': 'Поиск по датам',
    'search_reset': 'Сброс поиска',
    'property_open': 'Переход к объекту',
    'booking_flow': 'Шаги бронирования',
    'payment': 'Оплата',
    'menu': 'Мобильное меню',
    'hero_nav': 'Стрелки на главной',
    'learn_more': 'Узнать больше',
    'catalog': 'Переход в каталог',
    'other': 'Прочее'
  };
  el.innerHTML = rows.map(function (r) {
    var label = labels[r.event_type] || r.event_type || 'Прочее';
    return '<tr>' +
      '<td>' + anEsc(label) + '</td>' +
      '<td>' + (r.count || 0) + '</td>' +
    '</tr>';
  }).join('');
}

// Регистрация обработчика на пункт меню «Аналитика»
(function () {
  var menuItem = document.getElementById('sbAnalytics');
  if (menuItem) menuItem.addEventListener('click', function () {
    var title = document.getElementById('topbarTitle');
    if (title) title.textContent = 'Аналитика';
    loadAnalytics();
  });
})();

function initAnalytics() {
  // Ничего делать не нужно: загрузка идёт по клику на пункт меню (см. выше).
  // Функция есть для совместимости с init.js (вызывается после initAdmin()).
}