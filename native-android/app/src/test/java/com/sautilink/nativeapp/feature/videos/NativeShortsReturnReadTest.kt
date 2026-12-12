package com.sautilink.nativeapp.feature.videos

import com.sautilink.nativeapp.ui.components.*
import kotlinx.coroutines.*
import org.junit.Assert.*
import org.junit.Test

class NativeShortsReturnReadTest {
    private val origin = "https://sautilink.com"
    private val id = "00000000-0000-4000-8000-000000000001"
    private val url = "$origin/api/sauti-media/$id/hls/m_master?c=payload.${"a".repeat(43)}"
    private fun read(): NativePlaybackRead {
        val now = System.currentTimeMillis()
        val primary = NativePlaybackBootstrap(mutableMapOf(url to "#EXTM3U\n".toByteArray()), now)
        return NativePlaybackRead().apply {
            ownerId = "viewer"; bearer = "test-token"; sourceAttempt = 0; resolvedAtMillis = now
            source = NativeVideoSource(id, url, true, now + 300_000L, bootstrap = primary)
            returnBootstrap = primary.reserveForReturn(now)
        }
    }
    private fun session(scope: CoroutineScope, owner: String = "viewer") = NativeShortsSession(owner,
        ShortsReactionController(scope, { true }, { _, _ -> false }, { _, _, _ -> }), {})

    @Test fun restartedCompositionCanReadAgainWithoutSharingConsumedBootstrapBytes() {
        val scope = CoroutineScope(SupervisorJob() + Dispatchers.Unconfined)
        val session = session(scope)
        try {
            session.offerReturnRead(id, read())
            val abandoned = requireNotNull(session.readForReturn(id, origin))
            abandoned.source?.bootstrap?.clear()
            val mounted = requireNotNull(session.readForReturn(id, origin))
            val duplicatePost = requireNotNull(session.readForReturn(id, origin))
            assertNotSame(mounted, duplicatePost)
            assertNotSame(mounted.source?.bootstrap, duplicatePost.source?.bootstrap)
            val now = System.currentTimeMillis()
            assertNotNull(mounted.source?.bootstrap?.consume(url, now + 300_000L, now))
            assertNull(mounted.source?.bootstrap?.consume(url, now + 300_000L, now))
            assertNotNull(duplicatePost.source?.bootstrap?.consume(url, now + 300_000L, now))
        } finally { session.close(); scope.cancel() }
    }

    @Test fun returnReadsRejectOtherOwnersOriginsAndClosedSessions() {
        val scope = CoroutineScope(SupervisorJob() + Dispatchers.Unconfined)
        val session = session(scope)
        val other = session(scope, "another-viewer")
        try {
            other.offerReturnRead(id, read())
            assertNull(other.readForReturn(id, origin))
            session.offerReturnRead(id, read())
            assertNull(session.readForReturn(id, "https://test.sautilink.com"))
            assertNotNull(session.readForReturn(id, origin))
            session.close()
            assertNull(session.readForReturn(id, origin))
        } finally { session.close(); other.close(); scope.cancel() }
    }
}
