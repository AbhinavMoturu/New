/**
 * Preload script for the overlay renderer process.
 * Exposes a safe API for cursor animations and response display.
 */

const { contextBridge, ipcRenderer } = require("electron");

contextBridge.exposeInMainWorld("overlayAPI", {
  // Push-to-talk events
  onPushToTalkStart: (callback) => ipcRenderer.on("push-to-talk:start", () => callback()),
  onPushToTalkStop: (callback) => ipcRenderer.on("push-to-talk:stop", () => callback()),

  // Response display
  onResponseUpdate: (callback) => ipcRenderer.on("response:update", (event, text) => callback(text)),
  onResponseComplete: (callback) => ipcRenderer.on("response:complete", () => callback()),

  // Cursor pointing
  onPointAt: (callback) => ipcRenderer.on("cursor:point-at", (event, pointData) => callback(pointData)),

  // TTS state (for waveform display)
  onTTSPlaying: (callback) => ipcRenderer.on("tts:playing", () => callback()),
  onTTSStopped: (callback) => ipcRenderer.on("tts:stopped", () => callback()),

  // Request overlay hide after fade-out completes
  requestHide: () => ipcRenderer.send("overlay:hide"),
});
