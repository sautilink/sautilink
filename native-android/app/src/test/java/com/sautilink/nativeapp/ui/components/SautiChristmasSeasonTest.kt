package com.sautilink.nativeapp.ui.components
import java.time.LocalDate
import org.junit.Assert.*
import org.junit.Test

class SautiChristmasSeasonTest {
    @Test fun decorationEndsAutomaticallyAfterTheSeason() {
        assertTrue(sautiChristmasSeason(LocalDate.parse("2026-12-03")))
        assertTrue(sautiChristmasSeason(LocalDate.parse("2027-01-06")))
        assertFalse(sautiChristmasSeason(LocalDate.parse("2027-01-07")))
        assertFalse(sautiChristmasSeason(LocalDate.parse("2027-06-03")))
    }
}
