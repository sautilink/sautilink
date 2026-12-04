package com.sautilink.nativeapp.feature.videos

import android.content.Intent
import android.os.Bundle
import android.os.SystemClock
import android.provider.MediaStore
import androidx.core.content.ContextCompat
import androidx.test.platform.app.InstrumentationRegistry
import com.sautilink.nativeapp.SautiLinkApplication
import com.sautilink.nativeapp.MainActivity
import com.sautilink.nativeapp.feature.home.StagingFeedClient
import kotlinx.coroutines.runBlocking
import org.json.JSONObject
import org.junit.Assert.*
import org.junit.Assume.assumeTrue
import org.junit.Test
import java.io.File

/** Opt-in: saves one public Short locally through the real foreground service.
 * Uses the existing Preview account; no posts, messages or reactions are written. */
class BrandedShortDownloadLiveProbe {
    @Test fun savesBrandedVideoToGalleryThroughTheRealService()=runBlocking<Unit> {
        assumeTrue(InstrumentationRegistry.getArguments().getString("live_branded_download")=="true")
        val instrumentation=InstrumentationRegistry.getInstrumentation()
        val context=instrumentation.targetContext
        val activity=instrumentation.startActivitySync(Intent(context,MainActivity::class.java)
            .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TASK))
        val auth=(context.applicationContext as SautiLinkApplication).productionAuth
        val sessionDeadline=SystemClock.elapsedRealtime()+30_000
        while(auth.account?.id==null && SystemClock.elapsedRealtime()<sessionDeadline)SystemClock.sleep(250)
        val owner=requireNotNull(auth.account?.id) {"Preview must already be signed in"}
        val posts=StagingFeedClient(auth).load("short_videos",0).posts
        val post=posts.firstOrNull {row->row.media.any {it.kind=="video" && it.durationMs in 5_000..60_000} && row.audio!=null}
            ?: posts.first {row->row.media.any {it.kind=="video" && it.durationMs in 5_000..60_000}}
        val media=post.media.first {it.kind=="video" && it.durationMs in 5_000..60_000}
        val ticket=requireNotNull(NativeShortVideoDownloads.reserve(auth,owner,media.id,post.id,authorHandle=post.authorHandle,audio=post.audio))
        val name="SautiLink-${media.id}-${ticket.id.take(8)}.mp4"
        ContextCompat.startForegroundService(context,Intent(context,NativeShortVideoDownloadService::class.java)
            .setAction(NativeShortVideoDownloadService.ACTION_START).putExtra(NativeShortVideoDownloadService.EXTRA_TICKET,ticket.id))
        // Leaving the screen must not interrupt the user's foreground download.
        instrumentation.runOnMainSync {activity.finish()}
        val deadline=SystemClock.elapsedRealtime()+300_000
        while(NativeShortVideoDownloads.find(ticket.id)!=null && SystemClock.elapsedRealtime()<deadline)SystemClock.sleep(500)
        assertNull("Download service should finish",NativeShortVideoDownloads.find(ticket.id))
        val collection=MediaStore.Video.Media.getContentUri(MediaStore.VOLUME_EXTERNAL_PRIMARY)
        var uri: android.net.Uri?=null
        context.contentResolver.query(collection,arrayOf(MediaStore.Video.Media._ID,MediaStore.Video.Media.IS_PENDING),
            "${MediaStore.Video.Media.DISPLAY_NAME}=?",arrayOf(name),null)!!.use {cursor->
            assertTrue("A completed branded file must be published to Gallery",cursor.moveToFirst())
            assertEquals(0,cursor.getInt(1))
            uri=android.content.ContentUris.withAppendedId(collection,cursor.getLong(0))
        }
        val info=downloadVideoInfo(context,requireNotNull(uri))
        assertTrue("Outro must be appended",info.durationMs>=media.durationMs+2_500)
        if(media.width>0 && media.height>0)assertEquals(downloadBrandFrame(media.width,media.height),info.frame)
        val proof=JSONObject().put("postId",post.id).put("mediaId",media.id).put("creator",post.authorHandle)
            .put("width",info.frame.width).put("height",info.frame.height).put("durationMs",info.durationMs)
            .put("attachedMusic",post.audio!=null).put("galleryPublished",true).put("publicWrites",0)
        context.openFileOutput("branded-download-live-proof.json",0).use {it.write(proof.toString(2).toByteArray())}
        context.contentResolver.openInputStream(requireNotNull(uri))!!.use {src->
            File(context.filesDir,"download-branded-live.mp4").outputStream().use {src.copyTo(it)}
        }
        instrumentation.sendStatus(0,Bundle().apply {putString("brandedDownload",proof.toString())})
    }
}
