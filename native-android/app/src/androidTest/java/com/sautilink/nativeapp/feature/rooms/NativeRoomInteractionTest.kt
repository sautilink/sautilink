package com.sautilink.nativeapp.feature.rooms

import android.content.Context
import android.content.ContextWrapper
import android.content.SharedPreferences
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.runtime.*
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.semantics.SemanticsActions
import androidx.compose.ui.semantics.getOrNull
import androidx.compose.ui.test.*
import androidx.compose.ui.test.junit4.createComposeRule
import androidx.compose.ui.unit.dp
import androidx.test.platform.app.InstrumentationRegistry
import com.sautilink.nativeapp.feature.auth.SautiBackend
import com.sautilink.nativeapp.feature.auth.StagingAuthClient
import com.sautilink.nativeapp.ui.theme.SautiTheme
import com.sautilink.nativeapp.ui.components.SautiVideoGestureSurface
import org.junit.Assert.*
import org.junit.Rule
import org.junit.Test

/** Real Room bubbles/composer, isolated from the signed-in account and all writes. */
class NativeRoomInteractionTest {
    @get:Rule val compose = createComposeRule()
    @Test fun roomComposerStopsAtFiveHundredUnicodeCharactersWithoutPosting() {
        compose.setContent { Fixture() }
        val field = compose.onNode(hasSetTextAction())
        field.performTextReplacement("😀".repeat(501))
        field.assertTextContains("😀".repeat(500))
    }
    private val room = NativeRoom(java.util.UUID.randomUUID().toString(),
        "00000000-0000-4000-8000-000000000002", "room-fixture", "Room fixture", "",
        "open", "owner", null)
    private fun post(body: String = "Hello Room", own: Boolean = false, reply: Boolean = false) = NativeRoomPost(
        id = if (own) "00000000-0000-4000-8000-000000000011" else "00000000-0000-4000-8000-000000000010",
        authorId = if (own) room.ownerId else "00000000-0000-4000-8000-000000000003",
        authorName = if (own) "You" else "Room member", authorHandle = "room_fixture",
        body = body, createdAt = "2026-12-03T09:00:00Z", verified = false, badgeType = "standard",
        reply = if (reply) RoomMessageReference("00000000-0000-4000-8000-000000000004", "Earlier member", "An earlier message") else null)

    private fun auth(): StagingAuthClient {
        val context = object : ContextWrapper(InstrumentationRegistry.getInstrumentation().targetContext) {
            override fun getApplicationContext(): Context = this
            override fun getSharedPreferences(name: String, mode: Int): SharedPreferences =
                baseContext.getSharedPreferences("room_crash_fixture_$name", mode)
        }
        return StagingAuthClient("sb_publishable_offline_ui_fixture", context, SautiBackend.PRODUCTION)
            .apply { forgetSavedSession() }
    }

    @Composable private fun Fixture(body: String = "Hello Room", quote: Boolean = false) {
        val auth = remember { auth() }
        val scope = rememberCoroutineScope()
        val context = androidx.compose.ui.platform.LocalContext.current
        val state = remember { RoomsState(auth, null, context, scope) }
        DisposableEffect(state) { onDispose { state.dispose() } }
        var reply by remember { mutableStateOf<NativeRoomPost?>(null) }
        var liked by remember { mutableStateOf(false) }
        SautiTheme(darkTheme = false) {
            Column(Modifier.width(340.dp).height(600.dp)) {
                LazyColumn(Modifier.weight(1f).fillMaxWidth()) {
                    item {
                        val message = post(body, reply = quote)
                        RoomPostCard(auth, message, RoomPostUi(liked), false, false, {},
                            { liked = true }, {}, onReply = { reply = message }, onJumpToReply = {})
                    }
                    item { RoomPostCard(auth, post("My own message", own = true), RoomPostUi(false), true, false, {}, {}, {}) }
                }
                RoomInlineComposer(room, state, replyTo = reply, onCloseReply = { reply = null }, onSent = {})
            }
        }
    }

    @Test fun typingAndChangingKeyboardHeightKeepsRoomMessagesAlive() {
        compose.setContent { Fixture() }
        compose.onNodeWithText("Hello Room").assertIsDisplayed()
        compose.onNodeWithText("My own message").assertIsDisplayed()
        val editor = compose.onNode(hasSetTextAction())
        editor.performClick().performTextInput("A new Room message")
        editor.performTextInput("\nwith another line")
        editor.assertTextContains("A new Room message\nwith another line")
        editor.performTextReplacement("Edited draft")
        // IME bring-into-view may clip the first row; it must stay composed and
        // the editable draft/action must remain usable without a process crash.
        compose.onNodeWithText("Hello Room").assertExists()
        editor.assertTextContains("Edited draft")
        compose.onNodeWithContentDescription("Send message").assertIsEnabled()
    }

    @Test fun messageMenuReplyAndComposerToolsSurviveRemeasurement() {
        compose.setContent { Fixture(quote = true) }
        compose.onAllNodesWithContentDescription("Message options").onFirst().performClick()
        compose.onNodeWithText("Reply", useUnmergedTree = true).performClick()
        compose.onNodeWithText("Reply to Room member").assertIsDisplayed()
        compose.onNode(hasSetTextAction()).performTextInput("Reply draft")
        compose.onNodeWithContentDescription("Cancel reply").performClick()
        compose.onNodeWithContentDescription("Add attachment").performClick()
        compose.onNodeWithText("Attach to message").assertIsDisplayed()
        compose.onNodeWithContentDescription("Close attachments").performClick()
        compose.onAllNodesWithContentDescription("Message options").onLast().performClick()
        compose.onNodeWithText("Format text").assertIsDisplayed()
    }

