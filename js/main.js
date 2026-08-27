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

// 离线缓存（PWA）：只在浏览器/网页版启用。
// 安卓 App 内资源本来就打包在本机、无需缓存；若启用，旧缓存文件可能导致页面新旧代码混杂、行为异常。
// 旧版本曾在 App 内注册过缓存，这里主动卸载掉，避免残留继续拦截资源。
const isNativeApp = !!(window.Capacitor && window.Capacitor.isNativePlatform && window.Capacitor.isNativePlatform());
if (isNativeApp) {
  if ('serviceWorker' in navigator) {
    navigator.serviceWorker.getRegistrations()
      .then((regs) => Promise.all(regs.map((r) => r.unregister())))
      .catch(() => {});
  }
} else if ('serviceWorker' in navigator) {
  navigator.serviceWorker.register('sw.js').catch(() => {});
}
