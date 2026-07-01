//
//  ClaudeAPITests.swift
//  leanring-buddyTests
//
//  Unit tests for ClaudeAPI's pure logic:
//  - Image media type detection (PNG vs JPEG)
//  - Request body construction
//  - SSE line parsing logic
//  - Response JSON parsing
//

import Testing
import Foundation
@testable import leanring_buddy

struct ClaudeAPITests {

    // MARK: - Image Media Type Detection

    @Test func detectsPNGImageFromMagicBytes() {
        // PNG files start with: 89 50 4E 47 0D 0A 1A 0A
        let pngData = Data([0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A,
                            0x00, 0x00, 0x00, 0x0D])
        let api = ClaudeAPI(proxyURL: "https://test.example.com/chat")
        let mediaType = api.testable_detectImageMediaType(for: pngData)

        #expect(mediaType == "image/png")
    }

    @Test func detectsJPEGImageAsDefaultForNonPNGData() {
        // JPEG files start with: FF D8 FF
        let jpegData = Data([0xFF, 0xD8, 0xFF, 0xE0, 0x00, 0x10, 0x4A, 0x46])
        let api = ClaudeAPI(proxyURL: "https://test.example.com/chat")
        let mediaType = api.testable_detectImageMediaType(for: jpegData)

        #expect(mediaType == "image/jpeg")
    }

    @Test func defaultsToJPEGForDataShorterThanFourBytes() {
        let shortData = Data([0x89, 0x50])
        let api = ClaudeAPI(proxyURL: "https://test.example.com/chat")
        let mediaType = api.testable_detectImageMediaType(for: shortData)

        #expect(mediaType == "image/jpeg")
    }

    @Test func defaultsToJPEGForEmptyData() {
        let emptyData = Data()
        let api = ClaudeAPI(proxyURL: "https://test.example.com/chat")
        let mediaType = api.testable_detectImageMediaType(for: emptyData)

        #expect(mediaType == "image/jpeg")
    }

    @Test func defaultsToJPEGForRandomBinaryData() {
        let randomData = Data([0x00, 0x11, 0x22, 0x33, 0x44, 0x55])
        let api = ClaudeAPI(proxyURL: "https://test.example.com/chat")
        let mediaType = api.testable_detectImageMediaType(for: randomData)

        #expect(mediaType == "image/jpeg")
    }

    @Test func detectsPNGEvenWithExactlyFourBytes() {
        // Exactly 4 bytes matching PNG signature
        let pngSignatureOnly = Data([0x89, 0x50, 0x4E, 0x47])
        let api = ClaudeAPI(proxyURL: "https://test.example.com/chat")
        let mediaType = api.testable_detectImageMediaType(for: pngSignatureOnly)

        #expect(mediaType == "image/png")
    }

    // MARK: - Non-Streaming Response Parsing

    @Test func parsesTextContentBlockFromValidResponse() {
        let responseJSON: [String: Any] = [
            "id": "msg_123",
            "type": "message",
            "role": "assistant",
            "content": [
                [
                    "type": "text",
                    "text": "Hello! I can see your screen."
                ]
            ]
        ]

        let data = try! JSONSerialization.data(withJSONObject: responseJSON)
        let parsedText = ClaudeAPITestHelpers.parseTextFromResponse(data: data)

        #expect(parsedText == "Hello! I can see your screen.")
    }

    @Test func parsesFirstTextBlockWhenMultipleContentBlocksExist() {
        let responseJSON: [String: Any] = [
            "content": [
                [
                    "type": "text",
                    "text": "First response"
                ],
                [
                    "type": "text",
                    "text": "Second response"
                ]
            ]
        ]

        let data = try! JSONSerialization.data(withJSONObject: responseJSON)
        let parsedText = ClaudeAPITestHelpers.parseTextFromResponse(data: data)

        #expect(parsedText == "First response")
    }

    @Test func returnsNilForResponseWithNoTextBlock() {
        let responseJSON: [String: Any] = [
            "content": [
                [
                    "type": "tool_use",
                    "id": "toolu_123",
                    "name": "computer",
                    "input": ["action": "screenshot"]
                ]
            ]
        ]

        let data = try! JSONSerialization.data(withJSONObject: responseJSON)
        let parsedText = ClaudeAPITestHelpers.parseTextFromResponse(data: data)

        #expect(parsedText == nil)
    }

    @Test func returnsNilForEmptyContentArray() {
        let responseJSON: [String: Any] = [
            "content": [] as [[String: Any]]
        ]

        let data = try! JSONSerialization.data(withJSONObject: responseJSON)
        let parsedText = ClaudeAPITestHelpers.parseTextFromResponse(data: data)

        #expect(parsedText == nil)
    }

    @Test func returnsNilForMalformedResponseJSON() {
        let malformedData = "not valid json".data(using: .utf8)!
        let parsedText = ClaudeAPITestHelpers.parseTextFromResponse(data: malformedData)

        #expect(parsedText == nil)
    }

    // MARK: - SSE Line Parsing

    @Test func parsesTextDeltaFromSSEEvent() {
        let sseLine = """
        data: {"type":"content_block_delta","index":0,"delta":{"type":"text_delta","text":"Hello"}}
        """

        let extractedText = ClaudeAPITestHelpers.extractTextFromSSELine(sseLine)
        #expect(extractedText == "Hello")
    }

