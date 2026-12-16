package com.sautilink.nativeapp.feature.videos

import android.content.Intent
import android.net.Uri
import android.os.SystemClock
import android.view.View
import android.view.ViewGroup
import androidx.compose.ui.test.*
import androidx.compose.ui.test.junit4.createEmptyComposeRule
import androidx.media3.common.Player
import androidx.media3.ui.PlayerView
import androidx.test.platform.app.InstrumentationRegistry
import com.sautilink.nativeapp.MainActivity
import com.sautilink.nativeapp.ui.components.*
import org.json.JSONArray
import org.json.JSONObject
import org.junit.Assume.assumeTrue
import org.junit.Rule
import org.junit.Test
import java.util.Collections

/** Opt-in, visible playback/navigation only. No likes, follows, messages or posts. */
class MediaContinuityLiveProbe {
    @get:Rule val compose = createEmptyComposeRule()
    @Test fun homeScrollReturn() = checkReturn(false)
    @Test fun shortsScrollReturnAndLoop() = checkReturn(true)

    private fun checkReturn(shorts: Boolean) {
        assumeTrue(InstrumentationRegistry.getArguments().getString("live_media_continuity") == "true")
        val instrumentation = InstrumentationRegistry.getInstrumentation()
        val events = Collections.synchronizedList(mutableListOf<NativeVideoStartupEvent>())
        val replay = Collections.synchronizedList(mutableListOf<NativeVideoReplayEvent>())
        val old = NativeVideoStartupProbe.observer
        val oldReplay = NativeVideoReplayProbe.observer
        NativeVideoStartupProbe.observer = { events += it }
        NativeVideoReplayProbe.observer = { replay += it }
        var activity: MainActivity? = null
        fun views(view: View): List<PlayerView> = buildList {
            if (view is PlayerView) add(view)
            if (view is ViewGroup) for (i in 0 until view.childCount) addAll(views(view.getChildAt(i)))
        }
        data class State(val player: Player, val media: String, val position: Long, val buffered: Long)
        fun current(): State? {
            var result: State? = null
            instrumentation.runOnMainSync {
                activity?.let { screen -> views(screen.window.decorView).firstNotNullOfOrNull { view ->
                    view.player?.takeIf { it.isPlaying }?.let { player ->
                        player.currentMediaItem?.mediaId?.let { State(player, it, player.currentPosition, player.totalBufferedDuration) }
                    }
                } }?.let { result = it }
            }
            return result
        }
        try {
            val intent = Intent(instrumentation.targetContext, MainActivity::class.java)
                .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TASK)
            if (shorts) intent.setAction(Intent.ACTION_VIEW).setData(Uri.parse("https://sautilink.com/videos"))
            activity = instrumentation.startActivitySync(intent) as MainActivity
            compose.waitUntil(45_000) { current()?.position?.let { it >= 2500 } == true }
            val original = requireNotNull(current())
            val before = synchronized(events) { events.size }
            if (shorts) compose.onNodeWithTag("shorts-pager").performTouchInput { swipeUp(durationMillis = 450) }
            else compose.onRoot().performTouchInput {
                swipeUp(startY = height * .82f, endY = height * .18f, durationMillis = 450)
            }
            SystemClock.sleep(1200)
            var leftState = 0
            instrumentation.runOnMainSync { leftState = original.player.playbackState }
            val started = SystemClock.elapsedRealtime()
            val startNanos = System.nanoTime()
            if (shorts) compose.onNodeWithTag("shorts-pager").performTouchInput { swipeDown(durationMillis = 450) }
            else compose.onRoot().performTouchInput {
                swipeDown(startY = height * .2f, endY = height * .88f, durationMillis = 450)
            }
            val gestureFinished = SystemClock.elapsedRealtime()
            compose.waitUntil(35_000) { current()?.media == original.media }
            val back = requireNotNull(current())
            val proof = JSONObject().put("surface", if (shorts) "shorts" else "home")
                .put("gestureAndReturnMillis", SystemClock.elapsedRealtime() - started)
                .put("afterGestureMillis", SystemClock.elapsedRealtime() - gestureFinished)
                .put("samePlayer", back.player === original.player).put("positionBefore", original.position)
                .put("positionAfter", back.position).put("offscreenState", leftState).put("socialWrites", 0)
            val subsequent = synchronized(events) { events.drop(before).filter { it.mediaId == original.media } }
            proof.put("descriptorRequests", subsequent.count { it.stage == NativeVideoStartupStage.DESCRIPTOR_BEGIN })
            proof.put("networkBytesOnReturn", subsequent.filter { it.stage == NativeVideoStartupStage.HTTP_COMPLETE }.sumOf { it.bytes })
            val stages = JSONArray()
            subsequent.filter { it.elapsedNanos >= startNanos && it.stage !in setOf(NativeVideoStartupStage.HTTP_HEADERS,
                NativeVideoStartupStage.HTTP_FIRST_BYTE, NativeVideoStartupStage.PRELOAD_POLICY) }.forEach {
                stages.put(JSONObject().put("stage", it.stage.name).put("request", it.request.name)
                    .put("ms", (it.elapsedNanos-startNanos)/1_000_000).put("bytes",it.bytes))
            }
            proof.put("returnStages", stages)
            val metrics = JSONArray()
            synchronized(replay) { replay.groupBy { it.stage to it.reason }.forEach { (key, group) ->
                metrics.put(JSONObject().put("stage", key.first.name).put("reason", key.second.name)
                    .put("count", group.size).put("bytes", group.sumOf { it.bytes }))
            } }
            proof.put("replay", metrics)
            // Start and end samples are fetched once; crossing the natural repeat
            // boundary must keep the same decoder and authorized descriptor.
            var duration = 0L
            val repeated = java.util.concurrent.atomic.AtomicBoolean(false)
            val repeatListener = object : Player.Listener {
                override fun onPositionDiscontinuity(oldPosition: Player.PositionInfo, newPosition: Player.PositionInfo, reason: Int) {
                    if (reason == Player.DISCONTINUITY_REASON_AUTO_TRANSITION && newPosition.mediaItem?.mediaId == original.media)
                        repeated.set(true)
                }
            }
            val loopEvents = synchronized(events) { events.size }
            val looping = SystemClock.elapsedRealtime()
            instrumentation.runOnMainSync {
                duration = back.player.duration
                if (duration > 2000L) { back.player.addListener(repeatListener); back.player.seekTo(duration - 700L) }
            }
            try {
                if (duration > 2000L) {
                    // Observing the transition avoids missing a short final-700ms
                    // window while the test/UI scheduler is busy.
                    compose.waitUntil(40_000) { repeated.get() && current()?.media == original.media }
                    val loopBack = requireNotNull(current())
                    val loopStages = synchronized(events) { events.drop(loopEvents).filter { it.mediaId == original.media } }
                    proof.put("seekAndRepeatMillis", SystemClock.elapsedRealtime() - looping)
                        .put("loopSamePlayer", loopBack.player === back.player)
                        .put("loopDescriptorRequests", loopStages.count { it.stage == NativeVideoStartupStage.DESCRIPTOR_BEGIN })
                    org.junit.Assert.assertSame("Repeating keeps the current decoder", back.player, loopBack.player)
                    org.junit.Assert.assertEquals("Repeating must not fetch its descriptor again", 0,
                        loopStages.count { it.stage == NativeVideoStartupStage.DESCRIPTOR_BEGIN })
                }
            } finally { instrumentation.runOnMainSync { back.player.removeListener(repeatListener) } }
            val name = if (shorts) "shorts-continuity-live.json" else "home-continuity-live.json"
            instrumentation.targetContext.openFileOutput(name, 0).use { it.write(proof.toString(2).toByteArray()) }
            instrumentation.sendStatus(0, android.os.Bundle().apply { putString("mediaContinuity", proof.toString()) })
        } finally {
            NativeVideoStartupProbe.observer = old
            NativeVideoReplayProbe.observer = oldReplay
            instrumentation.runOnMainSync { activity?.finish() }
        }
    }
}
