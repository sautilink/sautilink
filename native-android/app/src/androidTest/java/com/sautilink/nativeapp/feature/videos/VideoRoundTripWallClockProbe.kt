package com.sautilink.nativeapp.feature.videos

import android.content.Intent
import android.graphics.Rect
import android.net.Uri
import android.os.Bundle
import android.os.SystemClock
import android.view.InputDevice
import android.view.KeyEvent
import android.view.MotionEvent
import android.view.View
import android.view.ViewGroup
import androidx.media3.common.Player
import androidx.media3.ui.PlayerView
import androidx.test.platform.app.InstrumentationRegistry
import com.sautilink.nativeapp.MainActivity
import com.sautilink.nativeapp.ui.components.NativeVideoStartupEvent
import com.sautilink.nativeapp.ui.components.NativeVideoStartupProbe
import org.json.JSONArray
import org.json.JSONObject
import org.junit.Assert.*
import org.junit.Assume.assumeTrue
import org.junit.Test
import java.util.concurrent.CopyOnWriteArrayList

/** Real input + wall clock, without a Compose test clock replacing the app's
 * coroutine delays. Read-only: no social actions, uploads or downloads. */
class VideoRoundTripWallClockProbe {
    @Test fun homeShortsReturnAndFiveSwipesUseTheNormalApplicationClock() {
        assumeTrue(InstrumentationRegistry.getArguments().getString("live_video_wall_clock") == "true")
        val instrumentation = InstrumentationRegistry.getInstrumentation()
        val events = CopyOnWriteArrayList<NativeVideoStartupEvent>()
        val previous = NativeVideoStartupProbe.observer
        NativeVideoStartupProbe.observer = { events += it }
        val samples = JSONArray()
        val proof = JSONObject().put("writes", 0).put("samples", samples)
        var activity: MainActivity? = null
        val frameThread = android.os.HandlerThread("Sauti-video-frame-proof").apply { start() }
        val recordingFrames = java.util.concurrent.atomic.AtomicBoolean(false)
        val scrollFrames = CopyOnWriteArrayList<Pair<Long, Long>>()
        var refreshRate = 60f
        val frameListener = android.view.Window.OnFrameMetricsAvailableListener { _, metrics, _ ->
            if (recordingFrames.get() && metrics.getMetric(android.view.FrameMetrics.FIRST_DRAW_FRAME) == 0L) {
                val duration = metrics.getMetric(android.view.FrameMetrics.TOTAL_DURATION)
                val deadline = if (android.os.Build.VERSION.SDK_INT >= 31) metrics.getMetric(android.view.FrameMetrics.DEADLINE) else 0L
                if (duration > 0L) scrollFrames += duration to (deadline.takeIf { it > 0 } ?: (1_000_000_000L / refreshRate).toLong())
            }
        }
        fun views(root: View): List<PlayerView> = buildList {
            if (root is PlayerView) add(root)
            if (root is ViewGroup) for (i in 0 until root.childCount) addAll(views(root.getChildAt(i)))
        }
        fun current(): Pair<Player, Rect>? {
            var result: Pair<Player, Rect>? = null
            instrumentation.runOnMainSync {
                val candidates = activity?.let { views(it.window.decorView) }.orEmpty().mapNotNull { view ->
                    val bounds = Rect()
                    view.player?.takeIf { it.isPlaying && view.getGlobalVisibleRect(bounds) && bounds.height() > 100 }
                        ?.let { it to bounds }
                }
                assertTrue("Only one visible decoder may play", candidates.map { it.first }.distinct().size <= 1)
                result = candidates.firstOrNull()
            }
            return result
        }
        fun media(): String? {
            val player = current()?.first
            var value: String? = null
            instrumentation.runOnMainSync { value = player?.currentMediaItem?.mediaId }
            return value
        }
        fun position(): Long {
            val player = current()?.first
            var value = 0L
            instrumentation.runOnMainSync { value = player?.currentPosition ?: 0L }
            return value
        }
        fun await(label: String, timeout: Long = 25_000L, ready: () -> Boolean) {
            val end = SystemClock.elapsedRealtime() + timeout
            while (!ready() && SystemClock.elapsedRealtime() < end) SystemClock.sleep(40L)
            assertTrue(label, ready())
        }
        fun touch(x: Float, from: Float, to: Float = from, duration: Long = 50L) {
            var focused = false
            instrumentation.runOnMainSync { focused = activity?.hasWindowFocus() == true }
            assertTrue("Samsung must remain on the authorized Preview during this check", focused)
            val start = SystemClock.uptimeMillis()
            fun send(action: Int, y: Float) {
                val event = MotionEvent.obtain(start, SystemClock.uptimeMillis(), action, x, y, 0)
                event.source = InputDevice.SOURCE_TOUCHSCREEN
                try { instrumentation.sendPointerSync(event) } finally { event.recycle() }
            }
            send(MotionEvent.ACTION_DOWN, from)
            val steps = if (from == to) 1 else 30
            repeat(steps) { index ->
                SystemClock.sleep(duration / steps)
                if (steps > 1) send(MotionEvent.ACTION_MOVE, from + (to - from) * (index + 1f) / steps)
            }
            send(MotionEvent.ACTION_UP, to)
        }
        val size = instrumentation.targetContext.resources.displayMetrics
        fun swipe() = touch(size.widthPixels * .5f, size.heightPixels * .72f, size.heightPixels * .10f, 350L)
        fun record(kind: String, id: String, since: Long, startStage: String) {
            val relevant = events.filter { it.mediaId == id && it.elapsedNanos >= since }
            val start = relevant.firstOrNull { it.stage.name == startStage }?.elapsedNanos ?: since
            val boundary = if (kind.startsWith("home-to-shorts"))
                relevant.firstOrNull { it.stage.name == "SURFACE_BIND_BEGIN" }?.elapsedNanos
                    ?: relevant.first { it.stage.name == "HANDOFF_CLAIM" }.elapsedNanos
                else relevant.firstOrNull { it.stage.name == "RETURN_PLAYER_CLAIM" || it.stage.name == "SOURCE_PREPARE" }?.elapsedNanos ?: start
            val frame = relevant.firstOrNull { it.stage.name == "FIRST_FRAME" && it.elapsedNanos >= boundary }?.elapsedNanos
                ?: relevant.first { it.stage.name == "PAGE_CHANGED" }.elapsedNanos
            val sample = JSONObject().put("kind", kind).put("mediaId", id).put("frameMs", (frame - start) / 1_000_000L)
                .put("descriptorRequests", relevant.count { it.stage.name == "DESCRIPTOR_BEGIN" })
                .put("networkManifestRequests", relevant.count { it.stage.name == "HTTP_BEGIN" && it.request.name == "MANIFEST" })
                .put("preloadHit", relevant.any { it.stage.name == "PRELOAD_HIT" })
                .put("stages", JSONArray(relevant.map { JSONObject().put("stage", it.stage.name)
                    .put("ms", (it.elapsedNanos - start) / 1_000_000L).put("request", it.request.name)
                    .put("bytes", it.bytes).put("durationMs", it.durationMillis) }))
            samples.put(sample)
            instrumentation.sendStatus(0, Bundle().apply { putString("wallClockSample",
                "$kind: ${sample.getLong("frameMs")}ms descriptors=${sample.getInt("descriptorRequests")} manifests=${sample.getInt("networkManifestRequests")}") })
        }
        fun awaitFrame(id: String, since: Long, forward: Boolean = false) = await("Video must play a real new Surface frame") {
            val relevant = events.filter { it.mediaId == id && it.elapsedNanos >= since }
            val boundary = relevant.firstOrNull {
                if (forward) it.stage.name == "HANDOFF_CLAIM" else it.stage.name == "SOURCE_PREPARE" || it.stage.name == "RETURN_PLAYER_CLAIM"
            }?.elapsedNanos
            boundary != null && media() == id && relevant.any { it.stage.name == "FIRST_FRAME" && it.elapsedNanos >= boundary }
        }
        try {
            activity = instrumentation.startActivitySync(Intent(instrumentation.targetContext, MainActivity::class.java)
                .setAction(Intent.ACTION_VIEW).setData(Uri.parse("https://sautilink.com/home"))
                .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TASK)) as MainActivity
            instrumentation.runOnMainSync {
                refreshRate = activity!!.window.decorView.display?.refreshRate ?: 60f
                activity!!.window.addOnFrameMetricsAvailableListener(frameListener, android.os.Handler(frameThread.looper))
            }
            repeat(8) {
                if (current() == null) {
                    val end = SystemClock.elapsedRealtime() + 3_000L
                    while (current() == null && SystemClock.elapsedRealtime() < end) SystemClock.sleep(50L)
                    if (current() == null) swipe()
                }
            }
            await("Home video must be playing") { current() != null }
            val origin = requireNotNull(media())
            await("Home must have rendered before testing its handoff") { events.any { it.mediaId == origin && it.stage.name == "FIRST_FRAME" } }
            repeat(2) { trip ->
                val before = requireNotNull(current())
                val began = System.nanoTime()
                touch(before.second.centerX().toFloat(), before.second.centerY().toFloat())
                awaitFrame(origin, began, forward = true)
                assertSame("Forward handoff must keep Home's prepared player", before.first, current()?.first)
                record("home-to-shorts-$trip", origin, began, "HANDOFF_TAP")
                var expectedPosition = position()
                if (trip == 1) repeat(5) { index ->
                    if (index < 2) SystemClock.sleep(8_000L)
                    val previousMedia = media()
                    if (index == 0) expectedPosition = position()
                    val swipeStart = System.nanoTime()
                    recordingFrames.set(true)
                    swipe()
                    await("The next Short must render") {
                        val changed = events.lastOrNull { it.stage.name == "PAGE_CHANGED" && it.elapsedNanos >= swipeStart }
                        media()?.let { id -> changed?.mediaId == id && (id == previousMedia || events.any {
                            it.mediaId == id && it.stage.name == "FIRST_FRAME" && it.elapsedNanos >= swipeStart
                        }) } == true
                    }
                    record("swipe-$index", requireNotNull(media()), swipeStart, "VIEWPORT_INTENT")
                    SystemClock.sleep(200L)
                    recordingFrames.set(false)
                }
                val back = System.nanoTime()
                instrumentation.sendKeyDownUpSync(KeyEvent.KEYCODE_BACK)
                awaitFrame(origin, back)
                record(if (trip == 0) "return-home" else "return-home-after-five", origin, back, "RETURN_TAP")
                if (trip == 0) proof.put("directReturnReusedPlayer", current()?.first === before.first)
                val last = samples.getJSONObject(samples.length() - 1)
                assertEquals("Return must not fetch the descriptor again", 0, last.getInt("descriptorRequests"))
                assertEquals("Return must not fetch reserved manifests again", 0, last.getInt("networkManifestRequests"))
                assertTrue("Return must retain the watched position", position() >= expectedPosition - 700L)
            }
            proof.put("passed", true)
        } finally {
            recordingFrames.set(false)
            proof.put("inputWidth", size.widthPixels).put("inputHeight", size.heightPixels)
                .put("recentEvents", JSONArray(events.takeLast(45).map { JSONObject()
                    .put("stage", it.stage.name).put("mediaId", it.mediaId).put("elapsedMs", it.elapsedNanos / 1_000_000L) }))
            val durations = scrollFrames.map { it.first }.sorted()
            val missed = scrollFrames.count { it.first > it.second }
            proof.put("scrollFrames", durations.size).put("missedFrameDeadlines", missed)
                .put("scrollP95Ms", durations.takeIf { it.isNotEmpty() }?.let { it[((it.size - 1) * .95).toInt()] / 1_000_000.0 })
                .put("scrollMaxMs", durations.lastOrNull()?.div(1_000_000.0))
            instrumentation.targetContext.openFileOutput("video-wall-clock-proof.json", 0).use { it.write(proof.toString(2).toByteArray()) }
            NativeVideoStartupProbe.observer = previous
            instrumentation.runOnMainSync { activity?.window?.removeOnFrameMetricsAvailableListener(frameListener); activity?.finish() }
            frameThread.quitSafely()
        }
    }
}
