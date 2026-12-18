const btnFullPage = document.getElementById('btn-fullpage');
const btnCrop = document.getElementById('btn-crop');
const btnVisible = document.getElementById('btn-visible');
const statusEl = document.getElementById('status');
const statusText = document.getElementById('status-text');
const errorBox = document.getElementById('error-box');
const scaleSelector = document.getElementById('scale-selector');

let captureMode = 'retina2x'; // 'retina2x' | 'native'

scaleSelector.addEventListener('click', (e) => {
  const btn = e.target.closest('.seg-btn');
  if (!btn) return;
  captureMode = btn.dataset.mode;
  for (const el of scaleSelector.querySelectorAll('.seg-btn')) {
    el.classList.toggle('active', el === btn);
  }
});

function setBusy(busy, message = 'Capturing...') {
  btnFullPage.disabled = busy;
  btnCrop.disabled = busy;
  btnVisible.disabled = busy;
  if (busy) {
    statusText.textContent = message;
    statusEl.classList.remove('hidden');
    errorBox.classList.add('hidden');
  } else {
    statusEl.classList.add('hidden');
  }
}

function showError(msg) {
  setBusy(false);
  errorBox.textContent = msg;
  errorBox.classList.remove('hidden');
}

function isAllowedFileAccess() {
  return new Promise((resolve) => {
    if (chrome.extension && chrome.extension.isAllowedFileSchemeAccess) {
      chrome.extension.isAllowedFileSchemeAccess(resolve);
    } else {
      resolve(false);
    }
  });
}

async function getActiveTab() {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  if (!tab || !tab.id) {
    throw new Error('No active tab found.');
  }
  const url = tab.url || '';

  if (
    url.startsWith('chrome://') ||
    url.startsWith('edge://') ||
    url.startsWith('about:') ||
    url.startsWith('chrome-extension://') ||
    url.startsWith('extension://') ||
    url.startsWith('devtools://') ||
    url.startsWith('https://chrome.google.com/webstore') ||
    url.startsWith('https://chromewebstore.google.com') ||
    url.startsWith('https://microsoftedge.microsoft.com/addons')
  ) {
    throw new Error(
      'Chrome and Edge block all extensions from capturing internal browser pages (chrome://, edge://, Web Store). Use DevTools (F12 → Ctrl+Shift+P → "Capture full size screenshot") or your OS screenshot tool instead.'
    );
  }

  if (url.startsWith('file://')) {
    const allowed = await isAllowedFileAccess();
    if (!allowed) {
      const isEdge = navigator.userAgent.includes('Edg/');
      const extPage = isEdge ? 'edge://extensions' : 'chrome://extensions';
      throw new Error(
        `To capture local files, open ${extPage}, click "Details" on PageSnap, and turn on "Allow access to file URLs".`
      );
    }
  }

  return tab;
}

btnFullPage.addEventListener('click', async () => {
  try {
    const tab = await getActiveTab();
    setBusy(true, 'Capturing full page...');
    const res = await chrome.runtime.sendMessage({
      action: 'CAPTURE_FULL_PAGE',
      tabId: tab.id,
      windowId: tab.windowId,
      title: tab.title || 'Page',
      captureMode
    });
    if (res && res.error) {
      showError(res.error);
    } else {
      window.close();
    }
  } catch (err) {
    showError(err.message || 'Failed to capture full page.');
  }
});

btnCrop.addEventListener('click', async () => {
  try {
    const tab = await getActiveTab();
    const res = await chrome.runtime.sendMessage({
      action: 'START_CROP_OVERLAY',
      tabId: tab.id,
      captureMode
    });
    if (res && res.error) {
      showError(res.error);
    } else {
      window.close();
    }
  } catch (err) {
    showError(err.message || 'Could not start crop overlay on this page.');
  }
});

btnVisible.addEventListener('click', async () => {
  try {
    const tab = await getActiveTab();
    setBusy(true, 'Capturing visible area...');
    const res = await chrome.runtime.sendMessage({
      action: 'CAPTURE_VISIBLE',
      tabId: tab.id,
      windowId: tab.windowId,
      title: tab.title || 'Page',
      captureMode
    });
    if (res && res.error) {
      showError(res.error);
    } else {
      window.close();
    }
  } catch (err) {
    showError(err.message || 'Failed to capture visible area.');
  }
});

chrome.runtime.onMessage.addListener((msg) => {
  if (msg.action === 'CAPTURE_PROGRESS' && msg.text) {
    statusText.textContent = msg.text;
  }
});
