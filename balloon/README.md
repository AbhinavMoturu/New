# Balloon (Windows/macOS/Linux)

A cross-platform AI assistant that lives in your system tray. Push-to-talk to ask questions about anything on your screen; Balloon sees your screen, responds with voice, and can point at UI elements.

## Quick Start (No API Keys Needed for Voice)

```bash
cd balloon
npm install
```

Edit `src/shared/config.js`:
- Set `proxyBaseURL` to your Cloudflare Worker URL (only needs `ANTHROPIC_API_KEY`)
- Leave `speechToTextProvider` as `"browser"` (free, built-in)
- Leave `textToSpeechProvider` as `"browser"` (free, built-in)

```bash
npm start
```

**That's it!** Hold Ctrl+Alt to talk. The only required API key is Anthropic (Claude) — speech recognition and text-to-speech use your browser's built-in capabilities for free.

## Features

- **System Tray App**: Lives in your taskbar/menu bar — no window clutter
- **Push-to-Talk** (Ctrl+Alt hold): Captures voice input with real-time transcription
- **Screenshot Vision**: Captures your screen and sends it to Claude for context
- **Streaming AI Responses**: Claude responds in real-time via SSE streaming
- **Text-to-Speech**: Responses spoken aloud (browser built-in or ElevenLabs)
- **Cursor Overlay**: A blue companion cursor can fly to and point at UI elements
- **Multi-Model Support**: Switch between Claude Sonnet and Opus
- **Zero-Cost Voice**: Works with free browser Speech APIs — no AssemblyAI or ElevenLabs keys needed

## Voice Provider Options

| Feature | Free (default) | Premium (optional) |
|---------|---------------|-------------------|
| Speech-to-Text | Browser Web Speech API | AssemblyAI streaming |
| Text-to-Speech | Browser SpeechSynthesis | ElevenLabs |
| Quality | Good | Excellent |
| Config value | `"browser"` | `"assemblyai"` / `"elevenlabs"` |
| API key needed? | No | Yes (via Worker) |

To upgrade to premium providers, change `speechToTextProvider` and/or `textToSpeechProvider` in `src/shared/config.js` and add the corresponding API keys to your Cloudflare Worker.

## Architecture

```
┌─────────────────────────────────────────────────────────────┐
│  Electron Main Process                                       │
│  ┌───────────┐  ┌──────────────┐  ┌─────────────────────┐  │
│  │ System    │  │ Global       │  │ Screenshot Capture   │  │
│  │ Tray      │  │ Hotkey       │  │ (desktopCapturer)    │  │
│  └───────────┘  └──────────────┘  └─────────────────────┘  │
└──────────────────────────┬──────────────────────────────────┘
                           │ IPC
┌──────────────────────────┼──────────────────────────────────┐
│  Panel Renderer          │                                   │
│  ┌───────────────┐  ┌────┴──────┐  ┌──────────────────────┐│
│  │ Voice Input   │  │ Claude    │  │ TTS Output           ││
│  │ (Browser or   │  │ Streaming │  │ (Browser or          ││
│  │  AssemblyAI)  │  │ SSE       │  │  ElevenLabs)         ││
│  └───────────────┘  └───────────┘  └──────────────────────┘│
└─────────────────────────────────────────────────────────────┘
┌─────────────────────────────────────────────────────────────┐
│  Overlay Renderer (transparent, click-through)               │
│  ┌──────────────┐  ┌──────────────┐  ┌─────────────────┐   │
│  │ Blue Cursor  │  │ Response     │  │ Waveform        │   │
│  │ Companion    │  │ Text Bubble  │  │ Animation       │   │
│  └──────────────┘  └──────────────┘  └─────────────────┘   │
└─────────────────────────────────────────────────────────────┘
                           │
                           ▼
┌─────────────────────────────────────────────────────────────┐
│  Cloudflare Worker Proxy (holds API keys)                    │
│  POST /chat              → Anthropic Claude API (required)   │
│  POST /tts               → ElevenLabs TTS API (optional)    │
│  POST /transcribe-token  → AssemblyAI Token API (optional)  │
└─────────────────────────────────────────────────────────────┘
```

## Prerequisites

- Node.js 18+ and npm
- A deployed Cloudflare Worker with at minimum `ANTHROPIC_API_KEY`

## Minimal Worker Setup (Claude Only)

If you just want the core experience with free browser voice:

```bash
cd worker
npm install
npx wrangler secret put ANTHROPIC_API_KEY
npx wrangler deploy
```

That's all you need. AssemblyAI and ElevenLabs keys are only required if you switch to premium providers in the config.

## Configuration

Edit `src/shared/config.js`:

| Setting | Default | Description |
|---------|---------|-------------|
| `proxyBaseURL` | (must set) | Your Cloudflare Worker URL |
| `speechToTextProvider` | `"browser"` | `"browser"` (free) or `"assemblyai"` (premium) |
| `textToSpeechProvider` | `"browser"` | `"browser"` (free) or `"elevenlabs"` (premium) |
| `pushToTalkShortcut` | `Ctrl+Alt` | Hold these keys to talk |
| `defaultModel` | `claude-sonnet-4-6` | Claude model for responses |

## How It Works

1. **Hold Ctrl+Alt** → Microphone starts recording, voice is transcribed in real-time
2. **Release keys** → Screenshot captured, transcript + image sent to Claude
3. **Claude responds** via SSE streaming through the Worker proxy
4. **Response is spoken** via browser SpeechSynthesis (or ElevenLabs if configured)
5. **If Claude references UI elements**, the blue cursor flies to point at them

## Build for Distribution

```bash
npm run build:win    # Windows .exe installer
npm run build:mac    # macOS .dmg
npm run build:linux  # Linux .AppImage
```

## Platform-Specific Notes

### Windows
- System tray icon appears in the notification area (bottom-right)
- Global hotkeys use `node-global-key-listener` for reliable Ctrl+Alt detection
- Overlay uses `setIgnoreMouseEvents(true)` for click-through transparency

### macOS
- Menu bar icon appears in the status bar (top-right)
- Dock icon is hidden (tray-only app)

### Linux
- System tray integration depends on desktop environment
- Works best with GNOME, KDE, or XFCE with system tray support

## Running Tests

```bash
npm test
```
