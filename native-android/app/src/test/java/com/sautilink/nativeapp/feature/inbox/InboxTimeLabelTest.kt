package com.sautilink.nativeapp.feature.inbox

import org.junit.Assert.*
import org.junit.Before
import org.junit.After
import org.junit.Test
import java.time.Instant
import java.time.ZoneId
import java.util.Locale

class InboxTimeLabelTest {
    private val zone = ZoneId.of("Africa/Dar_es_Salaam")
    private val now = Instant.parse("2026-12-12T21:05:00Z")
    private lateinit var previous: Locale
    @Before fun english() { previous = Locale.getDefault(); Locale.setDefault(Locale.US) }
    @After fun restore() { Locale.setDefault(previous) }

    @Test fun sameLocalDayUsesClock() {
        assertEquals("12:01 AM", inboxTimeLabel("2026-12-12T21:01:00Z", now, zone))
    }
    @Test fun yesterdayUsesCalendarBoundaryNotTwentyFourHourDuration() {
        assertEquals("Yesterday", inboxTimeLabel("2026-12-12T20:59:00Z", now, zone))
    }
    @Test fun olderAndFutureDaysRemainDates() {
        assertEquals("1/10/26", inboxTimeLabel("2026-10-01T10:00:00Z", now, zone))
        assertEquals("14/12/26", inboxTimeLabel("2026-12-14T10:00:00Z", now, zone))
    }
    @Test fun malformedAndMissingTimestampsNeverInventATime() {
        assertEquals("", inboxTimeLabel("", now, zone))
        assertEquals("", inboxTimeLabel("null", now, zone))
        assertEquals("", inboxTimeLabel("not-a-date", now, zone))
    }
}
