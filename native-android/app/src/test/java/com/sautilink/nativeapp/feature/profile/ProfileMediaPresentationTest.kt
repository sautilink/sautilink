package com.sautilink.nativeapp.feature.profile

import com.sautilink.nativeapp.feature.home.FeedMedia
import com.sautilink.nativeapp.feature.music.NativeAudioSelection
import org.junit.Assert.*
import org.junit.Test

class ProfileMediaPresentationTest {
    @Test fun profileVideoHandoffKeepsTheOriginalAttachmentAndMusicSelection() {
        val media = listOf(FeedMedia("video-id", "video", 0, 1080, 1920, 12_000))
        val audio = NativeAudioSelection("track", "Song", "Artist", 35_000, 12_000, .7f, .2f)
        val item = ProfileActivityEntry("post", "owner", "member", "Member Name", true, true,
            "verified", "Caption above video", "2026-12-03T01:00:00Z", 11, 7, 3,
            true, true, false, false, media, audio = audio)
        val post = profileActivityFeedPost(item)
        assertEquals(item.id, post.id)
        assertEquals(item.authorId, post.authorId)
        assertEquals(item.authorHandle, post.authorHandle)
        assertEquals(item.authorName, post.authorName)
        assertEquals(item.body, post.body)
        assertEquals(item.postedAt, post.createdAt)
        assertSame(media, post.media)
        assertSame(audio, post.audio)
        assertEquals(11, post.likes)
        assertEquals(7, post.comments)
        assertEquals(3, post.reposts)
        assertTrue(post.hasAvatar)
    }
}
