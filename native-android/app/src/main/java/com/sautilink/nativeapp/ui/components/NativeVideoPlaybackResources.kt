package com.sautilink.nativeapp.ui.components

import android.content.Context
import android.net.Uri
import androidx.media3.common.util.UnstableApi
import androidx.media3.database.StandaloneDatabaseProvider
import androidx.media3.datasource.DataSource
import androidx.media3.datasource.DataSpec
import androidx.media3.datasource.TransferListener
import androidx.media3.datasource.cache.CacheDataSource
import androidx.media3.datasource.cache.LeastRecentlyUsedCacheEvictor
import androidx.media3.datasource.cache.SimpleCache
import java.io.Closeable
import java.io.File
import java.io.IOException
import java.security.MessageDigest
import java.util.UUID
import java.util.concurrent.atomic.AtomicBoolean
import java.util.concurrent.ConcurrentHashMap

/** Every player owns its live authorization. An optional session replay binding
 * retains only HLS bytes after disposal; each new player must first obtain its
 * own descriptor/grant. MP4 bytes remain private to this player. Index keys are
 * salted hashes, never credentials, accounts, signed URLs or caller cache keys.
 */
@androidx.annotation.OptIn(markerClass = [UnstableApi::class])
internal class NativeVideoPlaybackResources(
    context: Context,
    upstream: DataSource.Factory,
    private val sessionActive: () -> Boolean,
    maxBytes: Long = 32L * 1024 * 1024,
    private val representationPins: NativeVideoRepresentationPins = NativeVideoRepresentationPins(),
    val hlsGrants: NativeHlsGrantRegistry = NativeHlsGrantRegistry(),
    private val replay: NativeVideoReplayBinding? = null,
) : Closeable {
    private val active = AtomicBoolean(true)
    private val salt = UUID.randomUUID().toString()
    private val directory = lazy { runCatching { ActiveVideoCacheDirectories.reserve(context.cacheDir) }.getOrNull() }
    private data class Store(val cache: SimpleCache, val database: StandaloneDatabaseProvider)
    private val store = lazy { directory.value?.let { createStore(context, it, maxBytes) } }
    private val cached: DataSource.Factory? by lazy { store.value?.let {
        CacheDataSource.Factory()
            .setCache(it.cache)
            .setUpstreamDataSourceFactory(RequestUriSourceFactory(upstream))
            .setCacheKeyFactory { spec -> hashCacheIdentity(salt, checkNotNull(spec.key)) }
            .setFlags(CacheDataSource.FLAG_BLOCK_ON_CACHE or CacheDataSource.FLAG_IGNORE_CACHE_ON_ERROR)
    } }
    private data class CacheRoute(val factory: DataSource.Factory, val identity: String,
        val allowed: () -> Boolean = { true }, val release: () -> Unit = {})
    init { if (replay == null) store.value } // Preserve default per-player behavior.

    val dataSourceFactory = DataSource.Factory {
        SessionSource(upstream, { spec -> cacheRoute(spec, upstream) }, ::allowedRequest) { active.get() && sessionActive() }
    }

    private fun cacheRoute(spec: DataSpec, upstream: DataSource.Factory): CacheRoute? {
        val identity = identityFor(spec) ?: return null
        if (replay != null && spec.uri.path?.contains("/hls/") == true) {
            // cacheIdentity is available only through THIS resource's currently
            // authorized registry. Neither an old URL nor a caller key can open
            // pooled bytes before a new descriptor has populated that registry.
            val lease = replay.pool.acquire(replay.scope, identity) ?: return null
            if (!active.get() || !lease.admit(identity)) { lease.close(); return null }
            return try {
                val factory = CacheDataSource.Factory().setCache(lease.cache)
                    .setUpstreamDataSourceFactory(RequestUriSourceFactory(upstream))
                    .setCacheKeyFactory { data -> hashCacheIdentity(lease.salt, checkNotNull(data.key)) }
                    .setFlags(CacheDataSource.FLAG_BLOCK_ON_CACHE or CacheDataSource.FLAG_IGNORE_CACHE_ON_ERROR)
                if (NativeVideoReplayProbe.enabled) {
                    val replayIdentity = nativeVideoReplayIdentity(identity)
                    fun report(stage: NativeVideoReplayStage, bytes: Long = 0L, cacheBytes: Long = -1L, detail: Int = 0) {
                        NativeVideoReplayProbe.mark(stage, mediaId = replayIdentity?.content?.substringAfterLast('/'),
                            ownerEpoch = lease.diagnosticOwnerEpoch, poolEpoch = lease.diagnosticPoolEpoch,
                            storeEpoch = lease.diagnosticStoreEpoch, generation = replayIdentity?.generation,
                            identity = identity, bytes = bytes, cacheBytes = cacheBytes, detail = detail)
                    }
                    factory.setEventListener(object : CacheDataSource.EventListener {
                        override fun onCachedBytesRead(cacheSizeBytes: Long, cachedBytesRead: Long) {
                            report(NativeVideoReplayStage.CACHE_HIT, cachedBytesRead, cacheSizeBytes)
                        }
                        override fun onCacheIgnored(reason: Int) {
                            report(NativeVideoReplayStage.CACHE_IGNORED, detail = reason)
                        }
                    })
                }
                CacheRoute(factory, identity, lease::active, release = lease::close)
            } catch (error: Exception) {
                lease.close()
                throw error
            }
        }
        return cached?.let { CacheRoute(it, identity) }
    }

    private fun identityFor(spec: DataSpec): String? {
        if (spec.httpMethod != DataSpec.HTTP_METHOD_GET || spec.httpBody != null) return null
        val mp4 = spec.uri.toString().takeIf { cacheableVideoUri(spec.uri) }
        if (mp4 != null) return mp4.takeIf { representationPins.admit(it) }
        val hls = hlsGrants.cacheIdentity(spec.uri.toString()) ?: return null
        // Generation-bound pooled HLS has its own per-store identity budget.
        // The viewer-wide MP4 pins must not permanently exclude later clips.
        return if (replay != null) hls else hls.takeIf { representationPins.admit(it) }
    }

    private fun allowedRequest(spec: DataSpec): Boolean =
        if (spec.uri.path?.contains("/hls/") == true) hlsGrants.allows(spec.uri.toString()) else true

    private fun createStore(context: Context, directory: File, maxBytes: Long): Store? {
        var database: StandaloneDatabaseProvider? = null
        var cache: SimpleCache? = null
        return try {
            if (maxBytes <= 0L) throw IOException("Video cache is disabled")
            database = StandaloneDatabaseProvider(context.applicationContext)
            cache = SimpleCache(directory, LeastRecentlyUsedCacheEvictor(maxBytes), database)
            cache.checkInitialization()
            Store(cache, database)
        } catch (_: Exception) {
            runCatching { cache?.release() }
            runCatching { if (database != null) SimpleCache.delete(directory, database) else directory.deleteRecursively() }
            runCatching { database?.close() }
            ActiveVideoCacheDirectories.release(directory)
            null // Storage pressure or an unavailable cache never prevents online playback.
        }
    }

    override fun close() {
        if (!active.compareAndSet(true, false)) return
        NativeVideoReplayProbe.mark(NativeVideoReplayStage.RESOURCE_CLOSE,
            ownerEpoch = replay?.pool?.diagnosticOwnerEpoch ?: 0L, poolEpoch = replay?.pool?.diagnosticEpoch ?: 0L)
        // Pooled leases belong to DataSource.open/close. Mark reads invalid now,
        // but let each loader close its delegate before releasing its lease:
        // asynchronous player teardown must not evict a still-open cache span.
        val privateStore = if (store.isInitialized()) store.value else null
        val privateDirectory = if (directory.isInitialized()) directory.value else null
        runCatching { privateStore?.cache?.release() }
        runCatching { if (privateStore != null && privateDirectory != null) SimpleCache.delete(privateDirectory, privateStore.database) }
        runCatching { privateStore?.database?.close() }
        privateDirectory?.let { ActiveVideoCacheDirectories.release(it) }
        representationPins.clear()
        hlsGrants.clear()
    }

    private class SessionSource(
        private val upstream: DataSource.Factory,
        private val cachedRoute: (DataSpec) -> CacheRoute?,
        private val requestAllowed: (DataSpec) -> Boolean,
        private val allowed: () -> Boolean,
    ) : DataSource {
        private var delegate: DataSource? = null
        private var request: DataSpec? = null
        private var cacheAllowed: (() -> Boolean)? = null
        private var cacheLease: CacheRoute? = null
        private val listeners = mutableListOf<TransferListener>()

        override fun addTransferListener(transferListener: TransferListener) {
            listeners += transferListener
            delegate?.addTransferListener(transferListener)
        }

        override fun open(dataSpec: DataSpec): Long {
            check(delegate == null)
            request = dataSpec
            checkSession()
            return try {
                val route = cachedRoute(dataSpec)
                cacheLease = route
                cacheAllowed = route?.allowed
                checkSession()
                val source = (route?.factory ?: upstream).createDataSource()
                delegate = source
                listeners.forEach(source::addTransferListener)
                // The caller's DataSpec.key cannot alias qualities or distinct videos.
                val opened = source.open(if (route != null) dataSpec.buildUpon().setKey(route.identity).build() else dataSpec)
                checkSession()
                opened
            } catch (error: Exception) {
                runCatching { delegate?.close() }
                delegate = null
                cacheLease?.release?.invoke(); cacheLease = null; cacheAllowed = null
                throw error
            }
        }

        override fun read(buffer: ByteArray, offset: Int, length: Int): Int {
            checkSession()
            val count = checkNotNull(delegate).read(buffer, offset, length)
            if (!allowed() || request?.let(requestAllowed) == false || cacheAllowed?.invoke() == false) {
                if (count > 0) buffer.fill(0, offset, offset + count)
                throw IOException("Video playback session ended")
            }
            return count
        }

        override fun getUri(): Uri? = delegate?.uri
        override fun getResponseHeaders(): Map<String, List<String>> = delegate?.responseHeaders ?: emptyMap()
        override fun close() {
            try { delegate?.close() } finally {
                delegate = null; request = null
                cacheLease?.release?.invoke(); cacheLease = null; cacheAllowed = null
            }
        }
        private fun checkSession() {
            if (!allowed() || request?.let(requestAllowed) == false || cacheAllowed?.invoke() == false)
                throw IOException("Video playback authorization ended")
        }
    }
}

