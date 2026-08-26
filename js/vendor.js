// 本地内置的第三方库（UMD 全局变量 → ES 模块导出）
import '../lib/dexie.min.js';
import '../lib/Sortable.min.js';

export const Dexie = window.Dexie;
export const Sortable = window.Sortable;
