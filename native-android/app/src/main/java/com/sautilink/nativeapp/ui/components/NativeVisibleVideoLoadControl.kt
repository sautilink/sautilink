package com.sautilink.nativeapp.ui.components

import androidx.media3.common.util.UnstableApi
import androidx.media3.exoplayer.LoadControl

/** Retained paused players keep their existing samples without competing with
 * visible playback. Initial paused preparation can still obtain its first frame. */
@androidx.annotation.OptIn(markerClass = [UnstableApi::class])
internal class NativeVisibleVideoLoadControl(private val delegate: LoadControl) : LoadControl by delegate {
    // Kotlin delegation does not forward Java interface default methods. Media3
    // implements these on DefaultLoadControl, so forward its modern API explicitly.
    override fun onPrepared(playerId: androidx.media3.exoplayer.analytics.PlayerId) = delegate.onPrepared(playerId)
    override fun onTracksSelected(parameters: LoadControl.Parameters,
        trackGroups: androidx.media3.exoplayer.source.TrackGroupArray,
        trackSelections: Array<out androidx.media3.exoplayer.trackselection.ExoTrackSelection?>) =
        delegate.onTracksSelected(parameters, trackGroups, trackSelections)
    override fun onStopped(playerId: androidx.media3.exoplayer.analytics.PlayerId) = delegate.onStopped(playerId)
    override fun onReleased(playerId: androidx.media3.exoplayer.analytics.PlayerId) = delegate.onReleased(playerId)
    override fun getBackBufferDurationUs(playerId: androidx.media3.exoplayer.analytics.PlayerId) = delegate.getBackBufferDurationUs(playerId)
    override fun retainBackBufferFromKeyframe(playerId: androidx.media3.exoplayer.analytics.PlayerId) = delegate.retainBackBufferFromKeyframe(playerId)
    override fun shouldStartPlayback(parameters: LoadControl.Parameters) = delegate.shouldStartPlayback(parameters)
    override fun shouldContinuePreloading(playerId: androidx.media3.exoplayer.analytics.PlayerId,
        timeline: androidx.media3.common.Timeline, mediaPeriodId: androidx.media3.exoplayer.source.MediaSource.MediaPeriodId,
        bufferedDurationUs: Long) = delegate.shouldContinuePreloading(playerId, timeline, mediaPeriodId, bufferedDurationUs)
    override fun shouldContinueLoading(parameters: LoadControl.Parameters): Boolean =
        (parameters.playWhenReady || parameters.bufferedDurationUs < 1_000_000L) && delegate.shouldContinueLoading(parameters)
}
