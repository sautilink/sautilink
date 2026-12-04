package com.sautilink.nativeapp.feature.home

import androidx.compose.runtime.*
import androidx.compose.ui.test.*
import androidx.compose.ui.test.junit4.createComposeRule
import com.sautilink.nativeapp.ui.theme.SautiTheme
import org.junit.Assert.assertEquals
import org.junit.Rule
import org.junit.Test

class CommentEditPresentationTest {
    @get:Rule val compose = createComposeRule()
    private val sample = NativePostComment("comment", "Author", "author", "Original comment",
        "2026-12-04T00:00:00Z", "owner", 3, false, "standard")

    @Test fun editIsOfferedOnce_andEditedCommentRetainsDelete() {
        var comment by mutableStateOf(sample)
        var edits = 0
        compose.setContent { SautiTheme { PostCommentContent(null, comment,
            onEdit = { edits++ }, onDelete = {}) } }
        compose.onNodeWithContentDescription("Comment options").performClick()
        compose.onNodeWithText("Edit comment").performClick()
        assertEquals(1, edits)
        compose.runOnIdle { comment = sample.copy(body = "Updated", editCount = 1) }
        compose.onNodeWithText("Edited").assertIsDisplayed()
        compose.onNodeWithContentDescription("Comment options").performClick()
        compose.onNodeWithText("Edit comment").assertDoesNotExist()
        compose.onNodeWithText("Delete your comment").assertIsDisplayed()
    }

    @Test fun anotherAuthorsCommentHasNoEditMenu() {
        compose.setContent { SautiTheme { PostCommentContent(null, sample) } }
        compose.onNodeWithContentDescription("Comment options").assertDoesNotExist()
    }

    @Test fun unchangedDraftCannotSpendAnEdit_andSaveUsesNewText() {
        var saved = ""
        compose.setContent { SautiTheme { CommentEditDialog(sample, false, null,
            onSave = { saved = it }, onDismiss = {}) } }
        compose.onNodeWithText("Save changes").assertIsNotEnabled()
        compose.onNode(hasSetTextAction()).performTextReplacement("Updated comment")
        compose.onNodeWithText("Save changes").assertIsEnabled().performClick()
        assertEquals("Updated comment", saved)
    }
}
