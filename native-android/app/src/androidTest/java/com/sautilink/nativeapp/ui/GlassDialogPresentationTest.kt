package com.sautilink.nativeapp.ui

import android.app.Activity
import android.content.ContextWrapper
import android.view.View
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.*
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.test.*
import androidx.compose.ui.test.junit4.createComposeRule
import com.sautilink.nativeapp.ui.components.GlassDialogBackdrop
import com.sautilink.nativeapp.ui.components.SautiGlassAlertDialog
import com.sautilink.nativeapp.ui.theme.SautiTheme
import org.junit.Assert.*
import org.junit.Rule
import org.junit.Test

class GlassDialogPresentationTest {
    @get:Rule val compose = createComposeRule()
    @Test fun lightDialogStaysReadableAndClosingReleasesBackdrop() = dialog(false)
    @Test fun darkDialogStaysReadableAndClosingReleasesBackdrop() = dialog(true)
    private fun dialog(dark: Boolean) {
        var open by mutableStateOf(true)
        lateinit var backdrop: View
        compose.setContent { SautiTheme(darkTheme = dark) {
            var context = LocalContext.current
            while (context is ContextWrapper && context !is Activity) context = context.baseContext
            backdrop = (context as Activity).findViewById(android.R.id.content)
            Box(Modifier.fillMaxSize().background(MaterialTheme.colorScheme.background)) {
                Text("Underlying profile")
                if (open) SautiGlassAlertDialog(onDismissRequest = { open = false },
                    title = { Text("About this account") }, text = { Text("Name: SautiLink") },
                    confirmButton = { TextButton(onClick = { open = false }) { Text("Close") } })
            }
        } }
        compose.onNodeWithText("About this account").assertIsDisplayed()
        compose.onNodeWithText("Name: SautiLink").assertIsDisplayed()
        compose.runOnIdle { assertEquals(1, GlassDialogBackdrop.activeLeases(backdrop)) }
        compose.onNodeWithText("Close").performClick()
        compose.onNodeWithText("About this account").assertDoesNotExist()
        compose.runOnIdle { assertEquals(0, GlassDialogBackdrop.activeLeases(backdrop)) }
    }
}
