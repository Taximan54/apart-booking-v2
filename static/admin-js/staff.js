// admin-js/staff.js: Экран «Сотрудники» — управление сотрудниками и ролями (только владелец).
// Пункт меню и панель создаются динамически при загрузке, только если вошёл владелец.

let _staffCache = { users: [], roles: [], permissions: [], properties: [] };
let _staffInjected = false;

function _injectStaffUI() {
  if (_staffInjected || typeof isOwner !== 'function' || !isOwner()) return;
  _staffInjected = true;

  // 1) Пункт меню — в секцию «Система»
  const systemSection = Array.from(document.querySelectorAll('.sb-section')).find(s => {
    const lbl = s.querySelector('.sb-section-label');
    return lbl && lbl.textContent.trim() === 'Система';
  });
  if (systemSection && !document.getElementById('sbStaff')) {
    const staffLink = document.createElement('a');
    staffLink.className = 'sb-item';
    staffLink.id = 'sbStaff';
    staffLink.innerHTML = '<span class="sb-icon">👥</span>Сотрудники';
    staffLink.onclick = function() {
      document.querySelectorAll('.panel').forEach(p => p.classList.remove('active'));
      const panel = document.getElementById('panel-staff');
      if (panel) panel.classList.add('active');
      document.querySelectorAll('.sb-item').forEach(i => i.classList.remove('active'));
      this.classList.add('active');
      const t = document.getElementById('topbarTitle');
      if (t) t.textContent = 'Сотрудники';
      if (typeof closeAdminSidebar === 'function') closeAdminSidebar();
      loadStaff();
    };
    const sbObjects = document.getElementById('sbProperties');
    if (sbObjects && sbObjects.parentNode === systemSection) {
      systemSection.insertBefore(staffLink, sbObjects.nextSibling);
    } else {
      systemSection.appendChild(staffLink);
    }
  }

  // 2) Панель в .content
  const content = document.querySelector('.content');
  if (content && !document.getElementById('panel-staff')) {
    const panel = document.createElement('div');
    panel.className = 'panel';
    panel.id = 'panel-staff';
    panel.innerHTML = `
      <div class="card" style="max-width:1100px;margin-bottom:24px">
        <div class="card-header">
          <span class="card-title">Сотрудники</span>
          <button class="btn btn-ghost btn-sm" onclick="showStaffForm()">+ Добавить сотрудника</button>
        </div>
        <div class="card-body" style="padding:0">
          <table class="tbl">
            <thead><tr><th>Логин</th><th>Имя</th><th>Роль</th><th>Объекты</th><th>Активен</th><th></th></tr></thead>
            <tbody id="staffList"><tr><td colspan="6" style="text-align:center;padding:24px;color:var(--text-muted)">Загрузка...</td></tr></tbody>
          </table>
        </div>
      </div>

      <div id="staffFormWrap" style="display:none;max-width:700px;margin-bottom:24px">
        <div class="card">
          <div class="card-header"><span class="card-title" id="staffFormTitle">Новый сотрудник</span></div>
          <div class="card-body">
            <input type="hidden" id="staffEditLogin">
            <div class="info-field" style="margin-bottom:16px">
              <div class="info-label">Логин (латиница, без пробелов, 3–32 символа)</div>
              <input type="text" class="info-input" id="staffLogin" maxlength="32" autocomplete="off">
            </div>
            <div class="info-field" style="margin-bottom:16px">
              <div class="info-label">Имя (видно в админке)</div>
              <input type="text" class="info-input" id="staffName" maxlength="80">
            </div>
            <div class="info-field" style="margin-bottom:16px">
              <div class="info-label" id="staffPasswordLabel">Пароль (минимум 6 символов)</div>
              <input type="password" class="info-input" id="staffPassword" autocomplete="new-password">
              <div style="font-size:10px;color:var(--text-muted);margin-top:4px" id="staffPasswordHint"></div>
            </div>
            <div class="info-field" style="margin-bottom:16px">
              <div class="info-label">Роль</div>
              <select class="info-input" id="staffRole"></select>
            </div>
            <div class="info-field" style="margin-bottom:16px">
              <div class="info-label">Объекты (если ничего не выбрано — все)</div>
              <div id="staffProperties" style="display:flex;flex-direction:column;gap:6px;margin-top:8px"></div>
            </div>
            <div class="info-field" style="margin-bottom:20px">
              <label style="display:flex;align-items:center;gap:8px;cursor:pointer">
                <input type="checkbox" id="staffActive" checked>
                <span style="font-size:13px">Активен (может входить)</span>
              </label>
            </div>
            <div style="display:flex;gap:10px">
              <button class="btn btn-primary" onclick="saveStaff()">Сохранить</button>
              <button class="btn btn-ghost" onclick="cancelStaffForm()">Отмена</button>
            </div>
            <div id="staffFormStatus" style="font-size:11px;color:var(--text-muted);margin-top:10px"></div>
          </div>
        </div>
      </div>

      <div class="card" style="max-width:1100px">
        <div class="card-header">
          <span class="card-title">Роли и права</span>
          <button class="btn btn-ghost btn-sm" onclick="showRoleForm()">+ Добавить роль</button>
        </div>
        <div class="card-body">
          <div style="font-size:11px;color:var(--text-muted);margin-bottom:16px;line-height:1.6">
            «Менеджер» и «Горничная» — заготовки: их можно редактировать, но нельзя удалить.
            Права «Пользователи», «Роли», «Журнал», «Удаление», «Чек-лист» доступны только владельцу и в роли не выдаются.
          </div>
          <div id="rolesList"></div>
        </div>
      </div>

      <div id="roleFormWrap" style="display:none;max-width:900px;margin-top:24px">
        <div class="card">
          <div class="card-header"><span class="card-title" id="roleFormTitle">Новая роль</span></div>
          <div class="card-body">
            <input type="hidden" id="roleEditId">
            <div class="info-field" style="margin-bottom:16px">
              <div class="info-label">Код роли (латиница, без пробелов, 2–30 символов) — нельзя менять после создания</div>
              <input type="text" class="info-input" id="roleId" maxlength="30" autocomplete="off">
            </div>
            <div class="info-field" style="margin-bottom:16px">
              <div class="info-label">Название (видно в админке)</div>
              <input type="text" class="info-input" id="roleName" maxlength="60">
            </div>
            <div class="info-field" style="margin-bottom:16px">
              <div class="info-label">Права</div>
              <div id="rolePermissions" style="display:grid;grid-template-columns:repeat(auto-fill,minmax(280px,1fr));gap:8px;margin-top:8px"></div>
            </div>
            <div style="display:flex;gap:10px">
              <button class="btn btn-primary" onclick="saveRole()">Сохранить</button>
              <button class="btn btn-ghost" onclick="cancelRoleForm()">Отмена</button>
            </div>
            <div id="roleFormStatus" style="font-size:11px;color:var(--text-muted);margin-top:10px"></div>
          </div>
        </div>
      </div>
    `;
    content.appendChild(panel);
  }
}

