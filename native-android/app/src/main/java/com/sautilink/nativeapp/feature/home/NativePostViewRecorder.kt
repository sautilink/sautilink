package com.sautilink.nativeapp.feature.home

import androidx.compose.runtime.*
import androidx.compose.ui.Modifier
import androidx.compose.ui.layout.onGloballyPositioned
import androidx.compose.ui.layout.boundsInRoot
import androidx.compose.ui.layout.findRootCoordinates
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.compose.LocalLifecycleOwner
import androidx.lifecycle.compose.currentStateAsState
import com.sautilink.nativeapp.feature.auth.StagingAuthClient
import com.sautilink.nativeapp.feature.auth.SautiBackend
import com.sautilink.nativeapp.feature.music.LocalNativeMusicComposer
import com.sautilink.nativeapp.ui.components.LocalNativePlaybackBlocked
import kotlinx.coroutines.*
import okhttp3.*
import okhttp3.MediaType.Companion.toMediaType
import okhttp3.RequestBody.Companion.toRequestBody
import java.io.IOException
import java.util.concurrent.TimeUnit
import kotlin.coroutines.resume
import kotlin.coroutines.resumeWithException

/** Existing unique-view RPC keeps history on the server across refresh/restart.
 * No credential, post text, or viewing history is written to device storage. */
internal class NativePostViewRecorder(private val auth: StagingAuthClient, private val scope: CoroutineScope) {
    private val owner = auth.account?.id
    private val pending = mutableSetOf<String>()
    private val confirmed = linkedSetOf<String>()
    fun record(postId: String, authorId: String) {
        if (auth.backend != SautiBackend.PRODUCTION || owner == null || auth.account?.id != owner ||
            authorId == owner || !uuid.matches(postId) || postId in confirmed || !pending.add(postId)) return
        scope.launch {
            try {
                val token = auth.accessTokenForStagingRead()
                if (auth.account?.id != owner) return@launch
                val request = Request.Builder().url(auth.restOrigin + "rpc/record_social_post_view")
                    .header("apikey", auth.publicKeyForRead()).header("Authorization", "Bearer $token")
                    .post("{\"target_post_id\":\"$postId\"}".toRequestBody("application/json".toMediaType())).build()
                val call = http.newCall(request)
                suspendCancellableCoroutine<Unit> { continuation ->
                    continuation.invokeOnCancellation { call.cancel() }
                    call.enqueue(object : Callback {
                        override fun onFailure(call: Call, e: IOException) {
                            if (continuation.isActive) continuation.resumeWithException(e)
                        }
                        override fun onResponse(call: Call, response: Response) {
                            response.use {
                                if (continuation.isActive) {
                                    if (it.isSuccessful) continuation.resume(Unit)
                                    else continuation.resumeWithException(IOException("View acknowledgement unavailable"))
                                }
                            }
                        }
                    })
                }
                if (auth.account?.id == owner) {
                    confirmed += postId
                    while (confirmed.size > 2048) confirmed.remove(confirmed.first())
                }
            } catch (cancelled: CancellationException) { throw cancelled }
            catch (_: Exception) { /* Optional analytics never blocks media or changes a feed. */ }
            finally { pending.remove(postId) }
        }
    }
    private companion object {
        val uuid = Regex("[a-fA-F0-9]{8}(?:-[a-fA-F0-9]{4}){3}-[a-fA-F0-9]{12}")
        val http = OkHttpClient.Builder().followRedirects(false).followSslRedirects(false)
            .connectTimeout(5,TimeUnit.SECONDS).callTimeout(8,TimeUnit.SECONDS).build()
    }
}
internal val LocalNativePostViewRecorder = staticCompositionLocalOf<NativePostViewRecorder?> { null }

@Composable
internal fun RecordNativePostView(postId: String?, authorId: String?, reading: Boolean,
    record: ((String,String) -> Unit)? = null) {
    val recorder = LocalNativePostViewRecorder.current
    val acknowledge by rememberUpdatedState(record ?: recorder?.let { { post: String, author: String -> it.record(post,author) } })
    LaunchedEffect(recorder,postId,authorId,reading) {
        if (reading && postId != null && authorId != null && acknowledge != null) {
            delay(2000)
            acknowledge?.invoke(postId,authorId)
        }
    }
}

@Composable
internal fun Modifier.nativePostView(postId: String, authorId: String, video: Boolean): Modifier {
    var visible by remember(postId) { mutableStateOf(false) }
    val lifecycle by LocalLifecycleOwner.current.lifecycle.currentStateAsState()
    val clock = LocalNativeMusicComposer.current?.currentVideo(postId)
    RecordNativePostView(postId,authorId,visible && lifecycle.isAtLeast(Lifecycle.State.RESUMED) &&
        !LocalNativePlaybackBlocked.current && (!video || clock?.let { it.frameReady && it.playing } == true))
    return onGloballyPositioned { coordinates ->
        if (!coordinates.isAttached) return@onGloballyPositioned
        val rect = coordinates.boundsInRoot()
        val viewport = coordinates.findRootCoordinates().size.height.toFloat()
        val height = minOf(coordinates.size.height.toFloat(),viewport).coerceAtLeast(1f)
        visible = (minOf(rect.bottom,viewport)-maxOf(rect.top,0f)).coerceAtLeast(0f) / height >= .5f
    }
}
