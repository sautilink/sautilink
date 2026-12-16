package com.sautilink.nativeapp.feature.music

import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.media3.common.Player
import com.sautilink.nativeapp.feature.home.NativePlaybackPreferences

/** Observe mute in composition: a read only inside SideEffect cannot subscribe.
 * Change volume without preparing, seeking or restarting either audio source. */
@Composable
internal fun BindNativePostVolume(player: Player?, unmutedVolume: Float, suppressed: Boolean = false) {
    val muted = NativePlaybackPreferences.sessionMuted
    val volume = if (muted || suppressed) 0f else unmutedVolume.coerceIn(0f,1f)
    LaunchedEffect(player,volume) { player?.volume = volume }
}
