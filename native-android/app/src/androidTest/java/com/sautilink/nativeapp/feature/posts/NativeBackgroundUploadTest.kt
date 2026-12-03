package com.sautilink.nativeapp.feature.posts

import android.app.NotificationManager
import android.content.Context
import android.content.ContextWrapper
import android.content.SharedPreferences
import android.net.Uri
import androidx.compose.runtime.*
import androidx.compose.material3.Text
import androidx.compose.ui.test.*
import androidx.compose.ui.test.junit4.createComposeRule
import androidx.test.platform.app.InstrumentationRegistry
import com.sautilink.nativeapp.feature.auth.*
import kotlinx.coroutines.*
import org.junit.Assert.*
import org.junit.Rule
import org.junit.Test
import java.util.UUID

/** Real Android foreground service and session; controlled transport never writes a post or media. */
class NativeBackgroundUploadTest {
    @get:Rule val compose = createComposeRule()
    private val context get() = InstrumentationRegistry.getInstrumentation().targetContext
    private fun auth() = StagingAuthClient("sb_publishable_offline_upload_fixture", object : ContextWrapper(context) {
        override fun getApplicationContext(): Context = this
        override fun getSharedPreferences(name: String, mode: Int): SharedPreferences =
            baseContext.getSharedPreferences("background_upload_fixture_$name", mode)
    }, SautiBackend.PRODUCTION)
    private class Transfer : NativePostUploadTransport {
        var owner = true
        var calls = 0
        var cancelled = false
        val finish = CompletableDeferred<Unit>()
        override fun current() = owner
        override suspend fun upload(uri: Uri, progress: (Int) -> Unit): NativeReadyMedia {
            calls++
            try { progress(35); finish.await(); progress(100); return NativeReadyMedia(UUID.randomUUID().toString(), "video") }
            catch (e: CancellationException) { cancelled = true; throw e }
        }
        override suspend fun remove(id: String) {}
    }
    @Test fun uploadSurvivesComposerDisposalAndReturnWithoutRestartAndShowsSuccess() {
        val transport = Transfer()
        lateinit var session: NativePostUploadSession
        var composer by mutableStateOf(true)
        compose.setContent {
            if (composer) Text("Upload composer") else Text("Another screen")
        }
        compose.runOnIdle {
            session = NativePostUploadSessions.get(auth(), context, transport)
            session.items.value = listOf(ComposerMediaItem("fixture", Uri.EMPTY, "Video"))
            session.enqueue("fixture", NativeEditedMedia(Uri.EMPTY, null))
        }
        compose.waitUntil(10_000) { session.items.value.single().progress == 35 }
        compose.runOnIdle { composer = false }
        compose.onNodeWithText("Another screen").assertIsDisplayed()
        // Incoming calls/Home dispose no upload scope. No composer is present during completion.
        compose.runOnIdle { transport.finish.complete(Unit) }
        compose.waitUntil(10_000) { session.items.value.single().status == "Ready" }
        compose.waitUntil(10_000) { context.getSystemService(NotificationManager::class.java).activeNotifications.any {
            it.id == NativePostUploadService.RESULT_NOTIFICATION && it.notification.extras.getString("android.title") == "Media uploaded successfully"
        } }
        compose.runOnIdle {
            assertSame(session, NativePostUploadSessions.get(session.auth, context))
            assertEquals(100, session.items.value.single().progress)
            assertEquals(1, transport.calls)
            assertFalse(transport.cancelled)
            session.clear(published = true)
            composer = true
        }
    }
    @Test fun removingMediaCancelsOnlyThatTransferAndReleasesItsFile() {
        val transport = Transfer()
        lateinit var session: NativePostUploadSession
        val file = java.io.File(context.cacheDir, "sauti-edit-upload-test.mp4").apply { writeBytes(byteArrayOf(0)) }
        compose.setContent { Text("Upload cancellation") }
        compose.runOnIdle {
            session = NativePostUploadSessions.get(auth(), context, transport)
            session.items.value = listOf(ComposerMediaItem("fixture", Uri.EMPTY, "Video"))
            session.enqueue("fixture", NativeEditedMedia(Uri.fromFile(file), file))
        }
        compose.waitUntil(10_000) { transport.calls == 1 }
        compose.runOnIdle { session.remove(session.items.value.single()) }
        compose.waitUntil(10_000) { transport.cancelled && !file.exists() }
        assertTrue(session.items.value.isEmpty())
    }
    @Test fun accountChangeStopsUploadAndClearsTheOldDraft() {
        val transport = Transfer()
        lateinit var session: NativePostUploadSession
        compose.setContent { Text("Upload account guard") }
        compose.runOnIdle {
            session = NativePostUploadSessions.get(auth(), context, transport)
            session.items.value = listOf(ComposerMediaItem("fixture", Uri.EMPTY, "Video"))
            session.enqueue("fixture", NativeEditedMedia(Uri.EMPTY, null))
        }
        compose.waitUntil(10_000) { transport.calls == 1 }
        compose.runOnIdle { transport.owner = false }
        compose.waitUntil(10_000) { transport.cancelled && session.items.value.isEmpty() }
    }
}
