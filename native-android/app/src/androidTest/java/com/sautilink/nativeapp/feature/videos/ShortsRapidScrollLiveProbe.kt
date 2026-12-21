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
            val shortsStarted = System.nanoTime() // Home's disposed loader cannot contribute readiness after the navigation commits.
            compose.waitUntil(45_000) { playing() != null && compose.onAllNodesWithTag("shorts-pager").fetchSemanticsNodes().isNotEmpty() }
            val readyTarget = InstrumentationRegistry.getArguments().getString("ready_ahead")?.toIntOrNull()?.coerceIn(0,50) ?: 0
            val warmingStarted = SystemClock.elapsedRealtime()
            fun preparedCount() = events.filter { it.stage == NativeVideoStartupStage.PRELOAD_READY && it.elapsedNanos >= shortsStarted }.map { it.mediaId }.distinct().size
            var lastProgress=0
            var lastDiagnostic=0L
            val warmTimeout=InstrumentationRegistry.getArguments().getString("warm_timeout_ms")?.toLongOrNull()?.coerceIn(10_000L,600_000L) ?: 180_000L
            if (readyTarget > 0) compose.waitUntil(warmTimeout) {
                val count=preparedCount()
                if (SystemClock.elapsedRealtime()-lastDiagnostic >= 5_000L) {
                    lastDiagnostic=SystemClock.elapsedRealtime()
                    val policy=events.lastOrNull { it.stage == NativeVideoStartupStage.PRELOAD_POLICY }?.preload
                    var description="no player"
                    val currentPlayer=playing()
                    instrumentation.runOnMainSync { currentPlayer?.let { p ->
                        description="position=${p.currentPosition} duration=${p.duration} buffered=${p.totalBufferedDuration} percent=${p.bufferedPercentage}"
                    } }
                    instrumentation.sendStatus(0,android.os.Bundle().apply {
                        val delivery=events.filter { it.stage == NativeVideoStartupStage.DESCRIPTOR_READY }.groupBy { it.mediaId }.values.mapNotNull { it.lastOrNull()?.request }
                        putString("warmDiagnostic","ready=$count descriptors=${events.count { it.stage == NativeVideoStartupStage.DESCRIPTOR_READY }} hls=${delivery.count { it==NativeVideoStartupRequest.MANIFEST }} mp4=${delivery.count { it==NativeVideoStartupRequest.MP4 }} policy=$policy $description")
                    })
                }
                if (count >= lastProgress+5) {
                    lastProgress=count
                    instrumentation.sendStatus(0,android.os.Bundle().apply { putInt("preparedAhead",count) })
                }
                count >= readyTarget
            }
            val warmMillis = SystemClock.elapsedRealtime() - warmingStarted
            val preparedBeforeSwipes = preparedCount()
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
                .put("preparedBeforeSwipes", preparedBeforeSwipes).put("readyTarget", readyTarget).put("warmWindowMillis", warmMillis)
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
