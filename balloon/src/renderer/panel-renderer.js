/**
 * Panel renderer script.
 * Handles the voice capture pipeline, Claude streaming, and TTS playback.
 * Communicates with the main process via the balloonAPI preload bridge.
 *
 * Supports two modes for speech-to-text and text-to-speech:
 * - "browser" (default, free): Uses Web Speech API and SpeechSynthesis — no API keys needed
 * - "assemblyai" / "elevenlabs": Uses cloud APIs via the Cloudflare Worker proxy
 */

const PROXY_BASE_URL_PLACEHOLDER = "https://your-worker-name.your-subdomain.workers.dev";

let currentVoiceState = "idle";
let conversationHistory = [];
let selectedModel = "claude-sonnet-4-6";
let mediaRecorder = null;
let audioChunks = [];
let assemblyAIWebSocket = null;
let currentTranscript = "";
let proxyBaseURL = PROXY_BASE_URL_PLACEHOLDER;
let speechToTextProvider = "browser";
let textToSpeechProvider = "browser";
let browserSpeechRecognition = null;

// DOM elements
const statusDot = document.getElementById("statusDot");
const statusText = document.getElementById("statusText");
const transcriptSection = document.getElementById("transcriptSection");
const emptyState = document.getElementById("emptyState");
const modelSelect = document.getElementById("modelSelect");

// Initialize config from main process
async function initializePanel() {
  const config = await window.balloonAPI.getConfig();
  proxyBaseURL = config.proxyBaseURL;
  selectedModel = config.defaultModel;
  speechToTextProvider = config.speechToTextProvider || "browser";
  textToSpeechProvider = config.textToSpeechProvider || "browser";
}

initializePanel();

// Model selection change
modelSelect.addEventListener("change", (event) => {
  selectedModel = event.target.value;
  window.balloonAPI.selectModel(selectedModel);
});

// Voice state listeners from main process
window.balloonAPI.onVoiceStateChange((state) => {
  if (state === "listening") {
    startMicrophoneCapture();
  }
});

window.balloonAPI.onVoiceStateProcessing((state) => {
  if (state === "processing") {
    stopMicrophoneCaptureAndProcess();
  }
});

window.balloonAPI.onVoiceStateIdle((state) => {
  updateVoiceStateUI("idle");
});

/**
 * Updates the panel UI to reflect the current voice state.
 */
function updateVoiceStateUI(state) {
  currentVoiceState = state;
  statusDot.className = "status-dot";

  switch (state) {
    case "idle":
      statusText.textContent = "Ready";
      break;
    case "listening":
      statusDot.classList.add("listening");
      statusText.textContent = "Listening...";
      break;
    case "processing":
      statusDot.classList.add("processing");
      statusText.textContent = "Thinking...";
      break;
    case "responding":
      statusDot.classList.add("processing");
      statusText.textContent = "Speaking...";
      break;
  }
}

// ─── Speech-to-Text ───────────────────────────────────────────────────────────

/**
 * Starts capturing audio from the user's microphone.
 * Uses either browser Web Speech API or AssemblyAI streaming depending on config.
 */
async function startMicrophoneCapture() {
  updateVoiceStateUI("listening");
  currentTranscript = "";

  if (speechToTextProvider === "browser") {
    startBrowserSpeechRecognition();
  } else {
    await startAssemblyAICapture();
  }
}

/**
 * Uses the browser's built-in Web Speech API for speech recognition.
 * Free, no API key required. Works in Chrome/Edge/Electron.
 */
function startBrowserSpeechRecognition() {
  const SpeechRecognitionConstructor = window.SpeechRecognition || window.webkitSpeechRecognition;

  if (!SpeechRecognitionConstructor) {
    console.error("Browser Speech Recognition not available");
    updateVoiceStateUI("idle");
    return;
  }

  browserSpeechRecognition = new SpeechRecognitionConstructor();
  browserSpeechRecognition.continuous = true;
  browserSpeechRecognition.interimResults = true;
  browserSpeechRecognition.lang = "en-US";

  browserSpeechRecognition.onresult = (speechRecognitionEvent) => {
    let interimTranscriptText = "";
    let finalTranscriptText = "";

    for (let resultIndex = 0; resultIndex < speechRecognitionEvent.results.length; resultIndex++) {
      const recognitionResult = speechRecognitionEvent.results[resultIndex];
      if (recognitionResult.isFinal) {
        finalTranscriptText += recognitionResult[0].transcript;
      } else {
        interimTranscriptText += recognitionResult[0].transcript;
      }
    }

    currentTranscript = finalTranscriptText || interimTranscriptText;
  };

  browserSpeechRecognition.onerror = (speechRecognitionError) => {
    console.error("Browser speech recognition error:", speechRecognitionError.error);
  };

  browserSpeechRecognition.start();
}

