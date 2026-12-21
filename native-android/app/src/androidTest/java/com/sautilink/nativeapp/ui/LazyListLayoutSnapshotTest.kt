package com.sautilink.nativeapp.ui

import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.*
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.*
import androidx.compose.runtime.snapshots.Snapshot
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.test.*
import androidx.compose.ui.test.junit4.createComposeRule
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.LayoutDirection
import androidx.test.platform.app.InstrumentationRegistry
import com.sautilink.nativeapp.ui.components.snapshotLazyListContent
import org.junit.Assert.*
import org.junit.Rule
import org.junit.Test

/** Forces a commit between the lazy measure scope and policy reading their item providers. */
class LazyListLayoutSnapshotTest {
    @get:Rule val compose = createComposeRule()

    @Test fun initialReadCompletingDuringMeasureKeepsOneCatalogForTheWholePass() {
        val legacy = InstrumentationRegistry.getArguments().getString("reproduce_live_catalog") == "true"
        var sourceRows by mutableStateOf(emptyList<String>())
        var delivered = false
        compose.setContent { MaterialTheme {
            val displayed = List(60) { "post-$it" }
            val sections: LazyListScope.() -> Unit = {
                if (sourceRows.isNotEmpty()) items(displayed, key = { it }) {
                    Text(it, Modifier.height(64.dp))
                }
            }
            val commitDuringPolicy = object : PaddingValues {
                override fun calculateLeftPadding(layoutDirection: LayoutDirection): Dp {
                    if (!delivered) {
                        delivered = true
                        sourceRows = displayed
                        Snapshot.sendApplyNotifications()
                    }
                    return 0.dp
                }
                override fun calculateRightPadding(layoutDirection: LayoutDirection) = 0.dp
                override fun calculateTopPadding() = 0.dp
                override fun calculateBottomPadding() = 0.dp
            }
            LazyColumn(Modifier.fillMaxSize(), contentPadding = commitDuringPolicy,
                content = if (legacy) sections else snapshotLazyListContent(sections))
        } }
        compose.waitForIdle()
        compose.onNodeWithText("post-0").assertIsDisplayed()
        assertTrue(delivered)
    }

    @Test fun prependAndAppendKeepTheVisibleKeyAndRememberedRowInstance() {
        var rows by mutableStateOf(List(60) { "post-$it" })
        lateinit var list: LazyListState
        val remembered = mutableMapOf<String, Any>()
        compose.setContent { MaterialTheme {
            list = rememberLazyListState(initialFirstVisibleItemIndex = 30)
            val contentRows = rows
            LazyColumn(Modifier.fillMaxSize(), state = list, content = snapshotLazyListContent {
                items(contentRows, key = { it }, contentType = { "post" }) { id ->
                    val instance = remember { Any() }
                    SideEffect { remembered[id] = instance }
                    Text(id, Modifier.height(160.dp))
                }
            })
        } }
        compose.onNodeWithText("post-30").assertIsDisplayed()
        val instance = remembered.getValue("post-30")
        compose.runOnIdle { rows = listOf("arrival") + rows + List(20) { "next-$it" } }
        compose.onNodeWithText("post-30").assertIsDisplayed()
        compose.runOnIdle {
            assertEquals("post-30", list.layoutInfo.visibleItemsInfo.first().key)
            assertSame(instance, remembered.getValue("post-30"))
        }
    }

    @Test fun aFlingCanLoseAllRowsThenReceiveANewPageWithoutStaleIndexes() {
        var rows by mutableStateOf(List(100) { "row-$it" })
        compose.setContent { MaterialTheme {
            val currentRows = rows
            LazyColumn(Modifier.fillMaxSize().testTag("rows"), content = snapshotLazyListContent {
                items(currentRows, key = { it }) { Text(it, Modifier.height(90.dp)) }
            })
        } }
        repeat(8) { round ->
            compose.onNodeWithTag("rows").performTouchInput { swipeUp(durationMillis = 80) }
            compose.runOnIdle { rows = emptyList() }
            compose.waitForIdle()
            compose.runOnIdle { rows = List(100) { "round-$round-$it" } }
            compose.waitForIdle()
        }
        compose.onNodeWithTag("rows").assertIsDisplayed()
    }
}
