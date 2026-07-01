/**
 * Main process entry point for Balloon Desktop.
 *
 * Manages the system tray, global push-to-talk shortcut, screenshot capture,
 * and coordinates communication between renderer processes (panel + overlay).
 */

const { app, BrowserWindow, Tray, Menu, globalShortcut, ipcMain, screen, desktopCapturer } = require("electron");
const path = require("path");
const config = require("../shared/config");

let tray = null;
let panelWindow = null;
let overlayWindow = null;
let isPushToTalkActive = false;

// Prevent multiple instances
const gotTheLock = app.requestSingleInstanceLock();
if (!gotTheLock) {
  app.quit();
}

app.on("ready", () => {
  createSystemTray();
  createPanelWindow();
  createOverlayWindow();
  registerGlobalShortcuts();
  setupIPCHandlers();
});

app.on("will-quit", () => {
  globalShortcut.unregisterAll();
});

// Hide dock icon on macOS (menu bar app behavior)
if (process.platform === "darwin") {
  app.dock.hide();
}

/**
 * Creates the system tray icon with a context menu.
 * The tray icon click toggles the companion panel.
 */
function createSystemTray() {
  const iconPath = path.join(__dirname, "..", "..", "assets", "tray-icon.png");
  tray = new Tray(iconPath);
  tray.setToolTip("Balloon - AI Companion");

  const contextMenu = Menu.buildFromTemplate([
    { label: "Show Panel", click: () => togglePanelWindow() },
    { type: "separator" },
    { label: "Quit Balloon", click: () => app.quit() },
  ]);

  tray.setContextMenu(contextMenu);
  tray.on("click", () => togglePanelWindow());
}

/**
 * Creates the companion panel window (dropdown from system tray).
 * This is a frameless, non-resizable window that shows voice controls,
 * model picker, and status information.
 */
function createPanelWindow() {
  panelWindow = new BrowserWindow({
    width: 320,
    height: 480,
    show: false,
    frame: false,
    resizable: false,
    skipTaskbar: true,
    alwaysOnTop: true,
    transparent: true,
    webPreferences: {
      nodeIntegration: false,
      contextIsolation: true,
      preload: path.join(__dirname, "preload-panel.js"),
    },
  });

  panelWindow.loadFile(path.join(__dirname, "..", "renderer", "panel.html"));

  panelWindow.on("blur", () => {
    panelWindow.hide();
  });
}

/**
 * Creates the full-screen transparent overlay window for the cursor companion.
 * This window is always on top, click-through, and spans all displays.
 */
function createOverlayWindow() {
  const primaryDisplay = screen.getPrimaryDisplay();
  const { width, height } = primaryDisplay.workAreaSize;

  overlayWindow = new BrowserWindow({
    width: width,
    height: height,
    x: 0,
    y: 0,
    show: false,
    frame: false,
    transparent: true,
    alwaysOnTop: true,
    skipTaskbar: true,
    focusable: false,
    hasShadow: false,
    webPreferences: {
      nodeIntegration: false,
      contextIsolation: true,
      preload: path.join(__dirname, "preload-overlay.js"),
    },
  });

  // Make the overlay window click-through so it doesn't interfere with user input
  overlayWindow.setIgnoreMouseEvents(true, { forward: true });
  overlayWindow.loadFile(path.join(__dirname, "..", "renderer", "overlay.html"));
}

/**
 * Registers the global push-to-talk shortcut.
 * On Windows/Linux: Ctrl+Alt (held)
 * On macOS: Ctrl+Option (held)
 */
function registerGlobalShortcuts() {
  // We use a polling approach for modifier-only shortcuts since Electron's
  // globalShortcut doesn't support modifier-only combinations well.
  // The node-global-key-listener package handles this at a lower level.
  const { GlobalKeyboardListener } = require("node-global-key-listener");
  const keyboardListener = new GlobalKeyboardListener();

  let controlPressed = false;
  let altPressed = false;

  keyboardListener.addListener((event) => {
    const isCtrl = event.name === "LEFT CTRL" || event.name === "RIGHT CTRL";
    const isAlt = event.name === "LEFT ALT" || event.name === "RIGHT ALT";

    if (event.state === "DOWN") {
      if (isCtrl) controlPressed = true;
      if (isAlt) altPressed = true;

      if (controlPressed && altPressed && !isPushToTalkActive) {
        startPushToTalk();
      }
    }

    if (event.state === "UP") {
      if (isCtrl) controlPressed = false;
      if (isAlt) altPressed = false;

      if (isPushToTalkActive && (!controlPressed || !altPressed)) {
        stopPushToTalk();
      }
    }
  });
}

