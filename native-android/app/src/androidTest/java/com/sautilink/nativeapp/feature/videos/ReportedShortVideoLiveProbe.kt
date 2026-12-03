package com.sautilink.nativeapp.feature.videos

import android.content.Intent
import android.net.Uri
import android.os.Bundle
import android.view.View
import android.view.ViewGroup
import androidx.compose.ui.test.junit4.createEmptyComposeRule
import androidx.media3.ui.PlayerView
import androidx.test.platform.app.InstrumentationRegistry
import com.sautilink.nativeapp.MainActivity
import com.sautilink.nativeapp.SautiLinkApplication
import com.sautilink.nativeapp.feature.profile.NativeProfileActivityClient
import com.sautilink.nativeapp.feature.profile.ProfileActivityEntry
import com.sautilink.nativeapp.feature.profile.profileActivityFeedPost
import com.sautilink.nativeapp.ui.components.NativeVideoStartupEvent
import com.sautilink.nativeapp.ui.components.NativeVideoStartupProbe
import com.sautilink.nativeapp.ui.components.NativeVideoStartupStage
import kotlinx.coroutines.runBlocking
import org.json.JSONObject
import org.junit.Assert.*
import org.junit.Assume.assumeTrue
import org.junit.Rule
import org.junit.Test
import java.util.concurrent.CopyOnWriteArrayList
import java.util.concurrent.atomic.AtomicReference

/** Explicitly opt-in, public content only, no reactions/messages/posts are written. */
class ReportedShortVideoLiveProbe {
    @get:Rule val compose = createEmptyComposeRule()
    @Test fun theReportedMariamVideoCanReachPlayingFrames() {
        assumeTrue(InstrumentationRegistry.getArguments().getString("live_reported_video") == "true")
        val instrumentation = InstrumentationRegistry.getInstrumentation()
        val session = AtomicReference<NativeShortsSession?>()
        val oldSession = NativeShortsSession.testObserver
        val oldStartup = NativeVideoStartupProbe.observer
        val events = CopyOnWriteArrayList<NativeVideoStartupEvent>()
        NativeShortsSession.testObserver = { session.set(it) }
        NativeVideoStartupProbe.observer = { events += it }
        var activity: MainActivity? = null
        fun players(view: View): List<PlayerView> = buildList {
            if (view is PlayerView) add(view)
            if (view is ViewGroup) for (i in 0 until view.childCount) addAll(players(view.getChildAt(i)))
        }
        try {
            activity = instrumentation.startActivitySync(Intent(instrumentation.targetContext, MainActivity::class.java)
                .setAction(Intent.ACTION_VIEW).setData(Uri.parse("https://sautilink.com/home"))
                .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TASK)) as MainActivity
            compose.waitUntil(30_000) { session.get() != null }
            val auth = (instrumentation.targetContext.applicationContext as SautiLinkApplication).productionAuth
            val client = NativeProfileActivityClient(auth)
            val found = runBlocking {
                var target: ProfileActivityEntry? = null
                for (page in 0..2) {
                    val entries = client.entries("thabitmariam", "posts", 50, page * 50).entries
                    target = entries.firstOrNull { it.body.contains("lisingoje", true) && it.media.any { m -> m.kind == "video" } }
                    if (target != null || entries.size < 50) break
                }
                target
            }
            assertNotNull("The public video shown in the user's screenshot must be located before claiming it was checked", found)
            val item = requireNotNull(found)
            val post = profileActivityFeedPost(item)
            val video = post.media.first { it.kind == "video" }
            instrumentation.runOnMainSync { session.get()!!.open(post, video.id, 0L, null,
                ShortsFeedContext(listOf(post), mapOf(post.id to item.liked), mapOf(post.id to item.saved), mapOf(post.id to item.reposted), emptyMap())) }
            var position = 0L; var duration = 0L; var originalFile = false
            compose.waitUntil(45_000) {
                var ready = false
                instrumentation.runOnMainSync {
                    val player = players(activity!!.window.decorView).firstNotNullOfOrNull { it.player?.takeIf { p ->
                        p.currentMediaItem?.mediaId == video.id && p.isPlaying && p.currentPosition > 2_000L } }
                    if (player != null) {
                        assertNull(player.playerError)
                        position = player.currentPosition; duration = player.duration
                        originalFile = player.currentMediaItem?.localConfiguration?.mimeType == androidx.media3.common.MimeTypes.VIDEO_MP4
                        ready = true
                    }
                }
                ready
            }
            val proof = JSONObject().put("postId", post.id).put("mediaId", video.id).put("positionMs", position)
                .put("durationMs", duration).put("originalFile", originalFile).put("playing", true)
                .put("gatewayFailures", events.count { it.mediaId == video.id && it.stage == NativeVideoStartupStage.FAILURE && it.status in 500..599 })
                .put("writes", 0)
            instrumentation.targetContext.openFileOutput("reported-short-video-proof.json", 0).use { it.write(proof.toString(2).toByteArray()) }
            instrumentation.sendStatus(0, Bundle().apply { putString("reportedVideo", proof.toString()) })
        } finally {
            NativeShortsSession.testObserver = oldSession
            NativeVideoStartupProbe.observer = oldStartup
            instrumentation.runOnMainSync { activity?.finish() }
        }
    }
}
