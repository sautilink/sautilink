package com.sautilink.nativeapp.feature.videos

import android.content.Intent
import android.net.Uri
import android.os.SystemClock
import android.view.View
import android.view.ViewGroup
import androidx.compose.ui.semantics.SemanticsProperties
import androidx.compose.ui.test.*
import androidx.compose.ui.test.junit4.createEmptyComposeRule
import androidx.media3.common.Player
import androidx.media3.common.util.UnstableApi
import androidx.media3.ui.PlayerView
import androidx.test.platform.app.InstrumentationRegistry
import com.sautilink.nativeapp.MainActivity
import com.sautilink.nativeapp.ui.components.*
import org.json.JSONArray
import org.json.JSONObject
import org.junit.Assert.*
import org.junit.Assume.assumeTrue
import org.junit.Rule
import org.junit.Test
import java.util.concurrent.CopyOnWriteArrayList

/** Real navigation and authorized playback only. Never posts, messages or reactions. */
@androidx.annotation.OptIn(markerClass = [UnstableApi::class])
class HomeProfileReturnLiveProbe {
    @get:Rule val compose = createEmptyComposeRule()
    @Test fun homeProfileHomeRetainsTheReadingAnchorAndMeasuresPlaybackReturn() {
        val args = InstrumentationRegistry.getArguments()
        assumeTrue(args.getString("live_home_profile") == "true")
        val instrumentation = InstrumentationRegistry.getInstrumentation()
        val events = CopyOnWriteArrayList<NativeVideoStartupEvent>()
        val previous = NativeVideoStartupProbe.observer
        NativeVideoStartupProbe.observer = { events += it }
        var activity: MainActivity? = null
        fun players(view: View): List<PlayerView> = buildList {
            if (view is PlayerView) add(view)
            if (view is ViewGroup) for (i in 0 until view.childCount) addAll(players(view.getChildAt(i)))
        }
        fun playing(media: String? = null): Player? {
            var result: Player? = null
            instrumentation.runOnMainSync {
                result = activity?.let { players(it.window.decorView) }?.firstNotNullOfOrNull { view ->
                    view.player?.takeIf { it.isPlaying && (media == null || it.currentMediaItem?.mediaId == media) }
                }
            }
            return result
        }
        fun scroll() = compose.onAllNodes(hasScrollAction() and
            SemanticsMatcher.keyIsDefined(SemanticsProperties.VerticalScrollAxisRange)).onFirst()
            .performTouchInput { swipeUp(startY = height * .78f, endY = height * .30f, durationMillis = 400) }
        fun findVideo(): Player {
            repeat(8) {
                try { compose.waitUntil(4_000) { playing() != null } } catch (_: ComposeTimeoutException) { }
                playing()?.let { return it }
                scroll()
            }
            compose.waitUntil(20_000) { playing() != null }
            return requireNotNull(playing())
        }
        try {
            activity = instrumentation.startActivitySync(Intent(instrumentation.targetContext, MainActivity::class.java)
                .setAction(Intent.ACTION_VIEW).setData(Uri.parse("https://sautilink.com/home"))
                .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TASK)) as MainActivity
            compose.waitUntil(45_000) { compose.onAllNodesWithContentDescription("Profile").fetchSemanticsNodes().isNotEmpty() }
            var original = findVideo()
            var lastDiagnostic=0L
            compose.waitUntil(15_000) {
                // Home can legitimately select a different visible row while
                // its initial images/layout settle. Anchor the player actually
                // playing now, rather than waiting on a retired first decoder.
                playing()?.let { original = it }
                var watched = false
                var description=""
                var watchedMedia: String?=null
                instrumentation.runOnMainSync {
                    // A valid looping clip may be shorter than 1.5 seconds.
                    val target = original.duration.takeIf { it in 1L..2_999L }?.let { (it / 2).coerceAtLeast(1L) } ?: 1_500L
                    watched = original.isPlaying && original.currentPosition >= target
                    watchedMedia=original.currentMediaItem?.mediaId
                    description="position=${original.currentPosition} duration=${original.duration} playing=${original.isPlaying} error=${original.playerError?.errorCode}"
                }
                if (SystemClock.elapsedRealtime()-lastDiagnostic >= 5_000L) {
                    lastDiagnostic=SystemClock.elapsedRealtime()
                    instrumentation.sendStatus(0,android.os.Bundle().apply {
                        putString("homeDiagnostic","$description frameEvents=${events.count { it.stage == NativeVideoStartupStage.FIRST_FRAME }}")
                    })
                }
                watched && events.any { it.stage == NativeVideoStartupStage.FIRST_FRAME && it.mediaId == watchedMedia }
            }
            var mediaId = ""
            var position = 0L
            instrumentation.runOnMainSync { mediaId = original.currentMediaItem!!.mediaId; position = original.currentPosition }
            compose.onNodeWithTag("post-media:$mediaId").assertIsDisplayed()
            compose.onNodeWithContentDescription("Profile").performClick()
            compose.waitUntil(30_000) { compose.onAllNodesWithContentDescription("More profile options").fetchSemanticsNodes().isNotEmpty() }
            val profilePlayer = findVideo()
            compose.waitUntil(15_000) {
                var watched = false
                instrumentation.runOnMainSync { watched = profilePlayer.currentPosition >= 1_000L }
                watched
            }
            var profileMedia = ""
            instrumentation.runOnMainSync { profileMedia = profilePlayer.currentMediaItem!!.mediaId }
            val dwell = args.getString("profile_dwell_ms")?.toLongOrNull()?.coerceIn(0L, 120_000L) ?: 0L
            val dwellUntil = SystemClock.elapsedRealtime() + dwell
            while (SystemClock.elapsedRealtime() < dwellUntil)
                SystemClock.sleep(minOf(1_000L, dwellUntil - SystemClock.elapsedRealtime()).coerceAtLeast(1L))
            val returning = SystemClock.elapsedRealtime()
            val since = System.nanoTime()
            compose.onNodeWithContentDescription("Home").performClick()
            compose.waitUntil(30_000) { runCatching { compose.onNodeWithTag("post-media:$mediaId").assertIsDisplayed(); true }.getOrDefault(false) }
            val anchorMs = SystemClock.elapsedRealtime() - returning
            compose.waitUntil(35_000) { playing(mediaId) != null }
            val resumed = requireNotNull(playing(mediaId))
            val elapsed = SystemClock.elapsedRealtime() - returning
            val returns = events.filter { it.mediaId == mediaId && it.elapsedNanos >= since }
            val proof = JSONObject().put("homeAnchorMillis", anchorMs).put("homePlayingMillis", elapsed)
                .put("samePlayer", original === resumed).put("profilePlayedDifferentVideo", mediaId != profileMedia)
                .put("originalPositionMs", position).put("socialWrites", 0)
                .put("profileDwellMillis", dwell)
                .put("returnDescriptorRequests", returns.count { it.stage == NativeVideoStartupStage.DESCRIPTOR_BEGIN })
                .put("returnNetworkBytes", returns.filter { it.stage == NativeVideoStartupStage.HTTP_COMPLETE }.sumOf { it.bytes })
                .put("returnStages", JSONArray(returns.map { JSONObject().put("stage", it.stage.name)
                    .put("request", it.request.name).put("ms", (it.elapsedNanos - since) / 1_000_000L)
                    .put("durationMs", it.durationMillis).put("bytes", it.bytes) }))
            val name = args.getString("proof_name")?.takeIf { Regex("[a-z0-9-]{1,64}").matches(it) } ?: "home-profile-return"
            instrumentation.targetContext.openFileOutput("$name.json", 0).use { it.write(proof.toString(2).toByteArray(Charsets.UTF_8)) }
            instrumentation.sendStatus(0, android.os.Bundle().apply { putString("homeProfileReturn", proof.toString()) })
            if (args.getString("assert_warm_return") == "true") {
                assertSame("Profile must not evict the Home decoder just by showing another video", original, resumed)
                assertEquals("A warm return must not repeat playback metadata", 0, returns.count { it.stage == NativeVideoStartupStage.DESCRIPTOR_BEGIN })
            }
        } finally {
            NativeVideoStartupProbe.observer = previous
            instrumentation.runOnMainSync { activity?.finish() }
        }
    }
}
