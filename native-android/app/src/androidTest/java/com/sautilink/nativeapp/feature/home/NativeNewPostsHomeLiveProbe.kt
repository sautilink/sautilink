package com.sautilink.nativeapp.feature.home

import android.content.Intent
import android.net.Uri
import android.os.SystemClock
import androidx.compose.ui.semantics.SemanticsProperties
import androidx.compose.ui.test.*
import androidx.compose.ui.test.junit4.createEmptyComposeRule
import androidx.test.platform.app.InstrumentationRegistry
import com.sautilink.nativeapp.MainActivity
import com.sautilink.nativeapp.SautiLinkApplication
import kotlinx.coroutines.runBlocking
import org.json.JSONObject
import org.junit.Assert.*
import org.junit.Assume.assumeTrue
import org.junit.Rule
import org.junit.Test

/** Actual Home UI with real authorized rows and a temporary, prior-session cache fixture.
 * No post/message/follow/reaction writes. Ordinary UI view analytics may occur.
 */
class NativeNewPostsHomeLiveProbe {
    @get:Rule val compose=createEmptyComposeRule()
    @Test fun actualHomeNewPostsTapShowsItsAdvertisedRowsAndPreservesRankedTail() {
        assumeTrue(InstrumentationRegistry.getArguments().getString("live_new_posts_home")=="true")
        val instrumentation=InstrumentationRegistry.getInstrumentation()
        val context=instrumentation.targetContext
        val auth=(context.applicationContext as SautiLinkApplication).productionAuth
        runBlocking {auth.restoreSession()}
        assertNotNull(auth.account)
        val owner=auth.account!!.id
        val client=StagingFeedClient(auth)
        val cache=StagingFeedClient::class.java.getDeclaredField("cache").apply {isAccessible=true}.get(null) as StagingFeedCache
        var activity:MainActivity?=null
        try {
            client.clearCache()
            val head=runBlocking {client.readHead("for_you")}
            assertTrue(head.isNotEmpty())
            val advertised=head.map {it.id}.toSet()
            runBlocking {client.load("for_you",0)}
            val rank=cache.ranking(auth.backend.id,owner,"for_you")
            // Represent a reader who loaded this same ranking before these five arrivals existed.
            cache.finishRanking(auth.backend.id,owner,"for_you",rank.seed,requireNotNull(rank.ids).filterNot {it in advertised})
            val tail=runBlocking {client.load("for_you",0)}
            assertTrue(tail.posts.size>=5)
            cache.finishPage(auth.backend.id,owner,"for_you",0,tail.copy(hasMore=false),
                cache.readStamp(auth.backend.id,owner,"for_you"),{auth.account?.id})
            val tracker=client.freshness("for_you")
            tracker.refreshed();tracker.observe(emptyList());tracker.observe(head)
            activity=instrumentation.startActivitySync(Intent(context,MainActivity::class.java)
                .setAction(Intent.ACTION_VIEW).setData(Uri.parse("https://sautilink.com/home"))
                .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TASK)) as MainActivity
            fun list()=compose.onAllNodes(hasScrollAction() and
                SemanticsMatcher.keyIsDefined(SemanticsProperties.VerticalScrollAxisRange)).onFirst()
            compose.waitUntil(45_000) {compose.onAllNodesWithContentDescription("Profile").fetchSemanticsNodes().isNotEmpty()}
            list().performScrollToIndex(4)
            compose.waitUntil(15_000) {compose.onAllNodesWithText("New Posts").fetchSemanticsNodes().isNotEmpty()}
            val before=cache.ranking(auth.backend.id,owner,"for_you")
            val beforeRows=requireNotNull(client.cached("for_you")).posts.map{it.id}
            assertTrue(beforeRows.none {it in advertised})
            assertTrue(list().fetchSemanticsNode().config[SemanticsProperties.VerticalScrollAxisRange].value()>0f)
            val start=SystemClock.elapsedRealtime()
            compose.onNodeWithText("New Posts").performClick()
            compose.waitUntil(25_000) {
                client.cached("for_you")?.posts?.firstOrNull()?.id in advertised &&
                    compose.onAllNodesWithText("New Posts").fetchSemanticsNodes().isEmpty() &&
                    list().fetchSemanticsNode().config[SemanticsProperties.VerticalScrollAxisRange].value()==0f
            }
            val elapsed=SystemClock.elapsedRealtime()-start
            val after=requireNotNull(client.cached("for_you"))
            assertTrue(after.posts.map{it.id}.containsAll(beforeRows))
            assertEquals(before,cache.ranking(auth.backend.id,owner,"for_you"))
            assertFalse(tracker.available)
            val report=JSONObject().put("actualHomeTap",true).put("temporaryPriorSessionFixture",true)
                .put("tapToTopMillis",elapsed).put("advertisedCount",head.size)
                .put("newFirstRowAdvertised",after.posts.first().id in advertised)
                .put("rankedTailPreserved",true).put("rankSeedUnchanged",true).put("pointerOrderUnchanged",true)
                .put("postsMessagesFollowsReactionsCreated",0)
            context.openFileOutput("new-posts-home-live-proof.json",0).use {it.write(report.toString(2).toByteArray())}
        } finally {
            instrumentation.runOnMainSync {activity?.finish()}
            client.clearCache()
        }
    }
}
