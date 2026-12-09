const DB_NAME = 'PageSnapDB';
const STORE_NAME = 'captures';

const canvas = document.getElementById('canvas');
const ctx = canvas.getContext('2d');
const stage = document.getElementById('stage');
const docTitleEl = document.getElementById('doc-title');
const imgDimsEl = document.getElementById('img-dims');
const emptyState = document.getElementById('empty-state');
const toastEl = document.getElementById('toast');

const btnCropMode = document.getElementById('btn-crop-mode');
const btnApplyCrop = document.getElementById('btn-apply-crop');
const btnRedrawCrop = document.getElementById('btn-redraw-crop');
const btnCancelCrop = document.getElementById('btn-cancel-crop');
const btnUndo = document.getElementById('btn-undo');
const btnZoom = document.getElementById('btn-zoom');
const btnCopy = document.getElementById('btn-copy');
const btnDownloadPng = document.getElementById('btn-download-png');
const btnDownloadJpg = document.getElementById('btn-download-jpg');
const cropBox = document.getElementById('crop-box');
const cropDims = document.getElementById('crop-dims');

let currentTitle = 'Page';
let isCropping = false;
let interaction = null; // 'draw' | 'move' | 'resize'
let resizeDir = '';
let startX = 0;
let startY = 0;
let origRect = null;
let selRect = null;
const undoStack = [];

function showToast(msg) {
  toastEl.textContent = msg;
  toastEl.classList.remove('hidden');
  clearTimeout(showToast._timer);
  showToast._timer = setTimeout(() => toastEl.classList.add('hidden'), 2400);
}

function updateUndoButton() {
  btnUndo.disabled = undoStack.length === 0;
}

function hasSelection() {
  return Boolean(selRect && selRect.width >= 4 && selRect.height >= 4);
}

function openDB() {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME, { keyPath: 'id' });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function consumeCapture(id) {
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readwrite');
    const store = tx.objectStore(STORE_NAME);
    const req = store.get(id);
    req.onsuccess = () => {
      const record = req.result;
      store.clear();
      resolve(record);
    };
    req.onerror = () => reject(req.error);
  });
}

function updateDimsLabel() {
  imgDimsEl.textContent = `${canvas.width} × ${canvas.height} px`;
}

function setCropMode(active) {
  isCropping = active;
  interaction = null;
  selRect = null;
  cropBox.classList.add('hidden');
  stage.classList.remove('has-selection');
  if (active) {
    stage.classList.add('cropping');
    btnCropMode.classList.add('hidden');
    btnApplyCrop.classList.remove('hidden');
    btnRedrawCrop.classList.remove('hidden');
    btnCancelCrop.classList.remove('hidden');
  } else {
    stage.classList.remove('cropping');
    btnCropMode.classList.remove('hidden');
    btnApplyCrop.classList.add('hidden');
    btnRedrawCrop.classList.add('hidden');
    btnCancelCrop.classList.add('hidden');
  }
}

function clampRect(r, maxW, maxH) {
  const x = Math.max(0, Math.min(r.x, maxW - 4));
  const y = Math.max(0, Math.min(r.y, maxH - 4));
  const width = Math.max(4, Math.min(r.width, maxW - x));
  const height = Math.max(4, Math.min(r.height, maxH - y));
  return { x, y, width, height };
}

function renderCropBox() {
  if (!hasSelection()) {
    cropBox.classList.add('hidden');
    stage.classList.remove('has-selection');
    return;
  }
  const rect = canvas.getBoundingClientRect();
  const scaleX = canvas.width / rect.width;
  const scaleY = canvas.height / rect.height;

  stage.classList.add('has-selection');
  cropBox.classList.remove('hidden');
  cropBox.style.left = `${selRect.x}px`;
  cropBox.style.top = `${selRect.y}px`;
  cropBox.style.width = `${selRect.width}px`;
  cropBox.style.height = `${selRect.height}px`;
  cropDims.textContent = `${Math.round(selRect.width * scaleX)} × ${Math.round(selRect.height * scaleY)} px`;
  cropDims.style.top = selRect.y < 28 ? '6px' : '-26px';
  cropDims.style.left = selRect.y < 28 ? '6px' : '0';
}

canvas.addEventListener('mousedown', (e) => {
  if (!isCropping || e.button !== 0) return;
  if (hasSelection()) return;

  const rect = canvas.getBoundingClientRect();
  interaction = 'draw';
  startX = Math.max(0, Math.min(e.clientX - rect.left, rect.width));
  startY = Math.max(0, Math.min(e.clientY - rect.top, rect.height));
  selRect = { x: startX, y: startY, width: 0, height: 0 };
  renderCropBox();
});

cropBox.addEventListener('mousedown', (e) => {
  if (!isCropping || e.button !== 0) return;
  e.preventDefault();
  e.stopPropagation();
  const rect = canvas.getBoundingClientRect();
  startX = Math.max(0, Math.min(e.clientX - rect.left, rect.width));
  startY = Math.max(0, Math.min(e.clientY - rect.top, rect.height));
  origRect = { ...selRect };
  if (e.target.dataset && e.target.dataset.dir) {
    interaction = 'resize';
    resizeDir = e.target.dataset.dir;
  } else {
    interaction = 'move';
  }
});

