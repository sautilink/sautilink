package com.sautilink.nativeapp.feature.videos

import org.junit.Assert.*
import org.junit.Test

class FeedPlaybackRetentionTest {
    @Test fun profileScrollingRetiresAnOlderProfileClipBeforeTheHomeReturnAnchor() {
        assertEquals("old-profile", feedPlaybackRetirementKey(listOf("home", "old-profile", "current-profile"),
            listOf("current-profile", "home")))
    }
    @Test fun returningToAnyDestinationPrioritisesItsAnchorWithinTheSameBound() {
        assertEquals("old-room", feedPlaybackRetirementKey(listOf("post", "old-room", "room"), listOf("post", "room")))
        assertEquals("room", feedPlaybackRetirementKey(listOf("home", "room"), listOf("home", "room")))
    }
    @Test fun ordinaryScrollingStillRetiresTheLeastRecentNonAnchorClip() {
        assertEquals("old", feedPlaybackRetirementKey(listOf("old", "middle", "current"), listOf("current")))
        assertEquals("old", feedPlaybackRetirementKey(listOf("old", "middle"), emptyList()))
        assertNull(feedPlaybackRetirementKey(emptyList(), listOf("home")))
    }
}
