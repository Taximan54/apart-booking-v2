// admin-js/core.js: Основа: настройки, вход, состояние, запуск админки и запросы к серверу.
// Часть админки (ранее единого admin.js). Файлы подключаются подряд, в порядке из admin.html.
// ============================================================
// CONFIG — same API base as index.html
// ============================================================
// адрес сайта берётся из адреса открытой админки (можно переопределить в настройках админки)
let API_BASE = localStorage.getItem('gorodskaya-pauza_api_base') || (location.protocol.indexOf('http') === 0 ? location.origin : 'https://citypause.ru');

// Объект (квартира), с которым работает админка. Номер 1 — основной объект.
let ADMIN_PROPERTY_ID = (function() {
  try { return localStorage.getItem('adminPropertyId') || '1'; } catch(e) { return '1'; }
})();

// Ко всем запросам админки к серверу добавляется номер выбранного объекта (заголовок X-Property-Id).
// Для основного объекта заголовок не нужен; запросу можно задать свой X-Property-Id (общие настройки).
(function() {
  const originalFetch = window.fetch.bind(window);
  window.fetch = function(input, init) {
    try {
      const url = typeof input === 'string' ? input : ((input && input.url) || '');
      if (ADMIN_PROPERTY_ID !== '1' && url.startsWith(API_BASE + '/api/')) {
        const headers = new Headers((init && init.headers) || {});
        if (!headers.has('X-Property-Id')) headers.set('X-Property-Id', ADMIN_PROPERTY_ID);
        init = Object.assign({}, init || {}, { headers });
      }
    } catch(e) {}
    return originalFetch(input, init);
  };
})();
let ADMIN_TOKEN = localStorage.getItem('gorodskaya-pauza_token') || null;

// ============================================================
// AUTH
// ============================================================
function togglePasswordVisibility(inputId, btn) {
  const input = document.getElementById(inputId);
  if (input.type === 'password') {
    input.type = 'text';
    btn.textContent = '🙈';
    btn.title = 'Скрыть пароль';
  } else {
    input.type = 'password';
    btn.textContent = '👁';
    btn.title = 'Показать пароль';
  }
}

async function doLogin() {
  const pwdEl = document.getElementById('loginPwd');
  const userEl = document.getElementById('loginUser');   // поле «Логин» (только для сотрудников)
  const pwd = pwdEl.value;
  const login = userEl ? userEl.value.trim() : '';
  const btn = document.querySelector('#loginScreen button');
  if (btn) { btn.disabled = true; btn.textContent = '...'; }
  try {
    // Если логин заполнен — входим как сотрудник. Если пусто — как владелец.
    // Обратная совместимость: если поля loginUser нет (старая форма) — всегда владелец.
    const isStaff = !!login;
    const url = `${API_BASE}${isStaff ? '/api/admin/staff-login' : '/api/admin/login'}`;
    const body = isStaff ? { login, password: pwd } : { password: pwd };
    const r = await fetch(url, {
      method: 'POST', headers: {'Content-Type':'application/json'},
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(6000)
    });
    if (!r.ok) throw new Error('bad credentials');
    const data = await r.json();
    ADMIN_TOKEN = data.token;
    localStorage.setItem('gorodskaya-pauza_token', ADMIN_TOKEN);
    document.getElementById('loginScreen').style.display = 'none';
    initAdmin();
  } catch(e) {
    document.getElementById('loginErr').style.display = 'block';
    setTimeout(() => document.getElementById('loginErr').style.display = 'none', 2500);
  } finally {
    if (btn) { btn.disabled = false; btn.textContent = 'Войти'; }
  }
}

function logout() {
  ADMIN_TOKEN = null;
  localStorage.removeItem('gorodskaya-pauza_token');
  location.reload();
}

// Если уже есть сохранённый токен — пробуем зайти сразу.
// Если он окажется просрочен/невалиден, первый же запрос к API вернёт 401
// и forceRelogin() сам вернёт на экран входа.
if (ADMIN_TOKEN) {
  document.getElementById('loginScreen').style.display = 'none';
  // init after DOM ready
  document.addEventListener('DOMContentLoaded', initAdmin);
}

