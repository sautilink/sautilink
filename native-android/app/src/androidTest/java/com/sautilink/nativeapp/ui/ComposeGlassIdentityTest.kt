package com.sautilink.nativeapp.ui

import android.view.View
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.*
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalView
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.test.*
import androidx.compose.ui.test.junit4.createComposeRule
import androidx.compose.ui.unit.dp
import com.sautilink.nativeapp.feature.home.NativePostComment
import com.sautilink.nativeapp.feature.home.PostCommentContent
import com.sautilink.nativeapp.feature.home.FeedAuthorAvatar
import com.sautilink.nativeapp.feature.stories.LocalNativeStoryPresence
import com.sautilink.nativeapp.feature.stories.NativeStoryPresence
import com.sautilink.nativeapp.feature.posts.ComposerChoice
import com.sautilink.nativeapp.ui.components.*
import com.sautilink.nativeapp.ui.theme.SautiTheme
import org.junit.Assert.*
import org.junit.Rule
import org.junit.Test

/** Offline interaction fixtures. These never sign in, publish, invite or mutate a server. */
class ComposeGlassIdentityTest {
    @get:Rule val compose = createComposeRule()

    @Test fun inlineBadgeUsesTheAuthorActionInLightMode() = inlineBadge(false)
    @Test fun inlineBadgeUsesTheAuthorActionInDarkMode() = inlineBadge(true)
    private fun inlineBadge(dark: Boolean) {
        var opens = 0
        compose.setContent { SautiTheme(darkTheme = dark) {
            Row(Modifier.clickable { opens++ }.padding(16.dp)) {
                Text("SautiLink")
                SautiVerificationBadge(true, "standard", "SautiLink")
            }
        } }
        compose.onNodeWithContentDescription("Verified account", useUnmergedTree = true)
            .performTouchInput { click(center) }
        compose.runOnIdle { assertEquals(1, opens) }
        compose.onNodeWithText("Verified profile").assertDoesNotExist()
    }

    @Test fun commentAvatarNameAndBadgeOpenTheSameProfile() {
        val handles = mutableListOf<String>()
        compose.setContent { SautiTheme {
            PostCommentContent(null, NativePostComment("fixture", "Creator", "creator", "Comment",
                "2026-12-20T00:00:00Z", authorId = "creator-id", replyCount = 0,
                verified = true, badgeType = "standard"), onOpenProfile = { handles += it })
        } }
        compose.onNodeWithContentDescription("Creator's profile photo").performClick()
        compose.onNodeWithText("Creator").performClick()
        compose.onNodeWithContentDescription("Verified account").performClick()
        compose.runOnIdle { assertEquals(listOf("creator", "creator", "creator"), handles) }
        compose.onNodeWithText("Verified profile").assertDoesNotExist()
    }

    @Test fun profileBadgeStillExplainsVerification() {
        compose.setContent { SautiTheme {
            SautiVerificationBadge(true, "standard", "Creator", interactive = true)
        } }
        compose.onNodeWithContentDescription("Verified account").performClick()
        compose.onNodeWithText("Verified profile").assertIsDisplayed()
        compose.onNodeWithText("Close").performClick()
        compose.onNodeWithText("Verified profile").assertDoesNotExist()
    }

    @Test fun homeAvatarWithoutStoryOpensProfile() = avatar(false)
    @Test fun homeAvatarWithStoryOpensStoryInsteadOfProfile() = avatar(true)
    private fun avatar(hasStory: Boolean) {
        var profiles = 0
        val stories = mutableListOf<String>()
        compose.setContent { SautiTheme {
            CompositionLocalProvider(LocalNativeStoryPresence provides NativeStoryPresence(
                usernames = if (hasStory) setOf("creator") else emptySet(), open = { stories += it })) {
                FeedAuthorAvatar("creator", "Creator", { profiles++ }) {
                    Box(Modifier.size(44.dp).testTag("avatar")) { Text("C") }
                }
            }
        } }
        compose.onNodeWithTag("avatar", useUnmergedTree = true).performTouchInput { click(center) }
        compose.runOnIdle {
            assertEquals(if (hasStory) 0 else 1, profiles)
            assertEquals(if (hasStory) listOf("creator") else emptyList<String>(), stories)
        }
    }

