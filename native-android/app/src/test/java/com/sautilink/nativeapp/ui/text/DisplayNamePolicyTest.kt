package com.sautilink.nativeapp.ui.text

import org.junit.Assert.*
import org.junit.Test

class DisplayNamePolicyTest {
    @Test fun noticeAppearsOnlyNearTheLimitAndThirtyRemainsValid() {
        assertNull(DisplayNamePolicy.notice("A".repeat(24)))
        assertNotNull(DisplayNamePolicy.notice("A".repeat(25)))
        assertTrue(DisplayNamePolicy.valid("A".repeat(30)))
        assertFalse(DisplayNamePolicy.valid("A".repeat(31)))
        assertFalse(DisplayNamePolicy.valid(" "))
    }
    @Test fun clippingDoesNotSplitEmojiAndPasteCannotExceedThirtyCharacters() {
        val name = "A".repeat(29) + "😀" + "last"
        val clipped = DisplayNamePolicy.clip(name)
        assertEquals("A".repeat(29) + "😀", clipped)
        assertEquals(30, DisplayNamePolicy.length(clipped))
        assertEquals(clipped, DisplayNamePolicy.clip(clipped))
    }
}
