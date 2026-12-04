package com.sautilink.nativeapp.feature.videos

import android.content.Context
import android.media.MediaMetadataRetriever
import android.net.Uri
import android.os.Handler
import android.os.Looper
import androidx.media3.common.C
import androidx.media3.common.MediaItem
import androidx.media3.common.MimeTypes
import androidx.media3.common.audio.AudioProcessor
import androidx.media3.common.audio.ChannelMixingAudioProcessor
import androidx.media3.common.audio.ChannelMixingMatrix
import androidx.media3.effect.OverlayEffect
import androidx.media3.effect.Presentation
import androidx.media3.transformer.*
import com.sautilink.nativeapp.R
import com.sautilink.nativeapp.feature.music.NativeAudioSelection
import kotlinx.coroutines.*
import java.io.File
import java.io.IOException
import kotlin.coroutines.resume
import kotlin.coroutines.resumeWithException
import kotlin.math.abs

internal data class DownloadVideoInfo(val frame: DownloadBrandFrame, val durationMs: Long)

internal fun downloadVideoInfo(context: Context, uri: Uri): DownloadVideoInfo {
    val reader=MediaMetadataRetriever()
    try {
        reader.setDataSource(context,uri)
        var w=reader.extractMetadata(MediaMetadataRetriever.METADATA_KEY_VIDEO_WIDTH)?.toIntOrNull() ?: 0
        var h=reader.extractMetadata(MediaMetadataRetriever.METADATA_KEY_VIDEO_HEIGHT)?.toIntOrNull() ?: 0
        val rotation=reader.extractMetadata(MediaMetadataRetriever.METADATA_KEY_VIDEO_ROTATION)?.toIntOrNull() ?: 0
        if(rotation%180!=0) {val swap=w;w=h;h=swap}
        val duration=reader.extractMetadata(MediaMetadataRetriever.METADATA_KEY_DURATION)?.toLongOrNull() ?: 0
        require(duration in 1..3_600_000 && w>0 && h>0) {"Unreadable video"}
        return DownloadVideoInfo(downloadBrandFrame(w,h),duration)
    } finally {reader.release()}
}

@androidx.annotation.OptIn(markerClass=[androidx.media3.common.util.UnstableApi::class])
private fun downloadGain(volume: Float): List<AudioProcessor> {
    require(volume.isFinite() && volume in 0f..1f)
    if(volume==1f)return emptyList()
    return listOf(ChannelMixingAudioProcessor().apply {
        for(channels in 1..8)putChannelMixingMatrix(ChannelMixingMatrix(channels,channels,
            FloatArray(channels*channels){index->if(index/channels==index%channels)volume else 0f}))
    })
}

/** Only the private verified source is read. The caller publishes the completed
 * file atomically; a failed/cancelled render never falls back to a raw download. */