    @Test fun compactChoiceSelectsAndReleasesItsGlassBackdropInLightMode() = choice(false)
    @Test fun compactChoiceSelectsAndReleasesItsGlassBackdropInDarkMode() = choice(true)
    @Test fun homeMoreStyleKeepsBackdropSharpWhileMenuIsOpen() {
        var open by mutableStateOf(true)
        lateinit var backdrop: View
        compose.setContent { SautiTheme {
            val root = LocalView.current.rootView
            backdrop = root.findViewById<View>(android.R.id.content) ?: root
            Box(Modifier.fillMaxSize()) {
                Text("Feed remains sharp")
                SautiGlassDropdownMenu(open, { open = false }, blurBackdrop = false) {
                    DropdownMenuItem(text = { Text("View profile") }, onClick = { open = false })
                }
            }
        } }
        compose.onNodeWithText("View profile").assertIsDisplayed()
        compose.runOnIdle { assertEquals(0, GlassDialogBackdrop.activeLeases(backdrop)) }
        compose.onNodeWithText("View profile").performClick()
        compose.runOnIdle { assertEquals(0, GlassDialogBackdrop.activeLeases(backdrop)) }
    }
    private fun choice(dark: Boolean) {
        var selected by mutableStateOf("public")
        lateinit var backdrop: View
        compose.setContent { SautiTheme(darkTheme = dark) {
            val root = LocalView.current.rootView
            backdrop = root.findViewById<View>(android.R.id.content) ?: root
            Box(Modifier.fillMaxSize().background(MaterialTheme.colorScheme.background)) {
                ComposerChoice("Audience", if (selected == "public") "Public" else "Followers",
                    listOf("public" to "Public", "followers" to "Followers"), selected,
                    enabled = true, modifier = Modifier.width(180.dp)) { selected = it }
            }
        } }
        compose.onNodeWithContentDescription("Audience: Public").performClick()
        compose.onNodeWithText("Followers").assertIsDisplayed()
        compose.runOnIdle { assertEquals(0, GlassDialogBackdrop.activeLeases(backdrop)) }
        compose.onNodeWithText("Followers").performClick()
        compose.onNodeWithContentDescription("Audience: Followers").assertIsDisplayed()
        compose.runOnIdle { assertEquals("followers", selected); assertEquals(0, GlassDialogBackdrop.activeLeases(backdrop)) }
    }

    @OptIn(ExperimentalMaterial3Api::class)
    @Test fun menuInsideComposerBlursTheSheetAndReleasesOnDismiss() {
        var menu by mutableStateOf(false)
        lateinit var backdrop: View
        compose.setContent { SautiTheme {
            ModalBottomSheet(onDismissRequest = {}, sheetState = rememberModalBottomSheetState(skipPartiallyExpanded = true)) {
                val root = LocalView.current.rootView
                backdrop = root.findViewById<View>(android.R.id.content) ?: root
                Box(Modifier.fillMaxWidth().height(220.dp)) {
                    TextButton(onClick = { menu = true }) { Text("Composer action") }
                    SautiGlassDropdownMenu(menu, { menu = false }) {
                        DropdownMenuItem(text = { Text("Dismiss menu") }, onClick = { menu = false })
                    }
                }
            }
        } }
        compose.onNodeWithText("Composer action").performClick()
        compose.onNodeWithText("Dismiss menu").assertIsDisplayed()
        compose.runOnIdle { assertEquals(1, GlassDialogBackdrop.activeLeases(backdrop)) }
        compose.onNodeWithText("Dismiss menu").performClick()
        compose.runOnIdle { assertEquals(0, GlassDialogBackdrop.activeLeases(backdrop)) }
    }
}
