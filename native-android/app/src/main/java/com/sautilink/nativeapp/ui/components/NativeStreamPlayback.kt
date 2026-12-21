package com.sautilink.nativeapp.ui.components

import androidx.compose.runtime.*
import com.sautilink.nativeapp.feature.auth.StagingAuthClient
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.currentCoroutineContext
import kotlinx.coroutines.delay
import kotlinx.coroutines.ensureActive
import kotlinx.coroutines.sync.Semaphore
import kotlinx.coroutines.sync.withPermit
import kotlinx.coroutines.suspendCancellableCoroutine
import okhttp3.Call
import okhttp3.Callback
import okhttp3.OkHttpClient
import okhttp3.Request
import okhttp3.Response
import org.json.JSONObject
import java.io.IOException
import java.net.URI
import java.util.concurrent.TimeUnit
import kotlin.coroutines.resume
import kotlin.coroutines.resumeWithException

internal enum class NativeVideoStartupStage { VIEWPORT_INTENT, TOKEN_BEGIN, TOKEN_READY,
    DESCRIPTOR_BEGIN, DESCRIPTOR_HEADERS, DESCRIPTOR_READY, RESOURCES_BEGIN, RESOURCES_READY, PLAYER_BEGIN, PLAYER_READY, SOURCE_PREPARE, FIRST_FRAME,
    HTTP_BEGIN, HTTP_HEADERS, HTTP_FIRST_BYTE, HTTP_COMPLETE, BOOTSTRAP_HIT, FAILURE,
    HANDOFF_TAP, HANDOFF_READY, HANDOFF_CLAIM, SURFACE_BIND_BEGIN, SURFACE_BIND_END, SURFACE_DETACH_BEGIN, SURFACE_DETACH_END,
    PRELOAD_READY, PRELOAD_HIT, PRELOAD_MISS, PRELOAD_POLICY, RETURN_TAP,
    RETURN_READ_CACHED, RETURN_READ_ADOPTED, RETURN_READ_MISS, ENGINE_RETIRE_BEGIN, ENGINE_RETIRE_END, RETURN_PLAYER_CLAIM, PAGE_CHANGED }
internal enum class NativeVideoStartupRequest { NONE, MANIFEST, INITIALIZATION, SEGMENT, MP4 }
internal enum class NativeVideoServerTiming { RLS, READY, HLS, EDGE }
internal data class NativeVideoPreloadObservation(val playing: Boolean, val bufferedMs: Long,
    val metered: Boolean, val measuredMbps: Double?, val saveData: Boolean,
    val stressed: Boolean, val qualityAligned: Boolean, val permitted: Boolean)
internal data class NativeVideoStartupEvent(val mediaId: String, val stage: NativeVideoStartupStage,
    val request: NativeVideoStartupRequest, val requestId: Long, val elapsedNanos: Long,
    val durationMillis: Long, val bytes: Long, val status: Int,
    val serverTiming: Map<NativeVideoServerTiming, Double> = emptyMap(),
    val preload: NativeVideoPreloadObservation? = null)

internal fun nativeVideoServerTimings(headers: Map<String, List<String>>): Map<NativeVideoServerTiming, Double> {
    val text = headers.entries.firstOrNull { it.key.equals("Server-Timing", true) }?.value?.joinToString(",") ?: return emptyMap()
    if (text.length > 4_096) return emptyMap()
    val result = linkedMapOf<NativeVideoServerTiming, Double>()
    val metric = Regex("(rls|ready|hls|edge)\\s*;\\s*dur=([0-9]{1,7}(?:\\.[0-9]{1,3})?)")
    for (part in text.split(',').take(16)) {
        val match = metric.matchEntire(part.trim()) ?: continue
        val value = match.groupValues[2].toDoubleOrNull()?.takeIf { it.isFinite() && it in 0.0..600_000.0 } ?: continue
        val phase = NativeVideoServerTiming.valueOf(match.groupValues[1].uppercase())
        result.putIfAbsent(phase, value)
    }
    return result
}

/** Disabled unless an operator instrumentation test installs a memory-only sink.
 * Events have fixed stages/numbers; URLs, queries, credentials and bodies cannot
 * enter this contract. Normal app runs produce no startup logs or timing work.
 */
internal object NativeVideoStartupProbe {
    @Volatile var observer: ((NativeVideoStartupEvent) -> Unit)? = null
    private val requests = java.util.concurrent.atomic.AtomicLong()
    fun mark(mediaId: String, stage: NativeVideoStartupStage,
        request: NativeVideoStartupRequest = NativeVideoStartupRequest.NONE, requestId: Long = 0L,
        durationMillis: Long = 0L, bytes: Long = 0L, status: Int = 0,
        serverTiming: Map<NativeVideoServerTiming, Double> = emptyMap(),
        preload: NativeVideoPreloadObservation? = null) {
        val sink = observer ?: return
        runCatching { sink(NativeVideoStartupEvent(mediaId, stage, request, requestId,
            System.nanoTime(), durationMillis.coerceAtLeast(0L), bytes.coerceAtLeast(0L),
            status.takeIf { it in 100..599 } ?: 0,
            serverTiming.filterValues { it.isFinite() && it in 0.0..600_000.0 }, preload)) }
    }
    fun nextRequestId(): Long = if (observer == null) 0L else requests.incrementAndGet()
}

