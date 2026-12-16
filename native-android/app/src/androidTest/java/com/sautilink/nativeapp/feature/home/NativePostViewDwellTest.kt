package com.sautilink.nativeapp.feature.home

import androidx.compose.runtime.*
import androidx.compose.ui.test.junit4.createComposeRule
import org.junit.Assert.*
import org.junit.Rule
import org.junit.Test

class NativePostViewDwellTest {
 @get:Rule val compose = createComposeRule()
 @Test fun fastScrollBufferingAndBackgroundCancelTheViewBeforeTwoContinuousSeconds() {
  compose.mainClock.autoAdvance=false
  var reading by mutableStateOf(true)
  var post by mutableStateOf("first")
  val seen=mutableListOf<String>()
  compose.setContent { RecordNativePostView(post,"creator",reading) { id,_ -> seen+=id } }
  compose.mainClock.advanceTimeBy(1500)
  compose.runOnIdle { assertTrue(seen.isEmpty());reading=false }
  compose.mainClock.advanceTimeBy(5000)
  compose.runOnIdle { assertTrue(seen.isEmpty());reading=true }
  compose.mainClock.advanceTimeBy(1500)
  compose.runOnIdle { assertTrue(seen.isEmpty()) }
  compose.mainClock.advanceTimeBy(700)
  compose.runOnIdle { assertEquals(listOf("first"),seen) }
  compose.mainClock.advanceTimeBy(5000)
  compose.runOnIdle { assertEquals(1,seen.size);post="next" }
  compose.mainClock.advanceTimeBy(2200)
  compose.runOnIdle { assertEquals(listOf("first","next"),seen) }
 }
}
