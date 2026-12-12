package com.sautilink.nativeapp.feature.videos

import android.content.Intent
import android.net.Uri
import android.os.Bundle
import android.view.View
import android.view.ViewGroup
import androidx.compose.ui.semantics.SemanticsProperties
import androidx.compose.ui.test.*
import androidx.compose.ui.test.junit4.createEmptyComposeRule
import androidx.media3.common.Player
import androidx.media3.ui.PlayerView
import androidx.test.platform.app.InstrumentationRegistry
import com.sautilink.nativeapp.MainActivity
import com.sautilink.nativeapp.ui.components.NativeVideoStartupEvent
import com.sautilink.nativeapp.ui.components.NativeVideoStartupProbe
import com.sautilink.nativeapp.ui.components.NativeVideoStartupStage
import org.json.JSONArray
import org.json.JSONObject
import org.junit.Assert.*
import org.junit.Assume.assumeTrue
import org.junit.Rule
import org.junit.Test
import java.util.concurrent.CopyOnWriteArrayList

/** Opt-in, read-only timing of the real Home handoff and successive Shorts.
 * Timings come from player events, excluding screenshot/automation idle cost.
 * No reactions, follows, posts, messages or downloads are submitted.
 */
class ShortsStartupLiveProbe {
    @get:Rule val compose = createEmptyComposeRule()