/** The backend chooses HLS explicitly after processing. A URL suffix never guesses its type. */
internal data class NativeVideoSource(
    val mediaId: String,
    val url: String,
    val hls: Boolean,
    val expiresAtMillis: Long? = null,
    val qualities: List<Int> = emptyList(),
    val cacheKey: String? = null,
    val bootstrap: NativePlaybackBootstrap? = null,
) {
    val gatewayPrefix: String? get() = if (hls) URI(url).let { it.scheme + "://" + it.host + it.rawPath.substringBeforeLast('/') + "/" } else null
}

private val playbackUuid = "[a-fA-F0-9]{8}(?:-[a-fA-F0-9]{4}){3}-[a-fA-F0-9]{12}"
private val playbackOrigins = setOf("https://sautilink.com", "https://test.sautilink.com")
private val hlsGatewayPath = Regex("/api/(?:sauti-media|stories)/$playbackUuid/hls/[A-Za-z0-9_-]{1,2048}")
private val hlsGatewayCapability = Regex("c=[A-Za-z0-9_-]{1,4096}\\.[A-Za-z0-9_-]{43}")

internal fun trustedPlaybackMetadataPath(path: String): Boolean =
    Regex("/api/sauti-media/$playbackUuid/playback").matches(path) ||
        Regex("/api/stories/$playbackUuid/playback").matches(path)

/** Gateway capabilities are unforgeable server grants, bound to account/content/expiry.
 * No CDN host, redirect, encoded slash, parent path or arbitrary request may receive a bearer.
 */
internal fun authenticatedHlsUrl(origin: String, url: String): Boolean {
    if (origin !in playbackOrigins) return false
    val uri = runCatching { URI(url) }.getOrNull() ?: return false
    if (uri.scheme != "https" || uri.host != URI(origin).host || uri.port != -1 || uri.userInfo != null || uri.fragment != null) return false
    return hlsGatewayPath.matches(uri.rawPath.orEmpty()) && hlsGatewayCapability.matches(uri.rawQuery.orEmpty())
}

internal fun parseNativeVideoSource(origin: String, metadataPath: String, body: String, nowMillis: Long): NativeVideoSource {
    require(origin in playbackOrigins && trustedPlaybackMetadataPath(metadataPath)) { "Unsupported playback endpoint" }
    val root = JSONObject(body)
    require(root.optBoolean("ok", false)) { "Playback response was not successful" }
    val data = root.getJSONObject("data")
    val contentPath = metadataPath.removeSuffix("/playback")
    val mediaId = contentPath.substringAfterLast('/')
    val supplied = data.getString("url")
    val url = if (supplied.startsWith("/") && !supplied.startsWith("//")) origin + supplied else supplied
    return when (data.getString("type")) {
        "hls" -> {
            require(authenticatedHlsUrl(origin, url) && URI(url).rawPath.startsWith("$contentPath/hls/")) { "Untrusted HLS source" }
            val expiry = java.time.Instant.parse(data.getString("expires_at")).toEpochMilli()
            require(expiry > nowMillis + 5_000L && expiry <= nowMillis + 15 * 60_000L) { "Playback grant expired or exceeds its lifetime" }
            val qualities = data.optJSONArray("qualities")?.let { values ->
                (0 until values.length()).map { values.optInt(it, 0) }.filter { it in 144..4320 }.distinct().sorted()
            }.orEmpty().take(16)
            val cacheKey = data.optString("cache_key").takeIf { Regex(playbackUuid).matches(it) }
            NativeVideoSource(mediaId, url, true, expiry, qualities, cacheKey,
                parseNativePlaybackBootstrap(origin, contentPath, url, data.optJSONObject("bootstrap"), nowMillis))
        }
        "mp4" -> {
            require(metadataPath.startsWith("/api/sauti-media/") && url == origin + contentPath && authenticatedVideoUrl(origin, url)) { "Untrusted MP4 fallback" }
            NativeVideoSource(mediaId, url, false)
        }
        else -> throw IOException("Unsupported playback format")
    }
}

/** A descriptor can carry its already-authorized rewritten playlists and validated
 * fMP4 codec initialization once. No media samples, keys or generic HTTP cache.
 */
