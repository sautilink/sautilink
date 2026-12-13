package com.sautilink.nativeapp.feature.explore

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.*
import androidx.compose.material3.MaterialTheme
import androidx.compose.runtime.*
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.asAndroidBitmap
import androidx.compose.ui.graphics.toPixelMap
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.test.*
import androidx.compose.ui.test.junit4.createComposeRule
import androidx.compose.ui.unit.Density
import androidx.compose.ui.unit.dp
import androidx.test.platform.app.InstrumentationRegistry
import com.sautilink.nativeapp.ui.theme.SautiColors
import com.sautilink.nativeapp.ui.theme.SautiTheme
import org.junit.Assert.*
import org.junit.Rule
import org.junit.Test
import java.io.File
import kotlin.math.abs

class ExploreFollowUiTest {
    @get:Rule val compose = createComposeRule()
    private fun screenshot(name: String, tag: String = "follow-ui") {
        val file = File(InstrumentationRegistry.getInstrumentation().targetContext.filesDir, "$name.png")
        file.outputStream().use { compose.onNodeWithTag(tag).captureToImage().asAndroidBitmap()
            .compress(android.graphics.Bitmap.CompressFormat.PNG, 100, it) }
    }
    private fun assertBlue(label: String) {
        val pixels = compose.onNode(hasText(label) and hasClickAction()).captureToImage().toPixelMap()
        var blue = 0; var total = 0
        for (y in 0 until pixels.height step 2) for (x in 0 until pixels.width step 2) {
            val c = pixels[x,y]; total++
            if (abs(c.red - SautiColors.Blue.red) < .02f && abs(c.green - SautiColors.Blue.green) < .02f &&
                abs(c.blue - SautiColors.Blue.blue) < .02f) blue++
        }
        assertTrue("$label needs a blue filled surface", blue > total * .3f)
    }

    @Test fun bothActionsStayBlueInBothThemesAndUnknownFollowNeverFlashesAFalseState() {
        var dark by mutableStateOf(false)
        var follow by mutableStateOf(ExploreFollowState(following = false))
        var profiles = 0
        var writes = 0
        compose.setContent { SautiTheme(darkTheme = dark) {
            Box(Modifier.fillMaxSize().background(MaterialTheme.colorScheme.background).testTag("follow-ui")) {
                Box(Modifier.width(230.dp).padding(12.dp)) {
                    ExploreAccountActions(follow, true, { profiles++ }, { writes++; follow = follow.copy(following = true) })
                }
            }
        } }
        for (theme in listOf(false, true)) {
            compose.runOnIdle { dark = theme; follow = ExploreFollowState(following = false) }
            compose.onNodeWithText("View profile").assertIsDisplayed(); compose.onNodeWithText("Follow").assertIsDisplayed()
            assertBlue("View profile"); assertBlue("Follow")
            screenshot(if (theme) "search-actions-dark" else "search-actions-light")
        }
        compose.onNodeWithText("View profile").performClick()
        compose.onNodeWithText("Follow").performClick()
        compose.onNodeWithText("Following").assertIsDisplayed()
        compose.runOnIdle { assertEquals(1, profiles); assertEquals(1, writes); follow = ExploreFollowState() }
        compose.onNodeWithText("Follow").assertDoesNotExist()
        compose.onNodeWithText("View profile").assertIsEnabled()
    }

    @Test fun newAccountCardKeepsSkipNextAccessibleWithLargeFontsAndTogglesOnlyChosenPerson() {
        var dark by mutableStateOf(false)
        var skip = 0; var next = 0
        val selected = mutableStateMapOf<String,Boolean>()
        val people = (0..11).map { ExplorePerson("person$it", "voice$it", "SautiLinker $it", "", 120, false, "standard", false) }
        compose.setContent { SautiTheme(darkTheme = dark) {
            val density = LocalDensity.current
            CompositionLocalProvider(LocalDensity provides Density(density.density, 1.5f)) {
                Box(Modifier.fillMaxSize().background(MaterialTheme.colorScheme.background).testTag("follow-ui")) {
                    SuggestedSautiLinkersContent(people, false, null,
                        { ExploreFollowState(following = selected[it] == true) },
                        onFollow = { selected[it.id] = selected[it.id] != true }, onRetry = {},
                        onSkip = { skip++ }, onNext = { next++ })
                }
            }
        } }
        for (theme in listOf(false, true)) {
            compose.runOnIdle { dark = theme }
            compose.onNodeWithText("Suggested Profiles to follow").assertIsDisplayed()
            compose.onNodeWithText("Skip").assertIsDisplayed(); compose.onNodeWithText("Next").assertIsDisplayed()
            screenshot(if (theme) "suggested-follows-dark-large" else "suggested-follows-light-large")
        }
        compose.onAllNodesWithText("Follow").onFirst().performClick()
        compose.onNodeWithText("Following").assertIsDisplayed()
        compose.runOnIdle { assertEquals(1, selected.size); assertEquals(true, selected["person0"]) }
        compose.onNodeWithText("Next").performClick(); compose.onNodeWithText("Skip").performClick()
        compose.runOnIdle { assertEquals(1, next); assertEquals(1, skip) }
    }

    @Test fun loadingAndFailedRecommendationsNeverBlockSkippingOrContinuing() {
        var loading by mutableStateOf(true)
        var error by mutableStateOf<String?>(null)
        var skip = 0; var next = 0; var retries = 0
        compose.setContent { SautiTheme(darkTheme = false) {
            Box(Modifier.fillMaxSize().testTag("follow-ui")) {
                SuggestedSautiLinkersContent(emptyList(), loading, error, { ExploreFollowState() }, {},
                    { retries++ }, { skip++ }, { next++ })
            }
        } }
        compose.onNodeWithText("Skip").assertIsEnabled().performClick()
        compose.runOnIdle { loading = false; error = "Suggestions couldn't load. Try again or continue." }
        compose.onNodeWithText("Retry").performClick()
        compose.onNodeWithText("Next").assertIsEnabled().performClick()
        compose.runOnIdle { assertEquals(1, skip); assertEquals(1, next); assertEquals(1, retries) }
    }
}