    @Test fun homeHandoffAndFiveSwipesReportActualFrameAndPreloadTimings() {
        val instrumentation = InstrumentationRegistry.getInstrumentation()
        assumeTrue(InstrumentationRegistry.getArguments().getString("live_video_startup") == "true")
        val events = CopyOnWriteArrayList<NativeVideoStartupEvent>()
        val oldObserver = NativeVideoStartupProbe.observer
        NativeVideoStartupProbe.observer = { events += it }
        var activity: MainActivity? = null
        val samples = JSONArray()
        val proof = JSONObject().put("writes", 0).put("samples", samples)
        fun views(root: View): List<PlayerView> = buildList {
            if (root is PlayerView) add(root)
            if (root is ViewGroup) for (index in 0 until root.childCount) addAll(views(root.getChildAt(index)))
        }
        fun currentPlayer(): Player? {
            var result: Player? = null
            instrumentation.runOnMainSync {
                val active = activity?.let { views(it.window.decorView) }.orEmpty()
                    .mapNotNull { it.player }.distinct().filter { it.isPlaying }
                assertTrue("Only one visible video may play", active.size <= 1)
                result = active.firstOrNull()
            }
            return result
        }
        fun currentId(): String? {
            var id: String? = null
            val player = currentPlayer()
            instrumentation.runOnMainSync { id = player?.currentMediaItem?.mediaId }
            return id
        }
        fun visible(label: String) = compose.onAllNodesWithContentDescription(label).fetchSemanticsNodes().isNotEmpty()
        fun watchFor(durationMs: Long) {
            // ExoPlayer uses wall time, but Compose's test clock drives the
            // lookahead delays. A plain sleep freezes that clock and creates a
            // false preload failure. Keep both clocks progressing together.
            val automatic = compose.mainClock.autoAdvance
            compose.mainClock.autoAdvance = false
            var last = android.os.SystemClock.elapsedRealtime()
            val end = last + durationMs
            try {
                while (last < end) {
                    android.os.SystemClock.sleep(40L)
                    val now = android.os.SystemClock.elapsedRealtime()
                    compose.mainClock.advanceTimeBy((now - last).coerceAtLeast(1L))
                    last = now
                }
            } finally { compose.mainClock.autoAdvance = automatic }
            compose.waitForIdle()
        }
        fun record(media: String, since: Long, kind: String) {
            val relevant = events.filter { it.mediaId == media && it.elapsedNanos >= since }
            val origin = relevant.firstOrNull { it.stage == NativeVideoStartupStage.HANDOFF_TAP }
                ?: relevant.firstOrNull { it.stage == NativeVideoStartupStage.VIEWPORT_INTENT }
            val frame = relevant.first { it.stage == NativeVideoStartupStage.FIRST_FRAME }
            samples.put(JSONObject().put("kind", kind).put("mediaId", media)
                .put("frameMs", (frame.elapsedNanos - (origin?.elapsedNanos ?: since)) / 1_000_000L)
                .put("descriptorRequests", relevant.count { it.stage == NativeVideoStartupStage.DESCRIPTOR_BEGIN })
                .put("preloadHit", relevant.any { it.stage.name == "PRELOAD_HIT" })
                .put("stages", JSONArray(relevant.map { JSONObject().put("stage", it.stage.name)
                    .put("ms", (it.elapsedNanos - since) / 1_000_000L).put("request", it.request.name)
                    .put("durationMs", it.durationMillis).put("bytes", it.bytes).put("status", it.status) })))
            instrumentation.sendStatus(0, Bundle().apply { putString("startupSample", samples.getJSONObject(samples.length() - 1)
                .let { "${it.getString("kind")}: ${it.getLong("frameMs")}ms, preloadHit=${it.getBoolean("preloadHit")}" }) })
        }
        try {
            activity = instrumentation.startActivitySync(Intent(instrumentation.targetContext, MainActivity::class.java)
                .setAction(Intent.ACTION_VIEW).setData(Uri.parse("https://sautilink.com/home"))
                .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TASK)) as MainActivity
            compose.waitUntil(30_000) { visible("Short Videos") }
            val targetMedia = InstrumentationRegistry.getArguments().getString("startup_media")
            if (targetMedia != null) {
                compose.onAllNodes(hasScrollAction() and SemanticsMatcher.keyIsDefined(SemanticsProperties.VerticalScrollAxisRange))
                    .onFirst().performScrollToNode(hasTestTag("post-media:$targetMedia"))
            }
            repeat(8) {
                if (currentPlayer() == null || targetMedia != null && currentId() != targetMedia) {
                    try { compose.waitUntil(3_000) { currentPlayer() != null && (targetMedia == null || currentId() == targetMedia) } } catch (_: ComposeTimeoutException) { }
                    if (targetMedia == null && currentPlayer() == null) compose.onAllNodes(hasScrollAction() and
                        SemanticsMatcher.keyIsDefined(SemanticsProperties.VerticalScrollAxisRange)).onFirst()
                        .performTouchInput { swipeUp(startY = height * .78f, endY = height * .30f, durationMillis = 400) }
                }
            }
            compose.waitUntil(20_000) { currentPlayer() != null && (targetMedia == null || currentId() == targetMedia) }
            val original = requireNotNull(currentPlayer())
            val media = requireNotNull(currentId())
            val handoffStart = System.nanoTime()
            compose.onNodeWithTag("open-shorts:$media").performClick()
            compose.waitUntil(20_000) { visible("Video options") && currentId() == media &&
                events.any { it.mediaId == media && it.stage == NativeVideoStartupStage.FIRST_FRAME && it.elapsedNanos >= handoffStart } }
            assertSame("Home must hand off its prepared decoder", original, currentPlayer())
            assertEquals("Warm handoff must not refetch its descriptor", 0,
                events.count { it.mediaId == media && it.stage == NativeVideoStartupStage.DESCRIPTOR_BEGIN && it.elapsedNanos >= handoffStart })
            record(media, handoffStart, "home-handoff")
            repeat(5) { index ->
                // First two allow normal lookahead; the last three exercise a
                // quick succession, without waiting for speculative completion.
                // The same fixed viewing interval is used on the old and new
                // APKs, including old APKs without preload diagnostic events.
                if (index < 2) watchFor(8_000L)
                val previous = currentId()
                val began = System.nanoTime()
                compose.onNodeWithTag("shorts-pager").performTouchInput { swipeUp(durationMillis = 450) }
                compose.waitUntil(20_000) { currentId()?.let { id -> id != previous && events.any {
                    it.mediaId == id && it.stage == NativeVideoStartupStage.FIRST_FRAME && it.elapsedNanos >= began
                } } == true }
                record(requireNotNull(currentId()), began, if (index < 2) "lookahead-swipe" else "quick-swipe")
            }
            proof.put("passed", true)
        } finally {
            val policies = JSONArray()
            // Reflection keeps the same read-only probe runnable on the old
            // APK, which predates these optional diagnostic fields.
            val policyGetter = NativeVideoStartupEvent::class.java.methods.firstOrNull { it.name == "getPreload" }
            fun property(value: Any, name: String): Any? = value.javaClass.getMethod("get$name").invoke(value)
            events.mapNotNull { event -> policyGetter?.invoke(event)?.let { event.mediaId to it } }
                .groupBy { it.first }.forEach { (id, rows) ->
                    val last = rows.last().second
                    policies.put(JSONObject().put("mediaId", id).put("observations", rows.size)
                        .put("permittedObservations", rows.count { property(it.second, "Permitted") == true })
                        .put("lastBufferedMs", property(last, "BufferedMs")).put("playing", property(last, "Playing"))
                        .put("metered", property(last, "Metered")).put("measuredMbps", property(last, "MeasuredMbps"))
                        .put("saveData", property(last, "SaveData")).put("stressed", property(last, "Stressed"))
                        .put("qualityAligned", property(last, "QualityAligned")))
                }
            proof.put("preloadPolicies", policies).put("preparedMedia", JSONArray(events.filter { it.stage.name == "PRELOAD_READY" }.map { it.mediaId }.distinct()))
            instrumentation.targetContext.openFileOutput("shorts-startup-live-proof.json", 0).use {
                it.write(proof.toString(2).toByteArray())
            }
            instrumentation.sendStatus(0, Bundle().apply { putString("shortsStartup", proof.toString()) })
            NativeVideoStartupProbe.observer = oldObserver
            instrumentation.runOnMainSync { activity?.finish() }
        }
    }
}
