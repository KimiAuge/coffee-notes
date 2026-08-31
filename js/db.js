// 数据层：Dexie（IndexedDB）封装，全部数据保存在手机本地
import { Dexie } from './vendor.js';

const db = new Dexie('coffee-notes');
db.version(1).stores({
  categories: 'id, parentId, sortOrder',
  entries: 'id, categoryId, sortOrder',
  images: 'id, entryId, sortOrder',
  meta: 'key',
});
// v2：一条笔记可以属于多个分类——categoryId 单值 升级为 categoryIds 数组（多值索引 *）
db.version(2).stores({
  categories: 'id, parentId, sortOrder',
  entries: 'id, *categoryIds, sortOrder',
  images: 'id, entryId, sortOrder',
  meta: 'key',
}).upgrade(async (tx) => {
  await tx.table('entries').toCollection().modify((e) => {
    const list = (Array.isArray(e.categoryIds) && e.categoryIds.length)
      ? e.categoryIds.map(String)
      : (e.categoryId ? [String(e.categoryId)] : []);
    delete e.categoryId;
    e.categoryIds = list;
  });
});

// ---------- 数据变更通知（搜索索引等依赖） ----------
const listeners = [];
export function onChange(cb) { listeners.push(cb); }
function notify() { listeners.forEach((cb) => cb()); }

export function uid() {
  return crypto.randomUUID ? crypto.randomUUID() : String(Date.now()) + Math.random().toString(36).slice(2);
}

// ---------- 分类 ----------
export async function createCategory({ name, parentId = '', color = '' } = {}) {
  const pid = parentId || ''; // 根分类用空字符串（数据库不允许 null 作键）
  const siblings = await db.categories.where('parentId').equals(pid).sortBy('sortOrder');
  const cat = {
    id: uid(), name: String(name || '').trim() || '未命名分类', parentId: pid,
    color: color || '', sortOrder: siblings.length, createdAt: Date.now(), updatedAt: Date.now(),
  };
  await db.categories.add(cat);
  notify();
  return cat;
}

// 设置分类颜色（'' = 默认绿）
export async function setCategoryColor(id, color) {
  await db.categories.update(id, { color: color || '', updatedAt: Date.now() });
  notify();
}

export function getCategory(id) { return db.categories.get(id); }
export function getRootCategories() { return getChildren(''); }
export function getAllCategories() { return db.categories.toArray(); }
export function getChildren(parentId) {
  return db.categories.where('parentId').equals(parentId).sortBy('sortOrder');
}

// 从根到该分类的完整链路（面包屑用）
export async function getPath(id) {
  const chain = [];
  const seen = new Set(); // 防环：数据异常出现循环父子关系时不会死循环
  let cur = await db.categories.get(id);
  while (cur && !seen.has(cur.id)) {
    seen.add(cur.id);
    chain.unshift(cur);
    cur = cur.parentId ? await db.categories.get(cur.parentId) : null;
  }
  return chain;
}

// 全部后代分类 id（不含自身）
export async function getDescendantIds(id) {
  const out = [];
  const queue = [id];
  while (queue.length) {
    const kids = await db.categories.where('parentId').equals(queue.shift()).toArray();
    for (const k of kids) { out.push(k.id); queue.push(k.id); }
  }
  return out;
}

export async function renameCategory(id, name) {
  await db.categories.update(id, { name: String(name || '').trim() || '未命名分类', updatedAt: Date.now() });
  notify();
}

async function renumberCategories(parentId) {
  const sibs = await db.categories.where('parentId').equals(parentId).sortBy('sortOrder');
  await Promise.all(sibs.map((c, i) => (c.sortOrder !== i ? db.categories.update(c.id, { sortOrder: i }) : null)));
}

// 移动分类（拖拽排序 / 移到其他父分类），带防成环检查
export async function moveCategory(id, newParentId, newIndex) {
  await db.transaction('rw', db.categories, async () => {
    let p = newParentId;
    while (p) {
      if (p === id) throw new Error('不能把分类移动到它自己的子分类里');
      p = (await db.categories.get(p))?.parentId ?? null;
    }
    const cat = await db.categories.get(id);
    if (!cat) return;
    const oldParent = cat.parentId;
    const sibs = (await db.categories.where('parentId').equals(newParentId).sortBy('sortOrder'))
      .filter((c) => c.id !== id);
    const idx = Math.max(0, Math.min(newIndex, sibs.length));
    sibs.splice(idx, 0, cat);
    await Promise.all(sibs.map((c, i) => (
      (c.id === id || c.sortOrder !== i || c.parentId !== newParentId)
        ? db.categories.update(c.id, { sortOrder: i, parentId: newParentId, updatedAt: Date.now() })
        : null
    )));
    if (oldParent !== newParentId) await renumberCategories(oldParent);
  });
  notify();
}

