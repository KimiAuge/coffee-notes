// 设置页：备份/恢复、示例数据、统计、关于
import * as db from './db.js';
import { navigate } from './router.js';
import { setHeader, setBack, setFab, toast, breadcrumbHtml, attachBreadcrumb } from './ui.js';
import { exportBackup, importBackup } from './backup.js';

export async function renderSettings(main) {
  setHeader('设置', []);
  // 返回按钮 = 回首页（上一级），而不是历史后退
  setBack(true, '#/');
  setFab(null);
  const stats = await db.getStats();
  main.innerHTML = `
    ${breadcrumbHtml([{ label: '首页', hash: '#/' }, { label: '设置' }])}
    <div class="setting-group-title">数据</div>
    <div class="setting-list">
      <button class="setting-item" id="s-export">导出备份<span class="val">保存到文件/分享</span></button>
      <button class="setting-item" id="s-import">导入备份<span class="val">恢复之前的数据</span></button>
      <button class="setting-item" id="s-seed">添加示例数据<span class="val">第一次使用可先看看效果</span></button>
    </div>
    <div class="setting-group-title">统计</div>
    <div class="setting-list">
      <div class="setting-item"><span>分类</span><span class="val">${stats.categories} 个</span></div>
      <div class="setting-item"><span>笔记</span><span class="val">${stats.entries} 条</span></div>
      <div class="setting-item"><span>图片</span><span class="val">${stats.images} 张</span></div>
    </div>
    <div class="setting-group-title">关于</div>
    <div class="setting-list">
      <span class="setting-item about-text">
        咖啡笔记 v1.1.1
        · 数据全部保存在手机本地，不会上传到任何地方
        · 卸载或清除数据前，请先用「导出备份」保存一份备份
        · 换手机后，用「导入备份」即可恢复全部内容
      </span>
    </div>`;

  attachBreadcrumb(main);
  main.querySelector('#s-export').onclick = () => exportBackup();
  main.querySelector('#s-import').onclick = () => {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = '.json,application/json,text/json';
    input.onchange = () => {
      if (input.files[0]) importBackup(input.files[0]);
    };
    window.addEventListener('focus', () => setTimeout(() => {
      if (!input.files.length) toast('已取消导入');
    }, 500), { once: true });
    input.click();
  };
  main.querySelector('#s-seed').onclick = async () => {
    await db.seedDemo();
    toast('已添加示例数据');
    navigate('#/');
  };
}
