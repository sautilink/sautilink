package com.sautilink.nativeapp.ui.components

import android.app.ActivityManager
import android.content.Context
import android.os.Build
import android.os.PowerManager
import android.os.Handler
import android.os.Looper
import android.os.SystemClock
import androidx.media3.common.MediaItem
import androidx.media3.common.C
import androidx.media3.common.MimeTypes
import androidx.media3.common.util.UnstableApi
import androidx.media3.exoplayer.DefaultLoadControl
import androidx.media3.exoplayer.ExoPlayer
import androidx.media3.exoplayer.source.DefaultMediaSourceFactory
import androidx.media3.exoplayer.source.MediaSource
import androidx.media3.exoplayer.source.preload.DefaultPreloadManager
import androidx.media3.exoplayer.source.preload.PreloadMediaSource
import androidx.media3.exoplayer.source.preload.PreloadManagerListener
import androidx.media3.exoplayer.source.preload.PreloadException
import androidx.media3.exoplayer.source.preload.TargetPreloadStatusControl
import androidx.media3.exoplayer.upstream.DefaultBandwidthMeter
import java.io.Closeable

/** Speculation never outranks visible playback. Metered networks need a recent
 * real transfer measurement; Data Saver, heat, memory pressure and pause opt out.
 */
internal fun shortsPreloadEligible(foreground: Boolean, online: Boolean, autoplay: Boolean,
    playing: Boolean, bufferedMs: Long, saveData: Boolean, metered: Boolean,
    measuredMbps: Double?, stressed: Boolean, qualityAligned: Boolean): Boolean =
    foreground && online && autoplay && playing && bufferedMs >= 2_000L &&
        !saveData && !stressed && qualityAligned &&
        (!metered || measuredMbps?.let { it.isFinite() && it >= 1.25 } == true || bufferedMs >= 8_000L)

internal enum class ShortsPreloadTarget { NONE, RETAIN_CURRENT, RETAIN_SOURCE, LOAD_NEXT }

internal const val NATIVE_VIDEO_LOOKAHEAD = 5
internal const val NATIVE_VIDEO_RETAIN_BEHIND = 2

internal fun videoHistoryDeadline(expiresAtMillis: Long, wallNow: Long, elapsedNow: Long): Long =
    elapsedNow + (expiresAtMillis-wallNow-5_000L).coerceIn(0L,120_000L)

internal fun videoHistorySourceEligible(index: Int, current: Int, active: Boolean,
    permitted: Boolean, prepared: Boolean, now: Long, deadline: Long): Boolean =
    active && index < current && index.toLong() >= current.toLong()-NATIVE_VIDEO_RETAIN_BEHIND &&
        now >= 0L && now < deadline && (prepared || permitted)

internal fun videoRetainCurrentAfterUpdate(retainIncoming: Boolean, wasRetained: Boolean,
    playerOwnsExactIncoming: Boolean): Boolean = retainIncoming && (wasRetained || playerOwnsExactIncoming)

internal fun videoPreloadTarget(index: Int, current: Int, next: Set<Int>, permitted: Boolean,
    retainCurrent: Boolean, closed: Boolean, preparedNext: Set<Int> = emptySet(),
    incomingIndex: Int? = null, sourceOnlyPrevious: Set<Int> = emptySet()): ShortsPreloadTarget = when {
    closed -> ShortsPreloadTarget.NONE
    retainCurrent && index == current -> ShortsPreloadTarget.RETAIN_CURRENT
    index == incomingIndex -> ShortsPreloadTarget.RETAIN_CURRENT
    index in sourceOnlyPrevious && index < current &&
        index.toLong() >= current.toLong()-NATIVE_VIDEO_RETAIN_BEHIND -> ShortsPreloadTarget.RETAIN_SOURCE
    index in next && index in preparedNext && index > current &&
        index.toLong() <= current.toLong() + NATIVE_VIDEO_LOOKAHEAD && !permitted -> ShortsPreloadTarget.RETAIN_CURRENT
    permitted && index in next && index > current && index.toLong() <= current.toLong() + NATIVE_VIDEO_LOOKAHEAD -> ShortsPreloadTarget.LOAD_NEXT
    else -> ShortsPreloadTarget.NONE
}

