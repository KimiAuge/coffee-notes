// 新建/编辑笔记表单：文字字段 + 图片（拍照/相册/拖拽排序/删除）+ 分类选择
import { Sortable } from './vendor.js';
import * as db from './db.js';
import { navigate, render } from './router.js';
import { setHeader, setBack, setFab, toast, emptyState, esc, breadcrumbHtml, attachBreadcrumb } from './ui.js';
import { imgUrl, ingestFile, pickImageFiles, releaseUrl } from './images.js';
import { pickCategoriesDialog } from './category.js';

let form = null;
let pendingSeq = 0;

export async function renderEditEntry(main, { entryId = null, catId = null } = {}) {
  setHeader(entryId ? '编辑笔记' : '新建笔记', []);
  // 返回按钮 = 上一级：编辑页回到笔记详情，新建页回到所属分类（没选分类则回首页）
  setBack(true, entryId ? `#/entry/${entryId}` : (catId ? `#/cat/${catId}` : '#/'));
  setFab(null);

  const cats = await db.getAllCategories();
  if (!cats.length) {
    main.innerHTML = emptyState('还没有任何分类\n请先到首页创建分类，再添加笔记');
    return;
  }
  form = { entryId, entry: null, items: [], categoryIds: [], backHref: entryId ? `#/entry/${entryId}` : (catId ? `#/cat/${catId}` : '#/') };

  if (entryId) {
    const e = await db.getEntry(entryId);
    if (!e) {
      main.innerHTML = emptyState('笔记不存在或已被删除');
      return;
    }
    form.entry = e;
    // 兼容旧数据：还没有 categoryIds 字段的用旧 categoryId
    form.categoryIds = (Array.isArray(e.categoryIds) && e.categoryIds.length)
      ? [...e.categoryIds] : (e.categoryId ? [e.categoryId] : [cats[0].id]);
    const imgs = await db.getImages(entryId);
    form.items = imgs.map((img) => ({ kind: 'existing', key: img.id, img }));
  } else {
    form.entry = { name: '', ingredients: '', steps: '', notes: '' };
    form.categoryIds = catId ? [catId] : [cats[0].id];
  }
  renderForm();
}

function collectFields() {
  form.entry.name = document.getElementById('f-name').value;
  form.entry.ingredients = document.getElementById('f-ing').value;
  form.entry.steps = document.getElementById('f-steps').value;
  form.entry.notes = document.getElementById('f-notes').value;
}

