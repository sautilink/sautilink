package com.sautilink.nativeapp.ui

import androidx.compose.foundation.clickable
import androidx.compose.foundation.background
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.toPixelMap
import androidx.compose.foundation.layout.*
import androidx.compose.material3.MaterialTheme
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.geometry.Rect
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.test.*
import androidx.compose.ui.test.junit4.createComposeRule
import com.sautilink.nativeapp.ui.components.*
import com.sautilink.nativeapp.ui.theme.SautiTheme
import org.junit.Assert.*
import org.junit.Rule
import org.junit.Test

class CreationMenuInteractionTest {
    @get:Rule val compose = createComposeRule()

    @Test fun choicesRouteSeparatelyAndOutsideDismissNeverActivatesFeedOrComposer() {
        var expanded by mutableStateOf(false)
        var anchor by mutableStateOf<Rect?>(null)
        var posts = 0
        var stories = 0
        var feedClicks = 0
        compose.setContent { SautiTheme(darkTheme = false) {
            Box(Modifier.fillMaxSize().background(Color.White).clickable { feedClicks++ }) {
                Box(Modifier.align(Alignment.BottomEnd)) {
                    CreatePostFloatingButton({ expanded = !expanded }, expanded, { anchor = it })
                }
                HomeCreationMenu(expanded, anchor, { expanded = false }, { posts++ }, { stories++ })
            }
        } }
        compose.onNodeWithContentDescription("Create a post").performClick()
        compose.onNodeWithText("Create Post").assertIsDisplayed()
        compose.onNodeWithText("Create Story").assertIsDisplayed()
        val outside = compose.onNodeWithTag("creation-menu-outside").captureToImage().toPixelMap()[10,10]
        assertTrue("Opening + must leave the underlying content undimmed", outside.red > .98f && outside.green > .98f && outside.blue > .98f)
        compose.onNodeWithTag("creation-menu-outside").performTouchInput { click(Offset(10f, 10f)) }
        compose.mainClock.advanceTimeBy(350)
        compose.onNodeWithText("Create Post").assertDoesNotExist()
        compose.runOnIdle { assertEquals(0, posts); assertEquals(0, stories); assertEquals(0, feedClicks) }
        compose.onNodeWithContentDescription("Create a post").performClick()
        compose.onNodeWithText("Create Post").performClick()
        compose.mainClock.advanceTimeBy(350)
        compose.runOnIdle { assertEquals(1, posts); assertEquals(0, stories) }
        compose.onNodeWithContentDescription("Create a post").performClick()
        compose.onNodeWithText("Create Story").performClick()
        compose.mainClock.advanceTimeBy(350)
        compose.runOnIdle { assertEquals(1, posts); assertEquals(1, stories); assertEquals(0, feedClicks) }
    }
}
