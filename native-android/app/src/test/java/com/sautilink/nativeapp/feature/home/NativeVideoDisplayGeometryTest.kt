package com.sautilink.nativeapp.feature.home

import org.junit.Assert.*
import org.junit.Test

class NativeVideoDisplayGeometryTest {
    @Test fun decodedPortraitOverridesUnrotatedLandscapeMetadata() {
        val geometry = NativeVideoDisplayGeometry()
        geometry.observe("portrait", 1080, 1920)
        val frame = homeFeedVideoFrame(geometry.aspect("portrait")!!)
        assertEquals(2f / 3f, frame.aspectRatio, .00001f)
        assertTrue(frame.crop)
        geometry.observe("portrait", 720, 405)
        assertFalse(homeFeedVideoFrame(geometry.aspect("portrait")!!).crop)
        assertEquals(16f / 9f, geometry.aspect("portrait")!!, .00001f)
    }
    @Test fun pixelAspectAndInvalidDecoderEventsAreHandledWithoutLosingLastGoodSize() {
        assertEquals(16f / 9f, displayedVideoAspect(720, 576, 64f / 45f)!!, .00001f)
        val geometry = NativeVideoDisplayGeometry()
        geometry.observe("clip", 1080, 1350)
        for (ratio in listOf(0f, -1f, Float.NaN, Float.POSITIVE_INFINITY)) geometry.observe("clip", 720, 576, ratio)
        geometry.observe("clip", 0, 0)
        assertEquals(.8f, geometry.aspect("clip")!!, .00001f)
        assertEquals(.8f, homeFeedVideoFrame(Float.NaN).aspectRatio, 0f)
    }
    @Test fun geometryIsBoundedAndClearedWithItsOwnerSession() {
        val first = NativeVideoDisplayGeometry(2)
        first.observe("a", 720, 1280); first.observe("b", 720, 720); first.observe("c", 1920, 1080)
        assertEquals(2, listOf("a", "b", "c").count { first.aspect(it) != null })
        assertNull(NativeVideoDisplayGeometry().aspect("c"))
        first.clear()
        assertNull(first.aspect("c"))
    }
}
