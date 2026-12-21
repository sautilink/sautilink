package com.sautilink.nativeapp.feature.videos

import androidx.test.platform.app.InstrumentationRegistry
import com.sautilink.nativeapp.SautiLinkApplication
import com.sautilink.nativeapp.feature.home.StagingFeedClient
import com.sautilink.nativeapp.ui.components.nativePlaybackHttpClient
import com.sautilink.nativeapp.ui.components.parseNativeVideoSource
import kotlinx.coroutines.*
import kotlinx.coroutines.sync.Semaphore
import kotlinx.coroutines.sync.withPermit
import okhttp3.Request
import org.json.JSONObject
import org.json.JSONArray
import org.junit.Assume.assumeTrue
import org.junit.Assert.*
import org.junit.Test

/** Read-only delivery inventory; never persists a bearer, capability, URL or caption. */
class ShortsInventoryLiveProbe {
    @Test fun fiftyLoadedVideosReportTheirActualDeliveryType() = runBlocking<Unit> {
        assumeTrue(InstrumentationRegistry.getArguments().getString("live_inventory") == "true")
        val instrumentation=InstrumentationRegistry.getInstrumentation()
        val context=instrumentation.targetContext
        val auth=(context.applicationContext as SautiLinkApplication).productionAuth
        auth.restoreSession()
        assertNotNull("The Preview must be signed in",auth.account)
        val owner=auth.account!!.id
        val client=StagingFeedClient(auth)
        val ids=linkedSetOf<String>()
        val durations=linkedMapOf<String,Long>()
        var offset=0
        var more=true
        while (ids.size<50 && more) {
            val page=client.load("short_videos",offset)
            page.posts.mapNotNull { it.media.firstOrNull { item -> item.kind=="video" } }.forEach { durations[it.id]=it.durationMs }
            page.posts.mapNotNull { it.media.firstOrNull { item -> item.kind=="video" }?.id }
                .filter { Regex("[a-fA-F0-9]{8}(?:-[a-fA-F0-9]{4}){3}-[a-fA-F0-9]{12}").matches(it) }.forEach(ids::add)
            more=page.hasMore && page.nextOffset>offset
            offset=page.nextOffset
        }
        val bearer=auth.accessTokenForStagingRead()
        val limit=Semaphore(2)
        val kinds=coroutineScope { ids.take(50).map { id -> async(Dispatchers.IO) { limit.withPermit {
            if (auth.account?.id!=owner) throw CancellationException("Account changed")
            val path="/api/sauti-media/$id/playback"
            val request=Request.Builder().url(auth.mediaOrigin+path).header("Authorization","Bearer $bearer")
                .header("Accept","application/json").get().build()
            try { nativePlaybackHttpClient.newCall(request).execute().use { response ->
                if (!response.isSuccessful) "http-${response.code}" else {
                    val body=checkNotNull(response.body).string()
                    if (parseNativeVideoSource(auth.mediaOrigin,path,body,System.currentTimeMillis()).hls) "hls" else "mp4"
                }
            } } catch (cancelled: CancellationException) { throw cancelled }
            catch (_: Exception) { "read-failure" }
        } } }.awaitAll() }
        val proof=JSONObject().put("loadedVideos",kinds.size).put("deliveryTypes",JSONObject(kinds.groupingBy { it }.eachCount()))
            .put("remainingPageAvailable",more).put("rawOffset",offset)
            .put("mp4",JSONArray(kinds.mapIndexedNotNull { i,kind -> if(kind=="mp4") {
                val id=ids.elementAt(i);JSONObject().put("mediaId",id).put("durationMs",durations[id])
            } else null }))
            .put("socialWrites",0)
        context.openFileOutput("shorts-delivery-inventory-proof.json",0).use { it.write(proof.toString(2).toByteArray(Charsets.UTF_8)) }
        instrumentation.sendStatus(0,android.os.Bundle().apply { putString("shortsDeliveryInventory",proof.toString()) })
        assertEquals(50,kinds.size)
    }
}