// ============ СОТРУДНИКИ ============

async function loadStaff() {
  try {
    const data = await apiGet('/api/admin/users');
    _staffCache = data;
    renderStaffList();
    renderRolesList();
  } catch(e) {
    showToast('Ошибка загрузки сотрудников: ' + e.message, 'err');
  }
}

function renderStaffList() {
  const tbody = document.getElementById('staffList');
  if (!tbody) return;
  const users = _staffCache.users || [];
  if (!users.length) {
    tbody.innerHTML = '<tr><td colspan="6" style="text-align:center;padding:24px;color:var(--text-muted)">Сотрудников пока нет</td></tr>';
    return;
  }
  const rolesMap = {};
  (_staffCache.roles || []).forEach(r => rolesMap[r.id] = r.name);
  const propsMap = {};
  (_staffCache.properties || []).forEach(p => propsMap[p.id] = p.name);

  tbody.innerHTML = users.map(u => {
    const roleName = rolesMap[u.role] || u.role;
    const propsText = u.properties ? u.properties.map(id => propsMap[id] || id).join(', ') : 'все';
    const activeText = u.active === false ? '⛔' : '✅';
    return `
      <tr>
        <td data-label="Логин"><strong>${u.login}</strong></td>
        <td data-label="Имя">${u.name || '—'}</td>
        <td data-label="Роль">${roleName}</td>
        <td data-label="Объекты">${propsText}</td>
        <td data-label="Активен">${activeText}</td>
        <td data-label="" style="white-space:nowrap">
          <button class="btn btn-ghost btn-sm" onclick="editStaff('${u.login}')" title="Редактировать">✎</button>
          <button class="btn btn-danger btn-sm" onclick="deleteStaff('${u.login}')" title="Удалить">✕</button>
        </td>
      </tr>
    `;
  }).join('');
}

