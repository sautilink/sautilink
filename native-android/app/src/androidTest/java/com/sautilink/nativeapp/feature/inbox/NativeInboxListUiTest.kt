package com.sautilink.nativeapp.feature.inbox

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.*
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.rounded.*
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.asAndroidBitmap
import androidx.compose.ui.graphics.toPixelMap
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.semantics.SemanticsActions
import androidx.compose.ui.test.*
import androidx.compose.ui.test.junit4.createComposeRule
import androidx.compose.ui.text.TextLayoutResult
import androidx.compose.ui.unit.Density
import androidx.compose.ui.unit.dp
import androidx.test.platform.app.InstrumentationRegistry
import com.sautilink.nativeapp.ui.components.SautiHeaderAction
import com.sautilink.nativeapp.ui.theme.SautiCategoryHeaderFont
import com.sautilink.nativeapp.ui.theme.SautiTheme
import org.junit.Assert.*
import org.junit.Rule
import org.junit.Test
import java.io.File
import java.time.OffsetDateTime

class NativeInboxListUiTest {
    @get:Rule val compose = createComposeRule()
    private fun screenshot(name: String) {
        val file = File(InstrumentationRegistry.getInstrumentation().targetContext.filesDir, "$name.png")
        file.outputStream().use { compose.onNodeWithTag("chat-list-ui").captureToImage().asAndroidBitmap()
            .compress(android.graphics.Bitmap.CompressFormat.PNG, 100, it) }
    }

    @Test fun chatRowsShowTwoLinesTimeAndBadgeWithoutSeparateUsernameInBothThemes() {
        var dark by mutableStateOf(false)
        var opens = 0
        var unread by mutableStateOf(false)
        val preview = "This is a longer message preview that should wrap neatly to two lines without touching the unread count."
        val sent = OffsetDateTime.now().minusMinutes(8).toString()
        val items = listOf(
            NativeConversation("one", "peer1", "maya", "Maya Townsend", preview, sent, 4, false, true, "standard"),
            NativeConversation("two", "peer2", "jonathan", "Jonathan Miller", "Sticker", sent, 0, true, false, "standard"),
            NativeConversation("three", "peer3", "cristian", "Cristian Alves", "Dinner soon?", sent, 0, false, false, "standard"))
        compose.setContent { SautiTheme(darkTheme = dark) {
            Column(Modifier.fillMaxSize().background(MaterialTheme.colorScheme.background).testTag("chat-list-ui")) {
                Row(Modifier.fillMaxWidth().padding(start = 18.dp), verticalAlignment = androidx.compose.ui.Alignment.CenterVertically) {
                    Text("Chats", Modifier.weight(1f), fontFamily = SautiCategoryHeaderFont, style = MaterialTheme.typography.titleLarge)
                    SautiHeaderAction(Icons.Rounded.Settings, "Chat settings", {})
                    SautiHeaderAction(Icons.Rounded.Edit, "New message", {})
                }
                NativeInboxFilters(unread, { unread = it })
                items.filter { !unread || it.unread > 0 }.forEach { item ->
                    NativeInboxConversationRow(item, { opens++ })
                    HorizontalDivider(Modifier.padding(start = 76.dp), thickness = .5.dp)
                }
            }
        } }
        for (theme in listOf(false, true)) {
            compose.runOnIdle { dark = theme }
            compose.onNodeWithText("@maya").assertDoesNotExist()
            compose.onNodeWithText("@jonathan").assertDoesNotExist()
            compose.onNodeWithContentDescription("Verified account").assertIsDisplayed()
                .assertWidthIsEqualTo(14.dp).assertHeightIsEqualTo(14.dp)
            compose.onNodeWithText("4").assertIsDisplayed()
            val layouts = mutableListOf<TextLayoutResult>()
            compose.onNodeWithText(preview, useUnmergedTree = true)
                .performSemanticsAction(SemanticsActions.GetTextLayoutResult) { it(layouts) }
            assertEquals(2, layouts.single().lineCount)
            screenshot(if (theme) "inbox-list-dark" else "inbox-list-light")
        }
        compose.onNodeWithText("Unread").performClick()
        compose.onNodeWithText("Jonathan Miller").assertDoesNotExist()
        compose.onNodeWithText("Maya Townsend").assertIsDisplayed()
        // The badge has its own touch target. Tap the avatar side of the conversation row.
        compose.onNode(hasClickAction() and hasAnyDescendant(hasText("Maya Townsend")), useUnmergedTree = true)
            .performTouchInput { click(androidx.compose.ui.geometry.Offset(24.dp.toPx(), center.y)) }
        compose.runOnIdle { assertEquals(1, opens) }
        compose.onNodeWithText("All").performClick()
        compose.onNodeWithText("Jonathan Miller").assertIsDisplayed()
    }

    @Test fun compactFiltersAndLongNameStayAccessibleWithLargeFonts() {
        var unread by mutableStateOf(false)
        val item = NativeConversation("one", "peer", "hiddenhandle", "A very long SautiLinker display name", "Hello there", "", 99, false, true, "team")
        compose.setContent { SautiTheme(darkTheme = false) {
            val density = LocalDensity.current
            CompositionLocalProvider(LocalDensity provides Density(density.density, 1.5f)) {
                Column(Modifier.width(320.dp).background(MaterialTheme.colorScheme.background).testTag("chat-list-ui")) {
                    NativeInboxFilters(unread, { unread = it })
                    NativeInboxConversationRow(item, {})
                }
            }
        } }
        compose.onNodeWithText("Unread").assertIsDisplayed().performClick()
        compose.runOnIdle { assertTrue(unread) }
        compose.onNodeWithContentDescription("Verified brand or entity profile").assertIsDisplayed()
        compose.onNodeWithText("@hiddenhandle").assertDoesNotExist()
        compose.onNodeWithText("99").assertIsDisplayed()
        screenshot("inbox-list-large-text")
    }

    @Test fun headerActionsArePlainButProfileAndShortsOverlaysKeepTheirCircles() {
        var dark by mutableStateOf(false)
        var background = androidx.compose.ui.graphics.Color.White
        var clicks = 0
        compose.setContent { SautiTheme(darkTheme = dark) {
            background = MaterialTheme.colorScheme.background
            Column(Modifier.background(background).testTag("chat-list-ui")) {
                SautiHeaderAction(Icons.Rounded.Settings, "Plain", { clicks++ })
                SautiHeaderAction(Icons.Rounded.MoreHoriz, "Profile", {}, overlay = true)
                SautiHeaderAction(Icons.Rounded.MoreHoriz, "Shorts", {}, large = true)
            }
        } }
        for (theme in listOf(false, true)) {
            compose.runOnIdle { dark = theme }
            val plain = compose.onNodeWithTag("header-artwork:Plain", useUnmergedTree = true).captureToImage().toPixelMap()
            val profile = compose.onNodeWithTag("header-artwork:Profile", useUnmergedTree = true).captureToImage().toPixelMap()
            assertEquals(background.red, plain[plain.width / 2, 4].red, .02f)
            assertTrue(profile[profile.width / 2, 4].red < plain[plain.width / 2, 4].red - .02f)
            compose.onNodeWithTag("header-action:Plain").assertWidthIsEqualTo(48.dp).assertHeightIsEqualTo(48.dp)
            compose.onNodeWithTag("header-artwork:Shorts", useUnmergedTree = true).assertWidthIsEqualTo(48.dp)
        }
        compose.onNodeWithContentDescription("Plain").performClick()
        compose.runOnIdle { assertEquals(1, clicks) }
    }
}
