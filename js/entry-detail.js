// 笔记详情：图片轮播 + 配方/步骤/备注 + 编辑/移动/删除
import * as db from './db.js';
import { navigate } from './router.js';
import { setHeader, setBack, setFab, confirmDialog, toast, emptyState, esc, breadcrumbHtml, attachBreadcrumb } from './ui.js';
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
  // 主分类 = categoryIds 第一个（兼容旧数据的 categoryId）；返回按钮回到主分类，而不是历史后退
  const primary = e.categoryIds?.[0] || e.categoryId || '';
  setBack(true, primary ? `#/cat/${primary}` : '#/');
  setFab(null);
  const [path, images, cats] = await Promise.all([
    db.getPath(primary),
    db.getImages(entryId),
    Promise.all((e.categoryIds || []).map((id) => db.getCategory(id))),
  ]);
  const catChips = cats.filter(Boolean).map((c) =>
    `<button class="cat-chip" data-nav="#/cat/${c.id}">${esc(c.name)}</button>`).join('');
  const sections = [];
  if (e.ingredients) sections.push(`<section class="section"><h3>🧾 配方用料</h3><div class="content">${esc(e.ingredients)}</div></section>`);
  if (e.steps) sections.push(`<section class="section"><h3>👨‍🍳 制作步骤</h3><div class="content">${esc(e.steps)}</div></section>`);
  if (e.notes) sections.push(`<section class="section"><h3>📝 备注</h3><div class="content">${esc(e.notes)}</div></section>`);

  main.innerHTML = `
    ${breadcrumbHtml([
      { label: '首页', hash: '#/' },
      ...path.map((c) => ({ label: c.name, hash: `#/cat/${c.id}` })),
      { label: e.name },
    ])}
    ${images.length ? `
      <div class="carousel">
        ${images.map((i) => `<img src="${imgUrl(i)}" alt="" data-zoom>`).join('')}
      </div>` : ''}
    <h2 class="detail-name">${esc(e.name)}</h2>
    ${catChips ? `<div class="entry-cats"><span>所属分类：</span>${catChips}</div>` : ''}
    ${sections.join('') || emptyState('还没有内容\n点下方「编辑」添加配方和步骤吧')}
    <div class="detail-actions">
      <button class="btn primary" data-act="edit">✏️ 编辑</button>
      <button class="btn ghost" data-act="move">移动到…</button>
      <button class="btn danger" data-act="del">删除</button>
    </div>`;

  attachBreadcrumb(main);
  main.querySelectorAll('.entry-cats [data-nav]').forEach((b) => {
    b.onclick = () => { location.hash = b.dataset.nav; };
  });
  main.querySelectorAll('.carousel img').forEach((i) => {
    i.onclick = () => openZoom(i.src);
  });
  main.querySelector('[data-act="edit"]').onclick = () => navigate(`#/edit/${entryId}`);
  main.querySelector('[data-act="move"]').onclick = async () => {
    // 移动到… = 改到另一个分类（替换全部所属分类）；要调多个分类去「编辑」
    const target = await pickCategoryDialog('移动笔记到');
    if (!target) return;
    const cur = await db.getEntry(entryId);
    if (!cur) return;
    const only = (cur.categoryIds?.length || 0) <= 1 && (cur.categoryIds?.[0] || cur.categoryId) === target;
    if (!only) {
      await db.setEntryCategory(entryId, target);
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
      navigate(primary ? `#/cat/${primary}` : '#/');
    }
  };
}