/**
 * Starts capturing audio with AssemblyAI streaming transcription.
 * Requires a deployed Cloudflare Worker with ASSEMBLYAI_API_KEY configured.
 */
async function startAssemblyAICapture() {
  audioChunks = [];

  try {
    const audioStream = await navigator.mediaDevices.getUserMedia({
      audio: {
        sampleRate: 16000,
        channelCount: 1,
        echoCancellation: true,
        noiseSuppression: true,
      },
    });

    const audioContext = new AudioContext({ sampleRate: 16000 });
    const sourceNode = audioContext.createMediaStreamSource(audioStream);
    const processorNode = audioContext.createScriptProcessor(4096, 1, 1);

    processorNode.onaudioprocess = (audioProcessingEvent) => {
      const inputData = audioProcessingEvent.inputBuffer.getChannelData(0);
      const pcm16Buffer = convertFloat32ToPCM16(inputData);
      audioChunks.push(pcm16Buffer);

      if (assemblyAIWebSocket && assemblyAIWebSocket.readyState === WebSocket.OPEN) {
        const base64Audio = arrayBufferToBase64(pcm16Buffer);
        assemblyAIWebSocket.send(JSON.stringify({ audio: base64Audio }));
      }
    };

    sourceNode.connect(processorNode);
    processorNode.connect(audioContext.destination);

    mediaRecorder = { audioStream, audioContext, sourceNode, processorNode };

    await connectToAssemblyAIStreaming();
  } catch (microphoneAccessError) {
    console.error("Microphone access failed:", microphoneAccessError);
    updateVoiceStateUI("idle");
  }
}

/**
 * Connects to AssemblyAI's streaming API via a temporary token
 * obtained from the Cloudflare Worker proxy.
 */
async function connectToAssemblyAIStreaming() {
  try {
    const tokenResponse = await fetch(`${proxyBaseURL}/transcribe-token`, {
      method: "POST",
    });
    const tokenData = await tokenResponse.json();
    const temporaryToken = tokenData.token;

    assemblyAIWebSocket = new WebSocket(
      `wss://streaming.assemblyai.com/v3/ws?token=${temporaryToken}&sample_rate=16000`
    );

    assemblyAIWebSocket.onmessage = (messageEvent) => {
      const transcriptionMessage = JSON.parse(messageEvent.data);
      if (transcriptionMessage.type === "transcript") {
        if (transcriptionMessage.text) {
          currentTranscript = transcriptionMessage.text;
        }
      }
    };

    assemblyAIWebSocket.onerror = (websocketError) => {
      console.error("AssemblyAI WebSocket error:", websocketError);
    };
  } catch (tokenFetchError) {
    console.error("Failed to get transcription token:", tokenFetchError);
  }
}

/**
 * Stops microphone capture, finalizes the transcript, captures screenshots,
 * and sends everything to Claude for a response.
 */
async function stopMicrophoneCaptureAndProcess() {
  updateVoiceStateUI("processing");

  if (speechToTextProvider === "browser") {
    // Stop browser speech recognition
    if (browserSpeechRecognition) {
      browserSpeechRecognition.stop();
      browserSpeechRecognition = null;
    }
  } else {
    // Stop AssemblyAI audio recording
    if (mediaRecorder) {
      mediaRecorder.processorNode.disconnect();
      mediaRecorder.sourceNode.disconnect();
      mediaRecorder.audioContext.close();
      mediaRecorder.audioStream.getTracks().forEach((track) => track.stop());
      mediaRecorder = null;
    }

    if (assemblyAIWebSocket) {
      assemblyAIWebSocket.send(JSON.stringify({ terminate_session: true }));
      assemblyAIWebSocket.close();
      assemblyAIWebSocket = null;
    }
  }

  // Wait a brief moment for final transcript to arrive
  await new Promise((resolve) => setTimeout(resolve, 300));

  const finalTranscript = currentTranscript.trim();
  if (!finalTranscript) {
    updateVoiceStateUI("idle");
    return;
  }

  // Add user message to transcript UI
  addTranscriptEntry("user", finalTranscript);

  // Capture screenshots via main process
  const screenshots = await window.balloonAPI.captureScreenshots();

  // Send to Claude with streaming
  await sendToClaudeStreaming(finalTranscript, screenshots);
}

