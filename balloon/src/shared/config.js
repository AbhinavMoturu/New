/**
 * Shared configuration for the Balloon desktop app.
 * All API calls go through the Cloudflare Worker proxy.
 */

const config = {
  // Replace with your deployed Cloudflare Worker URL
  // Set to "" or leave as placeholder to use browser-only mode (no worker needed for STT/TTS)
  proxyBaseURL: "https://your-worker-name.your-subdomain.workers.dev",

  // Push-to-talk keyboard shortcut (Ctrl+Alt on Windows/Linux, Ctrl+Option on macOS)
  pushToTalkShortcut: "Ctrl+Alt",

  // Claude model selection
  defaultModel: "claude-sonnet-4-6",
  alternateModel: "claude-opus-4-6",

  // Speech-to-text provider: "assemblyai" (requires Worker) or "browser" (free, uses Web Speech API)
  speechToTextProvider: "browser",

  // Text-to-speech provider: "elevenlabs" (requires Worker) or "browser" (free, uses SpeechSynthesis API)
  textToSpeechProvider: "browser",

  // AssemblyAI streaming config (only used when speechToTextProvider is "assemblyai")
  assemblyAIWebSocketBaseURL: "wss://streaming.assemblyai.com/v3/ws",
  assemblyAITokenExpirySeconds: 480,

  // ElevenLabs TTS config (only used when textToSpeechProvider is "elevenlabs")
  elevenLabsModel: "eleven_flash_v2_5",

  // Audio recording settings
  audioSampleRate: 16000,
  audioChannels: 1,

  // Overlay animation settings
  cursorAnimationDurationMilliseconds: 600,
  overlayFadeOutDelayMilliseconds: 1000,

  // Screenshot capture settings
  screenshotFormat: "image/jpeg",
  screenshotQuality: 0.85,
};

module.exports = config;
