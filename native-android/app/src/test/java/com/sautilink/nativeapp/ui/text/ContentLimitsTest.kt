package com.sautilink.nativeapp.ui.text

import org.junit.Assert.*
import org.junit.Test

class ContentLimitsTest {
    @Test fun unicodeCharactersUseTheSameCountsAsPostgresWithoutSplittingEmoji() {
        assertEquals(500, ContentLimits.count("😀".repeat(500)))
        assertEquals("😀".repeat(500), ContentLimits.clip("😀".repeat(501), 500))
        assertNull(ContentLimits.messageProblem("😀".repeat(500)))
        assertNotNull(ContentLimits.messageProblem("😀".repeat(501)))
    }
    @Test fun bioAndIdentityChangesAreCheckedWithoutRewritingLegacyValues() {
        val bio = "b".repeat(300)
        assertNull(ContentLimits.bioProblem(bio, bio))
        assertNotNull(ContentLimits.bioProblem(bio + "x", bio))
        assertNull(ContentLimits.bioProblem("b".repeat(200), bio))
        val oldHandle = "a".repeat(30)
        assertNull(ContentLimits.usernameProblem(oldHandle, oldHandle))
        assertNotNull(ContentLimits.usernameProblem(oldHandle))
        assertNull(ContentLimits.usernameProblem("a".repeat(20)))
        assertNotNull(ContentLimits.usernameProblem("a".repeat(21)))
        assertNull(ContentLimits.nameProblem("N".repeat(60), "N".repeat(60)))
        assertNotNull(ContentLimits.nameProblem("N".repeat(31)))
    }
    @Test fun hashtagsAndMentionsAreLimitedByOccurrencesAndStillCountInTheCaptionLength() {
        assertNull(ContentLimits.postProblem((1..5).joinToString(" ") { "#tag$it" }))
        assertNotNull(ContentLimits.postProblem((1..6).joinToString(" ") { "#tag$it" }))
        assertNull(ContentLimits.postProblem((1..10).joinToString(" ") { "@member$it" }))
        assertNotNull(ContentLimits.postProblem((1..11).joinToString(" ") { "@member$it" }))
        assertNotNull(ContentLimits.postProblem("@member ".repeat(11)))
        assertNotNull(ContentLimits.postProblem("x".repeat(1995) + " @member"))
        assertNull(ContentLimits.postProblem("x".repeat(2000)))
    }
    @Test fun emailAddressesAndUrlFragmentsAreNotMiscountedAsSocialTags() {
        assertNull(ContentLimits.postProblem("Contact support@example.com ".repeat(11)))
        assertNull(ContentLimits.postProblem("https://example.com/@member#chapter ".repeat(11)))
    }
    @Test fun storyReferenceMetadataDoesNotConsumeTheMessageAllowanceAndOldRepliesRemainReadable() {
        val envelope = "Replied to your story\nhttps://sautilink.com/stories/00000000-0000-4000-8000-000000000001\n\n"
        assertNull(ContentLimits.messageProblem(envelope + "x".repeat(500)))
        assertNotNull(ContentLimits.messageProblem(envelope + "x".repeat(501)))
        val old = envelope + "x".repeat(1000)
        assertEquals(1000, ContentLimits.messageText(old).length)
    }
}
