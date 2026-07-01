//
//  BuddyAudioConversionSupportTests.swift
//  leanring-buddyTests
//
//  Unit tests for BuddyWAVFileBuilder's WAV header construction
//  and the overall WAV file format compliance.
//

import Testing
import Foundation
@testable import leanring_buddy

struct BuddyAudioConversionSupportTests {

    // MARK: - WAV File Header Structure

    @Test func wavFileStartsWithRIFFChunkIdentifier() {
        let pcmData = Data(repeating: 0x00, count: 100)
        let wavData = BuddyWAVFileBuilder.buildWAVData(
            fromPCM16MonoAudio: pcmData,
            sampleRate: 16000
        )

        let riffHeader = String(data: wavData.prefix(4), encoding: .ascii)
        #expect(riffHeader == "RIFF")
    }

    @Test func wavFileContainsWAVEFormatIdentifier() {
        let pcmData = Data(repeating: 0x00, count: 100)
        let wavData = BuddyWAVFileBuilder.buildWAVData(
            fromPCM16MonoAudio: pcmData,
            sampleRate: 16000
        )

        // WAVE identifier is at bytes 8-11
        let waveIdentifier = String(data: wavData[8..<12], encoding: .ascii)
        #expect(waveIdentifier == "WAVE")
    }

    @Test func wavFileContainsFmtSubchunk() {
        let pcmData = Data(repeating: 0x00, count: 100)
        let wavData = BuddyWAVFileBuilder.buildWAVData(
            fromPCM16MonoAudio: pcmData,
            sampleRate: 16000
        )

        // "fmt " at bytes 12-15
        let fmtIdentifier = String(data: wavData[12..<16], encoding: .ascii)
        #expect(fmtIdentifier == "fmt ")
    }

    @Test func wavFileContainsDataSubchunk() {
        let pcmData = Data(repeating: 0x00, count: 100)
        let wavData = BuddyWAVFileBuilder.buildWAVData(
            fromPCM16MonoAudio: pcmData,
            sampleRate: 16000
        )

        // "data" at bytes 36-39
        let dataIdentifier = String(data: wavData[36..<40], encoding: .ascii)
        #expect(dataIdentifier == "data")
    }

    // MARK: - WAV File Size Calculations

    @Test func wavFileTotalSizeIsCorrectForGivenPCMData() {
        let pcmData = Data(repeating: 0xAB, count: 256)
        let wavData = BuddyWAVFileBuilder.buildWAVData(
            fromPCM16MonoAudio: pcmData,
            sampleRate: 16000
        )

        // WAV file = 44 byte header + PCM data
        let expectedTotalSize = 44 + 256
        #expect(wavData.count == expectedTotalSize)
    }

    @Test func wavFileRIFFChunkSizeIsCorrectlyEncoded() {
        let pcmData = Data(repeating: 0x00, count: 200)
        let wavData = BuddyWAVFileBuilder.buildWAVData(
            fromPCM16MonoAudio: pcmData,
            sampleRate: 16000
        )

        // RIFF chunk size at bytes 4-7 (little-endian UInt32) = fileSize - 8 = 36 + dataSize
        let riffChunkSize = wavData.withUnsafeBytes { buffer in
            buffer.load(fromByteOffset: 4, as: UInt32.self)
        }
        let expectedRIFFSize: UInt32 = 36 + UInt32(pcmData.count)
        #expect(riffChunkSize == expectedRIFFSize)
    }

    @Test func wavFileDataChunkSizeMatchesPCMDataLength() {
        let pcmData = Data(repeating: 0x55, count: 1024)
        let wavData = BuddyWAVFileBuilder.buildWAVData(
            fromPCM16MonoAudio: pcmData,
            sampleRate: 16000
        )

        // Data chunk size at bytes 40-43 (little-endian UInt32)
        let dataChunkSize = wavData.withUnsafeBytes { buffer in
            buffer.load(fromByteOffset: 40, as: UInt32.self)
        }
        #expect(dataChunkSize == UInt32(pcmData.count))
    }

