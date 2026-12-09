# PageSnap — Full Page & Crop

A lightweight **Manifest V3** browser extension for **Google Chrome** and **Microsoft Edge** to capture high-resolution full-page screenshots, visible viewports, or custom cropped regions directly from any webpage—with **zero capture history** stored.

## Features

* **2× Retina & Native Capture Modes**

  * **2× Retina (Default)**: Uses the Chrome DevTools Protocol (`chrome.debugger`) to capture crisp 2× pixel-density screenshots without changing your viewport width or triggering responsive layout shifts.

  * **Native**: Fast pixel-exact capture using `captureVisibleTab` with fixed/sticky header hiding during full-page scroll-and-stitch.

* **Full-Page Capture**: Captures the entire scrollable page in one shot (2× Retina) or via scroll-and-stitch (Native).

* **Interactive On-Page Cropping**:

  * Drag to select any region directly on the active webpage.

  * Fine-tune your selection with **8 corner/edge resize handles**, **full-border edge grab strips**, and drag-to-move.

  * Protected against accidental clicks outside the selection—use **Redraw** (`Delete`/`Backspace`) to start a new box or **Undo** (`Ctrl+Z` / `Cmd+Z`) to roll back adjustments.

  * Export directly to PNG, copy to clipboard, or open in the built-in editor.

* **Built-In Preview & Crop Editor**:

  * Crop further with resize/move handles and **Undo** (`Ctrl+Z` / `Cmd+Z`) rollback.

  * Export as **PNG** or **JPG** named `<Page Title> screenshot.png` / `.jpg`, or **Copy** to clipboard.

* **Privacy & Storage Hygiene**:

  * No capture history is saved. Temporary handoff data in IndexedDB is cleared immediately upon loading the editor, and all image data is freed from memory when the editor tab is closed.

## Installation (Load Unpacked)

1. Download or clone this repository (or unzip the release archive).

2. Open `chrome://extensions` (Chrome) or `edge://extensions` (Edge).

3. Enable **Developer mode** (top-right or left sidebar toggle).

4. Click **Load unpacked** and select the extension folder containing `manifest.json`.

## Project Structure

```
├── manifest.json       # Manifest V3 configuration & permissions
├── popup.html/css/js   # Extension popup UI (Resolution & capture actions)
├── background.js       # Service worker (CDP 2× Retina & Native capture/stitch)
├── crop-overlay.js     # Shadow DOM on-page crop selection & toolbar
├── editor.html/css/js  # Preview, crop, undo, clipboard copy & PNG/JPG export
└── icons/              # Extension icons (16x16, 48x48, 128x128)

```

## Permissions

* `activeTab` & `<all_urls>`: Access the active tab to inject the crop overlay and capture screenshots.

* `scripting`: Inject scroll helpers and the on-page crop overlay.

* `downloads`: Save exported screenshots directly to your Downloads folder.

* `debugger`: Enable layout-safe **2× Retina** capture via Chrome DevTools Protocol (`Emulation.setDeviceMetricsOverride` & `Page.captureScreenshot`).

## Contributing & License

Feel free to clone, fork, improve, and use this project as your own—customize it, build on top of it, or submit pull requests to make it even better.

Made by **Adnen** and **Gemini**.