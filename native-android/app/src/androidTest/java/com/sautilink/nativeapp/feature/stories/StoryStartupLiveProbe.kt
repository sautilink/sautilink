package com.sautilink.nativeapp.feature.stories

import android.os.SystemClock
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.runtime.*
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.test.junit4.createComposeRule
import androidx.test.platform.app.InstrumentationRegistry
import com.sautilink.nativeapp.BuildConfig
import com.sautilink.nativeapp.feature.auth.SautiBackend
import com.sautilink.nativeapp.feature.auth.StagingAuthClient
import com.sautilink.nativeapp.feature.home.AuthorizedImage
import com.sautilink.nativeapp.ui.components.NativeStoryVideo
import com.sautilink.nativeapp.ui.components.NativePlaybackRead
import com.sautilink.nativeapp.ui.components.NativeVideoStartupProbe
import com.sautilink.nativeapp.ui.components.NativeVideoStartupEvent
import com.sautilink.nativeapp.ui.components.rememberNativePlaybackSource
import com.sautilink.nativeapp.ui.theme.SautiTheme
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.runBlocking
import kotlinx.coroutines.withContext
import org.json.JSONArray
import org.json.JSONObject
import org.junit.Assert.*
import org.junit.Assume.assumeTrue
import org.junit.Rule
import org.junit.Test

/** Opt-in, own Story media only: no views, reactions or social writes. */
class StoryStartupLiveProbe {
    @get:Rule val compose = createComposeRule()

    @Test fun createdStoryActuallyLoadsOnFirstAndRepeatOpen() = runBlocking {
        assumeTrue(InstrumentationRegistry.getArguments().getString("live_story_startup") == "true")
        val instrumentation = InstrumentationRegistry.getInstrumentation()
        val context = instrumentation.targetContext
        val auth = withContext(Dispatchers.Main) {
            StagingAuthClient(BuildConfig.PRODUCTION_SUPABASE_PUBLISHABLE_KEY, context, SautiBackend.PRODUCTION)
                .also { it.restoreSession() }
        }
        assertNotNull("Preview must be signed in", auth.account)
        val feed = withContext(Dispatchers.Main) { NativeStoriesClient(auth).feed() }
        val own = feed.activeGroups().firstOrNull { it.author.id == auth.account?.id }
        assertNotNull("The user-created active story must exist", own)
        val story = own!!.stories.last()
        val playbackRead = NativePlaybackRead()
        var attempt by mutableIntStateOf(0)
        var readyAt = 0L
        var failure: String? = null
        val events = java.util.concurrent.CopyOnWriteArrayList<NativeVideoStartupEvent>()
        val warmStarted = SystemClock.elapsedRealtime()
        compose.setContent { SautiTheme {
            DisposableEffect(Unit) {
                val previous = NativeVideoStartupProbe.observer
                NativeVideoStartupProbe.observer = { if (it.mediaId == story.id) events += it }
                onDispose { NativeVideoStartupProbe.observer = previous }
            }
            if (story.kind == "video" && attempt == 0) rememberNativePlaybackSource(auth, story.id,
                story.playbackPath, true, retainedRead = playbackRead, keepReturnBootstrap = true)
            key(attempt) {
                if (attempt > 0) {
                    if (story.kind == "video") NativeStoryVideo(auth, story.id, story.playbackPath,
                        true, false, Modifier.fillMaxSize(), { _, _ -> }, {}, { failure = it },
                        onReady = { if (readyAt == 0L) readyAt = SystemClock.elapsedRealtime() }, playbackRead = playbackRead)
                    else AuthorizedImage(auth, story.mediaPath, "Own story", Modifier.fillMaxSize(), crop = false,
                        backgroundColor = Color.Black, loadingContent = {},
                        onReady = { if (readyAt == 0L) readyAt = SystemClock.elapsedRealtime() })
                }
            }
        } }
        if (story.kind == "video") compose.waitUntil(30_000) { playbackRead.source != null || playbackRead.failure }
        assertFalse("Story descriptor should warm successfully", playbackRead.failure)
        val warmMillis = SystemClock.elapsedRealtime() - warmStarted
        val times = JSONArray()
        repeat(2) { index ->
            val start = SystemClock.elapsedRealtime()
            compose.runOnIdle { readyAt = 0L; failure = null; attempt = index + 1 }
            compose.waitUntil(40_000) { readyAt > 0L || failure != null }
            assertNull(failure)
            assertTrue("Real story must render", readyAt > 0L)
            times.put(readyAt - start)
            compose.runOnIdle { attempt = 0 }
            compose.waitForIdle()
        }
        val proof = JSONObject().put("kind", story.kind).put("descriptorWarmMillis", warmMillis).put("readyMillis", times).put("socialWrites", 0)
        proof.put("stages", JSONArray().apply { events.take(100).forEach {
            put(JSONObject().put("stage", it.stage.name).put("request", it.request.name)
                .put("durationMs", it.durationMillis).put("bytes", it.bytes).put("status", it.status))
        } })
        context.openFileOutput("story-startup-live-proof.json", 0).use { it.write(proof.toString(2).toByteArray()) }
        instrumentation.sendStatus(0, android.os.Bundle().apply { putString("storyStartupProof", proof.toString()) })
    }
}