    // MARK: - WAV Format Parameters

    @Test func wavFileAudioFormatIsPCM() {
        let pcmData = Data(repeating: 0x00, count: 100)
        let wavData = BuddyWAVFileBuilder.buildWAVData(
            fromPCM16MonoAudio: pcmData,
            sampleRate: 16000
        )

        // Audio format at bytes 20-21 (little-endian UInt16), PCM = 1
        let audioFormat = wavData.withUnsafeBytes { buffer in
            buffer.load(fromByteOffset: 20, as: UInt16.self)
        }
        #expect(audioFormat == 1)
    }

    @Test func wavFileChannelCountIsOneForMono() {
        let pcmData = Data(repeating: 0x00, count: 100)
        let wavData = BuddyWAVFileBuilder.buildWAVData(
            fromPCM16MonoAudio: pcmData,
            sampleRate: 16000,
            channelCount: 1
        )

        // Channel count at bytes 22-23 (little-endian UInt16)
        let channelCount = wavData.withUnsafeBytes { buffer in
            buffer.load(fromByteOffset: 22, as: UInt16.self)
        }
        #expect(channelCount == 1)
    }

    @Test func wavFileSampleRateIsCorrectlyEncoded() {
        let pcmData = Data(repeating: 0x00, count: 100)
        let wavData = BuddyWAVFileBuilder.buildWAVData(
            fromPCM16MonoAudio: pcmData,
            sampleRate: 16000
        )

        // Sample rate at bytes 24-27 (little-endian UInt32)
        let sampleRate = wavData.withUnsafeBytes { buffer in
            buffer.load(fromByteOffset: 24, as: UInt32.self)
        }
        #expect(sampleRate == 16000)
    }

    @Test func wavFileByteRateIsCorrectForMono16BitAt16kHz() {
        let pcmData = Data(repeating: 0x00, count: 100)
        let wavData = BuddyWAVFileBuilder.buildWAVData(
            fromPCM16MonoAudio: pcmData,
            sampleRate: 16000,
            channelCount: 1,
            bitsPerSample: 16
        )

        // Byte rate at bytes 28-31 = sampleRate * channels * bitsPerSample / 8
        let byteRate = wavData.withUnsafeBytes { buffer in
            buffer.load(fromByteOffset: 28, as: UInt32.self)
        }
        let expectedByteRate: UInt32 = 16000 * 1 * 16 / 8
        #expect(byteRate == expectedByteRate)
    }

    @Test func wavFileBlockAlignIsCorrectForMono16Bit() {
        let pcmData = Data(repeating: 0x00, count: 100)
        let wavData = BuddyWAVFileBuilder.buildWAVData(
            fromPCM16MonoAudio: pcmData,
            sampleRate: 16000,
            channelCount: 1,
            bitsPerSample: 16
        )

        // Block align at bytes 32-33 = channels * bitsPerSample / 8
        let blockAlign = wavData.withUnsafeBytes { buffer in
            buffer.load(fromByteOffset: 32, as: UInt16.self)
        }
        let expectedBlockAlign: UInt16 = 1 * 16 / 8
        #expect(blockAlign == expectedBlockAlign)
    }

    @Test func wavFileBitsPerSampleIsCorrectlyEncoded() {
        let pcmData = Data(repeating: 0x00, count: 100)
        let wavData = BuddyWAVFileBuilder.buildWAVData(
            fromPCM16MonoAudio: pcmData,
            sampleRate: 16000,
            bitsPerSample: 16
        )

        // Bits per sample at bytes 34-35 (little-endian UInt16)
        let bitsPerSample = wavData.withUnsafeBytes { buffer in
            buffer.load(fromByteOffset: 34, as: UInt16.self)
        }
        #expect(bitsPerSample == 16)
    }

    // MARK: - Different Sample Rates

