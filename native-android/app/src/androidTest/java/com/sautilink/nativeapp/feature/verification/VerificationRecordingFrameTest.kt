package com.sautilink.nativeapp.feature.verification

import android.graphics.Bitmap
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.*
import androidx.compose.material3.Button
import androidx.compose.material3.Text
import androidx.compose.runtime.*
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.asAndroidBitmap
import androidx.compose.ui.semantics.SemanticsProperties
import androidx.compose.ui.test.*
import androidx.compose.ui.test.junit4.createComposeRule
import androidx.compose.ui.unit.dp
import androidx.test.platform.app.InstrumentationRegistry
import com.sautilink.nativeapp.ui.theme.SautiTheme
import org.junit.Assert.*
import org.junit.Rule
import org.junit.Test
import java.io.File

class VerificationRecordingFrameTest {
    @get:Rule val compose = createComposeRule()
    private fun value() = compose.onNodeWithContentDescription("Recording progress").fetchSemanticsNode().config[SemanticsProperties.ProgressBarRangeInfo].current
    private fun image(name: String): Bitmap {
        val bitmap = compose.onNodeWithContentDescription("Recording progress").captureToImage().asAndroidBitmap()
        val directory = InstrumentationRegistry.getInstrumentation().targetContext.getExternalFilesDir(null)!!
        File(directory, "$name.png").outputStream().use { bitmap.compress(Bitmap.CompressFormat.PNG, 100, it) }
        return bitmap
    }
    private fun brandPixels(bitmap: Bitmap): Int {
        val pixels = IntArray(bitmap.width * bitmap.height)
        bitmap.getPixels(pixels, 0, bitmap.width, 0, 0, bitmap.width, bitmap.height)
        return pixels.count { ((it ushr 16) and 255) > 230 && ((it ushr 8) and 255) in 40..140 && (it and 255) < 130 }
    }

    @Test fun brandLineFollowsTheFiveSecondClockAndFillsTheFrame() {
        compose.mainClock.autoAdvance = false
        compose.setContent { SautiTheme(darkTheme = true) {
            var started by remember { mutableLongStateOf(0) }
            val progress = rememberVerificationRecordingProgress(started, false)
            Column {
                Button(onClick = { started = 1 }) { Text("Start test") }
                VerificationRecordingFrame({ progress.value }, Modifier.size(180.dp, 240.dp).background(Color.Black))
            }
        } }
        compose.onNodeWithText("Start test").performClick()
        compose.mainClock.advanceTimeBy(2_500)
        assertTrue(value() in .45f.. .55f)
        val half = brandPixels(image("verification-frame-half"))
        compose.mainClock.advanceTimeBy(2_700)
        assertEquals(1f, value(), .001f)
        val full = brandPixels(image("verification-frame-full"))
        assertTrue(half > 100)
        assertTrue(full > half * 1.7f)
    }

    @Test fun completedRecordingShowsACompleteLineAndRetryClearsItInLightMode() {
        compose.setContent { SautiTheme(darkTheme = false) {
            var complete by remember { mutableStateOf(true) }
            val progress = rememberVerificationRecordingProgress(0, complete)
            Column {
                Button(onClick = { complete = false }) { Text("Retry test") }
                VerificationRecordingFrame({ progress.value }, Modifier.size(180.dp, 240.dp).background(Color.Black))
            }
        } }
        assertEquals(1f, value(), .001f)
        assertTrue(brandPixels(image("verification-frame-light")) > 100)
        compose.onNodeWithText("Retry test").performClick()
        assertEquals(0f, value(), .001f)
    }
}
