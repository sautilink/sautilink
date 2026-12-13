package com.sautilink.nativeapp.feature.stories

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.*
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.asAndroidBitmap
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.test.*
import androidx.compose.ui.test.junit4.createComposeRule
import androidx.compose.ui.unit.Density
import androidx.compose.ui.unit.dp
import androidx.test.platform.app.InstrumentationRegistry
import com.sautilink.nativeapp.feature.inbox.NativeInboxFilters
import com.sautilink.nativeapp.ui.components.NativeSearchField
import com.sautilink.nativeapp.ui.theme.SautiCategoryHeaderFont
import com.sautilink.nativeapp.ui.theme.SautiTheme
import org.junit.Assert.*
import org.junit.Rule
import org.junit.Test
import java.io.File

class ChatStoryCirclesUiTest {
    @get:Rule val compose = createComposeRule()
    private fun story(id: String, seen: Boolean = false) = NativeStory(id, "owner", "image", "", "",
        "2027-01-01T00:00:00Z", 0, "", "", "", seen, 0, null)
    private fun group(handle: String, verified: Boolean = false) = NativeStoryGroup(
        NativeStoryAuthor(handle, handle, "Display $handle", verified, "standard", false),
        listOf(story("$handle-old", true), story("$handle-new")))
    private fun screenshot(name: String) {
        File(InstrumentationRegistry.getInstrumentation().targetContext.filesDir, "$name.png").outputStream().use {
            compose.onNodeWithTag("stories-screen").captureToImage().asAndroidBitmap()
                .compress(android.graphics.Bitmap.CompressFormat.PNG, 100, it)
        }
    }

    @Test fun circlesSitAboveSearchWithCompactUsernameBadgesAndWorkingActionsInBothThemes() {
        var dark by mutableStateOf(false)
        var creates = 0
        val opened = mutableListOf<String>()
        val entries = ChatStoryEntries(null, listOf(group("sautilink", true), group("creators", true)))
        compose.setContent { SautiTheme(darkTheme = dark) {
            Column(Modifier.fillMaxSize().background(MaterialTheme.colorScheme.background).testTag("stories-screen")) {
                Text("Chats", Modifier.padding(18.dp), style = MaterialTheme.typography.titleLarge,
                    fontFamily = SautiCategoryHeaderFont)
                ChatStoryCircles(entries, null, false, false, {}, { creates++ }, { opened += it })
                Box(Modifier.testTag("search-location")) {
                    NativeSearchField("", {}, Modifier.fillMaxWidth().padding(horizontal = 18.dp), placeholder = "Search conversations")
                }
                NativeInboxFilters(false, {})
            }
        } }
        for (theme in listOf(false, true)) {
            compose.runOnIdle { dark = theme }
            compose.onNodeWithText("sautilink").assertIsDisplayed()
            compose.onNodeWithText("@sautilink").assertDoesNotExist()
            compose.onNodeWithText("Display sautilink").assertDoesNotExist()
            compose.onNodeWithTag("story-ring:sautilink", useUnmergedTree = true).assertWidthIsEqualTo(84.dp)
            compose.onNodeWithTag("chat-story-badge:sautilink", useUnmergedTree = true)
                .assertWidthIsEqualTo(10.dp).assertHeightIsEqualTo(10.dp)
            val rail = compose.onNodeWithTag("chat-stories").getUnclippedBoundsInRoot()
            val search = compose.onNodeWithTag("search-location").getUnclippedBoundsInRoot()
            assertTrue(search.top >= rail.bottom)
            screenshot(if (theme) "chats-stories-dark" else "chats-stories-light")
        }
        compose.onNodeWithContentDescription("sautilink's stories, 1 unwatched").performClick()
        compose.onNodeWithContentDescription("Add a story").performClick()
        compose.runOnIdle { assertEquals(listOf("sautilink-new"), opened); assertEquals(1, creates) }
    }

    @Test fun ownStoryPortraitOpensOwnStoryWhilePlusStillCreatesAndLargeTextCanScroll() {
        var creates = 0
        val opened = mutableListOf<String>()
        val own = group("owner", true)
        val long = "a_very_long_story_username"
        compose.setContent { SautiTheme(darkTheme = false) {
            val density = LocalDensity.current
            CompositionLocalProvider(LocalDensity provides Density(density.density, 1.5f)) {
                Column(Modifier.width(320.dp).background(MaterialTheme.colorScheme.background).testTag("stories-screen")) {
                    ChatStoryCircles(ChatStoryEntries(own, listOf(group("sautilink", true), group(long, true))),
                        own.author, false, false, {}, { creates++ }, { opened += it })
                }
            }
        } }
        compose.onNodeWithText("What's up?").assertDoesNotExist()
        compose.onNodeWithTag("story-ring:create", useUnmergedTree = true).performTouchInput {
            click(androidx.compose.ui.geometry.Offset(center.x, 20.dp.toPx()))
        }
        compose.onNodeWithContentDescription("Add a story").performClick()
        compose.runOnIdle { assertEquals(listOf("owner-new"), opened); assertEquals(1, creates) }
        compose.onNodeWithTag("chat-stories").performScrollToNode(hasText(long))
        compose.onNodeWithText(long).assertIsDisplayed()
        compose.onNodeWithTag("chat-story-badge:$long", useUnmergedTree = true).assertIsDisplayed()
        screenshot("chats-stories-large-text")
    }

    @Test fun promptDisappearsAndRailContractsForAnActiveStoryThenReturnsWhenRemoved() {
        var own by mutableStateOf<NativeStoryGroup?>(null)
        compose.setContent { SautiTheme {
            Column {
                ChatStoryCircles(ChatStoryEntries(own, listOf(group("creators"))), own?.author,
                    false, false, {}, {}, {})
                Box(Modifier.height(40.dp).fillMaxWidth().testTag("below-stories"))
            }
        } }
        compose.onNodeWithText("What's up?").assertIsDisplayed()
        val before = compose.onNodeWithTag("below-stories").getUnclippedBoundsInRoot().top
        compose.runOnIdle { own = group("owner") }
        compose.waitForIdle()
        compose.onNodeWithText("What's up?").assertDoesNotExist()
        val after = compose.onNodeWithTag("below-stories").getUnclippedBoundsInRoot().top
        assertEquals(24f, (before - after).value, 1f)
        compose.runOnIdle { own = null }
        compose.waitForIdle()
        compose.onNodeWithText("What's up?").assertIsDisplayed()
        assertEquals(before.value, compose.onNodeWithTag("below-stories").getUnclippedBoundsInRoot().top.value, 1f)
    }

    @Test fun loadingAndRetryNeverBlockCreatingAStory() {
        var failed by mutableStateOf(false)
        var creates = 0
        var retries = 0
        compose.setContent { SautiTheme {
            ChatStoryCircles(ChatStoryEntries(null, emptyList()), null, !failed, failed,
                { retries++ }, { creates++ }, {})
        } }
        compose.onNodeWithText("What's up?").assertDoesNotExist()
        compose.onNodeWithTag("story-loading:0").assertIsDisplayed()
        compose.onNodeWithContentDescription("Add a story").performClick()
        compose.runOnIdle { failed = true }
        compose.onNodeWithContentDescription("Retry Stories").performClick()
        compose.onNodeWithContentDescription("Add a story").performClick()
        compose.runOnIdle { assertEquals(2, creates); assertEquals(1, retries) }
    }
}
