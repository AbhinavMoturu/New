# Balloon (Windows/macOS/Linux)

A cross-platform AI assistant that lives in your system tray. Push-to-talk to ask questions about anything on your screen; Balloon sees your screen, responds with voice, and can point at UI elements.

## Features

- **System Tray App**: Lives in your taskbar/menu bar — no window clutter
- **Push-to-Talk** (Ctrl+Alt hold): Captures voice input with real-time transcription
- **Screenshot Vision**: Captures your screen and sends it to Claude for context
- **Streaming AI Responses**: Claude responds in real-time via SSE streaming
- **Text-to-Speech**: Responses are spoken aloud via ElevenLabs
- **Cursor Overlay**: A blue companion cursor can fly to and point at UI elements
- **Multi-Model Support**: Switch between Claude Sonnet and Opus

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
│  │ Microphone    │  │ Claude    │  │ ElevenLabs TTS       ││
│  │ + AssemblyAI  │  │ Streaming │  │ Playback             ││
│  │ Websocket     │  │ SSE       │  │                      ││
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
│  Cloudflare Worker Proxy (holds all API keys)                │
│  POST /chat          → Anthropic Claude API                  │
│  POST /tts           → ElevenLabs TTS API                    │
│  POST /transcribe-token → AssemblyAI Token API               │
└─────────────────────────────────────────────────────────────┘
```

## Prerequisites

- Node.js 18+ and npm
- A deployed Cloudflare Worker proxy (see `worker/` directory)

## Setup

```bash
cd balloon

# Install dependencies
npm install

# Configure your Worker URL
# Edit src/shared/config.js and set proxyBaseURL to your deployed worker URL

# Run in development
npm start
```

## Build for Distribution

```bash
# Windows installer (.exe)
npm run build:win

# macOS (.dmg)
npm run build:mac

# Linux (.AppImage)
npm run build:linux
```

## Configuration

Edit `src/shared/config.js` to configure:

| Setting | Default | Description |
|---------|---------|-------------|
| `proxyBaseURL` | (must set) | Your Cloudflare Worker URL |
| `pushToTalkShortcut` | `Ctrl+Alt` | Hold these keys to talk |
| `defaultModel` | `claude-sonnet-4-6` | Claude model for responses |

## How It Works

1. **Hold Ctrl+Alt** → Microphone starts recording
2. **Audio streams** to AssemblyAI for real-time transcription
3. **Release keys** → Screenshot captured, transcript + image sent to Claude
4. **Claude responds** via SSE streaming through the Worker proxy
5. **Response is spoken** via ElevenLabs TTS
6. **If Claude references UI elements**, the blue cursor flies to point at them

## Platform-Specific Notes

### Windows
- System tray icon appears in the notification area (bottom-right)
- Panel drops up from the tray icon
- Global hotkeys use `node-global-key-listener` for reliable Ctrl+Alt detection
- Overlay uses `setIgnoreMouseEvents(true)` for click-through transparency

### macOS
- Menu bar icon appears in the status bar (top-right)
- Panel drops down from the menu bar icon
- Dock icon is hidden (tray-only app)

### Linux
- System tray integration depends on desktop environment
- Works best with GNOME, KDE, or XFCE with system tray support

## Running Tests

```bash
npm test
```
