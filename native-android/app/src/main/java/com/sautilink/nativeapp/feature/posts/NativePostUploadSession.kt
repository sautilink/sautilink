package com.sautilink.nativeapp.feature.posts

import android.content.Context
import android.content.Intent
import android.net.Uri
import androidx.compose.runtime.mutableStateOf
import androidx.core.content.ContextCompat
import com.sautilink.nativeapp.feature.auth.StagingAuthClient
import kotlinx.coroutines.*
import java.io.File
import java.util.UUID

internal data class ComposerMediaItem(val localId: String, val uri: Uri, val label: String,
    val status: String = "Edit", val progress: Int = 0, val ready: NativeReadyMedia? = null,
    val altText: String = "", val error: String? = null, val video: Boolean = false,
    val previewUri: Uri = uri, val localExport: File? = null)

/** Application-owned draft media. Leaving/recreating the composer never cancels a transfer.
 * Tokens remain in the existing auth client; intents contain only a random session reference.
 * Access and all state mutation are on Main, including the service callbacks.
 */
internal interface NativePostUploadTransport {
    fun current(): Boolean
    suspend fun upload(uri: Uri, progress: (Int) -> Unit): NativeReadyMedia
    suspend fun remove(id: String)
}

private class AuthPostUploadTransport(val auth: StagingAuthClient, context: Context) : NativePostUploadTransport {
    private val owner = auth.account?.id
    private val client = NativeMediaClient(auth, context.applicationContext)
    override fun current() = owner != null && auth.account?.id == owner
    override suspend fun upload(uri: Uri, progress: (Int) -> Unit) = client.upload(uri, progress)
    override suspend fun remove(id: String) { if (current()) client.remove(id) }
}

internal class NativePostUploadSession(val auth: StagingAuthClient, context: Context,
    private val transport: NativePostUploadTransport = AuthPostUploadTransport(auth, context)) {
    val id: String = UUID.randomUUID().toString()
    private val context = context.applicationContext
    val items = mutableStateOf<List<ComposerMediaItem>>(emptyList())
    val visibility = mutableStateOf("public")
    val replyAccess = mutableStateOf("everyone")
    val collaborator=mutableStateOf<com.sautilink.nativeapp.feature.collaboration.NativePostCreator?>(null)
    val collaborationRequest=mutableStateOf<Pair<String,String>?>(null)
    private val jobs = mutableMapOf<String, Job>()
    private val cleanup = CoroutineScope(SupervisorJob() + Dispatchers.Main.immediate)
    fun current() = transport.current()
    fun update(id: String, change: (ComposerMediaItem) -> ComposerMediaItem) {
        if (current()) items.value = items.value.map { if (it.localId == id) change(it) else it }
    }
    fun enqueue(id: String, edited: NativeEditedMedia) {
        if (!current()) return
        update(id) { it.copy(status = "Preparing", progress = 0, error = null,
            previewUri = edited.uri, localExport = edited.ownedFile) }
        try {
            ContextCompat.startForegroundService(context, Intent(context, NativePostUploadService::class.java)
                .putExtra(NativePostUploadService.EXTRA_SESSION, this.id))
        } catch (_: Exception) {
            update(id) { it.copy(status = "Failed", error = "Could not start upload. Return to SautiLink and try again.") }
        }
    }
    fun startPending(scope: CoroutineScope) {
        if (!current()) { clear(); return }
        items.value.filter { it.status == "Preparing" && it.localId !in jobs }.forEach { item ->
            jobs[item.localId] = scope.launch(start = CoroutineStart.LAZY) {
                try {
                    val ready = transport.upload(item.previewUri) { value ->
                        update(item.localId) { it.copy(status = "Uploading", progress = value) }
                    }
                    if (!current() || items.value.none { it.localId == item.localId }) transport.remove(ready.id)
                    else update(item.localId) { it.copy(status = "Ready", progress = 100, ready = ready) }
                } catch (cancelled: CancellationException) {
                    update(item.localId) { it.copy(status = "Failed", error = "Upload interrupted. Tap Retry upload.") }
                    throw cancelled
                } catch (error: Exception) {
                    update(item.localId) { it.copy(status = "Failed", error = error.message ?: "Upload failed. Try again.") }
                } finally {
                    jobs.remove(item.localId)
                    if (items.value.none { it.localId == item.localId }) item.localExport?.delete()
                }
            }
            jobs[item.localId]?.start()
        }
    }
    fun running() = jobs.isNotEmpty() || items.value.any { it.status == "Preparing" }
    fun progress() = items.value.filter { it.status in setOf("Preparing", "Uploading") }
        .let { active -> if (active.isEmpty()) 100 else active.sumOf { it.progress } / active.size }
    fun remove(item: ComposerMediaItem) {
        items.value = items.value.filterNot { it.localId == item.localId }
        val job = jobs[item.localId]
        if (job != null) job.cancel() else item.localExport?.delete()
        item.ready?.let { ready -> cleanup.launch { if (current()) transport.remove(ready.id) } }
    }
    fun clear(published: Boolean = false) {
        collaborator.value=null;collaborationRequest.value=null
        val old = items.value
        items.value = emptyList()
        old.forEach { item ->
            val job = jobs[item.localId]
            if (job != null) job.cancel() else item.localExport?.delete()
            if (!published) item.ready?.let { ready -> cleanup.launch { if (current()) transport.remove(ready.id) } }
        }
    }
}

/** One draft per current account; no Activity, editor or screen is retained. */
internal object NativePostUploadSessions {
    // Deliberately process-owned. Session/transport store applicationContext only;
    // the foreground upload must outlive an Activity or composer disposal.
    @android.annotation.SuppressLint("StaticFieldLeak")
    private var session: NativePostUploadSession? = null
    fun get(auth: StagingAuthClient, context: Context, transport: NativePostUploadTransport? = null): NativePostUploadSession {
        val previous = session
        if (previous != null && previous.auth === auth && previous.current()) return previous
        previous?.clear()
        return (if (transport == null) NativePostUploadSession(auth, context)
            else NativePostUploadSession(auth, context, transport)).also { session = it }
    }
    fun find(id: String?) = session?.takeIf { it.id == id }
}
