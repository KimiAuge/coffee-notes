// 应用入口：路由 + 搜索栏交互 + 离线缓存注册
import { startRouter, render } from './router.js';
import { setQuery } from './store.js';
import { renderSearch } from './search.js';

startRouter();

// 头部刷新按钮：重新渲染当前页面（万一页面状态不对，点它恢复）
document.getElementById('btn-refresh').onclick = () => render();

const input = document.getElementById('search-input');
const clearBtn = document.getElementById('btn-clear-search');

// 搜索栏：聚焦进入搜索页，边打字边出结果（150ms 防抖）
let timer = null;
function debounce(fn, ms = 150) {
  clearTimeout(timer);
  timer = setTimeout(fn, ms);
}
function refreshSearch() {
  if (location.hash.startsWith('#/search')) {
    renderSearch(document.getElementById('app-main'));
  }
}

input.addEventListener('focus', () => {
  if (!location.hash.startsWith('#/search')) location.hash = '#/search';
});
input.addEventListener('input', () => {
  const v = input.value;
  setQuery(v);
  clearBtn.hidden = !v;
  if (location.hash.startsWith('#/search')) {
    history.replaceState(null, '', '#/search?q=' + encodeURIComponent(v));
  } else {
    location.hash = '#/search';
  }
  debounce(refreshSearch);
});
clearBtn.addEventListener('click', () => {
  input.value = '';
  setQuery('');
  clearBtn.hidden = true;
  refreshSearch();
  input.focus();
});

// 离线缓存（PWA）
if ('serviceWorker' in navigator) {
  navigator.serviceWorker.register('sw.js').catch(() => {});
}
