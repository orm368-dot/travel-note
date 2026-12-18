// 스티커 꾸미기: 내 스티커함(사진 스티커) + 기본 스티커(픽토그램)
// 붙인 스티커는 근처 쪽·날짜 칸(data-anchor)을 기준으로 위치를 저장해요.
// x, y(가운데), w 는 모두 그 칸 너비에 대한 비율이라 접었다 펼쳐도 같은 자리 근처에 붙어 있어요.
import { db, uid } from './db.js';
import { picto, PICTO, PICTO_LABEL } from './picto.js';
import { toast } from './ui.js';

const urlCache = new Map();
let library = null;

async function loadLibrary() {
  if (!library) library = (await db.all('stickers')).sort((a, b) => b.createdAt - a.createdAt);
  return library;
}
function stickerUrl(row) {
  if (!urlCache.has(row.id)) urlCache.set(row.id, URL.createObjectURL(row.blob));
  return urlCache.get(row.id);
}

/** 붙일 그림 (사진 스티커는 흰 테두리를 CSS로 둘러요) */
function artHtml(ref) {
  if (ref.startsWith('b:')) return picto(ref.slice(2), 100).replace('width="100" height="100"', 'width="100%" height="100%"');
  const row = library?.find((r) => r.id === ref.slice(2));
  return row ? `<img class="outline" src="${stickerUrl(row)}" alt="" draggable="false">` : '';
}

const HANDLES = `
  <button type="button" class="h h-del" data-h="del" aria-label="스티커 지우기"><svg aria-hidden="true" viewBox="0 0 24 24"><path d="M6 6l12 12M18 6L6 18"/></svg></button>
  <button type="button" class="h h-rot" data-h="rot" aria-label="스티커 돌리기 (끌어서 돌려요)"><svg aria-hidden="true" viewBox="0 0 24 24"><path d="M20 11a8 8 0 1 0-2.3 5.7"/><path d="M20 4v7h-7"/></svg></button>
  <button type="button" class="h h-size" data-h="size" aria-label="스티커 크기 조절 (끌어서 바꿔요)"><svg aria-hidden="true" viewBox="0 0 24 24"><path d="M14 4h6v6M10 20H4v-6M20 4l-7 7M4 20l7-7"/></svg></button>
  <button type="button" class="h h-layer" data-h="layer" aria-label="스티커 앞뒤 순서" aria-haspopup="menu"><svg aria-hidden="true" viewBox="0 0 24 24"><path d="M12 3l9 5-9 5-9-5z"/><path d="M3 13l9 5 9-5"/></svg></button>`;

function stkEl(s) {
  const el = document.createElement('div');
  el.className = 'stk';
  el.dataset.id = s.id;
  el.setAttribute('aria-hidden', 'true');
  el.innerHTML = `<div class="art">${artHtml(s.ref)}</div>`;
  place(el, s);
  return el;
}
function place(el, s) {
  el.style.setProperty('--x', s.x);
  el.style.setProperty('--y', s.y);
  el.style.setProperty('--w', s.w);
  el.style.setProperty('--r', `${s.rot}deg`);
  el.style.zIndex = 10 + s.z;
}
function layerOf(anchor) {
  let layer = anchor.querySelector(':scope > .stk-layer');
  if (!layer) {
    layer = document.createElement('div');
    layer.className = 'stk-layer';
    anchor.appendChild(layer);
  }
  return layer;
}

/** 화면에 붙인 스티커 그리기 */
export async function mountStickers(root, stickers = []) {
  if (stickers.some((s) => s.ref.startsWith('p:'))) await loadLibrary();
  root.querySelectorAll('.stk-layer').forEach((l) => l.remove());
  for (const s of stickers) {
    const anchor = root.querySelector(`[data-anchor="${s.anchor}"]`) || root.querySelector('[data-anchor]');
    if (anchor) layerOf(anchor).appendChild(stkEl(s));
  }
}

// ---------- 사진을 스티커로 ----------
async function importSticker(blob) {
  const bmp = await createImageBitmap(blob);
  const k = Math.min(1, 640 / Math.max(bmp.width, bmp.height));
  const w = Math.round(bmp.width * k), h = Math.round(bmp.height * k);
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  c.getContext('2d').drawImage(bmp, 0, 0, w, h);
  bmp.close?.();
  const png = await new Promise((res) => c.toBlob(res, 'image/png'));
  const row = { id: uid(), blob: png, w, h, createdAt: Date.now() };
  await db.put('stickers', row);
  (await loadLibrary()).unshift(row);
  return row;
}
const imageFiles = (list) => [...(list || [])].filter((f) => f.type.startsWith('image/'));

