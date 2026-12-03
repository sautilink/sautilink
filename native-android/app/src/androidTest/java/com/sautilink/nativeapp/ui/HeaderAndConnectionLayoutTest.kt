package com.sautilink.nativeapp.ui

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.*
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.rounded.ArrowBack
import androidx.compose.material.icons.rounded.MoreHoriz
import androidx.compose.material.icons.rounded.Search
import androidx.compose.runtime.*
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.toPixelMap
import androidx.compose.ui.test.*
import androidx.compose.ui.test.junit4.createComposeRule
import androidx.compose.ui.unit.dp
import com.sautilink.nativeapp.ui.components.*
import com.sautilink.nativeapp.feature.videos.ShortsCircleButton
import com.sautilink.nativeapp.ui.theme.SautiTheme
import org.junit.Assert.*
import org.junit.Rule
import org.junit.Test

class HeaderAndConnectionLayoutTest {
    @get:Rule val compose = createComposeRule()

    @Test fun compactActionsMatchAndKeepTouchTargetsWhileShortsKeepsItsSize() {
        val clicks = mutableListOf<String>()
        compose.setContent { SautiTheme(darkTheme = false) {
            Column(Modifier.background(Color.White)) {
                Row {
                    SautiHeaderAction(Icons.Rounded.ArrowBack, "Back", { clicks += "back" })
                    SautiHeaderAction(Icons.Rounded.Search, "Search", { clicks += "search" })
                    SautiHeaderAction(Icons.Rounded.MoreHoriz, "More", { clicks += "more" })
                }
                ShortsCircleButton(Icons.Rounded.MoreHoriz, "Shorts more", {})
            }
        } }
        for (name in listOf("Back", "Search", "More")) {
            compose.onNodeWithTag("header-action:$name").assertWidthIsEqualTo(48.dp).assertHeightIsEqualTo(48.dp)
            compose.onNodeWithTag("header-artwork:$name", useUnmergedTree = true)
                .assertWidthIsEqualTo(34.dp).assertHeightIsEqualTo(34.dp)
        }
        val search = compose.onNodeWithTag("header-artwork:Search", useUnmergedTree = true).captureToImage().toPixelMap()
        val more = compose.onNodeWithTag("header-artwork:More", useUnmergedTree = true).captureToImage().toPixelMap()
        assertEquals(search[search.width / 2, 4].red, more[more.width / 2, 4].red, .02f)
        compose.onNodeWithTag("header-artwork:Shorts more", useUnmergedTree = true)
            .assertWidthIsEqualTo(48.dp).assertHeightIsEqualTo(48.dp)
        listOf("Back", "Search", "More").forEach { compose.onNodeWithContentDescription(it).performClick() }
        assertEquals(listOf("back", "search", "more"), clicks)
    }

    @Test fun offlineRecoveryHasAnIllustrationAndRetryWithoutAccountExitActions() {
        var online by mutableStateOf(false)
        var retried = 0
        compose.setContent { SautiTheme(darkTheme = false) {
            SautiConnectionState(online, { retried++ }, Modifier.width(320.dp))
        } }
        compose.onNodeWithText("You're offline").assertIsDisplayed()
        compose.onNodeWithText("😕").assertIsDisplayed()
        compose.onNodeWithText("Sign out", substring = true, ignoreCase = true).assertDoesNotExist()
        compose.onNodeWithText("Try again").performClick()
        compose.runOnIdle { assertEquals(1, retried); online = true }
        compose.onNodeWithText("We're having trouble connecting").assertIsDisplayed()
    }
}