function showStaffForm(editLogin) {
  const wrap = document.getElementById('staffFormWrap');
  const title = document.getElementById('staffFormTitle');
  const loginEl = document.getElementById('staffLogin');
  const pwdEl = document.getElementById('staffPassword');
  const pwdLabel = document.getElementById('staffPasswordLabel');
  const pwdHint = document.getElementById('staffPasswordHint');
  const nameEl = document.getElementById('staffName');
  const roleEl = document.getElementById('staffRole');
  const activeEl = document.getElementById('staffActive');
  const editEl = document.getElementById('staffEditLogin');
  const propsEl = document.getElementById('staffProperties');
  const statusEl = document.getElementById('staffFormStatus');

  statusEl.textContent = '';
  editEl.value = editLogin || '';

  roleEl.innerHTML = (_staffCache.roles || []).map(r =>
    `<option value="${r.id}">${r.name}${(r.id === 'manager' || r.id === 'maid') ? ' (заготовка)' : ''}</option>`
  ).join('');

  propsEl.innerHTML = (_staffCache.properties || []).map(p =>
    `<label style="display:flex;align-items:center;gap:8px;cursor:pointer;font-size:12px">
      <input type="checkbox" class="staff-prop-checkbox" value="${p.id}">
      <span>${p.name}${p.id === 1 ? ' (основной)' : ''}</span>
    </label>`
  ).join('');

  if (editLogin) {
    const u = (_staffCache.users || []).find(x => x.login === editLogin);
    if (!u) return;
    title.textContent = 'Редактировать сотрудника';
    loginEl.value = u.login;
    loginEl.disabled = true;
    nameEl.value = u.name || '';
    roleEl.value = u.role;
    activeEl.checked = u.active !== false;
    pwdEl.value = '';
    pwdLabel.textContent = 'Новый пароль (пусто — не менять)';
    pwdHint.textContent = 'Если меняете пароль — старые сессии этого сотрудника оборвутся.';
    (u.properties || []).forEach(id => {
      const cb = propsEl.querySelector('input[value="' + id + '"]');
      if (cb) cb.checked = true;
    });
  } else {
    title.textContent = 'Новый сотрудник';
    loginEl.value = '';
    loginEl.disabled = false;
    nameEl.value = '';
    roleEl.value = (_staffCache.roles || [])[0] ? _staffCache.roles[0].id : 'manager';
    activeEl.checked = true;
    pwdEl.value = '';
    pwdLabel.textContent = 'Пароль (минимум 6 символов)';
    pwdHint.textContent = '';
  }

  wrap.style.display = 'block';
  wrap.scrollIntoView({behavior: 'smooth', block: 'start'});
}

function cancelStaffForm() {
  const w = document.getElementById('staffFormWrap');
  if (w) w.style.display = 'none';
}

