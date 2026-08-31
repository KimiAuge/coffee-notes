// 搜索：内存索引 + 实时过滤 + 关键词高亮
import * as db from './db.js';
import { state, setQuery } from './store.js';
import { navigate } from './router.js';
import { esc, setHeader, setBack, setFab, breadcrumbHtml, attachBreadcrumb } from './ui.js';
import { imgUrl } from './images.js';

let index = [];
let dirty = true;
db.onChange(() => { dirty = true; });

async function rebuild() {
  const [entries, cats] = await Promise.all([db.getAllEntries(), db.getAllCategories()]);
  const byId = new Map(cats.map((c) => [c.id, c]));
  const pathOf = (cid) => {
    const parts = [];
    let cur = byId.get(cid);
    while (cur) {
      parts.unshift(cur.name);
      cur = cur.parentId ? byId.get(cur.parentId) : null;
    }
    return parts.join(' › ');
  };
  index = entries.map((e) => {
    // 主分类 = categoryIds 第一个；在多个分类的标注数量
    const primary = e.categoryIds?.[0] || e.categoryId || '';
    return {
      entry: e,
      path: pathOf(primary) + ((e.categoryIds?.length || 0) > 1 ? ` 等${e.categoryIds.length}个分类` : ''),
      text: [e.name, e.ingredients, e.steps, e.notes].join('\n').toLowerCase(),
    };
  });
  dirty = false;
}

function highlight(text, q) {
  if (!q) return esc(text);
  const i = text.toLowerCase().indexOf(q.toLowerCase());
  if (i < 0) return esc(text);
  return esc(text.slice(0, i)) + '<mark>' + esc(text.slice(i, i + q.length)) + '</mark>' + esc(text.slice(i + q.length));
}

// 截取关键词附近的片段
function snippet(text, q, radius = 18) {
  const i = text.toLowerCase().indexOf(q.toLowerCase());
  if (i < 0) return '';
  const start = Math.max(0, i - radius);
  return (start > 0 ? '…' : '') + text.slice(start, i + q.length + 30) + '…';
}

export async function renderSearch(main, q = null) {
  setHeader('搜索', []);
  // 返回按钮 = 回首页（上一级），而不是历史后退
  setBack(true, '#/');
  setFab(null);
  const crumb = breadcrumbHtml([{ label: '首页', hash: '#/' }, { label: '搜索' }]);
  const input = document.getElementById('search-input');
  const clearBtn = document.getElementById('btn-clear-search');
  if (q !== null) {
    setQuery(q);
    input.value = q;
  }
  clearBtn.hidden = !state.query;

  if (!state.query.trim()) {
    main.innerHTML = crumb + '<div class="search-hint">输入关键字，搜索所有笔记的名称、配方、步骤和备注</div>';
    attachBreadcrumb(main);
    return;
  }
  if (dirty) await rebuild();
  const ql = state.query.toLowerCase();
  const hits = index.filter((x) => x.text.includes(ql));
  if (!hits.length) {
    main.innerHTML = crumb + `<div class="search-hint">没有找到与「${esc(state.query)}」相关的内容</div>`;
    attachBreadcrumb(main);
    return;
  }
  const rows = [];
  for (const h of hits) {
    const img = await db.getFirstImage(h.entry.id);
    const url = img ? imgUrl(img) : null;
    let matchText = '';
    for (const field of [h.entry.ingredients, h.entry.steps, h.entry.notes]) {
      if (field.toLowerCase().includes(ql)) { matchText = snippet(field, state.query); break; }
    }
    rows.push(`
      <button class="list-row result-row" data-id="${h.entry.id}">
        ${url ? `<img class="thumb" src="${url}" alt="">` : '<span class="thumb ph">☕</span>'}
        <span class="info">
          <span class="path">${esc(h.path)}</span>
          <span class="name">${highlight(h.entry.name, state.query)}</span>
          ${matchText ? `<span class="snippet">${highlight(matchText, state.query)}</span>` : ''}
        </span>
      </button>`);
  }
  main.innerHTML = crumb + `<div class="result-count">找到 ${hits.length} 条结果</div>` + rows.join('');
  attachBreadcrumb(main);
  main.querySelectorAll('.result-row').forEach((b) => {
    b.onclick = () => navigate(`#/entry/${b.dataset.id}`);
  });
}