// ============================================================
// DATA STATE
// ============================================================
let allBookings = [];
let config = { weekday: 3500, weekend: 4500, cleaning: 1500, included_guests: 1, extra_guest_price: 100, deposit: 6000, stay_discounts: [{min_nights:5,percent:5},{min_nights:10,percent:10},{min_nights:14,percent:20},{min_nights:0,percent:0}], holiday_periods: [{start:'',end:'',price:'',label:''},{start:'',end:'',price:'',label:''}], door_code: '0000' };
let adminCalYear, adminCalMonth;
let adminSelStart = null, adminSelEnd = null;
let selectedBookingId = null;

// Demo bookings (used when API unavailable)
const DEMO_BOOKINGS = [
  { id:'AUR-A1B2C3', guest_name:'Анна Петрова', guest_phone:'+7 901 234-56-78', guest_email:'anna@mail.ru', check_in:'2026-06-10', check_out:'2026-06-13', nights:3, total_price:12000, payment_method:'card', status:'confirmed', guests_count:2, notes:'' },
  { id:'AUR-D4E5F6', guest_name:'Михаил Иванов', guest_phone:'+7 902 345-67-89', guest_email:'misha@gmail.com', check_in:'2026-06-18', check_out:'2026-06-20', nights:2, total_price:9000, payment_method:'sbp', status:'confirmed', guests_count:2, notes:'Поздний заезд' },
  { id:'AUR-G7H8I9', guest_name:'Елена Смирнова', guest_phone:'+7 903 456-78-90', guest_email:'elena@yandex.ru', check_in:'2026-06-25', check_out:'2026-06-28', nights:3, total_price:15000, payment_method:'card', status:'pending', guests_count:3, notes:'Есть кошка' },
  { id:'AUR-J0K1L2', guest_name:'Дмитрий Козлов', guest_phone:'+7 904 567-89-01', guest_email:'dmitry@mail.ru', check_in:'2026-07-04', check_out:'2026-07-07', nights:3, total_price:13500, payment_method:'cash', status:'confirmed', guests_count:1, notes:'' },
  { id:'AUR-M3N4O5', guest_name:'Ольга Новикова', guest_phone:'+7 905 678-90-12', guest_email:'olga@gmail.com', check_in:'2026-05-20', check_out:'2026-05-23', nights:3, total_price:10500, payment_method:'card', status:'confirmed', guests_count:2, notes:'' },
];

// Заблокированные администратором даты — считаются из реального
// списка броней (allBookings, status === 'blocked'), а не из localStorage.
function blockedRealSet() {
  const s = new Set();
  (allBookings || []).filter(b => b.status === 'blocked').forEach(b => {
    const start = new Date(b.check_in), end = new Date(b.check_out);
    for (let d = new Date(start); d < end; d.setDate(d.getDate() + 1)) s.add(fmtDate(d));
  });
  return s;
}

// ============================================================
// ME / PERMISSIONS (роли сотрудников)
// ============================================================
// Загружает права текущего пользователя (владелец или сотрудник).
// Вызывается из initAdmin() до остальных данных.
async function loadMe() {
  const r = await fetch(`${API_BASE}/api/admin/me`, {
    headers: ADMIN_TOKEN ? {'Authorization': 'Bearer ' + ADMIN_TOKEN} : {},
    signal: AbortSignal.timeout(4000)
  });
  if (r.status === 401) { forceRelogin(); throw new Error('401'); }
  if (!r.ok) throw new Error(r.status);
  window.CP_ME = await r.json();
  return window.CP_ME;
}

function isOwner() {
  return !!(window.CP_ME && window.CP_ME.owner);
}

function hasPermission(perm) {
  if (isOwner()) return true;
  return !!(window.CP_ME && Array.isArray(window.CP_ME.permissions) && window.CP_ME.permissions.includes(perm));
}