// 找出所有「属于待删分类」的笔记（多分类笔记只算一次）
async function entriesInAnyOf(catIds) {
  const found = new Map();
  for (const cid of catIds) {
    const es = await db.entries.where('categoryIds').equals(cid).toArray();
    for (const e of es) if (!found.has(e.id)) found.set(e.id, e);
  }
  return [...found.values()];
}

// 删除前的统计（确认框显示用）：entries = 会被彻底删除的笔记数，keep = 还有其他分类、会保留的笔记数
export async function countCascade(id) {
  const catIds = [id, ...(await getDescendantIds(id))];
  const delSet = new Set(catIds);
  let entries = 0;
  let keep = 0;
  for (const e of await entriesInAnyOf(catIds)) {
    const remain = (e.categoryIds || []).filter((c) => !delSet.has(c));
    if (remain.length) keep++;
    else entries++;
  }
  return { categories: catIds.length, entries, keep };
}

// 删除分类及其全部子孙；笔记在别的分类还有的只去掉这个分类，一个分类都不剩的连同图片删除
export async function deleteCategory(id) {
  const cat = await db.categories.get(id);
  const catIds = [id, ...(await getDescendantIds(id))];
  const delSet = new Set(catIds);
  const deleteIds = [];
  const updateOps = [];
  for (const e of await entriesInAnyOf(catIds)) {
    const remain = (e.categoryIds || []).filter((c) => !delSet.has(c));
    if (remain.length) updateOps.push(() => db.entries.update(e.id, { categoryIds: remain, updatedAt: Date.now() }));
    else deleteIds.push(e.id);
  }
  await db.transaction('rw', db.categories, db.entries, db.images, async () => {
    await db.categories.bulkDelete(catIds);
    for (const op of updateOps) await op();
    await db.entries.bulkDelete(deleteIds);
    if (deleteIds.length) await db.images.where('entryId').anyOf(deleteIds).delete();
  });
  if (cat) await renumberCategories(cat.parentId || '');
  notify();
  return { categories: catIds.length, entries: deleteIds.length };
}

export async function getCategoryCounts(id) {
  const [cats, entries] = await Promise.all([
    db.categories.where('parentId').equals(id).count(),
    db.entries.where('categoryIds').equals(id).count(),
  ]);
  return { cats, entries };
}

// ---------- 笔记 ----------
// categoryIds 数组：第一个是主分类（首页/搜索显示它的路径）；兼容旧参数 categoryId
export async function createEntry({ name, ingredients = '', steps = '', notes = '', categoryIds = null, categoryId = null }) {
  const cats = (Array.isArray(categoryIds) && categoryIds.length) ? categoryIds
    : (categoryId ? [categoryId] : []);
  const primary = cats[0] || '';
  const siblings = primary ? await db.entries.where('categoryIds').equals(primary).sortBy('sortOrder') : [];
  const entry = {
    id: uid(), name: String(name || '').trim() || '未命名笔记',
    ingredients, steps, notes, categoryIds: cats,
    sortOrder: siblings.length, createdAt: Date.now(), updatedAt: Date.now(),
  };
  await db.entries.add(entry);
  notify();
  return entry;
}

export async function updateEntry(id, patch) {
  const next = { ...patch, updatedAt: Date.now() };
  if (patch.name !== undefined) next.name = String(patch.name || '').trim() || '未命名笔记';
  await db.entries.update(id, next);
  notify();
}

// 置顶/取消置顶笔记（首页置顶显示）
export async function setEntryPinned(id, pinned) {
  await db.entries.update(id, { pinned: pinned ? 1 : 0, updatedAt: Date.now() });
  notify();
}

export function getEntry(id) { return db.entries.get(id); }
export function getAllEntries() { return db.entries.toArray(); }
export function getEntries(categoryId) {
  return db.entries.where('categoryIds').equals(categoryId).sortBy('sortOrder');
}

export async function deleteEntry(id) {
  const entry = await db.entries.get(id);
  await db.transaction('rw', db.entries, db.images, async () => {
    await db.entries.delete(id);
    await db.images.where('entryId').equals(id).delete();
  });
  const primary = entry?.categoryIds?.[0] || entry?.categoryId;
  if (primary) await renumberEntries(primary);
  notify();
}

async function renumberEntries(categoryId) {
  const sibs = await db.entries.where('categoryIds').equals(categoryId).sortBy('sortOrder');
  await Promise.all(sibs.map((e, i) => (e.sortOrder !== i ? db.entries.update(e.id, { sortOrder: i }) : null)));
}

