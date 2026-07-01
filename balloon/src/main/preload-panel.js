/**
 * Preload script for the panel renderer process.
 * Exposes a safe API to the renderer via contextBridge.
 */

const { contextBridge, ipcRenderer } = require("electron");

contextBridge.exposeInMainWorld("balloonAPI", {
  // Screenshot capture
  captureScreenshots: () => ipcRenderer.invoke("capture-screenshots"),

  // Get app config
  getConfig: () => ipcRenderer.invoke("get-config"),

  // Claude response forwarding
  sendClaudeResponseChunk: (accumulatedText) => ipcRenderer.send("claude-response:chunk", accumulatedText),
  sendClaudeResponsePoint: (pointData) => ipcRenderer.send("claude-response:point", pointData),
  sendClaudeResponseComplete: () => ipcRenderer.send("claude-response:complete"),

  // TTS state
  sendTTSStarted: () => ipcRenderer.send("tts:started"),
  sendTTSEnded: () => ipcRenderer.send("tts:ended"),

  // Model selection
  selectModel: (modelName) => ipcRenderer.send("model:select", modelName),

  // Event listeners
  onVoiceStateChange: (callback) => ipcRenderer.on("voice-state:listening", () => callback("listening")),
  onVoiceStateProcessing: (callback) => ipcRenderer.on("voice-state:processing", () => callback("processing")),
  onVoiceStateIdle: (callback) => ipcRenderer.on("voice-state:idle", () => callback("idle")),
  onModelUpdated: (callback) => ipcRenderer.on("model:updated", (event, model) => callback(model)),
});
