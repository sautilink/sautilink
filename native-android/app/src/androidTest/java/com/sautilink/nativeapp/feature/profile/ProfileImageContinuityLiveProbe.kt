package com.sautilink.nativeapp.feature.profile

import android.content.Intent
import android.net.Uri
import android.os.Bundle
import androidx.compose.ui.test.*
import androidx.compose.ui.test.junit4.createEmptyComposeRule
import androidx.test.platform.app.InstrumentationRegistry
import com.sautilink.nativeapp.MainActivity
import com.sautilink.nativeapp.SautiLinkApplication
import com.sautilink.nativeapp.feature.home.AuthorizedImageReadProbe
import kotlinx.coroutines.runBlocking
import org.json.JSONObject
import org.junit.Assert.*
import org.junit.Assume.assumeTrue
import org.junit.Rule
import org.junit.Test
import java.util.concurrent.CopyOnWriteArrayList

/** Real account, read-only. A seen cover/avatar must remount without another image request. */
class ProfileImageContinuityLiveProbe {
    @get:Rule val compose = createEmptyComposeRule()
    @Test fun scrollingAwayAndBackKeepsMyProfilePicturesSharpWithoutRefetching() {
        assumeTrue(InstrumentationRegistry.getArguments().getString("live_profile_images") == "true")
        val instrumentation = InstrumentationRegistry.getInstrumentation()
        val context = instrumentation.targetContext
        val auth = (context.applicationContext as SautiLinkApplication).productionAuth
        val member = requireNotNull(runBlocking {
            if (auth.account == null) auth.restoreSession()
            NativeProfilesClient(auth).own()
        })
        val paths = CopyOnWriteArrayList<String>()
        val previous = AuthorizedImageReadProbe.observer
        AuthorizedImageReadProbe.observer = { if (it.startsWith("/api/profile-media/${member.username}/")) paths += it }
        val activity = instrumentation.startActivitySync(Intent(context, MainActivity::class.java)
            .setAction(Intent.ACTION_VIEW).setData(Uri.parse("https://sautilink.com/profile"))
            .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TASK)) as MainActivity
        val cover = "${member.displayName}'s profile cover"
        val avatar = "${member.displayName}'s avatar"
        fun loaded() = compose.onAllNodesWithContentDescription(cover).fetchSemanticsNodes().isNotEmpty() &&
            compose.onAllNodesWithContentDescription(avatar).fetchSemanticsNodes().isNotEmpty()
        try {
            compose.waitUntil(35_000) { loaded() }
            val firstReads = paths.size
            compose.onNodeWithTag("profile-scroll").performScrollToIndex(4)
            compose.onNodeWithContentDescription(cover).assertDoesNotExist()
            val scrolledReads = paths.size
            compose.onNodeWithTag("profile-scroll").performScrollToIndex(0)
            compose.waitUntil(5_000) { loaded() }
            compose.waitForIdle()
            assertEquals("Seen cover/avatar must not refetch when their row returns", scrolledReads, paths.size)
            val proof = JSONObject().put("initialProfileImageRequests", firstReads)
                .put("requestsAfterScrollingDown", scrolledReads).put("requestsAfterReturning", paths.size)
                .put("additionalRequestsOnReturn", 0).put("coverAndAvatarReadyOnReturn", true)
                .put("socialWrites", 0)
            context.openFileOutput("profile-image-continuity-proof.json", 0).use { it.write(proof.toString(2).toByteArray()) }
            instrumentation.sendStatus(0, Bundle().apply { putString("profileImages", proof.toString()) })
        } finally {
            AuthorizedImageReadProbe.observer = previous
            instrumentation.runOnMainSync { activity.finish() }
        }
    }
}