/** At most 128 identities enter one live cache. Keep their tiny representation
 * records even after byte eviction, avoiding cache-listener races and lock-order
 * inversions. Further identities play online without caching. The adapter keeps
 * only 32 additional uncached records, so both metadata and stored bytes are bounded.
 */
internal class NativeVideoRepresentationPins(private val maxCachedKeys: Int = 128) {
    private val retained = ConcurrentHashMap<String, Boolean>()
    @Synchronized fun admit(identity: String): Boolean {
        if (retained.containsKey(identity)) return true
        if (maxCachedKeys <= 0 || retained.size >= maxCachedKeys) return false
        retained[identity] = true
        return true
    }
    fun retains(identity: String): Boolean = retained.containsKey(identity)
    fun clear() { retained.clear() }
}

/** CacheDataSource persists a redirected URI in its index. Keep the request URI
 * for cached segments; the validated upstream independently forbids redirects.
 */
@androidx.annotation.OptIn(markerClass = [UnstableApi::class])
private class RequestUriSourceFactory(private val upstream: DataSource.Factory) : DataSource.Factory {
    override fun createDataSource(): DataSource {
        val source = upstream.createDataSource()
        return object : DataSource {
            private var requestUri: Uri? = null
            override fun addTransferListener(transferListener: TransferListener) = source.addTransferListener(transferListener)
            override fun open(dataSpec: DataSpec): Long {
                requestUri = dataSpec.uri
                return source.open(dataSpec)
            }
            override fun read(buffer: ByteArray, offset: Int, length: Int) = source.read(buffer, offset, length)
            override fun getUri(): Uri? = requestUri
            override fun getResponseHeaders(): Map<String, List<String>> = source.responseHeaders
            override fun close() {
                try { source.close() } finally { requestUri = null }
            }
        }
    }
}