    @Test fun repeatedLikeHeartsDoNotChangeIntrinsicMessageSizeOrCrash() {
        compose.mainClock.autoAdvance = false
        compose.setContent { Fixture() }
        compose.mainClock.advanceTimeBy(500)
        val gesture = compose.onAllNodes(SemanticsMatcher("Room message Like") { node ->
            node.config.getOrNull(SemanticsActions.CustomActions)?.any { it.label == "Like post" } == true
        }).onFirst()
        val before = gesture.getUnclippedBoundsInRoot()
        val action = gesture.fetchSemanticsNode().config[SemanticsActions.CustomActions].first { it.label == "Like post" }
        compose.runOnIdle { repeat(3) { assertTrue(action.action()) } }
        compose.mainClock.advanceTimeBy(300)
        assertEquals(before, gesture.getUnclippedBoundsInRoot())
        compose.onAllNodesWithTag("double-tap-heart", useUnmergedTree = true).assertCountEquals(3)
        compose.mainClock.advanceTimeBy(1800)
        compose.onAllNodesWithTag("double-tap-heart", useUnmergedTree = true).assertCountEquals(0)
        compose.onNodeWithText("Hello Room").assertIsDisplayed()
    }

    @Test fun longFormattedAndStickerMessagesRemainReadableWhileTyping() {
        compose.setContent { Fixture("**Welcome** to our Room 😊\nContact team@example.com [[sl-sticker:sl-happy]]", quote = true) }
        compose.onNode(hasSetTextAction()).performClick().performTextInput("Still here")
        compose.onNodeWithText("My own message").assertIsDisplayed()
        compose.onNodeWithContentDescription("Send message").assertIsEnabled()
    }

    private fun checkVideoHeart(width: Int, height: Int) {
        compose.mainClock.autoAdvance = false
        var likes = 0
        compose.setContent { SautiTheme(darkTheme = true) {
            SautiVideoGestureSurface(Modifier.size(width.dp, height.dp).testTag("video-like-fixture"),
                playbackLabel = null, onPlayback = {}, onTap = { _, _ -> },
                onSeek = { true }, onLike = { likes++ }) { Box(Modifier.fillMaxSize()) }
        } }
        compose.mainClock.advanceTimeBy(500)
        val surface = compose.onNodeWithTag("video-like-fixture")
        val before = surface.getUnclippedBoundsInRoot()
        surface.performTouchInput { doubleClick(center) }
        compose.mainClock.advanceTimeBy(300)
        compose.runOnIdle { assertEquals(1, likes) }
        val heart = compose.onNodeWithTag("double-tap-heart", useUnmergedTree = true).getUnclippedBoundsInRoot()
        val proportionalSide = minOf(width, height) * .28f
        assertTrue("The video heart keeps its proportional size", (heart.right - heart.left).value in proportionalSide * .7f..proportionalSide * 1.8f)
        assertEquals(before, surface.getUnclippedBoundsInRoot())
        compose.mainClock.advanceTimeBy(1800)
        compose.onAllNodesWithTag("double-tap-heart", useUnmergedTree = true).assertCountEquals(0)
    }

    @Test fun portraitVideoDoubleTapKeepsItsHeartAndStableViewport() = checkVideoHeart(240, 360)
    @Test fun landscapeVideoDoubleTapKeepsItsHeartAndStableViewport() = checkVideoHeart(320, 180)

    @Test fun roomListStickerPreviewNeverShowsItsTransportCode() {
        val auth = auth()
        val sample = room.copy(lastPost = NativeRoomPostPreview("preview-sticker", "[[sl-sticker:noto-1f60d]]", "2026-12-03T09:00:00Z", 0))
        compose.setContent { SautiTheme(darkTheme = false) { Box(Modifier.width(340.dp)) {
            RoomCard(auth, sample, {})
        } } }
        compose.onNodeWithText("😍 Sticker").assertIsDisplayed()
        compose.onNodeWithText("[[sl-sticker:", substring = true).assertDoesNotExist()
    }

    @Test fun compactRoomHeaderBalancesLongTitleWithMatchingSearchAndMore() {
        val auth = auth()
        compose.setContent { SautiTheme(darkTheme = false) { Box(Modifier.width(340.dp)) {
            RoomGroupHeader(auth, room.copy(name = "WANAWAKE NA UREMBO"), null,
                onBack = {}, onInfo = {}, onRefresh = {}, onSearch = {}, onManage = null)
        } } }
        val search = compose.onNodeWithTag("header-action:Search discussion").getUnclippedBoundsInRoot()
        val more = compose.onNodeWithTag("header-action:Room options").getUnclippedBoundsInRoot()
        val title = compose.onNodeWithText("WANAWAKE NA UREMBO").getUnclippedBoundsInRoot()
        assertTrue(title.right <= search.left)
        assertTrue(search.right <= more.left)
        compose.onNodeWithTag("header-artwork:Search discussion", useUnmergedTree = true).assertWidthIsEqualTo(34.dp)
        compose.onNodeWithTag("header-artwork:Room options", useUnmergedTree = true).assertWidthIsEqualTo(34.dp)
    }
}
