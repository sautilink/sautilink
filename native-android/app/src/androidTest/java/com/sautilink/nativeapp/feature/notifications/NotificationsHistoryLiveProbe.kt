package com.sautilink.nativeapp.feature.notifications

import androidx.test.platform.app.InstrumentationRegistry
import com.sautilink.nativeapp.BuildConfig
import com.sautilink.nativeapp.feature.auth.SautiBackend
import com.sautilink.nativeapp.feature.auth.StagingAuthClient
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.runBlocking
import kotlinx.coroutines.withContext
import org.json.JSONObject
import org.junit.Assert.*
import org.junit.Assume.assumeTrue
import org.junit.Test

/** Own-account read-only check. Never marks a notification read or sends one. */
class NotificationsHistoryLiveProbe {
    @Test fun realHistoryPaginatesBeyondFiftyAndFiltersKeepTheirMeaning() = runBlocking {
        assumeTrue(InstrumentationRegistry.getArguments().getString("live_notifications_history") == "true")
        val instrumentation = InstrumentationRegistry.getInstrumentation()
        val context = instrumentation.targetContext
        val auth = withContext(Dispatchers.Main) {
            StagingAuthClient(BuildConfig.PRODUCTION_SUPABASE_PUBLISHABLE_KEY, context, SautiBackend.PRODUCTION)
                .also { it.restoreSession() }
        }
        assertNotNull("The authorized Preview must be signed in", auth.account)
        val client = NativeNotificationsClient(auth)
        val rows = mutableListOf<NativeNotification>()
        var page = withContext(Dispatchers.Main) { client.loadPage() }
        val totalUnread = page.unreadCount
        rows += page.items
        repeat(2) {
            if (page.hasMore) {
                page = withContext(Dispatchers.Main) { client.loadPage(cursor = page.cursor) }
                rows += page.items
            }
        }
        assertTrue("This account's retained history must continue past 50 groups", rows.size > 50)
        assertEquals(rows.size, rows.map { it.groupKey }.distinct().size)
        assertTrue("Real post activity must be grouped", rows.any { it.actorCount > 1 })
        val proof = JSONObject().put("loadedGroups", rows.size).put("unreadGroups", totalUnread)
            .put("oldestLoaded", rows.last().createdAt).put("moreHistoryAvailable", page.hasMore)
            .put("socialWrites", 0).put("duplicateGroups", 0)
        for (filter in listOf("unread", "system", "comments", "likes", "follows", "reposts")) {
            val filtered = withContext(Dispatchers.Main) { client.loadPage(filter) }
            assertTrue(filtered.items.all { row -> when (filter) {
                "unread" -> !row.isRead
                "system" -> row.type in setOf("safety","verification","system","announcement","update","trending","circle")
                "comments" -> row.type == "reply" || row.type == "mention" && (row.postDepth ?: 0) > 0
                "likes" -> row.type in setOf("like","story_like")
                "follows" -> row.type == "follow"
                else -> row.type == "reshare"
            } })
            proof.put(filter + "PageSize", filtered.items.size)
        }
        context.openFileOutput("notifications-live-data-proof.json", 0).use { it.write(proof.toString(2).toByteArray()) }
        instrumentation.sendStatus(0, android.os.Bundle().apply { putString("notificationHistoryProof", proof.toString()) })
    }
}
