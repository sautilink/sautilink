package com.sautilink.nativeapp.feature.notifications

import org.junit.Assert.*
import org.junit.Test

class NativeGroupedNotificationsTest {
    private fun notice(count: Int = 1, depth: Int? = 0) = NativeNotification("42", "reply", "first", "First", false,
        "standard", false, "", "", "", "post", "2026-12-12T00:00:00Z", false,
        postDepth = depth, actorCount = count, secondaryActorHandle = "second")
    @Test fun actorCopyCountsPeopleInsteadOfRepeatingIndividualNotifications() {
        assertEquals("@first", notificationActorCopy(notice()))
        assertEquals("@first and @second", notificationActorCopy(notice(2)))
        assertEquals("@first and 2 others", notificationActorCopy(notice(3)))
        assertEquals("@first and 99 others", notificationActorCopy(notice(100)))
    }
    @Test fun rootCommentsAndRepliesHaveDistinctCopy() {
        assertEquals("commented on your post.", notificationActionCopy(notice(depth = 1)))
        assertEquals("replied to your comment.", notificationActionCopy(notice(depth = 2)))
    }
    @Test fun onlyValidatedServerGroupTagsReplacePanelNotifications() {
        val tag = "sl:00000000-0000-4000-8000-000000000001:like:00000000-0000-4000-8000-000000000002"
        assertEquals(tag, nativePushNotificationTag(mapOf("notification_tag" to tag)))
        assertNull(nativePushNotificationTag(mapOf("notification_tag" to "other:messages")))
        assertNull(nativePushNotificationTag(mapOf("notification_tag" to tag.replace(":like:", ":message:"))))
        assertNull(nativePushNotificationTag(emptyMap()))
    }
}
