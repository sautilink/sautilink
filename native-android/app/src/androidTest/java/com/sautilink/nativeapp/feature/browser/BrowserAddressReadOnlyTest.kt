package com.sautilink.nativeapp.feature.browser

import android.content.Intent
import androidx.compose.ui.test.*
import androidx.compose.ui.test.junit4.createEmptyComposeRule
import androidx.test.platform.app.InstrumentationRegistry
import org.junit.Rule
import org.junit.Test

class BrowserAddressReadOnlyTest {
    @get:Rule val compose = createEmptyComposeRule()
    @Test fun websiteHostDoesNotOfferAddressEditingWhenTapped() {
        val instrumentation = InstrumentationRegistry.getInstrumentation()
        val activity = instrumentation.startActivitySync(Intent(instrumentation.targetContext,
            NativeWebBrowserActivity::class.java).putExtra("web_browser_url", "https://example.com/")
            .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)) as NativeWebBrowserActivity
        try {
            compose.waitUntil(10_000) { compose.onAllNodesWithText("example.com").fetchSemanticsNodes().isNotEmpty() }
            compose.onNodeWithText("example.com").assert(hasClickAction().not())
                .performTouchInput { click() }
            compose.onAllNodes(hasSetTextAction()).assertCountEquals(0)
            compose.onNodeWithText("Website address").assertDoesNotExist()
            compose.onNodeWithContentDescription("Reload page").assertExists()
            compose.onNodeWithContentDescription("Close web page").assertExists()
        } finally { instrumentation.runOnMainSync { activity.finish() } }
    }
}
