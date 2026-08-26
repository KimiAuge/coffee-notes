// 哈希路由：#/ 首页  #/cat/<id> 分类  #/entry/<id> 详情  #/new|edit 表单  #/search 搜索  #/settings 设置
import { renderHome } from './home.js';
import { renderCategory } from './category.js';
import { renderEntryDetail } from './entry-detail.js';
import { renderEditEntry } from './edit-entry.js';
import { renderSearch } from './search.js';
import { renderSettings } from './settings.js';

export function navigate(hash) { location.hash = hash; }

export function startRouter() {
  window.addEventListener('hashchange', render);
  render();
}

export function render() {
  const h = location.hash.slice(1) || '/';
  const [path, qs] = h.split('?');
  const params = new URLSearchParams(qs || '');
  const parts = path.split('/').filter(Boolean);
  const main = document.getElementById('app-main');
  main.innerHTML = '';
  const ov = document.getElementById('overlay');
  ov.hidden = true;
  ov.innerHTML = '';

  const [route, ...rest] = parts;
  switch (route) {
    case undefined: return renderHome(main);
    case 'cat': return renderCategory(main, rest[0]);
    case 'entry': return renderEntryDetail(main, rest[0]);
    case 'new': return renderEditEntry(main, { catId: params.get('cat') });
    case 'edit': return renderEditEntry(main, { entryId: rest[0] });
    case 'search': return renderSearch(main, params.get('q'));
    case 'settings': return renderSettings(main);
    default: return renderHome(main);
  }
}
