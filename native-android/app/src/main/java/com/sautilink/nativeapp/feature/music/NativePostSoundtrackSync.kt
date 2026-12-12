package com.sautilink.nativeapp.feature.music

import androidx.compose.runtime.*
import androidx.media3.common.Player
import kotlinx.coroutines.delay
import kotlinx.coroutines.isActive
import kotlin.math.abs

/** Position is read from the player on demand. Scrolling and the running video
 * clock never publish per-frame snapshot state into the feed composition. */
internal data class NativePostVideoClock(val postId: String, val mediaId: String,
    val player: Player?, val current: Boolean, val frameReady: Boolean, val playing: Boolean,
    val durationMs: Long = 0L)

internal fun soundtrackVideoPosition(positionMs: Long, clipDurationMs: Long): Long =
    if (clipDurationMs <= 0L) 0L else positionMs.coerceAtLeast(0L) % clipDurationMs

internal fun soundtrackCircularDrift(positionMs: Long, targetMs: Long, clipDurationMs: Long): Long {
    if (clipDurationMs <= 0L) return 0L
    val delta = abs(soundtrackVideoPosition(positionMs, clipDurationMs) - soundtrackVideoPosition(targetMs, clipDurationMs))
    return minOf(delta, clipDurationMs - delta)
}

internal fun soundtrackSignedDrift(positionMs: Long, targetMs: Long, durationMs: Long): Long {
    if (durationMs <= 0) return 0
    val forward = ((targetMs - positionMs) % durationMs + durationMs) % durationMs
    return if (forward > durationMs / 2) forward - durationMs else forward
}

internal fun videoSoundtrackReady(video: NativePostVideoClock?): Boolean = video == null ||
    video.current && video.frameReady && video.playing && video.player?.isPlaying == true &&
        video.player?.currentMediaItem?.mediaId == video.mediaId

/** Register even while the source/player is still loading, so music cannot
 * mistake a video placeholder for a photo. Noncurrent carousel videos do not
 * block the soundtrack of the photo currently being viewed. */
@Composable
internal fun BindNativePostVideoClock(player: Player?, postId: String, mediaId: String,
    current: Boolean, frameReady: Boolean, playing: Boolean, durationMs: Long = 0L) {
    val session = LocalNativeMusicComposer.current ?: return
    val key = remember(postId, mediaId) { "video-clock:$mediaId:${java.util.UUID.randomUUID()}" }
    val clock = NativePostVideoClock(postId, mediaId, player, current,
        frameReady && player?.currentMediaItem?.mediaId == mediaId, playing, durationMs)
    SideEffect { session.videoClocks[key] = clock }
    DisposableEffect(session, key) { onDispose { session.videoClocks.remove(key) } }
}

/** Prepare music silently, then follow the actual video's first frame, pause,
 * buffering, seek, repeat and speed. Photos/text have no video clock and start
 * normally. Only the player changes; this loop never recomposes the UI. */
@Composable
internal fun NativeSyncedPostSoundtrack(player: Player, playbackKey: Any?, allowed: Boolean,
    video: NativePostVideoClock?, clipDurationMs: Long, prepare: () -> Boolean,
    start: () -> Unit = { player.play() }) {
    val latestPrepare by rememberUpdatedState(prepare)
    val latestStart by rememberUpdatedState(start)
    val latestVideo by rememberUpdatedState(video)
    DisposableEffect(player) { onDispose { player.pause() } }
    // isPlaying/frameReady change during normal buffering and pauses. They must
    // gate output, not cancel/restart the job and seek the HTTP source again.
    LaunchedEffect(player, playbackKey, allowed, video?.player, video?.mediaId, clipDurationMs) {
        player.pause()
        if (!latestPrepare() || !allowed) return@LaunchedEffect
        if (video == null) { player.setPlaybackSpeed(1f); latestStart(); return@LaunchedEffect }
        if (clipDurationMs <= 0L) return@LaunchedEffect
        val videoPlayer = video.player ?: return@LaunchedEffect
        var discontinuity = false
        var videoLooped = false
        var aligned = false
        var driftSince = 0L
        var correctedAt = 0L
        val listener = object : Player.Listener {
            override fun onPositionDiscontinuity(oldPosition: Player.PositionInfo, newPosition: Player.PositionInfo, reason: Int) {
                if (reason == Player.DISCONTINUITY_REASON_AUTO_TRANSITION) videoLooped = true
                else discontinuity = true
            }
        }
        videoPlayer.addListener(listener)
        try {
            while (isActive) {
                if (!videoSoundtrackReady(latestVideo)) {
                    player.pause()
                    driftSince = 0L
                } else if (player.playbackState == Player.STATE_READY) {
                    val speed = videoPlayer.playbackParameters.speed
                    if (abs(player.playbackParameters.speed - speed) > .001f) player.setPlaybackSpeed(speed)
                    val target = soundtrackVideoPosition(videoPlayer.currentPosition, clipDurationMs)
                    val drift = soundtrackCircularDrift(player.currentPosition, target, clipDurationMs)
                    val now = android.os.SystemClock.elapsedRealtime()
                    // Bounded preview URLs loop naturally. Seeking at their end
                    // races repeat-one and flushes the audio sink on every loop.
                    // Only a genuinely longer source needs a manual clip boundary.
                    val manualClipWrap = player.duration > clipDurationMs + 100L && player.currentPosition >= clipDurationMs
                    // Align once buffered. Cold seeks can cancel a partial download.
                    if (!aligned || discontinuity || manualClipWrap || (videoLooped && drift > 400L)) {
                        if (drift > 60L || manualClipWrap) player.seekTo(target)
                        aligned = true; discontinuity = false; correctedAt = now; driftSince = 0L
                    } else if (player.isPlaying && drift > 400L) {
                        if (driftSince == 0L) driftSince = now
                        // Ignore decoder clock jitter. Correct only sustained drift;
                        // keep the original pitch/speed instead of constantly stretching it.
                        if (now - driftSince >= 800L && now - correctedAt >= 2500L) {
                            player.seekTo(target); correctedAt = now; driftSince = 0L
                        }
                    } else driftSince = 0L
                    // A normal loop already advances both streams. Do not flush
                    // the audio sink for small clock differences at its boundary.
                    videoLooped = false
                    if (!player.playWhenReady) latestStart()
                }
                delay(50L)
            }
        } finally {
            kotlinx.coroutines.withContext(kotlinx.coroutines.NonCancellable + kotlinx.coroutines.Dispatchers.Main.immediate) {
                videoPlayer.removeListener(listener)
            }
        }
    }
}
