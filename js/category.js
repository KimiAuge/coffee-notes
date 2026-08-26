// 分类页：面包屑 + 子分类网格 + 笔记列表 + 管理排序（拖拽）
import { Sortable } from './vendor.js';
import * as db from './db.js';
import { navigate, render } from './router.js';
import {
  setHeader, setBack, setFab, sheet, promptDialog, confirmDialog,
  pickDialog, colorDialog, toast, emptyState, esc,
} from './ui.js';
import { imgUrl } from './images.js';

let manageMode = false;
let sortable = null;

export async function renderCategory(main, categoryId) {
  const cat = await db.getCategory(categoryId);
  if (!cat) {
    main.innerHTML = emptyState('分类不存在或已被删除');
    setHeader('咖啡笔记', []);
    setBack(true);
    setFab(null);
    return;
  }
  manageMode = false;
  sortable = null;
  setHeader(cat.name, [
    {
      id: 'sort', icon: '⣿', label: '管理排序',
      onClick: () => toggleManage(categoryId),
    },
  ]);
  setBack(true);
  setFab(() => sheet([
    {
      label: '新建子分类',
      onClick: async () => {
        const name = await promptDialog({ title: '新建子分类', placeholder: '分类名称' });
        if (name) await db.createCategory({ name, parentId: categoryId });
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
    <div class="breadcrumb">
      <button data-home>首页</button>
      ${crumbs.slice(0, -1).map((c) => `<span class="sep">›</span><button data-cat="${c.id}">${esc(c.name)}</button>`).join('')}
    </div>
    ${manageMode ? `
      <div class="manage-bar">
        <span>按住卡片左上角手柄拖动排序</span>
        <button class="btn ghost" data-done>完成</button>
      </div>` : ''}
    ${!manageMode && children.length ? '<h2 class="list-title">子分类</h2>' : ''}
    <div class="grid" data-grid data-parent="${categoryId}">
      ${childrenWithCounts.map((c) => categoryCardHtml(c, manageMode)).join('')}
    </div>
    ${!manageMode && entries.length ? '<h2 class="list-title">笔记</h2>' : ''}
    ${manageMode ? '' : (await entriesHtml(entries)).join('')}
    ${!manageMode && !children.length && !entries.length
      ? emptyState('这个分类还是空的\n点击右下角 ＋ 添加内容')
      : ''}
  `;

  main.querySelector('[data-home]').onclick = () => navigate('#/');
  main.querySelectorAll('.breadcrumb [data-cat]').forEach((b) => {
    b.onclick = () => navigate(`#/cat/${b.dataset.cat}`);
  });
  const doneBtn = main.querySelector('[data-done]');
  if (doneBtn) doneBtn.onclick = () => toggleManage(categoryId);
  main.querySelectorAll('.card').forEach((el) => {
    el.onclick = () => {
      if (manageMode) return;
      navigate(`#/cat/${el.dataset.id}`);
    };
    const more = el.querySelector('.more');
    if (more) more.onclick = (e) => { e.stopPropagation(); openCategoryMenu(el.dataset.id); };
  });
  main.querySelectorAll('.list-row').forEach((el) => {
    el.onclick = () => navigate(`#/entry/${el.dataset.id}`);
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
  return `
    <div class="card ${c.color ? 'colored' : ''} ${managing ? 'managing' : ''}" role="button" tabindex="0" data-id="${c.id}"${style}>
      ${managing
        ? '<span class="handle">⣿</span>'
        : `<button class="more" data-more="${c.id}" aria-label="更多">⋯</button>`}
      <div class="name">${esc(c.name)}</div>
      <div class="meta">${c.cats} 个子分类 · ${c.entries} 条笔记</div>
    </div>`;
}

async function entriesHtml(entries) {
  const rows = [];
  for (const e of entries) {
    const img = await db.getFirstImage(e.id);
    const preview = String(e.notes || e.ingredients || e.steps || '').slice(0, 50);
    rows.push(`
      <button class="list-row" data-id="${e.id}">
        ${img ? `<img class="thumb" src="${imgUrl(img)}" alt="">` : '<span class="thumb ph">☕</span>'}
        <span class="info">
          <span class="name">${esc(e.name)}</span>
          ${preview ? `<span class="snippet">${esc(preview)}</span>` : ''}
        </span>
      </button>`);
  }
  return rows;
}

function initSortable(main) {
  const grid = main.querySelector('[data-grid]');
  if (!grid) return;
  sortable = Sortable.create(grid, {
    group: 'categories',
    handle: '.handle',
    animation: 150,
    onEnd: async (evt) => {
      const id = evt.item.dataset.id;
      const parent = grid.dataset.parent;
      try {
        await db.moveCategory(id, parent, evt.newIndex);
      } catch (e) {
        toast(e.message || '移动失败');
      }
    },
  });
}

async function toggleManage(categoryId) {
  manageMode = !manageMode;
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
          navigate('#/');
        }
      },
    },
  ]);
}

// 分类树选择器（新建笔记选分类 / 移动到）
export async function pickCategoryDialog(title, excludeId = null) {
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
  return pickDialog({ title, options });
}
