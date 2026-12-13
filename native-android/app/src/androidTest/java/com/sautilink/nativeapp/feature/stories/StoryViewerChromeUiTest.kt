package com.sautilink.nativeapp.feature.stories

import android.graphics.Bitmap
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.shape.CircleShape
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
import com.sautilink.nativeapp.ui.theme.SautiTheme
import org.junit.Assert.*
import org.junit.Rule
import org.junit.Test
import java.io.File

class StoryViewerChromeUiTest {
    @get:Rule val compose = createComposeRule()

    @Test fun storyTimelineExpandsOnlyWhileTouchedAndSeeksWithoutPermanentNumbers() {
        var position by mutableLongStateOf(5_000)
        var target = -1L
        var seeking = false
        compose.setContent { SautiTheme {
            Box(Modifier.fillMaxWidth().background(Color.Black)) {
                StoryViewerTimeline(listOf(.2f), 0, position, 30_000, true,
                    { seeking = it }, { target = it; position = it })
            }
        } }
        compose.onNodeWithTag("story-seek-times").assertDoesNotExist()
        compose.onNodeWithTag("story-video-seek-track", useUnmergedTree = true).assertHeightIsEqualTo(2.dp)
        compose.onNodeWithContentDescription("Video progress").performTouchInput {
            down(androidx.compose.ui.geometry.Offset(width * .2f, height * .2f))
            moveTo(androidx.compose.ui.geometry.Offset(width * .7f, height * .2f), 160)
        }
        compose.mainClock.advanceTimeBy(160)
        compose.onNodeWithTag("story-seek-times").assertIsDisplayed()
        compose.onNodeWithText("0:30").assertIsDisplayed()
        compose.onNodeWithTag("story-video-seek-track", useUnmergedTree = true).assertHeightIsEqualTo(5.dp)
        compose.runOnIdle { assertTrue(seeking) }
        compose.onNodeWithContentDescription("Video progress").performTouchInput { up() }
        compose.mainClock.advanceTimeBy(160)
        compose.onNodeWithTag("story-seek-times").assertDoesNotExist()
        compose.onNodeWithTag("story-video-seek-track", useUnmergedTree = true).assertHeightIsEqualTo(2.dp)
        compose.runOnIdle { assertFalse(seeking); assertTrue(target in 19_000..23_000) }
    }

    @Test fun storyReplyAppearsAsAChatQuoteWithItsTagAndMessage() {
        val body = com.sautilink.nativeapp.feature.inbox.nativeStoryReplyBody(
            "00000000-0000-4000-8000-000000000001", "Nice story 😂")
        compose.setContent { SautiTheme {
            Box(Modifier.width(300.dp).padding(12.dp)) {
                com.sautilink.nativeapp.feature.inbox.NativeDmMessageContent(body, false,
                    MaterialTheme.colorScheme.surface, "07:00", "2026-12-13T04:00:00Z", false,
                    com.sautilink.nativeapp.feature.inbox.NativePeerReceipts(null, null), false)
            }
        } }
        compose.onNodeWithText("Replied to your story").assertIsDisplayed()
        compose.onNodeWithText("Nice story 😂").assertIsDisplayed()
        compose.onNodeWithText("View story").assertIsDisplayed()
        compose.onNodeWithText(body).assertDoesNotExist()
    }

    @Test fun referenceLayoutKeepsMediaAboveReplyBarAndAllActionsWorkInBothThemes() {
        var dark by mutableStateOf(false)
        var draft by mutableStateOf("")
        var following by mutableStateOf<Boolean?>(null)
        var likes = 0; var shares = 0; var sends = 0; var follows = 0; var closes = 0
        compose.setContent { SautiTheme(darkTheme = dark) {
            StoryViewerChrome("sautilink", true, "standard", "21h", listOf(.4f, 0f),
                false, following, false, false, false, "", 0, draft, null,
                { draft = it }, {}, { sends++ }, { follows++ }, { likes++ }, { shares++ }, { closes++ }, {}, {}, {},
                avatar = { Box(Modifier.fillMaxSize().background(MaterialTheme.colorScheme.primary, CircleShape)) },
                media = { Box(Modifier.fillMaxWidth().height(180.dp).align(androidx.compose.ui.Alignment.Center)
                    .background(Color(0xFF8B9EAB)).testTag("fixture-media")) })
        } }
        compose.onNodeWithText("Follow").assertDoesNotExist() // unknown is never presented as not-following
        compose.runOnIdle { following = false }
        compose.onNodeWithText("Follow").performClick()
        for (theme in listOf(false, true)) {
            compose.runOnIdle { dark = theme }
            compose.onNodeWithText("sautilink").assertIsDisplayed()
            compose.onNodeWithText("Message…").assertIsDisplayed()
            val stage = compose.onNodeWithTag("story-stage").getUnclippedBoundsInRoot()
            val field = compose.onNodeWithText("Message…").getUnclippedBoundsInRoot()
            assertTrue(field.top >= stage.bottom)
            File(InstrumentationRegistry.getInstrumentation().targetContext.filesDir,
                if (theme) "story-viewer-dark.png" else "story-viewer-light.png").outputStream().use {
                compose.onNodeWithTag("story-viewer").captureToImage().asAndroidBitmap().compress(Bitmap.CompressFormat.PNG, 100, it)
            }
        }
        compose.onNodeWithContentDescription("Like story").performClick()
        compose.onNodeWithContentDescription("Share story").performClick()
        compose.onNodeWithText("😂").performClick()
        compose.onNode(hasSetTextAction()).assertTextEquals("😂")
        compose.onNodeWithContentDescription("Send story reply").performClick()
        compose.onNodeWithContentDescription("Close story").performClick()
        compose.runOnIdle { assertEquals(listOf(1, 1, 1, 1, 1), listOf(likes, shares, sends, follows, closes)) }
    }

    @Test fun ownersKeepOptionsAndViewersWithoutMessagingThemselves() {
        var options = 0; var viewers = 0
        compose.setContent { SautiTheme {
            StoryViewerChrome("ester", false, "", "2m", listOf(.2f), true, null, false,
                false, false, "Asante", 3, "", null, {}, {}, {}, {}, {}, {}, {}, { options++ }, { viewers++ }, {},
                avatar = {}, media = {})
        } }
        compose.onNodeWithText("Message…").assertDoesNotExist()
        compose.onNodeWithText("Follow").assertDoesNotExist()
        compose.onNodeWithContentDescription("Story options").performClick()
        compose.onNodeWithText("3 viewers").performClick()
        compose.onNodeWithText("Asante").assertIsDisplayed()
        compose.runOnIdle { assertEquals(1, options); assertEquals(1, viewers) }
    }
}
