import { describe, it, expect, vi, beforeEach } from "vitest";

// We test the worker's fetch handler by importing it and calling it directly
// with mocked Request objects and environment bindings.

// Import the worker default export
import worker from "../src/index";

const TEST_ENV = {
  ANTHROPIC_API_KEY: "sk-ant-test-key-123",
  ELEVENLABS_API_KEY: "el-test-key-456",
  ELEVENLABS_VOICE_ID: "test-voice-id-789",
  ASSEMBLYAI_API_KEY: "asm-test-key-abc",
};

function createRequest(path: string, method: string = "POST", body?: string): Request {
  const url = `https://test-worker.example.com${path}`;
  const options: RequestInit = { method };
  if (body) {
    options.body = body;
    options.headers = { "Content-Type": "application/json" };
  }
  return new Request(url, options);
}

describe("Clicky Proxy Worker", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  describe("HTTP method validation", () => {
    it("rejects GET requests with 405 Method Not Allowed", async () => {
      const request = new Request("https://test-worker.example.com/chat", {
        method: "GET",
      });

      const response = await worker.fetch(request, TEST_ENV);

      expect(response.status).toBe(405);
      const responseText = await response.text();
      expect(responseText).toBe("Method not allowed");
    });

    it("rejects PUT requests with 405 Method Not Allowed", async () => {
      const request = new Request("https://test-worker.example.com/chat", {
        method: "PUT",
      });

      const response = await worker.fetch(request, TEST_ENV);

      expect(response.status).toBe(405);
    });

    it("rejects DELETE requests with 405 Method Not Allowed", async () => {
      const request = new Request("https://test-worker.example.com/tts", {
        method: "DELETE",
      });

      const response = await worker.fetch(request, TEST_ENV);

      expect(response.status).toBe(405);
    });
  });

  describe("Route matching", () => {
    it("returns 404 for unknown routes", async () => {
      const request = createRequest("/unknown-endpoint");

      const response = await worker.fetch(request, TEST_ENV);

      expect(response.status).toBe(404);
      const responseText = await response.text();
      expect(responseText).toBe("Not found");
    });

    it("returns 404 for root path", async () => {
      const request = createRequest("/");

      const response = await worker.fetch(request, TEST_ENV);

      expect(response.status).toBe(404);
    });

    it("returns 404 for paths with extra segments", async () => {
      const request = createRequest("/chat/extra");

      const response = await worker.fetch(request, TEST_ENV);

      expect(response.status).toBe(404);
    });
  });

  describe("POST /chat - Claude API proxy", () => {
    it("proxies the request body to the Anthropic Messages API", async () => {
      const chatRequestBody = JSON.stringify({
        model: "claude-sonnet-4-6",
        max_tokens: 1024,
        stream: true,
        messages: [{ role: "user", content: "Hello" }],
      });

      const mockStreamBody = new ReadableStream({
        start(controller) {
          controller.enqueue(new TextEncoder().encode('data: {"type":"content_block_delta"}\n\n'));
          controller.close();
        },
      });

      const fetchSpy = vi.spyOn(globalThis, "fetch").mockResolvedValueOnce(
        new Response(mockStreamBody, {
          status: 200,
          headers: { "content-type": "text/event-stream" },
        })
      );

      const request = createRequest("/chat", "POST", chatRequestBody);
      const response = await worker.fetch(request, TEST_ENV);

      expect(response.status).toBe(200);
      expect(fetchSpy).toHaveBeenCalledTimes(1);

      const [calledUrl, calledOptions] = fetchSpy.mock.calls[0];
      expect(calledUrl).toBe("https://api.anthropic.com/v1/messages");
      expect((calledOptions as RequestInit).method).toBe("POST");
      expect((calledOptions as RequestInit).body).toBe(chatRequestBody);
    });

    it("forwards the Anthropic API key in the x-api-key header", async () => {
      const fetchSpy = vi.spyOn(globalThis, "fetch").mockResolvedValueOnce(
        new Response("", { status: 200, headers: { "content-type": "text/event-stream" } })
      );

      const request = createRequest("/chat", "POST", '{"messages":[]}');
      await worker.fetch(request, TEST_ENV);

      const calledHeaders = (fetchSpy.mock.calls[0][1] as RequestInit).headers as Record<string, string>;
      expect(calledHeaders["x-api-key"]).toBe("sk-ant-test-key-123");
      expect(calledHeaders["anthropic-version"]).toBe("2023-06-01");
      expect(calledHeaders["content-type"]).toBe("application/json");
    });

    it("returns streaming response with correct headers on success", async () => {
      const mockStreamBody = new ReadableStream({
        start(controller) {
          controller.enqueue(new TextEncoder().encode("data: {}\n\n"));
          controller.close();
        },
      });

      vi.spyOn(globalThis, "fetch").mockResolvedValueOnce(
        new Response(mockStreamBody, {
          status: 200,
          headers: { "content-type": "text/event-stream" },
        })
      );

      const request = createRequest("/chat", "POST", '{"messages":[]}');
      const response = await worker.fetch(request, TEST_ENV);

      expect(response.status).toBe(200);
      expect(response.headers.get("content-type")).toBe("text/event-stream");
      expect(response.headers.get("cache-control")).toBe("no-cache");
    });

    it("defaults content-type to text/event-stream when upstream returns null content-type", async () => {
      const mockResponse = new Response("", { status: 200 });
      // Simulate a response where content-type header is explicitly absent
      // by creating a response with a null-returning get for content-type
      mockResponse.headers.delete("content-type");

      vi.spyOn(globalThis, "fetch").mockResolvedValueOnce(mockResponse);

      const request = createRequest("/chat", "POST", '{"messages":[]}');
      const response = await worker.fetch(request, TEST_ENV);

      // The worker uses: response.headers.get("content-type") || "text/event-stream"
      // When the upstream truly has no content-type, it defaults to text/event-stream
      expect(response.headers.get("content-type")).toBe("text/event-stream");
    });

    it("forwards Anthropic API error responses with original status code", async () => {
      const errorBody = JSON.stringify({ error: { type: "invalid_request_error", message: "Bad request" } });

      vi.spyOn(globalThis, "fetch").mockResolvedValueOnce(
        new Response(errorBody, {
          status: 400,
          headers: { "content-type": "application/json" },
        })
      );

      const request = createRequest("/chat", "POST", '{"messages":[]}');
      const response = await worker.fetch(request, TEST_ENV);

      expect(response.status).toBe(400);
      expect(response.headers.get("content-type")).toBe("application/json");
      const responseText = await response.text();
      expect(responseText).toBe(errorBody);
    });

    it("forwards 401 unauthorized from Anthropic", async () => {
      const errorBody = JSON.stringify({ error: { type: "authentication_error", message: "Invalid API key" } });

      vi.spyOn(globalThis, "fetch").mockResolvedValueOnce(
        new Response(errorBody, { status: 401 })
      );

      const request = createRequest("/chat", "POST", '{"messages":[]}');
      const response = await worker.fetch(request, TEST_ENV);

      expect(response.status).toBe(401);
    });

    it("forwards 429 rate limit from Anthropic", async () => {
      const errorBody = JSON.stringify({ error: { type: "rate_limit_error", message: "Rate limited" } });

      vi.spyOn(globalThis, "fetch").mockResolvedValueOnce(
        new Response(errorBody, { status: 429 })
      );

      const request = createRequest("/chat", "POST", '{"messages":[]}');
      const response = await worker.fetch(request, TEST_ENV);

      expect(response.status).toBe(429);
    });
  });

  describe("POST /tts - ElevenLabs TTS proxy", () => {
    it("proxies the request to ElevenLabs with the configured voice ID", async () => {
      const ttsRequestBody = JSON.stringify({
        text: "Hello world",
        model_id: "eleven_flash_v2_5",
      });

      const mockAudioData = new Uint8Array([0xff, 0xfb, 0x90, 0x00]);

      const fetchSpy = vi.spyOn(globalThis, "fetch").mockResolvedValueOnce(
        new Response(mockAudioData, {
          status: 200,
          headers: { "content-type": "audio/mpeg" },
        })
      );

      const request = createRequest("/tts", "POST", ttsRequestBody);
      const response = await worker.fetch(request, TEST_ENV);

      expect(response.status).toBe(200);
      expect(fetchSpy).toHaveBeenCalledTimes(1);

      const [calledUrl] = fetchSpy.mock.calls[0];
      expect(calledUrl).toBe("https://api.elevenlabs.io/v1/text-to-speech/test-voice-id-789");
    });

    it("includes the ElevenLabs API key and correct headers", async () => {
      const fetchSpy = vi.spyOn(globalThis, "fetch").mockResolvedValueOnce(
        new Response(new Uint8Array([0x00]), {
          status: 200,
          headers: { "content-type": "audio/mpeg" },
        })
      );

      const request = createRequest("/tts", "POST", '{"text":"test"}');
      await worker.fetch(request, TEST_ENV);

      const calledHeaders = (fetchSpy.mock.calls[0][1] as RequestInit).headers as Record<string, string>;
      expect(calledHeaders["xi-api-key"]).toBe("el-test-key-456");
      expect(calledHeaders["content-type"]).toBe("application/json");
      expect(calledHeaders["accept"]).toBe("audio/mpeg");
    });

    it("returns audio/mpeg content type on success", async () => {
      vi.spyOn(globalThis, "fetch").mockResolvedValueOnce(
        new Response(new Uint8Array([0x00]), {
          status: 200,
          headers: { "content-type": "audio/mpeg" },
        })
      );

      const request = createRequest("/tts", "POST", '{"text":"test"}');
      const response = await worker.fetch(request, TEST_ENV);

      expect(response.headers.get("content-type")).toBe("audio/mpeg");
    });

    it("defaults to audio/mpeg when upstream omits content-type", async () => {
      vi.spyOn(globalThis, "fetch").mockResolvedValueOnce(
        new Response(new Uint8Array([0x00]), { status: 200, headers: {} })
      );

      const request = createRequest("/tts", "POST", '{"text":"test"}');
      const response = await worker.fetch(request, TEST_ENV);

      expect(response.headers.get("content-type")).toBe("audio/mpeg");
    });

    it("forwards ElevenLabs error responses with original status code", async () => {
      const errorBody = JSON.stringify({ detail: { status: "invalid_api_key" } });

      vi.spyOn(globalThis, "fetch").mockResolvedValueOnce(
        new Response(errorBody, { status: 401 })
      );

      const request = createRequest("/tts", "POST", '{"text":"test"}');
      const response = await worker.fetch(request, TEST_ENV);

      expect(response.status).toBe(401);
      expect(response.headers.get("content-type")).toBe("application/json");
      const responseText = await response.text();
      expect(responseText).toBe(errorBody);
    });

    it("forwards 422 validation error from ElevenLabs", async () => {
      const errorBody = JSON.stringify({ detail: "Text too long" });

      vi.spyOn(globalThis, "fetch").mockResolvedValueOnce(
        new Response(errorBody, { status: 422 })
      );

      const request = createRequest("/tts", "POST", '{"text":"test"}');
      const response = await worker.fetch(request, TEST_ENV);

      expect(response.status).toBe(422);
    });
  });

  describe("POST /transcribe-token - AssemblyAI token proxy", () => {
    it("fetches a temporary token from AssemblyAI with 480s expiry", async () => {
      const tokenResponse = JSON.stringify({ token: "temp-token-xyz" });

      const fetchSpy = vi.spyOn(globalThis, "fetch").mockResolvedValueOnce(
        new Response(tokenResponse, {
          status: 200,
          headers: { "content-type": "application/json" },
        })
      );

      const request = createRequest("/transcribe-token");
      const response = await worker.fetch(request, TEST_ENV);

      expect(response.status).toBe(200);
      expect(fetchSpy).toHaveBeenCalledTimes(1);

      const [calledUrl, calledOptions] = fetchSpy.mock.calls[0];
      expect(calledUrl).toBe("https://streaming.assemblyai.com/v3/token?expires_in_seconds=480");
      expect((calledOptions as RequestInit).method).toBe("GET");
    });

    it("passes the AssemblyAI API key in the authorization header", async () => {
      const fetchSpy = vi.spyOn(globalThis, "fetch").mockResolvedValueOnce(
        new Response('{"token":"abc"}', { status: 200 })
      );

      const request = createRequest("/transcribe-token");
      await worker.fetch(request, TEST_ENV);

      const calledHeaders = (fetchSpy.mock.calls[0][1] as RequestInit).headers as Record<string, string>;
      expect(calledHeaders["authorization"]).toBe("asm-test-key-abc");
    });

    it("returns the token response as JSON on success", async () => {
      const tokenData = JSON.stringify({ token: "temp-token-xyz", expires_at: 1234567890 });

      vi.spyOn(globalThis, "fetch").mockResolvedValueOnce(
        new Response(tokenData, { status: 200, headers: { "content-type": "application/json" } })
      );

      const request = createRequest("/transcribe-token");
      const response = await worker.fetch(request, TEST_ENV);

      expect(response.status).toBe(200);
      expect(response.headers.get("content-type")).toBe("application/json");
      const responseText = await response.text();
      expect(responseText).toBe(tokenData);
    });

    it("forwards AssemblyAI error with original status code", async () => {
      const errorBody = JSON.stringify({ error: "Unauthorized" });

      vi.spyOn(globalThis, "fetch").mockResolvedValueOnce(
        new Response(errorBody, { status: 401 })
      );

      const request = createRequest("/transcribe-token");
      const response = await worker.fetch(request, TEST_ENV);

      expect(response.status).toBe(401);
      expect(response.headers.get("content-type")).toBe("application/json");
    });

    it("ignores the POST request body (token endpoint needs no body)", async () => {
      vi.spyOn(globalThis, "fetch").mockResolvedValueOnce(
        new Response('{"token":"abc"}', { status: 200 })
      );

      const request = createRequest("/transcribe-token", "POST", '{"ignored":"data"}');
      const response = await worker.fetch(request, TEST_ENV);

      expect(response.status).toBe(200);
    });
  });

  describe("Error handling", () => {
    it("returns 500 with JSON error when fetch throws", async () => {
      vi.spyOn(globalThis, "fetch").mockRejectedValueOnce(new Error("Network unreachable"));

      const request = createRequest("/chat", "POST", '{"messages":[]}');
      const response = await worker.fetch(request, TEST_ENV);

      expect(response.status).toBe(500);
      expect(response.headers.get("content-type")).toBe("application/json");
      const responseBody = await response.json() as { error: string };
      expect(responseBody.error).toContain("Network unreachable");
    });

    it("returns 500 when TTS fetch throws", async () => {
      vi.spyOn(globalThis, "fetch").mockRejectedValueOnce(new Error("DNS resolution failed"));

      const request = createRequest("/tts", "POST", '{"text":"test"}');
      const response = await worker.fetch(request, TEST_ENV);

      expect(response.status).toBe(500);
      const responseBody = await response.json() as { error: string };
      expect(responseBody.error).toContain("DNS resolution failed");
    });

    it("returns 500 when transcribe-token fetch throws", async () => {
      vi.spyOn(globalThis, "fetch").mockRejectedValueOnce(new Error("Timeout"));

      const request = createRequest("/transcribe-token");
      const response = await worker.fetch(request, TEST_ENV);

      expect(response.status).toBe(500);
      const responseBody = await response.json() as { error: string };
      expect(responseBody.error).toContain("Timeout");
    });
  });
});