// ─── Claude API ───────────────────────────────────────────────────────────────

/**
 * Sends the user's transcript and screenshots to Claude via the Cloudflare Worker
 * proxy, processes the streaming SSE response, and handles pointing tags and TTS.
 */
async function sendToClaudeStreaming(userTranscript, screenshots) {
  updateVoiceStateUI("responding");

  // Build the messages array with images
  const imageContent = screenshots.map((screenshot) => ({
    type: "image",
    source: {
      type: "base64",
      media_type: screenshot.mediaType,
      data: screenshot.data,
    },
  }));

  const userMessage = {
    role: "user",
    content: [
      ...imageContent,
      { type: "text", text: userTranscript },
    ],
  };

  conversationHistory.push(userMessage);

  const requestBody = {
    model: selectedModel,
    max_tokens: 4096,
    stream: true,
    system: buildSystemPrompt(),
    messages: conversationHistory,
  };

  try {
    const response = await fetch(`${proxyBaseURL}/chat`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(requestBody),
    });

    const reader = response.body.getReader();
    const decoder = new TextDecoder();
    let accumulatedResponseText = "";
    let sseBuffer = "";

    while (true) {
      const { done, value } = await reader.read();
      if (done) break;

      sseBuffer += decoder.decode(value, { stream: true });
      const sseLines = sseBuffer.split("\n");
      sseBuffer = sseLines.pop(); // Keep incomplete line in buffer

      for (const line of sseLines) {
        if (!line.startsWith("data: ")) continue;
        const jsonPayload = line.slice(6);
        if (jsonPayload === "[DONE]") continue;

        try {
          const sseEvent = JSON.parse(jsonPayload);
          if (
            sseEvent.type === "content_block_delta" &&
            sseEvent.delta?.type === "text_delta"
          ) {
            accumulatedResponseText += sseEvent.delta.text;
            window.balloonAPI.sendClaudeResponseChunk(accumulatedResponseText);

            // Check for [POINT:x,y:label:screenN] tags
            const pointMatches = accumulatedResponseText.match(
              /\[POINT:(\d+),(\d+):([^:]+):([^\]]+)\]/g
            );
            if (pointMatches) {
              const lastPointMatch = pointMatches[pointMatches.length - 1];
              const pointParsed = lastPointMatch.match(
                /\[POINT:(\d+),(\d+):([^:]+):([^\]]+)\]/
              );
              if (pointParsed) {
                window.balloonAPI.sendClaudeResponsePoint({
                  x: parseInt(pointParsed[1]),
                  y: parseInt(pointParsed[2]),
                  label: pointParsed[3],
                  screenLabel: pointParsed[4],
                });
              }
            }
          }
        } catch (parseError) {
          // Skip malformed SSE events
        }
      }
    }

    // Store assistant response in history
    conversationHistory.push({
      role: "assistant",
      content: [{ type: "text", text: accumulatedResponseText }],
    });

    // Strip POINT tags for display and TTS
    const displayText = accumulatedResponseText.replace(
      /\[POINT:\d+,\d+:[^\]]+\]/g,
      ""
    ).trim();

    addTranscriptEntry("assistant", displayText);

    // Play TTS
    await playTextToSpeech(displayText);

    window.balloonAPI.sendClaudeResponseComplete();
    updateVoiceStateUI("idle");
  } catch (claudeRequestError) {
    console.error("Claude streaming request failed:", claudeRequestError);
    updateVoiceStateUI("idle");
  }
}

// ─── Text-to-Speech ───────────────────────────────────────────────────────────

/**
 * Speaks the response text using either browser SpeechSynthesis (free) or
 * ElevenLabs via the Worker proxy, depending on config.
 */
async function playTextToSpeech(textToSpeak) {
  if (!textToSpeak) return;

  if (textToSpeechProvider === "browser") {
    await playBrowserTextToSpeech(textToSpeak);
  } else {
    await playElevenLabsTextToSpeech(textToSpeak);
  }
}

/**
 * Uses the browser's built-in SpeechSynthesis API for text-to-speech.
 * Free, no API key required. Works on all modern browsers/Electron.
 */