internal class NativePlaybackBootstrap internal constructor(
    private val entries: MutableMap<String, ByteArray>,
    private val receivedAtMillis: Long,
    private val receivedAtNanos: Long = System.nanoTime(),
    private val initializations: Set<String> = emptySet(),
) {
    private var retentionMillis = 5_000L

    /** Only fresh bundles admitted to the foreground Shorts lookahead queue
     * get its bounded two-minute lifetime. This never renews the receipt time,
     * revives expired/consumed bytes, or extends the signed grant itself. VOD
     * paths/generations are immutable; each read still checks the live registry.
     * Other playback surfaces retain their original five-second behavior.
     */
    @Synchronized internal fun retainForLookahead(nowMillis: Long): Boolean {
        val elapsed = System.nanoTime() - receivedAtNanos
        if (entries.isEmpty() || nowMillis < receivedAtMillis || nowMillis >= receivedAtMillis + 5_000L ||
            elapsed < 0L || elapsed >= 5_000_000_000L) return false
        retentionMillis = 120_000L
        return true
    }

    /** A separate single-use copy for a Home/Shorts round trip. The decoder may
     * consume/clear its own bundle without erasing this small in-memory reserve.
     * Copies always keep the original receipt/deadline, including repeat trips. */
    @Synchronized internal fun reserveForReturn(nowMillis: Long): NativePlaybackBootstrap? {
        if (!withinDeadline(nowMillis) || entries.isEmpty()) return null
        return copyEntries().also { it.retentionMillis = 120_000L }
    }
    @Synchronized internal fun copyWithinDeadline(nowMillis: Long): NativePlaybackBootstrap? =
        if (withinDeadline(nowMillis) && entries.isNotEmpty()) copyEntries() else null

    private fun withinDeadline(nowMillis: Long): Boolean {
        val elapsed = System.nanoTime() - receivedAtNanos
        return nowMillis >= receivedAtMillis && nowMillis < receivedAtMillis + retentionMillis &&
            elapsed >= 0L && elapsed < retentionMillis * 1_000_000L
    }
    private fun copyEntries() = NativePlaybackBootstrap(entries.mapValues { it.value.copyOf() }.toMutableMap(),
        receivedAtMillis, receivedAtNanos, initializations).also { it.retentionMillis = retentionMillis }

    @Synchronized internal fun consume(url: String, grantExpiry: Long, nowMillis: Long): ByteArray? {
        val elapsedNanos = System.nanoTime() - receivedAtNanos
        if (nowMillis < receivedAtMillis || nowMillis >= minOf(receivedAtMillis + retentionMillis, grantExpiry) ||
            elapsedNanos < 0L || elapsedNanos >= retentionMillis * 1_000_000L) {
            clear(); return null
        }
        return entries.remove(url)
    }
    @Synchronized internal fun clear() { entries.values.forEach { it.fill(0) }; entries.clear() }
    internal fun isInitialization(url: String): Boolean = url in initializations
}

/** Full, small codec-only ISO BMFF initialization: exactly ftyp then moov. A box
 * length never crosses the supplied bytes, and media/fragment/trailing boxes are
 * forbidden. It is not a parser for arbitrary MP4 files or a media acceptance API.
 */
internal fun nativePlaybackInitialization(bytes: ByteArray): Boolean {
    if (bytes.size !in 24..16_384) return false
    var offset = 0
    var boxes = 0
    while (offset < bytes.size) {
        if (bytes.size - offset < 8 || boxes >= 2) return false
        fun unsigned32(at: Int): Long = (0..3).fold(0L) { value, index ->
            (value shl 8) or (bytes[at + index].toLong() and 255L)
        }
        var size = unsigned32(offset)
        var header = 8
        if (size == 1L) {
            if (bytes.size - offset < 16) return false
            val high = unsigned32(offset + 8)
            if (high != 0L) return false
            size = unsigned32(offset + 12); header = 16
        }
        if (size < header || size > bytes.size - offset) return false
        val type = String(bytes, offset + 4, 4, Charsets.US_ASCII)
        if (type != if (boxes == 0) "ftyp" else "moov") return false
        if (boxes == 0 && size < header + 8L) return false
        if (boxes == 1 && size <= header) return false
        offset += size.toInt(); boxes++
    }
    return boxes == 2 && offset == bytes.size
}

