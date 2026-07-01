//
//  WindowPositionManagerTests.swift
//  leanring-buddyTests
//
//  Expanded unit tests for WindowPositionManager's permission logic.
//  The original test file covers 3 cases; this adds comprehensive
//  coverage for all permission state transitions.
//

import Testing
@testable import leanring_buddy

struct WindowPositionManagerTests {

    // MARK: - permissionRequestPresentationDestination

    @Test func alreadyGrantedPermissionReturnsAlreadyGranted() {
        let destination = WindowPositionManager.permissionRequestPresentationDestination(
            hasPermissionNow: true,
            hasAttemptedSystemPrompt: false
        )

        #expect(destination == .alreadyGranted)
    }

    @Test func alreadyGrantedPermissionEvenAfterSystemPromptAttemptReturnsAlreadyGranted() {
        let destination = WindowPositionManager.permissionRequestPresentationDestination(
            hasPermissionNow: true,
            hasAttemptedSystemPrompt: true
        )

        #expect(destination == .alreadyGranted)
    }

    @Test func firstPermissionRequestWithNoExistingPermissionUsesSystemPrompt() {
        let destination = WindowPositionManager.permissionRequestPresentationDestination(
            hasPermissionNow: false,
            hasAttemptedSystemPrompt: false
        )

        #expect(destination == .systemPrompt)
    }

    @Test func repeatedPermissionRequestAfterSystemPromptOpensSystemSettings() {
        let destination = WindowPositionManager.permissionRequestPresentationDestination(
            hasPermissionNow: false,
            hasAttemptedSystemPrompt: true
        )

        #expect(destination == .systemSettings)
    }

    // MARK: - shouldTreatScreenRecordingPermissionAsGrantedForSessionLaunch

    @Test func currentPermissionGrantedReturnsTrueRegardlessOfPreviousConfirmation() {
        let shouldTreatAsGranted = WindowPositionManager.shouldTreatScreenRecordingPermissionAsGrantedForSessionLaunch(
            hasScreenRecordingPermissionNow: true,
            hasPreviouslyConfirmedScreenRecordingPermission: false
        )

        #expect(shouldTreatAsGranted == true)
    }

    @Test func previouslyConfirmedPermissionReturnsTrueEvenWhenCurrentCheckFails() {
        let shouldTreatAsGranted = WindowPositionManager.shouldTreatScreenRecordingPermissionAsGrantedForSessionLaunch(
            hasScreenRecordingPermissionNow: false,
            hasPreviouslyConfirmedScreenRecordingPermission: true
        )

        #expect(shouldTreatAsGranted == true)
    }

    @Test func bothCurrentAndPreviousPermissionGrantedReturnsTrue() {
        let shouldTreatAsGranted = WindowPositionManager.shouldTreatScreenRecordingPermissionAsGrantedForSessionLaunch(
            hasScreenRecordingPermissionNow: true,
            hasPreviouslyConfirmedScreenRecordingPermission: true
        )

        #expect(shouldTreatAsGranted == true)
    }

    @Test func neitherCurrentNorPreviousPermissionReturnsFalse() {
        let shouldTreatAsGranted = WindowPositionManager.shouldTreatScreenRecordingPermissionAsGrantedForSessionLaunch(
            hasScreenRecordingPermissionNow: false,
            hasPreviouslyConfirmedScreenRecordingPermission: false
        )

        #expect(shouldTreatAsGranted == false)
    }

    // MARK: - PermissionRequestPresentationDestination Equatable

    @Test func presentationDestinationsAreEquatable() {
        #expect(PermissionRequestPresentationDestination.alreadyGranted == .alreadyGranted)
        #expect(PermissionRequestPresentationDestination.systemPrompt == .systemPrompt)
        #expect(PermissionRequestPresentationDestination.systemSettings == .systemSettings)
        #expect(PermissionRequestPresentationDestination.systemPrompt != .systemSettings)
        #expect(PermissionRequestPresentationDestination.alreadyGranted != .systemPrompt)
    }
}
