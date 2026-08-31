// 通用界面组件：提示、对话框、菜单、头部设置
export function esc(s) {
  return String(s ?? '').replace(/[&<>"']/g, (c) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
  }[c]));
}

export function toast(msg, ms = 2200) {
  document.querySelectorAll('#toast').forEach((t) => t.remove());
  const t = document.createElement('div');
  t.id = 'toast';
  t.textContent = msg;
  document.body.appendChild(t);
  setTimeout(() => t.remove(), ms);
}

const overlay = () => document.getElementById('overlay');

function openOverlay(html, center = false) {
  const ov = overlay();
  ov.className = center ? 'center' : '';
  ov.innerHTML = html;
  ov.hidden = false;
  return ov;
}

function closeOverlay() {
  const ov = overlay();
  ov.hidden = true;
  ov.innerHTML = '';
}

export function confirmDialog({ title, message, confirmText = '确定', danger = false }) {
  return new Promise((resolve) => {
    const ov = openOverlay(`
      <div class="dialog">
        <h2>${esc(title)}</h2>
        <div class="body">${esc(message)}</div>
        <div class="dialog-actions">
          <button class="btn ghost" data-act="no">取消</button>
          <button class="btn ${danger ? 'danger' : 'primary'}" data-act="yes">${esc(confirmText)}</button>
        </div>
      </div>`, true);
    const close = (v) => { closeOverlay(); resolve(v); };
    ov.querySelector('[data-act="no"]').onclick = () => close(false);
    ov.querySelector('[data-act="yes"]').onclick = () => close(true);
    ov.onclick = (e) => { if (e.target === ov) close(false); };
  });
}

export function promptDialog({ title, label = '名称', value = '', placeholder = '' }) {
  return new Promise((resolve) => {
    const ov = openOverlay(`
      <div class="dialog">
        <h2>${esc(title)}</h2>
        <input type="text" id="dlg-input" value="${esc(value)}" placeholder="${esc(placeholder)}">
        <div class="dialog-actions">
          <button class="btn ghost" data-act="no">取消</button>
          <button class="btn primary" data-act="yes">确定</button>
        </div>
      </div>`, true);
    const input = ov.querySelector('#dlg-input');
    const close = (v) => { closeOverlay(); resolve(v); };
    ov.querySelector('[data-act="no"]').onclick = () => close(null);
    ov.querySelector('[data-act="yes"]').onclick = () => close(input.value.trim() || null);
    input.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') close(input.value.trim() || null);
    });
    ov.onclick = (e) => { if (e.target === ov) close(null); };
    setTimeout(() => { input.focus(); input.select(); }, 50);
  });
}

// 选项列表对话框（分类树选择器 / 移动到）
export function pickDialog({ title, options, selected = null }) {
  return new Promise((resolve) => {
    const ov = openOverlay(`
      <div class="dialog">
        <h2>${esc(title)}</h2>
        <div class="pick-list">
          ${options.map((o) => `
            <button class="pick-item" data-v="${esc(o.value)}" style="padding-left:${12 + o.depth * 20}px">
              ${o.depth ? '└ ' : ''}${esc(o.label)}
            </button>`).join('')}
          ${options.length ? '' : '<div class="search-hint">没有可选项</div>'}
        </div>
        <div class="dialog-actions"><button class="btn ghost" data-act="no">取消</button></div>
      </div>`);
    const close = (v) => { closeOverlay(); resolve(v); };
    ov.querySelectorAll('.pick-item').forEach((b) => {
      b.onclick = () => close(b.dataset.v);
    });
    ov.querySelector('[data-act="no"]').onclick = () => close(null);
    ov.onclick = (e) => { if (e.target === ov) close(null); };
  });
}

// 多选选项对话框（笔记选多个分类）：点选项切换 ✓，点「确定」返回数组，取消返回 null。
// 返回顺序 = 点击顺序（第一个 = 主分类）
export function pickMultiDialog({ title, options, selected = [], hint = '' }) {
  return new Promise((resolve) => {
    const sel = [...selected];
    const isSel = (v) => sel.includes(v);
    const renderList = (list) => {
      list.innerHTML = options.map((o) => `
        <button class="pick-item ${isSel(o.value) ? 'sel' : ''}" data-v="${esc(o.value)}" style="padding-left:${12 + o.depth * 20}px">
          <span class="check">${isSel(o.value) ? '✓' : '○'}</span>${o.depth ? '└ ' : ''}${esc(o.label)}
        </button>`).join('') || '<div class="search-hint">没有可选项</div>';
      list.querySelectorAll('.pick-item').forEach((b) => {
        b.onclick = () => {
          const v = b.dataset.v;
          const i = sel.indexOf(v);
          if (i >= 0) sel.splice(i, 1);
          else sel.push(v); // 点击顺序即分类顺序（先点的为主分类）
          renderList(list);
          confirm.textContent = sel.length ? `确定（已选 ${sel.length} 个）` : '确定';
        };
      });
    };
    const ov = openOverlay(`
      <div class="dialog">
        <h2>${esc(title)}</h2>
        ${hint ? `<div class="dialog-hint">${esc(hint)}</div>` : ''}
        <div class="pick-list"></div>
        <div class="dialog-actions">
          <button class="btn ghost" data-act="no">取消</button>
          <button class="btn primary" data-act="yes">确定${sel.length ? `（已选 ${sel.length} 个）` : ''}</button>
        </div>
      </div>`);
    const confirm = ov.querySelector('[data-act="yes"]');
    renderList(ov.querySelector('.pick-list'));
    const close = (v) => { closeOverlay(); resolve(v); };
    ov.querySelector('[data-act="no"]').onclick = () => close(null);
    confirm.onclick = () => close(sel.length ? [...sel] : null);
    ov.onclick = (e) => { if (e.target === ov) close(null); };
  });
}

