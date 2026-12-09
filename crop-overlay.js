(() => {
  const existing = document.getElementById('pagesnap-crop-host');
  if (existing) {
    existing.remove();
  }

  const host = document.createElement('div');
  host.id = 'pagesnap-crop-host';
  host.style.cssText = 'position:fixed;inset:0;width:100vw;height:100vh;z-index:2147483647;pointer-events:auto;';
  const shadow = host.attachShadow({ mode: 'open' });

  const style = document.createElement('style');
  style.textContent = `
    * { box-sizing: border-box; user-select: none; }
    .backdrop {
      position: fixed;
      inset: 0;
      cursor: crosshair;
      background: rgba(0, 0, 0, 0.42);
    }
    .backdrop.has-selection {
      background: transparent;
      cursor: default;
    }
    .hint {
      position: fixed;
      top: 16px;
      left: 50%;
      transform: translateX(-50%);
      padding: 8px 14px;
      border-radius: 999px;
      background: rgba(15, 23, 42, 0.92);
      color: #f8fafc;
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
      font-size: 13px;
      border: 1px solid rgba(56, 189, 248, 0.45);
      box-shadow: 0 8px 24px rgba(0, 0, 0, 0.35);
      pointer-events: none;
    }
    .selection {
      position: fixed;
      border: 2px solid #38bdf8;
      box-shadow: 0 0 0 99999px rgba(0, 0, 0, 0.48);
      cursor: move;
      display: none;
    }
    .dims {
      position: absolute;
      top: -28px;
      left: 0;
      padding: 3px 8px;
      border-radius: 5px;
      background: #0f172a;
      color: #38bdf8;
      font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
      font-size: 11px;
      font-weight: 600;
      white-space: nowrap;
      pointer-events: none;
      border: 1px solid #334155;
    }

    .edge {
      position: absolute;
      background: transparent;
    }
    .edge.n { top: -7px; left: 10px; right: 10px; height: 14px; cursor: ns-resize; }
    .edge.s { bottom: -7px; left: 10px; right: 10px; height: 14px; cursor: ns-resize; }
    .edge.w { left: -7px; top: 10px; bottom: 10px; width: 14px; cursor: ew-resize; }
    .edge.e { right: -7px; top: 10px; bottom: 10px; width: 14px; cursor: ew-resize; }

    .handle {
      position: absolute;
      width: 24px;
      height: 24px;
      display: flex;
      align-items: center;
      justify-content: center;
      background: transparent;
    }
    .handle::after {
      content: "";
      width: 10px;
      height: 10px;
      background: #ffffff;
      border: 2px solid #0284c7;
      border-radius: 2px;
      box-shadow: 0 1px 3px rgba(0, 0, 0, 0.35);
    }
    .handle.nw { top: -12px; left: -12px; cursor: nwse-resize; }
    .handle.n  { top: -12px; left: calc(50% - 12px); cursor: ns-resize; }
    .handle.ne { top: -12px; right: -12px; cursor: nesw-resize; }
    .handle.e  { top: calc(50% - 12px); right: -12px; cursor: ew-resize; }
    .handle.se { bottom: -12px; right: -12px; cursor: nwse-resize; }
    .handle.s  { bottom: -12px; left: calc(50% - 12px); cursor: ns-resize; }
    .handle.sw { bottom: -12px; left: -12px; cursor: nesw-resize; }
    .handle.w  { top: calc(50% - 12px); left: -12px; cursor: ew-resize; }

    .toolbar {
      position: fixed;
      display: none;
      align-items: center;
      gap: 6px;
      padding: 6px;
      border-radius: 10px;
      background: #0f172a;
      border: 1px solid #334155;
      box-shadow: 0 10px 28px rgba(0, 0, 0, 0.45);
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
    }
    .tb-btn {
      padding: 6px 11px;
      border-radius: 7px;
      border: 1px solid #334155;
      background: #1e293b;
      color: #f8fafc;
      font-size: 12px;
      font-weight: 600;
      cursor: pointer;
      white-space: nowrap;
    }
    .tb-btn:hover:not(:disabled) { background: #334155; }
    .tb-btn:disabled { opacity: 0.4; cursor: not-allowed; }
    .tb-btn.primary {
      background: #0284c7;
      border-color: #38bdf8;
    }
    .tb-btn.primary:hover:not(:disabled) { background: #0369a1; }
    .tb-btn.cancel { color: #fca5a5; }
  `;

  const backdrop = document.createElement('div');
  backdrop.className = 'backdrop';

  const hint = document.createElement('div');
  hint.className = 'hint';
  hint.textContent = 'Drag to select an area • Esc to cancel';

  const selection = document.createElement('div');
  selection.className = 'selection';

  const dims = document.createElement('div');
  dims.className = 'dims';
  selection.appendChild(dims);

  for (const dir of ['n', 's', 'e', 'w']) {
    const edge = document.createElement('div');
    edge.className = `edge ${dir}`;
    edge.dataset.dir = dir;
    selection.appendChild(edge);
  }

  for (const dir of ['nw', 'n', 'ne', 'e', 'se', 's', 'sw', 'w']) {
    const h = document.createElement('div');
    h.className = `handle ${dir}`;
    h.dataset.dir = dir;
    selection.appendChild(h);
  }

  const toolbar = document.createElement('div');
  toolbar.className = 'toolbar';
  toolbar.innerHTML = `
    <button type="button" class="tb-btn primary" data-mode="edit">Open in Editor</button>
    <button type="button" class="tb-btn" data-mode="download">Download PNG</button>
    <button type="button" class="tb-btn" data-mode="copy">Copy</button>
    <button type="button" class="tb-btn" data-mode="redraw" title="Clear and draw a new box">↻ Redraw</button>
    <button type="button" class="tb-btn" data-mode="undo" id="tb-undo" disabled title="Undo last adjustment (Ctrl+Z)">↩ Undo</button>
    <button type="button" class="tb-btn cancel" data-mode="cancel">Cancel</button>
  `;

  shadow.append(style, backdrop, hint, selection, toolbar);
  (document.body || document.documentElement).appendChild(host);

  const undoBtn = toolbar.querySelector('#tb-undo');
  let rect = { x: 0, y: 0, width: 0, height: 0 };
  const rectHistory = [];
  let interaction = null;
  let resizeDir = '';
  let startX = 0;
  let startY = 0;
  let origRect = null;

  function hasSelection() {
    return rect.width >= 4 && rect.height >= 4;
  }

  function clampRect(r) {
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const x = Math.max(0, Math.min(r.x, vw - 1));
    const y = Math.max(0, Math.min(r.y, vh - 1));
    const width = Math.max(4, Math.min(r.width, vw - x));
    const height = Math.max(4, Math.min(r.height, vh - y));
    return { x, y, width, height };
  }

  function render() {
    undoBtn.disabled = rectHistory.length === 0;

    if (!hasSelection()) {
      selection.style.display = 'none';
      toolbar.style.display = 'none';
      backdrop.classList.remove('has-selection');
      return;
    }

    backdrop.classList.add('has-selection');
    selection.style.display = 'block';
    selection.style.left = `${rect.x}px`;
    selection.style.top = `${rect.y}px`;
    selection.style.width = `${rect.width}px`;
    selection.style.height = `${rect.height}px`;

    const dpr = window.devicePixelRatio || 1;
    dims.textContent = `${Math.round(rect.width * dpr)} × ${Math.round(rect.height * dpr)} px`;

    if (rect.y < 34) {
      dims.style.top = '6px';
      dims.style.left = '6px';
    } else {
      dims.style.top = '-28px';
      dims.style.left = '0';
    }

    if (!interaction) {
      toolbar.style.display = 'flex';
      const tbRect = toolbar.getBoundingClientRect();
      let tbTop = rect.y + rect.height + 10;
      if (tbTop + tbRect.height > window.innerHeight - 8) {
        tbTop = Math.max(8, rect.y - tbRect.height - 10);
      }
      const tbLeft = Math.min(
        Math.max(8, rect.x + rect.width - tbRect.width),
        window.innerWidth - tbRect.width - 8
      );
      toolbar.style.top = `${tbTop}px`;
      toolbar.style.left = `${tbLeft}px`;
    } else {
      toolbar.style.display = 'none';
    }
  }

  function undoSelection() {
    if (rectHistory.length === 0) return;
    rect = rectHistory.pop();
    if (!hasSelection()) {
      hint.style.display = 'block';
    } else {
      hint.style.display = 'none';
    }
    render();
  }

  function resetSelectionForRedraw() {
    if (hasSelection()) {
      rectHistory.push({ ...rect });
    }
    rect = { x: 0, y: 0, width: 0, height: 0 };
    hint.textContent = 'Drag to draw a new crop area • Ctrl+Z to restore previous';
    hint.style.display = 'block';
    render();
  }

  function cleanup(notifyCancel = false) {
    window.removeEventListener('keydown', onKeyDown, true);
    window.removeEventListener('mousemove', onMouseMove, true);
    window.removeEventListener('mouseup', onMouseUp, true);
    host.remove();
    if (notifyCancel) {
      chrome.runtime.sendMessage({ action: 'CANCEL_CROP_OVERLAY' }).catch(() => {});
    }
  }

  function onKeyDown(e) {
    if (e.key === 'Escape') {
      e.preventDefault();
      cleanup(true);
    } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') {
      e.preventDefault();
      undoSelection();
    } else if ((e.key === 'Backspace' || e.key === 'Delete') && hasSelection()) {
      e.preventDefault();
      resetSelectionForRedraw();
    } else if (e.key === 'Enter' && hasSelection()) {
      e.preventDefault();
      triggerCapture('edit');
    }
  }

  backdrop.addEventListener('mousedown', (e) => {
    if (e.button !== 0) return;
    if (hasSelection()) return;

    e.preventDefault();
    interaction = 'draw';
    startX = e.clientX;
    startY = e.clientY;
    rect = { x: startX, y: startY, width: 0, height: 0 };
    hint.style.display = 'none';
    render();
  });

  selection.addEventListener('mousedown', (e) => {
    if (e.button !== 0) return;
    e.preventDefault();
    e.stopPropagation();
    rectHistory.push({ ...rect });
    startX = e.clientX;
    startY = e.clientY;
    origRect = { ...rect };
    if (e.target.dataset && e.target.dataset.dir) {
      interaction = 'resize';
      resizeDir = e.target.dataset.dir;
    } else {
      interaction = 'move';
    }
    render();
  });

  selection.addEventListener('dblclick', (e) => {
    e.preventDefault();
    if (hasSelection()) {
      triggerCapture('edit');
    }
  });

  function onMouseMove(e) {
    if (!interaction) return;
    const dx = e.clientX - startX;
    const dy = e.clientY - startY;

    if (interaction === 'draw') {
      const x = Math.min(startX, e.clientX);
      const y = Math.min(startY, e.clientY);
      const width = Math.abs(dx);
      const height = Math.abs(dy);
      rect = { x, y, width, height };
    } else if (interaction === 'move') {
      const vw = window.innerWidth;
      const vh = window.innerHeight;
      rect = {
        x: Math.max(0, Math.min(origRect.x + dx, vw - origRect.width)),
        y: Math.max(0, Math.min(origRect.y + dy, vh - origRect.height)),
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
      rect = clampRect({ x, y, width, height });
    }
    render();
  }

  function onMouseUp() {
    if (!interaction) return;
    interaction = null;
    if (!hasSelection()) {
      if (rectHistory.length > 0) {
        rect = rectHistory.pop();
      } else {
        rect = { x: 0, y: 0, width: 0, height: 0 };
        hint.style.display = 'block';
      }
    }
    render();
  }

  async function triggerCapture(mode) {
    if (mode === 'cancel') {
      cleanup(true);
      return;
    }
    if (mode === 'undo') {
      undoSelection();
      return;
    }
    if (mode === 'redraw') {
      resetSelectionForRedraw();
      return;
    }

    const captureRect = {
      x: rect.x,
      y: rect.y,
      width: rect.width,
      height: rect.height,
      viewportWidth: window.innerWidth,
      viewportHeight: window.innerHeight
    };

    try {
      host.style.display = 'none';
      await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));

      const res = await chrome.runtime.sendMessage({
        action: 'CAPTURE_CROP',
        rect: captureRect,
        dpr: window.devicePixelRatio || 1,
        mode
      });

      if (mode === 'copy' && res && res.dataUrl) {
        const resp = await fetch(res.dataUrl);
        const blob = await resp.blob();
        await navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })]);
      } else if (res && res.error) {
        alert('PageSnap: ' + res.error);
      }
    } catch (err) {
      alert('PageSnap crop failed: ' + (err && err.message ? err.message : err));
    } finally {
      cleanup(false);
    }
  }

  toolbar.addEventListener('click', (e) => {
    const btn = e.target.closest('button[data-mode]');
    if (!btn) return;
    triggerCapture(btn.dataset.mode);
  });

  window.addEventListener('keydown', onKeyDown, true);
  window.addEventListener('mousemove', onMouseMove, true);
  window.addEventListener('mouseup', onMouseUp, true);
})();