// ---------- 꾸미기 ----------
/**
 * @param root    화면 (data-anchor 칸들이 들어 있는 곳)
 * @param stickers 지금 붙어 있는 스티커 목록
 * @param onSave  바뀔 때마다 불러요 (목록을 넘겨요)
 * @param onDone  꾸미기를 끝낼 때
 */
export async function startDecorate(root, stickers, onSave, onDone) {
  await loadLibrary();
  const list = stickers.map((s) => ({ ...s }));
  let selected = null;
  let tab = library.length ? 'mine' : 'basic';
  let tidy = false;
  const save = () => onSave(list.map((s) => ({ ...s })));
  document.body.classList.add('decorating');

  // 위: 꾸미는 중 / 완료
  const bar = document.createElement('div');
  bar.className = 'deco-bar';
  bar.innerHTML = `<span class="deco-dot" aria-hidden="true"></span><span role="status">꾸미는 중</span><button type="button" class="btn" data-done>완료</button>`;
  // 아래: 내 스티커함
  const tray = document.createElement('section');
  tray.className = 'tray';
  tray.setAttribute('aria-label', '내 스티커함');
  document.body.append(bar, tray);

  function drawTray() {
    const mine = library.map((r) => `<li><button type="button" class="tile" data-add="p:${r.id}" aria-label="내 스티커 붙이기"><img class="outline" src="${stickerUrl(r)}" alt=""></button>${tidy ? `<button type="button" class="x" data-forget="${r.id}" aria-label="스티커함에서 빼기">×</button>` : ''}</li>`).join('');
    const basic = Object.keys(PICTO).map((k) => `<li><button type="button" class="tile" data-add="b:${k}" aria-label="${PICTO_LABEL[k]} 스티커 붙이기">${picto(k, 44)}</button></li>`).join('');
    tray.innerHTML = `<div class="grip" aria-hidden="true"></div>
      <div class="tray-head"><h2>내 스티커함</h2>
        <div role="tablist" aria-label="스티커 종류" class="tray-tabs">
          <button type="button" role="tab" aria-selected="${tab === 'mine'}" data-tab="mine">내 스티커 <span>${library.length}</span></button>
          <button type="button" role="tab" aria-selected="${tab === 'basic'}" data-tab="basic">기본 스티커 <span>${Object.keys(PICTO).length}</span></button>
        </div></div>
      <ul class="tiles" role="tabpanel">${tab === 'mine' ? `<li><label class="tile add"><svg aria-hidden="true" viewBox="0 0 24 24"><path d="M12 5v14M5 12h14"/></svg>갤러리<input type="file" accept="image/png,image/webp,image/*" multiple class="sr" data-file></label></li>${mine}` : basic}</ul>
      ${tab === 'mine' ? `<div class="tray-foot">
        <button type="button" class="btn line" data-paste><svg aria-hidden="true" viewBox="0 0 24 24"><rect x="6" y="4" width="12" height="17" rx="2"/><path d="M9 4V3h6v1M9 11h6M9 15h4"/></svg>붙여넣기</button>
        <div class="paste-zone" contenteditable="true" role="textbox" aria-label="여기를 길게 눌러 붙여넣기" data-ph="여기를 길게 눌러 붙여넣기"></div>
        ${library.length ? `<button type="button" class="btn ghost" data-tidy>${tidy ? '정리 끝' : '정리'}</button>` : ''}
      </div>
      <p class="tray-hint">갤러리에서 사진 속 대상을 길게 눌러 복사한 뒤 붙여넣어요. 화면을 나눠 끌어다 놓아도 돼요.</p>` : ''}`;
  }
  drawTray();

  // 스티커 선택 표시
  function select(id) {
    root.querySelectorAll('.stk.is-sel').forEach((el) => { el.classList.remove('is-sel'); el.querySelectorAll('.h, .layer-menu').forEach((h) => h.remove()); });
    selected = id ? list.find((s) => s.id === id) : null;
    if (!selected) return;
    const el = root.querySelector(`.stk[data-id="${id}"]`);
    if (!el) return;
    el.classList.add('is-sel');
    el.insertAdjacentHTML('beforeend', HANDLES);
  }

  // 화면 가운데(또는 놓은 곳)에 붙이기
  function anchorAt(cx, cy) {
    for (const el of document.elementsFromPoint(cx, cy)) {
      if (el.closest('.stk, .tray, .deco-bar')) continue;
      const a = el.closest('[data-anchor]');
      if (a && root.contains(a)) return a;
    }
    // 가장 가까운 칸
    let best = null, bd = Infinity;
    root.querySelectorAll('[data-anchor]').forEach((a) => {
      const r = a.getBoundingClientRect();
      const d = Math.hypot(Math.max(r.left - cx, 0, cx - r.right), Math.max(r.top - cy, 0, cy - r.bottom));
      if (d < bd) { bd = d; best = a; }
    });
    return best;
  }
  function addSticker(ref, cx, cy) {
    if (cx === undefined) {
      const trayTop = tray.getBoundingClientRect().top;
      cx = window.innerWidth / 2 - 20 + Math.random() * 40;
      cy = Math.max(90, trayTop / 2) + Math.random() * 30;
    }
    const a = anchorAt(cx, cy);
    if (!a) return;
    const r = a.getBoundingClientRect();
    const wPx = Math.min(110, window.innerWidth * 0.26);
    const s = {
      id: uid(), ref, anchor: a.dataset.anchor,
      x: (cx - r.left) / r.width, y: (cy - r.top) / r.width, w: wPx / r.width,
      rot: Math.round(Math.random() * 16 - 8), z: list.reduce((m, t) => Math.max(m, t.z), 0) + 1,
    };
    list.push(s);
    layerOf(a).appendChild(stkEl(s));
    select(s.id);
    save();
  }
  async function addFiles(files, cx, cy) {
    for (const f of files) {
      try {
        const row = await importSticker(f);
        tab = 'mine';
        addSticker(`p:${row.id}`, cx, cy);
      } catch (_) { toast('이 그림은 스티커로 만들 수 없어요'); }
    }
    drawTray();
  }

  // 끌어서 옮기기 / 돌리기 / 크기
  let drag = null;
  function onDown(e) {
    const el = e.target.closest('.stk');
    if (!el || !root.contains(el)) return;
    const h = e.target.closest('.h')?.dataset.h;
    if (h === 'del' || h === 'layer') return;
    const s = list.find((t) => t.id === el.dataset.id);
    if (!s) return;
    if (selected !== s) select(s.id);
    e.preventDefault();
    const a = el.closest('[data-anchor]').getBoundingClientRect();
    const box = el.getBoundingClientRect();
    const cx = box.left + box.width / 2, cy = box.top + box.height / 2;
    drag = { s, el, mode: h || 'move', sx: e.clientX, sy: e.clientY, x: s.x, y: s.y, w: s.w, rot: s.rot, aw: a.width, cx, cy,
      a0: Math.atan2(e.clientY - cy, e.clientX - cx), d0: Math.hypot(e.clientX - cx, e.clientY - cy) || 1, moved: false };
    el.setPointerCapture?.(e.pointerId);
  }
  function onMove(e) {
    if (!drag) return;
    const { s, el } = drag;
    const dx = e.clientX - drag.sx, dy = e.clientY - drag.sy;
    if (Math.hypot(dx, dy) > 3) drag.moved = true;
    if (drag.mode === 'move') { s.x = drag.x + dx / drag.aw; s.y = drag.y + dy / drag.aw; }
    else if (drag.mode === 'rot') { s.rot = Math.round(drag.rot + (Math.atan2(e.clientY - drag.cy, e.clientX - drag.cx) - drag.a0) * 180 / Math.PI); }
    else if (drag.mode === 'size') { s.w = Math.min(1.2, Math.max(0.08, drag.w * Math.hypot(e.clientX - drag.cx, e.clientY - drag.cy) / drag.d0)); }
    place(el, s);
  }
  function onUp() {
    if (!drag) return;
    const { s, el, mode, moved } = drag;
    drag = null;
    if (!moved) return;
    if (mode === 'move') {
      // 놓은 곳 아래의 칸으로 옮겨 붙여요
      const box = el.getBoundingClientRect();
      const cx = box.left + box.width / 2, cy = box.top + box.height / 2;
      const a = anchorAt(cx, cy);
      if (a && a.dataset.anchor !== s.anchor) {
        const old = el.closest('[data-anchor]').getBoundingClientRect();
        const r = a.getBoundingClientRect();
        s.w = (s.w * old.width) / r.width;
        s.anchor = a.dataset.anchor;
        s.x = (cx - r.left) / r.width; s.y = (cy - r.top) / r.width;
        layerOf(a).appendChild(el);
        place(el, s);
      }
    }
    save();
  }

  async function onClick(e) {
    const t = e.target;
    if (t.closest('[data-done]')) return stop();
    const add = t.closest('[data-add]');
    if (add) return addSticker(add.dataset.add);
    const tb = t.closest('[data-tab]');
    if (tb) { tab = tb.dataset.tab; tidy = false; return drawTray(); }
    if (t.closest('[data-tidy]')) { tidy = !tidy; return drawTray(); }
    const forget = t.closest('[data-forget]');
    if (forget) {
      const id = forget.dataset.forget;
      if (!confirm('이 스티커를 스티커함에서 뺄까요? 이미 붙인 곳에서도 사라져요.')) return;
      await db.del('stickers', id);
      library = library.filter((r) => r.id !== id);
      return drawTray();
    }
    if (t.closest('[data-paste]')) return pasteFromClipboard();
    const h = t.closest('.h');
    if (h && selected) {
      if (h.dataset.h === 'del') {
        list.splice(list.indexOf(selected), 1);
        root.querySelector(`.stk[data-id="${selected.id}"]`)?.remove();
        selected = null;
        save();
      } else if (h.dataset.h === 'layer') {
        const el = h.closest('.stk');
        if (el.querySelector('.layer-menu')) { el.querySelector('.layer-menu').remove(); h.setAttribute('aria-expanded', 'false'); return; }
        h.setAttribute('aria-expanded', 'true');
        el.insertAdjacentHTML('beforeend', `<div class="layer-menu" role="menu"><button type="button" role="menuitem" data-z="front">맨 앞으로</button><button type="button" role="menuitem" data-z="back">맨 뒤로</button></div>`);
      }
      return;
    }
    const z = t.closest('[data-z]');
    if (z && selected) {
      const zs = list.map((s) => s.z);
      selected.z = z.dataset.z === 'front' ? Math.max(...zs) + 1 : Math.min(...zs) - 1;
      const el = root.querySelector(`.stk[data-id="${selected.id}"]`);
      place(el, selected);
      el.querySelector('.layer-menu')?.remove();
      save();
      return;
    }
    if (t.closest('.tray, .deco-bar')) return;
    const st = t.closest('.stk');
    select(st ? st.dataset.id : null);
  }

  async function pasteFromClipboard() {
    try {
      const items = await navigator.clipboard.read();
      for (const it of items) {
        const type = it.types.find((ty) => ty.startsWith('image/'));
        if (type) { await addFiles([await it.getType(type)]); return; }
      }
      toast('복사한 그림이 없어요');
    } catch (_) {
      tray.querySelector('.paste-zone')?.focus();
      toast('아래 칸을 길게 눌러 붙여넣기 해주세요');
    }
  }
  function onPaste(e) {
    const files = imageFiles(e.clipboardData?.files);
    if (!files.length) return;
    e.preventDefault();
    addFiles(files);
    const z = tray.querySelector('.paste-zone');
    if (z) z.textContent = '';
  }
  function onFile(e) {
    if (!e.target.matches('[data-file]')) return;
    addFiles(imageFiles(e.target.files));
  }
  function onDragOver(e) { if ([...(e.dataTransfer?.types || [])].includes('Files')) e.preventDefault(); }
  function onDrop(e) {
    const files = imageFiles(e.dataTransfer?.files);
    if (!files.length) return;
    e.preventDefault();
    addFiles(files, e.clientX, e.clientY);
  }
  function onKey(e) {
    if (!selected || e.target.closest('input, textarea, [contenteditable]')) return;
    if (e.key === 'Delete' || e.key === 'Backspace') { root.querySelector(`.stk[data-id="${selected.id}"] .h-del`)?.click(); }
    if (e.key === 'Escape') select(null);
  }

  root.addEventListener('pointerdown', onDown);
  window.addEventListener('pointermove', onMove);
  window.addEventListener('pointerup', onUp);
  window.addEventListener('pointercancel', onUp);
  document.addEventListener('click', onClick);
  window.addEventListener('paste', onPaste);
  tray.addEventListener('change', onFile);
  window.addEventListener('dragover', onDragOver);
  window.addEventListener('drop', onDrop);
  window.addEventListener('keydown', onKey);

  function stop() {
    select(null);
    root.removeEventListener('pointerdown', onDown);
    window.removeEventListener('pointermove', onMove);
    window.removeEventListener('pointerup', onUp);
    window.removeEventListener('pointercancel', onUp);
    document.removeEventListener('click', onClick);
    window.removeEventListener('paste', onPaste);
    window.removeEventListener('dragover', onDragOver);
    window.removeEventListener('drop', onDrop);
    window.removeEventListener('keydown', onKey);
    window.removeEventListener('hashchange', stop);
    bar.remove(); tray.remove();
    document.body.classList.remove('decorating');
    save();
    onDone?.();
  }
  window.addEventListener('hashchange', stop);
  return stop;
}