// ▲▼ 排序：把笔记在指定分类内移动到新位置（不改变所属分类）
export async function moveEntry(id, categoryId, newIndex) {
  await db.transaction('rw', db.entries, async () => {
    const e = await db.entries.get(id);
    if (!e) return;
    const sibs = (await db.entries.where('categoryIds').equals(categoryId).sortBy('sortOrder'))
      .filter((x) => x.id !== id);
    const idx = Math.max(0, Math.min(newIndex, sibs.length));
    sibs.splice(idx, 0, e);
    await Promise.all(sibs.map((x, i) => (x.sortOrder !== i ? db.entries.update(x.id, { sortOrder: i }) : null)));
  });
  notify();
}

// 「移动到…」：把笔记改到另一个分类（替换原来的全部所属分类），追加到末尾
export async function setEntryCategory(id, categoryId) {
  const e = await db.entries.get(id);
  if (!e) return;
  const sibs = await db.entries.where('categoryIds').equals(categoryId).sortBy('sortOrder');
  await db.entries.update(id, { categoryIds: [categoryId], sortOrder: sibs.length, updatedAt: Date.now() });
  notify();
}

// ---------- 图片 ----------
export async function addImage(entryId, { blob, width, height }) {
  const siblings = await db.images.where('entryId').equals(entryId).sortBy('sortOrder');
  const img = {
    id: uid(), entryId, data: blob, type: blob.type || 'image/jpeg',
    width, height, sortOrder: siblings.length, createdAt: Date.now(),
  };
  await db.images.add(img);
  notify();
  return img;
}

export function getImages(entryId) {
  return db.images.where('entryId').equals(entryId).sortBy('sortOrder');
}
export async function getFirstImage(entryId) {
  return (await getImages(entryId))[0] || null;
}
export function getAllImages() { return db.images.toArray(); }

export async function deleteImage(id) {
  const img = await db.images.get(id);
  await db.images.delete(id);
  if (img) await renumberImages(img.entryId);
  notify();
}

async function renumberImages(entryId) {
  const sibs = await db.images.where('entryId').equals(entryId).sortBy('sortOrder');
  await Promise.all(sibs.map((x, i) => (x.sortOrder !== i ? db.images.update(x.id, { sortOrder: i }) : null)));
}

export async function reorderImages(entryId, orderedIds) {
  await db.transaction('rw', db.images, async () => {
    for (let i = 0; i < orderedIds.length; i++) {
      await db.images.update(orderedIds[i], { sortOrder: i });
    }
  });
  notify();
}

// ---------- 其他 ----------
export async function getStats() {
  const [categories, entries, images] = await Promise.all([
    db.categories.count(), db.entries.count(), db.images.count(),
  ]);
  return { categories, entries, images };
}

// 备份导入：整体替换
export async function replaceAll({ cats, entries, images }) {
  await db.transaction('rw', db.categories, db.entries, db.images, async () => {
    await Promise.all([db.categories.clear(), db.entries.clear(), db.images.clear()]);
    if (cats.length) await db.categories.bulkAdd(cats);
    if (entries.length) await db.entries.bulkAdd(entries);
    if (images.length) {
      await db.images.bulkAdd(images.map((i) => ({
        id: i.id, entryId: i.entryId, data: i.blob, type: i.type,
        width: i.width, height: i.height, sortOrder: i.sortOrder, createdAt: i.createdAt,
      })));
    }
  });
  notify();
}

// ---------- 示例数据 ----------
function demoCanvas(color1) {
  const c = document.createElement('canvas');
  c.width = 640; c.height = 480;
  const x = c.getContext('2d');
  x.fillStyle = color1; x.fillRect(0, 0, 640, 480);
  x.fillStyle = 'rgba(255,255,255,0.08)';
  x.beginPath(); x.arc(540, 90, 120, 0, Math.PI * 2); x.fill();
  x.fillStyle = '#FFFFFF';
  x.beginPath();
  x.moveTo(200, 160); x.lineTo(440, 160); x.lineTo(410, 400);
  x.quadraticCurveTo(410, 440, 370, 440); x.lineTo(270, 440);
  x.quadraticCurveTo(230, 440, 230, 400);
  x.closePath(); x.fill();
  x.beginPath(); x.arc(470, 260, 55, -Math.PI / 2, Math.PI / 2);
  x.lineWidth = 22; x.strokeStyle = '#FFFFFF'; x.stroke();
  x.beginPath();
  x.strokeStyle = 'rgba(255,255,255,0.85)'; x.lineWidth = 12; x.lineCap = 'round';
  x.moveTo(280, 120); x.quadraticCurveTo(300, 80, 280, 40);
  x.moveTo(360, 120); x.quadraticCurveTo(340, 80, 360, 40);
  x.stroke();
  return c;
}

async function demoImage(entryId, color1) {
  const blob = await new Promise((r) => demoCanvas(color1).toBlob(r, 'image/jpeg', 0.9));
  await addImage(entryId, { blob, width: 640, height: 480 });
}

