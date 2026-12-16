package com.sautilink.nativeapp.feature.music

import androidx.compose.runtime.*
import androidx.compose.material3.MaterialTheme
import androidx.compose.ui.test.*
import androidx.compose.ui.test.junit4.createComposeRule
import com.sautilink.nativeapp.feature.home.NativePlaybackPreferences
import org.junit.Rule
import org.junit.Test

class MediaSoundControlTest {
 @get:Rule val compose = createComposeRule()
 @Test fun soundControlUsesPlayingTimeAndPausesItsTenSecondDeadlineDuringBuffering() {
  compose.mainClock.autoAdvance = false
  var playing by mutableStateOf(true)
  val initialMuted = NativePlaybackPreferences.sessionMuted
  try {
   compose.setContent { MaterialTheme {
    NativeMediaSoundControl("post", "media", true, activeOverride = true, playingOverride = playing)
   } }
   compose.mainClock.advanceTimeBy(1000)
   val label = if (initialMuted) "Unmute post audio" else "Mute post audio"
   compose.onNodeWithContentDescription(label).assertIsDisplayed().performClick()
   compose.mainClock.advanceTimeBy(200)
   compose.onNodeWithContentDescription(if (initialMuted) "Mute post audio" else "Unmute post audio").assertIsDisplayed()
   compose.runOnIdle { playing = false }
   compose.mainClock.advanceTimeBy(12000)
   compose.onAllNodes(hasContentDescription("Mute post audio") or hasContentDescription("Unmute post audio")).assertCountEquals(1)
   compose.runOnIdle { playing = true }
   compose.mainClock.advanceTimeBy(10000)
   compose.onAllNodes(hasContentDescription("Mute post audio") or hasContentDescription("Unmute post audio")).assertCountEquals(0)
  } finally { if (NativePlaybackPreferences.sessionMuted != initialMuted) NativePlaybackPreferences.toggleSessionSound() }
 }
}
