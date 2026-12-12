package com.sautilink.nativeapp.feature.inbox

import androidx.compose.foundation.layout.*
import androidx.compose.material3.Text
import androidx.compose.runtime.*
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.asAndroidBitmap
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.test.*
import androidx.compose.ui.test.junit4.createComposeRule
import androidx.compose.ui.unit.Density
import androidx.test.platform.app.InstrumentationRegistry
import com.sautilink.nativeapp.ui.theme.SautiTheme
import com.sautilink.nativeapp.ui.theme.SautiSettingsTypography
import org.junit.Assert.*
import org.junit.Rule
import org.junit.Test
import java.io.File

class NativeDmContextMenuTest {
    @get:Rule val compose = createComposeRule()
    private val stamp = "2026-12-12T10:04:00Z"

    @Test fun ownMessageExposesOnlySupportedActionsAndEachActionRunsOnce() {
        var open by mutableStateOf(true)
        val calls = mutableListOf<String>()
        compose.setContent { SautiTheme(darkTheme = false) { SautiSettingsTypography {
            Text("Conversation header")
            if (open) NativeDmMessageContextMenu(NativeMessage("fixture", "owner", "Tutaonana muda si mrefu.", stamp, false),
                true, "blue", messageWallpaper("system"), NativePeerReceipts(stamp, stamp), "1:04 PM",
                onDismiss = { open = false },
                onReply = { calls += "Reply"; open = false },
                onForward = { calls += "Forward"; open = false },
                onCopy = { calls += "Copy"; open = false },
                onEdit = { calls += "Edit"; open = false },
                onDelete = { calls += "Delete"; open = false }, onReport = { calls += "Report" })
        } } }
        compose.onNodeWithText("Report").assertDoesNotExist()
        for (label in listOf("Reply", "Forward", "Copy", "Edit", "Delete")) {
            compose.runOnIdle { open = true }
            compose.onNodeWithText(label).performScrollTo().assertIsDisplayed().performClick()
            compose.onNodeWithTag("dm-message-context").assertDoesNotExist()
        }
        compose.runOnIdle { assertEquals(listOf("Reply", "Forward", "Copy", "Edit", "Delete"), calls) }
    }

    @Test fun incomingLongMessageWorksInBothThemesWithLargeFontsAndCannotOfferEdit() {
        var dark by mutableStateOf(false)
        var open by mutableStateOf(true)
        var reports = 0
        compose.setContent { SautiTheme(darkTheme = dark) { SautiSettingsTypography {
            val density = LocalDensity.current
            CompositionLocalProvider(LocalDensity provides Density(density.density, 1.5f)) {
                if (open) NativeDmMessageContextMenu(NativeMessage("fixture", "peer",
                    "Mambo! Huu ni ujumbe wa majaribio wa kuangalia mpangilio. ".repeat(12), stamp, false),
                    false, "blue", messageWallpaper("system"), NativePeerReceipts(null, null), "1:04 PM",
                    onDismiss = { open = false }, onReply = {}, onForward = {}, onCopy = {}, onEdit = {},
                    onDelete = {}, onReport = { reports++; open = false })
            }
        } } }
        for (theme in listOf(false, true)) {
            compose.runOnIdle { dark = theme; open = true }
            compose.onNodeWithText("Edit").assertDoesNotExist()
            compose.onNodeWithText("Report").performScrollTo().assertIsDisplayed()
            compose.mainClock.advanceTimeBy(250)
            val file = File(InstrumentationRegistry.getInstrumentation().targetContext.filesDir,
                if (theme) "message-context-dark-large.png" else "message-context-light-large.png")
            file.outputStream().use { compose.onNodeWithTag("dm-message-context").captureToImage()
                .asAndroidBitmap().compress(android.graphics.Bitmap.CompressFormat.PNG, 100, it) }
            compose.onNodeWithText("Report").performClick()
        }
        compose.runOnIdle { assertEquals(2, reports) }
    }
}
