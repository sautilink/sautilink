package com.sautilink.nativeapp.feature.posts

import android.app.NotificationManager
import android.content.Intent
import android.net.Uri
import android.os.SystemClock
import androidx.compose.ui.test.*
import androidx.compose.ui.test.junit4.createEmptyComposeRule
import androidx.lifecycle.Lifecycle
import androidx.test.platform.app.InstrumentationRegistry
import com.sautilink.nativeapp.MainActivity
import com.sautilink.nativeapp.SautiLinkApplication
import kotlinx.coroutines.*
import org.junit.Assert.*
import org.junit.Assume.assumeTrue
import org.junit.Rule
import org.junit.Test
import org.json.JSONObject
import java.io.File

/** Explicit opt-in: uploads one deterministic test fixture, never publishes a post,
 * then removes only the new unattached object. No user media or credentials are read. */
class NativeBackgroundUploadLiveProbe {
    @get:Rule val compose = createEmptyComposeRule()
    @Test fun aRealVideoUploadsWhileHomeIsInBackgroundAndReturnsReady() {
        assumeTrue(InstrumentationRegistry.getArguments().getString("live_upload") == "true")
        val instrumentation = InstrumentationRegistry.getInstrumentation()
        val context = instrumentation.targetContext
        val activity = instrumentation.startActivitySync(Intent(context, MainActivity::class.java)
            .setAction(Intent.ACTION_VIEW).setData(Uri.parse("https://sautilink.com/home"))
            .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TASK)) as MainActivity
        val auth = (context.applicationContext as SautiLinkApplication).productionAuth
        compose.waitUntil(25_000) { auth.account != null }
        val owner = auth.account!!.id
        val media = NativeMediaClient(auth, context)
        val file = File(context.cacheDir, "sauti-edit-background-live-fixture.mp4")
        instrumentation.context.assets.open("media-editor-62s.mp4").use { input -> file.outputStream().use { input.copyTo(it) } }
        val gate = CompletableDeferred<Unit>()
        lateinit var session: NativePostUploadSession
        var ownsFixture = false
        var ready: NativeReadyMedia? = null
        var returned = false
        try {
            instrumentation.runOnMainSync {
                session = NativePostUploadSessions.get(auth, context, object : NativePostUploadTransport {
                    override fun current() = auth.account?.id == owner
                    override suspend fun upload(uri: Uri, progress: (Int) -> Unit): NativeReadyMedia {
                        gate.await() // Start the real transfer only after the Activity has stopped.
                        return media.upload(uri, progress)
                    }
                    override suspend fun remove(id: String) = media.remove(id)
                })
                check(session.items.value.isEmpty()) { "Preserve the user's existing media draft" }
                ownsFixture = true
            }
            compose.waitUntil(25_000) { compose.onAllNodesWithContentDescription("Create a post").fetchSemanticsNodes().isNotEmpty() }
            compose.onNodeWithContentDescription("Create a post").performClick()
            compose.onNodeWithText("Create a post").assertIsDisplayed()
            instrumentation.runOnMainSync {
                session.items.value = listOf(ComposerMediaItem("live-fixture", Uri.fromFile(file), "Background upload test", status = "Preparing", video = true))
                session.enqueue("live-fixture", NativeEditedMedia(Uri.fromFile(file), file))
            }
            compose.waitUntil(10_000) { context.getSystemService(NotificationManager::class.java).activeNotifications.any {
                it.notification.extras.getString("android.title") == "Uploading to SautiLink"
            } }
            instrumentation.uiAutomation.executeShellCommand("input keyevent KEYCODE_HOME").close()
            val deadline = SystemClock.elapsedRealtime() + 10_000
            var background = false
            while (SystemClock.elapsedRealtime() < deadline && !background) {
                instrumentation.runOnMainSync { background = !activity.lifecycle.currentState.isAtLeast(Lifecycle.State.STARTED) }
                SystemClock.sleep(100)
            }
            assertTrue("The real transfer must run with the Activity stopped", background)
            instrumentation.runOnMainSync { gate.complete(Unit) }
            val uploadDeadline = SystemClock.elapsedRealtime() + 120_000
            var status = ""
            while (SystemClock.elapsedRealtime() < uploadDeadline) {
                instrumentation.runOnMainSync { status = session.items.value.singleOrNull()?.status.orEmpty() }
                if (status in setOf("Ready", "Failed")) break
                SystemClock.sleep(200)
            }
            instrumentation.runOnMainSync {
                val item = session.items.value.single()
                assertEquals(item.error ?: "Real background upload", "Ready", item.status)
                assertEquals(100, item.progress)
                ready = item.ready
            }
            val notification = context.getSystemService(NotificationManager::class.java)
            val notificationDeadline = SystemClock.elapsedRealtime() + 5000
            while (notification.activeNotifications.none { it.id == NativePostUploadService.RESULT_NOTIFICATION } && SystemClock.elapsedRealtime() < notificationDeadline) SystemClock.sleep(100)
            val result = notification.activeNotifications.single { it.id == NativePostUploadService.RESULT_NOTIFICATION }
            assertEquals("Media uploaded successfully", result.notification.extras.getString("android.title"))
            result.notification.contentIntent.send()
            compose.waitUntil(15_000) { compose.onAllNodesWithText("Background upload test").fetchSemanticsNodes().isNotEmpty() }
            compose.onNodeWithText("Ready").assertExists()
            returned = true
            File(context.filesDir, "background-upload-live-proof.json").writeText(JSONObject()
                .put("backgroundDuringNetworkTransfer", background).put("status", status).put("progress", 100)
                .put("returnedComposer", returned).put("published", false).toString(2))
        } finally {
            gate.cancel()
            instrumentation.runOnMainSync { if (ownsFixture) session.clear(published = true) }
            ready?.let { runBlocking { media.remove(it.id) } }
            file.delete()
            if (returned) compose.onNodeWithContentDescription("Close composer").performClick()
        }
    }
}
