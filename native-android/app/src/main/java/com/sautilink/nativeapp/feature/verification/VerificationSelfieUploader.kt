package com.sautilink.nativeapp.feature.verification

import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.delay
import kotlinx.coroutines.suspendCancellableCoroutine
import okhttp3.*
import okhttp3.HttpUrl.Companion.toHttpUrl
import okhttp3.MediaType.Companion.toMediaType
import okhttp3.RequestBody.Companion.toRequestBody
import okio.BufferedSink
import org.json.JSONObject
import java.io.File
import java.io.IOException
import java.io.InputStream
import java.io.RandomAccessFile
import java.security.MessageDigest
import java.util.Base64
import java.util.concurrent.TimeUnit
import kotlin.coroutines.resumeWithException
import kotlin.math.min

internal fun verificationSelfieHttpClient(): OkHttpClient = OkHttpClient.Builder()
    .connectTimeout(20, TimeUnit.SECONDS).writeTimeout(90, TimeUnit.SECONDS)
    .readTimeout(90, TimeUnit.SECONDS).callTimeout(180, TimeUnit.SECONDS)
    .followRedirects(false).followSslRedirects(false).build()

/** Private verification selfies only. Feed/media upload clients are unchanged. */
internal class VerificationSelfieUploader(private val http: OkHttpClient = verificationSelfieHttpClient(), private val retryPauseMs: Long = 1_000L) {
    suspend fun upload(origin: String, token: String, apiKey: String, file: File, owner: String, key: String,
                       onProgress: (Float) -> Unit = {}, checkOwner: () -> Unit = {}) {
        val uuid = Regex("[0-9a-f-]{36}")
        require(uuid.matches(owner) && uuid.matches(key)) { "Please record your video selfie again." }
        require(file.length() in 1..VERIFICATION_SELFIE_MAX_BYTES) { "The video selfie is too large." }
        val root = origin.toHttpUrl()
        val storage = if (root.host.endsWith(".supabase.co") && !root.host.endsWith(".storage.supabase.co"))
            root.newBuilder().host(root.host.removeSuffix(".supabase.co") + ".storage.supabase.co").build() else root
        val endpoint = storage.resolve("/storage/v1/upload/resumable")!!
        val objectPath = "$owner/$key.mp4"
        val stateFile = File(file.path + ".upload")
        val identity = "$objectPath:${file.length()}:${file.lastModified()}"
        fun safeUrl(value: String?): HttpUrl? = value?.let { endpoint.resolve(it) }?.takeIf {
            it.scheme == endpoint.scheme && it.host == endpoint.host && it.port == endpoint.port &&
                it.encodedPath.startsWith("/storage/v1/upload/resumable/") && it.username.isEmpty() && it.password.isEmpty()
        }
        var uploadUrl = runCatching {
            val state = JSONObject(stateFile.readText())
            if (state.optString("identity") == identity) safeUrl(state.optString("url")) else null
        }.getOrNull()
        fun request(url: HttpUrl): Request.Builder {
            checkOwner()
            return Request.Builder().url(url).header("Authorization", "Bearer $token").header("apikey", apiKey).header("Tus-Resumable", "1.0.0")
        }
        suspend fun confirmExisting(): Boolean {
            val url = storage.resolve("/storage/v1/object/authenticated/verification-selfies/$objectPath")!!
            return execute(request(url).get().build()).use { response ->
                if (!response.isSuccessful || response.body == null) false else {
                    val remote = response.body!!.byteStream().use { digest(it) }
                    val local = file.inputStream().use { digest(it) }
                    remote != null && local != null && MessageDigest.isEqual(remote, local)
                }
            }
        }
        var failures = 0
        var lastPercent = -1
        fun report(sent: Long) {
            val percent = min(99, (sent * 100 / file.length()).toInt())
            if (percent != lastPercent) { lastPercent = percent; onProgress(percent / 100f) }
        }
        while (true) {
            checkOwner()
            try {
                if (uploadUrl == null) {
                    val metadata = mapOf("bucketName" to "verification-selfies", "objectName" to objectPath, "contentType" to "video/mp4", "cacheControl" to "0")
                        .entries.joinToString(",") { (name, value) -> "$name ${Base64.getEncoder().encodeToString(value.toByteArray(Charsets.UTF_8))}" }
                    execute(request(endpoint).header("Upload-Length", file.length().toString()).header("Upload-Metadata", metadata)
                        .post(ByteArray(0).toRequestBody(null)).build()).use { response ->
                        if (response.code in listOf(400, 409) && confirmExisting()) { stateFile.delete(); checkOwner(); onProgress(1f); return }
                        requireSuccess(response, setOf(201))
                        uploadUrl = safeUrl(response.header("Location")) ?: throw IllegalStateException("Could not start a secure selfie upload. Please try again.")
                        stateFile.writeText(JSONObject().put("identity", identity).put("url", uploadUrl.toString()).toString())
                    }
                }
                var offset = execute(request(uploadUrl!!).head().build()).use { response ->
                    if (response.code in listOf(404, 410)) {
                        if (confirmExisting()) { stateFile.delete(); checkOwner(); onProgress(1f); return }
                        uploadUrl = null; stateFile.delete(); throw IOException("Upload session expired")
                    }
                    requireSuccess(response, setOf(200, 204))
                    response.header("Upload-Offset")?.toLongOrNull()?.takeIf { it in 0..file.length() }
                        ?: throw IllegalStateException("Could not confirm upload progress. Please try again.")
                }
                report(offset)
                RandomAccessFile(file, "r").use { source ->
                    while (offset < file.length()) {
                        checkOwner()
                        val start = offset
                        val count = min(6L * 1024 * 1024, file.length() - start).toInt()
                        val chunk = ByteArray(count)
                        source.seek(start); source.readFully(chunk)
                        val body = object : RequestBody() {
                            override fun contentType() = "application/offset+octet-stream".toMediaType()
                            override fun contentLength() = count.toLong()
                            override fun writeTo(sink: BufferedSink) {
                                var written = 0
                                while (written < count) {
                                    try { checkOwner() } catch (cancelled: CancellationException) { throw IOException("Upload cancelled", cancelled) }
                                    val n = min(16_384, count - written); sink.write(chunk, written, n); written += n; report(start + written)
                                }
                            }
                        }
                        execute(request(uploadUrl!!).header("Upload-Offset", start.toString()).patch(body).build()).use { response ->
                            if (response.code == 409 && confirmExisting()) { stateFile.delete(); checkOwner(); onProgress(1f); return }
                            requireSuccess(response, setOf(204))
                            offset = response.header("Upload-Offset")?.toLongOrNull()?.takeIf { it == start + count }
                                ?: throw IOException("Upload progress needs confirmation")
                        }
                        report(offset)
                    }
                }
                stateFile.delete(); checkOwner(); onProgress(1f); return
            } catch (cancelled: CancellationException) { throw cancelled }
            catch (failure: IOException) {
                if (++failures >= 3) throw IllegalStateException("The connection was interrupted. Tap Upload to continue with this video.", failure)
                delay(retryPauseMs * failures)
            }
        }
    }