async function renderForm() {
  const main = document.getElementById('app-main');
  const e = form.entry;
  const cats = await Promise.all(form.categoryIds.map((id) => db.getCategory(id)));
  const catNames = cats.filter(Boolean).map((c) => c.name);
  const catLabel = catNames.length ? catNames.join('、') : '未选择';
  const primary = form.categoryIds[0] || '';
  const path = primary ? await db.getPath(primary) : [];
  main.innerHTML = `
    ${breadcrumbHtml([
      { label: '首页', hash: '#/' },
      ...path.map((c) => ({ label: c.name, hash: `#/cat/${c.id}` })),
      { label: form.entryId ? `编辑：${e.name}` : '新建笔记' },
    ])}
    <div class="form">
      <div class="field">
        <label>名称</label>
        <input type="text" id="f-name" value="${esc(e.name)}" placeholder="例如：热拿铁">
      </div>
      <div class="field">
        <label>图片（点击 ✕ 删除，按住拖动调整顺序）</label>
        <div class="image-grid" id="img-grid">
          ${form.items.map((it) => `
            <div class="cell" data-key="${esc(it.key)}">
              <img src="${it.kind === 'existing' ? imgUrl(it.img) : it.url}" alt="">
              <button class="del" data-del="${esc(it.key)}" aria-label="删除图片">✕</button>
            </div>`).join('')}
          <button class="add" id="btn-shoot">📷<span>拍照</span></button>
          <button class="add" id="btn-gallery">🖼<span>相册</span></button>
        </div>
      </div>
      <div class="field">
        <label>配方用料</label>
        <textarea id="f-ing" placeholder="每行一种材料，例如：&#10;浓缩咖啡 1 shot&#10;全脂牛奶 200ml">${esc(e.ingredients)}</textarea>
      </div>
      <div class="field">
        <label>制作步骤</label>
        <textarea id="f-steps" placeholder="按顺序写步骤，每行一步">${esc(e.steps)}</textarea>
      </div>
      <div class="field">
        <label>备注</label>
        <textarea id="f-notes" placeholder="小技巧、注意事项、出处…">${esc(e.notes)}</textarea>
      </div>
      <div class="field">
        <label>所属分类（可多选）</label>
        <button class="picker" id="f-cat">
          <span>${esc(catLabel)}</span><span class="arrow">›</span>
        </button>
      </div>
    </div>
    <div class="detail-actions">
      <button class="btn ghost" id="btn-cancel">取消</button>
      <button class="btn primary" id="btn-save">保存</button>
    </div>`;

  // 图片删除
  main.querySelectorAll('[data-del]').forEach((b) => {
    b.onclick = () => {
      collectFields();
      const key = b.dataset.del;
      const idx = form.items.findIndex((it) => it.key === key);
      if (idx >= 0) {
        const it = form.items[idx];
        if (it.kind === 'pending') releaseUrl(it.url);
        form.items.splice(idx, 1);
      }
      renderForm();
    };
  });
  // 拍照 / 相册
  main.querySelector('#btn-shoot').onclick = async () => {
    await addImages(true);
    collectFields();
    renderForm();
  };
  main.querySelector('#btn-gallery').onclick = async () => {
    await addImages(false);
    collectFields();
    renderForm();
  };
  // 分类选择（多选，至少一个）
  main.querySelector('#f-cat').onclick = async () => {
    collectFields();
    const picked = await pickCategoriesDialog('选择所属分类', form.categoryIds);
    if (picked && picked.length) {
      form.categoryIds = picked;
      renderForm();
    }
  };
  // 图片拖拽排序
  const grid = main.querySelector('#img-grid');
  Sortable.create(grid, {
    filter: '.add',
    animation: 150,
    onEnd: () => {
      const keys = [...grid.querySelectorAll('[data-key]')].map((x) => x.dataset.key);
      form.items.sort((a, b) => keys.indexOf(a.key) - keys.indexOf(b.key));
    },
  });
  // 保存 / 取消（取消 = 返回上一级，与左上角返回按钮一致）
  main.querySelector('#btn-cancel').onclick = () => { location.hash = form.backHref; };
  main.querySelector('#btn-save').onclick = save;
  attachBreadcrumb(main);
  document.getElementById('f-name').addEventListener('keydown', (ev) => {
    if (ev.key === 'Enter') { ev.preventDefault(); save(); }
  });
}

async function addImages(capture) {
  const files = await pickImageFiles(capture);
  if (!files.length) return;
  toast(`正在处理 ${files.length} 张图片…`);
  for (const f of files) {
    const res = await ingestFile(f);
    const key = `p${++pendingSeq}`;
    const url = URL.createObjectURL(res.blob);
    form.items.push({ kind: 'pending', key, url, file: res });
  }
  toast('图片已加入，保存后生效');
}

async function save() {
  collectFields();
  if (!form.categoryIds.length) {
    toast('请至少选择一个所属分类');
    return;
  }
  const e = form.entry;
  let entryId;
  // 第一步：保存文字部分
  try {
    const patch = {
      name: e.name, ingredients: e.ingredients, steps: e.steps, notes: e.notes,
      categoryIds: form.categoryIds,
    };
    if (form.entryId) {
      // 主分类换了：追加到新主分类的末尾，避免沿用旧分类里的排序号
      const oldPrimary = (form.entry.categoryIds && form.entry.categoryIds[0]) || form.entry.categoryId || '';
      if (patch.categoryIds[0] !== oldPrimary) {
        patch.sortOrder = (await db.getEntries(patch.categoryIds[0])).length;
      }
      await db.updateEntry(form.entryId, patch);
      entryId = form.entryId;
      // 保存后读回校验：万一写入异常，立即明确提示，而不是静默丢失
      const verify = await db.getEntry(entryId);
      const expectedName = String(e.name || '').trim() || '未命名笔记';
      if (!verify || verify.name !== expectedName || verify.ingredients !== e.ingredients
        || verify.steps !== e.steps || verify.notes !== e.notes
        || JSON.stringify(verify.categoryIds) !== JSON.stringify(patch.categoryIds)) {
        throw new Error('保存校验未通过，请重试');
      }
    } else {
      const created = await db.createEntry({
        name: e.name, ingredients: e.ingredients, steps: e.steps, notes: e.notes,
        categoryIds: form.categoryIds,
      });
      entryId = created.id;
      form.entryId = created.id; // 图片保存失败后重试时，改为更新而不是重复新建
      const verify = await db.getEntry(entryId);
      const expectedName = String(e.name || '').trim() || '未命名笔记';
      if (!verify || verify.name !== expectedName || verify.steps !== e.steps) {
        throw new Error('保存校验未通过，请重试');
      }
    }
  } catch (err) {
    toast('保存失败：' + (err.message || err));
    return;
  }
  // 第二步：保存图片部分（出错单独提示，不吞掉原因）
  try {
    await saveImages(form, entryId);
  } catch (err) {
    toast('图片保存失败：' + (err.message || err) + '（文字已保存，可调整图片后再点保存）');
    return;
  }
  // 全部成功：释放预览用的临时地址
  for (const it of form.items.filter((x) => x.kind === 'pending')) releaseUrl(it.url);
  toast('已保存');
  navigate(`#/entry/${entryId}`);
  render(); // 双保险：个别设备上同页跳转不触发重绘时，也保证立即显示最新内容
}

// 保存图片（独立成函数，便于自动化测试）：加新图 → 删被移除的旧图 → 重排 → 数量校验
export async function saveImages(form, entryId) {
  const newImgs = [];
  for (const it of form.items.filter((x) => x.kind === 'pending')) {
    if (it.savedId) { newImgs.push(it.savedId); continue; } // 上次已存过：重试不再重复添加
    if (!it.file || !it.file.blob) throw new Error('图片数据异常，请删掉该图片重新添加');
    const img = await db.addImage(entryId, {
      blob: it.file.blob, width: it.file.width, height: it.file.height,
    });
    it.savedId = img.id; // 记录已存：保存失败重试时改为直接使用，不重复入库
    newImgs.push(img.id);
  }
  // 清除被用户移除的旧图（刚添加的新图不在清除范围内，不能误删）
  const newIds = new Set(newImgs);
  const existingIds = new Set(form.items.filter((x) => x.kind === 'existing').map((x) => x.img.id));
  const stored = await db.getImages(entryId);
  for (const s of stored) {
    if (!existingIds.has(s.id) && !newIds.has(s.id)) await db.deleteImage(s.id);
  }
  // 按当前顺序重排（含新图）
  const ordered = form.items.map((it) => {
    if (it.kind === 'existing') return it.img.id;
    return it.savedId;
  });
  await db.reorderImages(entryId, ordered);
  // 图片读回校验：数量必须一致
  const afterImgs = await db.getImages(entryId);
  if (afterImgs.length !== ordered.length) throw new Error('图片数量校验不一致，请重试');
}
