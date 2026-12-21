package com.sautilink.nativeapp.feature.home

import org.junit.Assert.*
import org.junit.Test

class HomeFeedContinuationTest {
    @Test fun nextPageStartsBeforeTheLastPostIsReached() {
        assertFalse(homeShouldPrefetch(60, 8, false, false, true, true, false))
        assertTrue(homeShouldPrefetch(60, 9, false, false, true, true, false))
        assertTrue(homeShouldPrefetch(15, 0, false, false, true, true, false))
        assertTrue(homeShouldPrefetch(4, 0, false, false, true, true, false))
    }
    @Test fun loadingOfflineFailuresAndEndOfFeedCannotCauseRequestLoops() {
        assertFalse(homeShouldPrefetch(20, 19, true, false, true, true, false))
        assertFalse(homeShouldPrefetch(20, 19, false, true, true, true, false))
        assertFalse(homeShouldPrefetch(20, 19, false, false, true, false, false))
        assertFalse(homeShouldPrefetch(20, 19, false, false, true, true, true))
        assertFalse(homeShouldPrefetch(20, 19, false, false, false, true, false))
        assertFalse(homeShouldPrefetch(0, -1, false, false, true, true, false))
    }
    @Test fun arrowRequiresTenActualPostsRatherThanHeaderRows() {
        assertFalse(homeCanReturnToTop(-1)); assertFalse(homeCanReturnToTop(9))
        assertTrue(homeCanReturnToTop(10)); assertTrue(homeCanReturnToTop(50))
    }
}