    private fun digest(input: InputStream): ByteArray? {
        val digest = MessageDigest.getInstance("SHA-256")
        var count = 0L
        val bytes = ByteArray(16_384)
        while (true) { val n = input.read(bytes); if (n < 0) break; count += n
            if (count > VERIFICATION_SELFIE_MAX_BYTES) return null
            digest.update(bytes, 0, n)
        }
        return digest.digest()
    }

    private fun requireSuccess(response: Response, accepted: Set<Int>) {
        if (response.code in accepted) return
        when (response.code) {
            408, 409, 425, 429, in 500..599 -> throw IOException("Temporary upload interruption")
            401 -> throw IllegalStateException("Your session expired. Sign in again, then retry the upload.")
            403 -> throw IllegalStateException("This account could not upload its video selfie. Please try again.")
            413 -> throw IllegalStateException("The video selfie is too large. Record it again.")
            else -> throw IllegalStateException("Could not upload your video selfie. Please try again.")
        }
    }

    private suspend fun execute(request: Request): Response = suspendCancellableCoroutine { continuation ->
        val call = http.newCall(request)
        continuation.invokeOnCancellation { call.cancel() }
        call.enqueue(object : Callback {
            override fun onFailure(call: Call, error: IOException) { if (continuation.isActive) continuation.resumeWithException(error) }
            override fun onResponse(call: Call, response: Response) { continuation.resume(response) { response.close() } }
        })
    }
}
