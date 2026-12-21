package com.sautilink.nativeapp.feature.home

import org.json.JSONArray
import java.time.Instant

internal data class FeedHeadStamp(val id: String, val at: Instant)

/** One tiny head projection only: no captions, author profiles, media or action reads. */
internal fun feedHeadRoute(mode: String): String = when (mode) {
    "following", "for_you" -> "rpc/social_home_new_posts_v1?p_mode=$mode"
    "trending" -> "rpc/social_trending_chart_v2?p_limit=5&p_offset=0&select=id,created_at"
    else -> throw IllegalArgumentException("This feed does not poll for new posts")
}

internal fun parseFeedHead(mode: String, value: String): List<FeedHeadStamp> {
    require(mode in setOf("following", "for_you", "trending"))
    val rows = JSONArray(value)
    require(rows.length() <= 5) { "Feed head exceeded its limit" }
    val uuid = Regex("[a-fA-F0-9]{8}(?:-[a-fA-F0-9]{4}){3}-[a-fA-F0-9]{12}")
    return (0 until rows.length()).map { index ->
        val row = rows.getJSONObject(index)
        val id = row.getString("id")
        require(uuid.matches(id)) { "Invalid feed pointer" }
        val at = Instant.parse(row.getString("created_at"))
        FeedHeadStamp(id, at)
    }.distinct()
}

/** Chronological, session-scoped pointers. An alert represents actual pending IDs,
 * never a ranking shuffle. A failed tap does not consume them; removed or already
 * displayed rows stop advertising themselves on the next successful observation.
 */
internal class FeedNewPostsTracker {
    private var initialized = false
    private var latest: Instant? = null
    private var idsAtLatest: Set<String> = emptySet()
    private var pending: List<FeedHeadStamp> = emptyList()
    val available: Boolean get() = pending.isNotEmpty()
    fun pendingPosts(): List<FeedHeadStamp> = pending.toList()

    fun observe(head: List<FeedHeadStamp>, shownIds: Set<String> = emptySet()): Boolean {
        if (!initialized) {
            initialized = true
            latest = head.maxOfOrNull { it.at }
            idsAtLatest = head.filter { it.at == latest }.map { it.id }.toSet()
            return false
        }
        pending = head.distinctBy { it.id }.filter { newer(it) && it.id !in shownIds }.take(5)
        return available
    }

    private fun newer(row: FeedHeadStamp): Boolean = latest?.let {
        row.at > it || row.at == it && row.id !in idsAtLatest
    } ?: true

    /** Acknowledge only a successful, authorized read, including rows removed since polling. */
    fun acknowledge(attempted: List<FeedHeadStamp>) {
        val newest = attempted.maxOfOrNull { it.at } ?: return
        val previous = latest
        if (previous == null || newest > previous) { latest = newest; idsAtLatest = emptySet() }
        idsAtLatest = idsAtLatest + attempted.filter { it.at == latest }.map { it.id }
        initialized = true
        pending = pending.filter { newer(it) }
    }

    fun refreshed() { initialized = false; latest = null; idsAtLatest = emptySet(); pending = emptyList() }
}

/** Insert the confirmed arrivals on intent, preserving the ranked tail and stable item IDs. */
internal fun mergeNewFeedPosts(current: List<StagingFeedPost>, fresh: List<StagingFeedPost>): List<StagingFeedPost> {
    val additions = fresh.distinctBy { it.id }.filterNot { row -> current.any { it.id == row.id } }
    return additions + current
}

internal data class FeedReadScope(val accountId: String?, val mode: String, val refreshVersion: Int) {
    fun current(account: String?, currentMode: String, currentRefresh: Int): Boolean =
        accountId != null && accountId == account && mode == currentMode && refreshVersion == currentRefresh
}

/** A confirmed tap may show Following until the next successful refresh. Already
 * followed authors have no feed button; relationship removal lives on profiles.
 */
internal fun feedFollowButtonVisible(following: Boolean?, confirmedSinceRefresh: Boolean, pending: Boolean?): Boolean =
    following == false || confirmedSinceRefresh || pending == true

/** Honor server cooldowns without foreground retry storms. Pointer failures stay
 * quiet; explicit refresh and account/lifecycle changes own their own requests.
 */
internal fun feedHeadPollDelay(error: Throwable, now: Instant = Instant.now()): Long {
    val http = error as? FollowReadHttpFailure ?: return 30_000L
    val header = http.retryAfter?.trim().orEmpty()
    val seconds = header.toLongOrNull()?.takeIf { it >= 0L }
    val wait = seconds?.let { if (it > 900L) 900_000L else it * 1_000L } ?: runCatching {
        java.time.Duration.between(now, java.time.ZonedDateTime.parse(header, java.time.format.DateTimeFormatter.RFC_1123_DATE_TIME).toInstant()).toMillis()
    }.getOrNull() ?: 30_000L
    return wait.coerceIn(30_000L, 900_000L)
}

/** Cached non-following states can be stale after a profile/Shorts follow. Revalidate
 * them before offering Follow; known follows remain hidden without flashing. */
internal fun restoredFeedFollowing(states:Map<String,Boolean>):Map<String,Boolean> = states.filterValues {it}