// Скрывает пункты меню, к которым у сотрудника нет доступа.
// Для владельца показывает всё (owner === true).
function applyPermissions() {
  if (!window.CP_ME) return;
  const menuMap = {
    'dashboard': 'bookings.view',
    'bookings': 'bookings.view',
    'manualbooking': 'bookings.edit',
    'calendar': 'bookings.view',
    'prices': 'prices.edit',
    'promo': 'prices.edit',
    'contract': 'contract.templates',
    'contracts': 'contracts.pdf',
    'checkin': 'site.content',
    'checkout': 'site.content',
    'houserules': 'site.content',
    'sitesettings': 'site.settings',
    'photos': 'site.content',
    'discounts': 'site.content',
    'places': 'site.content',
    'reviews': 'site.content',
    'contacts': 'brand.edit',
    'settings': 'OWNER',
    'properties': 'OWNER',
    'catalog': 'OWNER',
    'integrations': 'OWNER',
    'chatfaq': 'site.content',
    'monitoring': 'monitoring.view'
  };
  document.querySelectorAll('.sb-nav a.sb-item').forEach(item => {
    const onclick = item.getAttribute('onclick') || '';
    const m = onclick.match(/showPanel\('([^']+)'/);
    if (!m) return;
    const panel = m[1];
    if (!(panel in menuMap)) return;
    const need = menuMap[panel];
    const allowed = (need === 'OWNER') ? isOwner() : hasPermission(need);
    if (!allowed) item.style.display = 'none';
  });
  document.querySelectorAll('.sb-nav .sb-section').forEach(sec => {
    const anyVisible = Array.from(sec.querySelectorAll('a.sb-item')).some(i => i.style.display !== 'none');
    if (!anyVisible) sec.style.display = 'none';
  });
}

// Проверяет: это «только горничная» (все права ⊆ today / today.guest_name)?
// Таких сотрудников после входа перенаправляем на отдельную страницу /staff/today.
function isMaidOnly() {
  if (isOwner()) return false;
  if (!window.CP_ME) return false;
  const perms = window.CP_ME.permissions || [];
  if (perms.length === 0) return false;
  return perms.every(p => p === 'today' || p === 'today.guest_name');
}

// ============================================================
// INIT
// ============================================================
async function initAdmin() {
  // Update topbar date
  document.getElementById('topbarDate').textContent = new Date().toLocaleDateString('ru-RU', {weekday:'long', day:'numeric', month:'long', year:'numeric'});

  // Загружаем права пользователя ДО всех данных. Если 401 — forceRelogin, выходим.
  try {
    await loadMe();
  } catch(e) {
    return;
  }

  // Если это горничная (только today) — редирект на отдельную страницу /staff/today.
  // Иначе показываем обычную админку (владелец, менеджер, гибридные роли).
  if (isMaidOnly()) {
    location.href = '/staff/today';
    return;
  }

  // Load api base setting
  const saved = localStorage.getItem('gorodskaya-pauza_api_base');
  if (saved) {
    document.getElementById('apiBaseInput').value = saved;
    document.getElementById('apiBaseDisplay').textContent = saved;
  }

  // Check API
  checkApi();

  // Список объектов (переключатель в меню) грузим первым и отдельно от остальных данных:
  // если что-то из данных не загрузится, переключатель всё равно появится
  if (typeof loadPropertySwitch === 'function') loadPropertySwitch();

  // Load data
  try {
    await loadAll();
  } catch(e) {
    showToast('Не удалось загрузить данные объекта: ' + ((e && e.message) || e), 'err');
  }

  // Init admin calendar
  const now = new Date();
  adminCalYear = now.getFullYear();
  adminCalMonth = now.getMonth();
  renderAdminCal();

  // Calendar nav
  document.getElementById('adminPrevM').onclick = () => { adminCalMonth--; if(adminCalMonth<0){adminCalMonth=11;adminCalYear--;} renderAdminCal(); };
  document.getElementById('adminNextM').onclick = () => { adminCalMonth++; if(adminCalMonth>11){adminCalMonth=0;adminCalYear++;} renderAdminCal(); };

  startAutoRefresh();

  // Скрываем пункты сайдбара, к которым нет прав (для сотрудника)
  applyPermissions();
}

// Автообновление броней/дашборда в фоне — чтобы новые брони с сайта появлялись
// без ручного обновления страницы. Не трогает открытые модалки/формы.
let _autoRefreshTimer = null;
function startAutoRefresh() {
  if (_autoRefreshTimer) return;
  _autoRefreshTimer = setInterval(async () => {
    if (document.hidden) return;
    try {
      await loadBookings();
      updateDashboard();
      if (typeof renderAdminCal === 'function') renderAdminCal();
    } catch(e) { /* тихо игнорируем, не мешаем работе админа */ }
  }, 25000);
}

async function checkApi() {
  try {
    const r = await fetch(`${API_BASE}/api/prices`, {signal: AbortSignal.timeout(3000)});
    if (r.ok) {
      setApiStatus(true);
      return true;
    }
  } catch(e) {}
  setApiStatus(false);
  return false;
}

