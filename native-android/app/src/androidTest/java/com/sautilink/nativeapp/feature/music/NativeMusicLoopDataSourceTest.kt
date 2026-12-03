package com.sautilink.nativeapp.feature.music

import android.net.Uri
import androidx.media3.common.C
import androidx.media3.datasource.*
import org.junit.Assert.*
import org.junit.Test

class NativeMusicLoopDataSourceTest {
    private val uri = Uri.parse("$MUSIC_ORIGIN/v1/tracks/fixture/preview?placement=feed&startMs=2000&durationMs=10000")
    private val content = ByteArray(4096) { (it % 127).toByte() }
    private class Network(val bytes: ByteArray, val unknownLength: Boolean = false) : DataSource.Factory {
        var requests = 0
        override fun createDataSource(): DataSource = object : DataSource {
            private val source = ByteArrayDataSource(bytes)
            override fun open(spec: DataSpec): Long { requests++; val length = source.open(spec); return if (unknownLength) C.LENGTH_UNSET.toLong() else length }
            override fun read(buffer: ByteArray, offset: Int, length: Int) = source.read(buffer, offset, length)
            override fun close() = source.close()
            override fun getUri() = source.uri
            override fun addTransferListener(listener: TransferListener) {}
        }
    }
    private fun read(factory: DataSource.Factory, uri: Uri, position: Long = 0, partial: Boolean = false): ByteArray {
        val source = factory.createDataSource()
        source.open(DataSpec.Builder().setUri(uri).setPosition(position).build())
        val output = java.io.ByteArrayOutputStream()
        try {
            val buffer = ByteArray(333)
            while (true) { val n = source.read(buffer, 0, buffer.size); if (n == C.RESULT_END_OF_INPUT) break
                output.write(buffer, 0, n); if (partial) break }
        } finally { source.close() }
        return output.toByteArray()
    }
    @Test fun aCompleteClipCanLoopAndSeekWithoutMoreNetworkBytes() {
        val network = Network(content)
        val factory = NativeMusicLoopDataSourceFactory(network)
        assertArrayEquals(content, read(factory, uri))
        repeat(3) { assertArrayEquals(content, read(factory, uri)) }
        assertArrayEquals(content.copyOfRange(1200, content.size), read(factory, uri, 1200))
        assertEquals(1, network.requests)
    }
    @Test fun aDifferentTrimOrAnExpiredLeaseMustRecheckTheServer() {
        val network = Network(content); var now = 0L
        val factory = NativeMusicLoopDataSourceFactory(network, now = { now })
        read(factory, uri); now = 60_001; read(factory, uri)
        read(factory, Uri.parse(uri.toString().replace("startMs=2000", "startMs=3000")))
        assertEquals(3, network.requests)
    }
    @Test fun aCancelledPartialReadCannotMasqueradeAsACompleteClip() {
        val network = Network(content); val factory = NativeMusicLoopDataSourceFactory(network)
        read(factory, uri, partial = true)
        assertArrayEquals(content, read(factory, uri)); assertArrayEquals(content, read(factory, uri))
        assertEquals(2, network.requests)
    }
    @Test fun oversizedClipsAndOtherServicesNeverEnterThePlaybackBuffer() {
        val network = Network(content); val factory = NativeMusicLoopDataSourceFactory(network, maximumBytes = 1024)
        repeat(2) { read(factory, uri) }
        assertEquals(2, network.requests)
        val other = NativeMusicLoopDataSourceFactory(network)
        repeat(2) { read(other, Uri.parse("https://sautilink.com/private/audio")) }
        assertEquals(4, network.requests)
    }
    @Test fun chunkedResponsesCacheOnlyAfterConfirmedEndOfInput() {
        val network = Network(content, unknownLength = true)
        val factory = NativeMusicLoopDataSourceFactory(network)
        read(factory, uri, partial = true)
        assertArrayEquals(content, read(factory, uri))
        assertArrayEquals(content, read(factory, uri))
        assertEquals(2, network.requests)
    }
    @Test fun chunkedWaveCachesAtItsExactContainerEndEvenWhenTheExtractorDoesNotReadEof() {
        val wave = content.copyOf()
        "RIFF".toByteArray().copyInto(wave, 0)
        java.nio.ByteBuffer.wrap(wave).order(java.nio.ByteOrder.LITTLE_ENDIAN).putInt(4, wave.size - 8)
        "WAVE".toByteArray().copyInto(wave, 8)
        val network = Network(wave, unknownLength = true)
        val factory = NativeMusicLoopDataSourceFactory(network)
        val source = factory.createDataSource()
        source.open(DataSpec(uri))
        val buffer = ByteArray(wave.size)
        var count = 0
        while (count < buffer.size) count += source.read(buffer, count, buffer.size - count)
        source.close() // A real WAV extractor stops here, without read() returning -1.
        assertArrayEquals(wave, read(factory, uri))
        assertEquals(1, network.requests)
    }
}
