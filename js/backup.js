// 备份/恢复：导出单个 JSON 文件（图片以 base64 内嵌）；导入为整体覆盖
import * as db from './db.js';
import { toast, confirmDialog } from './ui.js';
import { clearUrlCache } from './images.js';

function blobToBase64(blob) {
  return new Promise((resolve, reject) => {
    const fr = new FileReader();
    fr.onload = () => resolve(String(fr.result).split(',')[1]);
    fr.onerror = reject;
    fr.readAsDataURL(blob);
  });
}

function base64ToBlob(b64, type) {
  const bin = atob(b64);
  const arr = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) arr[i] = bin.charCodeAt(i);
  return new Blob([arr], { type });
}

function today() {
  const d = new Date();
  const p = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

export async function exportBackup() {
  toast('正在生成备份…');
  try {
    const [categories, entries, images] = await Promise.all([
      db.getAllCategories(), db.getAllEntries(), db.getAllImages(),
    ]);
    const payload = {
      format: 'coffee-notes-backup',
      version: 1,
      exportedAt: new Date().toISOString(),
      app: '咖啡笔记',
      categories,
      entries,
      images: await Promise.all(images.map(async (i) => ({
        id: i.id, entryId: i.entryId, type: i.type,
        width: i.width, height: i.height, sortOrder: i.sortOrder,
        dataBase64: await blobToBase64(i.data),
      }))),
    };
    const json = JSON.stringify(payload);
    const filename = `咖啡笔记备份-${today()}.json`;

    if (window.Capacitor?.isNativePlatform?.()) {
      // App（安卓）内：写入缓存目录后调起系统分享面板
      const plugins = window.Capacitor.Plugins || {};
      const { Filesystem, Share } = plugins;
      if (!Filesystem?.writeFile || !Share?.share) throw new Error('原生插件未加载');
      const res = await Filesystem.writeFile({
        path: filename, data: json,
        directory: 'CACHE', // Filesystem.Directory.Cache
        encoding: 'UTF8',  // Filesystem.Encoding.UTF8
      });
      await Share.share({
        title: '导出咖啡笔记备份',
        dialogTitle: '导出备份',
        files: [res.uri],
      });
      toast('已打开分享面板，选择保存位置即可');
    } else {
      // 浏览器：直接下载文件
      const blob = new Blob([json], { type: 'application/json' });
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = filename;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(a.href), 5000);
      toast('备份文件已开始下载');
    }
  } catch (err) {
    toast('导出失败：' + (err.message || err));
  }
}

export async function importBackup(file) {
  try {
    const text = await file.text();
    const data = JSON.parse(text);
    if (data.format !== 'coffee-notes-backup') throw new Error('这不是咖啡笔记的备份文件');
    const catCount = data.categories?.length ?? 0;
    const entryCount = data.entries?.length ?? 0;
    const imgCount = data.images?.length ?? 0;
    const ok = await confirmDialog({
      title: '导入备份',
      message: `备份包含 ${catCount} 个分类、${entryCount} 条笔记、${imgCount} 张图片。\n导入将覆盖当前的全部数据，且无法撤销。建议先导出一份当前数据的备份。`,
      confirmText: '导入并覆盖', danger: true,
    });
    if (!ok) return;
    toast('正在导入…');

    const cats = (data.categories || []).map((c) => ({
      id: String(c.id), name: c.name,
      parentId: c.parentId ? String(c.parentId) : '',
      color: c.color || '',
      sortOrder: c.sortOrder ?? 0, createdAt: c.createdAt ?? Date.now(), updatedAt: c.updatedAt ?? Date.now(),
    }));
    const entries = (data.entries || []).map((e) => ({
      id: String(e.id), name: e.name,
      ingredients: e.ingredients ?? '', steps: e.steps ?? '', notes: e.notes ?? '',
      // 新版备份是多分类数组；旧版备份是单一 categoryId，导入时自动转换
      categoryIds: (Array.isArray(e.categoryIds) && e.categoryIds.length
        ? e.categoryIds : (e.categoryId ? [e.categoryId] : [])).map(String),
      sortOrder: e.sortOrder ?? 0,
      createdAt: e.createdAt ?? Date.now(), updatedAt: e.updatedAt ?? Date.now(),
    }));
    const images = (data.images || []).map((i) => ({
      id: String(i.id), entryId: String(i.entryId),
      blob: base64ToBlob(i.dataBase64, i.type || 'image/jpeg'),
      type: i.type || 'image/jpeg', width: i.width || 0, height: i.height || 0,
      sortOrder: i.sortOrder ?? 0, createdAt: i.createdAt ?? Date.now(),
    }));
    clearUrlCache();
    await db.replaceAll({ cats, entries, images });
    toast(`导入完成：${catCount} 个分类、${entryCount} 条笔记、${imgCount} 张图片`);
  } catch (err) {
    toast('导入失败：' + (err.message || err));
  }
}
