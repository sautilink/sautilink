package com.sautilink.nativeapp.feature.home

import android.os.SystemClock
import androidx.test.platform.app.InstrumentationRegistry
import com.sautilink.nativeapp.SautiLinkApplication
import kotlinx.coroutines.runBlocking
import org.json.JSONObject
import org.junit.Assert.*
import org.junit.Assume.assumeTrue
import org.junit.Test

/** Authorized reads only: no posts, follows, views, reactions or messages are created. */
class NativeNewPostsLiveProbe {
    @Test fun advertisedExistingPointersResolveWithoutRefreshingTheRankedFeed() = runBlocking<Unit> {
        assumeTrue(InstrumentationRegistry.getArguments().getString("live_new_posts")=="true")
        val context=InstrumentationRegistry.getInstrumentation().targetContext
        val auth=(context.applicationContext as SautiLinkApplication).productionAuth
        auth.restoreSession()
        assertNotNull("Preview must be signed in",auth.account)
        val owner=auth.account!!.id
        val client=StagingFeedClient(auth)
        val start=SystemClock.elapsedRealtime()
        val head=client.readHead("for_you")
        val headMillis=SystemClock.elapsedRealtime()-start
        assertTrue(head.isNotEmpty());assertTrue(head.size<=5)
        assertEquals(head.sortedWith(compareByDescending<FeedHeadStamp>{it.at}.thenByDescending{it.id}),head)
        // Simulate a prior publication watermark against existing real records, without publishing fixtures.
        val tracker=FeedNewPostsTracker()
        tracker.observe(emptyList())
        assertTrue(tracker.observe(head))
        val advertised=tracker.pendingPosts()
        val loadStart=SystemClock.elapsedRealtime()
        val fresh=client.loadNewPosts("for_you",advertised)
        val loadMillis=SystemClock.elapsedRealtime()-loadStart
        assertTrue(fresh.isNotEmpty())
        assertTrue(fresh.all {p->advertised.any {it.id==p.id} && p.authorId!=owner})
        assertTrue(fresh.all {p->p.media.all {it.kind!="video" || it.width>0 && it.height>0}})
        assertEquals(fresh.size,fresh.map{it.id}.distinct().size)
        tracker.acknowledge(advertised)
        assertFalse(tracker.observe(head,fresh.map{it.id}.toSet()))
        val following=client.readHead("following")
        assertTrue(following.size<=5)
        val report=JSONObject().put("headCount",head.size).put("headMillis",headMillis)
            .put("hydratedCount",fresh.size).put("loadMillis",loadMillis)
            .put("followingHeadCount",following.size).put("samePointersConsumed",true)
            .put("repeatAlert",tracker.available).put("socialWrites",0)
        context.openFileOutput("new-posts-live-proof.json",0).use {it.write(report.toString(2).toByteArray())}
    }
}
