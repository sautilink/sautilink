package com.sautilink.nativeapp.feature.videos

import android.content.Context
import android.view.ViewOutlineProvider
import android.widget.FrameLayout
import androidx.compose.foundation.pager.PagerState
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberUpdatedState
import androidx.compose.runtime.snapshotFlow
import androidx.compose.ui.Modifier
import androidx.compose.ui.viewinterop.AndroidView
import androidx.media3.common.util.UnstableApi
import androidx.media3.exoplayer.ExoPlayer
import androidx.media3.ui.PlayerView
import com.sautilink.nativeapp.feature.home.createNativeFeedPlayerView
import com.sautilink.nativeapp.ui.components.NativeVideoStartupProbe
import com.sautilink.nativeapp.ui.components.NativeVideoStartupStage

@androidx.annotation.OptIn(markerClass = [UnstableApi::class])
private class ShortsSurfaceHost(context: Context) : FrameLayout(context) {
    val video = createNativeFeedPlayerView(context)
    private var offset = 0f
    init {
        setBackgroundColor(android.graphics.Color.BLACK)
        outlineProvider = ViewOutlineProvider.BOUNDS
        clipToOutline = true
        clipChildren = true
        video.setBackgroundColor(android.graphics.Color.BLACK)
        video.setShutterBackgroundColor(android.graphics.Color.BLACK)
        addView(video, LayoutParams(LayoutParams.MATCH_PARENT, LayoutParams.MATCH_PARENT))
        addOnLayoutChangeListener { _, _, _, _, _, _, _, _, _ -> followPage(offset) }
    }
    fun followPage(fraction: Float) {
        offset = fraction
        video.translationY = -fraction * height
    }
}

/** One Surface for the open viewer, rather than a new Surface at every page
 * midpoint. The native child follows the active page; its static native parent
 * clips it to the viewport, including Samsung SurfaceView layers. Pager posters
 * cover inactive pages. Only one player is ever attached here.
 */
@Composable
@androidx.annotation.OptIn(markerClass = [UnstableApi::class])
internal fun NativeShortsVideoSurface(player: ExoPlayer, mediaId: String, playing: Boolean,
    pager: PagerState, onView: (PlayerView?) -> Unit, modifier: Modifier = Modifier) {
    val latestView = rememberUpdatedState(onView)
    val surfaceHost = remember { mutableStateOf<ShortsSurfaceHost?>(null) }
    LaunchedEffect(pager, surfaceHost.value) {
        val host = surfaceHost.value ?: return@LaunchedEffect
        snapshotFlow { pager.currentPageOffsetFraction }.collect(host::followPage)
    }
    AndroidView(factory = { ShortsSurfaceHost(it).also { host -> surfaceHost.value = host } }, update = { host ->
        if (host.video.player !== player) {
            NativeVideoStartupProbe.mark(mediaId, NativeVideoStartupStage.SURFACE_BIND_BEGIN)
            host.video.player = player
            NativeVideoStartupProbe.mark(mediaId, NativeVideoStartupStage.SURFACE_BIND_END)
        }
        latestView.value(host.video)
        host.video.keepScreenOn = playing
        host.followPage(pager.currentPageOffsetFraction)
    }, onRelease = {
        it.video.player = null
        latestView.value(null)
    }, modifier = modifier)
}
