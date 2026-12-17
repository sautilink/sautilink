package com.sautilink.nativeapp.ui.components

import kotlinx.coroutines.*
import org.json.JSONObject
import org.junit.Assert.*
import org.junit.Test
import java.util.Base64

class NativePlaybackDescriptorWindowTest {
    private val owner = "11111111-1111-4111-8111-111111111111"
    private val id = "00000000-0000-4000-8000-000000000001"
    private val next = "00000000-0000-4000-8000-000000000002"
    private val origin = "https://sautilink.com"
    private var now = 1_792_540_000_000L
    private var elapsed = 100L
    private fun token(suffix: String = "signature") = "header." + Base64.getUrlEncoder().withoutPadding()
        .encodeToString(JSONObject().put("exp", (now + 3_600_000L) / 1000L).toString().toByteArray()) + ".$suffix"
    private fun source(media: String = id, bootstrap: NativePlaybackBootstrap? = null) = NativeResolvedPlayback(
        NativeVideoSource(media, "$origin/api/sauti-media/$media/hls/m_example?c=payload.${"a".repeat(43)}",
            true, now + 300_000L, cacheKey = owner, bootstrap = bootstrap), now)
    private fun window(limit: Int = 12) = NativePlaybackDescriptorWindow(owner, limit, { now }, { elapsed })
    private suspend fun resolve(window: NativePlaybackDescriptorWindow, media: String = id,
        credential: String = token(), cached: Boolean = true, current: () -> Boolean = { true },
        load: suspend () -> NativeResolvedPlayback) = window.resolve(owner, origin, "/api/sauti-media/$media/playback",
            credential, cached, current, load)

    @Test fun prefetchAndVisibleRendererShareOneRequestAndIndependentBootstrapCopies() = runBlocking {
        val window = window(); var requests = 0
        val started = CompletableDeferred<Unit>(); val finish = CompletableDeferred<Unit>()
        val uri = "$origin/api/sauti-media/$id/hls/m_example?c=payload.${"a".repeat(43)}"
        val first = async(start = CoroutineStart.UNDISPATCHED) {
            resolve(window) { requests++; started.complete(Unit); finish.await()
                source(bootstrap = NativePlaybackBootstrap(mutableMapOf(uri to byteArrayOf(1, 2, 3)), now)) }
        }
        started.await()
        val second = async(start = CoroutineStart.UNDISPATCHED) { resolve(window) { error("Duplicate request") } }
        finish.complete(Unit)
        val a = first.await(); val b = second.await()
        assertEquals(1, requests); assertNotSame(a.source.bootstrap, b.source.bootstrap)
        assertArrayEquals(byteArrayOf(1, 2, 3), a.source.bootstrap!!.consume(uri, now + 300_000L, now))
        assertArrayEquals(byteArrayOf(1, 2, 3), b.source.bootstrap!!.consume(uri, now + 300_000L, now))
        assertEquals(0, window.pendingForTest())
    }
    @Test fun tokenRotationRetryExpiryAndBoundedLifetimeRequireNewMetadata() = runBlocking {
        val window = window(); var requests = 0
        suspend fun get(token: String = token(), cached: Boolean = true) = resolve(window, credential = token, cached = cached) { requests++; source() }
        val credential = token()
        get(credential); get(credential); assertEquals(1, requests)
        get(token("rotated")); assertEquals(2, requests)
        get(token("rotated"), cached = false); assertEquals(3, requests)
        elapsed += 120_001L; get(token("rotated")); assertEquals(4, requests)
        now += 260_000L; get(token("rotated")); assertEquals(5, requests)
    }
    @Test fun aCancelledPrefetchDoesNotPoisonTheVisibleWaiterOrKeepALock() = runBlocking {
        val window = window(); val began = CompletableDeferred<Unit>()
        val prefetch = launch(start = CoroutineStart.UNDISPATCHED) {
            resolve(window) { began.complete(Unit); awaitCancellation() }
        }
        began.await()
        var requests = 0
        val visible = async(start = CoroutineStart.UNDISPATCHED) { resolve(window) { requests++; source() } }
        prefetch.cancelAndJoin()
        assertEquals(id, visible.await().source.mediaId)
        assertEquals(1, requests); assertEquals(0, window.pendingForTest())
    }
    @Test fun logoutRejectsPendingResultsAndNewRequests() = runBlocking {
        val window = window(); val began = CompletableDeferred<Unit>(); val release = CompletableDeferred<Unit>()
        val pending = async(start = CoroutineStart.UNDISPATCHED) {
            runCatching { resolve(window) { began.complete(Unit); release.await(); source() } }
        }
        began.await(); window.close(); release.complete(Unit)
        assertTrue(pending.await().exceptionOrNull() is CancellationException)
        assertTrue(runCatching { resolve(window) { error("Must not fetch") } }.exceptionOrNull() is CancellationException)
        assertEquals(0, window.sizeForTest()); assertEquals(0, window.pendingForTest())
    }
    @Test fun lruAndInvalidationDiscardOnlyTheSelectedMetadata() = runBlocking {
        val window = window(1); var requests = 0
        suspend fun get(media: String) = resolve(window, media) { requests++; source(media) }
        get(id); get(next); assertEquals(1, window.sizeForTest())
        get(id); assertEquals(3, requests)
        window.invalidate(origin, "/api/sauti-media/$id/playback")
        get(id); assertEquals(4, requests)
    }
    @Test fun retainedMetadataDoesNotExtendManifestBootstrapDeadline() = runBlocking {
        val window = window(); var requests = 0
        val uri = "$origin/api/sauti-media/$id/hls/m_example?c=payload.${"a".repeat(43)}"
        val credential = token()
        resolve(window, credential = credential) { requests++; source(bootstrap = NativePlaybackBootstrap(mutableMapOf(uri to byteArrayOf(1)), now)) }
        now += 6_000L; elapsed += 6_000L
        val cached = resolve(window, credential = credential) { error("Descriptor still valid") }
        assertNull(cached.source.bootstrap); assertEquals(1, requests)
    }
    @Test fun foreignOwnerAndNoLongerVisibleRequestsCannotLoad() = runBlocking {
        val window = window()
        assertTrue(runCatching { window.resolve("different", origin, "/api/sauti-media/$id/playback", token(), true,
            { true }) { error("Foreign owner") } }.exceptionOrNull() is CancellationException)
        assertTrue(runCatching { resolve(window, current = { false }) { error("No longer visible") } }.exceptionOrNull() is CancellationException)
        assertEquals(0, window.pendingForTest())
    }
}
