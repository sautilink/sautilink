package com.sautilink.nativeapp.feature.inbox

import org.junit.Assert.*
import org.junit.Test

class NativeStoryReplyTest {
    private val id = "00000000-0000-4000-8000-000000000001"

    @Test fun replyKeepsStoryReferenceAndUnicodeMessageReadableOnOlderClients() {
        val body = nativeStoryReplyBody(id, "  Nzuri 😂\nAsante!  ")
        assertTrue(body.startsWith("Replied to your story\nhttps://sautilink.com/stories/$id\n\n"))
        assertEquals(NativeStoryReply(id, "Nzuri 😂\nAsante!"), parseNativeStoryReply(body))
        assertEquals("Story reply: Nzuri 😂 Asante!", dmConversationPreview(body))
    }

    @Test fun ordinaryMessagesAndUntrustedOrMalformedReferencesStayOrdinaryText() {
        val valid = nativeStoryReplyBody(id, "Hello")
        listOf("Hello", "https://sautilink.com/stories/$id", "prefix\n$valid",
            valid.replace("sautilink.com", "sautilink.com.evil.test"),
            valid.replace(id, "../private"), valid.replace("\n\nHello", "?redirect=x\n\nHello"),
            valid.replace("Hello", ""), valid + "x".repeat(4000)).forEach { assertNull(parseNativeStoryReply(it)) }
        assertThrows(IllegalArgumentException::class.java) { nativeStoryReplyBody("../private", "Hello") }
        assertThrows(IllegalArgumentException::class.java) { nativeStoryReplyBody(id, " ") }
    }

    @Test fun forwardingNeverClaimsTheNewRecipientOwnedTheStory() {
        val forwarded = forwardedStoryReplyBody(nativeStoryReplyBody(id, "Hello"))
        assertTrue(forwarded.startsWith("Shared a story reply\n"))
        assertTrue(forwarded.contains("https://sautilink.com/stories/$id"))
        assertNull(parseNativeStoryReply(forwarded))
        assertEquals("Ordinary", forwardedStoryReplyBody("Ordinary"))
    }
}