internal fun parseNativePlaybackBootstrap(origin: String, contentPath: String, masterUrl: String,
    value: JSONObject?, nowMillis: Long): NativePlaybackBootstrap? {
    if (value == null) return null
    return runCatching {
    val rows = requireNotNull(value.optJSONArray("playlists"))
    require(rows.length() in 1..9)
    val entries = linkedMapOf<String, ByteArray>()
    val mapUris = linkedSetOf<String>()
    var total = 0
    fun canonicalGateway(value: String): String? {
        val url = if (value.startsWith('/') && !value.startsWith("//")) origin + value else value
        return url.takeIf { authenticatedHlsUrl(origin, it) && URI(it).rawPath.startsWith("$contentPath/hls/") }
    }
    for (index in 0 until rows.length()) {
        val row = rows.getJSONObject(index)
        val url = requireNotNull(canonicalGateway(row.getString("url")))
        val text = row.getString("body")
        require(URI(url).rawPath.substringAfterLast('/').startsWith("m_") && !entries.containsKey(url))
        require(text.startsWith("#EXTM3U\n") || text.startsWith("#EXTM3U\r\n"))
        require(text.length <= 256 * 1024 && !text.contains('\u0000'))
        val bytes = text.toByteArray(Charsets.UTF_8)
        total += bytes.size; require(total <= 256 * 1024)
        for (rawLine in text.lineSequence()) {
            val line = rawLine.trim()
            if (line.isEmpty()) continue
            if (!line.startsWith('#')) require(canonicalGateway(line) != null)
            else if (line.contains("URI=", ignoreCase = true)) {
                val attributes = Regex("(?:^|[:,])\\s*URI=\"([^\"]+)\"").findAll(line).toList()
                require(attributes.size == Regex("URI=", RegexOption.IGNORE_CASE).findAll(line).count())
                attributes.forEach {
                    val target = requireNotNull(canonicalGateway(it.groupValues[1]))
                    if (line.startsWith("#EXT-X-MAP:")) mapUris.add(target)
                }
            }
        }
        entries[url] = bytes
    }
    require(entries.containsKey(masterUrl))
    // Optional initialization failure drops only this extension; valid rewritten
    // playlists remain usable and missing MAP bytes follow normal protected HTTP.
    val initializations = runCatching {
        val inits = value.optJSONArray("initializations") ?: return@runCatching linkedMapOf<String, ByteArray>()
        require(inits.length() <= 8)
        val decoded = linkedMapOf<String, ByteArray>()
        var combined = total
        for (index in 0 until inits.length()) {
            val row = inits.getJSONObject(index)
            val url = requireNotNull(canonicalGateway(row.getString("url")))
            require(url in mapUris && URI(url).rawPath.substringAfterLast('/').startsWith("s_") && !decoded.containsKey(url))
            val base64 = row.getString("base64")
            require(base64.length in 1..21_848 && base64.length % 4 == 0)
            val bytes = java.util.Base64.getDecoder().decode(base64)
            require(java.util.Base64.getEncoder().encodeToString(bytes) == base64 && nativePlaybackInitialization(bytes))
            combined += bytes.size; require(combined <= 256 * 1024)
            decoded[url] = bytes
        }
        decoded
    }.getOrNull().orEmpty()
    entries.putAll(initializations)
    NativePlaybackBootstrap(entries, nowMillis, initializations = initializations.keys.toSet())
}.getOrNull()
}

/** Short-lived grant metadata stays in memory; cache reads cannot outlive authorization. */
internal class NativeHlsGrantRegistry(private val maxGrants: Int = 8,
    private val now: () -> Long = System::currentTimeMillis) {
    // Keep the original clock-only ABI for existing fixture/player consumers.
    constructor(now: () -> Long) : this(8, now)
    private data class Grant(val expiry: Long, val cacheKey: String?, val bootstrap: NativePlaybackBootstrap?)
    private val grants = linkedMapOf<String, Grant>()
    init { require(maxGrants in 1..64) }
    @Synchronized fun authorize(source: NativeVideoSource) {
        val prefix = source.gatewayPrefix ?: return
        val expiry = source.expiresAtMillis ?: return
        NativeVideoReplayProbe.mark(NativeVideoReplayStage.DESCRIPTOR, mediaId = source.mediaId,
            generation = source.cacheKey,
            reason = if (source.cacheKey == null) NativeVideoReplayReason.MISSING_GENERATION else NativeVideoReplayReason.NONE)
        grants.entries.removeAll { it.value.expiry <= now() }
        grants.remove(prefix)
        if (expiry > now()) grants[prefix] = Grant(expiry, source.cacheKey?.takeIf { Regex(playbackUuid).matches(it) }, source.bootstrap)
        while (grants.size > maxGrants) grants.remove(grants.keys.first())
    }
    @Synchronized fun allows(url: String): Boolean {
        val uri = runCatching { URI(url) }.getOrNull() ?: return false
        val origin = "${uri.scheme}://${uri.host}"
        if (!authenticatedHlsUrl(origin, url)) return false
        val prefix = origin + uri.rawPath.substringBeforeLast('/') + "/"
        return (grants[prefix]?.expiry ?: 0L) > now()
    }
    @Synchronized fun cacheIdentity(url: String): String? {
        if (!allows(url)) return null
        val uri = URI(url)
        val opaque = uri.rawPath.substringAfterLast('/')
        if (!Regex("s_[A-Za-z0-9_-]{43}").matches(opaque)) return null
        val prefix = "${uri.scheme}://${uri.host}" + uri.rawPath.substringBeforeLast('/') + "/"
        val generation = grants[prefix]?.cacheKey ?: run {
            NativeVideoReplayProbe.mark(NativeVideoReplayStage.RESOURCE_DENIED,
                mediaId = uri.rawPath.substringBefore("/hls/").substringAfterLast('/'),
                reason = NativeVideoReplayReason.MISSING_GENERATION)
            return null
        }
        // No provider path/query or bearer enters the cache identity. The private
        // player adds its account-scoped salt, and each read still checks TTL.
        val identity = "$prefix$generation/$opaque"
        if (NativeVideoReplayProbe.enabled) NativeVideoReplayProbe.mark(NativeVideoReplayStage.RESOURCE_IDENTITY,
            mediaId = uri.rawPath.substringBefore("/hls/").substringAfterLast('/'), generation = generation, identity = identity)
        return identity
    }
    @Synchronized fun consumeBootstrap(url: String): ByteArray? {
        if (!allows(url)) return null
        val uri = URI(url)
        val prefix = "${uri.scheme}://${uri.host}" + uri.rawPath.substringBeforeLast('/') + "/"
        val grant = grants[prefix] ?: return null
        return grant.bootstrap?.consume(url, grant.expiry, now())
    }
    @Synchronized fun isBootstrapInitialization(url: String): Boolean {
        if (!allows(url)) return false
        val uri = URI(url)
        val prefix = "${uri.scheme}://${uri.host}" + uri.rawPath.substringBeforeLast('/') + "/"
        return grants[prefix]?.bootstrap?.isInitialization(url) == true
    }
    @Synchronized fun clear() { grants.values.forEach { it.bootstrap?.clear() }; grants.clear() }
}

