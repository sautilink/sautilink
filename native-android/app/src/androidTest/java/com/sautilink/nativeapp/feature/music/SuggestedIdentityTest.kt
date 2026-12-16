package com.sautilink.nativeapp.feature.music

import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.width
import androidx.compose.material3.MaterialTheme
import androidx.compose.runtime.*
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.test.*
import androidx.compose.ui.test.junit4.createComposeRule
import androidx.compose.ui.unit.dp
import org.junit.Assert.assertEquals
import org.junit.Rule
import org.junit.Test

class SuggestedIdentityTest {
 @get:Rule val compose = createComposeRule()
 @Test fun recommendationRotatesWithIdentityAndMusicWithoutResizingAndCanBeWithdrawn() {
  compose.mainClock.autoAdvance=false
  var suggested by mutableStateOf(true)
  compose.setContent { MaterialTheme { Box(Modifier.width(280.dp).testTag("credit")) {
   NativeMusicIdentity("creator","1h",NativeAudioSelection("test","Preview song","Test artist",0,10000),suggested=suggested)
  } } }
  compose.mainClock.advanceTimeBy(400)
  compose.onNodeWithText("@creator • 1h").assertIsDisplayed()
  val bounds=compose.onNodeWithTag("credit").getUnclippedBoundsInRoot()
  compose.mainClock.advanceTimeBy(2600)
  compose.onNodeWithText("Suggested for you").assertIsDisplayed()
  assertEquals(bounds,compose.onNodeWithTag("credit").getUnclippedBoundsInRoot())
  compose.mainClock.advanceTimeBy(2600)
  compose.onNodeWithText("♫ Preview song · Test artist").assertIsDisplayed()
  compose.runOnIdle { suggested=false }
  compose.mainClock.advanceTimeBy(500)
  compose.onNodeWithText("Suggested for you").assertDoesNotExist()
  compose.onNodeWithText("@creator • 1h").assertIsDisplayed()
 }
 @Test fun recommendationStillRotatesWhenThePostHasNoMusic() {
  compose.mainClock.autoAdvance=false
  compose.setContent { MaterialTheme { NativeMusicIdentity("creator","2h",null,suggested=true) } }
  compose.mainClock.advanceTimeBy(3000)
  compose.onNodeWithText("Suggested for you").assertIsDisplayed()
  compose.mainClock.advanceTimeBy(2600)
  compose.onNodeWithText("@creator • 2h").assertIsDisplayed()
 }
}