@androidx.annotation.OptIn(markerClass=[androidx.media3.common.util.UnstableApi::class])
internal suspend fun exportBrandedShort(context: Context, source: File, output: File, username: String,
    audio: NativeAudioSelection?=null, musicFile: File?=null, active: ()->Boolean={true},
    onProgress: (Int)->Unit={}): DownloadVideoInfo = withContext(Dispatchers.IO) {
    require(Regex("[A-Za-z0-9_.-]{1,80}").matches(username)) {"Missing video owner"}
    check(active()) {"Download cancelled"}
    val info=downloadVideoInfo(context,Uri.fromFile(source))
    val outro=Uri.parse("android.resource://${context.packageName}/${R.raw.sautilink_download_outro}")
    val outroInfo=downloadVideoInfo(context,outro)
    val frame=info.frame
    fun presentation(crop: Boolean=false)=Presentation.createForWidthAndHeight(frame.width,frame.height,
        if(crop)Presentation.LAYOUT_SCALE_TO_FIT_WITH_CROP else Presentation.LAYOUT_SCALE_TO_FIT)
    val watermark=MovingDownloadWatermark(downloadWatermarkBitmap(context,frame,username),info.durationMs*1000)
    try {
        val primary=EditedMediaItemSequence.Builder(setOf(C.TRACK_TYPE_VIDEO,C.TRACK_TYPE_AUDIO))
            .addItem(EditedMediaItem.Builder(MediaItem.fromUri(Uri.fromFile(source)))
                .setRemoveAudio(audio?.originalVolume==0f)
                .setEffects(Effects(downloadGain(audio?.originalVolume ?: 1f),
                    listOf(presentation(),OverlayEffect(listOf(watermark))))).build())
            .addItem(EditedMediaItem.Builder(MediaItem.fromUri(outro))
                .setEffects(Effects(emptyList(),listOf(presentation(downloadOutroCanFill(frame))))).build())
            .build()
        val sequences=mutableListOf(primary)
        if(audio!=null && audio.musicVolume>0f) {
            check(musicFile!=null && musicFile.length()>0) {"Soundtrack unavailable"}
            val musicReader=MediaMetadataRetriever()
            val clipMs=try {
                musicReader.setDataSource(musicFile.absolutePath)
                musicReader.extractMetadata(MediaMetadataRetriever.METADATA_KEY_DURATION)?.toLongOrNull() ?: 0
            } finally {musicReader.release()}
            require(clipMs in 500..180_500) {"Unreadable soundtrack"}
            val music=EditedMediaItemSequence.Builder(setOf(C.TRACK_TYPE_AUDIO))
            var remaining=info.durationMs
            while(remaining>0) {
                val length=minOf(remaining,clipMs)
                val item=MediaItem.Builder().setUri(Uri.fromFile(musicFile))
                    .setClippingConfiguration(MediaItem.ClippingConfiguration.Builder().setEndPositionMs(length).build()).build()
                music.addItem(EditedMediaItem.Builder(item).setRemoveVideo(true)
                    .setEffects(Effects(downloadGain(audio.musicVolume),emptyList())).build())
                remaining-=length
            }
            // End the soundtrack with the source video. The outro keeps its own sound.
            sequences+=music.build()
        }
        val composition=Composition.Builder(sequences)
            .setHdrMode(Composition.HDR_MODE_TONE_MAP_HDR_TO_SDR_USING_OPEN_GL).build()
        withTimeout(20*60*1000L) {
            renderBrandedComposition(context,composition,output,active,onProgress)
        }
        check(active()) {"Download cancelled"}
        val rendered=downloadVideoInfo(context,Uri.fromFile(output))
        check(rendered.frame==frame && abs(rendered.durationMs-info.durationMs-outroInfo.durationMs)<750 &&
            output.length() in 1..SHORT_VIDEO_DOWNLOAD_MAX_BYTES) {"Video export could not be verified"}
        onProgress(100)
        rendered
    } catch(error: Throwable) {output.delete();throw error}
    finally {watermark.recycleBitmap()}
}

@androidx.annotation.OptIn(markerClass=[androidx.media3.common.util.UnstableApi::class])
internal suspend fun renderBrandedComposition(context: Context, composition: Composition, output: File,
    active: ()->Boolean,onProgress: (Int)->Unit): Unit=withContext(Dispatchers.Main.immediate) {
    var running: Transformer?=null
    try {suspendCancellableCoroutine<Unit> {continuation->
        val handler=Handler(Looper.getMainLooper())
        var poll: Runnable?=null
        val transformer=Transformer.Builder(context).setVideoMimeType(MimeTypes.VIDEO_H264)
            .setAudioMimeType(MimeTypes.AUDIO_AAC).addListener(object: Transformer.Listener {
                override fun onCompleted(composition: Composition,exportResult: ExportResult) {
                    poll?.let(handler::removeCallbacks)
                    if(continuation.isActive && active())continuation.resume(Unit)
                    else {output.delete();if(continuation.isActive)continuation.resumeWithException(IOException("Download cancelled"))}
                }
                override fun onError(composition: Composition,exportResult: ExportResult,exportException: ExportException) {
                    poll?.let(handler::removeCallbacks);output.delete()
                    if(continuation.isActive)continuation.resumeWithException(IOException("Video export failed",exportException))
                }
            }).build()
        running=transformer
        poll=object: Runnable {
            override fun run() {
                if(!continuation.isActive)return
                if(!active() || output.length()>SHORT_VIDEO_DOWNLOAD_MAX_BYTES) {
                    transformer.cancel();output.delete()
                    continuation.resumeWithException(IOException("Video export cancelled"));return
                }
                val progress=ProgressHolder()
                if(transformer.getProgress(progress)==Transformer.PROGRESS_STATE_AVAILABLE)onProgress(progress.progress)
                handler.postDelayed(this,350)
            }
        }
        continuation.invokeOnCancellation {handler.post {poll?.let(handler::removeCallbacks);transformer.cancel();output.delete()}}
        try {transformer.start(composition,output.absolutePath);handler.post(poll!!)}
        catch(error: Exception) {transformer.cancel();output.delete();if(continuation.isActive)continuation.resumeWithException(error)}
    }} finally {withContext(NonCancellable+Dispatchers.Main.immediate) {running?.cancel()}}
}
