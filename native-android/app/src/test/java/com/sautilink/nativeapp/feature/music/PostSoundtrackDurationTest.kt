package com.sautilink.nativeapp.feature.music
import org.junit.Assert.*
import org.junit.Test

class PostSoundtrackDurationTest {
    @Test fun aTenSecondVideoDoesNotRequestThirtySecondsOfMusic() {
        assertEquals(10_000L, postSoundtrackClipDuration(30_000, 10_000))
        assertEquals(15_000L, postSoundtrackClipDuration(15_000, 90_000))
        assertEquals(30_000L, postSoundtrackClipDuration(30_000, null))
        assertEquals(30_000L, postSoundtrackClipDuration(30_000, -1))
    }
    @Test fun correctionHasTheRightDirectionAcrossLoopBoundaries() {
        assertEquals(300L, soundtrackSignedDrift(1000, 1300, 10000))
        assertEquals(-300L, soundtrackSignedDrift(1300, 1000, 10000))
        assertEquals(100L, soundtrackSignedDrift(9950, 50, 10000))
        assertEquals(-100L, soundtrackSignedDrift(50, 9950, 10000))
    }
}
