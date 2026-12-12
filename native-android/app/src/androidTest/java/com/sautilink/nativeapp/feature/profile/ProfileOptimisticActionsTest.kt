package com.sautilink.nativeapp.feature.profile

import androidx.compose.material3.MaterialTheme
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.ui.test.*
import androidx.compose.ui.test.junit4.createComposeRule
import androidx.test.platform.app.InstrumentationRegistry
import com.sautilink.nativeapp.SautiLinkApplication
import com.sautilink.nativeapp.feature.videos.*
import kotlinx.coroutines.*
import org.junit.Assert.*
import org.junit.Assume.assumeTrue
import org.junit.Rule
import org.junit.Test
import java.io.IOException

class ProfileOptimisticActionsTest {
    @get:Rule val compose = createComposeRule()
    @Test fun actualProfileCardRespondsBeforeWritesFinish_andSharesStateWithOtherSurfaces() = runBlocking<Unit> {
        assumeTrue(InstrumentationRegistry.getArguments().getString("profile_optimistic_actions") == "true")
        val context = InstrumentationRegistry.getInstrumentation().targetContext
        val auth = (context.applicationContext as SautiLinkApplication).productionAuth
        auth.restoreSession()
        assertNotNull("Preview needs its existing signed-in account; no credentials are changed",auth.account)
        val scope = CoroutineScope(SupervisorJob()+Dispatchers.Main.immediate)
        val gate = CompletableDeferred<Unit>()
        val writes = mutableListOf<String>()
        val actions = ShortsReactionController(scope,{true},{_,_->false},{_,kind,_->
            writes += kind; gate.await(); if (kind=="save") throw IOException("Fixture failure")
        })
        val session = NativeShortsSession(auth.account!!.id, actions) {}
        val item = ProfileActivityEntry("fixture-post","fixture-author","fixture.user","Fixture User",
            false,false,"none","Read-only UI fixture","2026-12-12T08:00:00Z",9,2,3,
            false,false,false,false,emptyList())
        try {
            compose.setContent { CompositionLocalProvider(LocalNativeShortsSession provides session) { MaterialTheme {
                ProfileActivityCard(auth,item,false,{}, {}, {}, {_,_->},
                    ShortsFeedContext(emptyList(),emptyMap(),emptyMap(),emptyMap(),emptyMap()))
            } } }
            compose.onNodeWithContentDescription("Like").performClick()
            compose.onNodeWithContentDescription("Like").assertIsSelected()
            compose.onNodeWithText("10").assertExists()
            compose.onNodeWithContentDescription("Repost").performClick()
            compose.onNodeWithContentDescription("Repost").assertIsSelected()
            compose.onNodeWithText("4").assertExists()
            compose.onNodeWithContentDescription("Save post").performClick()
            compose.onNodeWithContentDescription("Remove from saved").assertIsSelected()
            compose.runOnIdle {
                assertTrue(actions.state(item.id,"like")!!.pending)
                assertTrue(actions.state(item.id,"repost")!!.pending)
                assertTrue(actions.state(item.id,"save")!!.pending)
                assertEquals("Different actions need independent writes",3,writes.size)
                // A delayed profile response must not erase an action performed elsewhere.
                actions.acceptRead(item.id,"like",false,9,0)
                assertEquals(true,actions.state(item.id,"like")!!.desired)
                gate.complete(Unit)
            }
            compose.waitUntil(5000) { actions.state(item.id,"save")?.pending == false }
            compose.onNodeWithContentDescription("Save post").assertIsNotSelected()
            compose.onNodeWithContentDescription("Like").assertIsSelected()
            compose.onNodeWithText("10").assertExists()
            compose.onNodeWithText("Could not confirm this action. Tap again to check its status.").assertExists()
        } finally { scope.cancel(); compose.runOnIdle { session.close() } }
    }
}
