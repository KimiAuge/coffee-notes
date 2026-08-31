// 分类页：面包屑 + 子分类网格 + 笔记列表 + 管理排序（拖拽）
import { Sortable } from './vendor.js';
import * as db from './db.js';
import { navigate, render } from './router.js';
import {
  setHeader, setBack, setFab, sheet, promptDialog, confirmDialog,
  pickDialog, pickMultiDialog, colorDialog, toast, emptyState, esc, breadcrumbHtml, attachBreadcrumb,
} from './ui.js';
import { imgUrl } from './images.js';

let manageMode = false;
let sortable = null;

// ---------- 批量删除选择模式 ----------
export let selectMode = false;
export const selectedIds = new Set();
let pendingSelectRender = false;

// 每次进入页面渲染时调用：清掉上一页遗留的选择/排序模式（批量模式自己的重绘除外）
export function beginPageRender() {
  if (!pendingSelectRender) {
    selectMode = false;
    selectedIds.clear();
  }
  pendingSelectRender = false;
}

export function enterSelectMode() {
  selectMode = true;
  selectedIds.clear();
  pendingSelectRender = true;
  render();
}

export function toggleSelect(id) {
  if (selectedIds.has(id)) selectedIds.delete(id);
  else selectedIds.add(id);
  const card = document.querySelector(`.card[data-id="${id}"] .sel-badge`);
  if (card) card.classList.toggle('on', selectedIds.has(id));
  const del = document.querySelector('[data-batch-delete]');
  if (del) del.textContent = `删除所选（${selectedIds.size}）`;
}

export function batchBarHtml() {
  return `
    <div class="batch-bar">
      <button class="btn ghost" data-batch-cancel>取消</button>
      <button class="btn danger" data-batch-delete>删除所选（${selectedIds.size}）</button>
    </div>`;
}

export function attachBatchHandlers(main) {
  const cancel = main.querySelector('[data-batch-cancel]');
  if (cancel) cancel.onclick = () => {
    selectMode = false;
    selectedIds.clear();
    render();
  };
  const del = main.querySelector('[data-batch-delete]');
  if (del) del.onclick = deleteSelected;
}

async function deleteSelected() {
  if (!selectedIds.size) return;
  let cats = 0;
  let entries = 0;
  for (const id of [...selectedIds]) {
    const c = await db.countCascade(id);
    cats += c.categories;
    entries += c.entries;
  }
  const ok = await confirmDialog({
    title: '批量删除分类',
    message: `将删除选中的 ${selectedIds.size} 个分类，共包含 ${cats} 个子分类和 ${entries} 条笔记，删除后无法恢复。确定删除吗？`,
    confirmText: '删除', danger: true,
  });
  if (!ok) return;
  for (const id of [...selectedIds]) await db.deleteCategory(id);
  selectMode = false;
  selectedIds.clear();
  toast('已删除');
  render();
}

export async function renderCategory(main, categoryId) {
  const cat = await db.getCategory(categoryId);
  if (!cat) {
    main.innerHTML = emptyState('分类不存在或已被删除');
    setHeader('咖啡笔记', []);
    setBack(true);
    setFab(null);
    return;
  }
  beginPageRender();
  manageMode = false;
  sortable = null;
  // 返回按钮 = 上一级分类（根分类则回首页），而不是历史后退
  const crumbs = await db.getPath(categoryId);
  setBack(true, crumbs.length > 1 ? `#/cat/${crumbs[crumbs.length - 2].id}` : '#/');
  setHeader(cat.name, [
    {
      id: 'sort', icon: '⣿', label: '管理排序',
      onClick: () => toggleManage(categoryId),
    },
    {
      id: 'batch', icon: '🗑', label: '批量删除',
      onClick: () => enterSelectMode(),
    },
  ]);
  setFab(() => sheet([
    {
      label: '新建子分类',
      onClick: async () => {
        const name = await promptDialog({ title: '新建子分类', placeholder: '分类名称' });
        if (name) {
          await db.createCategory({ name, parentId: categoryId });
          render();
        }
      },
    },
    {
      label: '新建笔记',
      onClick: () => navigate(`#/new?cat=${categoryId}`),
    },
  ]));
  await renderContent(main, categoryId);
}

