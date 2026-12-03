package com.sautilink.nativeapp.ui

import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.remember
import androidx.compose.ui.Modifier
import androidx.compose.foundation.layout.size
import androidx.compose.ui.unit.dp
import androidx.compose.ui.viewinterop.AndroidView
import androidx.compose.ui.test.junit4.createComposeRule
import androidx.media3.common.MediaItem
import androidx.media3.common.MimeTypes
import androidx.media3.common.PlaybackException
import androidx.media3.common.Player
import androidx.media3.datasource.*
import androidx.media3.exoplayer.ExoPlayer
import androidx.media3.exoplayer.source.DefaultMediaSourceFactory
import androidx.media3.ui.PlayerView
import androidx.test.platform.app.InstrumentationRegistry
import com.sautilink.nativeapp.ui.components.*
import com.sautilink.nativeapp.feature.home.replaceVideoPlaybackSource
import org.junit.Assert.*
import org.junit.Rule
import org.junit.Test
import java.util.concurrent.atomic.AtomicInteger

@androidx.annotation.OptIn(markerClass = [androidx.media3.common.util.UnstableApi::class])
class NativeVideoGatewayRecoveryDeviceTest {
    @get:Rule val compose = createComposeRule()
    private val id = "00000000-0000-4000-8000-000000000001"
    private val origin = "https://sautilink.com"
    private fun check(code: Int) {
        val context = InstrumentationRegistry.getInstrumentation().targetContext
        val bytes = InstrumentationRegistry.getInstrumentation().context.assets.open("media-editor-62s.mp4").use { it.readBytes() }
        val originalOpens = AtomicInteger(); val errors = AtomicInteger(); val frames = AtomicInteger()
        val read = NativePlaybackRead().apply {
            ownerId = "fixture"; sourceAttempt = attempt
            source = NativeVideoSource(id, "$origin/api/sauti-media/$id/hls/m_example?c=fixture.${"a".repeat(43)}", true, System.currentTimeMillis()+300_000)
        }
        val factory = DataSource.Factory { object : DataSource {
            var delegate: ByteArrayDataSource? = null
            override fun addTransferListener(listener: TransferListener) {}
            override fun open(spec: DataSpec): Long {
                if (spec.uri.path.orEmpty().contains("/hls/")) throw HttpDataSource.InvalidResponseCodeException(code, "Fixture", null, emptyMap(), spec, byteArrayOf())
                originalOpens.incrementAndGet()
                return ByteArrayDataSource(bytes).also { delegate = it }.open(spec)
            }
            override fun read(buffer: ByteArray, offset: Int, length: Int) = delegate!!.read(buffer, offset, length)
            override fun getUri() = delegate?.uri
            override fun close() { delegate?.close(); delegate = null }
        } }
        lateinit var player: ExoPlayer
        compose.setContent {
            val grants = remember { NativeHlsGrantRegistry().apply { authorize(read.source!!) } }
            val source = remember { NativeVideoOriginDataSourceFactory(origin, factory, factory, grants) }
            val resources = remember { NativeVideoPlaybackResources(context, source, { true }, hlsGrants = grants) }
            val preloading = remember { NativeShortsPreloading(context, resources) }
            val actual = preloading.player.also { player = it; it.volume = 0f }
            DisposableEffect(actual) {
                val listener = object : Player.Listener {
                    override fun onRenderedFirstFrame() { frames.incrementAndGet() }
                    override fun onPlayerError(error: PlaybackException) {
                        errors.incrementAndGet()
                        preloading.discardFailed(id)
                        if (recoverNativeVideoGatewayFailure(read, "fixture", origin, id, "/api/sauti-media/$id", nativeVideoHttpStatus(error))) {
                            replaceVideoPlaybackSource(actual, MediaItem.Builder().setMediaId(id).setUri(read.source!!.url)
                                .setMimeType(MimeTypes.VIDEO_MP4).build(), keepPosition = true, requested = true)
                        }
                    }
                }
                actual.addListener(listener)
                assertTrue(preloading.attach(read.source!!, 0, 0L, true))
                onDispose { actual.removeListener(listener); preloading.close(); resources.close() }
            }
            AndroidView(factory = { PlayerView(it).apply { useController = false; this.player = actual } }, modifier = Modifier.size(320.dp, 180.dp))
        }
        compose.waitUntil(20_000) { errors.get() > 0 }
        if (code == 502) {
            compose.waitUntil(20_000) {
                var ready = false
                compose.runOnIdle { ready = frames.get() > 0 && player.isPlaying && player.currentPosition > 150L }
                ready
            }
            compose.runOnIdle {
                assertNull(player.playerError)
                assertTrue(player.isPlaying)
                assertEquals(MimeTypes.VIDEO_MP4, player.currentMediaItem!!.localConfiguration!!.mimeType)
                assertEquals(1, errors.get())
            }
            assertTrue(originalOpens.get() > 0)
        } else {
            compose.runOnIdle { assertNotNull(player.playerError) }
            assertEquals(0, originalOpens.get())
            assertEquals(0, frames.get())
        }
    }
    @Test fun failedStreamGatewayRecoversIntoRealVideoFramesOnTheSamePlayer() = check(502)
    @Test fun accessDenialDoesNotRequestOrDecodeTheOriginalVideo() = check(403)
}