window.addEventListener('mousemove', (e) => {
  if (!interaction) return;
  const rect = canvas.getBoundingClientRect();
  const curX = Math.max(0, Math.min(e.clientX - rect.left, rect.width));
  const curY = Math.max(0, Math.min(e.clientY - rect.top, rect.height));
  const dx = curX - startX;
  const dy = curY - startY;

  if (interaction === 'draw') {
    selRect = {
      x: Math.min(startX, curX),
      y: Math.min(startY, curY),
      width: Math.abs(dx),
      height: Math.abs(dy)
    };
  } else if (interaction === 'move') {
    selRect = {
      x: Math.max(0, Math.min(origRect.x + dx, rect.width - origRect.width)),
      y: Math.max(0, Math.min(origRect.y + dy, rect.height - origRect.height)),
      width: origRect.width,
      height: origRect.height
    };
  } else if (interaction === 'resize') {
    let { x, y, width, height } = origRect;
    if (resizeDir.includes('e')) width = Math.max(10, origRect.width + dx);
    if (resizeDir.includes('s')) height = Math.max(10, origRect.height + dy);
    if (resizeDir.includes('w')) {
      const newX = Math.min(origRect.x + origRect.width - 10, origRect.x + dx);
      width = origRect.width + (origRect.x - newX);
      x = newX;
    }
    if (resizeDir.includes('n')) {
      const newY = Math.min(origRect.y + origRect.height - 10, origRect.y + dy);
      height = origRect.height + (origRect.y - newY);
      y = newY;
    }
    selRect = clampRect({ x, y, width, height }, rect.width, rect.height);
  }
  renderCropBox();
});

window.addEventListener('mouseup', () => {
  if (interaction) {
    interaction = null;
  }
});

function applyCrop() {
  if (!hasSelection()) {
    showToast('Drag on the image to select a crop area first.');
    return;
  }
  const rect = canvas.getBoundingClientRect();
  const scaleX = canvas.width / rect.width;
  const scaleY = canvas.height / rect.height;

  const sx = Math.max(0, Math.round(selRect.x * scaleX));
  const sy = Math.max(0, Math.round(selRect.y * scaleY));
  const sw = Math.min(canvas.width - sx, Math.max(1, Math.round(selRect.width * scaleX)));
  const sh = Math.min(canvas.height - sy, Math.max(1, Math.round(selRect.height * scaleY)));

  undoStack.push(ctx.getImageData(0, 0, canvas.width, canvas.height));
  updateUndoButton();

  const cropped = ctx.getImageData(sx, sy, sw, sh);
  canvas.width = sw;
  canvas.height = sh;
  ctx.putImageData(cropped, 0, 0);
  updateDimsLabel();
  setCropMode(false);
  showToast('Cropped! Click Undo (Ctrl+Z) to roll back.');
}

function undoCrop() {
  if (undoStack.length === 0) return;
  const prev = undoStack.pop();
  canvas.width = prev.width;
  canvas.height = prev.height;
  ctx.putImageData(prev, 0, 0);
  updateDimsLabel();
  updateUndoButton();
  setCropMode(false);
  showToast('Rolled back to previous image.');
}

function redrawSelection() {
  selRect = null;
  interaction = null;
  renderCropBox();
  showToast('Drag on the image to draw a new crop box.');
}

btnCropMode.addEventListener('click', () => setCropMode(true));
btnCancelCrop.addEventListener('click', () => setCropMode(false));
btnRedrawCrop.addEventListener('click', redrawSelection);
btnApplyCrop.addEventListener('click', applyCrop);
btnUndo.addEventListener('click', undoCrop);

window.addEventListener('keydown', (e) => {
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') {
    e.preventDefault();
    undoCrop();
  } else if (e.key === 'Enter' && isCropping && hasSelection()) {
    e.preventDefault();
    applyCrop();
  } else if ((e.key === 'Backspace' || e.key === 'Delete') && isCropping && hasSelection()) {
    e.preventDefault();
    redrawSelection();
  } else if (e.key === 'Escape' && isCropping) {
    e.preventDefault();
    setCropMode(false);
  }
});

btnZoom.addEventListener('click', () => {
  stage.classList.toggle('actual-size');
  setCropMode(false);
});

btnCopy.addEventListener('click', () => {
  canvas.toBlob(async (blob) => {
    try {
      await navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })]);
      showToast('Copied to clipboard!');
    } catch (err) {
      showToast('Clipboard copy failed: ' + err.message);
    }
  }, 'image/png');
});

function sanitizeFilename(name) {
  return (name || 'Page')
    .replace(/[\\/:*?"<>|\x00-\x1F]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 100) || 'Page';
}

function downloadImage(mime, ext) {
  canvas.toBlob((blob) => {
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${sanitizeFilename(currentTitle)} screenshot.${ext}`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }, mime, 0.92);
}

btnDownloadPng.addEventListener('click', () => downloadImage('image/png', 'png'));
btnDownloadJpg.addEventListener('click', () => downloadImage('image/jpeg', 'jpg'));

(async function init() {
  const params = new URLSearchParams(window.location.search);
  const id = params.get('id');
  if (!id) {
    emptyState.classList.remove('hidden');
    return;
  }
  const record = await consumeCapture(id);
  if (!record || !record.blob) {
    emptyState.classList.remove('hidden');
    return;
  }
  currentTitle = record.title || 'Page';
  docTitleEl.textContent = currentTitle;

  const bitmap = await createImageBitmap(record.blob);
  canvas.width = bitmap.width;
  canvas.height = bitmap.height;
  ctx.drawImage(bitmap, 0, 0);
  bitmap.close();
  updateDimsLabel();
  updateUndoButton();
})();
