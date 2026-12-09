// Background Service Worker (Manifest V3)
// Supports 2x Retina layout-safe capture via chrome.debugger (Chrome & Edge)
// and Native pixel-exact fallback via captureVisibleTab.
// No capture history is retained; temporary handoff data is cleared immediately.

const DB_NAME = 'PageSnapDB';
const STORE_NAME = 'captures';
const MIN_CAPTURE_INTERVAL_MS = 550;
const MAX_CANVAS_DIM = 32767;

let lastCaptureTime = 0;
const cropCaptureModes = new Map(); // tabId -> 'retina2x' | 'native'

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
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

async function saveCurrentCaptureForHandoff(blob, title) {
  const db = await openDB();
  const id = `cap_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readwrite');
    const store = tx.objectStore(STORE_NAME);
    store.clear();
    store.put({
      id,
      blob,
      title: title || 'Page'
    });
    tx.oncomplete = () => resolve(id);
    tx.onerror = () => reject(tx.error);
  });
}

async function throttledCaptureVisibleTab(windowId) {
  const now = Date.now();
  const elapsed = now - lastCaptureTime;
  if (elapsed < MIN_CAPTURE_INTERVAL_MS) {
    await sleep(MIN_CAPTURE_INTERVAL_MS - elapsed);
  }

  for (let attempt = 0; attempt < 4; attempt++) {
    try {
      lastCaptureTime = Date.now();
      return await chrome.tabs.captureVisibleTab(windowId, { format: 'png' });
    } catch (err) {
      const msg = String(err && err.message ? err.message : err);
      if (msg.includes('MAX_CAPTURE_VISIBLE_TAB_CALLS_PER_SECOND') && attempt < 3) {
        await sleep(600 * (attempt + 1));
        continue;
      }
      throw err;
    }
  }
}

async function dataUrlToBitmap(dataUrl) {
  const resp = await fetch(dataUrl);
  const blob = await resp.blob();
  return await createImageBitmap(blob);
}

function base64ToBlob(base64, mime = 'image/png') {
  const bin = atob(base64);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) {
    bytes[i] = bin.charCodeAt(i);
  }
  return new Blob([bytes], { type: mime });
}

function blobToDataUrl(blob) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () => resolve(reader.result);
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(blob);
  });
}

function sanitizeFilename(name) {
  return (name || 'Page')
    .replace(/[\\/:*?"<>|\x00-\x1F]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 100) || 'Page';
}

async function openEditorWithBlob(blob, title) {
  const id = await saveCurrentCaptureForHandoff(blob, title);
  await chrome.tabs.create({
    url: chrome.runtime.getURL(`editor.html?id=${encodeURIComponent(id)}`)
  });
}

function getPageMetrics() {
  const docEl = document.documentElement;
  const body = document.body;
  const scrollWidth = Math.max(
    docEl.scrollWidth,
    body ? body.scrollWidth : 0,
    docEl.clientWidth
  );
  const scrollHeight = Math.max(
    docEl.scrollHeight,
    body ? body.scrollHeight : 0,
    docEl.clientHeight
  );
  return {
    scrollWidth,
    scrollHeight,
    viewportWidth: window.innerWidth,
    viewportHeight: window.innerHeight,
    dpr: window.devicePixelRatio || 1,
    origX: window.scrollX,
    origY: window.scrollY,
    origScrollBehavior: docEl.style.scrollBehavior || ''
  };
}

// --- CDP (chrome.debugger) 2x Retina Capture (Zero Layout Shift, No Tiling) ---
async function captureWithDebugger(tabId, options) {
  const target = { tabId };
  await chrome.debugger.attach(target, '1.3');
  try {
    const [{ result: metrics }] = await chrome.scripting.executeScript({
      target: { tabId },
      func: getPageMetrics
    });

    const scaleFactor = Math.max(2, metrics.dpr || 1);
    const maxCssHeight = Math.floor(16384 / scaleFactor);

    if (options.fullPage) {
      // Size the emulated surface to the full document dimensions so Chromium
      // paints the entire page cleanly without compositor texture-wrap tiling.
      await chrome.debugger.sendCommand(target, 'Emulation.setDeviceMetricsOverride', {
        width: metrics.viewportWidth,
        height: Math.min(metrics.scrollHeight, maxCssHeight),
        deviceScaleFactor: scaleFactor,
        mobile: false
      });

      await sleep(180);

      const result = await chrome.debugger.sendCommand(target, 'Page.captureScreenshot', {
        format: 'png',
        fromSurface: true
      });
      return base64ToBlob(result.data, 'image/png');
    }

    await chrome.debugger.sendCommand(target, 'Emulation.setDeviceMetricsOverride', {
      width: metrics.viewportWidth,
      height: metrics.viewportHeight,
      deviceScaleFactor: scaleFactor,
      mobile: false
    });

    await sleep(120);

    const params = {
      format: 'png',
      fromSurface: true
    };

    if (options.clip) {
      params.clip = {
        x: options.clip.x,
        y: options.clip.y,
        width: options.clip.width,
        height: options.clip.height,
        scale: 1
      };
    }

    const result = await chrome.debugger.sendCommand(target, 'Page.captureScreenshot', params);
    return base64ToBlob(result.data, 'image/png');
  } finally {
    await chrome.debugger.sendCommand(target, 'Emulation.clearDeviceMetricsOverride').catch(() => {});
    await chrome.debugger.detach(target).catch(() => {});
  }
}

// --- Native Fallback Full-Page Scroll & Stitch ---
function preparePageForScroll() {
  document.documentElement.style.scrollBehavior = 'auto';
  window.__pageSnapHiddenFixed = [];
  window.__pageSnapHiddenSet = new WeakSet();
}

function scrollPageTo(x, y) {
  window.scrollTo(x, y);
  return {
    actualX: window.scrollX,
    actualY: window.scrollY
  };
}

function hideFixedAndSticky() {
  if (!Array.isArray(window.__pageSnapHiddenFixed)) {
    window.__pageSnapHiddenFixed = [];
  }
  if (!(window.__pageSnapHiddenSet instanceof WeakSet)) {
    window.__pageSnapHiddenSet = new WeakSet();
  }

  function scanRoot(root) {
    const all = root.querySelectorAll('*');
    for (const el of all) {
      if (el === document.documentElement || el === document.body) continue;
      if (el.shadowRoot) {
        scanRoot(el.shadowRoot);
      }
      if (window.__pageSnapHiddenSet.has(el)) continue;

      const style = window.getComputedStyle(el);
      if (style.position === 'fixed' || style.position === 'sticky') {
        window.__pageSnapHiddenSet.add(el);
        window.__pageSnapHiddenFixed.push({
          el,
          prevVisibility: el.style.getPropertyValue('visibility'),
          prevVisibilityPrio: el.style.getPropertyPriority('visibility'),
          prevOpacity: el.style.getPropertyValue('opacity'),
          prevOpacityPrio: el.style.getPropertyPriority('opacity')
        });
        el.style.setProperty('visibility', 'hidden', 'important');
        el.style.setProperty('opacity', '0', 'important');
      }
    }
  }

  scanRoot(document);
}

function restorePageAfterScroll(origX, origY, origScrollBehavior) {
  if (Array.isArray(window.__pageSnapHiddenFixed)) {
    for (const item of window.__pageSnapHiddenFixed) {
      if (item.prevVisibility) {
        item.el.style.setProperty('visibility', item.prevVisibility, item.prevVisibilityPrio);
      } else {
        item.el.style.removeProperty('visibility');
      }
      if (item.prevOpacity) {
        item.el.style.setProperty('opacity', item.prevOpacity, item.prevOpacityPrio);
      } else {
        item.el.style.removeProperty('opacity');
      }
    }
    delete window.__pageSnapHiddenFixed;
    delete window.__pageSnapHiddenSet;
  }
  window.scrollTo(origX, origY);
  document.documentElement.style.scrollBehavior = origScrollBehavior;
}

async function handleFullPageCapture(tabId, windowId, title, captureMode) {
  try {
    await chrome.action.setBadgeBackgroundColor({ color: '#0284c7', tabId });
    await chrome.action.setBadgeText({ text: '...', tabId });

    if (captureMode === 'retina2x') {
      const blob = await captureWithDebugger(tabId, { fullPage: true });
      await chrome.action.setBadgeText({ text: '', tabId });
      await openEditorWithBlob(blob, title);
      return { ok: true };
    }

    const [{ result: metrics }] = await chrome.scripting.executeScript({
      target: { tabId },
      func: getPageMetrics
    });

    await chrome.scripting.executeScript({
      target: { tabId },
      func: preparePageForScroll
    });

    const {
      scrollWidth,
      scrollHeight,
      viewportWidth,
      viewportHeight,
      dpr,
      origX,
      origY,
      origScrollBehavior
    } = metrics;

    const yPositions = [];
    for (let y = 0; y < scrollHeight; y += viewportHeight) {
      yPositions.push(y);
    }
    const xPositions = [];
    for (let x = 0; x < scrollWidth; x += viewportWidth) {
      xPositions.push(x);
    }

    const totalSteps = xPositions.length * yPositions.length;
    let step = 0;
    let canvas = null;
    let ctx = null;
    let scaleX = dpr;
    let scaleY = dpr;

    try {
      for (const y of yPositions) {
        for (const x of xPositions) {
          step++;
          const pct = Math.round((step / totalSteps) * 100);
          await chrome.action.setBadgeText({ text: `${pct}%`, tabId });
          chrome.runtime.sendMessage({
            action: 'CAPTURE_PROGRESS',
            text: `Capturing ${step} of ${totalSteps} (${pct}%)...`
          }).catch(() => {});

          const [{ result: pos }] = await chrome.scripting.executeScript({
            target: { tabId },
            func: scrollPageTo,
            args: [x, y]
          });

          await sleep(100);
          if (step > 1) {
            await chrome.scripting.executeScript({
              target: { tabId },
              func: hideFixedAndSticky
            });
            await sleep(60);
          }

          const dataUrl = await throttledCaptureVisibleTab(windowId);
          const bitmap = await dataUrlToBitmap(dataUrl);

          if (!canvas) {
            scaleX = bitmap.width / viewportWidth;
            scaleY = bitmap.height / viewportHeight;
            const canvasW = Math.min(Math.round(scrollWidth * scaleX), MAX_CANVAS_DIM);
            const canvasH = Math.min(Math.round(scrollHeight * scaleY), MAX_CANVAS_DIM);
            canvas = new OffscreenCanvas(canvasW, canvasH);
            ctx = canvas.getContext('2d');
            ctx.imageSmoothingEnabled = false;
          }

          const drawX = Math.round(pos.actualX * scaleX);
          const drawY = Math.round(pos.actualY * scaleY);
          if (drawX < canvas.width && drawY < canvas.height) {
            ctx.drawImage(bitmap, drawX, drawY);
          }
          bitmap.close();
        }
      }
    } finally {
      await chrome.scripting.executeScript({
        target: { tabId },
        func: restorePageAfterScroll,
        args: [origX, origY, origScrollBehavior]
      }).catch(() => {});
      await chrome.action.setBadgeText({ text: '', tabId });
    }

    const blob = await canvas.convertToBlob({ type: 'image/png' });
    await openEditorWithBlob(blob, title);
    return { ok: true };
  } catch (err) {
    await chrome.action.setBadgeText({ text: '', tabId }).catch(() => {});
    return { error: err.message || 'Full-page capture failed.' };
  }
}

async function handleVisibleCapture(tabId, windowId, title, captureMode) {
  try {
    let blob;
    if (captureMode === 'retina2x') {
      blob = await captureWithDebugger(tabId, { fullPage: false });
    } else {
      const dataUrl = await throttledCaptureVisibleTab(windowId);
      const resp = await fetch(dataUrl);
      blob = await resp.blob();
    }
    await openEditorWithBlob(blob, title);
    return { ok: true };
  } catch (err) {
    return { error: err.message || 'Visible capture failed.' };
  }
}

async function handleStartCropOverlay(tabId, captureMode) {
  try {
    cropCaptureModes.set(tabId, captureMode || 'retina2x');
    await chrome.scripting.executeScript({
      target: { tabId },
      files: ['crop-overlay.js']
    });
    return { ok: true };
  } catch (err) {
    cropCaptureModes.delete(tabId);
    return { error: err.message || 'Could not start crop overlay.' };
  }
}

async function handleCropCapture(sender, rect, mode) {
  const tab = sender.tab;
  try {
    if (!tab) throw new Error('Missing source tab.');
    const captureMode = cropCaptureModes.get(tab.id) || 'retina2x';
    cropCaptureModes.delete(tab.id);

    let blob;
    if (captureMode === 'retina2x') {
      blob = await captureWithDebugger(tab.id, {
        clip: {
          x: rect.x,
          y: rect.y,
          width: rect.width,
          height: rect.height
        }
      });
    } else {
      const dataUrl = await throttledCaptureVisibleTab(tab.windowId);
      const bitmap = await dataUrlToBitmap(dataUrl);

      const scaleX = bitmap.width / rect.viewportWidth;
      const scaleY = bitmap.height / rect.viewportHeight;

      const sx = Math.max(0, Math.round(rect.x * scaleX));
      const sy = Math.max(0, Math.round(rect.y * scaleY));
      const sw = Math.min(bitmap.width - sx, Math.max(1, Math.round(rect.width * scaleX)));
      const sh = Math.min(bitmap.height - sy, Math.max(1, Math.round(rect.height * scaleY)));

      const canvas = new OffscreenCanvas(sw, sh);
      const ctx = canvas.getContext('2d');
      ctx.imageSmoothingEnabled = false;
      ctx.drawImage(bitmap, sx, sy, sw, sh, 0, 0, sw, sh);
      bitmap.close();

      blob = await canvas.convertToBlob({ type: 'image/png' });
    }

    if (mode === 'download') {
      const croppedUrl = await blobToDataUrl(blob);
      const filename = `${sanitizeFilename(tab.title)} screenshot.png`;
      await chrome.downloads.download({
        url: croppedUrl,
        filename,
        saveAs: false
      });
      return { ok: true };
    }

    if (mode === 'copy') {
      const croppedUrl = await blobToDataUrl(blob);
      return { ok: true, dataUrl: croppedUrl };
    }

    await openEditorWithBlob(blob, tab.title || 'Page');
    return { ok: true };
  } catch (err) {
    return { error: err.message || 'Crop capture failed.' };
  }
}

chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  if (msg.action === 'CAPTURE_FULL_PAGE') {
    handleFullPageCapture(msg.tabId, msg.windowId, msg.title, msg.captureMode).then(sendResponse);
    return true;
  }
  if (msg.action === 'CAPTURE_VISIBLE') {
    handleVisibleCapture(msg.tabId, msg.windowId, msg.title, msg.captureMode).then(sendResponse);
    return true;
  }
  if (msg.action === 'START_CROP_OVERLAY') {
    handleStartCropOverlay(msg.tabId, msg.captureMode).then(sendResponse);
    return true;
  }
  if (msg.action === 'CAPTURE_CROP') {
    handleCropCapture(sender, msg.rect, msg.mode).then(sendResponse);
    return true;
  }
  if (msg.action === 'CANCEL_CROP_OVERLAY' && sender.tab && sender.tab.id) {
    cropCaptureModes.delete(sender.tab.id);
    sendResponse({ ok: true });
    return false;
  }
});
