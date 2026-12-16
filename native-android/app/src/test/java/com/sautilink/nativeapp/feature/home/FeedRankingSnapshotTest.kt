package com.sautilink.nativeapp.feature.home

import org.junit.Assert.*
import org.junit.Test

class FeedRankingSnapshotTest {
    @Test fun returningAndAppendingKeepOrderButExplicitRefreshRotatesAndRejectsLateReads() {
        val cache = StagingFeedCache()
        val first = cache.ranking("production", "a", "for_you")
        cache.finishRanking("production", "a", "for_you", first.seed, listOf("one", "two", "one", "three"))
        val returning = cache.ranking("production", "a", "for_you")
        assertEquals(first.seed, returning.seed)
        assertEquals(listOf("one", "two", "three"), returning.ids)
        cache.refreshRanking("production", "a", "for_you")
        val refreshed = cache.ranking("production", "a", "for_you")
        assertNotEquals(first.seed, refreshed.seed)
        cache.finishRanking("production", "a", "for_you", first.seed, listOf("late"))
        assertNull(cache.ranking("production", "a", "for_you").ids)
    }
    @Test fun modesAccountsAndEnvironmentsAreIsolatedAndLogoutClearsPrivatePointers() {
        val cache = StagingFeedCache()
        val home = cache.ranking("production", "a", "for_you")
        val shorts = cache.ranking("production", "a", "short_videos")
        cache.finishRanking("production", "a", "for_you", home.seed, listOf("private"))
        assertNotEquals(home.seed, shorts.seed)
        assertNull(cache.ranking("staging", "a", "for_you").ids)
        assertNull(cache.ranking("production", "b", "for_you").ids)
        assertNull(cache.ranking("production", "a", "for_you").ids)
        cache.clear("production")
        assertNotEquals(shorts.seed, cache.ranking("production", "a", "short_videos").seed)
    }
    @Test fun longReadingSessionsNeverRotateMidwayOrAccumulateUnlimitedPointers() {
        val cache = StagingFeedCache()
        val first = cache.ranking("p", "a", "for_you")
        cache.finishRanking("p", "a", "for_you", first.seed, (1..1200).map(Int::toString))
        assertEquals(1000, cache.ranking("p", "a", "for_you").ids!!.size)
        assertEquals(first.seed, cache.ranking("p", "a", "for_you").seed)
    }
}