async function renderContent(main, categoryId) {
  const [children, entries, crumbs] = await Promise.all([
    db.getChildren(categoryId),
    db.getEntries(categoryId),
    db.getPath(categoryId),
  ]);
  const childrenWithCounts = await Promise.all(children.map(async (c) => ({
    ...c, ...(await db.getCategoryCounts(c.id)),
  })));

  main.innerHTML = `
    ${breadcrumbHtml([
      { label: '首页', hash: '#/' },
      ...crumbs.map((c) => ({ label: c.name, hash: `#/cat/${c.id}` })),
    ])}
    ${manageMode ? `
      <div class="manage-bar">
        <span>子分类卡片：按住 ⣿ 拖动或点 ▲▼；笔记：点 ▲▼ 调整顺序</span>
        <button class="btn ghost" data-done>完成</button>
      </div>` : ''}
    ${!selectMode && children.length ? '<h2 class="list-title">子分类</h2>' : ''}
    <div class="grid ${manageMode ? 'managing' : ''} ${selectMode ? 'selecting' : ''}" data-grid data-parent="${categoryId}">
      ${childrenWithCounts.map((c) => categoryCardHtml(c, manageMode)).join('')}
    </div>
    ${selectMode ? batchBarHtml() : ''}
    ${!selectMode && entries.length ? '<h2 class="list-title">笔记</h2>' : ''}
    ${!selectMode ? (await entriesHtml(entries, manageMode)).join('') : ''}
    ${!children.length && !entries.length
      ? emptyState('这个分类还是空的\n点击右下角 ＋ 添加内容')
      : ''}
  `;

  attachBreadcrumb(main);
  const doneBtn = main.querySelector('[data-done]');
  if (doneBtn) doneBtn.onclick = () => toggleManage(categoryId);
  attachBatchHandlers(main);
  main.querySelectorAll('.card').forEach((el) => {
    el.onclick = () => {
      if (selectMode) { toggleSelect(el.dataset.id); return; }
      if (manageMode) return;
      navigate(`#/cat/${el.dataset.id}`);
    };
    const more = el.querySelector('.more');
    if (more) more.onclick = (e) => { e.stopPropagation(); openCategoryMenu(el.dataset.id); };
    // ▲▼ 按钮排序（比拖拽更可靠，任何设备都能用）
    const up = el.querySelector('[data-up]');
    if (up) up.onclick = (e) => { e.stopPropagation(); moveOne(el.dataset.id, -1); };
    const down = el.querySelector('[data-down]');
    if (down) down.onclick = (e) => { e.stopPropagation(); moveOne(el.dataset.id, +1); };
  });
  main.querySelectorAll('.list-row').forEach((el) => {
    el.onclick = () => {
      if (manageMode || selectMode) return;
      navigate(`#/entry/${el.dataset.id}`);
    };
    // 笔记 ▲▼ 排序（在当前分类内调整）
    const up = el.querySelector('[data-up-e]');
    if (up) up.onclick = (e) => { e.stopPropagation(); moveEntryOne(el.dataset.id, -1, categoryId); };
    const down = el.querySelector('[data-down-e]');
    if (down) down.onclick = (e) => { e.stopPropagation(); moveEntryOne(el.dataset.id, +1, categoryId); };
  });
  if (manageMode) initSortable(main);
}

// 根据背景色亮度自动选择文字颜色（浅底用深字，深底用白字）
function textColorFor(bg) {
  const m = String(bg || '').match(/[0-9a-f]{6}/i);
  if (!m) return '#FFFFFF';
  const n = parseInt(m[0], 16);
  const r = n >> 16, g = (n >> 8) & 255, b = n & 255;
  const lum = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
  return lum > 0.55 ? '#1C2B23' : '#FFFFFF';
}

// 分类卡片（外层用 div：按钮不能嵌套按钮，否则浏览器解析会拆坏结构）
export function categoryCardHtml(c, managing = false) {
  const style = c.color
    ? ` style="background:${esc(c.color)};color:${textColorFor(c.color)}"`
    : '';
  const badge = !managing && selectMode
    ? `<span class="sel-badge ${selectedIds.has(c.id) ? 'on' : ''}">✓</span>`
    : '';
  return `
    <div class="card ${c.color ? 'colored' : ''} ${managing ? 'managing' : ''}" role="button" tabindex="0" data-id="${c.id}"${style}>
      ${badge}
      ${managing
        ? `<span class="handle">⣿</span>
           <span class="sort-arrows">
             <button data-up="${c.id}" aria-label="上移">▲</button>
             <button data-down="${c.id}" aria-label="下移">▼</button>
           </span>`
        : `<button class="more" data-more="${c.id}" aria-label="更多">⋯</button>`}
      <div class="name">${esc(c.name)}</div>
      <div class="meta">${c.cats} 个子分类 · ${c.entries} 条笔记</div>
    </div>`;
}

async function entriesHtml(entries, managing = false) {
  const rows = [];
  for (const e of entries) {
    const img = await db.getFirstImage(e.id);
    const preview = String(e.notes || e.ingredients || e.steps || '').slice(0, 50);
    rows.push(`
      <div class="list-row ${managing ? 'managing' : ''}" role="button" tabindex="0" data-id="${e.id}">
        ${managing ? `
          <span class="row-arrows">
            <button data-up-e="${e.id}" aria-label="上移">▲</button>
            <button data-down-e="${e.id}" aria-label="下移">▼</button>
          </span>` : ''}
        ${img ? `<img class="thumb" src="${imgUrl(img)}" alt="">` : '<span class="thumb ph">☕</span>'}
        <span class="info">
          <span class="name">${esc(e.name)}</span>
          ${preview ? `<span class="snippet">${esc(preview)}</span>` : ''}
        </span>
      </div>`);
  }
  return rows;
}

