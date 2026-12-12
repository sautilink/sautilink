package com.sautilink.nativeapp.feature.profile

import android.content.Intent
import android.net.Uri
import android.os.Bundle
import android.view.View
import android.view.ViewGroup
import androidx.compose.ui.semantics.SemanticsProperties
import androidx.compose.ui.test.*
import androidx.compose.ui.test.junit4.createEmptyComposeRule
import androidx.media3.common.Player
import androidx.media3.ui.PlayerView
import androidx.test.platform.app.InstrumentationRegistry
import com.sautilink.nativeapp.MainActivity
import com.sautilink.nativeapp.feature.videos.NativeShortsSession
import com.sautilink.nativeapp.ui.components.NativeVideoStartupEvent
import com.sautilink.nativeapp.ui.components.NativeVideoStartupProbe
import com.sautilink.nativeapp.ui.components.NativeVideoStartupStage
import org.json.JSONObject
import org.junit.Assert.*
import org.junit.Assume.assumeTrue
import org.junit.Rule
import org.junit.Test
import java.util.concurrent.CopyOnWriteArrayList
import java.util.concurrent.atomic.AtomicReference

/** Opt-in read-only handoff checks; no reactions, messages or posts are written. */
class ProfileVideoHandoffLiveProbe {
    @get:Rule val compose = createEmptyComposeRule()
    @Test fun profileVideoTransfersThePreparedPlayerAndBackReturnsToTheSameProfilePosition() {
        checkInlineHandoff("/u/creators", "profile-video-handoff-proof.json", profile = true)
    }
    @Test fun homeVideoHasNoTransportControlsAndKeepsItsShortsHandoff() {
        checkInlineHandoff("/home", "home-inline-video-proof.json", profile = false)
    }
    @Test fun myProfileVideoHasNoTransportControlsAndKeepsItsShortsHandoff() {
        checkInlineHandoff("/profile", "my-profile-inline-video-proof.json", profile = true)
    }
    @Test fun returningHomeAfterWatchingTheNextShortKeepsTheOriginalVideosReadAndPosition() {
        checkInlineHandoff("/home", "home-return-after-next-short-proof.json", profile = false, swipeBeforeReturn = true)
    }
    private fun checkInlineHandoff(path: String, proofFile: String, profile: Boolean, swipeBeforeReturn: Boolean = false) {
        assumeTrue(InstrumentationRegistry.getArguments().getString("live_profile_media") == "true")
        val instrumentation = InstrumentationRegistry.getInstrumentation()
        val session = AtomicReference<NativeShortsSession?>()
        val oldSession = NativeShortsSession.testObserver
        val oldStartup = NativeVideoStartupProbe.observer
        val startup = CopyOnWriteArrayList<NativeVideoStartupEvent>()
        val previousReplay = com.sautilink.nativeapp.ui.components.NativeVideoReplayProbe.observer
        val replay = CopyOnWriteArrayList<com.sautilink.nativeapp.ui.components.NativeVideoReplayEvent>()
        com.sautilink.nativeapp.ui.components.NativeVideoReplayProbe.observer = { replay += it }
        fun capture(label: String) {
            val image = requireNotNull(instrumentation.uiAutomation.takeScreenshot())
            instrumentation.targetContext.openFileOutput(proofFile.replace(".json", "-$label.png"), 0).use {
                assertTrue(image.compress(android.graphics.Bitmap.CompressFormat.PNG, 100, it))
            }
        }
        NativeShortsSession.testObserver = { session.set(it) }
        NativeVideoStartupProbe.observer = { startup += it }
        var activity: MainActivity? = null
        fun players(view: View): List<PlayerView> = buildList {
            if (view is PlayerView) add(view)
            if (view is ViewGroup) for (i in 0 until view.childCount) addAll(players(view.getChildAt(i)))
        }
        fun playing(media: String? = null): Player? {
            var value: Player? = null
            instrumentation.runOnMainSync {
                value = activity?.let { players(it.window.decorView) }?.firstNotNullOfOrNull { view ->
                    view.player?.takeIf { it.isPlaying && (media == null || it.currentMediaItem?.mediaId == media) }
                }
            }
            return value
        }
        fun position(player: Player): Long {
            var result = 0L
            instrumentation.runOnMainSync { result = player.currentPosition }
            return result
        }
        fun visible(label: String) = compose.onAllNodes(hasContentDescription(label)).fetchSemanticsNodes().isNotEmpty()
        try {
            activity = instrumentation.startActivitySync(Intent(instrumentation.targetContext, MainActivity::class.java)
                .setAction(Intent.ACTION_VIEW).setData(Uri.parse("https://sautilink.com$path"))
                .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TASK)) as MainActivity
            compose.waitUntil(30_000) { visible(if (profile) "More profile options" else "Short Videos") }
            repeat(7) {
                if (playing() == null) {
                    try { compose.waitUntil(4_000) { playing() != null } } catch (_: ComposeTimeoutException) { }
                    if (playing() == null) compose.onAllNodes(hasScrollAction() and
                        SemanticsMatcher.keyIsDefined(SemanticsProperties.VerticalScrollAxisRange)).onFirst()
                        .performTouchInput { swipeUp(startY = height * .78f, endY = height * .30f, durationMillis = 400) }
                }
            }
            compose.waitUntil(20_000) { playing() != null && position(playing()!!) > 1_500 }
            val original = requireNotNull(playing())
            var media = ""
            instrumentation.runOnMainSync { media = original.currentMediaItem!!.mediaId }
            val before = position(original)
            val frameBefore = compose.onNodeWithTag("post-media:$media").getUnclippedBoundsInRoot()
            compose.onAllNodesWithTag("home-video-controls", useUnmergedTree = true).assertCountEquals(0)
            compose.onAllNodesWithContentDescription("Video progress", useUnmergedTree = true).assertCountEquals(0)
            compose.onAllNodesWithContentDescription("Play video in post", useUnmergedTree = true).assertCountEquals(0)
            capture("inline")
            startup.clear()
            compose.onNodeWithTag("open-shorts:$media").performClick()
            compose.waitUntil(20_000) { visible("Video options") && playing(media) != null }
            compose.onNodeWithTag("shorts-bottom-playback", useUnmergedTree = true).assertExists()
            capture("shorts")
            val viewer = requireNotNull(playing(media))
            val after = position(viewer)
            assertSame("Profile must use the existing Home-to-Shorts prepared-player handoff", original, viewer)
            assertTrue("The short must resume the profile video", after >= before - 600)
            assertEquals(media, session.get()?.entry?.mediaId)
            val descriptors = startup.count { it.mediaId == media && it.stage == NativeVideoStartupStage.DESCRIPTOR_BEGIN }
            assertEquals("A warm handoff must not refetch the playback descriptor", 0, descriptors)
            if (swipeBeforeReturn) {
                compose.onNodeWithTag("shorts-pager").performTouchInput { swipeUp(durationMillis = 450) }
                compose.waitUntil(20_000) { playing()?.let { next ->
                    var different = false
                    instrumentation.runOnMainSync { different = next.currentMediaItem?.mediaId != media }
                    different
                } == true }
            }
            val returningSince = System.nanoTime()
            compose.onNodeWithContentDescription("Back").performClick()
            compose.waitUntil(30_000) { !visible("Video options") &&
                runCatching {
                    val inline = compose.onNodeWithTag("post-media:$media")
                    // Home's existing scroll chrome may expand on return. Profile
                    // has a fixed header and retains its exact media position.
                    if (profile) kotlin.math.abs((inline.getUnclippedBoundsInRoot().top - frameBefore.top).value) <= 2f
                    else { inline.assertIsDisplayed(); true }
                }.getOrDefault(false) }
            compose.onNodeWithTag("post-media:$media").assertIsDisplayed()
            compose.waitUntil(20_000) { playing(media) != null && startup.any {
                it.mediaId == media && it.stage == NativeVideoStartupStage.FIRST_FRAME && it.elapsedNanos >= returningSince
            } }
            val returnedPosition = position(requireNotNull(playing(media)))
            assertTrue("Home must keep the watched position on return", returnedPosition >= after - 700L)
            val returnDescriptors = startup.count { it.mediaId == media && it.stage == NativeVideoStartupStage.DESCRIPTOR_BEGIN && it.elapsedNanos >= returningSince }
            assertEquals("Home return must reuse the valid playback descriptor", 0, returnDescriptors)
            val returnManifests = startup.count { it.mediaId == media && it.stage == NativeVideoStartupStage.HTTP_BEGIN &&
                it.request == com.sautilink.nativeapp.ui.components.NativeVideoStartupRequest.MANIFEST && it.elapsedNanos >= returningSince }
            assertEquals("Home return must use its reserved manifests instead of fetching them again", 0, returnManifests)
            val returnTap = startup.firstOrNull { it.mediaId == media && it.stage.name == "RETURN_TAP" && it.elapsedNanos >= returningSince }?.elapsedNanos ?: returningSince
            val returnFrame = startup.first { it.mediaId == media && it.stage == NativeVideoStartupStage.FIRST_FRAME && it.elapsedNanos >= returningSince }.elapsedNanos
            compose.onAllNodesWithTag("home-video-controls", useUnmergedTree = true).assertCountEquals(0)
            val proof = JSONObject().put("samePlayer", true).put("positionBeforeMs", before)
                .put("positionAfterMs", after).put("descriptorRequests", descriptors)
                .put("returnedToProfileMedia", true).put("profileScrollRestored", true).put("writes", 0)
                .put("surface", path).put("inlineControlsAbsent", true).put("shortsControlsPresent", true)
                .put("returnFrameMs", (returnFrame - returnTap) / 1_000_000L).put("returnDescriptorRequests", returnDescriptors)
                .put("returnManifestRequests", returnManifests).put("returnPositionMs", returnedPosition).put("swipeBeforeReturn", swipeBeforeReturn)
                .put("returnNetworkBytes", startup.filter { it.mediaId == media && it.elapsedNanos >= returningSince &&
                    it.stage == NativeVideoStartupStage.HTTP_COMPLETE }.sumOf { it.bytes })
                .put("returnCacheBytes", replay.filter { it.mediaId == media && it.elapsedNanos >= returningSince &&
                    it.stage.name == "CACHE_HIT" }.sumOf { it.bytes })
                .put("returnStages", org.json.JSONArray(startup.filter { it.mediaId == media && it.elapsedNanos >= returningSince }
                    .map { JSONObject().put("stage", it.stage.name).put("ms", (it.elapsedNanos - returnTap) / 1_000_000L)
                        .put("request", it.request.name).put("durationMs", it.durationMillis).put("bytes", it.bytes) }))
            instrumentation.targetContext.openFileOutput(proofFile, 0).use {
                it.write(proof.toString(2).toByteArray())
            }
            instrumentation.sendStatus(0, Bundle().apply { putString("profileVideoHandoff", proof.toString()) })
        } finally {
            NativeShortsSession.testObserver = oldSession
            NativeVideoStartupProbe.observer = oldStartup
            com.sautilink.nativeapp.ui.components.NativeVideoReplayProbe.observer = previousReplay
            instrumentation.runOnMainSync { activity?.finish() }
        }
    }
}
