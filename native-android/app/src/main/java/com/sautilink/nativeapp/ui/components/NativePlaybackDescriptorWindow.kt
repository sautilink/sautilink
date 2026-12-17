package com.sautilink.nativeapp.ui.components

import androidx.compose.runtime.staticCompositionLocalOf
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.currentCoroutineContext
import kotlinx.coroutines.ensureActive
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock

internal val LocalNativePlaybackDescriptorWindow = staticCompositionLocalOf<NativePlaybackDescriptorWindow?> { null }
internal data class NativeResolvedPlayback(val source: NativeVideoSource, val resolvedAtMillis: Long)

/** Account-session metadata, never an HTTP/media cache or a permission substitute.
 * Prefetch and the visible renderer share one cancellable request for the exact
 * authorized endpoint. Every caller receives its own bootstrap copy, retaining
 * the original five-second deadline. Tokens/URLs never go to disk or diagnostics.
 */
internal class NativePlaybackDescriptorWindow(
    private val owner: String?,
    private val maxEntries: Int = 12,
    private val wallClock: () -> Long = System::currentTimeMillis,
    private val monotonicClock: () -> Long = { System.nanoTime() / 1_000_000L },
) {
    private data class Entry(val read: NativePlaybackRead, val at: Long)
    private class Flight { val mutex = Mutex(); var users = 0 }
    private val lock = Any()
    private val entries = LinkedHashMap<String, Entry>(16, .75f, true)
    private val flights = mutableMapOf<String, Flight>()
    private var closed = false
    init { require(maxEntries in 1..24) }

    suspend fun resolve(account: String, origin: String, path: String, token: String,
        allowCached: Boolean, current: () -> Boolean,
        load: suspend () -> NativeResolvedPlayback): NativeResolvedPlayback {
        require(trustedPlaybackMetadataPath(path))
        val key = origin + path
        val mediaId = path.removeSuffix("/playback").substringAfterLast('/')
        fun checkCurrent() {
            if (synchronized(lock) { closed || account != owner } || !current())
                throw CancellationException("Playback session changed")
        }
        currentCoroutineContext().ensureActive(); checkCurrent()
        val flight = synchronized(lock) { flights.getOrPut(key) { Flight() }.also { it.users++ } }
        try {
            return flight.mutex.withLock {
                currentCoroutineContext().ensureActive(); checkCurrent()
                val cached = synchronized(lock) {
                    val now = wallClock()
                    entries[key]?.takeIf { entry ->
                        allowCached && monotonicClock() - entry.at in 0L..120_000L &&
                            entry.read.bearer == token &&
                            nativePlaybackReusableDelay(entry.read, account, mediaId, origin, path, now) != null
                    }?.let { copy(it.read, now) }
                }
                if (cached != null) return@withLock cached
                // Explicit retry never consumes an older cached success.
                synchronized(lock) { entries.remove(key)?.read?.source?.bootstrap?.clear() }
                val fresh = load()
                currentCoroutineContext().ensureActive(); checkCurrent()
                require(fresh.source.mediaId == mediaId)
                val now = wallClock()
                val retained = NativePlaybackRead().apply {
                    ownerId = account; bearer = token; sourceAttempt = attempt
                    resolvedAtMillis = fresh.resolvedAtMillis
                    source = fresh.source.copy(bootstrap = fresh.source.bootstrap?.copyWithinDeadline(now))
                }
                synchronized(lock) {
                    if (closed || account != owner) throw CancellationException("Playback session changed")
                    entries[key] = Entry(retained, monotonicClock())
                    while (entries.size > maxEntries)
                        entries.remove(entries.keys.first())?.read?.source?.bootstrap?.clear()
                }
                fresh
            }
        } finally {
            synchronized(lock) {
                flight.users--
                if (flight.users == 0 && flights[key] === flight) flights.remove(key)
            }
        }
    }

    private fun copy(read: NativePlaybackRead, now: Long): NativeResolvedPlayback = NativeResolvedPlayback(
        requireNotNull(read.source).let { it.copy(bootstrap = it.bootstrap?.copyWithinDeadline(now)) }, read.resolvedAtMillis)

    fun invalidate(origin: String, path: String) = synchronized(lock) {
        entries.remove(origin + path)?.read?.source?.bootstrap?.clear()
        Unit
    }
    fun close() = synchronized(lock) {
        closed = true
        entries.values.forEach { it.read.source?.bootstrap?.clear() }
        entries.clear()
    }
    internal fun sizeForTest(): Int = synchronized(lock) { entries.size }
    internal fun pendingForTest(): Int = synchronized(lock) { flights.size }
}