/**
 * Starts the push-to-talk pipeline:
 * 1. Shows the overlay (transient mode)
 * 2. Begins microphone capture in the renderer
 * 3. Streams audio to AssemblyAI for transcription
 */
function startPushToTalk() {
  isPushToTalkActive = true;
  overlayWindow.show();
  overlayWindow.webContents.send("push-to-talk:start");
  panelWindow.webContents.send("voice-state:listening");
}

/**
 * Stops the push-to-talk pipeline:
 * 1. Stops microphone capture
 * 2. Finalizes the transcript
 * 3. Captures a screenshot
 * 4. Sends transcript + screenshot to Claude
 */
function stopPushToTalk() {
  isPushToTalkActive = false;
  overlayWindow.webContents.send("push-to-talk:stop");
  panelWindow.webContents.send("voice-state:processing");
}

/**
 * Toggles the panel window visibility, positioning it near the tray icon.
 */
function togglePanelWindow() {
  if (panelWindow.isVisible()) {
    panelWindow.hide();
  } else {
    positionPanelNearTray();
    panelWindow.show();
  }
}

/**
 * Positions the panel window near the system tray icon.
 * On Windows, the tray is at the bottom-right, so the panel appears above it.
 * On macOS, the tray is at the top-right, so the panel appears below it.
 */
function positionPanelNearTray() {
  const trayBounds = tray.getBounds();
  const panelBounds = panelWindow.getBounds();
  const primaryDisplay = screen.getPrimaryDisplay();
  const displayBounds = primaryDisplay.workArea;

  let panelX = Math.round(trayBounds.x + trayBounds.width / 2 - panelBounds.width / 2);
  let panelY;

  if (process.platform === "darwin") {
    // macOS: panel appears below the menu bar
    panelY = trayBounds.y + trayBounds.height + 4;
  } else {
    // Windows/Linux: panel appears above the taskbar
    panelY = trayBounds.y - panelBounds.height - 4;
  }

  // Clamp to screen bounds
  panelX = Math.max(displayBounds.x, Math.min(panelX, displayBounds.x + displayBounds.width - panelBounds.width));
  panelY = Math.max(displayBounds.y, Math.min(panelY, displayBounds.y + displayBounds.height - panelBounds.height));

  panelWindow.setPosition(panelX, panelY);
}

/**
 * Captures a screenshot of all displays and returns them as base64-encoded data.
 */
async function captureScreenshots() {
  const sources = await desktopCapturer.getSources({
    types: ["screen"],
    thumbnailSize: { width: 1920, height: 1080 },
  });

  const screenshots = sources.map((source, index) => ({
    data: source.thumbnail.toJPEG(85).toString("base64"),
    label: `Screen ${index + 1}`,
    mediaType: "image/jpeg",
  }));

  return screenshots;
}

/**
 * Sets up IPC handlers for communication between main and renderer processes.
 */
function setupIPCHandlers() {
  // Screenshot capture request from renderer
  ipcMain.handle("capture-screenshots", async () => {
    return await captureScreenshots();
  });

  // Forward Claude response text to overlay for display
  ipcMain.on("claude-response:chunk", (event, accumulatedText) => {
    if (overlayWindow) {
      overlayWindow.webContents.send("response:update", accumulatedText);
    }
  });

  // Forward pointing coordinates to overlay for cursor animation
  ipcMain.on("claude-response:point", (event, pointData) => {
    if (overlayWindow) {
      overlayWindow.webContents.send("cursor:point-at", pointData);
    }
  });

  // Response complete — schedule overlay fade-out
  ipcMain.on("claude-response:complete", () => {
    if (overlayWindow) {
      overlayWindow.webContents.send("response:complete");
    }
    if (panelWindow) {
      panelWindow.webContents.send("voice-state:idle");
    }
  });

  // TTS playback state
  ipcMain.on("tts:started", () => {
    if (overlayWindow) {
      overlayWindow.webContents.send("tts:playing");
    }
  });

  ipcMain.on("tts:ended", () => {
    if (overlayWindow) {
      overlayWindow.webContents.send("tts:stopped");
    }
  });

  // Hide overlay after fade-out
  ipcMain.on("overlay:hide", () => {
    if (overlayWindow) {
      overlayWindow.hide();
    }
  });

  // Model selection from panel
  ipcMain.on("model:select", (event, modelName) => {
    if (panelWindow) {
      panelWindow.webContents.send("model:updated", modelName);
    }
  });

  // Get current config
  ipcMain.handle("get-config", () => {
    return config;
  });
}
