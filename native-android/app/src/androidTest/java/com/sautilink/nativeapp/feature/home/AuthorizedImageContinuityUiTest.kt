package com.sautilink.nativeapp.feature.home

import android.graphics.Bitmap
import android.os.SystemClock
import androidx.compose.foundation.layout.size
import androidx.compose.material3.Text
import androidx.compose.runtime.*
import androidx.compose.ui.Modifier
import androidx.compose.ui.test.*
import androidx.compose.ui.test.junit4.createComposeRule
import androidx.compose.ui.unit.dp
import androidx.test.platform.app.InstrumentationRegistry
import com.sautilink.nativeapp.feature.auth.*
import com.sautilink.nativeapp.ui.theme.SautiTheme
import org.junit.Assert.*
import org.junit.Rule
import org.junit.Test

/** Remount five synthetic cached slides through the real image composable.
 * Invalid credentials ensure any accidental network path cannot satisfy the test. */
class AuthorizedImageContinuityUiTest {
    @get:Rule val compose = createComposeRule()
    @Suppress("UNCHECKED_CAST")
    private fun <T> state(auth: StagingAuthClient, field: String, value: T) {
        val member = StagingAuthClient::class.java.getDeclaredField(field + "\$delegate").apply { isAccessible = true }
        (member.get(auth) as MutableState<T>).value = value
    }
    @Test fun seenCarouselSlidesRemountImmediatelyInBothThemes_andSignoutRemovesTheirPixels() {
        val context = InstrumentationRegistry.getInstrumentation().targetContext
        val auth = StagingAuthClient("fixture-invalid-key", context, SautiBackend.PRODUCTION)
        val owner = "00000000-0000-4000-8000-000000000001"
        state(auth, "currentUser", StagingAccount(owner, "Fixture", "", ""))
        state(auth, "sessionState", StagingSessionState.SIGNED_IN)
        val cache = AuthorizedImageContinuity.forAuth(context, auth)
        val scope = "${auth.mediaOrigin}|$owner|${auth.mediaSessionGeneration}"
        val stamp = cache.activate(scope)
        val width = context.resources.displayMetrics.widthPixels.coerceIn(720, 1440)
        fun route(index: Int) = "/api/sauti-media/00000000-0000-4000-8000-${(index+10).toString().padStart(12,'0')}?w=1440"
        val photos = List(5) { Bitmap.createBitmap(256,384,Bitmap.Config.ARGB_8888).apply { eraseColor(android.graphics.Color.rgb(40+it*30,70,150)) } }
        photos.forEachIndexed { index, photo -> assertTrue(cache.put(scope, stamp, "${route(index)}|decode=$width", photo, SystemClock.elapsedRealtime())) }
        var slide by mutableIntStateOf(0)
        var dark by mutableStateOf(false)
        var ready = 0
        compose.setContent { SautiTheme(darkTheme = dark) {
            key(slide, dark) { AuthorizedImage(auth, route(slide), "Synthetic slide $slide", Modifier.size(220.dp,330.dp),
                onReady = { ready++ }, loadingContent = { Text("Cold image load") }) }
        } }
        for (theme in listOf(false,true)) for (index in listOf(0,1,2,3,4,3,2,1,0)) {
            compose.runOnIdle { dark = theme; slide = index }
            compose.onNodeWithContentDescription("Synthetic slide $index").assertIsDisplayed()
            compose.onNodeWithText("Cold image load").assertDoesNotExist()
        }
        compose.runOnIdle {
            assertTrue(ready >= 16)
            state<StagingAccount?>(auth, "currentUser", null)
            state(auth, "sessionState", StagingSessionState.SIGNED_OUT)
        }
        compose.onNodeWithContentDescription("Synthetic slide 0").assertDoesNotExist()
        assertNull(cache.get(scope, stamp, "${route(0)}|decode=$width", SystemClock.elapsedRealtime()))
        compose.runOnIdle { photos.forEach { it.recycle() } }
    }
}
