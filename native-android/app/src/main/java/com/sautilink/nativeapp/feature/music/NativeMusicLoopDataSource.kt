package com.sautilink.nativeapp.feature.music

import android.net.Uri
import android.os.SystemClock
import androidx.media3.common.C
import androidx.media3.datasource.*
import java.io.ByteArrayOutputStream

/** A single bounded, transient playback buffer, never a disk/download library.
 * Complete clips can repeat/seek without opening another HTTP connection. Partial,
 * failed, oversized and non-Music responses are never reused. A new URL or expired
 * lease rechecks the Music service's current license/territory restrictions.
 */
@androidx.annotation.OptIn(markerClass = [androidx.media3.common.util.UnstableApi::class])
internal class NativeMusicLoopDataSourceFactory(private val upstream: DataSource.Factory,
    private val maximumBytes: Int = 8 * 1024 * 1024,
    private val now: () -> Long = SystemClock::elapsedRealtime) : DataSource.Factory {
    private var key: String? = null
    private var bytes: ByteArray? = null
    private var expires = 0L
    @Synchronized private fun find(url: String): ByteArray? = bytes?.takeIf { key == url && now() < expires }
    @Synchronized private fun store(url: String, value: ByteArray) {
        key = url; bytes = value; expires = now() + 60_000L
    }
    override fun createDataSource(): DataSource = object : DataSource {
        private val network = upstream.createDataSource()
        private var source: DataSource = network
        private var capture: ByteArrayOutputStream? = null
        private var expected = -1L
        private var url = ""
        private var failed = false
        private var inspectedHeader = false
        override fun addTransferListener(listener: TransferListener) { network.addTransferListener(listener) }
        override fun open(dataSpec: DataSpec): Long {
            url = dataSpec.uri.toString(); failed = false; capture = null; inspectedHeader = false
            val cached = find(url)
            source = if (cached != null) ByteArrayDataSource(cached) else network
            val length = source.open(dataSpec)
            expected = length
            if (cached == null && url.startsWith("$MUSIC_ORIGIN/v1/tracks/") && url.contains("/preview?") &&
                dataSpec.position == 0L && dataSpec.length == C.LENGTH_UNSET.toLong() &&
                (length == C.LENGTH_UNSET.toLong() || length in 1..maximumBytes.toLong()))
                capture = ByteArrayOutputStream(if (length > 0) minOf(length.toInt(), 64 * 1024) else 64 * 1024)
            return length
        }
        override fun read(buffer: ByteArray, offset: Int, length: Int): Int = try {
            val read = source.read(buffer, offset, length)
            if (read > 0) capture?.let {
                if (it.size() + read <= maximumBytes) it.write(buffer, offset, read) else capture = null
                // WavExtractor can finish at RIFF's declared data end without a final
                // HTTP EOF read. Recognize that exact, bounded container length too.
                if (capture != null && expected < 0 && !inspectedHeader && it.size() >= 12) {
                    inspectedHeader = true
                    val header = it.toByteArray()
                    if (String(header, 0, 4, Charsets.US_ASCII) == "RIFF" && String(header, 8, 4, Charsets.US_ASCII) == "WAVE") {
                        val size = (0..3).fold(0L) { value, index -> value or ((header[index + 4].toLong() and 255) shl (8 * index)) } + 8L
                        if (size in 44..maximumBytes.toLong()) expected = size else capture = null
                    }
                }
            }
            if (read == C.RESULT_END_OF_INPUT) commit(eof = true)
            read
        } catch (error: Exception) { failed = true; capture = null; throw error }
        private fun commit(eof: Boolean = false) {
            capture?.let { if (!failed && it.size() > 0 &&
                (expected > 0 && it.size().toLong() == expected || expected == C.LENGTH_UNSET.toLong() && eof)) store(url, it.toByteArray()) }
            capture = null
        }
        override fun getUri(): Uri? = source.uri
        override fun getResponseHeaders(): Map<String, List<String>> = source.responseHeaders
        override fun close() { try { source.close(); commit() } finally { capture = null } }
    }
}

internal fun postSoundtrackClipDuration(selectionDuration: Long, videoDuration: Long?): Long =
    if (videoDuration != null && videoDuration > 0) minOf(selectionDuration, videoDuration.coerceAtLeast(1000L)) else selectionDuration

/** Keep the prebuffer URI stable across normal mux/rendition rounding, while
 * replacing grossly incorrect legacy durations as soon as the decoder knows. */
internal fun postSoundtrackVideoDuration(metadataMs: Long?, decodedMs: Long?): Long? {
    val metadata = metadataMs?.takeIf { it > 0L }
    val decoded = decodedMs?.takeIf { it > 0L }
    if (metadata == null) return decoded
    return if (decoded != null && kotlin.math.abs(decoded - metadata) > 500L) decoded else metadata
}