async function saveStaff() {
  const editLogin = document.getElementById('staffEditLogin').value;
  const login = document.getElementById('staffLogin').value.trim().toLowerCase();
  const name = document.getElementById('staffName').value.trim();
  const password = document.getElementById('staffPassword').value;
  const role = document.getElementById('staffRole').value;
  const active = document.getElementById('staffActive').checked;
  const props = Array.from(document.querySelectorAll('.staff-prop-checkbox'))
    .filter(cb => cb.checked)
    .map(cb => parseInt(cb.value));

  const status = document.getElementById('staffFormStatus');
  status.textContent = '';
  status.style.color = 'var(--text-muted)';

  if (!editLogin && !login) { status.textContent = 'Укажите логин'; status.style.color = '#f87171'; return; }
  if (!editLogin && password.length < 6) { status.textContent = 'Пароль минимум 6 символов'; status.style.color = '#f87171'; return; }
  if (editLogin && password && password.length < 6) { status.textContent = 'Новый пароль минимум 6 символов'; status.style.color = '#f87171'; return; }

  try {
    if (editLogin) {
      const payload = { name, role, properties: props.length ? props : null, active };
      if (password) payload.password = password;
      await apiRequest('PUT', '/api/admin/users/' + editLogin, payload);
    } else {
      await apiPost('/api/admin/users', {
        login, password, name, role,
        properties: props.length ? props : null,
        active
      });
    }
    status.textContent = 'Сохранено';
    status.style.color = '#4ade80';
    await loadStaff();
    setTimeout(cancelStaffForm, 800);
  } catch(e) {
    status.textContent = 'Ошибка: ' + e.message;
    status.style.color = '#f87171';
  }
}

function editStaff(login) {
  showStaffForm(login);
}

async function deleteStaff(login) {
  if (!confirm('Удалить сотрудника ' + login + '?')) return;
  try {
    await apiDelete('/api/admin/users/' + login);
    showToast('Сотрудник удалён', 'gold');
    await loadStaff();
  } catch(e) {
    showToast('Ошибка: ' + e.message, 'err');
  }
}

// ============ РОЛИ ============

function renderRolesList() {
  const list = document.getElementById('rolesList');
  if (!list) return;
  const roles = _staffCache.roles || [];
  if (!roles.length) {
    list.innerHTML = '<div style="color:var(--text-muted);padding:16px 0">Ролей пока нет</div>';
    return;
  }
  const permsMap = {};
  (_staffCache.permissions || []).forEach(p => permsMap[p.key] = p.title);

  list.innerHTML = roles.map(r => {
    const permsCount = (r.permissions || []).length;
    const isDefault = r.id === 'manager' || r.id === 'maid';
    return `
      <div style="padding:14px 16px;border:1px solid var(--black-border);background:var(--black-card);margin-bottom:8px;display:flex;gap:16px;align-items:center">
        <div style="flex:1">
          <div style="font-size:14px;color:var(--text-primary);margin-bottom:4px">
            ${r.name} <span style="font-size:11px;color:var(--text-muted)">(${r.id})</span>
            ${isDefault ? '<span style="font-size:10px;color:var(--gold);background:rgba(201,168,76,.1);padding:2px 8px;margin-left:8px">заготовка</span>' : ''}
          </div>
          <div style="font-size:11px;color:var(--text-muted)">
            ${permsCount} ${permsCount === 1 ? 'право' : permsCount < 5 ? 'права' : 'прав'}:
            ${(r.permissions || []).map(p => permsMap[p] || p).join(', ') || '—'}
          </div>
        </div>
        <div style="display:flex;gap:6px">
          <button class="btn btn-ghost btn-sm" onclick="editRole('${r.id}')">✎</button>
          ${isDefault ? '' : `<button class="btn btn-danger btn-sm" onclick="deleteRole('${r.id}')">✕</button>`}
        </div>
      </div>
    `;
  }).join('');
}

