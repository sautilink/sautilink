package com.sautilink.nativeapp.ui.components

import org.junit.Assert.*
import org.junit.Test

class NativeVideoGatewayRecoveryTest {
    private val id = "00000000-0000-4000-8000-000000000001"
    private val other = "00000000-0000-4000-8000-000000000002"
    private val origin = "https://sautilink.com"
    private fun read() = NativePlaybackRead().apply {
        ownerId = "account"; bearer = "memory-only-token"; sourceAttempt = attempt
        source = NativeVideoSource(id, "$origin/api/sauti-media/$id/hls/m_example?c=fixture.${"a".repeat(43)}", true, Long.MAX_VALUE)
    }
    private fun recover(value: NativePlaybackRead, code: Int? = 502, owner: String? = "account", path: String = "/api/sauti-media/$id") =
        recoverNativeVideoGatewayFailure(value, owner, origin, id, path, code, 123_456L)

    @Test fun aGatewayFailureChangesOnlyThisReadToTheAuthorizedFileAndExplicitRetryRechecksStream() {
        for (code in listOf(500, 502, 503, 504)) {
            val value = read()
            assertTrue(recover(value, code))
            assertEquals("$origin/api/sauti-media/$id", value.source?.url)
            assertFalse(value.source!!.hls)
            assertEquals("memory-only-token", value.bearer)
            assertEquals(123_456L, value.resolvedAtMillis)
            assertFalse(recover(value, code))
            value.retry()
            assertNull(value.gatewayFallbackPath)
            assertNotEquals(value.attempt, value.sourceAttempt)
        }
    }
    @Test fun authorizationNotFoundAndOtherErrorsNeverTurnIntoOriginalFileAccess() {
        for (code in listOf(null, 400, 401, 403, 404, 408, 410, 416, 429)) {
            val value = read(); val original = value.source
            assertFalse(recover(value, code))
            assertSame(original, value.source)
        }
        assertFalse(recover(read().apply { denied = true }))
    }
    @Test fun changedAccountsMediaAndUnsafeRoutesCannotRecoverTheOldRead() {
        assertFalse(recover(read(), owner = null))
        assertFalse(recover(read(), owner = "other-account"))
        assertFalse(recover(read(), path = "/api/sauti-media/$other"))
        assertFalse(recover(read(), path = "/api/sauti-media/$id?token=secret"))
        assertFalse(recover(read().apply { source = source!!.copy(mediaId = other) }))
        assertFalse(recover(read().apply { source = source!!.copy(url = "https://example.com/video.m3u8") }))
        assertFalse(recover(read().apply { attempt++ }))
    }
}
