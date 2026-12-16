package com.sautilink.nativeapp.feature.videos

import android.content.Intent
import android.net.Uri
import android.os.Bundle
import android.os.SystemClock
import androidx.compose.ui.test.*
import androidx.compose.ui.test.junit4.createEmptyComposeRule
import androidx.test.platform.app.InstrumentationRegistry
import com.sautilink.nativeapp.MainActivity
import com.sautilink.nativeapp.SautiLinkApplication
import com.sautilink.nativeapp.feature.home.StagingFeedClient
import com.sautilink.nativeapp.ui.components.*
import org.json.JSONObject
import org.junit.Assert.*
import org.junit.Assume.assumeTrue
import org.junit.Rule
import org.junit.Test
import java.util.concurrent.CopyOnWriteArrayList

/** Opt-in real-session read only. No public posts, reactions or messages are written. */
class HomeShortsEntryLiveProbe {
    @get:Rule val compose = createEmptyComposeRule()
    @Test fun homeWarmsShortsAndTabShowsPlayingContent() {
        assumeTrue(InstrumentationRegistry.getArguments().getString("live_shorts_entry") == "true")
        val instrumentation = InstrumentationRegistry.getInstrumentation()
        val context = instrumentation.targetContext
        val auth = (context.applicationContext as SautiLinkApplication).productionAuth
        val events = CopyOnWriteArrayList<NativeVideoStartupEvent>()
        var session: NativeShortsSession? = null
        val oldSessionObserver = NativeShortsSession.testObserver
        NativeShortsSession.testObserver = {session=it}
        val previous = NativeVideoStartupProbe.observer
        NativeVideoStartupProbe.observer = { events += it }
        val activity = instrumentation.startActivitySync(Intent(context, MainActivity::class.java)
            .setAction(Intent.ACTION_VIEW).setData(Uri.parse("https://sautilink.com/home"))
            .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TASK)) as MainActivity
        try {
            compose.waitUntil(30_000) { auth.account != null &&
                compose.onAllNodesWithContentDescription("Short Videos").fetchSemanticsNodes().isNotEmpty() }
            val client = StagingFeedClient(auth)
            compose.waitUntil(35_000) { client.cached("short_videos")?.posts?.any { p -> p.media.any { it.kind == "video" } } == true }
            val page = requireNotNull(client.cached("short_videos"))
            val mediaIds = page.posts.flatMap { it.media }.filter { it.kind == "video" }.map { it.id }.toSet()
            val firstId=page.posts.flatMap {it.media}.first {it.kind=="video"}.id
            compose.waitUntil(25_000) {session?.tabPreparation?.snapshot(auth.account?.id,firstId,auth.mediaOrigin)!=null}
            val age = client.cacheAgeMs("short_videos")
            events.clear()
            val started = SystemClock.elapsedRealtime()
            compose.onNodeWithContentDescription("Short Videos").performClick()
            compose.waitUntil(25_000) { events.any { it.stage == NativeVideoStartupStage.FIRST_FRAME && it.mediaId in mediaIds } }
            val elapsed = SystemClock.elapsedRealtime() - started
            compose.onNodeWithTag("shorts-pager").assertExists()
            val proof = JSONObject().put("cachedPostsBeforeTap", page.posts.size).put("cacheAgeMs", age)
                .put("warmFirstDescriptor",true).put("descriptorRequestsAfterTap",events.count {it.mediaId==firstId && it.stage==NativeVideoStartupStage.DESCRIPTOR_BEGIN}).put("tapToFirstFrameMs", elapsed).put("writes", 0).put("playingContentShown", true)
            context.openFileOutput("shorts-entry-proof.json", 0).use { it.write(proof.toString(2).toByteArray()) }
            instrumentation.sendStatus(0, Bundle().apply { putString("shortsEntry", proof.toString()) })
        } finally {
            NativeShortsSession.testObserver = oldSessionObserver
            NativeVideoStartupProbe.observer = previous
            instrumentation.runOnMainSync { activity.finish() }
        }
    }
}