async function playBrowserTextToSpeech(textToSpeak) {
  return new Promise((resolve) => {
    if (!window.speechSynthesis) {
      console.error("Browser SpeechSynthesis not available");
      resolve();
      return;
    }

    window.balloonAPI.sendTTSStarted();

    const speechUtterance = new SpeechSynthesisUtterance(textToSpeak);
    speechUtterance.rate = 1.1;
    speechUtterance.pitch = 1.0;
    speechUtterance.volume = 1.0;

    // Try to pick a natural-sounding English voice
    const availableVoices = window.speechSynthesis.getVoices();
    const preferredVoice = availableVoices.find(
      (voice) => voice.lang.startsWith("en") && voice.name.includes("Natural")
    ) || availableVoices.find(
      (voice) => voice.lang.startsWith("en") && voice.localService
    ) || availableVoices.find(
      (voice) => voice.lang.startsWith("en")
    );

    if (preferredVoice) {
      speechUtterance.voice = preferredVoice;
    }

    speechUtterance.onend = () => {
      window.balloonAPI.sendTTSEnded();
      resolve();
    };

    speechUtterance.onerror = () => {
      window.balloonAPI.sendTTSEnded();
      resolve();
    };

    window.speechSynthesis.speak(speechUtterance);
  });
}

/**
 * Sends text to ElevenLabs TTS via the Cloudflare Worker proxy
 * and plays the resulting audio. Requires ELEVENLABS_API_KEY in the Worker.
 */
async function playElevenLabsTextToSpeech(textToSpeak) {
  try {
    window.balloonAPI.sendTTSStarted();

    const ttsResponse = await fetch(`${proxyBaseURL}/tts`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        text: textToSpeak,
        model_id: "eleven_flash_v2_5",
      }),
    });

    const audioBlob = await ttsResponse.blob();
    const audioURL = URL.createObjectURL(audioBlob);
    const audioPlayer = new Audio(audioURL);

    return new Promise((resolve) => {
      audioPlayer.onended = () => {
        window.balloonAPI.sendTTSEnded();
        URL.revokeObjectURL(audioURL);
        resolve();
      };
      audioPlayer.onerror = () => {
        window.balloonAPI.sendTTSEnded();
        URL.revokeObjectURL(audioURL);
        resolve();
      };
      audioPlayer.play();
    });
  } catch (ttsError) {
    console.error("TTS playback failed:", ttsError);
    window.balloonAPI.sendTTSEnded();
  }
}

// ─── Helpers ──────────────────────────────────────────────────────────────────

/**
 * Builds the system prompt instructing Claude how to respond.
 */
function buildSystemPrompt() {
  return `You are Balloon, a helpful AI assistant that lives next to the user's cursor. You can see their screen via screenshots. Keep responses concise and conversational — you're speaking out loud via text-to-speech.

When you want to point at something on screen, use [POINT:x,y:label:screenN] where x,y are pixel coordinates on the screenshot, label is a brief description of the element, and screenN identifies which screen (screen1, screen2, etc.).

Be friendly, helpful, and natural. You're having a voice conversation, so keep answers brief and spoken-language-friendly.`;
}

/**
 * Adds a transcript entry to the panel's conversation history display.
 */
function addTranscriptEntry(role, text) {
  if (emptyState) {
    emptyState.style.display = "none";
  }

  const entryElement = document.createElement("div");
  entryElement.className = `transcript-entry ${role}`;
  entryElement.textContent = text;
  transcriptSection.appendChild(entryElement);
  transcriptSection.scrollTop = transcriptSection.scrollHeight;
}

/**
 * Converts Float32Array audio samples to 16-bit PCM format.
 */
function convertFloat32ToPCM16(float32Array) {
  const pcm16Buffer = new Int16Array(float32Array.length);
  for (let sampleIndex = 0; sampleIndex < float32Array.length; sampleIndex++) {
    const clampedSample = Math.max(-1, Math.min(1, float32Array[sampleIndex]));
    pcm16Buffer[sampleIndex] = clampedSample < 0
      ? clampedSample * 0x8000
      : clampedSample * 0x7FFF;
  }
  return pcm16Buffer.buffer;
}

/**
 * Converts an ArrayBuffer to a base64-encoded string.
 */
function arrayBufferToBase64(arrayBuffer) {
  const byteArray = new Uint8Array(arrayBuffer);
  let binaryString = "";
  for (let byteIndex = 0; byteIndex < byteArray.length; byteIndex++) {
    binaryString += String.fromCharCode(byteArray[byteIndex]);
  }
  return btoa(binaryString);
}