internal class NativePlaybackRead {
    // Memory-only transport credential, replaced together with its authenticated
    // descriptor. Never part of a source URL, data class, cache key or log.
    internal var bearer by mutableStateOf<String?>(null)
    internal var ownerId: String? = null
    internal var sourceAttempt: Int = -1
    internal var resolvedAtMillis: Long = 0
    internal var gatewayFallbackPath: String? = null
    internal var returnBootstrap: NativePlaybackBootstrap? = null
    internal var returnDimensions: NativeVideoDimensions? = null
    var source by mutableStateOf<NativeVideoSource?>(null)
        internal set
    var loading by mutableStateOf(false)
        internal set
    var denied by mutableStateOf(false)
        internal set
    var failure by mutableStateOf(false)
        internal set
    internal var attempt by mutableIntStateOf(0)
    fun retry() { gatewayFallbackPath = null; attempt++ }
}

/** One origin video, same authenticated viewer only. A new renderer still gets
 * its own live registry; neither an expired grant nor a changed owner is reused. */
internal fun nativePlaybackReturnSnapshot(read: NativePlaybackRead, owner: String, mediaId: String,
    origin: String, now: Long): NativePlaybackRead? {
    if (read.failure || read.denied || read.sourceAttempt != read.attempt ||
        nativePlaybackReusableDelay(read, owner, mediaId, origin, "/api/sauti-media/$mediaId/playback", now) == null) return null
    val source = read.source ?: return null
    return NativePlaybackRead().also {
        it.ownerId = read.ownerId; it.bearer = read.bearer
        it.source = source.copy(bootstrap = read.returnBootstrap?.copyWithinDeadline(now))
        it.returnBootstrap = read.returnBootstrap
        it.returnDimensions = read.returnDimensions
        it.attempt = read.attempt; it.sourceAttempt = read.sourceAttempt
        it.resolvedAtMillis = read.resolvedAtMillis; it.gatewayFallbackPath = read.gatewayFallbackPath
    }
}

/** A fresh renderer gets its own single-use copy of already authorized VOD
 * manifests/init data. It never reuses an expired credential or foreign source. */
internal fun nativePlaybackBootstrapSource(read: NativePlaybackRead, source: NativeVideoSource,
    owner: String, mediaId: String, origin: String, path: String, now: Long): NativeVideoSource {
    if (read.source?.url != source.url || source.mediaId != mediaId ||
        nativePlaybackReusableDelay(read, owner, mediaId, origin, path, now) == null) return source
    val copy = read.returnBootstrap?.copyWithinDeadline(now) ?: return source
    return source.copy(bootstrap = copy)
}

/** Account-scoped, two-entry memory-only handoff from Chats into the Story viewer.
 * Preparing a descriptor never starts a player or downloads video segments.
 */