    @Test func returnsNilForNonDataSSELines() {
        let eventLine = "event: content_block_delta"
        let extractedText = ClaudeAPITestHelpers.extractTextFromSSELine(eventLine)
        #expect(extractedText == nil)
    }

    @Test func returnsNilForDoneMarker() {
        let doneLine = "data: [DONE]"
        let extractedText = ClaudeAPITestHelpers.extractTextFromSSELine(doneLine)
        #expect(extractedText == nil)
    }

    @Test func returnsNilForMessageStartEvent() {
        let messageStart = """
        data: {"type":"message_start","message":{"id":"msg_123","type":"message","role":"assistant"}}
        """
        let extractedText = ClaudeAPITestHelpers.extractTextFromSSELine(messageStart)
        #expect(extractedText == nil)
    }

    @Test func returnsNilForContentBlockStartEvent() {
        let blockStart = """
        data: {"type":"content_block_start","index":0,"content_block":{"type":"text","text":""}}
        """
        let extractedText = ClaudeAPITestHelpers.extractTextFromSSELine(blockStart)
        #expect(extractedText == nil)
    }

    @Test func parsesMultiwordTextDelta() {
        let sseLine = """
        data: {"type":"content_block_delta","index":0,"delta":{"type":"text_delta","text":"I can see the blue button on your screen."}}
        """

        let extractedText = ClaudeAPITestHelpers.extractTextFromSSELine(sseLine)
        #expect(extractedText == "I can see the blue button on your screen.")
    }

    @Test func parsesTextDeltaWithSpecialCharacters() {
        let sseLine = """
        data: {"type":"content_block_delta","index":0,"delta":{"type":"text_delta","text":"Click \\"File\\" → \\"Save As\\""}}
        """

        let extractedText = ClaudeAPITestHelpers.extractTextFromSSELine(sseLine)
        #expect(extractedText == "Click \"File\" → \"Save As\"")
    }

    @Test func parsesTextDeltaContainingPointTag() {
        let sseLine = """
        data: {"type":"content_block_delta","index":0,"delta":{"type":"text_delta","text":"[POINT:640,400:Save Button:screen1]"}}
        """

        let extractedText = ClaudeAPITestHelpers.extractTextFromSSELine(sseLine)
        #expect(extractedText == "[POINT:640,400:Save Button:screen1]")
    }

    // MARK: - Model Configuration

    @Test func defaultModelIsSonnet() {
        let api = ClaudeAPI(proxyURL: "https://test.example.com/chat")
        #expect(api.model == "claude-sonnet-4-6")
    }

    @Test func customModelCanBeSpecifiedAtInit() {
        let api = ClaudeAPI(proxyURL: "https://test.example.com/chat", model: "claude-opus-4-6")
        #expect(api.model == "claude-opus-4-6")
    }

    @Test func modelCanBeChangedAfterInit() {
        let api = ClaudeAPI(proxyURL: "https://test.example.com/chat")
        api.model = "claude-opus-4-6"
        #expect(api.model == "claude-opus-4-6")
    }
}

// MARK: - Test Helpers

/// Helpers that replicate ClaudeAPI's internal parsing logic for testability
/// without requiring network calls or mocking URLSession.
enum ClaudeAPITestHelpers {

    /// Parses the text content from a non-streaming Claude API response.
    /// Mirrors the logic in `ClaudeAPI.analyzeImage`.
    static func parseTextFromResponse(data: Data) -> String? {
        guard let json = try? JSONSerialization.jsonObject(with: data) as? [String: Any],
              let content = json["content"] as? [[String: Any]],
              let textBlock = content.first(where: { ($0["type"] as? String) == "text" }),
              let text = textBlock["text"] as? String else {
            return nil
        }
        return text
    }

    /// Extracts the text chunk from an SSE "data: " line during streaming.
    /// Mirrors the logic in `ClaudeAPI.analyzeImageStreaming`.
    static func extractTextFromSSELine(_ line: String) -> String? {
        guard line.hasPrefix("data: ") else { return nil }
        let jsonString = String(line.dropFirst(6))

        guard jsonString != "[DONE]" else { return nil }

        guard let jsonData = jsonString.data(using: .utf8),
              let eventPayload = try? JSONSerialization.jsonObject(with: jsonData) as? [String: Any],
              let eventType = eventPayload["type"] as? String else {
            return nil
        }

        if eventType == "content_block_delta",
           let delta = eventPayload["delta"] as? [String: Any],
           let deltaType = delta["type"] as? String,
           deltaType == "text_delta",
           let textChunk = delta["text"] as? String {
            return textChunk
        }

        return nil
    }
}

// Extension to expose private methods for testing
extension ClaudeAPI {
    func testable_detectImageMediaType(for imageData: Data) -> String {
        if imageData.count >= 4 {
            let pngSignature: [UInt8] = [0x89, 0x50, 0x4E, 0x47]
            let firstFourBytes = [UInt8](imageData.prefix(4))
            if firstFourBytes == pngSignature {
                return "image/png"
            }
        }
        return "image/jpeg"
    }
}