function setApiStatus(online) {
  const dot = document.getElementById('apiDot');
  const txt = document.getElementById('apiStatus');
  const txtS = document.getElementById('apiStatusText');
  if (online) {
    dot.className = 'status-dot';
    txt.textContent = 'API онлайн';
    if(txtS) txtS.textContent = 'Активен';
    if(txtS) txtS.style.color = '#4ade80';
  } else {
    dot.className = 'status-dot offline';
    txt.textContent = 'Демо-режим';
    if(txtS) txtS.textContent = 'Демо-режим';
    if(txtS) txtS.style.color = 'var(--gold)';
  }
}

async function loadAll() {
  await Promise.all([loadBookings(), loadPrices(), loadDoorCode(), loadPromoCodes()]);
  updateDashboard();
}

// ============================================================
// API CALLS with demo fallback
// ============================================================
function forceRelogin() {
  ADMIN_TOKEN = null;
  localStorage.removeItem('gorodskaya-pauza_token');
  showToast('Сессия истекла — войдите снова', 'err');
  document.getElementById('loginScreen').style.display = 'flex';
}

async function apiGet(path, extraHeaders) {
  const r = await fetch(`${API_BASE}${path}`, {
    headers: {...(ADMIN_TOKEN ? {'Authorization': 'Bearer ' + ADMIN_TOKEN} : {}), ...(extraHeaders || {})},
    signal: AbortSignal.timeout(4000)
  });
  if (r.status === 401) { forceRelogin(); throw new Error('401'); }
  if (!r.ok) throw new Error(r.status);
  return r.json();
}

async function apiPost(path, data, extraHeaders) {
  const r = await fetch(`${API_BASE}${path}`, {
    method:'POST',
    headers:{
      'Content-Type':'application/json',
      ...(ADMIN_TOKEN ? {'Authorization': 'Bearer ' + ADMIN_TOKEN} : {}),
      ...(extraHeaders || {})
    },
    body:JSON.stringify(data),
    signal: AbortSignal.timeout(4000)
  });
  if (r.status === 401) { forceRelogin(); throw new Error('401'); }
  if (!r.ok) {
    let message = String(r.status);
    try {
      const errBody = await r.json();
      if (errBody && errBody.detail) message = errBody.detail;
    } catch(e) {}
    throw new Error(message);
  }
  return r.json();
}

// Запросы PUT и DELETE с понятным текстом ошибки от сервера
async function apiRequest(method, path, data) {
  const r = await fetch(`${API_BASE}${path}`, {
    method,
    headers: {
      'Content-Type': 'application/json',
      ...(ADMIN_TOKEN ? {'Authorization': 'Bearer ' + ADMIN_TOKEN} : {})
    },
    body: data === undefined ? undefined : JSON.stringify(data),
    signal: AbortSignal.timeout(15000)
  });
  if (r.status === 401) { forceRelogin(); throw new Error('401'); }
  if (!r.ok) {
    let detail = '';
    try { detail = (await r.json()).detail; } catch(e) {}
    throw new Error(detail || r.status);
  }
  return r.json();
}

async function apiDelete(path) {
  const r = await fetch(`${API_BASE}${path}`, {
    method:'DELETE',
    headers: ADMIN_TOKEN ? {'Authorization': 'Bearer ' + ADMIN_TOKEN} : {},
    signal: AbortSignal.timeout(4000)
  });
  if (r.status === 401) { forceRelogin(); throw new Error('401'); }
  if (!r.ok) {
    let message = String(r.status);
    try {
      const errBody = await r.json();
      if (errBody && errBody.detail) message = errBody.detail;
    } catch(e) {}
    throw new Error(message);
  }
  return r.json();
}

async function apiPut(path, data) {
  const r = await fetch(`${API_BASE}${path}`, {
    method:'PUT',
    headers:{
      'Content-Type':'application/json',
      ...(ADMIN_TOKEN ? {'Authorization': 'Bearer ' + ADMIN_TOKEN} : {})
    },
    body:JSON.stringify(data),
    signal: AbortSignal.timeout(4000)
  });
  if (r.status === 401) { forceRelogin(); throw new Error('401'); }
  if (!r.ok) throw new Error(r.status);
  return r.json();
}