internal class NativeStoryPlaybackWindow {
    private val reads = linkedMapOf<String, NativePlaybackRead>()
    fun forStory(id: String): NativePlaybackRead {
        require(Regex(playbackUuid).matches(id))
        val read = reads.remove(id) ?: NativePlaybackRead()
        reads[id] = read
        while (reads.size > 2) reads.remove(reads.keys.first())
        return read
    }
}

internal fun nativePlaybackReusableDelay(read: NativePlaybackRead, owner: String, mediaId: String,
    origin: String, metadataPath: String, now: Long): Long? {
    val source = read.source ?: return null
    val token = read.bearer ?: return null
    if (read.ownerId != owner || source.mediaId != mediaId || read.denied ||
        !trustedPlaybackMetadataPath(metadataPath)) return null
    if(!source.hls) {
        // Same open feed viewer only: original bytes still pass their authenticated
        // endpoint. Preserve a short healthy descriptor across next/back swipes.
        if(!metadataPath.startsWith("/api/sauti-media/") || read.resolvedAtMillis<=0 ||
            source.url!=origin+metadataPath.removeSuffix("/playback") || !authenticatedVideoUrl(origin,source.url)) return null
        val expiry=read.resolvedAtMillis+120_000L
        if(now<read.resolvedAtMillis || expiry<=now+5_000L) return null
        return nativePlaybackRefreshDelay(expiry,token,now).takeIf {it>5_000L}
    }
    if (!authenticatedHlsUrl(origin, source.url) ||
        !URI(source.url).rawPath.startsWith(metadataPath.removeSuffix("/playback") + "/hls/")) return null
    val expiry = source.expiresAtMillis ?: return null
    if (expiry <= now + 45_000L) return null
    return nativePlaybackRefreshDelay(expiry, token, now).takeIf { it > 5_000L }
}

/** Same mounted player only. A refreshed/different credential conservatively
 * requires a fresh descriptor; this never treats JWT claims as authorization.
 * Explicit Retry also bypasses reuse. Cancellation cannot run a later refresh.
 */
internal suspend fun waitForNativePlaybackResume(read: NativePlaybackRead, owner: String, mediaId: String,
    origin: String, metadataPath: String, currentToken: String, now: Long,
    current: () -> Boolean, wait: suspend (Long) -> Unit = { delay(it) }): Boolean {
    currentCoroutineContext().ensureActive()
    val source = read.source
    val attempt = read.attempt
    if (!current() || read.denied || read.failure || read.sourceAttempt != read.attempt ||
        currentToken.isBlank() || read.bearer != currentToken) return false
    val duration = nativePlaybackReusableDelay(read, owner, mediaId, origin, metadataPath, now) ?: return false
    read.loading = false
    wait(duration)
    currentCoroutineContext().ensureActive()
    if (!current() || read.attempt != attempt || read.source !== source)
        throw CancellationException("Playback owner changed")
    return true
}

/** A healthy pause/resume is not an upload/source Retry. Keep the current item,
 * authorization and byte cache; actual failures/expiry still request recovery.
 */
internal fun nativePlaybackNeedsRetry(read: NativePlaybackRead, now: Long, playerFailed: Boolean): Boolean {
    val source = read.source ?: return true
    return playerFailed || read.denied || read.failure || source.hls &&
        (read.bearer.isNullOrBlank() || (source.expiresAtMillis ?: 0L) <= now)
}

private class PlaybackMetadataFailure(val status: Int) : IOException("Playback metadata HTTP $status")
// A descriptor and its first manifest share the same HTTP/2 connection pool.
// Requests still carry their own current credential; no auth interceptor/cookie
// state from a particular player is installed on this common transport.
private val playbackMetadataClient = nativePlaybackHttpClient.newBuilder().followRedirects(false).followSslRedirects(false)
    .connectTimeout(6, TimeUnit.SECONDS).readTimeout(8, TimeUnit.SECONDS).callTimeout(10, TimeUnit.SECONDS)
    .cache(null).build()

/** Only offscreen processing candidates retry MP4 descriptors. Healthy visible
 * playback and an explicit gateway fallback never switch source automatically. */
internal fun nativeProcessingRefreshDelay(offscreen: Boolean, hls: Boolean, gatewayFallback: Boolean, attempt: Int): Long? =
    if (!offscreen || hls || gatewayFallback) null else when (attempt) {
        0 -> 20_000L
        1 -> 40_000L
        2 -> 80_000L
        else -> null
    }

/** Only foreground/current media obtains a grant. Refresh before expiry retains the same
 * player, position, speed and explicit pause intent. Stale account/content work is discarded.
 */