internal fun shortsPreloadTarget(index: Int, current: Int, next: Int?, permitted: Boolean,
    retainCurrent: Boolean, closed: Boolean): ShortsPreloadTarget = when {
    closed -> ShortsPreloadTarget.NONE
    retainCurrent && index == current -> ShortsPreloadTarget.RETAIN_CURRENT
    permitted && index == next && index == current + 1 -> ShortsPreloadTarget.LOAD_NEXT
    else -> ShortsPreloadTarget.NONE
}

internal fun videoDeviceStressed(context: Context): Boolean {
    val memory = context.getSystemService(Context.ACTIVITY_SERVICE) as ActivityManager
    if (memory.isLowRamDevice) return true
    val info = ActivityManager.MemoryInfo().also(memory::getMemoryInfo)
    if (info.lowMemory) return true
    val power = context.getSystemService(Context.POWER_SERVICE) as PowerManager
    return power.isPowerSaveMode || Build.VERSION.SDK_INT >= 29 &&
        power.currentThermalStatus >= PowerManager.THERMAL_STATUS_MODERATE
}

/** One visible decoder and a moving five-source, sequential Media3 preload queue.
 * Media3 shares its allocator, bandwidth meter and renderers with the visible
 * player. It never creates an offscreen playing/muted decoder. Signed grants
 * remain memory-only and every data source uses the normal authorization path.
 */
