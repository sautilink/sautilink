package com.sautilink.nativeapp.ui

import androidx.compose.foundation.layout.*
import androidx.compose.runtime.*
import androidx.compose.ui.Modifier
import androidx.compose.ui.focus.FocusRequester
import androidx.compose.ui.test.*
import androidx.compose.ui.test.junit4.createComposeRule
import androidx.compose.ui.text.input.TextFieldValue
import androidx.compose.ui.unit.dp
import com.sautilink.nativeapp.feature.inbox.NativeDmComposer
import com.sautilink.nativeapp.feature.posts.PostComposerTextEditor
import com.sautilink.nativeapp.ui.components.SautiCommentText
import com.sautilink.nativeapp.ui.text.ContentLimits
import com.sautilink.nativeapp.ui.theme.SautiTheme
import org.junit.Assert.*
import org.junit.Rule
import org.junit.Test

class ContentLimitsUiTest {
    @get:Rule val compose = createComposeRule()
    @Test fun dmStopsAtFiveHundredUnicodeCharactersWithoutSplittingEmojiOrSending() {
        var draft by mutableStateOf("")
        var sent = 0
        compose.setContent { SautiTheme(darkTheme = false) {
            Box(Modifier.width(320.dp)) {
                NativeDmComposer(draft, { draft = it }, false, true, {}, {}, {}, { sent++ })
            }
        } }
        compose.onNodeWithTag("dm-composer-field").performTextReplacement("😀".repeat(501))
        compose.runOnIdle {
            assertEquals(500, ContentLimits.count(draft))
            assertEquals("😀".repeat(500), draft)
            assertEquals(0, sent)
        }
    }
    @Test fun postComposerExplainsHashtagQuotaBeforePublishing() {
        var draft by mutableStateOf(TextFieldValue())
        compose.setContent { SautiTheme(darkTheme = true) {
            PostComposerTextEditor(draft, draft.text.length, true, remember { FocusRequester() }) { draft = it }
        } }
        compose.onNode(hasSetTextAction()).performTextReplacement((1..6).joinToString(" ") { "#tag$it" })
        compose.onNodeWithText("Use up to 5 hashtags per post.").assertIsDisplayed()
    }
    @Test fun legacyLongCommentsCollapseAndExpandWithoutChangingTheirLiteralText() {
        val old = "Literal **words**, @member and #topic. ".repeat(20)
        compose.setContent { SautiTheme(darkTheme = false) {
            SautiCommentText(old, Modifier.width(300.dp))
        } }
        val initial = compose.onNodeWithText(old).fetchSemanticsNode().boundsInRoot.height
        compose.onNodeWithText("...see more").performClick()
        assertTrue(compose.onNodeWithText(old, substring = true).fetchSemanticsNode().boundsInRoot.height > initial)
    }
}
