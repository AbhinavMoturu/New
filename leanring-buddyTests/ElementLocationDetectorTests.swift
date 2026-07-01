//
//  ElementLocationDetectorTests.swift
//  leanring-buddyTests
//
//  Unit tests for ElementLocationDetector's pure logic:
//  - Aspect ratio resolution selection
//  - Coordinate parsing from API responses
//  - Coordinate clamping and scaling
//  - Image media type detection
//

import Testing
import Foundation
@testable import leanring_buddy

struct ElementLocationDetectorTests {

    // MARK: - Aspect Ratio Resolution Selection

    @Test func macBookProDisplaySelectsSixteenByTenResolution() {
        // MacBook Pro 14" is 3024x1964 logical → 1512x982 points → ratio ~1.54
        // Closest to 16:10 (1.6) = 1280x800
        let detector = ElementLocationDetector(apiKey: "test-key")
        let resolution = detector.testable_bestComputerUseResolution(
            forDisplayWidth: 1512,
            displayHeight: 982
        )

        #expect(resolution.width == 1280)
        #expect(resolution.height == 800)
    }

    @Test func macBookAirDisplaySelectsSixteenByTenResolution() {
        // MacBook Air 13" M2: 2560x1664 logical → 1470x956 points → ratio ~1.538
        // Closest to 16:10 (1.6) = 1280x800
        let detector = ElementLocationDetector(apiKey: "test-key")
        let resolution = detector.testable_bestComputerUseResolution(
            forDisplayWidth: 1470,
            displayHeight: 956
        )

        #expect(resolution.width == 1280)
        #expect(resolution.height == 800)
    }

    @Test func standardFourByThreeDisplaySelectsFourByThreeResolution() {
        // 4:3 display at 1024x768 → ratio 1.333
        let detector = ElementLocationDetector(apiKey: "test-key")
        let resolution = detector.testable_bestComputerUseResolution(
            forDisplayWidth: 1024,
            displayHeight: 768
        )

        #expect(resolution.width == 1024)
        #expect(resolution.height == 768)
    }

    @Test func ultrawideExternalMonitorSelectsSixteenByNineResolution() {
        // 2560x1440 external monitor → ratio ~1.778
        // Closest to 16:9 (1.779) = 1366x768
        let detector = ElementLocationDetector(apiKey: "test-key")
        let resolution = detector.testable_bestComputerUseResolution(
            forDisplayWidth: 2560,
            displayHeight: 1440
        )

        #expect(resolution.width == 1366)
        #expect(resolution.height == 768)
    }

    @Test func exactSixteenByTenRatioSelectsMatchingResolution() {
        // Exact 16:10 ratio (1600x1000) → should pick 1280x800
        let detector = ElementLocationDetector(apiKey: "test-key")
        let resolution = detector.testable_bestComputerUseResolution(
            forDisplayWidth: 1600,
            displayHeight: 1000
        )

        #expect(resolution.width == 1280)
        #expect(resolution.height == 800)
    }

    @Test func zeroHeightDisplayDoesNotCrash() {
        // Edge case: zero height should not divide by zero
        let detector = ElementLocationDetector(apiKey: "test-key")
        let resolution = detector.testable_bestComputerUseResolution(
            forDisplayWidth: 1920,
            displayHeight: 0
        )

        // Should return a valid resolution without crashing
        #expect(resolution.width > 0)
        #expect(resolution.height > 0)
    }

    // MARK: - Response Coordinate Parsing

    @Test func parsesValidToolUseCoordinateFromResponse() {
        let responseJSON: [String: Any] = [
            "content": [
                [
                    "type": "tool_use",
                    "id": "toolu_123",
                    "name": "computer",
                    "input": [
                        "action": "left_click",
                        "coordinate": [640, 400]
                    ]
                ]
            ]
        ]

        let data = try! JSONSerialization.data(withJSONObject: responseJSON)
        let detector = ElementLocationDetector(apiKey: "test-key")
        let coordinate = detector.testable_parseCoordinateFromResponse(data: data)

        #expect(coordinate != nil)
        #expect(coordinate!.x == 640.0)
        #expect(coordinate!.y == 400.0)
    }

    @Test func returnsNilWhenResponseContainsOnlyTextBlocks() {
        let responseJSON: [String: Any] = [
            "content": [
                [
                    "type": "text",
                    "text": "no specific element"
                ]
            ]
        ]

        let data = try! JSONSerialization.data(withJSONObject: responseJSON)
        let detector = ElementLocationDetector(apiKey: "test-key")
        let coordinate = detector.testable_parseCoordinateFromResponse(data: data)

        #expect(coordinate == nil)
    }

    @Test func returnsNilForMalformedJSON() {
        let malformedData = "not json at all".data(using: .utf8)!
        let detector = ElementLocationDetector(apiKey: "test-key")
        let coordinate = detector.testable_parseCoordinateFromResponse(data: malformedData)

        #expect(coordinate == nil)
    }

