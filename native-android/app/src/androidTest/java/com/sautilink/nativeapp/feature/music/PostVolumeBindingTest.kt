package com.sautilink.nativeapp.feature.music

import androidx.compose.material3.MaterialTheme
import androidx.compose.runtime.*
import androidx.compose.ui.test.*
import androidx.compose.ui.test.junit4.createComposeRule
import androidx.compose.ui.unit.dp
import androidx.media3.common.Player
import com.sautilink.nativeapp.feature.home.NativePlaybackPreferences
import java.lang.reflect.Proxy
import org.junit.Assert.*
import org.junit.Rule
import org.junit.Test

class PostVolumeBindingTest {
 @get:Rule val compose=createComposeRule()
 private class RecordingPlayer {
  var volume=1f
  val calls=mutableListOf<String>()
  val player=Proxy.newProxyInstance(Player::class.java.classLoader,arrayOf(Player::class.java)) { proxy,method,args ->
   when(method.name) {
    "hashCode" -> System.identityHashCode(proxy)
    "equals" -> proxy===args?.get(0)
    "toString" -> "RecordingPlayer"
    "setVolume" -> { calls+=method.name; volume=args!![0] as Float; null }
    else -> error("Unexpected playback operation: ${method.name}")
   }
  } as Player
 }
 @Test fun muteUpdatesBothSoundtrackAndOriginalVolumeWithoutReloadingEitherSource() {
  val initial=NativePlaybackPreferences.sessionMuted
  val music=RecordingPlayer();val video=RecordingPlayer()
  var suppressOriginal by mutableStateOf(false)
  NativePlaybackPreferences.resetSessionSound()
  try {
   compose.setContent { MaterialTheme {
    BindNativePostVolume(music.player,.65f)
    BindNativePostVolume(video.player,.35f,suppressOriginal)
    NativeMediaSoundControl("post","photo",false,activeOverride=true,playingOverride=true)
   } }
   compose.runOnIdle { assertEquals(.65f,music.volume,0f);assertEquals(.35f,video.volume,0f) }
   compose.onNodeWithContentDescription("Mute post audio").assertWidthIsAtLeast(48.dp).assertHeightIsAtLeast(48.dp).performClick()
   compose.runOnIdle { assertEquals(0f,music.volume,0f);assertEquals(0f,video.volume,0f) }
   compose.onNodeWithContentDescription("Unmute post audio").performClick()
   compose.runOnIdle { assertEquals(.65f,music.volume,0f);assertEquals(.35f,video.volume,0f);suppressOriginal=true }
   compose.runOnIdle { assertEquals(.65f,music.volume,0f);assertEquals(0f,video.volume,0f) }
   assertTrue(music.calls.isNotEmpty() && music.calls.all{it=="setVolume"})
   assertTrue(video.calls.isNotEmpty() && video.calls.all{it=="setVolume"})
  } finally { if(NativePlaybackPreferences.sessionMuted!=initial)NativePlaybackPreferences.toggleSessionSound() }
 }
}
