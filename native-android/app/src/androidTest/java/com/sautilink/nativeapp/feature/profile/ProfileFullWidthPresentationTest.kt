package com.sautilink.nativeapp.feature.profile

import android.content.Context
import android.content.ContextWrapper
import android.content.SharedPreferences
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.*
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.rounded.ArrowBack
import androidx.compose.material.icons.rounded.MoreHoriz
import androidx.compose.material3.MaterialTheme
import androidx.compose.runtime.*
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.asAndroidBitmap
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.test.*
import androidx.compose.ui.test.junit4.createComposeRule
import androidx.compose.ui.unit.dp
import androidx.test.platform.app.InstrumentationRegistry
import com.sautilink.nativeapp.feature.auth.SautiBackend
import com.sautilink.nativeapp.feature.auth.StagingAuthClient
import com.sautilink.nativeapp.feature.home.FeedMedia
import com.sautilink.nativeapp.feature.videos.ShortsFeedContext
import com.sautilink.nativeapp.ui.components.SautiHeaderAction
import com.sautilink.nativeapp.ui.theme.SautiTheme
import org.junit.Assert.*
import org.junit.Rule
import org.junit.Test

class ProfileFullWidthPresentationTest {
    @get:Rule val compose = createComposeRule()

    @Test fun fullWidthCoverKeepsThreeByOneAndItsControlsStayOnThePhotograph() {
        var back = 0; var more = 0
        compose.setContent { SautiTheme(darkTheme = false) {
            Box(Modifier.width(320.dp).testTag("frame")) {
                ProfileCoverHeader(cover = { Box(Modifier.matchParentSize().background(Color.Blue)) },
                    avatar = { Box(Modifier.size(86.dp).testTag("avatar")) },
                    back = { SautiHeaderAction(Icons.AutoMirrored.Rounded.ArrowBack, "Back", { back++ }) },
                    more = { SautiHeaderAction(Icons.Rounded.MoreHoriz, "More", { more++ }) })
            }
        } }
        val frame = compose.onNodeWithTag("frame").getUnclippedBoundsInRoot()
        val cover = compose.onNodeWithTag("profile-cover").getUnclippedBoundsInRoot()
        assertEquals(frame.left.value, cover.left.value, .1f)
        assertEquals(frame.right.value, cover.right.value, .1f)
        assertEquals(320f / 3f, (cover.bottom - cover.top).value, .5f)
        listOf("Back", "More").forEach { label ->
            val bounds = compose.onNodeWithContentDescription(label).getUnclippedBoundsInRoot()
            assertEquals(48f, (bounds.right - bounds.left).value, .5f)
            assertEquals(48f, (bounds.bottom - bounds.top).value, .5f)
            assertTrue(bounds.top >= cover.top && bounds.bottom <= cover.bottom)
            compose.onNodeWithContentDescription(label).performClick()
        }
        val avatar = compose.onNodeWithTag("avatar").getUnclippedBoundsInRoot()
        assertTrue(avatar.top < cover.bottom && avatar.bottom > cover.bottom)
        compose.runOnIdle { assertEquals(1, back); assertEquals(1, more) }
    }

    @Test fun lightCanvasIsWhiteAndDarkCanvasRemainsDark() {
        var dark by mutableStateOf(false)
        compose.setContent { SautiTheme(darkTheme = dark) {
            Box(Modifier.size(80.dp).background(MaterialTheme.colorScheme.background).testTag("canvas"))
        } }
        fun pixel() = compose.onNodeWithTag("canvas").captureToImage().asAndroidBitmap().getPixel(10, 10)
        assertEquals(android.graphics.Color.WHITE, pixel())
        compose.runOnIdle { dark = true }
        val value = pixel()
        assertTrue(android.graphics.Color.red(value) < 40 && android.graphics.Color.green(value) < 40)
    }

