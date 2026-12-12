package com.sautilink.nativeapp.ui

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.*
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.*
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.toPixelMap
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.test.*
import androidx.compose.ui.test.junit4.createComposeRule
import androidx.compose.ui.unit.dp
import androidx.test.platform.app.InstrumentationRegistry
import com.sautilink.nativeapp.feature.notifications.NativeNotificationFilters
import com.sautilink.nativeapp.ui.components.SautiVerificationBadge
import com.sautilink.nativeapp.ui.theme.SautiTheme
import org.junit.Assert.*
import org.junit.Rule
import org.junit.Test

class NotificationFiltersLayoutTest {
    @get:Rule val compose = createComposeRule()

    @Test fun filtersFitSmallScreensInBothThemesAndOverflowSelectionWorks() {
        var dark by mutableStateOf(false)
        var filter by mutableStateOf("all")
        var refreshes = 0
        compose.setContent { SautiTheme(darkTheme = dark) {
            Column(Modifier.width(320.dp).background(MaterialTheme.colorScheme.surface).testTag("notification-design-preview")) {
                Text("Notifications", Modifier.padding(18.dp), style = MaterialTheme.typography.titleLarge)
                NativeNotificationFilters(filter, { filter = it }, { refreshes++ }, true)
                Row(Modifier.padding(18.dp)) {
                    Text("@sautilink and 2 others", Modifier.weight(1f, fill = false))
                    SautiVerificationBadge(true, "standard", "SautiLink", interactive = false, modifier = Modifier.testTag("instant-verification"))
                }
                Text("liked your post.", Modifier.padding(start = 18.dp, bottom = 18.dp))
            }
        } }
        for (theme in listOf(false, true)) {
            compose.runOnIdle { dark = theme }
            for (key in listOf("all", "unread", "system", "comments")) {
                compose.onNodeWithTag("notification-filter:$key").assertIsDisplayed().assertHeightIsEqualTo(44.dp)
            }
            val root = compose.onNodeWithTag("notification-design-preview")
            val badgeBounds = compose.onNodeWithTag("instant-verification", useUnmergedTree = true).getUnclippedBoundsInRoot()
            val rootBounds = root.getUnclippedBoundsInRoot()
            val capture = root.captureToImage()
            val pixelsInFrame = capture.toPixelMap()
            val density = capture.width / (rootBounds.right - rootBounds.left).value
            val left = ((badgeBounds.left - rootBounds.left).value * density).toInt().coerceIn(0,capture.width-1)
            val top = ((badgeBounds.top - rootBounds.top).value * density).toInt().coerceIn(0,capture.height-1)
            val right = ((badgeBounds.right - rootBounds.left).value * density).toInt().coerceIn(left+1,capture.width)
            val bottom = ((badgeBounds.bottom - rootBounds.top).value * density).toInt().coerceIn(top+1,capture.height)
            // Inspect the complete frame, including parent composition/clipping,
            // using its actual pixel scale rather than the app's display defaults.
            val hasArtwork = (top until bottom).any { y -> (left until right).any { x ->
                val pixel = pixelsInFrame[x,y]
                if (theme) pixel.red > .75f && pixel.green > .75f && pixel.blue > .75f
                else pixel.blue > pixel.red + .15f
            } }
            val file = "notification-preview-${if (theme) "dark" else "light"}.png"
            val bitmap = android.graphics.Bitmap.createBitmap(capture.width,capture.height,android.graphics.Bitmap.Config.ARGB_8888)
            val pixels = IntArray(capture.width*capture.height)
            capture.readPixels(pixels)
            bitmap.setPixels(pixels,0,capture.width,0,0,capture.width,capture.height)
            InstrumentationRegistry.getInstrumentation().targetContext.openFileOutput(file,0).use { bitmap.compress(android.graphics.Bitmap.CompressFormat.PNG,100,it) }
            bitmap.recycle()
            assertTrue("Verification artwork must be drawn: dark=$theme badge=$badgeBounds root=$rootBounds scale=$density region=$left,$top,$right,$bottom", hasArtwork)
        }
        for (name in listOf("Likes","Follows","Saves","Shares","Reposts")) {
            compose.onNodeWithContentDescription("More notification filters").performClick()
            compose.onNodeWithText(name).performClick()
            compose.runOnIdle { assertEquals(name.lowercase(),filter) }
        }
        compose.onNodeWithContentDescription("More notification filters").performClick()
        compose.onNodeWithText("Refresh notifications").performClick()
        compose.runOnIdle { assertEquals(1,refreshes) }
    }
}
