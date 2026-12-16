package com.sautilink.nativeapp.feature.home

import android.graphics.Bitmap
import androidx.compose.runtime.staticCompositionLocalOf
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock

/** The current profile keeps only its own small set of pixels while lazy rows leave composition. */
internal class ProfileImageRetention(val prefix: String) {
    val cache = SessionImagePreviewCache<Bitmap>(4 * 1024 * 1024, { it.byteCount }, Long.MAX_VALUE, maxEntries = 4)
}
internal val LocalProfileImageRetention = staticCompositionLocalOf<ProfileImageRetention?> { null }

/** Waiters use their own cancellable scope and check the cache again after acquiring the lock. */
internal class SessionImageReadCoalescer {
    private class Entry(val mutex: Mutex = Mutex(), var users: Int = 0)
    private val entries = mutableMapOf<String, Entry>()
    suspend fun <T> read(key: String, cached: () -> T?, fetch: suspend () -> T): T {
        val entry = synchronized(entries) { entries.getOrPut(key) { Entry() }.also { it.users++ } }
        try { return entry.mutex.withLock { cached() ?: fetch() } }
        finally { synchronized(entries) { if (--entry.users == 0) entries.remove(key) } }
    }
}
internal val sessionImageReads = SessionImageReadCoalescer()
