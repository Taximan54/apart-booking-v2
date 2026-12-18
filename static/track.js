// static/track.js: лёгкая аналитика посещений (без персональных данных).
// Отправляет события на /api/track через sendBeacon. Только агрегированные
// счётчики — ни IP, ни cookie, ни имени. Для различения визитов используется
// случайный ID в sessionStorage (исчезает при закрытии вкладки).
//
// Понятия:
//   visit     — один заход на сайт (создаётся при первом открытии страницы в сессии)
//   alive     — «живой визит»: в сессии было хотя бы одно нажатие (первый клик)
//   page_view — просмотр страницы (на каждую загрузку)
//   click     — клик по элементу с атрибутом data-track; одна категория — один раз в сессии

(function () {
  'use strict';

  var KEY_SID         = 'cp_an_sid';        // ID сессии
  var KEY_SEEN        = 'cp_an_seen';       // уже отправленные категории (дедупликация)
  var KEY_VISIT_PAGE  = 'cp_an_vp';         // страница старта сессии (для атрибуции alive)
  var KEY_ALIVE       = 'cp_an_alive';      // отправлен ли уже alive в этой сессии

  // ID сессии
  var sid = null;
  try { sid = sessionStorage.getItem(KEY_SID); } catch (e) {}
  if (!sid) {
    sid = Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 10);
    try { sessionStorage.setItem(KEY_SID, sid); } catch (e) {}
  }

  // Уже отправленные категории
  var seen = {};
  try {
    var raw = sessionStorage.getItem(KEY_SEEN);
    if (raw) {
      var arr = JSON.parse(raw);
      if (Array.isArray(arr)) arr.forEach(function (c) { seen[c] = true; });
    }
  } catch (e) {}

  function saveSeen() {
    try { sessionStorage.setItem(KEY_SEEN, JSON.stringify(Object.keys(seen))); } catch (e) {}
  }

  function send(metric, page, eventType, propertyId) {
    var payload = {
      metric: metric || '',
      page: page || '/',
      event_type: eventType || '',
      property_id: propertyId || 0
    };
    try {
      var blob = new Blob([JSON.stringify(payload)], { type: 'application/json' });
      if (navigator.sendBeacon) {
        navigator.sendBeacon('/api/track', blob);
      } else {
        fetch('/api/track', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload),
          keepalive: true
        }).catch(function () {});
      }
    } catch (e) {
      // молча: аналитика не должна ломать страницу
    }
  }

  // ==== При загрузке страницы ====
  var initialPage = location.pathname || '/';
  var hasVisited = false;
  try { hasVisited = !!sessionStorage.getItem(KEY_VISIT_PAGE); } catch (e) {}
  if (!hasVisited) {
    try { sessionStorage.setItem(KEY_VISIT_PAGE, initialPage); } catch (e) {}
    send('visit', initialPage, '', 0);
  }
  send('page_view', initialPage, '', 0);

  // ==== Клик: любой клик делает визит живым, клик по [data-track] — категория ====
  document.addEventListener('click', function (e) {
    // alive — один раз за сессию, при первом клике
    var aliveSent = false;
    try { aliveSent = sessionStorage.getItem(KEY_ALIVE) === '1'; } catch (err) {}
    if (!aliveSent) {
      var vp = initialPage;
      try { vp = sessionStorage.getItem(KEY_VISIT_PAGE) || initialPage; } catch (err) {}
      send('alive', vp, '', 0);
      try { sessionStorage.setItem(KEY_ALIVE, '1'); } catch (err) {}
    }

    // клик по элементу с data-track
    var el = (e.target && e.target.closest) ? e.target.closest('[data-track]') : null;
    if (!el) return;

    var cat = el.getAttribute('data-track') || 'other';
    if (seen[cat]) return;
    seen[cat] = true;
    saveSeen();

    // property_id — из ближайшей карточки с data-id (каталог)
    var pid = 0;
    var card = (el.closest) ? el.closest('.card[data-id]') : null;
    if (card) pid = Number(card.getAttribute('data-id')) || 0;

    send('click', location.pathname, cat, pid);
  }, true);  // capture: срабатывает даже если обработчик элемента делает stopPropagation
})();