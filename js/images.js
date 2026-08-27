// 图片处理：入库压缩、显示缓存、全屏缩放、拍照/相册选择
const urlCache = new Map();

export function imgUrl(img) {
  if (!img?.data) return null;
  if (!urlCache.has(img.id)) urlCache.set(img.id, URL.createObjectURL(img.data));
  return urlCache.get(img.id);
}

export function releaseUrl(id) {
  if (urlCache.has(id)) {
    URL.revokeObjectURL(urlCache.get(id));
    urlCache.delete(id);
  }
}

export function clearUrlCache() {
  for (const url of urlCache.values()) URL.revokeObjectURL(url);
  urlCache.clear();
}

// 读取并压缩：最长边 2048px，JPEG 0.85，自动修正拍照旋转
export async function ingestFile(file) {
  let bmp = null;
  try {
    bmp = await createImageBitmap(file, { imageOrientation: 'from-image' });
  } catch {
    try { bmp = await createImageBitmap(file); } catch { bmp = null; }
  }
  if (!bmp) return { blob: file, width: 0, height: 0 };
  const max = 2048;
  const scale = Math.min(1, max / Math.max(bmp.width, bmp.height));
  const w = Math.max(1, Math.round(bmp.width * scale));
  const h = Math.max(1, Math.round(bmp.height * scale));
  const canvas = document.createElement('canvas');
  canvas.width = w; canvas.height = h;
  canvas.getContext('2d').drawImage(bmp, 0, 0, w, h);
  bmp.close();
  const blob = await new Promise((r) => canvas.toBlob(r, 'image/jpeg', 0.85));
  return { blob, width: w, height: h };
}

// 选择图片文件（capture=true 调起拍照）
export function pickImageFiles(capture = false) {
  return new Promise((resolve) => {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = 'image/*';
    if (capture) input.setAttribute('capture', 'environment');
    else input.multiple = true;
    // 必须先挂到页面上再触发点击：个别安卓 WebView 对游离 input 的 click() 不弹选择框
    input.style.display = 'none';
    document.body.appendChild(input);
    const done = (files) => { input.remove(); resolve(files); };
    input.onchange = () => done([...input.files]);
    // 新版浏览器：用户取消会触发 cancel 事件
    input.addEventListener('cancel', () => done([]), { once: true });
    // 老设备兜底：窗口焦点恢复后仍未选择则视为取消
    window.addEventListener('focus', () => setTimeout(() => {
      if (input.isConnected && !input.files.length) done([]);
    }, 500), { once: true });
    input.click();
  });
}

// ---------- 全屏缩放查看 ----------
let zoomLayer = null;

export function openZoom(src) {
  closeZoom();
  zoomLayer = document.createElement('div');
  zoomLayer.className = 'zoom-layer';
  zoomLayer.innerHTML = `
    <img src="${src}" alt="">
    <button class="zoom-close" aria-label="关闭">✕</button>
    <div class="zoom-hint">双击放大 · 双指缩放 · 拖动查看</div>`;
  document.body.appendChild(zoomLayer);
  const img = zoomLayer.querySelector('img');

  let scale = 1, tx = 0, ty = 0;
  const apply = () => { img.style.transform = `translate(${tx}px, ${ty}px) scale(${scale})`; };

  // 双击放大/还原
  let lastTap = 0;
  img.addEventListener('click', () => {
    const now = Date.now();
    if (now - lastTap < 300) {
      scale = scale > 1 ? 1 : 2.5;
      if (scale === 1) { tx = 0; ty = 0; }
      apply();
    }
    lastTap = now;
  });

  // 单指拖动（放大后）
  let drag = null;
  img.addEventListener('pointerdown', (e) => {
    drag = { x: e.clientX, y: e.clientY, tx, ty };
    try { img.setPointerCapture(e.pointerId); } catch { /* 忽略 */ }
  });
  img.addEventListener('pointermove', (e) => {
    if (!drag) return;
    tx = drag.tx + e.clientX - drag.x;
    ty = drag.ty + e.clientY - drag.y;
    apply();
  });
  const endDrag = () => { drag = null; };
  img.addEventListener('pointerup', endDrag);
  img.addEventListener('pointercancel', endDrag);

  // 双指缩放
  const pts = new Map();
  let pinch = null;
  zoomLayer.addEventListener('pointerdown', (e) => {
    pts.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pts.size === 2) {
      const [a, b] = [...pts.values()];
      pinch = { d: Math.hypot(a.x - b.x, a.y - b.y), scale };
      drag = null;
    }
  });
  zoomLayer.addEventListener('pointermove', (e) => {
    if (!pts.has(e.pointerId)) return;
    pts.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pts.size === 2 && pinch) {
      const [a, b] = [...pts.values()];
      scale = Math.min(5, Math.max(1, pinch.scale * Math.hypot(a.x - b.x, a.y - b.y) / pinch.d));
      if (scale === 1) { tx = 0; ty = 0; }
      apply();
    }
  });
  const endPoint = (e) => { pts.delete(e.pointerId); if (pts.size < 2) pinch = null; };
  zoomLayer.addEventListener('pointerup', endPoint);
  zoomLayer.addEventListener('pointercancel', endPoint);

  zoomLayer.querySelector('.zoom-close').onclick = closeZoom;
  zoomLayer.addEventListener('click', (e) => { if (e.target === zoomLayer) closeZoom(); });
}

export function closeZoom() {
  if (zoomLayer) { zoomLayer.remove(); zoomLayer = null; }
}
