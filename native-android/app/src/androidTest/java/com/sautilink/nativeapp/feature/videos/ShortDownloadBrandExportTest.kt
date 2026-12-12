package com.sautilink.nativeapp.feature.videos

import android.graphics.Bitmap
import android.media.MediaMetadataRetriever
import android.net.Uri
import android.os.Bundle
import androidx.test.platform.app.InstrumentationRegistry
import com.sautilink.nativeapp.R
import org.json.JSONObject
import org.junit.Assert.*
import org.junit.Test
import org.junit.Assume.assumeTrue
import android.content.Context
import androidx.media3.common.MediaItem
import androidx.media3.effect.Presentation
import androidx.media3.transformer.*
import com.sautilink.nativeapp.feature.music.NativeAudioSelection
import kotlinx.coroutines.*
import java.io.File
import java.util.concurrent.atomic.AtomicInteger
import com.sautilink.nativeapp.feature.posts.localVideoWaveform

class ShortDownloadBrandExportTest {
    @Test fun inspectLatestLiveDownloadFrames() {
        assumeTrue(InstrumentationRegistry.getArguments().getString("inspect_branded_live")=="true")
        val context=InstrumentationRegistry.getInstrumentation().targetContext
        val source=File(context.filesDir,"download-branded-live.mp4")
        assertTrue(source.isFile)
        val reader=MediaMetadataRetriever()
        try {
            reader.setDataSource(source.absolutePath)
            val duration=reader.extractMetadata(MediaMetadataRetriever.METADATA_KEY_DURATION)!!.toLong()
            for((name,time) in listOf("left" to 3_000L,"right" to 11_000L,"outro" to duration-1_500)) {
                val frame=reader.getFrameAtTime(time*1000,MediaMetadataRetriever.OPTION_CLOSEST)!!
                context.openFileOutput("download-branded-live-$name.png",0).use {frame.compress(Bitmap.CompressFormat.PNG,100,it)}
                frame.recycle()
            }
        } finally {reader.release()}
    }

    @Test fun inspectStartupRecording() {
        val instrumentation=InstrumentationRegistry.getInstrumentation()
        val context=instrumentation.targetContext
        val variant=InstrumentationRegistry.getArguments().getString("startup_variant")
        assumeTrue(variant!=null)
        require(variant in setOf("before","after"))
        val source=File("/data/local/tmp/sautilink-startup-$variant.mp4")
        assertTrue(source.isFile)
        val reader=MediaMetadataRetriever()
        val result=JSONObject()
        try {
            reader.setDataSource(source.absolutePath)
            for(time in listOf(750L,1250L,2000L,2750L,3500L)) {
                val frame=reader.getScaledFrameAtTime(time*1000,MediaMetadataRetriever.OPTION_CLOSEST,360,800)!!
                context.openFileOutput("startup-$variant-$time.png",0).use {frame.compress(Bitmap.CompressFormat.PNG,100,it)}
                var minX=frame.width;var maxX=0;var minY=frame.height;var maxY=0;var count=0;var redTotal=0L
                for(y in frame.height*3/10 until frame.height*7/10)for(x in frame.width/5 until frame.width*4/5) {
                    val c=frame.getPixel(x,y);val r=android.graphics.Color.red(c);val g=android.graphics.Color.green(c);val b=android.graphics.Color.blue(c)
                    if(r>60 && r>g*1.35 && r>b*1.15) {count++;redTotal+=r;minX=minOf(minX,x);maxX=maxOf(maxX,x);minY=minOf(minY,y);maxY=maxOf(maxY,y)}
                }
                result.put("${time}ms",JSONObject().put("logoPixels",count).put("meanRed",if(count>0)redTotal.toDouble()/count else 0).put("width",if(count>0)maxX-minX+1 else 0).put("height",if(count>0)maxY-minY+1 else 0))
                frame.recycle()
            }
        } finally {reader.release()}
        if(variant=="after") {
            val first=result.getJSONObject("750ms")
            assertTrue("Launch must show the logo immediately",first.getInt("logoPixels")>0)
            assertEquals("The system mask must preserve the complete logo",656.0/315,
                first.getDouble("width")/first.getDouble("height"),.1)
            val brightness=listOf(750,1250,2000).map {result.getJSONObject("${it}ms").getDouble("meanRed")}
            assertTrue("The system logo must animate before Compose appears",brightness.max()-brightness.min()>20)
        }
        context.openFileOutput("startup-$variant-proof.json",0).use {it.write(result.toString(2).toByteArray())}
        instrumentation.sendStatus(0,Bundle().apply {putString("startup_$variant",result.toString())})
    }

    @androidx.annotation.OptIn(markerClass=[androidx.media3.common.util.UnstableApi::class])
    private suspend fun fixture(context: Context,name: String,width: Int,height: Int,silent: Boolean=false): File {
        val instrumentation=InstrumentationRegistry.getInstrumentation()
        val input=File(context.cacheDir,"download-test-input.mp4")
        instrumentation.context.assets.open("waveform-tone-silence.mp4").use {src->input.outputStream().use {src.copyTo(it)}}
        val output=File(context.cacheDir,"download-test-$name.mp4").apply{delete()}
        val item=EditedMediaItem.Builder(MediaItem.Builder().setUri(Uri.fromFile(input))
            .setClippingConfiguration(MediaItem.ClippingConfiguration.Builder().setEndPositionMs(4_000).build()).build())
            .setRemoveAudio(silent).setEffects(Effects(emptyList(),listOf(Presentation.createForWidthAndHeight(width,height,Presentation.LAYOUT_STRETCH_TO_FIT)))).build()
        renderBrandedComposition(context,Composition.Builder(EditedMediaItemSequence.Builder(item).build()).build(),output,{true},{})
        return output
    }