    @Test fun coverExportMatchesTheThreeByOneCropWithoutStretchingAndAvatarStaysSquare() {
        val source = android.graphics.Bitmap.createBitmap(1500, 1500, android.graphics.Bitmap.Config.ARGB_8888)
        try {
            val crop = profileCropSourceRect(source, "header", 1f, 0f, 0f)
            assertEquals(1500, crop.width()); assertEquals(500, crop.height())
            assertEquals(500, crop.top)
            val encoded = croppedProfileJpeg(source, "header", 1f, 0f, 0f)
            val bounds = android.graphics.BitmapFactory.Options().apply { inJustDecodeBounds = true }
            android.graphics.BitmapFactory.decodeByteArray(encoded, 0, encoded.size, bounds)
            assertEquals(1500, bounds.outWidth); assertEquals(500, bounds.outHeight)
            val avatar = profileCropSourceRect(source, "avatar", 1f, 0f, 0f)
            assertEquals(avatar.width(), avatar.height())
        } finally { source.recycle() }
    }

    @Test fun ownAndViewerLoadingHeadersDoNotFlashMyProfileOrProfileTitles() {
        val auth = auth()
        var handle by mutableStateOf<String?>(null)
        compose.setContent { SautiTheme(darkTheme = false) {
            NativeProfileScreen(auth, username = handle, onBack = {}, onSignIn = {})
        } }
        compose.onNodeWithText("My Profile").assertDoesNotExist()
        compose.onNodeWithText("Profile").assertDoesNotExist()
        compose.onNodeWithContentDescription("Back").assertExists()
        compose.runOnIdle { handle = "sampleuser" }
        compose.onNodeWithText("My Profile").assertDoesNotExist()
        compose.onNodeWithText("Profile").assertDoesNotExist()
        compose.onNodeWithContentDescription("Back").assertExists()
    }

    private fun auth(): StagingAuthClient {
        val context = object : ContextWrapper(InstrumentationRegistry.getInstrumentation().targetContext) {
            override fun getApplicationContext(): Context = this
            override fun getSharedPreferences(name: String, mode: Int): SharedPreferences =
                baseContext.getSharedPreferences("profile_layout_fixture_$name", mode)
        }
        return StagingAuthClient("sb_publishable_offline_ui_fixture", context, SautiBackend.PRODUCTION).apply { forgetSavedSession() }
    }
    private fun card(kind: String, width: Int, height: Int) {
        val media = FeedMedia("00000000-0000-4000-8000-000000000099", kind, 0, width, height, 6000)
        val item = ProfileActivityEntry("post-id", "author-id", "member", "Member", false, false,
            "", "Caption above media", "2026-12-03T00:00:00Z", 0, 0, 0, false, false, false, false, listOf(media))
        val auth = auth()
        compose.setContent { SautiTheme(darkTheme = false) {
            Box(Modifier.width(320.dp).testTag("frame")) {
                ProfileActivityCard(auth, item, false, {}, {}, {}, { _, _ -> },
                    ShortsFeedContext(listOf(profileActivityFeedPost(item)), emptyMap(), emptyMap(), emptyMap(), emptyMap()))
            }
        } }
        val frame = compose.onNodeWithTag("frame").getUnclippedBoundsInRoot()
        val attachment = compose.onNodeWithTag("post-media:${media.id}").getUnclippedBoundsInRoot()
        assertEquals(frame.left.value, attachment.left.value, .5f)
        assertEquals(frame.right.value, attachment.right.value, .5f)
        val caption = compose.onNodeWithText(item.body).getUnclippedBoundsInRoot()
        assertTrue("Caption must stay above the media", caption.bottom <= attachment.top)
        if (kind == "video") assertEquals(480f, (attachment.bottom - attachment.top).value, .5f)
    }
    @Test fun profileVideoUsesHomesFullWidthTwoByThreeFrameAndCaptionOrder() = card("video", 1080, 1920)
    @Test fun profilePhotoReachesBothScreenEdgesAndKeepsCaptionAboveIt() = card("image", 1080, 1080)
}