@Composable
internal fun rememberNativePlaybackSource(auth: StagingAuthClient, mediaId: String?, metadataPath: String?,
    enabled: Boolean, fallbackPath: String? = null, retainedRead: NativePlaybackRead? = null,
    metadataPermit: Semaphore? = null, keepReturnBootstrap: Boolean = false, refreshProcessing: Boolean = false): NativePlaybackRead {
    val account = auth.account?.id
    val descriptorWindow = LocalNativePlaybackDescriptorWindow.current
    val latestEnabled by rememberUpdatedState(enabled)
    val state = remember(auth, account, mediaId, metadataPath, retainedRead) {
        retainedRead?.takeIf { it.ownerId == null || it.ownerId == account } ?: NativePlaybackRead()
    }
    LaunchedEffect(auth, account, mediaId, metadataPath, enabled, state, state.attempt, keepReturnBootstrap, descriptorWindow, refreshProcessing) {
        if (!enabled || account == null || mediaId == null || metadataPath == null) return@LaunchedEffect
        val requestAttempt = state.attempt
        require(trustedPlaybackMetadataPath(metadataPath))
        if (state.source?.mediaId?.let { it != mediaId } == true) { state.source = null; state.bearer = null }
        if (state.source?.expiresAtMillis?.let { it <= System.currentTimeMillis() } == true) state.source = null
        state.loading = state.source == null
        var mayReuse = true
        var processingAttempts = 0
        while (true) {
            try {
                NativeVideoStartupProbe.mark(mediaId, NativeVideoStartupStage.TOKEN_BEGIN)
                val token = auth.accessTokenForStagingRead()
                if (auth.account?.id != account || !latestEnabled || state.attempt != requestAttempt)
                    throw CancellationException("Playback account changed")
                NativeVideoStartupProbe.mark(mediaId, NativeVideoStartupStage.TOKEN_READY)
                if (mayReuse) {
                    mayReuse = false
                    // Returning to this mounted player (or the next Story's
                    // bounded handoff) must not replace a healthy live source.
                    // Fresh players have no read/source and still reauthorize.
                    if (!(refreshProcessing && state.source?.hls == false && state.gatewayFallbackPath == null) &&
                        waitForNativePlaybackResume(state, account, mediaId, auth.mediaOrigin, metadataPath,
                            token, System.currentTimeMillis(), current = {
                                auth.account?.id == account && latestEnabled && state.attempt == requestAttempt
                            })) continue
                }
                state.denied = false
                state.failure = false
                val request = Request.Builder().url(auth.mediaOrigin + metadataPath)
                    .header("Authorization", "Bearer $token").header("Accept", "application/json")
                    .header("X-Sauti-Playback-Bootstrap", "1")
                    .header("Cache-Control", "no-store").get().build()
                suspend fun fetchMetadata(): String {
                    currentCoroutineContext().ensureActive()
                    if (auth.account?.id != account || !latestEnabled || state.attempt != requestAttempt)
                        throw CancellationException("Playback account changed")
                    NativeVideoStartupProbe.mark(mediaId, NativeVideoStartupStage.DESCRIPTOR_BEGIN)
                    return awaitPlaybackMetadata(playbackMetadataClient.newCall(request), mediaId)
                }
                suspend fun resolveMetadata(): NativeResolvedPlayback {
                    val bytes = fetchMetadata()
                    // Parse protected URI bundles off Main, including after a prefetch miss.
                    val descriptor = kotlinx.coroutines.withContext(kotlinx.coroutines.Dispatchers.Default) {
                        parseNativeVideoSource(auth.mediaOrigin, metadataPath, bytes, System.currentTimeMillis())
                    }
                    return NativeResolvedPlayback(descriptor, System.currentTimeMillis())
                }
                suspend fun resolveSharedMetadata() = descriptorWindow?.resolve(account, auth.mediaOrigin, metadataPath, token,
                        allowCached = requestAttempt == 0 && !(refreshProcessing && state.source?.hls == false && state.gatewayFallbackPath == null), current = {
                            auth.account?.id == account && latestEnabled && state.attempt == requestAttempt
                        }, load = ::resolveMetadata) ?: resolveMetadata()
                // A speculative resolver waits for its own permit BEFORE taking
                // the shared media lock. A visible player can overtake queued
                // speculation and never waits behind unrelated preload work.
                val resolved = if (metadataPermit == null) resolveSharedMetadata()
                    else metadataPermit.withPermit { resolveSharedMetadata() }
                val descriptor = resolved.source
                val source = state.gatewayFallbackPath?.takeIf { authenticatedVideoUrl(auth.mediaOrigin, auth.mediaOrigin + it) }
                    ?.let { NativeVideoSource(descriptor.mediaId, auth.mediaOrigin + it, false) } ?: descriptor
                currentCoroutineContext().ensureActive()
                if (auth.account?.id != account || !latestEnabled || state.attempt != requestAttempt || source.mediaId != mediaId)
                    throw CancellationException("Playback owner changed")
                state.ownerId = account
                state.bearer = token
                state.returnBootstrap?.clear()
                state.returnBootstrap = if (keepReturnBootstrap) source.bootstrap?.reserveForReturn(System.currentTimeMillis()) else null
                state.source = source
                state.sourceAttempt = requestAttempt
                state.resolvedAtMillis = resolved.resolvedAtMillis
                state.loading = false
                state.failure = false
                NativeVideoStartupProbe.mark(mediaId, NativeVideoStartupStage.DESCRIPTOR_READY,
                    if (source.hls) NativeVideoStartupRequest.MANIFEST else NativeVideoStartupRequest.MP4)
                // The visible player's default remains stable. Only unviewed
                // lookahead can discover that background Stream processing finished.
                if (!source.hls) {
                    val retryDelay = nativeProcessingRefreshDelay(refreshProcessing, false, state.gatewayFallbackPath != null, processingAttempts++)
                        ?: return@LaunchedEffect
                    delay(retryDelay)
                    continue
                }
                delay(nativePlaybackRefreshDelay(source.expiresAtMillis ?: 0L, token, System.currentTimeMillis()))
            } catch (cancelled: CancellationException) { throw cancelled }
            catch (error: Exception) {
                if (auth.account?.id != account) throw CancellationException("Playback owner changed")
                state.loading = false
                val status = (error as? PlaybackMetadataFailure)?.status
                NativeVideoStartupProbe.mark(mediaId, NativeVideoStartupStage.FAILURE, status = status ?: 0)
                state.denied = status == 401 || status == 403 || status == 410
                state.failure = true
                if (state.denied) {
                    descriptorWindow?.invalidate(auth.mediaOrigin, metadataPath)
                    state.source = null; return@LaunchedEffect
                }
                // A rolling backend deployment or temporary metadata failure still uses
                // the existing MP4 authorization endpoint, never a private CDN URL.
                if (state.source == null && fallbackPath != null &&
                    authenticatedVideoUrl(auth.mediaOrigin, auth.mediaOrigin + fallbackPath)) {
                    state.source = NativeVideoSource(mediaId, auth.mediaOrigin + fallbackPath, false)
                    return@LaunchedEffect
                }
                if (state.source?.hls != true) return@LaunchedEffect
                // Keep the existing valid grant on a transient refresh failure. The
                // data source itself rejects it after expiry, even from local cache.
                delay(5_000L)
            }
        }
    }
    return state
}

