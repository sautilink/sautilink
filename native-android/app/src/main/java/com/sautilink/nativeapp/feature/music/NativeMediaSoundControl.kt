package com.sautilink.nativeapp.feature.music

import androidx.compose.animation.AnimatedVisibility
import androidx.compose.animation.fadeIn
import androidx.compose.animation.fadeOut
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.clickable
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.rounded.VolumeOff
import androidx.compose.material.icons.automirrored.rounded.VolumeUp
import androidx.compose.material3.Surface
import androidx.compose.runtime.*
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.unit.dp
import com.sautilink.nativeapp.feature.home.LocalNativeFeedPlayback
import com.sautilink.nativeapp.feature.home.NativePlaybackPreferences
import com.sautilink.nativeapp.ui.components.SautiIcon
import kotlinx.coroutines.delay
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.compose.LocalLifecycleOwner
import androidx.lifecycle.compose.currentStateAsState

/** The timer counts actual visible playback, never network buffering time. */
@Composable
internal fun NativeMediaSoundControl(postId: String, mediaId: String, video: Boolean,
    modifier: Modifier = Modifier, activeOverride: Boolean? = null, playingOverride: Boolean? = null) {
    val music = LocalNativeMusicComposer.current
    val coordinator = LocalNativeFeedPlayback.current
    val clock = music?.currentVideo(postId)
    val lifecycleState by LocalLifecycleOwner.current.lifecycle.currentStateAsState()
    val active = lifecycleState.isAtLeast(Lifecycle.State.STARTED) && (activeOverride ?: if (video) clock?.current == true && coordinator?.activeGroup == postId
        else music?.activeAudio(coordinator?.activeGroup)?.postId == postId)
    val running = playingOverride ?: if (video) clock?.frameReady == true && clock.playing else active
    var elapsed by remember(mediaId) { mutableLongStateOf(0L) }
    LaunchedEffect(mediaId, active, running) {
        if (!active) { elapsed = 0L; return@LaunchedEffect }
        if (running && video) while (elapsed < 10_000L) { delay(100); elapsed += 100 }
    }
    AnimatedVisibility(active && (!video || elapsed < 10_000L), modifier, enter = fadeIn(), exit = fadeOut()) {
        androidx.compose.foundation.layout.Box(Modifier.size(48.dp)
            .clickable(role = androidx.compose.ui.semantics.Role.Button,
                interactionSource = remember { androidx.compose.foundation.interaction.MutableInteractionSource() }, indication = null) {
                if (NativePlaybackPreferences.sessionMuted) {
                    music?.manualPost = postId
                    coordinator?.selectGroupManually(postId)
                }
                NativePlaybackPreferences.toggleSessionSound()
            }.semantics { contentDescription = if (NativePlaybackPreferences.sessionMuted) "Unmute post audio" else "Mute post audio" },
            contentAlignment = androidx.compose.ui.Alignment.BottomEnd) {
            Surface(shape = CircleShape, color = Color.Black.copy(alpha = .52f), contentColor = Color.White,
                modifier = Modifier.size(26.dp)) {
                androidx.compose.foundation.layout.Box(contentAlignment = androidx.compose.ui.Alignment.Center) {
                    SautiIcon(if (NativePlaybackPreferences.sessionMuted) Icons.AutoMirrored.Rounded.VolumeOff else Icons.AutoMirrored.Rounded.VolumeUp,
                        null, Modifier.size(13.dp))
                }
            }
        }
    }
}

/** Audio-only posts retain a reachable control in their content, never in the credit line. */
@Composable
internal fun NativeTextPostSoundSurface(postId: String, enabled: Boolean, content: @Composable () -> Unit) {
    if (!enabled) { content(); return }
    androidx.compose.foundation.layout.Box(Modifier.fillMaxWidth().heightIn(min = 48.dp)) {
        androidx.compose.foundation.layout.Box(Modifier.fillMaxWidth().padding(end = 48.dp)) { content() }
        NativeMediaSoundControl(postId, "text-audio:$postId", false,
            Modifier.align(androidx.compose.ui.Alignment.BottomEnd).padding(end = 14.dp, bottom = 8.dp))
    }
}
