package com.sautilink.nativeapp.feature.verification

import kotlinx.coroutines.runBlocking
import okhttp3.*
import okhttp3.ResponseBody.Companion.toResponseBody
import okio.Buffer
import org.junit.Assert.*
import org.junit.Test
import java.io.File
import java.io.IOException
import java.net.SocketTimeoutException

class VerificationSelfieUploaderTest {
    private val owner = "11111111-1111-4111-8111-111111111111"
    private val key = "22222222-2222-4222-8222-222222222222"
    private val session = "/storage/v1/upload/resumable/test-session"
    private fun response(request: Request, code: Int, vararg headers: Pair<String, String>): Response = Response.Builder()
        .request(request).protocol(Protocol.HTTP_1_1).code(code).message("test").body(ByteArray(0).toResponseBody(null))
        .apply { headers.forEach { (name, value) -> header(name, value) } }.build()
    private fun fixture(bytes: Int): File = File.createTempFile("selfie-upload-test", ".mp4").apply {
        outputStream().use { out -> val block = ByteArray(64 * 1024) { (it % 239).toByte() }; var left = bytes
            while (left > 0) { val n = minOf(left, block.size); out.write(block, 0, n); left -= n }
        }
    }
    private fun clean(file: File) { file.delete(); File(file.path + ".upload").delete() }

    @Test fun interruptedUploadContinuesAtTheAcknowledgedChunkWithoutDuplicatingIt() = runBlocking {
        val file = fixture(7 * 1024 * 1024)
        var offset = 0L; var creates = 0; var interrupt = true
        val patchStarts = mutableListOf<Long>(); val progress = mutableListOf<Float>()
        val client = verificationSelfieHttpClient().newBuilder().addInterceptor { chain ->
            val request = chain.request()
            assertEquals("Bearer test-token", request.header("Authorization"))
            assertNull(request.header("x-upsert"))
            when (request.method) {
                "POST" -> { creates++; assertTrue(request.header("Upload-Metadata")!!.contains("contentType dmlkZW8vbXA0")); response(request, 201, "Location" to session) }
                "HEAD" -> response(request, 200, "Upload-Offset" to offset.toString())
                "PATCH" -> {
                    val start = request.header("Upload-Offset")!!.toLong(); patchStarts.add(start); assertEquals(offset, start)
                    val body = Buffer(); request.body!!.writeTo(body)
                    offset += body.size
                    if (interrupt) { interrupt = false; throw SocketTimeoutException("simulated lost response") }
                    response(request, 204, "Upload-Offset" to offset.toString())
                }
                else -> error("Unexpected request")
            }
        }.build()
        try {
            VerificationSelfieUploader(client, 0).upload("https://selfie.example.test", "test-token", "test-key", file, owner, key, { progress.add(it) })
            assertEquals(1, creates)
            assertEquals(listOf(0L, 6L * 1024 * 1024), patchStarts)
            assertEquals(file.length(), offset)
            assertEquals(1f, progress.last())
            assertFalse(File(file.path + ".upload").exists())
            assertTrue(client.writeTimeoutMillis > 10_000)
        } finally { clean(file) }
    }

    @Test fun uploadButtonRetryReusesTheExistingSessionAndKeepsTheRecordedFile() = runBlocking {
        val file = fixture(1024); var creates = 0; var offline = true
        val client = verificationSelfieHttpClient().newBuilder().addInterceptor { chain ->
            val request = chain.request()
            when (request.method) {
                "POST" -> { creates++; response(request, 201, "Location" to session) }
                "HEAD" -> response(request, 200, "Upload-Offset" to "0")
                "PATCH" -> { if (offline) throw IOException("simulated disconnect")
                    request.body!!.writeTo(Buffer()); response(request, 204, "Upload-Offset" to file.length().toString()) }
                else -> error("Unexpected request")
            }
        }.build()
        try {
            try { VerificationSelfieUploader(client, 0).upload("https://selfie.example.test", "test-token", "test-key", file, owner, key); fail("Expected an interrupted upload") }
            catch (failure: IllegalStateException) { assertTrue(failure.message!!.contains("Tap Upload")) }
            assertTrue(file.exists()); assertTrue(File(file.path + ".upload").exists())
            offline = false
            VerificationSelfieUploader(client, 0).upload("https://selfie.example.test", "test-token", "test-key", file, owner, key)
            assertEquals(1, creates)
        } finally { clean(file) }
    }

    @Test fun aForeignUploadLocationCannotReceiveAccountCredentials() = runBlocking {
        val file = fixture(1024); var requests = 0
        val client = verificationSelfieHttpClient().newBuilder().addInterceptor { chain ->
            requests++; response(chain.request(), 201, "Location" to "https://outside.example/storage/v1/upload/resumable/leak")
        }.build()
        try {
            try { VerificationSelfieUploader(client, 0).upload("https://selfie.example.test", "test-token", "test-key", file, owner, key); fail("Expected unsafe location rejection") }
            catch (failure: IllegalStateException) { assertTrue(failure.message!!.contains("secure")) }
            assertEquals(1, requests)
        } finally { clean(file) }
    }

    @Test fun forbiddenUploadsDoNotLoopAndUseTheDirectStorageHost() = runBlocking {
        val file = fixture(1024); var requests = 0
        val client = verificationSelfieHttpClient().newBuilder().addInterceptor { chain ->
            requests++; assertEquals("project.storage.supabase.co", chain.request().url.host)
            response(chain.request(), 403)
        }.build()
        try {
            try { VerificationSelfieUploader(client, 0).upload("https://project.supabase.co", "test-token", "test-key", file, owner, key); fail("Expected permission failure") }
            catch (failure: IllegalStateException) { assertTrue(failure.message!!.contains("account")) }
            assertEquals(1, requests)
        } finally { clean(file) }
    }

    @Test fun aCompletedUploadWithALostAcknowledgementIsConfirmedWithoutOverwriting() = runBlocking {
        val file = fixture(1024); var complete = false; var patches = 0
        val client = verificationSelfieHttpClient().newBuilder().addInterceptor { chain ->
            val request = chain.request()
            when (request.method) {
                "POST" -> response(request, 201, "Location" to session)
                "HEAD" -> response(request, if (complete) 410 else 200, "Upload-Offset" to "0")
                "PATCH" -> { patches++; request.body!!.writeTo(Buffer()); complete = true; throw SocketTimeoutException("simulated lost completion") }
                "GET" -> response(request, 200).newBuilder().body(file.readBytes().toResponseBody(null)).build()
                else -> error("Unexpected request")
            }
        }.build()
        try {
            VerificationSelfieUploader(client, 0).upload("https://selfie.example.test", "test-token", "test-key", file, owner, key)
            assertEquals(1, patches)
            assertFalse(File(file.path + ".upload").exists())
        } finally { clean(file) }
    }
}
