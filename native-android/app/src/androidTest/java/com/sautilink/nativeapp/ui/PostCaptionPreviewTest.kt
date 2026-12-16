package com.sautilink.nativeapp.ui

import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.material3.Text
import androidx.compose.runtime.*
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.test.*
import androidx.compose.ui.test.junit4.createComposeRule
import androidx.compose.ui.unit.dp
import com.sautilink.nativeapp.ui.components.SautiPostCaption
import com.sautilink.nativeapp.ui.components.SautiEntityText
import com.sautilink.nativeapp.ui.components.SautiPostGestureSurface
import com.sautilink.nativeapp.ui.theme.SautiTheme
import org.junit.Assert.*
import org.junit.Rule
import org.junit.Test

class PostCaptionPreviewTest {
    @get:Rule val compose = createComposeRule()
    @Test fun longPostExpandsWithinTheFeedAndDoesNotLikeOrOpenMedia() {
        val caption = "Caption yenye maelezo marefu na nafasi ya kusoma zaidi. ".repeat(20)
        var likes = 0
        compose.setContent { SautiTheme(darkTheme = false) {
            LazyColumn(Modifier.width(300.dp).fillMaxHeight().testTag("feed")) {
                item { SautiPostGestureSurface(onLike = { likes++ }) { SautiPostCaption(caption) } }
                item { Text("Next post") }
            }
        } }
        val compact = compose.onNodeWithText(caption).fetchSemanticsNode().boundsInRoot.height
        compose.onNodeWithText("...see more").performTouchInput { click() }
        compose.waitForIdle()
        compose.onNodeWithText("...see more").assertDoesNotExist()
        assertTrue(compose.onNodeWithText(caption, substring = true).fetchSemanticsNode().boundsInRoot.height > compact)
        compose.runOnIdle { assertEquals(0, likes) }
    }
    @Test fun shortCaptionsAndCommentsKeepTheirExistingPresentation() {
        compose.setContent { SautiTheme(darkTheme = true) {
            Column(Modifier.width(300.dp)) {
                SautiPostCaption("Short caption")
                SautiEntityText("A long comment. ".repeat(30))
            }
        } }
        compose.onNodeWithText("Short caption").assertIsDisplayed()
        compose.onNodeWithText("...see more").assertDoesNotExist()
    }
}
