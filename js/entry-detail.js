// 笔记详情：图片轮播 + 配方/步骤/备注 + 编辑/移动/删除
import * as db from './db.js';
import { navigate } from './router.js';
import { setHeader, setBack, setFab, confirmDialog, toast, emptyState, esc } from './ui.js';
import { imgUrl, openZoom } from './images.js';
import { pickCategoryDialog } from './category.js';

export async function renderEntryDetail(main, entryId) {
  const e = await db.getEntry(entryId);
  if (!e) {
    main.innerHTML = emptyState('笔记不存在或已被删除');
    setHeader('咖啡笔记', []);
    setBack(true);
    setFab(null);
    return;
  }
  setHeader(e.name, []);
  setBack(true);
  setFab(null);
  const [path, images] = await Promise.all([
    db.getPath(e.categoryId),
    db.getImages(entryId),
  ]);
  const sections = [];
  if (e.ingredients) sections.push(`<section class="section"><h3>🧾 配方用料</h3><div class="content">${esc(e.ingredients)}</div></section>`);
  if (e.steps) sections.push(`<section class="section"><h3>👨‍🍳 制作步骤</h3><div class="content">${esc(e.steps)}</div></section>`);
  if (e.notes) sections.push(`<section class="section"><h3>📝 备注</h3><div class="content">${esc(e.notes)}</div></section>`);

  main.innerHTML = `
    <div class="breadcrumb">
      <button data-home>首页</button>
      ${path.slice(0, -1).map((c) => `<span class="sep">›</span><button data-cat="${c.id}">${esc(c.name)}</button>`).join('')}
    </div>
    ${images.length ? `
      <div class="carousel">
        ${images.map((i) => `<img src="${imgUrl(i)}" alt="" data-zoom>`).join('')}
      </div>` : ''}
    <h2 class="detail-name">${esc(e.name)}</h2>
    ${sections.join('') || emptyState('还没有内容\n点下方「编辑」添加配方和步骤吧')}
    <div class="detail-actions">
      <button class="btn primary" data-act="edit">✏️ 编辑</button>
      <button class="btn ghost" data-act="move">移动到…</button>
      <button class="btn danger" data-act="del">删除</button>
    </div>`;

  main.querySelector('[data-home]').onclick = () => navigate('#/');
  main.querySelectorAll('.breadcrumb [data-cat]').forEach((b) => {
    b.onclick = () => navigate(`#/cat/${b.dataset.cat}`);
  });
  main.querySelectorAll('.carousel img').forEach((i) => {
    i.onclick = () => openZoom(i.src);
  });
  main.querySelector('[data-act="edit"]').onclick = () => navigate(`#/edit/${entryId}`);
  main.querySelector('[data-act="move"]').onclick = async () => {
    const target = await pickCategoryDialog('移动笔记到');
    if (target && target !== e.categoryId) {
      await db.moveEntry(entryId, target, 9999);
      toast('已移动');
      await renderEntryDetail(main, entryId);
    }
  };
  main.querySelector('[data-act="del"]').onclick = async () => {
    const ok = await confirmDialog({
      title: '删除笔记',
      message: `确定删除「${e.name}」吗？删除后无法恢复。`,
      confirmText: '删除', danger: true,
    });
    if (ok) {
      await db.deleteEntry(entryId);
      toast('已删除');
      navigate(`#/cat/${e.categoryId}`);
    }
  };
}
