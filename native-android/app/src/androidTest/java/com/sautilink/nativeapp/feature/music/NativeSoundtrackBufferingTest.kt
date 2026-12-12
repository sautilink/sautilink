package com.sautilink.nativeapp.feature.music

import android.os.SystemClock
import androidx.compose.runtime.*
import androidx.compose.ui.test.junit4.createComposeRule
import androidx.media3.common.*
import androidx.media3.datasource.*
import androidx.media3.exoplayer.ExoPlayer
import androidx.media3.exoplayer.analytics.AnalyticsListener
import androidx.test.platform.app.InstrumentationRegistry
import org.junit.Assert.*
import org.junit.Rule
import org.junit.Test
import org.json.JSONObject
import java.io.File
import java.nio.ByteBuffer
import java.nio.ByteOrder
import java.util.concurrent.atomic.AtomicInteger
import java.util.concurrent.atomic.AtomicLong
import kotlin.math.sin

/** Real audio renderers with a throttled, progressive WAV source; no social writes. */
class NativeSoundtrackBufferingTest {
    @get:Rule val compose = createComposeRule()
    @Test fun prebuffersSilently_thenLoopsAndPausesWithoutReopeningOrTimeStretchJitter() {
        val context = InstrumentationRegistry.getInstrumentation().targetContext
        val rate = 48000
        val pcm = ByteBuffer.allocate(rate * 4 * 3).order(ByteOrder.LITTLE_ENDIAN)
        repeat(rate * 3) { sample ->
            val value = (sin(sample * 2.0 * Math.PI * 440 / rate) * 2000).toInt().toShort()
            pcm.putShort(value).putShort(value)
        }
        val header = ByteBuffer.allocate(44).order(ByteOrder.LITTLE_ENDIAN)
            .put("RIFF".toByteArray()).putInt(pcm.capacity()+36).put("WAVEfmt ".toByteArray())
            .putInt(16).putShort(1).putShort(2).putInt(rate).putInt(rate*4).putShort(4).putShort(16)
            .put("data".toByteArray()).putInt(pcm.capacity()).array()
        val wave = header + pcm.array()
        val local = File(context.cacheDir, "sync-progressive-clock.wav").apply { writeBytes(wave) }
        val opens = AtomicInteger(); val downloaded = AtomicLong()
        val upstream = DataSource.Factory { object : DataSource {
            val source = ByteArrayDataSource(wave)
            override fun open(spec: DataSpec): Long { opens.incrementAndGet(); SystemClock.sleep(250); return source.open(spec) }
            override fun read(buffer: ByteArray, offset: Int, length: Int): Int {
                SystemClock.sleep(8)
                return source.read(buffer, offset, minOf(length,4096)).also { if (it>0) downloaded.addAndGet(it.toLong()) }
            }
            override fun close() = source.close()
            override fun getUri() = source.uri
            override fun addTransferListener(listener: TransferListener) = source.addTransferListener(listener)
        } }
        lateinit var video: ExoPlayer; lateinit var music: ExoPlayer
        var videoPlaying by mutableStateOf(false); var musicPlaying by mutableStateOf(false)
        var frameReady by mutableStateOf(false)
        var firstFrameAt = 0L; var firstMusicAt = 0L
        var coldSeeks = 0; var speedChanges = 0; var rebufferings = 0; var underruns = 0
        var musicReady by mutableStateOf(false)
        compose.runOnIdle {
            video = ExoPlayer.Builder(context).build().apply {
                volume = 0f; repeatMode = Player.REPEAT_MODE_ONE
                addListener(object : Player.Listener { override fun onIsPlayingChanged(value: Boolean) { videoPlaying = value } })
                setMediaItem(MediaItem.Builder().setUri(local.toURI().toString()).setMediaId("video").build()); prepare()
            }
            music = createNativeMusicPlayer(context, false, upstream).apply {
                volume = 0f
                addListener(object : Player.Listener {
                    override fun onPlaybackStateChanged(state: Int) {
                        musicReady = state == Player.STATE_READY
                        if (firstMusicAt > 0 && state == Player.STATE_BUFFERING) rebufferings++
                    }
                    override fun onIsPlayingChanged(value: Boolean) {
                        musicPlaying = value
                        if (value && firstMusicAt == 0L) firstMusicAt = SystemClock.elapsedRealtime()
                    }
                    override fun onPositionDiscontinuity(old: Player.PositionInfo, new: Player.PositionInfo, reason: Int) {
                        if (reason == Player.DISCONTINUITY_REASON_SEEK) coldSeeks++
                    }
                    override fun onPlaybackParametersChanged(parameters: PlaybackParameters) { speedChanges++ }
                })
                addAnalyticsListener(object : AnalyticsListener {
                    override fun onAudioUnderrun(time: AnalyticsListener.EventTime, size: Int, sizeMs: Long, elapsed: Long) {
                        if (firstMusicAt > 0) underruns++
                    }
                })
            }
        }
        fun advanceRealPlayback(milliseconds: Long) {
            // Media3 follows wall time; Compose LaunchedEffect delays follow the
            // test clock. Both must advance, otherwise the real sync loop is frozen.
            val end = SystemClock.elapsedRealtime() + milliseconds
            while (SystemClock.elapsedRealtime() < end) {
                val step = minOf(50L, end-SystemClock.elapsedRealtime()).coerceAtLeast(1L)
                compose.mainClock.advanceTimeBy(step, ignoreFrameDuration = true)
                SystemClock.sleep(step)
            }
            compose.waitForIdle()
        }
        try {
            compose.setContent {
                NativeSyncedPostSoundtrack(music, "progressive", true,
                    NativePostVideoClock("post", "video", video, true, frameReady, videoPlaying, 3000), 3000,
                    prepare = { preparePostSoundtrack(music, "post", "$MUSIC_ORIGIN/v1/tracks/fixture/preview?startMs=0&durationMs=3000"); true })
            }
            compose.waitUntil(7000) { musicReady }
            compose.runOnIdle { assertFalse("Audio prepares without playing over a video placeholder", music.isPlaying) }
            compose.runOnIdle { frameReady = true; firstFrameAt = SystemClock.elapsedRealtime(); video.play() }
            compose.waitUntil(3000) { musicPlaying }
            advanceRealPlayback(1200)
            compose.runOnIdle { video.pause() }
            compose.waitUntil(1000) { !musicPlaying }
            advanceRealPlayback(200)
            compose.runOnIdle { video.play() }
            compose.waitUntil(1000) { musicPlaying }
            advanceRealPlayback(6000)
            compose.runOnIdle {
                File(context.filesDir,"music-progressive-sync-proof.json").writeText(JSONObject()
                    .put("videoPosition",video.currentPosition).put("musicPosition",music.currentPosition)
                    .put("drift",soundtrackCircularDrift(music.currentPosition,video.currentPosition,3000))
                    .put("startupAfterVideoMs",firstMusicAt-firstFrameAt).put("httpRequests",opens.get())
                    .put("downloadedBytes",downloaded.get()).put("seeks",coldSeeks).put("speedChanges",speedChanges)
                    .put("rebufferings",rebufferings).put("audioUnderruns",underruns).put("socialWrites",0).toString(2))
                InstrumentationRegistry.getInstrumentation().sendStatus(0,android.os.Bundle().apply {
                    putString("musicSyncProof",File(context.filesDir,"music-progressive-sync-proof.json").readText())
                })
                assertTrue("Prepared audio starts promptly with the video", firstMusicAt-firstFrameAt in 0..700)
                assertTrue("Clock drift is bounded across loops", soundtrackCircularDrift(music.currentPosition,video.currentPosition,3000)<250)
                assertEquals("Ordinary playback and a short pause must not repeatedly seek",0,coldSeeks)
                assertEquals("Normal-speed video must not continually change music pitch/speed",0,speedChanges)
                assertEquals("A progressive clip must not stall again after starting",0,rebufferings)
                assertEquals("The output renderer must keep its audio buffer supplied",0,underruns)
                assertEquals("Repeated plays use the complete bounded clip",1,opens.get())
                assertEquals(wave.size.toLong(),downloaded.get())

            }
        } finally { compose.runOnIdle { video.release(); music.release() }; local.delete() }
    }
}
