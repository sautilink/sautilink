package com.sautilink.nativeapp.feature.profile

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.rememberLazyListState
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.rounded.ArrowBack
import androidx.compose.material.icons.rounded.MoreHoriz
import androidx.compose.material3.Text
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.drawWithContent
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.asAndroidBitmap
import androidx.compose.ui.graphics.rememberGraphicsLayer
import androidx.compose.ui.graphics.layer.drawLayer
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.test.*
import androidx.compose.ui.test.junit4.createComposeRule
import androidx.compose.ui.unit.dp
import com.sautilink.nativeapp.ui.components.SautiHeaderAction
import com.sautilink.nativeapp.ui.theme.SautiTheme
import org.junit.Assert.*
import org.junit.Rule
import org.junit.Test

class ProfileStickyHeaderTest {
    @get:Rule val compose = createComposeRule()
    @Test fun scrollingRetainsTheCoverPixelsAndAccessibleActionsWithoutMovingTheList() {
        var more = 0
        val profile = NativeProfile("id", "member", "Member", "", "", "", true,
            0, 0, "", false, true, "", true, "standard")
        compose.setContent { SautiTheme(darkTheme = false) {
            val scroll = rememberLazyListState()
            val layer = rememberGraphicsLayer()
            Box(Modifier.width(320.dp).fillMaxHeight()) {
                LazyColumn(Modifier.fillMaxSize().testTag("profile-feed"), state = scroll) {
                    item { ProfileCoverHeader(cover = { Box(Modifier.matchParentSize().background(Color.Blue)) },
                        avatar = {}, back = {}, more = {}, coverModifier = Modifier.drawWithContent {
                            layer.record { this@drawWithContent.drawContent() }; drawLayer(layer)
                        }) }
                    items(30) { Text("Post $it", Modifier.height(150.dp)) }
                }
                ProfileCollapsingHeader(scroll, profile, 30, layer,
                    back = { SautiHeaderAction(Icons.AutoMirrored.Rounded.ArrowBack, "Back", {}, overlay = true) },
                    more = { SautiHeaderAction(Icons.Rounded.MoreHoriz, "More", { more++ }, overlay = true) })
            }
        } }
        compose.onNodeWithText("30 posts").assertDoesNotExist()
        compose.onNodeWithTag("profile-feed").performScrollToIndex(8)
        compose.waitForIdle()
        compose.onNodeWithText("Member").assertIsDisplayed()
        compose.onNodeWithText("30 posts").assertIsDisplayed()
        val image = compose.onNodeWithTag("profile-sticky-header").captureToImage().asAndroidBitmap()
        val color = image.getPixel(image.width / 2, 5)
        assertTrue("Cover recording survives lazy-item disposal", android.graphics.Color.blue(color) > android.graphics.Color.red(color) + 30)
        compose.onNodeWithContentDescription("More").performClick()
        compose.runOnIdle { assertEquals(1, more) }
    }
}
