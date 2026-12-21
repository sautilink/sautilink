package com.sautilink.nativeapp.feature.notifications

import com.sautilink.nativeapp.feature.auth.AuthRequestException
import com.sautilink.nativeapp.feature.auth.StagingAuthClient
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import okhttp3.MediaType.Companion.toMediaType
import okhttp3.OkHttpClient
import okhttp3.Request
import okhttp3.RequestBody.Companion.toRequestBody
import org.json.JSONArray
import org.json.JSONObject
import java.time.Instant
import java.util.concurrent.TimeUnit

data class NativeNotification(
    val id: String, val type: String, val actorHandle: String, val actorName: String,
    val actorVerified: Boolean, val actorBadgeType: String, val actorHasAvatar: Boolean,
    val circleSlug: String, val circleName: String, val circleEvent: String,
    val postId: String, val createdAt: String, val isRead: Boolean, val storyId: String = "",
    val postDepth: Int? = null, val achievementCount: Int = 1, val bestRank: Int = 0,
    val groupKey: String = id, val actorCount: Int = 1,
    val secondaryActorHandle: String = "", val secondaryActorName: String = "",
    val unreadCount: Int = if (isRead) 0 else 1,
    val collaborationId: String = "", val notificationEvent: String = "",
)

data class NativeNotificationCursor(val createdAt: String, val id: String)
data class NativeNotificationPage(val items: List<NativeNotification>, val hasMore: Boolean, val unreadCount: Int) {
    val cursor: NativeNotificationCursor? get() = items.lastOrNull()?.let { NativeNotificationCursor(it.createdAt, it.id) }
}

internal enum class NativeNotificationFilter(val key: String, val title: String) {
    ALL("all", "All"), UNREAD("unread", "Unread"), SYSTEM("system", "System"), COMMENTS("comments", "Comments"),
    LIKES("likes", "Likes"), FOLLOWS("follows", "Follows"), SAVES("saves", "Saves"), SHARES("shares", "Shares"), REPOSTS("reposts", "Reposts")
}

/** RLS-protected notifications; writes are scoped to the current recipient. */
class NativeNotificationsClient(private val auth: StagingAuthClient) {
    private val http = OkHttpClient.Builder().callTimeout(20, TimeUnit.SECONDS).build()
    private val uuid = Regex("^[0-9a-fA-F-]{36}$")
    private val numericId = Regex("^[0-9]{1,20}$")
    private var groupingOwner: String? = null
    private val jsonType = "application/json".toMediaType()

    private fun viewer(): String = auth.account?.id?.takeIf(uuid::matches)
        ?: throw AuthRequestException("Sign in to see notifications.")

    private suspend fun rest(path: String, patch: JSONObject? = null): JSONArray {
        val token = auth.accessTokenForStagingRead()
        return withContext(Dispatchers.IO) {
            val request = Request.Builder().url(auth.restOrigin + path)
                .header("apikey", auth.publicKeyForRead()).header("Authorization", "Bearer $token")
                .header("Accept", "application/json").header("Cache-Control", "no-store")
                .apply {
                    if (patch == null) get() else {
                        header("Prefer", "return=minimal")
                        patch(patch.toString().toRequestBody(jsonType))
                    }
                }.build()
            try {
                http.newCall(request).execute().use { response ->
                    if (!response.isSuccessful) throw AuthRequestException(when (response.code) {
                        401, 403 -> "Notifications access denied. Sign in again."
                        429 -> "Too many notification requests. Try again shortly."
                        in 500..599 -> "Notifications are temporarily unavailable."
                        else -> "Notifications request failed (HTTP ${response.code})."
                    }, response.code)
                    val body = response.body?.string()?.take(500_000).orEmpty()
                    if (body.isBlank()) JSONArray() else JSONArray(body)
                }
            } catch (e: AuthRequestException) { throw e }
            catch (_: Exception) { throw AuthRequestException("Could not connect to notifications.") }
        }
    }

    private suspend fun rpc(name: String, payload: JSONObject): JSONObject {
        val token = auth.accessTokenForStagingRead()
        return withContext(Dispatchers.IO) {
            val request = Request.Builder().url(auth.restOrigin + "rpc/$name")
                .header("apikey", auth.publicKeyForRead()).header("Authorization", "Bearer $token")
                .post(payload.toString().toRequestBody(jsonType)).build()
            try {
                http.newCall(request).execute().use { response ->
                    if (!response.isSuccessful) throw AuthRequestException("Notifications are temporarily unavailable. Try again.", response.code)
                    response.body?.string()?.trim()?.takeIf { it.isNotBlank() && it != "null" }?.let(::JSONObject) ?: JSONObject()
                }
            } catch (cancelled: CancellationException) { throw cancelled }
            catch (e: AuthRequestException) { throw e }
            catch (_: Exception) { throw AuthRequestException("Could not connect to notifications.") }
        }
    }