function showRoleForm(roleId) {
  const wrap = document.getElementById('roleFormWrap');
  const title = document.getElementById('roleFormTitle');
  const idEl = document.getElementById('roleId');
  const nameEl = document.getElementById('roleName');
  const editEl = document.getElementById('roleEditId');
  const permsEl = document.getElementById('rolePermissions');
  const statusEl = document.getElementById('roleFormStatus');

  statusEl.textContent = '';
  editEl.value = roleId || '';

  permsEl.innerHTML = (_staffCache.permissions || []).map(p =>
    `<label style="display:flex;gap:8px;align-items:flex-start;cursor:pointer;padding:8px;border:1px solid var(--black-border);background:var(--black-card)">
      <input type="checkbox" class="role-perm-checkbox" value="${p.key}" style="margin-top:2px">
      <span style="font-size:12px">
        <div style="color:var(--text-primary)">${p.title}</div>
        <div style="font-size:10px;color:var(--text-muted)">${p.hint || ''}</div>
      </span>
    </label>`
  ).join('');

  if (roleId) {
    const r = (_staffCache.roles || []).find(x => x.id === roleId);
    if (!r) return;
    title.textContent = 'Редактировать роль';
    idEl.value = r.id;
    idEl.disabled = true;
    nameEl.value = r.name;
    (r.permissions || []).forEach(p => {
      const cb = permsEl.querySelector('input[value="' + p + '"]');
      if (cb) cb.checked = true;
    });
  } else {
    title.textContent = 'Новая роль';
    idEl.value = '';
    idEl.disabled = false;
    nameEl.value = '';
  }

  wrap.style.display = 'block';
  wrap.scrollIntoView({behavior: 'smooth', block: 'start'});
}

function cancelRoleForm() {
  const w = document.getElementById('roleFormWrap');
  if (w) w.style.display = 'none';
}

async function saveRole() {
  const editId = document.getElementById('roleEditId').value;
  const id = document.getElementById('roleId').value.trim().toLowerCase();
  const name = document.getElementById('roleName').value.trim();
  const perms = Array.from(document.querySelectorAll('.role-perm-checkbox'))
    .filter(cb => cb.checked)
    .map(cb => cb.value);

  const status = document.getElementById('roleFormStatus');
  status.textContent = '';
  status.style.color = 'var(--text-muted)';

  if (!editId && !id) { status.textContent = 'Укажите код роли'; status.style.color = '#f87171'; return; }
  if (!name) { status.textContent = 'Укажите название'; status.style.color = '#f87171'; return; }

  try {
    if (editId) {
      await apiRequest('PUT', '/api/admin/roles/' + editId, { name, permissions: perms });
    } else {
      await apiPost('/api/admin/roles', { id, name, permissions: perms });
    }
    status.textContent = 'Сохранено';
    status.style.color = '#4ade80';
    await loadStaff();
    setTimeout(cancelRoleForm, 800);
  } catch(e) {
    status.textContent = 'Ошибка: ' + e.message;
    status.style.color = '#f87171';
  }
}

function editRole(roleId) {
  showRoleForm(roleId);
}

async function deleteRole(roleId) {
  if (!confirm('Удалить роль ' + roleId + '?\n\nЕсли роль назначена сотрудникам, удаление не пройдёт — сначала смените им роль.')) return;
  try {
    await apiDelete('/api/admin/roles/' + roleId);
    showToast('Роль удалена', 'gold');
    await loadStaff();
  } catch(e) {
    showToast('Ошибка: ' + e.message, 'err');
  }
}

// ============ ХУК: вызываем _injectStaffUI после initAdmin ============

(function() {
  const _orig = window.initAdmin;
  if (typeof _orig === 'function') {
    window.initAdmin = async function() {
      await _orig.apply(this, arguments);
      _injectStaffUI();
    };
  }
})();