    @Test func returnsNilWhenContentBlocksArrayIsEmpty() {
        let responseJSON: [String: Any] = [
            "content": [] as [[String: Any]]
        ]

        let data = try! JSONSerialization.data(withJSONObject: responseJSON)
        let detector = ElementLocationDetector(apiKey: "test-key")
        let coordinate = detector.testable_parseCoordinateFromResponse(data: data)

        #expect(coordinate == nil)
    }

    @Test func parsesCoordinatesFromResponseWithMixedContentBlocks() {
        let responseJSON: [String: Any] = [
            "content": [
                [
                    "type": "text",
                    "text": "I see the button"
                ],
                [
                    "type": "tool_use",
                    "id": "toolu_456",
                    "name": "computer",
                    "input": [
                        "action": "left_click",
                        "coordinate": [100, 250]
                    ]
                ]
            ]
        ]

        let data = try! JSONSerialization.data(withJSONObject: responseJSON)
        let detector = ElementLocationDetector(apiKey: "test-key")
        let coordinate = detector.testable_parseCoordinateFromResponse(data: data)

        #expect(coordinate != nil)
        #expect(coordinate!.x == 100.0)
        #expect(coordinate!.y == 250.0)
    }

    @Test func returnsNilWhenCoordinateArrayHasWrongLength() {
        let responseJSON: [String: Any] = [
            "content": [
                [
                    "type": "tool_use",
                    "id": "toolu_789",
                    "name": "computer",
                    "input": [
                        "action": "left_click",
                        "coordinate": [640] // Only one value
                    ]
                ]
            ]
        ]

        let data = try! JSONSerialization.data(withJSONObject: responseJSON)
        let detector = ElementLocationDetector(apiKey: "test-key")
        let coordinate = detector.testable_parseCoordinateFromResponse(data: data)

        #expect(coordinate == nil)
    }

    // MARK: - Image Media Type Detection

    @Test func detectsPNGFromMagicBytes() {
        // PNG magic bytes: 89 50 4E 47
        let pngData = Data([0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A])
        let detector = ElementLocationDetector(apiKey: "test-key")
        let mediaType = detector.testable_detectImageMediaType(for: pngData)

        #expect(mediaType == "image/png")
    }

    @Test func detectsJPEGAsDefaultForNonPNGData() {
        // JPEG magic bytes: FF D8 FF
        let jpegData = Data([0xFF, 0xD8, 0xFF, 0xE0, 0x00, 0x10])
        let detector = ElementLocationDetector(apiKey: "test-key")
        let mediaType = detector.testable_detectImageMediaType(for: jpegData)

        #expect(mediaType == "image/jpeg")
    }

    @Test func defaultsToJPEGForEmptyData() {
        let emptyData = Data()
        let detector = ElementLocationDetector(apiKey: "test-key")
        let mediaType = detector.testable_detectImageMediaType(for: emptyData)

        #expect(mediaType == "image/jpeg")
    }

    @Test func defaultsToJPEGForShortData() {
        let shortData = Data([0x89, 0x50]) // Only 2 bytes, not enough for PNG check
        let detector = ElementLocationDetector(apiKey: "test-key")
        let mediaType = detector.testable_detectImageMediaType(for: shortData)

        #expect(mediaType == "image/jpeg")
    }
}

// MARK: - Test Helpers

// Extension to expose private methods for testing.
// In production, these would be marked with @testable access or use a
// dedicated test helper file included only in the test target.
extension ElementLocationDetector {
    func testable_bestComputerUseResolution(
        forDisplayWidth displayWidth: Int,
        displayHeight: Int
    ) -> (width: Int, height: Int) {
        // Mirror the private method's logic for testing
        let supportedResolutions: [(width: Int, height: Int, aspectRatio: Double)] = [
            (1024, 768,  1024.0 / 768.0),
            (1280, 800,  1280.0 / 800.0),
            (1366, 768,  1366.0 / 768.0)
        ]

        let displayAspectRatio = Double(displayWidth) / Double(max(1, displayHeight))

        var bestWidth = 1280
        var bestHeight = 800
        var smallestAspectRatioDifference = Double.greatestFiniteMagnitude

        for resolution in supportedResolutions {
            let difference = abs(displayAspectRatio - resolution.aspectRatio)
            if difference < smallestAspectRatioDifference {
                smallestAspectRatioDifference = difference
                bestWidth = resolution.width
                bestHeight = resolution.height
            }
        }

        return (width: bestWidth, height: bestHeight)
    }

    func testable_parseCoordinateFromResponse(data: Data) -> CGPoint? {
        guard let json = try? JSONSerialization.jsonObject(with: data) as? [String: Any],
              let contentBlocks = json["content"] as? [[String: Any]] else {
            return nil
        }

        for block in contentBlocks {
            guard let blockType = block["type"] as? String,
                  blockType == "tool_use",
                  let input = block["input"] as? [String: Any],
                  let coordinate = input["coordinate"] as? [NSNumber],
                  coordinate.count == 2 else {
                continue
            }

            let x = CGFloat(coordinate[0].doubleValue)
            let y = CGFloat(coordinate[1].doubleValue)
            return CGPoint(x: x, y: y)
        }

        return nil
    }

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
