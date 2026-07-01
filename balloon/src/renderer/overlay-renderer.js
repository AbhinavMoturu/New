/**
 * Overlay renderer script.
 * Handles the blue cursor companion animations, response text display,
 * element pointing, waveform feedback, and transient fade-in/fade-out.
 */

const cursorCompanion = document.getElementById("cursorCompanion");
const responseBubble = document.getElementById("responseBubble");
const waveformElement = document.getElementById("waveform");

let currentCursorX = window.innerWidth / 2;
let currentCursorY = window.innerHeight / 2;
let fadeOutTimeoutId = null;
let isOverlayCurrentlyVisible = false;

/**
 * Shows the cursor companion with a smooth fade-in.
 * Called when push-to-talk begins.
 */
function showCursorCompanion() {
  isOverlayCurrentlyVisible = true;
  clearScheduledFadeOut();

  cursorCompanion.classList.remove("fading-out");
  cursorCompanion.classList.add("visible");

  // Position near center initially
  currentCursorX = window.innerWidth / 2 - 20;
  currentCursorY = window.innerHeight / 2 - 20;
  cursorCompanion.style.left = `${currentCursorX}px`;
  cursorCompanion.style.top = `${currentCursorY}px`;
}

/**
 * Hides the cursor companion with a smooth fade-out after a delay.
 * Called after the interaction pipeline completes (response + TTS + pointing done).
 */
function scheduleFadeOut() {
  fadeOutTimeoutId = setTimeout(() => {
    cursorCompanion.classList.add("fading-out");
    responseBubble.classList.remove("visible");

    // After fade animation completes, hide the overlay window
    setTimeout(() => {
      cursorCompanion.classList.remove("visible", "fading-out");
      isOverlayCurrentlyVisible = false;
      window.overlayAPI.requestHide();
    }, 1000);
  }, 1000); // 1s delay before starting fade-out (matches macOS transient cursor behavior)
}

/**
 * Cancels any scheduled fade-out (e.g., if a new interaction starts).
 */
function clearScheduledFadeOut() {
  if (fadeOutTimeoutId) {
    clearTimeout(fadeOutTimeoutId);
    fadeOutTimeoutId = null;
  }
}

/**
 * Animates the cursor companion to fly toward a specific screen coordinate.
 * Uses a cubic-bezier easing for the "arc" flight effect.
 */
function animateCursorToPoint(targetX, targetY, elementLabel) {
  clearScheduledFadeOut();

  cursorCompanion.classList.add("pointing");

  // Offset so the cursor's pointer tip lands on the target
  const pointerTipOffsetX = -5;
  const pointerTipOffsetY = -5;

  currentCursorX = targetX + pointerTipOffsetX;
  currentCursorY = targetY + pointerTipOffsetY;

  cursorCompanion.style.left = `${currentCursorX}px`;
  cursorCompanion.style.top = `${currentCursorY}px`;

  // Show label in response bubble near the pointed element
  if (elementLabel) {
    responseBubble.textContent = elementLabel;
    responseBubble.style.left = `${currentCursorX + 50}px`;
    responseBubble.style.top = `${currentCursorY - 10}px`;
    responseBubble.classList.add("visible");
  }

  // Remove pointing class after animation completes
  setTimeout(() => {
    cursorCompanion.classList.remove("pointing");
  }, 600);
}

/**
 * Updates the response text bubble with the latest accumulated response.
 */
function updateResponseText(accumulatedText) {
  // Strip POINT tags for display
  const displayText = accumulatedText.replace(/\[POINT:\d+,\d+:[^\]]+\]/g, "").trim();

  if (displayText) {
    // Show only the last 100 characters to keep the bubble manageable
    const truncatedDisplayText = displayText.length > 100
      ? "..." + displayText.slice(-100)
      : displayText;

    responseBubble.textContent = truncatedDisplayText;
    responseBubble.style.left = `${currentCursorX + 50}px`;
    responseBubble.style.top = `${currentCursorY + 50}px`;
    responseBubble.classList.add("visible");
  }
}

// ─── Event Handlers ───────────────────────────────────────────────────────────

// Push-to-talk started: show overlay and set listening state
window.overlayAPI.onPushToTalkStart(() => {
  showCursorCompanion();
  cursorCompanion.classList.add("listening");
  cursorCompanion.classList.remove("pointing");
  responseBubble.classList.remove("visible");
});

// Push-to-talk stopped: remove listening state, await processing
window.overlayAPI.onPushToTalkStop(() => {
  cursorCompanion.classList.remove("listening");
});

// Response text streaming update
window.overlayAPI.onResponseUpdate((accumulatedText) => {
  updateResponseText(accumulatedText);
});

// Response complete: schedule fade-out
window.overlayAPI.onResponseComplete(() => {
  scheduleFadeOut();
});

// Cursor pointing at an element
window.overlayAPI.onPointAt((pointData) => {
  animateCursorToPoint(pointData.x, pointData.y, pointData.label);
});

// TTS playback started: show waveform
window.overlayAPI.onTTSPlaying(() => {
  waveformElement.classList.add("active");
});

// TTS playback stopped: hide waveform
window.overlayAPI.onTTSStopped(() => {
  waveformElement.classList.remove("active");
});
