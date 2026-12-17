package com.sautilink.nativeapp.feature.videos

import android.content.Intent
import android.net.Uri
import android.os.SystemClock
import android.view.View
import android.view.ViewGroup
import androidx.compose.ui.test.*
import androidx.compose.ui.test.junit4.createEmptyComposeRule
import androidx.media3.common.Player
import androidx.media3.common.util.UnstableApi
import androidx.media3.ui.PlayerView
import androidx.test.platform.app.InstrumentationRegistry
import com.sautilink.nativeapp.MainActivity
import com.sautilink.nativeapp.ui.components.*
import org.json.JSONObject
import org.json.JSONArray
import org.junit.Assert.*
import org.junit.Assume.assumeTrue
import org.junit.Rule
import org.junit.Test
import java.util.concurrent.CopyOnWriteArrayList

/** Real rapid forward/back swipes, no social writes. */
@androidx.annotation.OptIn(markerClass = [UnstableApi::class])
class ShortsRapidScrollLiveProbe {
    @get:Rule val compose = createEmptyComposeRule()
    @Test fun stoppingAfterRapidSwipesPlaysTheSelectedClipAndBackReusesItsMetadata() {
        assumeTrue(InstrumentationRegistry.getArguments().getString("live_rapid_shorts") == "true")
        val instrumentation = InstrumentationRegistry.getInstrumentation()
        var activity: MainActivity? = null
        val events = CopyOnWriteArrayList<NativeVideoStartupEvent>()
        val previous = NativeVideoStartupProbe.observer
        NativeVideoStartupProbe.observer = { events += it }
        val replay = CopyOnWriteArrayList<NativeVideoReplayEvent>()
        val previousReplay = NativeVideoReplayProbe.observer
        NativeVideoReplayProbe.observer = { replay += it }
        fun views(view: View): List<PlayerView> = buildList {
            if (view is PlayerView) add(view)
            if (view is ViewGroup) for (i in 0 until view.childCount) addAll(views(view.getChildAt(i)))
        }
        fun playing(media: String? = null): Player? {
            var result: Player? = null
            instrumentation.runOnMainSync { result = activity?.let { views(it.window.decorView) }?.firstNotNullOfOrNull { view ->
                view.player?.takeIf { it.isPlaying && it.playerError == null && (media == null || it.currentMediaItem?.mediaId == media) }
            } }
            return result
        }
        fun target() = requireNotNull(events.lastOrNull { it.stage == NativeVideoStartupStage.PAGE_CHANGED }?.mediaId)
        try {
            activity = instrumentation.startActivitySync(Intent(instrumentation.targetContext, MainActivity::class.java)
                .setAction(Intent.ACTION_VIEW).setData(Uri.parse("https://sautilink.com/home"))
                .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TASK)) as MainActivity
            compose.waitUntil(45_000) { compose.onAllNodesWithContentDescription("Short Videos").fetchSemanticsNodes().isNotEmpty() }
            compose.onNodeWithContentDescription("Short Videos").performClick()
            compose.waitUntil(45_000) { playing() != null && compose.onAllNodesWithTag("shorts-pager").fetchSemanticsNodes().isNotEmpty() }
            repeat(4) { compose.onNodeWithTag("shorts-pager").performTouchInput { swipeUp(durationMillis = 180) } }
            compose.waitForIdle()
            val selected = target()
            val stopped = SystemClock.elapsedRealtime()
            compose.waitUntil(30_000) { playing(selected) != null && events.any { it.mediaId == selected && it.stage == NativeVideoStartupStage.FIRST_FRAME } }
            val stopToPlay = SystemClock.elapsedRealtime() - stopped
            compose.onAllNodesWithText("This video could not be played.").assertCountEquals(0)
            // Return to a clip actually decoded above, rather than an unviewed skipped page.
            compose.onNodeWithTag("shorts-pager").performTouchInput { swipeUp(durationMillis = 240) }
            compose.waitForIdle()
            compose.waitUntil(30_000) { playing(target()) != null }
            val returning = SystemClock.elapsedRealtime()
            val since = System.nanoTime()
            compose.onNodeWithTag("shorts-pager").performTouchInput { swipeDown(durationMillis = 240) }
            compose.waitForIdle()
            assertEquals(selected, target())
            compose.waitUntil(30_000) { playing(selected) != null }
            compose.waitUntil(30_000) { events.any { it.mediaId == selected && it.stage == NativeVideoStartupStage.FIRST_FRAME && it.elapsedNanos >= since } }
            val descriptors = events.count { it.mediaId == selected && it.stage == NativeVideoStartupStage.DESCRIPTOR_BEGIN && it.elapsedNanos >= since }
            assertEquals("A viewed short must retain its valid metadata on a back swipe", 0, descriptors)
            compose.onAllNodesWithText("This video could not be played.").assertCountEquals(0)
            val proof = JSONObject().put("rapidForwardSwipes", 4).put("stoppedClipPlaying", true)
                .put("stopToPlayingMillis", stopToPlay).put("returnToViewedClipMillis", SystemClock.elapsedRealtime() - returning)
                .put("returnDescriptorRequests", descriptors).put("socialWrites", 0)
                .put("returnCacheBytes", replay.filter { it.mediaId == selected && it.stage == NativeVideoReplayStage.CACHE_HIT && it.elapsedNanos >= since }.sumOf { it.bytes })
                .put("returnStages", JSONArray(events.filter { it.mediaId == selected && it.elapsedNanos >= since }.map {
                    JSONObject().put("stage", it.stage.name).put("request", it.request.name)
                        .put("ms", (it.elapsedNanos - since) / 1_000_000L).put("durationMs", it.durationMillis).put("bytes", it.bytes)
                }))
            instrumentation.targetContext.openFileOutput("shorts-rapid-scroll-proof.json", 0).use { it.write(proof.toString(2).toByteArray(Charsets.UTF_8)) }
            instrumentation.sendStatus(0, android.os.Bundle().apply { putString("shortsRapidScroll", proof.toString()) })
        } finally {
            NativeVideoStartupProbe.observer = previous
            NativeVideoReplayProbe.observer = previousReplay
            instrumentation.runOnMainSync { activity?.finish() }
        }
    }
}
