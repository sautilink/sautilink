package com.sautilink.nativeapp.ui.components

import com.sautilink.nativeapp.feature.home.FeedVideoHealth
import com.sautilink.nativeapp.feature.home.feedByteWarmupEligible
import com.sautilink.nativeapp.feature.home.feedLookaheadAnchor
import com.sautilink.nativeapp.feature.home.feedVideoHealthAt
import org.junit.Assert.*
import org.junit.Test

class NativeVideoLookaheadTest {
    @Test fun transientBufferPressureRetainsAnAdmittedPartialPeriod_withoutStartingColdSources() {
        val next=(1..50).toSet()
        assertEquals(ShortsPreloadTarget.RETAIN_CURRENT,
            videoReadyTarget(2,0,next,false,true,false,emptySet(),null,emptySet(),started=setOf(2)))
        assertEquals(ShortsPreloadTarget.NONE,
            videoReadyTarget(3,0,next,false,true,false,emptySet(),null,emptySet(),started=setOf(2)))
        assertEquals(ShortsPreloadTarget.NONE,
            videoReadyTarget(2,0,emptySet(),false,false,false,emptySet(),null,emptySet(),started=setOf(2)))
        assertEquals(ShortsPreloadTarget.NONE,
            videoReadyTarget(2,0,next,false,true,true,emptySet(),null,emptySet(),started=setOf(2)))
    }
    @Test fun onlyUnviewedProcessingCandidatesPoll_andStopAfterThreeIncreasingWaits() {
        assertEquals(listOf(20_000L,40_000L,80_000L), (0..2).map { nativeProcessingRefreshDelay(true,false,false,it) })
        assertNull(nativeProcessingRefreshDelay(true,false,false,3))
        assertNull(nativeProcessingRefreshDelay(true,false,false,-1))
        assertNull("A visible MP4 must keep playing on its original source",nativeProcessingRefreshDelay(false,false,false,0))
        assertNull("An explicit failed-HLS fallback cannot be undone by prefetch",nativeProcessingRefreshDelay(true,false,true,0))
        assertNull(nativeProcessingRefreshDelay(true,true,false,0))
    }
    @Test fun metadataFollowsCompletedStartupBytes_andUnavailableClipsCannotBlockTheQueue() {
        assertEquals(5,videoMetadataReadCount(0))
        assertEquals(6,videoMetadataReadCount(1))
        assertEquals(10,videoMetadataReadCount(3,2))
        assertEquals(50,videoMetadataReadCount(45))
        assertEquals(50,videoMetadataReadCount(Int.MAX_VALUE,Int.MAX_VALUE))
        assertEquals(5,videoMetadataReadCount(-1,-1))
    }
    @Test fun fiftyReadyWindowIsSeparateFromFiveNearbySampleQueues() {
        assertEquals((1..50).toList(),videoReadyIndices(0,1000))
        assertEquals((0..49).toList(),videoReadyIndices(-1,1000))
        assertEquals((50..54).toList(),videoReadyIndices(49,55))
        assertTrue(videoReadyIndices(-2,10).isEmpty())
        assertTrue(videoReadyIndices(10,10).isEmpty())
        assertEquals(listOf(Int.MAX_VALUE-1),videoReadyIndices(Int.MAX_VALUE-2,Int.MAX_VALUE))
        val next=(1..50).toSet()
        fun target(index: Int, completed: Set<Int>, permitted: Boolean = true) =
            videoReadyTarget(index,0,next,permitted,true,false,completed,null,emptySet())
        assertEquals(ShortsPreloadTarget.NONE,target(6,emptySet()))
        assertEquals(ShortsPreloadTarget.LOAD_NEXT,target(6,(1..5).toSet()))
        assertEquals(ShortsPreloadTarget.NONE,target(7,(1..5).toSet()))
        assertEquals(ShortsPreloadTarget.RETAIN_SOURCE,target(6,(1..6).toSet()))
        assertEquals(ShortsPreloadTarget.LOAD_NEXT,target(7,(1..6).toSet()))
        assertEquals(ShortsPreloadTarget.NONE,target(7,(1..6).toSet(),false))
        assertEquals(ShortsPreloadTarget.RETAIN_SOURCE,target(50,next,false))
        assertEquals(ShortsPreloadTarget.NONE,target(51,next))
        assertEquals(ShortsPreloadTarget.RETAIN_CURRENT,
            videoReadyTarget(45,0,next,false,true,false,emptySet(),45,emptySet()))
        assertEquals(ShortsPreloadTarget.RETAIN_SOURCE,
            videoReadyTarget(2,0,next,true,true,false,setOf(1,2),null,emptySet(),setOf(2)))
        assertEquals(ShortsPreloadTarget.RETAIN_CURRENT,
            videoReadyTarget(2,0,next,true,true,false,setOf(1,2),2,emptySet(),setOf(2)))
        assertEquals(2_000L,videoPreloadRunway(900L,false,1_000L,true))
        assertEquals(900L,videoPreloadRunway(900L,false,1_000L,false))
        assertEquals(900L,videoPreloadRunway(900L,false,60_000L,true))
    }
    @Test fun openingAndRollingWindowPrepareFiveWithinTheLoadedInventory() {
        assertEquals(listOf(0,1,2,3,4),videoLookaheadIndices(-1,12))
        assertEquals(listOf(1,2,3,4,5),videoLookaheadIndices(0,12))
        assertEquals(listOf(5,6,7,8,9),videoLookaheadIndices(4,12))
        assertEquals(listOf(10,11),videoLookaheadIndices(9,12))
        assertTrue(videoLookaheadIndices(11,12).isEmpty())
    }
    @Test fun EmptyInvalidAndExtremeInventoryCannotCreateUnboundedOrOverflowingWork() {
        assertTrue(videoLookaheadIndices(-2,12).isEmpty())
        assertTrue(videoLookaheadIndices(0,0).isEmpty())
        assertTrue(videoLookaheadIndices(15,12).isEmpty())
        assertEquals(listOf(Int.MAX_VALUE-1),videoLookaheadIndices(Int.MAX_VALUE-2,Int.MAX_VALUE))
    }
    @Test fun allFiveFutureTargetsLoadButUnknownPastSixthAndClosedTargetsDoNot() {
        val future=(11..15).toSet()
        for(index in future) assertEquals(ShortsPreloadTarget.LOAD_NEXT,
            videoPreloadTarget(index,10,future,true,true,false))
        for(index in listOf(8,9,16,100)) assertEquals(ShortsPreloadTarget.NONE,
            videoPreloadTarget(index,10,future+index,true,true,false))
        assertEquals(ShortsPreloadTarget.NONE,videoPreloadTarget(11,10,future,false,true,false))
        assertEquals(ShortsPreloadTarget.NONE,videoPreloadTarget(11,10,future,true,true,true))
    }
    @Test fun currentPreparedSampleHandoffSurvivesSpeculationPause() {
        assertEquals(ShortsPreloadTarget.RETAIN_CURRENT,videoPreloadTarget(10,10,emptySet(),false,true,false))
        assertEquals(ShortsPreloadTarget.NONE,videoPreloadTarget(10,10,(11..15).toSet(),true,false,false))
    }
    @Test fun continuingQueueAvoidsThresholdChurnButYieldsBeforeRunwayIsExhausted() {
        assertEquals(1_999L,videoPreloadRunway(1_999L,false))
        assertEquals(2_000L,videoPreloadRunway(1_999L,true))
        assertEquals(2_000L,videoPreloadRunway(1_000L,true))
        assertEquals(999L,videoPreloadRunway(999L,true))
        assertEquals(9_000L,videoPreloadRunway(9_000L,true))
    }
    @Test fun completedFutureQueuesSurviveCurrentStartupWithoutStartingUnpreparedSources() {
        val future=(11..15).toSet()
        assertEquals(ShortsPreloadTarget.RETAIN_CURRENT,videoPreloadTarget(12,10,future,false,true,false,setOf(12)))
        assertEquals(ShortsPreloadTarget.NONE,videoPreloadTarget(13,10,future,false,true,false,setOf(12)))
        assertEquals(ShortsPreloadTarget.NONE,videoPreloadTarget(12,10,future,false,true,true,setOf(12)))
        assertEquals(ShortsPreloadTarget.NONE,videoPreloadTarget(16,10,future+16,false,true,false,setOf(16)))
    }
    @Test fun pendingVisibleHandoffRetainsOnlyItsPartialQueuesAndStopsTheOldFutureWork() {
        val future=(11..15).toSet()
        assertEquals(ShortsPreloadTarget.RETAIN_CURRENT,
            videoPreloadTarget(11,10,future,false,true,false,setOf(12),incomingIndex=11))
        assertEquals(ShortsPreloadTarget.RETAIN_CURRENT,
            videoPreloadTarget(12,10,future,false,true,false,setOf(12),incomingIndex=11))
        for(index in 13..15) assertEquals(ShortsPreloadTarget.NONE,
            videoPreloadTarget(index,10,future,false,true,false,setOf(12),incomingIndex=11))
        assertEquals(ShortsPreloadTarget.NONE,
            videoPreloadTarget(11,10,future,false,false,true,setOf(12),incomingIndex=11))
        assertEquals(ShortsPreloadTarget.NONE,
            videoPreloadTarget(11,10,future,false,false,false))
    }
    @Test fun historyRetainsOnlyTwoParsedSources_withoutSelectingTracksOrLoadingPastSamples() {
        for(index in 8..9) assertEquals(ShortsPreloadTarget.RETAIN_SOURCE,
            videoPreloadTarget(index,10,emptySet(),false,true,false,sourceOnlyPrevious=setOf(7,8,9)))
        assertEquals(ShortsPreloadTarget.NONE,
            videoPreloadTarget(7,10,emptySet(),false,true,false,sourceOnlyPrevious=setOf(7)))
        assertEquals(ShortsPreloadTarget.NONE,
            videoPreloadTarget(9,10,emptySet(),false,true,true,sourceOnlyPrevious=setOf(9)))
    }
    @Test fun coldHistoryWaitsForHealthyCurrent_butPreparedMetadataSurvivesBufferingUntilExpiryOrOptOut() {
        assertFalse(videoHistorySourceEligible(9,10,true,false,false,100,200))
        assertTrue(videoHistorySourceEligible(9,10,true,true,false,100,200))
        assertTrue(videoHistorySourceEligible(9,10,true,false,true,100,200))
        assertFalse(videoHistorySourceEligible(9,10,false,true,true,100,200))
        assertFalse(videoHistorySourceEligible(9,10,true,true,true,200,200))
        assertFalse(videoHistorySourceEligible(7,10,true,true,true,100,200))
        assertFalse(videoHistorySourceEligible(10,10,true,true,true,100,200))
    }
    @Test fun historyDeadlineNeverExtendsTheOriginalGrant_andCapsMemoryRetentionAtTwoMinutes() {
        assertEquals(120_500L,videoHistoryDeadline(301_000L,1_000L,500L))
        assertEquals(55_500L,videoHistoryDeadline(61_000L,1_000L,500L))
        assertEquals(500L,videoHistoryDeadline(5_000L,1_000L,500L))
    }
    @Test fun historyOptOutCanResumeOnlyTheExactStillMountedPlayerRevision_withoutAnotherAttach() {
        var retained=videoRetainCurrentAfterUpdate(true,false,true)
        assertTrue(retained)
        retained=videoRetainCurrentAfterUpdate(false,retained,true)
        assertFalse("Opt-out must clear retention even while the same player is mounted",retained)
        assertFalse("An absent, foreign or replaced player revision cannot restore retention",
            videoRetainCurrentAfterUpdate(true,retained,false))
        retained=videoRetainCurrentAfterUpdate(true,retained,true)
        assertTrue("The exact still-mounted source can resume history after opt-out without reattaching",retained)
        assertTrue("An existing current period stays retained during the incoming handoff",
            videoRetainCurrentAfterUpdate(true,retained,false))
        assertFalse(videoRetainCurrentAfterUpdate(false,retained,false))
    }
    @Test fun textAndImageRowsDoNotConsumeTheFiveVideoWindow() {
        val positions=listOf(2,6,9,12,15,20,23)
        assertEquals(-1,feedLookaheadAnchor(positions,0))
        assertEquals(0,feedLookaheadAnchor(positions,2))
        assertEquals(1,feedLookaheadAnchor(positions,8))
        assertEquals(listOf(2,3,4,5,6),videoLookaheadIndices(feedLookaheadAnchor(positions,8),positions.size))
    }
    @Test fun metadataCanStartBeforeMotionButNotDuringPrivacyOrResourceOptOut() {
        assertTrue(videoMetadataWarmupEligible(true,true,true,false,false,false))
        assertFalse(videoMetadataWarmupEligible(false,true,true,false,false,false))
        assertFalse(videoMetadataWarmupEligible(true,false,true,false,false,false))
        assertFalse(videoMetadataWarmupEligible(true,true,false,false,false,false))
        assertFalse(videoMetadataWarmupEligible(true,true,true,true,false,false))
        assertFalse(videoMetadataWarmupEligible(true,true,true,false,true,false))
        assertFalse(videoMetadataWarmupEligible(true,true,true,false,false,true))
    }
    private fun bytes(health: FeedVideoHealth?=null,idle: Boolean=true,metered: Boolean=false,
        mbps: Double?=null,saver: Boolean=false) = feedByteWarmupEligible(true,true,true,saver,metered,mbps,false,health,idle)
    @Test fun idleTextReadingMayWarmButVisibleBufferingAlwaysOwnsTheNetwork() {
        assertTrue(bytes())
        assertFalse(bytes(idle=false))
        assertFalse(bytes(FeedVideoHealth("video",false,0,true,0)))
        assertFalse(bytes(FeedVideoHealth("video",true,1_999,true,0)))
        assertTrue(bytes(FeedVideoHealth("video",true,6_000,true,0)))
        assertFalse(bytes(FeedVideoHealth("video",true,10_000,false,0)))
    }
    @Test fun bufferingSampleNewerThanThePreviousCoordinatorTickCannotEnableIdleSpeculation() {
        val previousTick=1_000L
        val buffering=FeedVideoHealth("visible",false,0,true,previousTick+100L)
        val fresh=feedVideoHealthAt(buffering,previousTick+100L)
        assertSame(buffering,fresh)
        assertFalse("A fresh buffering sample must suppress otherwise eligible idle lookahead",bytes(fresh))
        assertSame(buffering,feedVideoHealthAt(buffering,2_350L))
        assertNull(feedVideoHealthAt(buffering,2_351L))
        assertNull("Future clock samples must still fail closed",feedVideoHealthAt(buffering,1_099L))
    }
    @Test fun networkSaverAndUnmeasuredMeteredConnectionNeverWarmSampleBytes() {
        assertFalse(bytes(saver=true))
        assertFalse(bytes(metered=true))
        assertFalse(bytes(metered=true,mbps=Double.NaN))
        assertFalse(bytes(metered=true,mbps=2.99))
        assertTrue(bytes(metered=true,mbps=3.0))
    }
}