/** Cache index identity has a random per-player namespace; no token goes to disk. */
internal fun hashCacheIdentity(salt: String, identity: String): String {
    val hash = MessageDigest.getInstance("SHA-256").digest("$salt|$identity".toByteArray(Charsets.UTF_8))
    val alphabet = "0123456789abcdef"
    return String(CharArray(hash.size * 2) { index ->
        val value = hash[index / 2].toInt() and 0xff
        alphabet[if (index % 2 == 0) value ushr 4 else value and 15]
    })
}

/** Only immutable canonical published MP4 paths enter the default cache. */
internal fun cacheableVideoUri(uri: Uri): Boolean =
    uri.scheme == "https" && uri.host in setOf("sautilink.com", "test.sautilink.com") &&
        uri.port == -1 && uri.userInfo == null && uri.fragment == null && uri.encodedPath == uri.path &&
        uri.path?.matches(Regex("/api/sauti-media/[a-fA-F0-9]{8}(?:-[a-fA-F0-9]{4}){3}-[a-fA-F0-9]{12}")) == true &&
        (uri.encodedQuery == null || uri.encodedQuery?.matches(Regex("quality=(240|360|480|720|1080)")) == true)

/** Crash leftovers are removed on the next cache creation. Only our generated UUID
 * directories directly under this cache root qualify; active players are retained.
 */
private object ActiveVideoCacheDirectories {
    private val live = mutableSetOf<String>()
    private val name = Regex("active-video-[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}")
    @Synchronized fun reserve(root: File): File {
        val parent = root.canonicalFile
        val directory = File(parent, "active-video-${UUID.randomUUID()}")
        live += directory.absolutePath
        runCatching {
            parent.listFiles().orEmpty().forEach { old ->
                if (name.matches(old.name) && old.absolutePath !in live && old.canonicalFile == old.absoluteFile &&
                    old.canonicalFile.parentFile == parent) runCatching { old.deleteRecursively() }
            }
        }
        return directory
    }
    @Synchronized fun release(directory: File) { live -= directory.absolutePath }
}
