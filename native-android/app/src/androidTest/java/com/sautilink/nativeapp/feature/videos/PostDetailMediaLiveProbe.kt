package com.sautilink.nativeapp.feature.videos

import android.content.Intent
import android.graphics.Rect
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
import org.junit.Assert.*
import org.junit.Assume.assumeTrue
import org.junit.Rule
import org.junit.Test

/** Read-only check of the user's previously supplied real post. No social writes. */
@androidx.annotation.OptIn(markerClass=[UnstableApi::class])
class PostDetailMediaLiveProbe {
    @get:Rule val compose=createEmptyComposeRule()
    @Test fun detailUsesTheFullWidthHomeFrameAndHandsTheExactPlayerToShortsAndBack() {
        val args=InstrumentationRegistry.getArguments()
        assumeTrue(args.getString("live_post_media")=="true")
        val instrumentation=InstrumentationRegistry.getInstrumentation()
        val id=args.getString("post_id") ?: "80fa44ae-9aea-43f2-a405-42cebd523a31"
        var activity:MainActivity?=null
        val events=java.util.concurrent.CopyOnWriteArrayList<NativeVideoStartupEvent>()
        val previous=NativeVideoStartupProbe.observer
        NativeVideoStartupProbe.observer={events+=it}
        fun views(view:View):List<PlayerView> = buildList {
            if(view is PlayerView)add(view)
            if(view is ViewGroup)for(i in 0 until view.childCount)addAll(views(view.getChildAt(i)))
        }
        data class Active(val view:PlayerView,val player:Player,val mediaId:String)
        fun current():Active? {
            var result:Active?=null
            instrumentation.runOnMainSync {
                result=activity?.let { views(it.window.decorView) }?.firstNotNullOfOrNull { view ->
                    val rect=Rect()
                    view.player?.takeIf { it.isPlaying && view.getGlobalVisibleRect(rect) && rect.height()>100 }
                        ?.let { Active(view,it,it.currentMediaItem?.mediaId.orEmpty()) }
                }
            }
            return result
        }
        try {
            activity=instrumentation.startActivitySync(Intent(instrumentation.targetContext,MainActivity::class.java)
                .setAction(Intent.ACTION_VIEW).setData(Uri.parse("https://sautilink.com/post/$id"))
                .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TASK)) as MainActivity
            compose.waitUntil(45_000) { compose.onAllNodesWithTag("published-post-media:$id").fetchSemanticsNodes().isNotEmpty() }
            val initialFrame = compose.onNodeWithTag("published-post-media:$id").fetchSemanticsNode().boundsInRoot
            if (args.getString("assert_initial_portrait") == "true")
                assertEquals("The cold frame must already use portrait display dimensions", initialFrame.width * 1.5f, initialFrame.height, 3f)
            compose.waitUntil(45_000){current()!=null}
            val view=requireNotNull(current()).view
            var original:Player?=null
            var mediaId=""
            var width=0
            var position=0L
            instrumentation.runOnMainSync {
                original=view.player;mediaId=original!!.currentMediaItem!!.mediaId
                width=activity!!.window.decorView.width;position=original!!.currentPosition
            }
            val media=compose.onNodeWithTag("published-post-media:$id").fetchSemanticsNode().boundsInRoot
            assertEquals("The detail frame must reach both screen edges",width.toFloat(),media.width,2f)
            compose.onAllNodesWithContentDescription("Video progress").assertCountEquals(0)
            compose.onAllNodesWithContentDescription("Playback settings").assertCountEquals(0)
            val proof=JSONObject().put("widthPixels",media.width).put("heightPixels",media.height)
                .put("screenWidth",width).put("socialWrites",0)
                .put("initialWidthPixels", initialFrame.width).put("initialHeightPixels", initialFrame.height)
            val tap=SystemClock.elapsedRealtime()
            val tapNanos=System.nanoTime()
            compose.onNodeWithTag("published-post-media:$id").performTouchInput { click() }
            try {
                compose.waitUntil(15_000) { events.any { it.mediaId==mediaId && it.stage==NativeVideoStartupStage.HANDOFF_CLAIM } }
            } catch (failure: Throwable) {
                instrumentation.sendStatus(0,android.os.Bundle().apply {
                    putString("handoffFailureStages", events.filter { it.elapsedNanos>=tapNanos }.joinToString { "${it.stage}:${it.request}:${it.status}" })
                    putString("mediaTapBounds", media.toString())
                    putString("shortsPresent", compose.onAllNodesWithTag("shorts-pager").fetchSemanticsNodes().isNotEmpty().toString())
                })
                throw failure
            }
            compose.onNodeWithTag("shorts-pager").assertExists()
            compose.waitUntil(25_000){current()?.mediaId==mediaId}
            assertSame("Detail must transfer the prepared decoder",original,current()?.player)
            proof.put("detailToShortsMillis",SystemClock.elapsedRealtime()-tap)
            val returning=SystemClock.elapsedRealtime()
            compose.onNodeWithContentDescription("Back").performClick()
            compose.onNodeWithText("Post").assertExists()
            compose.waitUntil(25_000){current()?.mediaId==mediaId}
            assertSame("Returning to detail must reuse the same decoder",original,current()?.player)
            instrumentation.runOnMainSync { assertTrue(original!!.currentPosition>=position) }
            proof.put("shortsToDetailMillis",SystemClock.elapsedRealtime()-returning)
                .put("samePlayerBothWays",true)
                .put("descriptorRequestsDuringHandoff",events.count {it.stage==NativeVideoStartupStage.DESCRIPTOR_BEGIN && it.mediaId==mediaId &&
                    it.elapsedNanos>=tapNanos})
            instrumentation.targetContext.openFileOutput("post-detail-media-proof.json",0).use {it.write(proof.toString(2).toByteArray())}
            instrumentation.sendStatus(0,android.os.Bundle().apply{putString("postDetailMedia",proof.toString())})
        } finally {
            NativeVideoStartupProbe.observer=previous
            instrumentation.runOnMainSync { activity?.finish() }
        }
    }
}