// 颜色选择对话框（返回色值；null=取消，''=恢复默认）
export function colorDialog({ title = '更改颜色', selected = '' }) {
  const palette = [
    '#1B5E3C', '#12402A', '#2D6A4F', '#8B5E3C', '#6F4E37',
    '#C9A227', '#B0453A', '#4A6FA5', '#7D5BA6', '#5F6F66',
  ];
  return new Promise((resolve) => {
    const ov = openOverlay(`
      <div class="dialog">
        <h2>${esc(title)}</h2>
        <div class="color-grid">
          ${palette.map((c) => `
            <button class="swatch ${c === selected ? 'sel' : ''}" data-c="${c}" style="background:${c}" aria-label="颜色"></button>`).join('')}
        </div>
        <div class="dialog-actions">
          <button class="btn ghost" data-act="no">取消</button>
          <button class="btn ghost" data-act="reset">恢复默认绿</button>
        </div>
      </div>`);
    const close = (v) => { closeOverlay(); resolve(v); };
    ov.querySelectorAll('.swatch').forEach((b) => { b.onclick = () => close(b.dataset.c); });
    ov.querySelector('[data-act="no"]').onclick = () => close(null);
    ov.querySelector('[data-act="reset"]').onclick = () => close('');
    ov.onclick = (e) => { if (e.target === ov) close(null); };
  });
}

// 底部动作菜单
export function sheet(items) {
  return new Promise((resolve) => {
    const ov = openOverlay(`
      <div class="dialog">
        ${items.map((it, i) => `
          <button class="menu-item ${it.danger ? 'danger' : ''}" data-i="${i}">${esc(it.label)}</button>`).join('')}
        <div class="dialog-actions" style="margin-top:10px">
          <button class="btn ghost" data-act="no">取消</button>
        </div>
      </div>`);
    const done = () => { closeOverlay(); resolve(); };
    ov.querySelectorAll('.menu-item').forEach((b) => {
      b.onclick = async () => {
        const it = items[Number(b.dataset.i)];
        done();
        await it.onClick();
      };
    });
    ov.querySelector('[data-act="no"]').onclick = done;
    ov.onclick = (e) => { if (e.target === ov) done(); };
  });
}

// ---------- 头部 ----------
export function setHeader(title, actions = []) {
  document.getElementById('header-title').textContent = title;
  const box = document.getElementById('header-actions');
  box.innerHTML = actions.map((a) => `
    <button class="icon-btn" data-act="${esc(a.id)}" aria-label="${esc(a.label)}">${a.icon}</button>`).join('');
  actions.forEach((a) => {
    const b = box.querySelector(`[data-act="${esc(a.id)}"]`);
    if (b) b.onclick = a.onClick;
  });
}

// 返回按钮：默认跳「上一级」页面（href 由各页面传入）；没传时退回历史
export function setBack(show, href = null) {
  const b = document.getElementById('btn-back');
  b.hidden = !show;
  b.onclick = () => { if (href) location.hash = href; else history.back(); };
  // 返回按钮旁边：返回首页按钮（首页上自动隐藏）
  const h = document.getElementById('btn-home');
  h.hidden = !show;
  h.onclick = () => { location.hash = '#/'; };
}

// 面包屑索引：每一项都可点（最后一项是当前页，只显示不可点）
export function breadcrumbHtml(items) {
  const last = items[items.length - 1];
  return `
    <div class="breadcrumb">
      ${items.slice(0, -1).map((c) => `<button data-nav="${esc(c.hash)}">${esc(c.label)}</button>`).join('<span class="sep">›</span>')}
      ${items.length > 1 ? '<span class="sep">›</span>' : ''}
      <span class="crumb-cur">${esc(last.label)}</span>
    </div>`;
}

export function attachBreadcrumb(main) {
  main.querySelectorAll('.breadcrumb [data-nav]').forEach((b) => {
    b.onclick = () => { location.hash = b.dataset.nav; };
  });
}

// ---------- 悬浮按钮 ----------
export function setFab(onClick) {
  const fab = document.getElementById('fab');
  if (!onClick) { fab.hidden = true; fab.onclick = null; return; }
  fab.hidden = false;
  fab.onclick = onClick;
}

export function emptyState(text) {
  return `<div class="empty"><div class="big">☕</div>${esc(text)}</div>`;
}
