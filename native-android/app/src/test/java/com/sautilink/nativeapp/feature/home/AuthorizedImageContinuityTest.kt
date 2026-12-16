package com.sautilink.nativeapp.feature.home

import org.junit.Assert.*
import org.junit.Test

class AuthorizedImageContinuityTest {
    @Test fun profileImagesReuseOnlyExactSlotsAndAvatarsDecodeForTheirDisplaySize() {
        assertEquals("avatar", profileImageSlot("/api/profile-media/ester/avatar?v=a1-0"))
        assertEquals("header", profileImageSlot("/api/profile-media/ester/header"))
        assertTrue(imageContinuityRoute("/api/profile-media/ester/header?v=123"))
        listOf("https://sautilink.com/api/profile-media/ester/avatar", "/api/profile-media/ester/avatar?review=1",
            "/api/profile-media/ester/private", "/api/profile-media/ester/avatar/../header",
            "/api/profile-media/ester/avatar#fragment").forEach { assertNull(it, profileImageSlot(it)) }
        assertEquals(384, imageContinuityDecodeWidth("/api/profile-media/ester/avatar", 1080))
        assertEquals(1080, imageContinuityDecodeWidth("/api/profile-media/ester/header", 1080))
    }
    @Test fun retainedSeenPixelsDoNotExpireWhileReadingAndStillClearOnSessionChange() {
        val cache = SessionImagePreviewCache<String>(8, { 1 }, Long.MAX_VALUE)
        val stamp = cache.activate("owner:session")
        cache.put("owner:session", stamp, "cover", "sharp pixels", 1)
        assertEquals("sharp pixels", cache.get("owner:session", stamp, "cover", 3_600_000))
        cache.activate("other:session")
        assertNull(cache.get("owner:session", stamp, "cover", 3_600_001))
    }
    @Test fun portraitDecodeKeepsEnoughPixelsInsteadOfHalvingBelowDisplayWidth() {
        assertEquals(ImageDecodeSize(960, 1707, 1), imageDecodeSize(960, 1707, 1080, 3072))
        val large = imageDecodeSize(3072, 5461, 1080, 3072)
        assertEquals(1080, large.width)
        assertEquals(2, large.sample)
        assertTrue(5461 / large.sample >= large.height)
        val native = imageDecodeSize(1152, 2048, 1080, 3072)
        assertEquals(1, native.sample)
        assertEquals(1080, native.width)
    }
    @Test fun continuityRejectsOtherPrivateEndpointsAndForeignOrigins() {
        val post = "/api/sauti-media/00000000-0000-4000-8000-000000000001"
        assertTrue(imageContinuityRoute("$post?w=1440"))
        assertTrue(imageContinuityRoute("$post?poster=1"))
        listOf("https://sautilink.com$post", "//$post", "/api/room-review/private", "/api/dm-media/private",
            "$post#fragment", "$post/../private").forEach { assertFalse(it, imageContinuityRoute(it)) }
    }
    @Test fun fiveSeenSlidesSurviveWithinTheBudgetAndOldSessionsCannotInsert() {
        val cache = SessionImagePreviewCache<String>(6, { 1 }, 300_000, maxEntries = 6)
        val owner = cache.activate("account:session1")
        repeat(5) { cache.put("account:session1", owner, "slide$it", "photo$it", 1000) }
        (4 downTo 0).forEach { assertEquals("photo$it", cache.get("account:session1", owner, "slide$it", 1100)) }
        cache.activate(null)
        val next = cache.activate("account:session2")
        assertFalse(cache.put("account:session1", owner, "slide0", "late", 1200))
        assertNull(cache.get("account:session2", next, "slide0", 1200))
    }
}