/** Reading exp schedules an already-authenticated request only; it grants no
 * permission. Ask Auth inside its existing 60-second renewal window so a long
 * looping video does not keep sending a captured, expired bearer.
 */
internal fun nativePlaybackRefreshDelay(sourceExpiry: Long, token: String, now: Long): Long {
    val tokenExpiry = runCatching {
        val payload = token.split('.').takeIf { it.size == 3 }?.get(1) ?: return@runCatching null
        val seconds = JSONObject(String(java.util.Base64.getUrlDecoder().decode(payload), Charsets.UTF_8)).optLong("exp", 0L)
        seconds.takeIf { it in 1..Long.MAX_VALUE / 1000L }?.times(1000L)
    }.getOrNull()
    return minOf(sourceExpiry - now - 45_000L, tokenExpiry?.minus(now)?.minus(50_000L) ?: Long.MAX_VALUE).coerceIn(5_000L, 255_000L)
}

private suspend fun awaitPlaybackMetadata(call: Call, mediaId: String): String = suspendCancellableCoroutine { continuation ->
    continuation.invokeOnCancellation { call.cancel() }
    call.enqueue(object : Callback {
        override fun onFailure(call: Call, e: IOException) {
            if (continuation.isActive) continuation.resumeWithException(e)
        }
        override fun onResponse(call: Call, response: Response) {
            try {
                val text = response.use {
                    if (!it.isSuccessful) throw PlaybackMetadataFailure(it.code)
                    NativeVideoStartupProbe.mark(mediaId, NativeVideoStartupStage.DESCRIPTOR_HEADERS,
                        status = it.code, serverTiming = if (NativeVideoStartupProbe.observer != null && it.code in listOf(200, 206))
                            nativeVideoServerTimings(it.headers.toMultimap()) else emptyMap())
                    val body = it.body ?: throw IOException("Empty playback response")
                    if (body.contentLength() > 524_288L) throw IOException("Playback response too large")
                    val bytes = body.byteStream().use { stream ->
                        val output = java.io.ByteArrayOutputStream()
                        val buffer = ByteArray(4096)
                        while (continuation.isActive) {
                            val count = stream.read(buffer)
                            if (count < 0) break
                            if (output.size() + count > 524_288) throw IOException("Playback response too large")
                            output.write(buffer, 0, count)
                        }
                        output.toByteArray()
                    }
                    bytes.toString(Charsets.UTF_8)
                }
                if (continuation.isActive) continuation.resume(text)
            } catch (error: Exception) { if (continuation.isActive) continuation.resumeWithException(error) }
        }
    })
}