// ▲▼ 按钮排序：把某个分类向上/下移动一位（同层内）
async function moveOne(id, delta) {
  const cat = await db.getCategory(id);
  if (!cat) return;
  const sibs = await db.getChildren(cat.parentId);
  const idx = sibs.findIndex((s) => s.id === id);
  const to = idx + delta;
  if (idx < 0 || to < 0 || to >= sibs.length) return;
  await db.moveCategory(id, cat.parentId, to);
  renderContent(document.getElementById('app-main'), cat.parentId || '');
}

// ▲▼ 按钮给笔记排序（当前分类内；多分类笔记用页面分类而不是笔记自带分类）
async function moveEntryOne(id, delta, categoryId) {
  const sibs = await db.getEntries(categoryId);
  const idx = sibs.findIndex((s) => s.id === id);
  const to = idx + delta;
  if (idx < 0 || to < 0 || to >= sibs.length) return;
  await db.moveEntry(id, categoryId, to);
  renderContent(document.getElementById('app-main'), categoryId);
}

function initSortable(main) {
  const grid = main.querySelector('[data-grid]');
  if (!grid) return;
  // 先销毁旧实例（▲▼ 排序会重建页面，避免残留拖拽实例干扰）
  if (sortable) { try { sortable.destroy(); } catch { /* 忽略 */ } sortable = null; }
  try {
    sortable = Sortable.create(grid, {
      group: 'categories',
      handle: '.handle',
      animation: 150,
      onEnd: async (evt) => {
        const id = evt.item.dataset.id;
        // 以实际落下的网格为准（跨分类拖拽时 evt.to 是目标网格，不是起始网格）
        const parent = (evt.to && evt.to.dataset.parent) || grid.dataset.parent || '';
        try {
          await db.moveCategory(id, parent, evt.newIndex);
        } catch (e) {
          toast(e.message || '移动失败');
        }
      },
    });
  } catch (e) {
    sortable = null;
    toast('当前设备不支持拖拽，可用 ▲▼ 按钮排序');
  }
}

async function toggleManage(categoryId) {
  manageMode = !manageMode;
  selectMode = false; // 与批量删除模式互斥
  selectedIds.clear();
  if (sortable) { sortable.destroy(); sortable = null; }
  await renderContent(document.getElementById('app-main'), categoryId);
}

// ---------- 分类操作菜单（首页/分类页共用） ----------
export async function openCategoryMenu(id) {
  const cat = await db.getCategory(id);
  if (!cat) return;
  await sheet([
    {
      label: '更改颜色',
      onClick: async () => {
        const color = await colorDialog({ selected: cat.color || '' });
        if (color !== null) {
          await db.setCategoryColor(id, color);
          render();
        }
      },
    },
    {
      label: '重命名',
      onClick: async () => {
        const name = await promptDialog({ title: '重命名分类', value: cat.name });
        if (name && name !== cat.name) {
          await db.renameCategory(id, name);
          render();
        }
      },
    },
    {
      label: '移动到…',
      onClick: async () => {
        const target = await pickCategoryDialog('移动分类到', id);
        if (target && target !== id) {
          try {
            await db.moveCategory(id, target, 9999);
            toast('已移动');
            render();
          } catch (e) {
            toast(e.message || '移动失败');
          }
        }
      },
    },
    {
      label: '删除',
      danger: true,
      onClick: async () => {
        const { categories, entries } = await db.countCascade(id);
        const ok = await confirmDialog({
          title: '删除分类',
          message: `「${cat.name}」下共有 ${categories} 个分类和 ${entries} 条笔记，删除后无法恢复。确定删除吗？`,
          confirmText: '删除', danger: true,
        });
        if (ok) {
          await db.deleteCategory(id);
          toast('已删除');
          render();
        }
      },
    },
  ]);
}

// 分类树选项（单选 / 多选共用；excludeId 供「移动到」排除自己和子孙防成环）
async function categoryTreeOptions(excludeId = null) {
  const cats = await db.getAllCategories();
  const byParent = new Map();
  for (const c of cats) {
    if (!byParent.has(c.parentId)) byParent.set(c.parentId, []);
    byParent.get(c.parentId).push(c);
  }
  const excluded = new Set(
    excludeId ? [excludeId, ...(await db.getDescendantIds(excludeId))] : []
  );
  const options = [];
  const walk = (parentId, depth) => {
    for (const c of (byParent.get(parentId) || []).sort((a, b) => a.sortOrder - b.sortOrder)) {
      if (excluded.has(c.id)) continue;
      options.push({ value: c.id, label: c.name, depth });
      walk(c.id, depth + 1);
    }
  };
  walk('', 0);
  return options;
}

// 分类树选择器（移动到…）
export async function pickCategoryDialog(title, excludeId = null) {
  return pickDialog({ title, options: await categoryTreeOptions(excludeId) });
}

// 分类树多选选择器（笔记可以属于多个分类；先点的为主分类）
export async function pickCategoriesDialog(title, selectedIds = []) {
  return pickMultiDialog({
    title,
    options: await categoryTreeOptions(),
    selected: selectedIds,
    hint: '可多选；第一个选择的分类为主分类（首页显示它的路径）',
  });
}