export async function seedDemo() {
  const hot = await createCategory({ name: '热饮咖啡' });
  const cold = await createCategory({ name: '冷饮咖啡' });
  const frappe = await createCategory({ name: '星冰乐' });
  const classic = await createCategory({ name: '经典热饮', parentId: hot.id });
  const special = await createCategory({ name: '特调热饮', parentId: hot.id });
  const iced = await createCategory({ name: '冰咖啡', parentId: cold.id });

  const e1 = await createEntry({
    name: '热拿铁', categoryIds: [classic.id],
    ingredients: '浓缩咖啡 1 shot（约 30ml）\n全脂牛奶 200ml',
    steps: '1. 牛奶倒入奶缸，打发至 60–65℃，奶泡细腻有光泽\n2. 杯中萃取 1 shot 浓缩咖啡\n3. 打发好的牛奶缓缓倒入杯中，先融合再拉花',
    notes: '喜欢清爽口感可把全脂奶换成燕麦奶；冰饮做法：加冰、牛奶不加热',
  });
  const e2 = await createEntry({
    name: '卡布奇诺', categoryIds: [classic.id],
    ingredients: '浓缩咖啡 1 shot\n牛奶 150ml\n可可粉少许',
    steps: '1. 牛奶打发至奶泡层较厚（约 1.5cm）\n2. 萃取浓缩咖啡\n3. 先倒牛奶，再盖上厚厚的奶泡\n4. 表面筛上少量可可粉',
    notes: '奶泡：咖啡：牛奶约为 1:1:1 是经典比例',
  });
  const e3 = await createEntry({
    name: '美式咖啡', categoryIds: [classic.id],
    ingredients: '浓缩咖啡 2 shot\n热水 300ml',
    steps: '1. 杯中加入 300ml 热水（约 85℃）\n2. 萃取 2 shot 浓缩咖啡直接落入水中',
    notes: '先水后咖啡能让油脂保留在表面；觉得苦可以减少一个 shot',
  });
  const e4 = await createEntry({
    name: '焦糖玛奇朵', categoryIds: [special.id],
    ingredients: '浓缩咖啡 1 shot\n牛奶 200ml\n香草糖浆 2 泵\n焦糖酱 适量',
    steps: '1. 杯底挤入香草糖浆，倒入打发好的牛奶\n2. 缓慢淋入浓缩咖啡形成分层\n3. 表面用焦糖酱画井字格',
    notes: '「玛奇朵」意为烙印，浓缩咖啡淋在奶泡上留下印记',
  });
  const e5 = await createEntry({
    name: '白摩卡', categoryIds: [special.id],
    ingredients: '浓缩咖啡 1 shot\n牛奶 200ml\n白巧克力酱 2 泵\n鲜奶油 适量',
    steps: '1. 白巧克力酱加热，与浓缩咖啡混合\n2. 倒入打发牛奶\n3. 顶部挤上鲜奶油',
    notes: '白摩卡不含可可粉，甜度更高',
  });
  const e6 = await createEntry({
    name: '冰美式', categoryIds: [iced.id],
    ingredients: '浓缩咖啡 2 shot\n冰块 满杯\n常温水 150ml',
    steps: '1. 杯中加满冰块\n2. 倒入常温水\n3. 萃取 2 shot 浓缩咖啡淋在冰块上',
    notes: '先用冰水再倒浓缩可以锁住香气',
  });
  const e7 = await createEntry({
    name: '冷萃咖啡', categoryIds: [iced.id],
    ingredients: '咖啡粉（中粗研磨）60g\n常温水 600ml',
    steps: '1. 咖啡粉与水按 1:10 混合\n2. 密封冷藏浸泡 12–16 小时\n3. 用滤纸或滤布袋过滤出咖啡液\n4. 按喜好加水或牛奶稀释',
    notes: '冷萃咖啡液冷藏可保存 3–4 天；口感顺滑、酸苦都低',
  });
  const e8 = await createEntry({
    name: '抹茶星冰乐', categoryIds: [frappe.id, cold.id], // 多分类示例：星冰乐 同时也在 冷饮咖啡
    ingredients: '抹茶粉 2 茶匙\n牛奶 150ml\n冰块 1 杯\n糖浆 2 泵\n鲜奶油 适量',
    steps: '1. 抹茶粉用少量热水搅匀\n2. 与牛奶、冰块、糖浆一起放入搅拌机打碎\n3. 倒入杯中，顶部挤鲜奶油',
    notes: '抹茶粉易结块，一定要先化开再打',
  });

  await demoImage(e1.id, '#1B5E3C');
  await demoImage(e6.id, '#12402A');
  await demoImage(e8.id, '#2D6A4F');
  notify();
}
