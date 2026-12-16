package com.sautilink.nativeapp.feature.stories

import androidx.compose.material3.Text
import androidx.compose.runtime.*
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalUriHandler
import androidx.compose.ui.platform.UriHandler
import androidx.compose.ui.test.*
import androidx.compose.ui.test.junit4.createComposeRule
import com.sautilink.nativeapp.feature.inbox.*
import com.sautilink.nativeapp.ui.theme.SautiTheme
import org.junit.Assert.*
import org.junit.Rule
import org.junit.Test

/** Synthetic Story envelopes and entry chrome; no account/network/social writes. */
class StoryEntryNavigationUiTest {
    @get:Rule val compose = createComposeRule()
    private val id = "00000000-0000-4000-8000-000000000001"

    @Test fun storyReplyQuoteKeepsItsAppearance_andDispatchesTheCanonicalStoryLinkInBothThemes() {
        var dark by mutableStateOf(false)
        var own by mutableStateOf(true)
        var opened: String? = null
        var browserCalls = 0
        compose.setContent { SautiTheme(darkTheme = dark) {
            CompositionLocalProvider(LocalUriHandler provides object : UriHandler {
                override fun openUri(uri: String) {
                    nativeStoryIdFromUrl(uri)?.let { opened = it } ?: run { browserCalls++ }
                }
            }) {
                NativeDmMessageContent(nativeStoryReplyBody(id,"Hello"),own,Color(0xFF0066DD),"09:00",
                    "2026-12-13T09:00:00Z",false,NativePeerReceipts(null,null),false)
            }
        } }
        for (theme in listOf(false,true)) for (outgoing in listOf(true,false)) {
            compose.runOnIdle { dark=theme;own=outgoing;opened=null }
            compose.onNodeWithText(if(outgoing) "Replied to their story" else "Replied to your story").assertIsDisplayed()
            compose.onNodeWithText("View story").performClick()
            compose.onNodeWithText("Hello").assertIsDisplayed()
            compose.runOnIdle { assertEquals(id,opened);assertEquals(0,browserCalls) }
        }
    }
    @Test fun aDirectEntryNeverMountsTheHubWhileWaitingOrOpeningTheViewer() {
        var direct by mutableStateOf(true)
        var waiting by mutableStateOf(true)
        var error by mutableStateOf<String?>(null)
        var dark by mutableStateOf(false)
        var hubMounts = 0
        var closes = 0
        compose.setContent { SautiTheme(darkTheme = dark) {
            StoryEntrySurface(direct,waiting,false,true,error,{closes++},{},{}) {
                SideEffect { hubMounts++ }; Text("Stories hub")
            }
        } }
        compose.onNodeWithTag("story-direct-entry").assertIsDisplayed()
        compose.onNodeWithText("Stories hub").assertDoesNotExist()
        compose.runOnIdle { dark=true;error="This story is no longer available." }
        compose.onNodeWithText("This story is no longer available.").assertIsDisplayed()
        compose.onNodeWithContentDescription("Close story").performClick()
        compose.runOnIdle { assertEquals(1,closes);waiting=false;error=null }
        compose.onNodeWithText("Stories hub").assertDoesNotExist()
        compose.runOnIdle { assertEquals(0,hubMounts);direct=false }
        compose.onNodeWithText("Stories hub").assertIsDisplayed()
    }
}