    suspend fun load(): List<NativeNotification> = loadPage().items

    suspend fun loadPage(filter: String = "all", cursor: NativeNotificationCursor? = null): NativeNotificationPage {
        val own = viewer()
        if (groupingOwner != own) {
            rpc("social_initialize_notification_groups_v2", JSONObject())
            if (auth.account?.id != own) throw CancellationException("Notification owner changed")
            groupingOwner = own
        }
        val selected = NativeNotificationFilter.entries.firstOrNull { it.key == filter }?.key ?: "all"
        val result = rpc("social_notification_inbox_v2", JSONObject().put("p_filter", selected).put("p_limit", 40)
            .put("p_before_time", cursor?.createdAt ?: JSONObject.NULL).put("p_before_id", cursor?.id ?: JSONObject.NULL))
        val rows = result.optJSONArray("items")?.objects().orEmpty()
        val actorIds = rows.flatMap { row ->
            row.optJSONArray("actor_ids")?.let { ids -> (0 until ids.length()).map { ids.optString(it) } }
                ?: listOf(row.optString("actor_id"))
        }.filter(uuid::matches).distinct()
        val circleIds = rows.mapNotNull { it.optString("circle_id").takeIf(uuid::matches) }.distinct()
        val actors = if (actorIds.isEmpty()) emptyMap() else rest(
            "social_profiles?id=in.(${actorIds.joinToString(",")})&select=id,username,display_name,is_verified,verification_badge_type,avatar_key"
        ).objects().associateBy { it.optString("id") }
        val circles = if (circleIds.isEmpty()) emptyMap() else rest(
            "social_circles?id=in.(${circleIds.joinToString(",")})&select=id,slug,name"
        ).objects().associateBy { it.optString("id") }
        val items = rows.mapNotNull { row ->
            val id = row.optString("id")
            if (!numericId.matches(id)) return@mapNotNull null
            val groupedActors = row.optJSONArray("actor_ids")
            val actor = actors[groupedActors?.optString(0) ?: row.optString("actor_id")]
            val secondary = actors[groupedActors?.optString(1)]
            val circle = circles[row.optString("circle_id")]
            val handle = actor?.optString("username").orEmpty()
            NativeNotification(id, row.optString("notification_type"), handle,
                actor?.optString("display_name")?.takeUnless { it.isBlank() || it == "null" }
                    ?: handle.ifBlank { "SautiLink" },
                actor?.optBoolean("is_verified", false) == true,
                actor?.optString("verification_badge_type", "standard") ?: "standard",
                actor?.optString("avatar_key")?.takeIf { it.isNotBlank() && it != "null" } != null,
                circle?.optString("slug").orEmpty(), circle?.optString("name").orEmpty(),
                row.optString("circle_event"), row.optString("post_id").takeIf(uuid::matches).orEmpty(),
                row.optString("created_at"), row.optInt("unread_count", if (row.isNull("read_at")) 1 else 0) == 0, row.optString("story_id").takeIf(uuid::matches).orEmpty(),
                if (row.isNull("thread_depth")) null else row.optInt("thread_depth"),
                row.optJSONObject("event_data")?.optInt("post_count", 1)?.coerceAtLeast(1) ?: 1,
                row.optJSONObject("event_data")?.optInt("best_rank", 0) ?: 0,
                row.optString("group_key", id), row.optInt("actor_count", 1).coerceAtLeast(1),
                secondary?.optString("username").orEmpty(), secondary?.optString("display_name").orEmpty(),
                row.optInt("unread_count", if (row.isNull("read_at")) 1 else 0),
                row.optString("collaboration_id").takeIf(uuid::matches).orEmpty(),row.optString("notification_event"))
        }
        if (auth.account?.id != own) throw CancellationException("Notification owner changed")
        return NativeNotificationPage(items, result.optBoolean("has_more"), result.optInt("unread_count"))
    }

    suspend fun markRead(id: String) {
        val own = viewer()
        if (!numericId.matches(id)) return
        rpc("social_notification_mark_group_read_v2", JSONObject().put("p_head", id))
        if (auth.account?.id != own) throw CancellationException("Notification owner changed")
    }

    suspend fun markAllRead() {
        val own = viewer()
        rest("social_notifications?recipient_id=eq.$own&read_at=is.null",
            JSONObject().put("read_at", Instant.now().toString()))
    }
}

private fun JSONArray.objects(): List<JSONObject> = (0 until length()).mapNotNull(::optJSONObject)
