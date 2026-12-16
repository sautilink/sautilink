package com.sautilink.nativeapp.feature.stories

import kotlinx.coroutines.runBlocking
import org.junit.Assert.*
import org.junit.Test

class NativeStoryEntryTest {
    private val id = "00000000-0000-4000-8000-000000000001"
    private fun group(handle: String, storyId: String = id) = NativeStoryGroup(
        NativeStoryAuthor(handle, handle, handle, false, "", false),
        listOf(NativeStory(storyId, handle, "image", "", "2026-12-13T00:00:00Z", "2050-01-01T00:00:00Z",
            5000, "/fixture", "", "", false, 0, null)))

    @Test fun onlyCanonicalStoryLinksOpenNatively() {
        assertEquals(id, nativeStoryIdFromUrl("https://sautilink.com/stories/$id"))
        assertEquals(id, nativeStoryIdFromUrl("https://www.sautilink.com/stories/$id/?source=chat"))
        for (url in listOf("http://sautilink.com/stories/$id", "https://sautilink.com.evil.example/stories/$id",
            "https://sautilink.com@evil.example/stories/$id", "https://sautilink.com:444/stories/$id",
            "https://sautilink.com/post/$id", "https://sautilink.com/stories/%2f$id", "https://sautilink.com/stories/$id/extra"))
            assertNull(url, nativeStoryIdFromUrl(url))
    }
    @Test fun replyLinkLoadsItsStoryWithoutWaitingForTheGlobalFeed_andKeepsKnownSiblings() = runBlocking {
        val sibling = group("creator", "00000000-0000-4000-8000-000000000002")
        val other = group("other", "00000000-0000-4000-8000-000000000003")
        val result = loadNativeStoryEntry(NativeStoriesFeed(listOf(sibling,other)), id, null,
            { error("A direct link must not wait for the global feed") },
            { requested -> assertEquals(id,requested); group("creator") }, { error("Not a profile entry") })
        assertEquals(2, result.groups.size)
        assertEquals(2, result.groups.single { it.author.username == "creator" }.stories.size)
        assertEquals(other, result.groups.single { it.author.username == "other" })
    }
    @Test fun profileEntryUsesOnlyItsProfileRead_andAnUnavailableTargetCannotShowAnOldGroup() = runBlocking {
        var reads = 0
        val result = loadNativeStoryEntry(NativeStoriesFeed(listOf(group("creator"))), null, "creator",
            { error("Unrelated feed read") }, { error("Unrelated ID read") }, { reads++; null })
        assertEquals(1, reads)
        assertTrue(result.groups.isEmpty())
    }
    @Test fun anOrdinaryStoriesHubStillLoadsItsNormalFeed() = runBlocking {
        val expected = NativeStoriesFeed(listOf(group("creator")))
        assertSame(expected, loadNativeStoryEntry(NativeStoriesFeed(), null, null,
            { expected }, { error("Unexpected") }, { error("Unexpected") }))
    }
}