@androidx.annotation.OptIn(markerClass = [UnstableApi::class])
internal class NativeShortsPreloading(context: Context, resources: NativeVideoPlaybackResources,
    createPlayer: Boolean = true, initialQuality: String = "auto", onPreloadCompleted: (String) -> Unit = {}) : Closeable {
    @Volatile private var qualityPreference = NativeVideoQualityPolicy.normalizePreference(initialQuality)
    fun qualityAligned(preference: String): Boolean =
        qualityPreference == NativeVideoQualityPolicy.normalizePreference(preference) && qualityPreference != "data-saver"

    /** Quality changes discard only unclaimed future queues. The visible
     * decoder, position, current source and its original grant remain intact. */
    fun setQualityPreference(preference: String) {
        if (closed) return
        val next = NativeVideoQualityPolicy.normalizePreference(preference)
        if (next == qualityPreference) return
        qualityPreference = next
        items.filterValues { it.second > currentIndex && it.second != incomingHandoffIndex }.keys.toList().forEach(::removeSource)
        manager.invalidate()
    }

    private var currentIndex = 0
    private var nextIndices: Set<Int> = emptySet()
    private var permitted = false
    private var historyPermitted = false
    private var closed = false
    private var retainCurrent = false
    private var keepPreparedNext = false
    private val completed = mutableSetOf<String>()
    private val historyPrepared = mutableSetOf<String>()
    private val historyDeadlines = mutableMapOf<String, Long>()
    private val sourceGenerations = mutableMapOf<String, String?>()
    private val failedUntil = linkedMapOf<String, Long>()
    private val historyHandler = Handler(Looper.getMainLooper())
    private val expireHistory = Runnable { expireHistorySources() }
    private data class Update(val current: Int, val next: List<Pair<Int, NativeVideoSource>>, val allow: Boolean)
    private var pendingUpdate: Update? = null
    private var incomingHandoffIndex: Int? = null
    private var desiredNext: List<Pair<Int, NativeVideoSource>> = emptyList()
    private val items = linkedMapOf<String, Pair<MediaItem, Int>>()
    private val control = TargetPreloadStatusControl<Int, DefaultPreloadManager.PreloadStatus> { index ->
        when (targetFor(index)) {
            // prepare() does not synchronously transfer the preloaded period.
            // NOT_PRELOADED calls clear() even after prepare was enqueued, so
            // retain it until the player actually claims its sample queues.
            ShortsPreloadTarget.RETAIN_CURRENT -> DefaultPreloadManager.PreloadStatus.PRELOAD_STATUS_TRACKS_SELECTED
            // Keep only the parsed HLS source/timeline. SOURCE_PREPARED stops
            // before createPeriod, so history never warms tracks or samples.
            ShortsPreloadTarget.RETAIN_SOURCE -> DefaultPreloadManager.PreloadStatus.PRELOAD_STATUS_SOURCE_PREPARED
            ShortsPreloadTarget.LOAD_NEXT -> DefaultPreloadManager.PreloadStatus.specifiedRangeLoaded(2_000L)
            ShortsPreloadTarget.NONE -> DefaultPreloadManager.PreloadStatus.PRELOAD_STATUS_NOT_PRELOADED
        }
    }
    private val builder = DefaultPreloadManager.Builder(context, control)
        .setTrackSelectorFactory { trackContext -> NativePreloadTrackSelector(trackContext) { qualityPreference } }
        .setMediaSourceFactory(DefaultMediaSourceFactory(resources.dataSourceFactory))
        .setBandwidthMeter(DefaultBandwidthMeter.getSingletonInstance(context))
        .setLoadControl(DefaultLoadControl.Builder()
            .setBufferDurationsMs(3_000, 15_000, 350, 1_500)
            .setBackBuffer(5_000, true)
            .setPlayerTargetBufferBytes("preload", 6 * 1_024 * 1_024)
            .build())
    private val manager = builder.build()
    private val ownedPlayer: ExoPlayer? = if (createPlayer) builder.buildExoPlayer() else null
    val player: ExoPlayer get() = checkNotNull(ownedPlayer)
    init {
        manager.addListener(object : PreloadManagerListener {
            override fun onError(error: PreloadException) {
                // Ignore delayed failure callbacks from a superseded capability/source.
                if (items[error.mediaItem.mediaId]?.first == error.mediaItem) discardFailed(error.mediaItem.mediaId)
            }
            override fun onCompleted(mediaItem: MediaItem) {
                val entry = items[mediaItem.mediaId]?.takeIf { it.first == mediaItem } ?: return
                val index = entry.second
                // TRACKS_SELECTED also emits onCompleted. Retaining a partial
                // incoming period must not advertise it as two seconds loaded.
                if (targetFor(index) == ShortsPreloadTarget.LOAD_NEXT) {
                    completed += mediaItem.mediaId
                    NativeVideoStartupProbe.mark(mediaItem.mediaId, NativeVideoStartupStage.PRELOAD_READY)
                    onPreloadCompleted(mediaItem.mediaId)
                } else if (targetFor(index) == ShortsPreloadTarget.RETAIN_SOURCE) {
                    historyPrepared += mediaItem.mediaId
                }
            }
        })
    }

    private fun targetFor(index: Int): ShortsPreloadTarget {
        val prepared = if (keepPreparedNext) items.values.filter { it.first.mediaId in completed }.map { it.second }.toSet() else emptySet()
        val now = SystemClock.elapsedRealtime()
        val previous = items.values.filter { (item, position) ->
            videoHistorySourceEligible(position,currentIndex,ownedPlayer != null && keepPreparedNext && retainCurrent,
                historyPermitted,item.mediaId in historyPrepared,now,historyDeadlines[item.mediaId] ?: 0L)
        }.map { it.second }.toSet()
        return videoPreloadTarget(index, currentIndex, nextIndices, permitted, retainCurrent, closed, prepared, incomingHandoffIndex, previous)
    }

    internal fun hasPreparedHistorySource(mediaId: String): Boolean =
        mediaId in historyPrepared && items[mediaId]?.second?.let { targetFor(it) == ShortsPreloadTarget.RETAIN_SOURCE } == true

    private fun scheduleHistoryExpiry() {
        historyHandler.removeCallbacks(expireHistory)
        if (closed || !keepPreparedNext || !retainCurrent) return
        val now = SystemClock.elapsedRealtime()
        val deadline = items.values.filter { it.second < currentIndex }.mapNotNull { historyDeadlines[it.first.mediaId] }
            .filter { it > now }.minOrNull() ?: return
        historyHandler.postDelayed(expireHistory,deadline-now)
    }

    private fun expireHistorySources() {
        if (closed) return
        removePastSources(expiredOnly=true)
        manager.invalidate()
        scheduleHistoryExpiry()
    }

    private fun removePastSources(expiredOnly: Boolean) {
        val now = SystemClock.elapsedRealtime()
        val playing = ownedPlayer?.currentMediaItem?.mediaId
        items.filter { (id, entry) -> entry.second < currentIndex && id != playing &&
            (!expiredOnly || (historyDeadlines[id] ?: 0L) <= now) }.keys.toList().forEach(::removeSource)
    }

    fun sourceFor(source: NativeVideoSource, index: Int): MediaSource? {
        if (closed || !source.hls || (source.expiresAtMillis ?: 0L) <= System.currentTimeMillis() + 5_000L) return null
        if ((failedUntil[source.mediaId] ?: 0L) > SystemClock.elapsedRealtime()) return null
        failedUntil.remove(source.mediaId)
        val existing = items[source.mediaId]
        val item = if (existing?.first?.localConfiguration?.uri?.toString() == source.url && sourceGenerations[source.mediaId] == source.cacheKey) existing.first else {
            existing?.let { completed.remove(it.first.mediaId); historyPrepared.remove(it.first.mediaId); manager.remove(it.first) }
            // The private tag distinguishes late completions even if an updated
            // generation happens to retain the same ID and capability URI.
            MediaItem.Builder().setMediaId(source.mediaId).setUri(source.url).setTag(Any())
                .setMimeType(MimeTypes.APPLICATION_M3U8).build().also {
                    items[source.mediaId] = it to index
                    sourceGenerations[source.mediaId] = source.cacheKey
                    historyDeadlines[source.mediaId] = videoHistoryDeadline(source.expiresAtMillis ?: 0L,
                        System.currentTimeMillis(),SystemClock.elapsedRealtime())
                    manager.add(it, index)
                }
        }
        // A rapid jump can introduce a source absent from the old window.
        // Keep that selected source while the old decoder is being handed off.
        trim(pendingUpdate?.current?.takeIf { it == index } ?: currentIndex)
        return manager.getMediaSource(item)
    }

    fun update(current: Int, next: NativeVideoSource?, allow: Boolean, retainIncoming: Boolean = true) {
        updateWindow(current, listOfNotNull(next?.let { current + 1 to it }), allow, retainIncoming)
    }

    fun updateWindow(current: Int, next: List<Pair<Int, NativeVideoSource>>, allow: Boolean, retainIncoming: Boolean = true) {
        if (closed) return
        val incomingItem = items.values.firstOrNull { it.second == current }?.first
        // Opt-out releases history while the visible player keeps its source.
        // Re-enabling that exact mounted revision needs no attach/prepare/I/O.
        retainCurrent = videoRetainCurrentAfterUpdate(retainIncoming, retainCurrent,
            incomingItem != null && ownedPlayer?.currentMediaItem == incomingItem)
        if (!retainIncoming) {
            historyHandler.removeCallbacks(expireHistory)
            removePastSources(expiredOnly=false)
            retainCurrent = false
            keepPreparedNext = false
            completed.clear()
            historyPrepared.clear()
            pendingUpdate = null
            incomingHandoffIndex = null
            applyUpdate(current, emptyList(), false)
            return
        }
        keepPreparedNext = true
        // Compose can report the new pager page before the visible player has
        // taken its prepared MediaSource. NOT_PRELOADED would clear that very
        // sample queue. Keep the old ranking until attach() transfers ownership.
        val incoming = incomingItem?.mediaId
        val playing = ownedPlayer?.currentMediaItem?.mediaId
        if (current != currentIndex && playing != incoming && (incoming != null || playing != null)) {
            pendingUpdate = Update(current, next, allow)
            incomingHandoffIndex = current
            // The incoming player has priority even before its source attaches.
            // Preserve its existing partial queues without continuing the old
            // page's speculative sample downloads during that gap.
            permitted = false
            historyPermitted = false
            manager.invalidate()
            return
        }
        // No decoder is awaiting an item handoff, so the window can advance now.
        pendingUpdate = null
        applyUpdate(current, next, allow)
    }

    /** A Home handoff can still own a different live decoder. A grant/quality
     * refresh must never start this manager's invisible player instead of it. */
    fun attachTo(target: ExoPlayer, source: NativeVideoSource, index: Int, positionMs: Long, requested: Boolean): Boolean =
        target === ownedPlayer && attach(source, index, positionMs, requested)

    fun attach(source: NativeVideoSource, index: Int, positionMs: Long, requested: Boolean): Boolean {
        val mediaSource = sourceFor(source, index) ?: return false
        NativeVideoStartupProbe.mark(source.mediaId, if (source.mediaId in completed)
            NativeVideoStartupStage.PRELOAD_HIT else NativeVideoStartupStage.PRELOAD_MISS)
        // A source which actually played already has its parsed timeline. Keep
        // that fact even when speculative network loading is currently disabled.
        player.currentMediaItem?.mediaId?.takeIf { it != source.mediaId && items.containsKey(it) }?.let {
            historyPrepared += it
        }
        retainCurrent = true
        // A cold source attached directly to the player has never latched
        // PreloadMediaSource's preload ownership. Prime this selected source
        // on the shared playback looper before the player's prepare message.
        // Its parsed timeline then survives player release, just like sources
        // reached through normal lookahead. This creates no second decoder.
        (mediaSource as? PreloadMediaSource)?.preload(C.TIME_UNSET)
        player.setMediaSource(mediaSource, positionMs.coerceAtLeast(0L))
        player.prepare()
        player.playWhenReady = requested
        // Keep the incoming period's sample queues while Media3 asynchronously
        // transfers them to the visible player; the next clip alone may load.
        val waiting = pendingUpdate?.takeIf { it.current == index }
        pendingUpdate = null
        val future = waiting?.next ?: desiredNext.filter { it.first > index && it.first <= index + NATIVE_VIDEO_LOOKAHEAD }
        applyUpdate(index, future, waiting?.allow ?: false)
        return true
    }

    /** A failed managed source can retain its fatal playlist error. Never hand it to the viewer again. */
    fun discardFailed(mediaId: String) {
        if (closed) return
        removeSource(mediaId)
        failedUntil.remove(mediaId)
        failedUntil[mediaId] = SystemClock.elapsedRealtime() + 5_000L
        while (failedUntil.size > 8) failedUntil.remove(failedUntil.keys.first())
    }

    /** Feed uses only the loader/cache, with no offscreen ExoPlayer or decoder. */
    fun warmWindow(current: Int, next: List<Pair<Int, NativeVideoSource>>, allow: Boolean, retainPrepared: Boolean = true) {
        if (closed) return
        check(ownedPlayer == null)
        retainCurrent = false
        keepPreparedNext = retainPrepared
        if (!retainPrepared) completed.clear()
        applyUpdate(current, next, allow)
    }

    private fun applyUpdate(current: Int, next: List<Pair<Int, NativeVideoSource>>, allow: Boolean) {
        incomingHandoffIndex = null
        currentIndex = current
        removePastSources(expiredOnly=true)
        val bounded = next.filter { it.first > current && it.first <= current + NATIVE_VIDEO_LOOKAHEAD }
            .distinctBy { it.first }.distinctBy { it.second.mediaId }.take(NATIVE_VIDEO_LOOKAHEAD)
        desiredNext = bounded
        nextIndices = bounded.map { it.first }.toSet()
        historyPermitted = allow
        permitted = allow && bounded.isNotEmpty()
        if (permitted) bounded.forEach { (index, source) -> sourceFor(source, index) }
        trim(current)
        manager.setCurrentPlayingIndex(current)
        manager.invalidate()
        scheduleHistoryExpiry()
    }

    private fun trim(current: Int) {
        val remove = items.filterValues { it.second !in current - NATIVE_VIDEO_RETAIN_BEHIND..current + NATIVE_VIDEO_LOOKAHEAD }.keys.toList()
        remove.forEach(::removeSource)
        while (items.size > 8) removeSource(items.keys.first())
    }

    private fun removeSource(id: String) {
        items.remove(id)?.let { completed.remove(id); historyPrepared.remove(id); manager.remove(it.first) }
        historyDeadlines.remove(id)
        sourceGenerations.remove(id)
    }

    override fun close() {
        if (closed) return
        closed = true
        permitted = false
        historyPermitted = false
        historyHandler.removeCallbacks(expireHistory)
        ownedPlayer?.release()
        manager.release()
        items.clear()
        completed.clear()
        historyPrepared.clear()
        historyDeadlines.clear()
        sourceGenerations.clear()
        failedUntil.clear()
        pendingUpdate = null
        incomingHandoffIndex = null
        desiredNext = emptyList()
    }
}
