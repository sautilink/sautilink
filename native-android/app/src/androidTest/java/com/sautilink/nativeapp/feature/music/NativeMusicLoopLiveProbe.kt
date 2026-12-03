package com.sautilink.nativeapp.feature.music

import androidx.media3.common.C
import androidx.media3.datasource.*
import androidx.media3.datasource.okhttp.OkHttpDataSource
import androidx.test.platform.app.InstrumentationRegistry
import com.sautilink.nativeapp.SautiLinkApplication
import kotlinx.coroutines.runBlocking
import org.junit.Assert.*
import org.junit.Assume.assumeTrue
import org.junit.Test
import org.json.JSONObject
import java.io.ByteArrayOutputStream
import java.io.File

class NativeMusicLoopLiveProbe {
    @Test fun aRealTenSecondMusicClipReplaysWithoutDownloadingAgain() = runBlocking {
        assumeTrue(InstrumentationRegistry.getArguments().getString("live_music") == "true")
        val context = InstrumentationRegistry.getInstrumentation().targetContext
        val auth = (context.applicationContext as SautiLinkApplication).productionAuth
        auth.restoreSession()
        check(auth.account != null) { "Live music probe needs the signed-in Preview" }
        val track = NativeMusicClient(auth).catalog().first { it.maxClipMs >= 10_000 && it.windowEndMs - it.windowStartMs >= 10_000 }
        val selection = track.selection(duration = 10_000)
        var requests = 0; var networkBytes = 0L
        val http = OkHttpDataSource.Factory(okhttp3.OkHttpClient())
        val counted = DataSource.Factory {
            object : DataSource {
                val source = http.createDataSource()
                override fun open(spec: DataSpec): Long { requests++; return source.open(spec) }
                override fun read(buffer: ByteArray, offset: Int, length: Int): Int = source.read(buffer,offset,length).also { if(it>0) networkBytes+=it }
                override fun close() = source.close()
                override fun getUri() = source.uri
                override fun getResponseHeaders() = source.responseHeaders
                override fun addTransferListener(listener: TransferListener) = source.addTransferListener(listener)
            }
        }
        val factory = NativeMusicLoopDataSourceFactory(counted)
        fun read(position: Long = 0): ByteArray {
            val source = factory.createDataSource()
            source.open(DataSpec.Builder().setUri(selection.previewUrl()).setPosition(position).build())
            val output = ByteArrayOutputStream()
            try { val buffer = ByteArray(32*1024)
                while(true) { val n=source.read(buffer,0,buffer.size); if(n==C.RESULT_END_OF_INPUT) break; output.write(buffer,0,n) }
            } finally { source.close() }
            return output.toByteArray()
        }
        val first = read(); val initialBytes = networkBytes
        repeat(3) { assertArrayEquals(first,read()) }
        assertArrayEquals(first.copyOfRange(1000,first.size),read(1000))
        assertEquals("Replay/seek should use the loaded clip",1,requests)
        assertEquals(initialBytes,networkBytes)
        File(context.filesDir,"music-loop-live-proof.json").writeText(JSONObject()
            .put("durationMs",selection.durationMs).put("initialDownloadedBytes",initialBytes)
            .put("repeatedPlays",3).put("seekChecked",true).put("additionalDownloadedBytes",networkBytes-initialBytes)
            .put("httpRequests",requests).toString(2))
    }
}
