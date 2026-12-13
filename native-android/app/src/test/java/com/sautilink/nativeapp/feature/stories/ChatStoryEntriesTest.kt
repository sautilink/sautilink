package com.sautilink.nativeapp.feature.stories

import org.junit.Assert.*
import org.junit.Test
import java.time.Instant

class ChatStoryEntriesTest {
    private val now = Instant.parse("2026-12-13T12:00:00Z").toEpochMilli()
    private fun story(id: String, seen: Boolean = false, expires: String = "2026-12-14T12:00:00Z") =
        NativeStory(id, "owner", "image", "", "", expires, 0, "", "", "", seen, 0, null)
    private fun group(id: String, stories: List<NativeStory>) = NativeStoryGroup(
        NativeStoryAuthor(id, id, id, false, "standard", false), stories)

    @Test fun startsAtFirstUnwatchedAndFallsBackToFirstWatchedStory() {
        assertEquals("new", group("other", listOf(story("old", true), story("new"))).startStoryId())
        assertEquals("old", group("other", listOf(story("old", true))).startStoryId())
        assertNull(group("other", emptyList()).startStoryId())
    }

    @Test fun ownStoriesBelongToCreatePortraitOnlyAndOthersKeepServerOrder() {
        val own = group("me", listOf(story("mine")))
        val first = group("first", listOf(story("one")))
        val second = group("second", listOf(story("two")))
        val result = chatStoryEntries(NativeStoriesFeed(listOf(first, own, second, own)), "me", now)
        assertEquals(own, result.own)
        assertEquals(listOf(first, second), result.others)
    }

    @Test fun expiredStoriesDisappearUsingServerTimeAndCannotBeSelected() {
        val feed = NativeStoriesFeed(listOf(group("me", listOf(story("expired", expires = "2026-12-13T12:00:00Z"))),
            group("other", listOf(story("active")))))
        assertNull(chatStoryEntries(feed, "me", now).own)
        assertEquals("active", chatStoryEntries(feed, "me", now).others.single().startStoryId())
        assertTrue(chatStoryEntries(feed.copy(serverOffsetMs = 86_400_000), "me", now).others.isEmpty())
    }
}