    @Test fun exportsPortraitSquareAndLandscapeWithReadableOutroAndBothWatermarkCorners()=runBlocking<Unit> {
        val instrumentation=InstrumentationRegistry.getInstrumentation()
        val context=instrumentation.targetContext
        val outroReader = MediaMetadataRetriever()
        val outroDuration = try {
            outroReader.setDataSource(context,Uri.parse("android.resource://${context.packageName}/${R.raw.sautilink_download_outro}"))
            outroReader.extractMetadata(MediaMetadataRetriever.METADATA_KEY_DURATION)!!.toLong()
        } finally { outroReader.release() }
        for((name,w,h) in listOf(Triple("portrait",360,640),Triple("four-five",480,600),Triple("square",480,480),Triple("landscape",640,360))) {
            val source=fixture(context,name,w,h,silent=name=="landscape")
            val output=File(context.filesDir,"download-branded-$name.mp4").apply{delete()}
            val info=exportBrandedShort(context,source,output,"drcharlestz")
            assertEquals(DownloadBrandFrame(w,h),info.frame)
            assertTrue("Duration includes exactly one supplied outro",kotlin.math.abs(info.durationMs - (4000L + outroDuration)) < 180L)
            val reader=MediaMetadataRetriever()
            try {
                reader.setDataSource(output.absolutePath)
                assertEquals("yes",reader.extractMetadata(MediaMetadataRetriever.METADATA_KEY_HAS_AUDIO))
                for((label,time) in listOf("left" to 1_000_000L,"right" to 3_000_000L,"outro" to (info.durationMs-300)*1000L)) {
                    val frame=reader.getFrameAtTime(time,MediaMetadataRetriever.OPTION_CLOSEST)!!
                    context.openFileOutput("download-branded-$name-$label.png",0).use {frame.compress(Bitmap.CompressFormat.PNG,100,it)}
                    frame.recycle()
                }
            } finally {reader.release();source.delete()}
            instrumentation.sendStatus(0,Bundle().apply{putString("brandedExport","$name ${info.frame} durationMs=${info.durationMs} bytes=${output.length()}")})
        }
    }

    @Test fun addsSelectedMusicOnlyDuringSourceVideoAndCancelsWithoutKeepingOutput()=runBlocking<Unit> {
        val context=InstrumentationRegistry.getInstrumentation().targetContext
        val source=fixture(context,"music-source",360,640,silent=true)
        val music=File(context.cacheDir,"download-test-music.mp4")
        InstrumentationRegistry.getInstrumentation().context.assets.open("waveform-tone-silence.mp4").use {src->music.outputStream().use {src.copyTo(it)}}
        val output=File(context.filesDir,"download-branded-music.mp4").apply{delete()}
        val rendered=exportBrandedShort(context,source,output,"sautilink",NativeAudioSelection("test","Test","Test",0,6_000,.5f,0f),music)
        assertTrue(output.length()>0)
        val peaks=localVideoWaveform(context,Uri.fromFile(output),rendered.durationMs)
        fun mean(start: Long,end: Long)=peaks.subList((start*peaks.size/rendered.durationMs).toInt(),(end*peaks.size/rendered.durationMs).toInt()).average()
        assertTrue("Selected music must be audible over a silent source",mean(400,1400)>.02)
        assertTrue("Music's silent interval must stay silent",mean(2700,3500)<mean(400,1400)*.1)
        val cancelled=File(context.cacheDir,"download-test-cancelled.mp4").apply{delete()}
        val checks=AtomicInteger(0)
        try {
            exportBrandedShort(context,source,cancelled,"sautilink",active={checks.incrementAndGet()<2})
            fail("Cancelled render must not succeed")
        } catch(_: Exception) {assertFalse(cancelled.exists())}
        source.delete();music.delete()
    }

    @Test fun inspectSuppliedOutro() {
        val instrumentation=InstrumentationRegistry.getInstrumentation()
        val context=instrumentation.targetContext
        val reader=MediaMetadataRetriever()
        try {
            reader.setDataSource(context,Uri.parse("android.resource://${context.packageName}/${R.raw.sautilink_download_outro}"))
            val duration=reader.extractMetadata(MediaMetadataRetriever.METADATA_KEY_DURATION)!!.toLong()
            val result=JSONObject().put("durationMs",duration)
                .put("width",reader.extractMetadata(MediaMetadataRetriever.METADATA_KEY_VIDEO_WIDTH))
                .put("height",reader.extractMetadata(MediaMetadataRetriever.METADATA_KEY_VIDEO_HEIGHT))
                .put("hasAudio",reader.extractMetadata(MediaMetadataRetriever.METADATA_KEY_HAS_AUDIO))
            for((name,time) in listOf("start" to 0L,"middle" to duration/2,"end" to (duration-100).coerceAtLeast(0))) {
                val frame=reader.getScaledFrameAtTime(time*1000,MediaMetadataRetriever.OPTION_CLOSEST,540,960)
                if(frame!=null)context.openFileOutput("download-outro-$name.png",0).use { frame.compress(Bitmap.CompressFormat.PNG,100,it) }
            }
            assertTrue(duration>0)
            instrumentation.sendStatus(0,Bundle().apply{putString("outro",result.toString())})
        } finally {reader.release()}
    }
}
