package com.sautilink.nativeapp.feature.verification

import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.padding
import androidx.compose.ui.Modifier
import androidx.compose.ui.unit.dp
import androidx.compose.runtime.*
import androidx.compose.ui.test.*
import androidx.compose.ui.test.junit4.createComposeRule
import androidx.test.platform.app.InstrumentationRegistry
import com.sautilink.nativeapp.ui.theme.SautiTheme
import org.junit.Assert.*
import org.junit.Rule
import org.junit.Test

class VerificationApplicationFieldsTest {
    @get:Rule val compose = createComposeRule()

    @Test fun usernamesRejectUrlsAndTypedAtSignsWhileKeepingThePlatformPrefix() {
        compose.setContent {
            SautiTheme(darkTheme = false) {
                var username by remember { mutableStateOf("") }
                VerificationSocialField(VerificationSocial.INSTAGRAM, username, { username = it }, true)
            }
        }
        val input = compose.onNodeWithContentDescription("Instagram username")
        input.performTextInput("@applicant")
        compose.onNodeWithText("Enter your username without @.").assertIsDisplayed()
        input.performTextClearance()
        input.performTextInput("https://instagram.com/applicant")
        compose.onNodeWithText("Enter only your username, without a website URL.").assertIsDisplayed()
        input.performTextClearance()
        input.performTextInput("applicant")
        compose.onNodeWithText("Enter only your username, without a website URL.").assertDoesNotExist()
        assertEquals("https://www.instagram.com/applicant", VerificationSocial.INSTAGRAM.url("applicant"))
        assertEquals("https://www.tiktok.com/@applicant", VerificationSocial.TIKTOK.url("applicant"))
        assertEquals("https://www.youtube.com/@applicant", VerificationSocial.YOUTUBE.url("applicant"))
        VerificationSocial.entries.forEach { platform ->
            assertNotNull(platform.error("@applicant"))
            assertNotNull(platform.error("https://example.test/user"))
            assertNotNull(platform.error("www.example.test"))
            assertNull(platform.error("applicant"))
        }
    }

    @Test fun everyApplicantHasMatchingCategoriesAndCountriesAreAlphabetical() {
        val context = InstrumentationRegistry.getInstrumentation().targetContext
        val countries = verificationCountries(context)
        assertEquals(250, countries.size)
        val alphabetical = java.text.Collator.getInstance(java.util.Locale.ENGLISH)
        assertTrue(countries.zipWithNext().all { (left, right) -> alphabetical.compare(left.name, right.name) <= 0 })
        assertEquals("+255", countries.single { it.code == "TZ" }.dial)
        VerificationApplicantType.entries.forEach { assertTrue(verificationProfessions.getValue(it).isNotEmpty()) }
        assertTrue("Content Creator" in verificationProfessions.getValue(VerificationApplicantType.INDIVIDUAL))
        assertFalse("Content Creator" in verificationProfessions.getValue(VerificationApplicantType.BUSINESS))
        assertFalse("Technology" in verificationProfessions.getValue(VerificationApplicantType.INDIVIDUAL))
    }

    @Test fun videoSelfieStopsAtFiveSecondsWithoutAnEditingStep() {
        val context = InstrumentationRegistry.getInstrumentation().targetContext
        val file = newVerificationSelfie(context)
        try {
            val output = androidx.camera.video.FileOutputOptions.Builder(file)
                .setDurationLimitMillis(VERIFICATION_SELFIE_MAX_DURATION_MS).build()
            assertEquals(5_000L, output.durationLimitMillis)
        } finally { file.delete() }
    }

    @Test fun searchableCountryPickerWorksInDarkMode() {
        compose.setContent { SautiTheme(darkTheme = true) {
            val context = androidx.compose.ui.platform.LocalContext.current
            var selected by remember { mutableStateOf("") }
            Column {
                androidx.compose.material3.Text(selected)
                VerificationPicker("Country", verificationCountries(context).map { it.code to it.name }, { selected = it }, {})
            }
        } }
        compose.onNodeWithText("Search").performTextInput("Tanzania")
        compose.onNode(hasText("Tanzania").and(hasClickAction()).and(hasSetTextAction().not())).assertIsDisplayed().performClick()
        compose.onNodeWithText("TZ").assertExists()
    }

    @Test fun changingApplicantTypeKeepsArticleTextAndShowsReadableRequirements() {
        compose.setContent { SautiTheme(darkTheme = false) {
            var type by remember { mutableStateOf(VerificationApplicantType.INDIVIDUAL) }
            var articles by remember { mutableStateOf("https://news.example.test/applicant") }
            Column(Modifier.padding(16.dp)) {
                androidx.compose.material3.Button(onClick = { type = VerificationApplicantType.BUSINESS }) { androidx.compose.material3.Text("Business") }
                VerificationArticleField(type, articles, { articles = it }, true)
            }
        } }
        compose.onNodeWithText("Independent article URLs (optional, up to 5)").assertIsDisplayed()
        compose.onNodeWithText("Business").performClick()
        compose.onNodeWithText("Independent article URLs * (1-5, one per line)").assertIsDisplayed()
        compose.onNodeWithText("https://news.example.test/applicant").assertIsDisplayed()
    }

    @Test fun callingCodeAndPhoneNumberStayAlignedInBothThemes() {
        compose.setContent {
            var dark by remember { mutableStateOf(false) }
            SautiTheme(darkTheme = dark) {
                androidx.compose.material3.Surface {
                    Column(Modifier.padding(16.dp)) {
                        androidx.compose.material3.Button(onClick = { dark = true }) { androidx.compose.material3.Text("Dark theme") }
                        VerificationPhoneFields("+255", "712345678", {}, true, {})
                    }
                }
            }
        }
        fun assertAlignment() {
            val code = compose.onNodeWithText("+255").getUnclippedBoundsInRoot()
            val phone = compose.onNodeWithText("712345678").getUnclippedBoundsInRoot()
            assertEquals(code.top.value, phone.top.value, 1f)
            assertEquals((code.bottom - code.top).value, (phone.bottom - phone.top).value, 1f)
        }
        assertAlignment()
        compose.onNodeWithText("Dark theme").performClick()
        assertAlignment()
    }
}
