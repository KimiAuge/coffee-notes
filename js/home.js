// 首页：顶级分类网格 + 全部笔记列表
import * as db from './db.js';
import { navigate, render } from './router.js';
import { setHeader, setBack, setFab, sheet, promptDialog, emptyState, esc } from './ui.js';
import {
  openCategoryMenu, categoryCardHtml, selectMode, enterSelectMode,
  beginPageRender, toggleSelect, batchBarHtml, attachBatchHandlers,
} from './category.js';
import { imgUrl } from './images.js';

export async function renderHome(main) {
  beginPageRender();
  setHeader('咖啡笔记', [
    { id: 'settings', icon: '⚙', label: '设置', onClick: () => navigate('#/settings') },
    { id: 'batch', icon: '🗑', label: '批量删除', onClick: () => enterSelectMode() },
  ]);
  setBack(false);
  const roots = await db.getRootCategories();
  setFab(() => sheet([
    {
      label: '新建分类',
      onClick: async () => {
        const name = await promptDialog({ title: '新建分类', placeholder: '分类名称，例如：手冲咖啡' });
        if (name) {
          await db.createCategory({ name });
          render();
        }
      },
    },
    { label: '新建笔记', onClick: () => navigate('#/new') },
  ]));
  if (!roots.length) {
    main.innerHTML = emptyState('还没有分类\n点击右下角 ＋ 创建第一个分类吧');
    return;
  }
  const cards = [];
  for (const c of roots) {
    const { cats, entries } = await db.getCategoryCounts(c.id);
    cards.push(categoryCardHtml({ ...c, cats, entries }, false));
  }
  // 全部笔记：置顶的排最前，其余按最近更新；行内显示所属分类路径，点开直达
  const allEntries = await db.getAllEntries();
  allEntries.sort((a, b) => ((b.pinned || 0) - (a.pinned || 0)) || ((b.updatedAt || 0) - (a.updatedAt || 0)));
  const catsById = new Map((await db.getAllCategories()).map((c) => [c.id, c]));
  const pathOf = (categoryId) => {
    const parts = [];
    const seen = new Set(); // 防环：数据异常时不会死循环
    let cur = catsById.get(categoryId);
    while (cur && !seen.has(cur.id)) {
      seen.add(cur.id);
      parts.unshift(cur.name);
      cur = cur.parentId ? catsById.get(cur.parentId) : null;
    }
    return parts.join(' › ');
  };
  const noteRows = [];
  for (const e of allEntries) {
    const img = await db.getFirstImage(e.id);
    const preview = String(e.notes || e.ingredients || e.steps || '').slice(0, 50);
    // 主分类 = categoryIds 第一个；在多个分类的标注数量
    const primary = e.categoryIds?.[0] || e.categoryId || '';
    const pathText = pathOf(primary) + ((e.categoryIds?.length || 0) > 1 ? ` 等${e.categoryIds.length}个分类` : '');
    noteRows.push(`
      <div class="list-row pinable ${e.pinned ? 'pinned' : ''}" role="button" tabindex="0" data-id="${e.id}">
        ${img ? `<img class="thumb" src="${imgUrl(img)}" alt="">` : '<span class="thumb ph">☕</span>'}
        <span class="info">
          <span class="name">${esc(e.name)}${e.pinned ? '<span class="pin-chip">置顶</span>' : ''}</span>
          <span class="path">${esc(pathText)}</span>
          ${preview ? `<span class="snippet">${esc(preview)}</span>` : ''}
        </span>
        <button class="row-pin ${e.pinned ? 'on' : ''}" data-pin="${e.id}" aria-label="置顶/取消置顶">
          <svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true"><path fill="currentColor" d="M16 9V4h1c.55 0 1-.45 1-1s-.45-1-1-1H7c-.55 0-1 .45-1 1s.45 1 1 1h1v5c0 1.66-1.34 3-3 3v2h5.97v7l1 1 1-1v-7H19v-2c-1.66 0-3-1.34-3-3z"/></svg>
        </button>
      </div>`);
  }
  main.innerHTML = `
    <div class="grid ${selectMode ? 'selecting' : ''}">${cards.join('')}</div>
    ${selectMode ? batchBarHtml() : ''}
    ${!selectMode && noteRows.length ? '<h2 class="list-title">全部笔记</h2>' : ''}
    ${!selectMode ? noteRows.join('') : ''}`;
  attachBatchHandlers(main);
  main.querySelectorAll('.card').forEach((el) => {
    el.onclick = () => {
      if (selectMode) { toggleSelect(el.dataset.id); return; }
      navigate(`#/cat/${el.dataset.id}`);
    };
    const more = el.querySelector('.more');
    if (more) more.onclick = (e) => {
      e.stopPropagation();
      openCategoryMenu(el.dataset.id);
    };
  });
  main.querySelectorAll('.list-row').forEach((el) => {
    el.onclick = () => navigate(`#/entry/${el.dataset.id}`);
    // 📌 置顶/取消置顶（点按钮不触发打开笔记）
    const pin = el.querySelector('[data-pin]');
    if (pin) pin.onclick = async (e) => {
      e.stopPropagation();
      const cur = await db.getEntry(el.dataset.id);
      if (!cur) return;
      await db.setEntryPinned(cur.id, !cur.pinned);
      render(); // 首页立即重绘（同页跳转不触发刷新，必须主动重绘）
    };
  });
}