    @Test func wavFileWith44100HzSampleRateHasCorrectByteRate() {
        let pcmData = Data(repeating: 0x00, count: 100)
        let wavData = BuddyWAVFileBuilder.buildWAVData(
            fromPCM16MonoAudio: pcmData,
            sampleRate: 44100
        )

        let sampleRate = wavData.withUnsafeBytes { buffer in
            buffer.load(fromByteOffset: 24, as: UInt32.self)
        }
        let byteRate = wavData.withUnsafeBytes { buffer in
            buffer.load(fromByteOffset: 28, as: UInt32.self)
        }

        #expect(sampleRate == 44100)
        #expect(byteRate == 44100 * 1 * 16 / 8)
    }

    @Test func wavFileWith48kHzStereo16BitHasCorrectParameters() {
        let pcmData = Data(repeating: 0x00, count: 400)
        let wavData = BuddyWAVFileBuilder.buildWAVData(
            fromPCM16MonoAudio: pcmData,
            sampleRate: 48000,
            channelCount: 2,
            bitsPerSample: 16
        )

        let channelCount = wavData.withUnsafeBytes { buffer in
            buffer.load(fromByteOffset: 22, as: UInt16.self)
        }
        let sampleRate = wavData.withUnsafeBytes { buffer in
            buffer.load(fromByteOffset: 24, as: UInt32.self)
        }
        let byteRate = wavData.withUnsafeBytes { buffer in
            buffer.load(fromByteOffset: 28, as: UInt32.self)
        }
        let blockAlign = wavData.withUnsafeBytes { buffer in
            buffer.load(fromByteOffset: 32, as: UInt16.self)
        }

        #expect(channelCount == 2)
        #expect(sampleRate == 48000)
        #expect(byteRate == 48000 * 2 * 16 / 8) // 192000
        #expect(blockAlign == 2 * 16 / 8) // 4
    }

    // MARK: - PCM Data Integrity

    @Test func wavFilePCMDataAppendsUnmodifiedAfterHeader() {
        let pcmData = Data([0x01, 0x02, 0x03, 0x04, 0x05, 0x06, 0x07, 0x08])
        let wavData = BuddyWAVFileBuilder.buildWAVData(
            fromPCM16MonoAudio: pcmData,
            sampleRate: 16000
        )

        // PCM data starts at byte 44 (after the 44-byte header)
        let extractedPCMData = wavData[44...]
        #expect(Data(extractedPCMData) == pcmData)
    }

    @Test func wavFileWithEmptyPCMDataProducesValidHeaderOnly() {
        let pcmData = Data()
        let wavData = BuddyWAVFileBuilder.buildWAVData(
            fromPCM16MonoAudio: pcmData,
            sampleRate: 16000
        )

        // Should produce a valid 44-byte header with 0-length data chunk
        #expect(wavData.count == 44)

        let dataChunkSize = wavData.withUnsafeBytes { buffer in
            buffer.load(fromByteOffset: 40, as: UInt32.self)
        }
        #expect(dataChunkSize == 0)
    }

    @Test func wavFileWithLargePCMDataHasCorrectSize() {
        // Simulate 1 second of 16kHz mono 16-bit audio = 32000 bytes
        let oneSecondOfAudio = Data(repeating: 0x7F, count: 32000)
        let wavData = BuddyWAVFileBuilder.buildWAVData(
            fromPCM16MonoAudio: oneSecondOfAudio,
            sampleRate: 16000
        )

        #expect(wavData.count == 44 + 32000)
    }

    // MARK: - fmt Subchunk Size

    @Test func fmtSubchunkSizeIsSixteen() {
        let pcmData = Data(repeating: 0x00, count: 100)
        let wavData = BuddyWAVFileBuilder.buildWAVData(
            fromPCM16MonoAudio: pcmData,
            sampleRate: 16000
        )

        // fmt subchunk size at bytes 16-19 (little-endian UInt32), should be 16 for PCM
        let fmtSubchunkSize = wavData.withUnsafeBytes { buffer in
            buffer.load(fromByteOffset: 16, as: UInt32.self)
        }
        #expect(fmtSubchunkSize == 16)
    }
}
