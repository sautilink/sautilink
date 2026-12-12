package com.sautilink.nativeapp.feature.videos

import android.content.Intent
import android.net.Uri
import android.os.Bundle
import android.os.SystemClock
import android.view.View
import android.view.ViewGroup
import androidx.media3.ui.PlayerView
import androidx.test.platform.app.InstrumentationRegistry
import com.sautilink.nativeapp.MainActivity
import org.junit.Assert.*
import org.junit.Assume.assumeTrue
import org.junit.Test

/** Read-only reproduction using the exact post reported by the owner. */
class VideoDisplayGeometryLiveProbe {
    @Test fun reportedPortraitUsesDecodedDisplayGeometry() {
        val instrumentation = InstrumentationRegistry.getInstrumentation()
        assumeTrue(InstrumentationRegistry.getArguments().getString("live_video_geometry") == "true")
        val profile = InstrumentationRegistry.getArguments().getString("geometry_profile") == "true"
        val path = if (profile) "/u/toonstudios" else "/post/80fa44ae-9aea-43f2-a405-42cebd523a31"
        val activity = instrumentation.startActivitySync(Intent(instrumentation.targetContext, MainActivity::class.java)
            .setAction(Intent.ACTION_VIEW).setData(Uri.parse("https://sautilink.com$path"))
            .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TASK)) as MainActivity
        fun views(root: View): List<PlayerView> = buildList {
            if (root is PlayerView) add(root)
            if (root is ViewGroup) for (index in 0 until root.childCount) addAll(views(root.getChildAt(index)))
        }
        var ready = false
        var proof = ""
        val deadline = SystemClock.elapsedRealtime() + 60_000L
        var nextScroll = SystemClock.elapsedRealtime() + 8_000L
        var found = false
        var firstFrameAspect: Float? = null
        try {
            while (!ready && SystemClock.elapsedRealtime() < deadline) {
                instrumentation.runOnMainSync {
                    val view = views(activity.window.decorView).firstOrNull {
                        it.player?.currentMediaItem?.mediaId == "09209bd3-7897-483d-8f34-4fc986deb85d"
                    }
                    if (view != null) {
                        found = true
                        if (firstFrameAspect == null && view.width > 0 && view.height > 0)
                            firstFrameAspect = view.width.toFloat() / view.height
                        val player = view.player!!
                        val size = player.videoSize
                        val aspect = com.sautilink.nativeapp.feature.home.displayedVideoAspect(size.width, size.height, size.pixelWidthHeightRatio)
                        if (player.isPlaying && aspect != null && view.width > 0 && view.height > 0) {
                            proof = "display=${size.width}x${size.height} sar=${size.pixelWidthHeightRatio} frame=${view.width}x${view.height} encoded=${(player as? androidx.media3.exoplayer.ExoPlayer)?.videoFormat}"
                            assertTrue("Reported clip must actually be portrait: $proof", aspect < 1f)
                            val expected = if (profile) 2f / 3f else .8f
                            ready = kotlin.math.abs(view.width.toFloat() / view.height - expected) < .02f
                        }
                    }
                }
                if (!ready && !found && profile && SystemClock.elapsedRealtime() >= nextScroll) {
                    val display = instrumentation.targetContext.resources.displayMetrics
                    val down = SystemClock.uptimeMillis()
                    fun send(action: Int, y: Float) {
                        val event = android.view.MotionEvent.obtain(down, SystemClock.uptimeMillis(), action, display.widthPixels * .5f, y, 0)
                        event.source = android.view.InputDevice.SOURCE_TOUCHSCREEN
                        try { instrumentation.sendPointerSync(event) } finally { event.recycle() }
                    }
                    send(android.view.MotionEvent.ACTION_DOWN, display.heightPixels * .75f)
                    repeat(20) { index ->
                        SystemClock.sleep(20L)
                        send(android.view.MotionEvent.ACTION_MOVE, display.heightPixels * (.75f - .35f * (index + 1) / 20f))
                    }
                    send(android.view.MotionEvent.ACTION_UP, display.heightPixels * .4f)
                    nextScroll = SystemClock.elapsedRealtime() + 2_000L
                }
                if (!ready) SystemClock.sleep(100L)
            }
            instrumentation.sendStatus(0, Bundle().apply { putString("geometryProof", "$proof firstLayoutAspect=$firstFrameAspect") })
            val screenshot = instrumentation.uiAutomation.takeScreenshot()
            if (screenshot != null) instrumentation.targetContext.openFileOutput("video-geometry-${if (profile) "profile" else "detail"}.png", 0).use {
                screenshot.compress(android.graphics.Bitmap.CompressFormat.PNG, 100, it)
            }
            assertTrue("Display frame must follow actual geometry: $proof", ready)
            assertTrue("The first layout before playback must already have its final aspect: $proof first=$firstFrameAspect",
                firstFrameAspect?.let { kotlin.math.abs(it - (if (profile) 2f/3f else .8f)) < .02f } == true)
        } finally { instrumentation.runOnMainSync { activity.finish() } }
    }
}
