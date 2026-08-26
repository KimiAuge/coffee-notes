// 首页：顶级分类网格
import * as db from './db.js';
import { navigate, render } from './router.js';
import { setHeader, setBack, setFab, sheet, promptDialog, emptyState } from './ui.js';
import {
  openCategoryMenu, categoryCardHtml, selectMode, enterSelectMode,
  beginPageRender, toggleSelect, batchBarHtml, attachBatchHandlers,
} from './category.js';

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
  main.innerHTML = `
    <div class="grid ${selectMode ? 'selecting' : ''}">${cards.join('')}</div>
    ${selectMode ? batchBarHtml() : ''}`;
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
}
